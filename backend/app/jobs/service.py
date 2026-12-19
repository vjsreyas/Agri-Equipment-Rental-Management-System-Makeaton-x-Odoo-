"""Operator job execution (OPS-01), fuel (FUEL-01), disputes. Rules live here; routers stay thin."""
import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta
from decimal import ROUND_FLOOR, ROUND_HALF_UP, Decimal

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.audit.models import AuditEvent
from app.audit.service import emit
from app.auth.models import StaffUser
from app.config import service as cfg
from app.core import media, storage
from app.core.config import settings
from app.core.enums import (InvoiceState, BookingState as B, ConfirmMethod, DisputeState, DowntimeReason, ErrorCode, EvidenceKind, JobEventType as E,
                            JobState as J, MediaPurpose as MP, ReservationStatus, ResourceKind, Role, SseChannel as CH, TemplateKey)
from app.core.errors import AppError, not_found
from app.core.jobqueue import enqueue
from app.core.models import IdempotencyKey
from app.core.state import BOOKING, JOB, allowed, check
from app.core.timeutil import IST, ist_date, utcnow
from app.farmers import service as farmers
from app.farmers.models import Farmer, Field, Village
from app.fleet.models import Resource
from app.jobs.models import Dispute, Downtime, FuelAllocation, FuelEntry, Job, JobEvidence
from app.jobs.schemas import JobConfirmIn, JobEventIn
from app.notify.service import queue_message
from app.scheduling.models import Booking, Reservation, Service

IMPLEMENTS = {ResourceKind.rotavator, ResourceKind.seed_drill, ResourceKind.straw_reaper}


def rref(r: Resource | None) -> dict | None:
    return r and {"id": r.id, "kind": r.kind, "code": r.code, "name": r.name}


# ---------------------------------------------------------------- access + dedupe
async def load_job(db, user, job_id: uuid.UUID, lock: bool = True) -> Job:
    q = select(Job).where(Job.id == job_id)
    job = (await db.execute(q.with_for_update() if lock else q)).scalar_one_or_none()
    if job is None:
        raise not_found("Job")
    if user.role == Role.operator and job.operator_id != user.resource_id:  # service-layer check, not just the route
        raise AppError(ErrorCode.FORBIDDEN, "This job is not assigned to you.")
    return job


async def claim(db, client_key: str | None, kind: str, actor) -> bool:
    """True the first time a client draft key is seen. Replays return False and change nothing."""
    if not client_key:
        return True
    try:
        async with db.begin_nested():
            db.add(IdempotencyKey(key=f"draft:{client_key}", route=kind, actor_id=getattr(actor, "id", None), request_hash="draft"))
            await db.flush()
        return True
    except IntegrityError:
        return False


# ---------------------------------------------------------------- events
async def _evidence(db, job, kind: EvidenceKind, ev: JobEventIn, value=None, ocr=None, purpose: MP = MP.meter_photo) -> None:
    await media.require(ev.media_key, purpose)
    db.add(JobEvidence(job_id=job.id, kind=kind, media_key=ev.media_key, ocr_value=ocr if ocr is not None else ev.ocr_value,
                       value=value, gps=ev.gps.model_dump() if ev.gps else None, client_key=ev.client_key))


async def _booking_to(db, actor, b: Booking, to: B, reason: str | None = None) -> None:
    check(BOOKING, b.state, to)
    before = b.state
    b.state = to
    await db.flush()
    await emit(db, actor, f"booking.{to.value}", "booking", b.id, channels=(CH.board, CH.queue, CH.jobs),
               data={"ref": b.ref, "state": to}, before={"state": before}, after={"state": to}, reason=reason)


