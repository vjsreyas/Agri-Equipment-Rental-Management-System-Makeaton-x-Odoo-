"""Maintenance, parts, tickets and the breakdown flow (MNT-01)."""
import uuid
from datetime import timedelta
from decimal import Decimal

from sqlalchemy import func, select, text

from app.audit.service import emit
from app.core import media, storage
from app.core.enums import (BookingState as B, ErrorCode, MediaPurpose as MP, ReservationStatus, ResourceKind, ResourceStatus, Role,
                            SseChannel as CH, TemplateKey, TicketKind, TicketState)
from app.core.errors import AppError, not_found
from app.core.timeutil import ist_today, utcnow
from app.fleet.models import Resource
from app.jobs.models import Job
from app.maintenance.models import Part, PartMovement, ServicePlan, ServiceTicket
from app.maintenance.status import band
from app.notify.service import queue_message
from app.scheduling import service as sched
from app.scheduling.models import Booking, Reservation, Service

TICKET_FLOW = {
    TicketState.open: {TicketState.in_progress, TicketState.waiting_parts, TicketState.resolved},
    TicketState.in_progress: {TicketState.waiting_parts, TicketState.resolved},
    TicketState.waiting_parts: {TicketState.in_progress, TicketState.resolved},
    TicketState.resolved: {TicketState.in_progress},  # reopen
    TicketState.released: set(),
}


def rref(r: Resource) -> dict:
    return {"id": r.id, "kind": r.kind, "code": r.code, "name": r.name}


def resource_out(r: Resource) -> dict:
    return {"id": r.id, "kind": r.kind, "code": r.code, "name": r.name, "status": r.status, "engine_hours": r.engine_hours, "specs": r.specs or {}}


# ---------------------------------------------------------------- fleet cards
async def fleet(db, kind: ResourceKind | None, status) -> list[dict]:
    q = select(Resource).where(Resource.kind.in_([ResourceKind.tractor, ResourceKind.combine, ResourceKind.rotavator,
                                                  ResourceKind.seed_drill, ResourceKind.straw_reaper])).order_by(Resource.kind, Resource.code)
    if kind:
        q = q.where(Resource.kind == kind)
    today = ist_today()
    plans = {p.resource_id: p for p in (await db.execute(select(ServicePlan))).scalars()}
    open_tk = {t.resource_id: t.id for t in (await db.execute(select(ServiceTicket).where(
        ServiceTicket.state != TicketState.released).order_by(ServiceTicket.opened_at))).scalars()}
    season_start = today.replace(month=6, day=1) if today.month >= 6 else today.replace(year=today.year - 1, month=6, day=1)
    hours = dict((await db.execute(text("""SELECT x.rid, SUM(EXTRACT(EPOCH FROM (j.ended_at - j.started_at)) / 3600.0)
        FROM job j CROSS JOIN LATERAL (VALUES (j.primary_resource_id), (j.operator_id)) AS x(rid)
        WHERE j.state = 'verified' AND j.started_at >= :s AND x.rid IS NOT NULL GROUP BY 1"""), {"s": season_start})).tuples().all())
    out = []
    for r in (await db.execute(q)).scalars():
        b = band(r.engine_hours, plans.get(r.id), today)
        if status and b["status"] != status:
            continue
        h = Decimal(str(hours.get(r.id) or 0)).quantize(Decimal("0.1"))
        avail = Decimal((today - season_start).days) * Decimal(8)
        out.append({"resource": resource_out(r), "service_status": b["status"], "next_service_hours": b["next_hours"],
                    "next_service_on": b["next_on"], "hours_overdue": b["hours_overdue"], "days_overdue": b["days_overdue"],
                    "open_ticket_id": open_tk.get(r.id), "blocked": r.status != ResourceStatus.active, "hours_this_season": h,
                    "utilisation_pct": round(float(h / avail * 100), 1) if avail else None})
    return out


# ---------------------------------------------------------------- tickets
async def impact(db, t: ServiceTicket) -> list[dict]:
    rows = (await db.execute(select(Booking).where(Booking.attention_reason == f"machine_down:{t.ref}").order_by(Booking.received_at))).scalars().all()
    out = []
    from app.notify.models import OutboxMessage
    for b in rows:
        farmer, _ = await sched._farmer_ref(db, b)
        service = await db.get(Service, b.service_id)
        alts = await sched.next_slots(db, b, service, 3) if b.state in (B.confirmed, B.rescheduled, B.waitlisted, B.interrupted) else []
        done = (await db.execute(select(OutboxMessage.id).where(OutboxMessage.dedupe_key == f"delay:{t.id}:{b.id}"))).first()
        out.append({"booking_id": b.id, "ref": b.ref, "farmer_name": farmer.name, "farmer_phone": farmer.phone,
                    "job_start": b.job_window and b.job_window.lower, "alternatives": alts, "notified": bool(done)})
    return out


