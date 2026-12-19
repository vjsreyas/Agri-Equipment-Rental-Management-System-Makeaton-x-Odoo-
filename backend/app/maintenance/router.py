import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit.service import emit
from app.core.db import get_db
from app.core.enums import ResourceKind, Role, ServiceStatus, TicketState
from app.core.errors import not_found
from app.core.pagination import paginate
from app.core.schema import Page
from app.core.security import require
from app.maintenance import service
from app.maintenance.models import Part, PartMovement, ServiceTicket
from app.maintenance.schemas import (FleetItem, NotifyFarmersIn, NotifyOut, PartIn, PartMovementIn, PartOut, PreSeasonOut, TicketIn,
                                     TicketOut, TicketPatch)

router = APIRouter(tags=["maintenance"])
DEP = require(Role.mechanic, Role.manager)
MANAGER = require(Role.manager)


@router.get("/fleet", response_model=Page(FleetItem), tags=["fleet"], summary="Machine cards: engine hours, service status, tickets")
async def fleet(kind: ResourceKind | None = None, status: ServiceStatus | None = None, db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    return {"items": await service.fleet(db, kind, status), "next_cursor": None}


async def _t(db, ticket_id) -> ServiceTicket:
    t = await db.get(ServiceTicket, ticket_id)
    if not t:
        raise not_found("Ticket")
    return t


@router.get("/tickets", response_model=Page(TicketOut), summary="Service and breakdown tickets (newest first)")
async def list_tickets(state: TicketState | None = None, resource_id: uuid.UUID | None = None, cursor: str | None = None,
                       limit: int = Query(50, le=200), db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    stmt = select(ServiceTicket)
    if state:
        stmt = stmt.where(ServiceTicket.state == state)
    if resource_id:
        stmt = stmt.where(ServiceTicket.resource_id == resource_id)
    items, nxt = await paginate(db, stmt, ServiceTicket.opened_at, ServiceTicket.id, cursor, limit, desc=True, cast=datetime.fromisoformat)
    return {"items": [await service.ticket_out(db, t) for t in items], "next_cursor": nxt}


@router.post("/tickets", response_model=TicketOut, status_code=201, summary="Open a ticket (blocks the machine)")
async def create_ticket(body: TicketIn, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    t = await service.open_ticket(db, actor, body.resource_id, body.kind, body.reason, body.photo_media_key)
    await db.commit()
    return await service.ticket_out(db, t)


@router.patch("/tickets/{ticket_id}", response_model=TicketOut, summary="Log labour/parts, change state")
async def patch_ticket(ticket_id: uuid.UUID, body: TicketPatch, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    t = await service.patch_ticket(db, actor, await _t(db, ticket_id), body)
    await db.commit()
    return await service.ticket_out(db, t)


@router.post("/tickets/{ticket_id}/release", response_model=TicketOut, summary="Release the machine (manager)")
async def release(ticket_id: uuid.UUID, db: AsyncSession = Depends(get_db), actor=Depends(MANAGER)):
    t = await service.release(db, actor, await _t(db, ticket_id))
    await db.commit()
    return await service.ticket_out(db, t)


@router.post("/tickets/{ticket_id}/notify-farmers", response_model=NotifyOut, summary="Approve Hindi delay messages to affected farmers")
async def notify(ticket_id: uuid.UUID, body: NotifyFarmersIn, db: AsyncSession = Depends(get_db), actor=Depends(MANAGER)):
    n = await service.notify_farmers(db, actor, await _t(db, ticket_id), body.booking_ids)
    await db.commit()
    return {"queued": n}


@router.get("/parts", response_model=Page(PartOut), summary="Parts stock with reorder alerts")
async def list_parts(below_reorder: bool | None = None, db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    items = [await service.part_out(db, p) for p in (await db.execute(select(Part).order_by(Part.name))).scalars()]
    if below_reorder is not None:
        items = [i for i in items if i["below_reorder"] == below_reorder]
    return {"items": items, "next_cursor": None}


@router.post("/parts", response_model=PartOut, status_code=201, summary="Add a part")
async def create_part(body: PartIn, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    p = Part(name=body.name, unit=body.unit, reorder_level=body.reorder_level, unit_cost_paise=body.unit_cost_paise,
             fits_kinds=[k.value for k in body.fits_kinds])
    db.add(p)
    await db.flush()
    if body.opening_qty:
        db.add(PartMovement(part_id=p.id, qty=body.opening_qty, unit_cost_paise=body.unit_cost_paise, actor_id=actor.id, note="Opening stock"))
    await emit(db, actor, "part.created", "part", p.id, after={"name": p.name})
    await db.commit()
    return await service.part_out(db, p)


@router.post("/parts/{part_id}/movements", response_model=PartOut, status_code=201, summary="Receive/issue stock")
async def move_part(part_id: uuid.UUID, body: PartMovementIn, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    p = await db.get(Part, part_id)
    if not p:
        raise not_found("Part")
    po = await service.part_out(db, p)
    if body.qty < 0 and po["qty_in_stock"] + body.qty < 0:
        from app.core.enums import ErrorCode
        from app.core.errors import AppError
        raise AppError(ErrorCode.CONFLICT, f"Only {po['qty_in_stock']} in stock.", {"in_stock": po["qty_in_stock"]})
    db.add(PartMovement(part_id=p.id, ticket_id=body.ticket_id, qty=body.qty, unit_cost_paise=body.unit_cost_paise or p.unit_cost_paise,
                        note=body.note, actor_id=actor.id))
    await db.flush()
    await emit(db, actor, "part.moved", "part", p.id, after={"qty": body.qty}, reason=body.note)
    await db.commit()
    return await service.part_out(db, p)


@router.get("/reports/pre-season", response_model=PreSeasonOut, summary="Parts needed for next season vs stock")
async def pre_season(season: str | None = None, db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    out = await service.pre_season(db)
    if season:
        out["season"] = season
    return out