async def apply_event(db, actor, job: Job, ev: JobEventIn) -> bool:
    """Returns False when the draft was already applied. Never touches reservations."""
    if not await claim(db, ev.client_key, f"job_event:{ev.type}", actor):
        return False
    b = await db.get(Booking, job.booking_id)
    t = ev.type

    def need(cond, what):
        if not cond:
            raise AppError(ErrorCode.VALIDATION_FAILED, f"{what} is required for this step.", {"required": [what]})

    def go(to: J):
        check(JOB, job.state, to, "job")
        job.state = to

    if t == E.start_travel:
        go(J.travelling)
        job.travel_started_at = ev.at
        if b.state in (B.confirmed, B.rescheduled):
            await _booking_to(db, actor, b, B.dispatched)
    elif t == E.arrive:
        go(J.arrived)
        job.arrived_at = ev.at
    elif t == E.meter_start:
        if job.state not in (J.arrived, J.working):
            check(JOB, job.state, J.arrived, "job")
        need(ev.meter_value is not None, "meter_value")
        job.meter_start = ev.meter_value
        await _evidence(db, job, EvidenceKind.meter_start, ev, value=ev.meter_value)
    elif t == E.start_work:
        need(job.meter_start is not None, "meter_start")
        go(J.working)
        job.started_at = ev.at
        if b.state == B.dispatched:
            await _booking_to(db, actor, b, B.in_progress)
        await emit(db, actor, "job.started", "job", job.id, channels=(CH.jobs, CH.board),
                   data={"booking_ref": b.ref, "state": job.state}, after={"meter_start": str(job.meter_start)})
    elif t == E.downtime:
        if job.state not in (J.arrived, J.working):
            raise AppError(ErrorCode.INVALID_TRANSITION, "Downtime is logged while on site.", {"current_state": job.state.value})
        need(ev.downtime_reason is not None and ev.downtime_minutes is not None, "downtime_reason")
        conf = await cfg.get_all(db)
        db.add(Downtime(job_id=job.id, reason=ev.downtime_reason, minutes=ev.downtime_minutes, note=ev.note,
                        billable=bool(conf["downtime_default_billable"]), client_key=ev.client_key))
    elif t in (E.meter_end, E.end_work):
        if t == E.meter_end or ev.meter_value is not None:
            if job.state != J.working:
                check(JOB, job.state, J.work_ended, "job")
            need(ev.meter_value is not None, "meter_value")
            if job.meter_start is not None and ev.meter_value <= job.meter_start:
                raise AppError(ErrorCode.VALIDATION_FAILED, "End meter must be greater than the start meter. Check the photo and re-enter.",
                               {"fields": [{"field": "meter_value", "message": f"must be > {job.meter_start}"}]})
            job.meter_end = ev.meter_value
            await _evidence(db, job, EvidenceKind.meter_end, ev, value=ev.meter_value)
        if t == E.end_work:
            need(job.meter_end is not None, "meter_end")
            need(job.acres_done is not None, "area")
            go(J.work_ended)
            job.ended_at = ev.at
            job.end_gps = ev.gps.model_dump() if ev.gps else job.end_gps
            await _booking_to(db, actor, b, B.completed)
            await emit(db, actor, "job.completed", "job", job.id, channels=(CH.jobs, CH.board),
                       data={"booking_ref": b.ref, "state": job.state}, after={"meter_end": str(job.meter_end), "acres": str(job.acres_done)})
    elif t == E.area:
        if job.state not in (J.working, J.arrived):
            raise AppError(ErrorCode.INVALID_TRANSITION, "Record the area while on site.", {"current_state": job.state.value})
        need(ev.area_value is not None, "area_value")
        unit = ev.area_unit
        if unit is None or unit.value == "acre":
            acres = Decimal(ev.area_value).quantize(Decimal("0.001"), ROUND_HALF_UP)
        else:
            farmer = await db.get(Farmer, b.farmer_id)
            vid = b.village_id or farmer.village_id
            v = vid and await db.get(Village, vid)
            if not v:
                raise AppError(ErrorCode.UNKNOWN_UNIT, "The village (district) is unknown, so the unit cannot be converted.")
            _, acres = await farmers.to_acres(db, v.district, unit, ev.area_value)
        job.acres_done = acres
        await _evidence(db, job, EvidenceKind.field, ev, value=acres, purpose=MP.field_photo)
    await db.flush()
    await emit(db, actor, f"job.{t.value}", "job", job.id, audit=True, after={"at": ev.at, "client_key": ev.client_key})
    return True


# ---------------------------------------------------------------- farmer confirmation
def _otp_hash(job_id, otp: str) -> str:
    return hmac.new(settings.jwt_secret.encode(), f"{job_id}:{otp}".encode(), hashlib.sha256).hexdigest()


def mask(phone: str) -> str:
    return phone[:3] + "*" * max(len(phone) - 7, 0) + phone[-4:]


