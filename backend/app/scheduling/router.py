import uuid
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import StaffUser
from app.core.db import get_db
from app.core.enums import Role, BookingState, ReservationKind, ReservationStatus, ResourceKind, ServiceCode
from app.core.errors import not_found
from app.core.pagination import paginate
from app.core.schema import Page
from app.core.security import STAFF, require
from app.core.timeutil import IST, ist_at, ist_today, utcnow
from app.fleet.models import OperatorAuth, Resource
from app.intake.models import Request
from app.scheduling import service as svc
from app.scheduling.models import Booking, Reservation, Service, WeatherHold
from app.scheduling.schemas import (BoardOut, BookingCreate, BookingOut, BookingPatch, LeaveIn, LeaveOut, OperatorOut, QueueOut,
                                    QueueOverrideIn, QueueOverrideOut, ResourceOut, SlotRequestIn, SlotSuggestionOut,
                                    WeatherHoldIn, WeatherHoldOut)

router = APIRouter(tags=["scheduling"])
DEP = require(*STAFF)


@router.post("/requests/{request_id}/slots", response_model=SlotSuggestionOut,
             summary="Suggest the earliest feasible slots (exact tractor, implement, operator, travel, price)")
async def suggest(request_id: uuid.UUID, body: SlotRequestIn | None = None, db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    r = await db.get(Request, request_id)
    if not r:
        raise not_found("Request")
    body = body or SlotRequestIn()
    return await svc.suggest_for_request(db, r, body.date_from, body.date_to, body.count)


@router.post("/bookings", response_model=BookingOut, status_code=201,
             summary="Confirm a booking atomically (409 SLOT_CONFLICT with next slots, or waitlist)")
async def create_booking(body: BookingCreate, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    b = await svc.create_booking(db, actor, body.request_id, body.slot and body.slot.start, body.slot and body.slot.resource_ids,
                                 body.on_conflict, body.note)
    await db.commit()
    return await svc.booking_out(db, b)


@router.get("/bookings", response_model=Page(BookingOut), summary="List bookings (newest first)")
async def list_bookings(state: BookingState | None = None, service_code: ServiceCode | None = None, farmer_id: uuid.UUID | None = None,
                        needs_attention: bool | None = None, date_from: datetime | None = Query(None, alias="from"),
                        date_to: datetime | None = Query(None, alias="to"), cursor: str | None = None,
                        limit: int = Query(50, le=200), db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    q = select(Booking)
    if state:
        q = q.where(Booking.state == state)
    if service_code:
        q = q.join(Service).where(Service.code == service_code)
    if farmer_id:
        q = q.where(Booking.farmer_id == farmer_id)
    if needs_attention is not None:
        q = q.where(Booking.needs_attention == needs_attention)
    if date_from or date_to:
        q = q.where(Booking.job_window.op("&&")(func.tstzrange(date_from, date_to)))
    items, nxt = await paginate(db, q, Booking.created_at, Booking.id, cursor, limit, desc=True, cast=datetime.fromisoformat)
    return {"items": [await svc.booking_out(db, b) for b in items], "next_cursor": nxt}


@router.get("/bookings/{booking_id}", response_model=BookingOut, summary="Booking detail")
async def get_booking(booking_id: uuid.UUID, db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    b = await db.get(Booking, booking_id)
    if not b:
        raise not_found("Booking")
    return await svc.booking_out(db, b)


@router.patch("/bookings/{booking_id}", response_model=BookingOut,
              summary="Move a booking along the state machine (cancel, reschedule = drag on board, dispatch, ...)")
async def patch_booking(booking_id: uuid.UUID, body: BookingPatch, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    b = (await db.execute(select(Booking).where(Booking.id == booking_id).with_for_update())).scalar_one_or_none()
    if not b:
        raise not_found("Booking")
    await svc.transition(db, actor, b, body.to_state, body.reason, body.slot and body.slot.start,
                         body.slot and body.slot.resource_ids, body.farmer_agreement)
    await db.commit()
    return await svc.booking_out(db, b)


@router.get("/board", response_model=BoardOut, summary="Resource board (Gantt) for a time range")
async def get_board(date_from: datetime | None = Query(None, alias="from", description="Range start (default: today 00:00 IST)"),
                    date_to: datetime | None = Query(None, alias="to", description="Range end (default: from + 1 day)"),
                    kinds: list[ResourceKind] | None = Query(None, description="Filter rows by resource kind"),
                    db: AsyncSession = Depends(get_db), _=Depends(require(*STAFF, Role.mechanic))):
    lo = date_from or ist_at(ist_today(), "00:00")
    hi = date_to or lo + timedelta(days=1)
    return await svc.board(db, lo, hi, kinds)


@router.get("/queue", response_model=QueueOut, summary="Fair waitlist for a service (receipt order + logged overrides)")
async def get_queue(service: ServiceCode = Query(ServiceCode.seed_drill), db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    s = (await db.execute(select(Service).where(Service.code == service))).scalar_one_or_none()
    if not s:
        raise not_found("Service")
    return await svc.queue_view(db, s)


@router.post("/queue/override", response_model=QueueOverrideOut, summary="Move a waitlisted booking (reason + note required)")
async def queue_override(body: QueueOverrideIn, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    ov = await svc.override_queue(db, actor, body.booking_id, body.to_position, body.reason_code, body.note)
    await db.commit()
    return {"override_id": ov.id, "booking_id": ov.booking_id, "from_position": ov.from_rank, "to_position": ov.to_rank,
            "reason_code": ov.reason_code, "note": ov.note, "actor_id": ov.actor_id, "at": ov.created_at}


@router.get("/resources", response_model=Page(ResourceOut), tags=["fleet"], summary="Machines, implements, tools and operators")
async def list_resources(kind: ResourceKind | None = None, db: AsyncSession = Depends(get_db), _=Depends(require(*STAFF, Role.mechanic))):
    q = select(Resource).order_by(Resource.kind, Resource.code)
    if kind:
        q = q.where(Resource.kind == kind)
    return {"items": (await db.execute(q)).scalars().all(), "next_cursor": None}


@router.get("/operators", response_model=Page(OperatorOut), tags=["fleet"], summary="Operators with authorisations and leave status")
async def list_operators(db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    ops = (await db.execute(select(Resource).where(Resource.kind == ResourceKind.operator).order_by(Resource.code))).scalars().all()
    auth: dict = {}
    for oid, k in (await db.execute(select(OperatorAuth.operator_id, OperatorAuth.resource_kind))).tuples():
        auth.setdefault(oid, []).append(k)
    users = {u.resource_id: u for u in (await db.execute(select(StaffUser).where(StaffUser.resource_id.is_not(None)))).scalars()}
    now = utcnow()
    away = set((await db.execute(select(Reservation.resource_id).where(
        Reservation.kind.in_([ReservationKind.leave, ReservationKind.away]), Reservation.status == ReservationStatus.active,
        Reservation.slot.op("&&")(func.tstzrange(now, now + timedelta(seconds=1)))))).scalars().all())
    return {"items": [{"id": o.id, "code": o.code, "name": o.name, "phone": users.get(o.id) and users[o.id].phone, "status": o.status,
                       "authorised_kinds": sorted(auth.get(o.id, [])), "user_id": users.get(o.id) and users[o.id].id,
                       "on_leave_now": o.id in away} for o in ops], "next_cursor": None}


@router.post("/operators/{operator_id}/leave", response_model=LeaveOut, status_code=201, tags=["fleet"],
             summary="Mark operator on leave / away (blocks allocation; affected bookings reassigned or flagged)")
async def add_leave(operator_id: uuid.UUID, body: LeaveIn, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    out = await svc.add_leave(db, actor, operator_id, body.start, body.end, body.kind, body.note)
    await db.commit()
    return out


@router.post("/weather-holds", response_model=WeatherHoldOut, status_code=201,
             summary="Weather hold on a date + villages (SCH-06): interrupts affected bookings and proposes new slots")
async def weather_hold(body: WeatherHoldIn, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    h = await svc.create_weather_hold(db, actor, body.on_date, body.village_ids, body.note)
    await db.commit()
    return svc.hold_out(h)


@router.post("/weather-holds/{hold_id}/approve", response_model=WeatherHoldOut, summary="Approve hold → notify farmers")
async def approve_hold(hold_id: uuid.UUID, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    h = await db.get(WeatherHold, hold_id)
    if not h:
        raise not_found("Weather hold")
    await svc.approve_weather_hold(db, actor, h)
    await db.commit()
    return svc.hold_out(h)


__all__ = ["router", "IST"]