async def ticket_out(db, t: ServiceTicket, with_impact: bool = True) -> dict:
    res = await db.get(Resource, t.resource_id)
    uses = (await db.execute(select(PartMovement, Part).join(Part, Part.id == PartMovement.part_id).where(
        PartMovement.ticket_id == t.id, PartMovement.qty < 0))).tuples().all()
    return {"id": t.id, "ref": t.ref, "resource": rref(res), "kind": t.kind, "state": t.state, "reason": t.reason,
            "photo_url": storage.get_url(t.photo_key), "location": t.location, "labour_paise": t.labour_paise,
            "parts": [{"part_id": p.id, "name": p.name, "qty": -m.qty, "unit_cost_paise": m.unit_cost_paise} for m, p in uses],
            "notes": t.notes, "opened_at": t.opened_at, "resolved_at": t.resolved_at, "released_at": t.released_at,
            "impact": await impact(db, t) if with_impact and t.kind == TicketKind.breakdown else []}


async def open_ticket(db, actor, resource_id, kind: TicketKind, reason: str, photo: str | None = None, job_id=None, location=None,
                      client_key: str | None = None) -> ServiceTicket:
    res = (await db.execute(select(Resource).where(Resource.id == resource_id).with_for_update())).scalar_one_or_none()
    if not res:
        raise not_found("Machine")
    await media.require(photo, MP.breakdown)
    t = ServiceTicket(resource_id=res.id, job_id=job_id, kind=kind, reason=reason, photo_key=photo, location=location,
                      reported_by=getattr(actor, "id", None), opened_at=utcnow(), client_key=client_key)
    db.add(t)
    res.status = ResourceStatus.down  # blocked from new assignments (load_ctx only plans active resources)
    await db.flush()
    await emit(db, actor, "machine.breakdown" if kind == TicketKind.breakdown else "service.due", "resource", res.id,
               channels=(CH.fleet, CH.board), data={"code": res.code, "ticket": t.ref, "reason": reason},
               after={"ticket": t.ref, "status": "down"})
    return t


async def report_breakdown(db, actor, body) -> dict:
    """Operator taps 'Breakdown': block the machine, flag affected bookings with alternatives, alert staff via SSE."""
    from app.jobs import service as jobs
    if not await jobs.claim(db, body.client_key, "breakdown", actor):
        t = (await db.execute(select(ServiceTicket).where(ServiceTicket.client_key == body.client_key))).scalar_one()
        res = await db.get(Resource, t.resource_id)
        return {"ticket_id": t.id, "ticket_ref": t.ref, "resource": rref(res), "affected": await impact(db, t)}
    if actor.role == Role.operator:
        mine = (await db.execute(select(Job.id).where(Job.operator_id == actor.resource_id, Job.primary_resource_id == body.resource_id).limit(1))).first()
        if not mine:
            raise AppError(ErrorCode.FORBIDDEN, "You can report only a machine on one of your jobs.")
    t = await open_ticket(db, actor, body.resource_id, TicketKind.breakdown, body.reason, body.photo_media_key, body.job_id,
                          body.gps.model_dump() if body.gps else None, body.client_key)
    now = utcnow()
    hit = (await db.execute(select(Reservation.booking_id).distinct().where(
        Reservation.resource_id == body.resource_id, Reservation.status == ReservationStatus.active, Reservation.booking_id.is_not(None),
        func.upper(Reservation.slot) > now))).scalars().all()
    for b in (await db.execute(select(Booking).where(Booking.id.in_(hit), Booking.state.in_(
            [B.confirmed, B.rescheduled, B.dispatched, B.in_progress])).order_by(Booking.received_at))).scalars().all():
        if b.state == B.in_progress:
            job = (await db.execute(select(Job).where(Job.booking_id == b.id))).scalar_one_or_none()
            if job and job.primary_resource_id == body.resource_id:
                await sched.transition(db, actor, b, B.interrupted, f"Breakdown {t.ref}: {body.reason}", promote=False)
        b.needs_attention, b.attention_reason = True, f"machine_down:{t.ref}"
        await emit(db, actor, "booking.attention", "booking", b.id, channels=(CH.board,), data={"ref": b.ref, "reason": b.attention_reason})
    await db.flush()
    res = await db.get(Resource, body.resource_id)
    return {"ticket_id": t.id, "ticket_ref": t.ref, "resource": rref(res), "affected": await impact(db, t)}