async def send_otp(db, actor, job: Job) -> dict:
    if job.state != J.work_ended:
        raise AppError(ErrorCode.INVALID_TRANSITION, "The OTP is sent after the work has ended.", {"current_state": job.state.value})
    now = utcnow()
    if job.otp_locked_until and job.otp_locked_until > now:
        raise AppError(ErrorCode.RATE_LIMITED, "Too many wrong codes. Try again later.",
                       {"retry_after_s": int((job.otp_locked_until - now).total_seconds())})
    ttl = timedelta(minutes=settings.otp_ttl_minutes)
    if job.otp_expires_at and job.otp_expires_at - ttl > now - timedelta(seconds=30):
        raise AppError(ErrorCode.RATE_LIMITED, "An OTP was just sent. Wait 30 seconds before asking for another.", {"retry_after_s": 30})
    b = await db.get(Booking, job.booking_id)
    farmer = await db.get(Farmer, b.farmer_id)
    otp = f"{secrets.randbelow(10000):04d}"
    job.otp_hash, job.otp_expires_at = _otp_hash(job.id, otp), now + ttl
    await db.flush()
    await queue_message(db, farmer.phone, TemplateKey.otp, {"otp": otp, "ref": b.ref}, farmer.id,
                        dedupe_key=f"otp:{job.id}:{job.otp_expires_at.isoformat()}")
    return {"sent": True, "expires_at": job.otp_expires_at, "masked_phone": mask(farmer.phone)}


async def _verify(db, actor, job: Job, b: Booking, method: ConfirmMethod, photo: str | None) -> None:
    now = utcnow()
    job.state, job.confirm_method, job.farmer_confirmed_at = J.verified, method, now
    job.otp_hash = None
    if photo:
        db.add(JobEvidence(job_id=job.id, kind=EvidenceKind.farmer, media_key=photo))
    await _booking_to(db, actor, b, B.verified)
    primary = job.primary_resource_id and await db.get(Resource, job.primary_resource_id)
    if primary and job.meter_end is not None:
        primary.engine_hours = max(Decimal(primary.engine_hours or 0), Decimal(job.meter_end))  # MNT-01: hours come from verified readings
    await emit(db, actor, "job.verified", "job", job.id, channels=(CH.jobs, CH.board), data={"booking_ref": b.ref, "state": job.state},
               after={"method": method.value})
    svc = await db.get(Service, b.service_id)
    if svc.code.value == "combine":
        await enqueue(db, "straw_reaper_prompt", {"job_id": str(job.id)}, dedupe_key=f"straw_reaper:{job.id}")


async def confirm_job(db, actor, job: Job, body: JobConfirmIn) -> AppError | None:
    """Returns an error to raise AFTER the caller commits (so wrong-OTP counters and lockouts persist)."""
    if not await claim(db, body.client_key, "job_confirm", actor):
        return None
    if job.state != J.work_ended:
        raise AppError(ErrorCode.INVALID_TRANSITION, "The farmer confirms after the work has ended.", {"current_state": job.state.value})
    b = await db.get(Booking, job.booking_id)
    now = utcnow()
    if body.method == ConfirmMethod.otp:
        if job.otp_locked_until and job.otp_locked_until > now:
            return AppError(ErrorCode.RATE_LIMITED, "Too many wrong codes. Try again later.",
                            {"retry_after_s": int((job.otp_locked_until - now).total_seconds())})
        if not (job.otp_hash and job.otp_expires_at and job.otp_expires_at > now):
            return AppError(ErrorCode.VALIDATION_FAILED, "No valid OTP. Send a new one to the farmer.", {"required": ["otp"]})
        if not body.otp or not hmac.compare_digest(job.otp_hash, _otp_hash(job.id, body.otp)):
            job.otp_attempts += 1
            left = settings.lockout_max_fails - job.otp_attempts
            if left <= 0:
                job.otp_locked_until, job.otp_attempts, job.otp_hash = now + timedelta(minutes=settings.lockout_minutes), 0, None
                await emit(db, actor, "job.otp_locked", "job", job.id, data={"booking_ref": b.ref})
                return AppError(ErrorCode.RATE_LIMITED, f"Too many wrong codes. Locked for {settings.lockout_minutes} minutes.",
                                {"retry_after_s": settings.lockout_minutes * 60})
            return AppError(ErrorCode.VALIDATION_FAILED, "Wrong OTP.", {"attempts_left": left})
        job.otp_attempts = 0
        await _verify(db, actor, job, b, ConfirmMethod.otp, None)
    elif body.method == ConfirmMethod.tap_photo:
        if not body.photo_media_key:
            raise AppError(ErrorCode.VALIDATION_FAILED, "Photograph the farmer with the field.", {"required": ["photo_media_key"]})
        await media.require(body.photo_media_key, MP.farmer_photo)
        await _verify(db, actor, job, b, ConfirmMethod.tap_photo, body.photo_media_key)
    else:
        if not (body.refusal_reason and body.refusal_reason.strip()):
            raise AppError(ErrorCode.REASON_REQUIRED, "Write why the farmer refused.", {"required": ["refusal_reason"]})
        job.state, job.confirm_method = J.disputed, ConfirmMethod.refused
        await _booking_to(db, actor, b, B.disputed, body.refusal_reason)
        db.add(Dispute(farmer_id=b.farmer_id, job_id=job.id, reason=body.refusal_reason))
        await emit(db, actor, "job.disputed", "job", job.id, channels=(CH.jobs, CH.board),
                   data={"booking_ref": b.ref, "state": job.state}, reason=body.refusal_reason)
    await db.flush()
    return None


