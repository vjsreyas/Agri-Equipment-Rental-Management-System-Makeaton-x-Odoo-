import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit.service import emit
from app.core.db import get_db
from app.core.enums import ErrorCode
from app.core.errors import AppError, not_found
from app.core.pagination import paginate
from app.core.schema import Page
from app.core.security import STAFF, require
from app.farmers import service
from app.farmers.models import Farmer, Field, Village
from app.farmers.schemas import FarmerDetail, FarmerIn, FarmerOut, FarmerPatch, FieldIn, FieldOut, FieldPatch
from app.notify.models import OutboxMessage
from app.scheduling.models import Booking, Service

router = APIRouter(tags=["farmers"])
DEP = require(*STAFF)


async def _vmap(db, ids) -> dict:
    ids = {i for i in ids if i}
    if not ids:
        return {}
    return {v.id: {"id": v.id, "name": v.name, "name_hi": v.name_hi} for v in (await db.execute(select(Village).where(Village.id.in_(ids)))).scalars()}


async def _farmers_out(db, farmers: list[Farmer]) -> list[dict]:
    vm = await _vmap(db, [f.village_id for f in farmers])
    bal = dict((await db.execute(text("SELECT farmer_id, balance_paise FROM v_farmer_balance WHERE farmer_id = ANY(:ids)"),
                                {"ids": [f.id for f in farmers]})).tuples().all()) if farmers else {}
    return [{"id": f.id, "name": f.name, "phone": f.phone, "village": vm.get(f.village_id), "language": f.language,
             "group_ids": f.group_ids or [], "balance_paise": bal.get(f.id, 0), "created_at": f.created_at} for f in farmers]


async def _fields_out(db, fields: list[Field]) -> list[dict]:
    vm = await _vmap(db, [f.village_id for f in fields])
    return [{**{c: getattr(f, c) for c in ("id", "lineage_id", "version", "farmer_id", "label", "raw_area", "raw_unit", "district",
                                          "district_factor", "acres", "lat", "lng", "crop_by_season", "created_at")},
             "village": vm.get(f.village_id)} for f in fields]


@router.get("/farmers", response_model=Page(FarmerOut), summary="Search farmers by name, phone or village")
async def list_farmers(q: str | None = Query(None, description="Name or phone fragment"), village_id: uuid.UUID | None = None,
                       phone: str | None = Query(None, description="Exact phone (match a caller)"), cursor: str | None = None,
                       limit: int = Query(50, le=200), db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    stmt = select(Farmer)
    if q:
        stmt = stmt.where(or_(Farmer.name.ilike(f"%{q}%"), Farmer.phone.ilike(f"%{q}%")))
    if village_id:
        stmt = stmt.where(Farmer.village_id == village_id)
    if phone:
        stmt = stmt.where(Farmer.phone == phone)
    items, nxt = await paginate(db, stmt, Farmer.name, Farmer.id, cursor, limit)
    return {"items": await _farmers_out(db, items), "next_cursor": nxt}


@router.post("/farmers", response_model=FarmerOut, status_code=201, summary="Create a farmer")
async def create_farmer(body: FarmerIn, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    f = Farmer(**body.model_dump())
    db.add(f)
    try:
        await db.flush()
    except IntegrityError as e:
        raise AppError(ErrorCode.CONFLICT, "A farmer with this phone already exists. Search by phone instead.") from e
    await emit(db, actor, "farmer.created", "farmer", f.id, after=body.model_dump(mode="json"))
    await db.commit()
    return (await _farmers_out(db, [f]))[0]


@router.get("/farmers/{farmer_id}", response_model=FarmerDetail, summary="Farmer profile: fields, bookings, khata balance, messages")
async def get_farmer(farmer_id: uuid.UUID, db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    f = await db.get(Farmer, farmer_id)
    if not f:
        raise not_found("Farmer")
    fields = (await db.execute(select(Field).where(Field.farmer_id == f.id, Field.is_current).order_by(Field.created_at))).scalars().all()
    bookings = (await db.execute(select(Booking, Service.code).join(Service).where(Booking.farmer_id == f.id)
                                 .order_by(Booking.created_at.desc()).limit(20))).tuples().all()
    msgs = (await db.execute(select(OutboxMessage).where(OutboxMessage.farmer_id == f.id)
                             .order_by(OutboxMessage.created_at.desc()).limit(20))).scalars().all()
    dep = (await db.execute(text("SELECT held_paise FROM v_deposit_balance WHERE farmer_id = :f"), {"f": f.id})).scalar() or 0
    return {**(await _farmers_out(db, [f]))[0], "fields": await _fields_out(db, fields),
            "recent_bookings": [{"id": b.id, "ref": b.ref, "service_code": c, "state": b.state,
                                 "job_start": b.job_window and b.job_window.lower, "acres": b.acres, "created_at": b.created_at}
                                for b, c in bookings],
            "messages": msgs, "deposit_held_paise": dep}


@router.patch("/farmers/{farmer_id}", response_model=FarmerOut, summary="Edit a farmer")
async def patch_farmer(farmer_id: uuid.UUID, body: FarmerPatch, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    f = await db.get(Farmer, farmer_id)
    if not f:
        raise not_found("Farmer")
    ch = body.model_dump(exclude_unset=True)
    before = {k: getattr(f, k) for k in ch}
    for k, v in ch.items():
        setattr(f, k, v)
    await emit(db, actor, "farmer.updated", "farmer", f.id, before=before, after=body.model_dump(mode="json", exclude_unset=True))
    await db.commit()
    return (await _farmers_out(db, [f]))[0]


@router.post("/farmers/{farmer_id}/fields", response_model=FieldOut, status_code=201, summary="Add a field (area converted via district factor)")
async def add_field(farmer_id: uuid.UUID, body: FieldIn, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    if not await db.get(Farmer, farmer_id):
        raise not_found("Farmer")
    row = await service.create_field(db, farmer_id, body.model_dump())
    await emit(db, actor, "field.created", "field", row.id, after={"acres": row.acres, "raw": f"{row.raw_area} {row.raw_unit}"})
    await db.commit()
    return (await _fields_out(db, [row]))[0]


@router.patch("/fields/{field_id}", response_model=FieldOut, summary="Amend a field (creates a new version; history kept)")
async def patch_field(field_id: uuid.UUID, body: FieldPatch, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    f = await db.get(Field, field_id)
    if not f:
        raise not_found("Field")
    new = await service.amend_field(db, f, body.model_dump(exclude_unset=True))
    await emit(db, actor, "field.amended", "field", new.id, before={"id": f.id, "acres": f.acres, "version": f.version},
               after={"id": new.id, "acres": new.acres, "version": new.version})
    await db.commit()
    return (await _fields_out(db, [new]))[0]