async def patch_ticket(db, actor, t: ServiceTicket, body) -> ServiceTicket:
    before = {"state": t.state, "labour_paise": t.labour_paise}
    if body.state and body.state != t.state:
        if body.state not in TICKET_FLOW[t.state]:
            raise AppError(ErrorCode.INVALID_TRANSITION, f"A ticket cannot move from {t.state} to {body.state}. Use /release to release it.",
                           {"current_state": t.state.value, "allowed": sorted(s.value for s in TICKET_FLOW[t.state])})
        t.state = body.state
        t.resolved_at = utcnow() if body.state == TicketState.resolved else None
    if body.labour_paise is not None:
        t.labour_paise = body.labour_paise
    if body.notes is not None:
        t.notes = body.notes
    for p in body.parts or []:
        part = await db.get(Part, p.part_id)
        if not part:
            raise not_found("Part")
        stock = (await db.execute(text("SELECT qty FROM v_part_stock WHERE part_id = :p"), {"p": part.id})).scalar() or 0
        if stock < p.qty:
            raise AppError(ErrorCode.CONFLICT, f"Only {stock} of {part.name} in stock.", {"in_stock": stock})
        db.add(PartMovement(part_id=part.id, ticket_id=t.id, qty=-p.qty, unit_cost_paise=part.unit_cost_paise, actor_id=actor.id,
                            note=f"Used on {t.ref}"))
    await db.flush()
    await emit(db, actor, "ticket.updated", "service_ticket", t.id, channels=(CH.fleet,), data={"ref": t.ref, "state": t.state},
               before=before, after={"state": t.state, "labour_paise": t.labour_paise})
    return t


async def release(db, actor, t: ServiceTicket) -> ServiceTicket:
    if t.state != TicketState.resolved:
        raise AppError(ErrorCode.INVALID_TRANSITION, "Mark the ticket resolved (repair done) before releasing the machine.",
                       {"current_state": t.state.value, "allowed": ["resolved"]})
    res = await db.get(Resource, t.resource_id)
    res.status = ResourceStatus.active
    t.state, t.released_at, t.released_by = TicketState.released, utcnow(), actor.id
    plan = (await db.execute(select(ServicePlan).where(ServicePlan.resource_id == res.id))).scalar_one_or_none()
    if plan and t.kind == TicketKind.preventive:
        plan.last_service_hours, plan.last_service_on = res.engine_hours, ist_today()
    await db.flush()
    await emit(db, actor, "machine.released", "resource", res.id, channels=(CH.fleet, CH.board), data={"code": res.code, "ticket": t.ref},
               after={"status": "active"})
    return t


async def notify_farmers(db, actor, t: ServiceTicket, booking_ids: list[uuid.UUID]) -> int:
    """Manager approval step: only now do farmers get the fixed Hindi delay message."""
    n = 0
    for bid in booking_ids:
        b = await db.get(Booking, bid)
        if not b or b.attention_reason != f"machine_down:{t.ref}":
            raise AppError(ErrorCode.VALIDATION_FAILED, "That booking is not affected by this breakdown.", {"booking_id": str(bid)})
        farmer, ref = await sched._farmer_ref(db, b)
        await queue_message(db, farmer.phone, TemplateKey.delay_notice, {"ref": ref}, farmer.id, dedupe_key=f"delay:{t.id}:{b.id}")
        n += 1
    await emit(db, actor, "ticket.farmers_notified", "service_ticket", t.id, data={"count": n}, after={"booking_ids": [str(x) for x in booking_ids]})
    return n


# ---------------------------------------------------------------- parts
async def part_out(db, p: Part) -> dict:
    qty = (await db.execute(text("SELECT qty FROM v_part_stock WHERE part_id = :p"), {"p": p.id})).scalar() or 0
    return {"id": p.id, "name": p.name, "unit": p.unit, "qty_in_stock": int(qty), "reorder_level": p.reorder_level,
            "below_reorder": qty <= p.reorder_level, "unit_cost_paise": p.unit_cost_paise, "fits_kinds": p.fits_kinds or []}


async def pre_season(db) -> dict:
    """Parts needed for the next season's forecast services vs stock. Forecast = machines of the kinds each part fits,
    one service per `interval_hours` of last season's verified hours (min 1 service per machine)."""
    today = ist_today()
    nxt = "kharif-%d" % (today.year + (1 if today.month >= 6 else 0))
    machines = (await db.execute(select(Resource))).scalars().all()
    plans = {p.resource_id: p for p in (await db.execute(select(ServicePlan))).scalars()}
    hours = dict((await db.execute(text("""SELECT j.primary_resource_id, SUM(EXTRACT(EPOCH FROM (j.ended_at - j.started_at)) / 3600.0)
        FROM job j WHERE j.state = 'verified' AND j.started_at > now() - interval '365 days' GROUP BY 1"""))).tuples().all())
    items = []
    for p in (await db.execute(select(Part).order_by(Part.name))).scalars():
        services = 0
        for m in machines:
            if m.kind.value in (p.fits_kinds or []):
                iv = plans.get(m.id) and plans[m.id].interval_hours
                services += max(1, int(Decimal(str(hours.get(m.id) or 0)) / Decimal(iv))) if iv else 1
        po = await part_out(db, p)
        need = services * p.per_service_qty
        items.append({"part": po, "needed_qty": need, "in_stock": po["qty_in_stock"], "shortfall": max(0, need - po["qty_in_stock"])})
    return {"season": nxt, "forecast_basis": "One service per machine plus one per service interval of last 12 months' verified hours",
            "items": items}


__all__ = ["timedelta"]