# ---------------------------------------------------------------- disputes
async def resolve_dispute(db, actor, d: Dispute, body) -> Dispute:
    from app.tools import service as tools
    if d.state == DisputeState.resolved:
        raise AppError(ErrorCode.CONFLICT, "This dispute is already resolved.")
    if d.job_id:
        job = (await db.execute(select(Job).where(Job.id == d.job_id).with_for_update())).scalar_one()
        b = await db.get(Booking, job.booking_id)
        if body.acres_agreed is not None:
            job.acres_done = body.acres_agreed
        if body.hours_agreed is not None and job.meter_end is not None:
            actual = Decimal(job.meter_end) - Decimal(job.meter_start)
            if body.hours_agreed > actual:
                raise AppError(ErrorCode.VALIDATION_FAILED, "Agreed hours cannot exceed the recorded meter hours.")
            cut = int(((actual - body.hours_agreed) * 60).to_integral_value())
            if cut > 0:
                db.add(Downtime(job_id=job.id, reason=DowntimeReason.other, minutes=cut, billable=False, approved_by=actor.id,
                                approved_at=utcnow(), note=f"Dispute settlement: {body.resolution}"))
        if job.state == J.disputed:
            job.state, job.farmer_confirmed_at = J.verified, utcnow()
            await _booking_to(db, actor, b, B.verified, body.resolution)
            await emit(db, actor, "job.verified", "job", job.id, channels=(CH.jobs, CH.board),
                       data={"booking_ref": b.ref, "state": job.state}, reason=body.resolution)
            svc = await db.get(Service, b.service_id)
            if svc.code.value == "combine":
                await enqueue(db, "straw_reaper_prompt", {"job_id": str(job.id)}, dedupe_key=f"straw_reaper:{job.id}")
    elif d.checkout_id:
        await tools.settle_damage_dispute(db, actor, d.checkout_id, body.damage_paise or 0)
    d.state, d.resolution, d.resolved_by, d.resolved_at = DisputeState.resolved, body.resolution, actor.id, utcnow()
    await emit(db, actor, "dispute.resolved", "dispute", d.id, channels=(CH.jobs,), after={"resolution": body.resolution})
    return d


async def dispute_out(db, d: Dispute) -> dict:
    f = await db.get(Farmer, d.farmer_id)
    return {"id": d.id, "farmer_id": d.farmer_id, "farmer_name": f.name, "job_id": d.job_id, "checkout_id": d.checkout_id,
            "invoice_id": d.invoice_id, "reason": d.reason, "state": d.state, "resolution": d.resolution, "created_at": d.created_at,
            "resolved_at": d.resolved_at}


async def approve_downtime(db, actor, d: Downtime, approve: bool, billable: bool | None) -> Downtime:
    if billable is not None:
        d.billable = billable
    if approve:
        d.approved_by, d.approved_at = actor.id, utcnow()
    await db.flush()
    await emit(db, actor, "downtime.approved", "downtime", d.id, after={"billable": d.billable, "approved": approve})
    return d


# ---------------------------------------------------------------- read models
def hours_of(job: Job) -> Decimal | None:
    return Decimal(job.meter_end) - Decimal(job.meter_start) if job.meter_end is not None and job.meter_start is not None else None


async def _implement_of(db, booking_id) -> Resource | None:
    rows = (await db.execute(select(Resource).join(Reservation, Reservation.resource_id == Resource.id).where(
        Reservation.booking_id == booking_id, Reservation.status == ReservationStatus.active, Resource.kind.in_(IMPLEMENTS)))).scalars().all()
    return rows[0] if rows else None


def next_step(job: Job) -> str | None:
    s = job.state
    if s == J.assigned:
        return "start_travel"
    if s == J.travelling:
        return "arrive"
    if s == J.arrived:
        return "meter_start" if job.meter_start is None else "start_work"
    if s == J.working:
        return "meter_end" if job.meter_end is None else "area" if job.acres_done is None else "end_work"
    if s == J.work_ended:
        return "confirm" if job.otp_hash else "send_otp"
    return None


async def op_job_out(db, job: Job) -> dict:
    b = await db.get(Booking, job.booking_id)
    farmer = await db.get(Farmer, b.farmer_id)
    v = b.village_id and await db.get(Village, b.village_id) or (farmer.village_id and await db.get(Village, farmer.village_id))
    svc = await db.get(Service, b.service_id)
    fld = b.field_id and await db.get(Field, b.field_id)
    win = b.job_window
    return {"id": job.id, "booking_id": b.id, "booking_ref": b.ref, "state": job.state, "service_code": svc.code,
            "farmer": {"name": farmer.name, "phone": farmer.phone, "village": v and v.name, "village_hi": v and v.name_hi},
            "field": {"label": fld.label if fld else None, "lat": b.site_lat, "lng": b.site_lng, "acres": b.acres,
                      "raw": f"{fld.raw_area.normalize():f} {fld.raw_unit.value}" if fld else None},
            "machine": rref(job.primary_resource_id and await db.get(Resource, job.primary_resource_id)),
            "implement": rref(await _implement_of(db, b.id)), "window_start": win and win.lower, "window_end": win and win.upper,
            "expected_minutes": int((win.upper - win.lower).total_seconds() / 60) if win else 0, "distance_km": None,
            "meter_start": job.meter_start, "meter_end": job.meter_end, "acres_done": job.acres_done,
            "next_step": next_step(job), "otp_sent": bool(job.otp_hash)}


async def my_jobs(db, user, now: datetime | None = None) -> list[dict]:
    now = now or utcnow()
    today = ist_date(now)
    q = (select(Job).join(Booking, Booking.id == Job.booking_id)
         .where(Job.state.in_([J.assigned, J.travelling, J.arrived, J.working, J.work_ended, J.disputed]))
         .order_by(func.lower(Booking.job_window)))
    if user.role == Role.operator:
        q = q.where(Job.operator_id == user.resource_id)
    out = []
    for job in (await db.execute(q)).scalars():
        b = await db.get(Booking, job.booking_id)
        d = b.job_window and ist_date(b.job_window.lower)
        if d and d > today + timedelta(days=1):
            continue
        if d and d < today and job.state == J.assigned:
            continue  # stale, never started
        out.append(await op_job_out(db, job))
    return out


async def job_out(db, job: Job) -> dict:
    b = await db.get(Booking, job.booking_id)
    farmer = await db.get(Farmer, b.farmer_id)
    v = b.village_id and await db.get(Village, b.village_id)
    svc = await db.get(Service, b.service_id)
    evs = (await db.execute(select(JobEvidence).where(JobEvidence.job_id == job.id).order_by(JobEvidence.created_at))).scalars().all()
    dts = (await db.execute(select(Downtime).where(Downtime.job_id == job.id).order_by(Downtime.created_at))).scalars().all()
    fuel = (await db.execute(select(FuelAllocation).where(FuelAllocation.job_id == job.id))).scalars().all()
    tl = (await db.execute(select(AuditEvent).where(AuditEvent.entity_id == job.id, AuditEvent.entity == "job")
                           .order_by(AuditEvent.created_at))).scalars().all()
    users = {u.id: u.name for u in (await db.execute(select(StaffUser).where(StaffUser.id.in_({e.actor_id for e in tl if e.actor_id})))).scalars()} if tl else {}
    from app.billing.models import Invoice, InvoiceLine
    inv = (await db.execute(select(InvoiceLine.invoice_id).join(Invoice).where(InvoiceLine.job_id == job.id, Invoice.state != InvoiceState.void).limit(1))).scalar()
    hrs = hours_of(job)
    nonbill = sum((d.minutes for d in dts if d.approved_by and not d.billable), 0)
    otp = "verified" if job.confirm_method == ConfirmMethod.otp and job.state == J.verified else \
        "failed" if job.otp_locked_until and job.otp_locked_until > utcnow() else "sent" if job.otp_hash else "none"
    return {"id": job.id, "booking_id": b.id, "booking_ref": b.ref, "booking_state": b.state, "state": job.state, "service_code": svc.code,
            "farmer_id": farmer.id, "farmer_name": farmer.name, "village_name": v and v.name,
            "operator": rref(job.operator_id and await db.get(Resource, job.operator_id)),
            "machine": rref(job.primary_resource_id and await db.get(Resource, job.primary_resource_id)),
            "implement": rref(await _implement_of(db, b.id)), "window_start": b.job_window and b.job_window.lower,
            "window_end": b.job_window and b.job_window.upper, "travel_started_at": job.travel_started_at, "arrived_at": job.arrived_at,
            "started_at": job.started_at, "ended_at": job.ended_at, "meter_start": job.meter_start, "meter_end": job.meter_end,
            "hours": hrs, "billable_hours": None if hrs is None else max(Decimal(0), hrs - Decimal(nonbill) / 60),
            "acres_done": job.acres_done, "confirm_method": job.confirm_method, "farmer_confirmed_at": job.farmer_confirmed_at,
            "otp_status": otp,
            "evidence": [{"id": e.id, "kind": e.kind, "media_url": storage.get_url(e.media_key), "ocr_value": e.ocr_value, "value": e.value,
                          "gps": e.gps, "created_at": e.created_at} for e in evs],
            "downtime": [{"id": d.id, "job_id": d.job_id, "reason": d.reason, "minutes": d.minutes, "billable": d.billable,
                          "approved_by": d.approved_by, "approved_at": d.approved_at, "note": d.note} for d in dts],
            "fuel": [{"fuel_entry_id": a.fuel_entry_id, "job_id": a.job_id, "share": a.share, "amount_paise": a.amount_paise} for a in fuel],
            "timeline": [{"at": e.created_at, "action": e.action, "actor_name": users.get(e.actor_id),
                          "detail": ", ".join(f"{k} {v}" for k, v in (e.after or {}).items() if k != "client_key")[:120] or None} for e in tl],
            "invoice_id": inv}


# ---------------------------------------------------------------- fuel
def _split(total: int, weights: list[Decimal]) -> list[int]:
    """Largest-remainder split: parts sum to `total` exactly."""
    W = sum(weights)
    raw = [Decimal(total) * w / W for w in weights]
    parts = [int(x.to_integral_value(ROUND_FLOOR)) for x in raw]
    order = sorted(range(len(raw)), key=lambda i: raw[i] - parts[i], reverse=True)
    for i in order[: total - sum(parts)]:
        parts[i] += 1
    return parts


async def _lph_series(db, resource_id, upto: datetime | None = None, n: int = 6) -> list[tuple[FuelEntry, Decimal | None]]:
    q = select(FuelEntry).where(FuelEntry.resource_id == resource_id).order_by(FuelEntry.filled_at, FuelEntry.created_at)
    if upto:
        q = q.where(FuelEntry.filled_at <= upto)
    rows = list((await db.execute(q)).scalars().all())[-n:]
    out, prev = [], None
    for r in rows:
        lph = None
        if prev and prev.meter is not None and r.meter is not None and r.meter > prev.meter:
            lph = (Decimal(r.litres) / (Decimal(r.meter) - Decimal(prev.meter))).quantize(Decimal("0.01"))
        out.append((r, lph))
        prev = r
    return out


async def log_fuel(db, actor, body) -> FuelEntry:
    if not await claim(db, body.client_key, "fuel", actor):
        return (await db.execute(select(FuelEntry).where(FuelEntry.client_key == body.client_key))).scalar_one()
    res = await db.get(Resource, body.resource_id)
    if not res:
        raise not_found("Machine")
    if actor.role == Role.operator:
        mine = (await db.execute(select(Job.id).where(Job.operator_id == actor.resource_id, Job.primary_resource_id == res.id).limit(1))).first()
        if not mine:
            raise AppError(ErrorCode.FORBIDDEN, "You can log diesel only for a machine on one of your jobs.")
    await media.require(body.receipt_media_key, MP.receipt)
    total = int((Decimal(body.litres) * body.price_per_litre_paise).to_integral_value(ROUND_HALF_UP))
    prev = (await db.execute(select(FuelEntry).where(FuelEntry.resource_id == res.id, FuelEntry.filled_at < body.filled_at)
                             .order_by(FuelEntry.filled_at.desc()).limit(1))).scalar_one_or_none()
    e = FuelEntry(resource_id=res.id, operator_id=actor.resource_id if actor.role == Role.operator else None, job_id=body.job_id,
                  litres=body.litres, price_paise=body.price_per_litre_paise, total_paise=total, meter=body.meter,
                  receipt_key=body.receipt_media_key, filled_at=body.filled_at, client_key=body.client_key)
    db.add(e)
    await db.flush()
    # unusual consumption: litres per engine hour vs the machine's rolling average
    series = await _lph_series(db, res.id, body.filled_at)
    this = next((v for r, v in series if r.id == e.id), None)
    hist = [v for r, v in series if r.id != e.id and v is not None]
    if this is not None and hist:
        avg = sum(hist) / len(hist)
        e.unusual = this > avg * (1 + Decimal(str(settings.fuel_unusual_pct)) / 100)
    # allocation: explicit job, else jobs of this machine finished since the previous fill (each job once)
    jobs: list[Job]
    if body.job_id:
        jobs = [await db.get(Job, body.job_id)]
    else:
        q = select(Job).where(Job.primary_resource_id == res.id, Job.ended_at.is_not(None), Job.ended_at <= body.filled_at,
                              ~Job.id.in_(select(FuelAllocation.job_id)))
        if prev:
            q = q.where(Job.ended_at > prev.filled_at)
        jobs = list((await db.execute(q.order_by(Job.ended_at))).scalars().all())
    weights = []
    for j in jobs:
        h = hours_of(j) or (Decimal(str((j.ended_at - j.started_at).total_seconds() / 3600)) if j.started_at and j.ended_at else Decimal(0))
        weights.append(h)
    if jobs and sum(weights) > 0:
        for j, share, amt in zip(jobs, [w / sum(weights) for w in weights], _split(total, weights)):
            db.add(FuelAllocation(fuel_entry_id=e.id, job_id=j.id, share=share.quantize(Decimal("0.000001")), amount_paise=amt))
    await db.flush()
    await emit(db, actor, "fuel.logged", "fuel_entry", e.id, channels=(CH.fleet,), data={"code": res.code, "unusual": e.unusual},
               after={"litres": str(e.litres), "total_paise": total})
    return e


async def fuel_out(db, e: FuelEntry) -> dict:
    res = await db.get(Resource, e.resource_id)
    allocs = (await db.execute(select(FuelAllocation).where(FuelAllocation.fuel_entry_id == e.id))).scalars().all()
    series = await _lph_series(db, e.resource_id, e.filled_at, 6)
    this = next((v for r, v in series if r.id == e.id), None)
    hist = [v for r, v in series if r.id != e.id and v is not None]
    return {"id": e.id, "resource": rref(res), "litres": e.litres, "price_per_litre_paise": e.price_paise, "total_paise": e.total_paise,
            "meter": e.meter, "filled_at": e.filled_at, "unusual": e.unusual, "litres_per_hour": this,
            "rolling_avg_lph": (sum(hist) / len(hist)).quantize(Decimal("0.01")) if hist else None,
            "allocations": [{"fuel_entry_id": a.fuel_entry_id, "job_id": a.job_id, "share": a.share, "amount_paise": a.amount_paise} for a in allocs],
            "receipt_url": storage.get_url(e.receipt_key)}


__all__ = ["allowed", "IST"]
