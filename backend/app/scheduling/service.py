"""Scheduling engine (SCH-01..05).

`confirm_booking` is the ONLY function that creates reservation rows for a booking (new, reschedule, reassign,
promotion). The database exclusion constraint is the referee; this module just proposes plans and retries.
"""
import json
import math
import uuid
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.exc import DBAPIError

from app.audit.service import emit
from app.auth.models import StaffUser
from app.config import service as cfg
from app.core.enums import (BillingUnit, BookingState as B, ConflictPolicy, ErrorCode, InboundSource, JobState,
                            QueueOverrideReason, RequestState, ReservationKind as RK, ReservationStatus, ResourceKind,
                            ResourceStatus, SseChannel as CH, TemplateKey)
from app.core.errors import AppError, not_found
from app.core.jobqueue import enqueue
from app.core.links import public_url
from app.core.state import ACTIVE_BOOKING, BOOKING, EVIDENCE_DRIVEN, check
from app.core.timeutil import IST, days, fmt_ist, ist_at, ist_date, ist_today, utcnow
from app.farmers.models import Farmer, FarmerGroup, Field, Village
from app.fleet.models import Compatibility, OperatorAuth, Resource
from app.intake.models import Request
from app.jobs.models import Job
from app.notify.service import queue_message
from app.notify.templates import SERVICE_HI, inr
from app.scheduling.models import Booking, QueueOverride, Reservation, Service, Tariff, WeatherHold

CONFLICT_STATES = {"23P01", "40P01"}  # exclusion_violation, deadlock_detected
MAX_ATTEMPTS = 30
MACHINE_KINDS = {ResourceKind.tractor, ResourceKind.combine, ResourceKind.tool}


# ---------------------------------------------------------------- geometry & durations
def haversine_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lng1, lat2, lng2 = map(math.radians, (*a, *b))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 2 * 6371.0 * math.asin(math.sqrt(h))


def travel_minutes(km: float, conf: dict) -> int:
    return math.ceil(km * conf["road_factor"] / conf["avg_speed_kmph"] * 60) if km > 0 else 0


def duration_minutes(service: Service, acres: Decimal | None, conf: dict) -> int:
    if service.work_rate_acres_per_hour is None:  # tools: whole working day
        s, e = (int(x[:2]) * 60 + int(x[3:]) for x in (conf["working_hours_start"], conf["working_hours_end"]))
        return e - s
    work = math.ceil(float(acres or 1) / float(service.work_rate_acres_per_hour) * 60)
    return 5 * math.ceil((work + service.setup_minutes) / 5)


def _ceil_step(dt: datetime, step: int) -> datetime:
    epoch = int(dt.timestamp())
    return datetime.fromtimestamp(math.ceil(epoch / (step * 60)) * step * 60, tz=dt.tzinfo)


# ---------------------------------------------------------------- context
@dataclass
class Block:
    start: datetime
    end: datetime
    kind: RK
    leg: str | None
    booking_id: uuid.UUID | None
    site: tuple[float, float] | None


@dataclass
class Plan:
    start: datetime
    end: datetime
    tb: int
    ta: int
    km: float
    resources: list[Resource]

    @property
    def reserved_from(self):
        return self.start - timedelta(minutes=self.tb)

    @property
    def reserved_to(self):
        return self.end + timedelta(minutes=self.ta)


@dataclass
class Ctx:
    conf: dict
    service: Service
    primaries: list[Resource]
    implements: list[Resource] | None
    operators: list[Resource] | None
    compat: set[tuple[uuid.UUID, uuid.UUID]]
    auth: dict[uuid.UUID, set[str]]
    busy: dict[uuid.UUID, list[Block]] = field(default_factory=dict)
    overdue: dict[uuid.UUID, str] = field(default_factory=dict)  # machines past their service interval (MNT-01)

    def warnings(self, pl: "Plan") -> list[str]:
        return [f"service_overdue:{self.overdue[r.id]}" for r in pl.resources if r.id in self.overdue]

    @property
    def depot(self):
        return (self.conf["depot_lat"], self.conf["depot_lng"])

    def free(self, rid, a: datetime, b: datetime) -> bool:
        for blk in self.busy.get(rid, ()):
            if blk.start < b and blk.end > a and not (blk.kind == RK.travel and blk.leg == "return"):
                return False
        return True

    def origin(self, rid, s: datetime) -> tuple[float, float]:
        """Previous job's site on the same IST day, else the depot."""
        best = None
        for blk in self.busy.get(rid, ()):
            if blk.kind == RK.job and blk.end <= s and ist_date(blk.end) == ist_date(s) and blk.site:
                if best is None or blk.end > best.end:
                    best = blk
        return best.site if best else self.depot

    def tb(self, r: Resource | None, s, site) -> int:
        return travel_minutes(haversine_km(self.origin(r.id, s), site), self.conf) if r else 0

    def plans_at(self, s: datetime, dur: int, site, best_per_primary: bool = True) -> list[Plan]:
        e = s + timedelta(minutes=dur)
        ta = travel_minutes(haversine_km(site, self.depot), self.conf)
        day_start = ist_at(ist_date(s), self.conf["working_hours_start"])
        out: list[Plan] = []
        for p in self.primaries:
            tbp = self.tb(p, s, site)
            if s - timedelta(minutes=tbp) < day_start or not self.free(p.id, s - timedelta(minutes=tbp), e + timedelta(minutes=ta)):
                continue
            mine: list[Plan] = []
            for i in (self.implements if self.implements is not None else [None]):
                if i is not None and (p.id, i.id) not in self.compat:
                    continue
                tbi = self.tb(i, s, site)
                if i is not None and not self.free(i.id, s - timedelta(minutes=max(tbp, tbi)), e + timedelta(minutes=ta)):
                    continue
                for o in (self.operators if self.operators is not None else [None]):
                    if o is not None and p.kind not in self.auth.get(o.id, set()):
                        continue
                    tb = max(tbp, tbi, self.tb(o, s, site))
                    a, b = s - timedelta(minutes=tb), e + timedelta(minutes=ta)
                    if a < day_start:
                        continue
                    res = [x for x in (p, i, o) if x is not None]
                    if all(self.free(x.id, a, b) for x in res):
                        km = haversine_km(self.origin(p.id, s), site) * self.conf["road_factor"]
                        mine.append(Plan(s, e, tb, ta, round(km, 1), res))
                if mine and best_per_primary and i is not None:
                    break
            mine.sort(key=lambda pl: (pl.tb, [r.code for r in pl.resources]))
            out.extend(mine[:1] if best_per_primary else mine)
        out.sort(key=lambda pl: (pl.tb, [r.code for r in pl.resources]))
        return out

    def explicit_plan(self, s: datetime, dur: int, site, resources: list[Resource]) -> Plan:
        need = sorted(self.service.bundle)
        if sorted(r.kind.value for r in resources) != need:
            raise AppError(ErrorCode.VALIDATION_FAILED, f"This service needs exactly: {', '.join(need)}.")
        p = next(r for r in resources if r.kind.value == self.service.bundle[0])
        imp = next((r for r in resources if r.kind.value not in (self.service.bundle[0], "operator")), None)
        op = next((r for r in resources if r.kind == ResourceKind.operator), None)
        if any(r.status != ResourceStatus.active for r in resources):
            raise AppError(ErrorCode.VALIDATION_FAILED, "A chosen resource is down or retired.")
        if imp and (p.id, imp.id) not in self.compat:
            raise AppError(ErrorCode.VALIDATION_FAILED, f"{imp.code} is not compatible with {p.code}.")
        if op and p.kind not in self.auth.get(op.id, set()):
            raise AppError(ErrorCode.VALIDATION_FAILED, f"{op.code} is not authorised for {p.kind}.")
        tb = max(self.tb(r, s, site) for r in resources)
        ta = travel_minutes(haversine_km(site, self.depot), self.conf)
        km = haversine_km(self.origin(p.id, s), site) * self.conf["road_factor"]
        return Plan(s, s + timedelta(minutes=dur), tb, ta, round(km, 1), resources)

    def suggest(self, site, dur: int, d_from: date, d_to: date, count: int, not_before: datetime | None) -> list[Plan]:
        """Earliest feasible plans; one per primary machine per overlapping window."""
        step = int(self.conf["slot_step_minutes"])
        holidays = {str(h) for h in self.conf.get("holidays", [])}
        chosen: list[Plan] = []
        for d in days(d_from, d_to):
            if str(d) in holidays:
                continue
            ds, de = ist_at(d, self.conf["working_hours_start"]), ist_at(d, self.conf["working_hours_end"])
            s = ds if not not_before or not_before <= ds else _ceil_step(not_before, step)
            long_job = dur > (de - ds).total_seconds() / 60
            while s + timedelta(minutes=dur) <= de or (long_job and s == ds):
                for pl in self.plans_at(s, dur, site):
                    clash = any(c.resources[0].id == pl.resources[0].id and c.reserved_from < pl.reserved_to
                                and pl.reserved_from < c.reserved_to for c in chosen)
                    if not clash:
                        chosen.append(pl)
                        if len(chosen) >= count:
                            return chosen
                s += timedelta(minutes=step)
                if long_job:
                    break
        return chosen


async def load_ctx(db, service: Service, lo: datetime, hi: datetime, exclude_booking: uuid.UUID | None = None) -> Ctx:
    conf = await cfg.get_all(db)
    kinds = list(service.bundle)
    res = (await db.execute(select(Resource).where(Resource.kind.in_(kinds), Resource.status == ResourceStatus.active)
                            .order_by(Resource.code))).scalars().all()
    from app.maintenance.status import overdue_map
    overdue = await overdue_map(db, ist_today())
    if conf.get("overdue_service_policy") == "block":
        res = [r for r in res if r.id not in overdue]
    by_kind: dict[str, list[Resource]] = {}
    for r in res:
        by_kind.setdefault(r.kind.value, []).append(r)
    primary_kind = kinds[0]
    impl_kind = next((k for k in kinds if k not in (primary_kind, "operator")), None)
    ids = [r.id for r in res]
    compat = set((await db.execute(select(Compatibility.tractor_id, Compatibility.implement_id))).tuples().all())
    auth: dict[uuid.UUID, set[str]] = {}
    for oid, k in (await db.execute(select(OperatorAuth.operator_id, OperatorAuth.resource_kind))).tuples().all():
        auth.setdefault(oid, set()).add(k.value)
    ctx = Ctx(conf, service, by_kind.get(primary_kind, []), by_kind.get(impl_kind, []) if impl_kind else None,
              by_kind.get("operator", []) if "operator" in kinds else None, compat, auth, overdue=overdue)
    q = (select(Reservation, Booking.site_lat, Booking.site_lng).outerjoin(Booking, Booking.id == Reservation.booking_id)
         .where(Reservation.resource_id.in_(ids), Reservation.status == ReservationStatus.active,
                Reservation.slot.op("&&")(func.tstzrange(lo - timedelta(days=1), hi + timedelta(days=1)))))
    if exclude_booking:
        q = q.where(or_(Reservation.booking_id.is_(None), Reservation.booking_id != exclude_booking))
    for r, lat, lng in (await db.execute(q)).tuples().all():
        ctx.busy.setdefault(r.resource_id, []).append(
            Block(r.slot.lower, r.slot.upper, r.kind, r.leg, r.booking_id, (lat, lng) if lat is not None else None))
    return ctx


# ---------------------------------------------------------------- quotes
async def tariff_for(db, service_id, on: date, required: bool = True) -> Tariff | None:
    t = (await db.execute(select(Tariff).where(Tariff.service_id == service_id, Tariff.valid_from <= on, Tariff.valid_to >= on)
                          .order_by(Tariff.valid_from.desc()).limit(1))).scalar_one_or_none()
    if not t and required:
        raise AppError(ErrorCode.NO_TARIFF, "No tariff covers this date. Add one in Settings → Tariffs.")
    return t


async def build_quote(db, service: Service, acres: Decimal | None, on: date, group_id=None) -> dict:
    t = await tariff_for(db, service.id, on)
    if service.billing_unit == BillingUnit.acre:
        qty = Decimal(acres or 0)
    elif service.billing_unit == BillingUnit.hour:
        qty = (Decimal(acres or 1) / Decimal(service.work_rate_acres_per_hour or 1)).quantize(Decimal("0.1"))
    else:
        qty = Decimal(1)
    gross = int((qty * t.rate_paise).to_integral_value())
    pct = 0.0
    if group_id:
        g = await db.get(FarmerGroup, group_id)
        pct = float((g.agreed_rate_rules or {}).get("discount_pct", 0)) if g else 0.0
    disc = round(gross * pct / 100)
    conf = await cfg.get_all(db)
    return {"service_code": service.code.value, "season": t.season, "tariff_id": str(t.id), "billing_unit": service.billing_unit.value,
            "rate_paise": t.rate_paise, "estimated_qty": str(qty.quantize(Decimal("0.001"))), "gross_paise": gross,
            "group_discount_pct": pct, "discount_paise": disc, "estimated_paise": gross - disc, "deposit_paise": t.deposit_paise,
            "tax_rate_pct": conf["tax_rate_pct"], "tax_note": "No GST applicable" if not conf["tax_rate_pct"] else "GST applicable",
            "computed_at": utcnow().isoformat()}


# ---------------------------------------------------------------- helpers
async def site_of(db, field_id, village_id, farmer: Farmer | None) -> tuple[float, float] | None:
    if field_id:
        f = await db.get(Field, field_id)
        if f and f.lat is not None:
            return (f.lat, f.lng)
        village_id = village_id or (f and f.village_id)
    vid = village_id or (farmer and farmer.village_id)
    v = vid and await db.get(Village, vid)
    return (v.lat, v.lng) if v else None


def _is_conflict(e: DBAPIError) -> bool:
    return getattr(e.orig, "sqlstate", None) in CONFLICT_STATES or getattr(e.orig, "pgcode", None) in CONFLICT_STATES


async def _release(db, *conds) -> None:
    await db.execute(update(Reservation).where(Reservation.status == ReservationStatus.active, *conds)
                     .values(status=ReservationStatus.released).execution_options(synchronize_session=False))


def _window(b: Booking, allow_past: bool = False) -> tuple[date, date]:
    today = ist_today()
    d_from = b.preferred_from or today
    d_from = d_from if allow_past else max(d_from, today)
    return d_from, max(b.preferred_to or d_from, d_from)


def slot_dict(pl: Plan, price: int, warnings: list[str] | None = None) -> dict:
    return {"start": pl.start, "end": pl.end, "travel_before_minutes": pl.tb, "travel_after_minutes": pl.ta,
            "reserved_from": pl.reserved_from, "reserved_to": pl.reserved_to,
            "resources": [{"id": r.id, "kind": r.kind, "code": r.code, "name": r.name} for r in pl.resources],
            "distance_km": pl.km, "estimated_price_paise": price, "warnings": warnings or []}


async def next_slots(db, b: Booking, service: Service, count: int = 3) -> list[dict]:
    d_from, d_to = _window(b)
    d_to = max(d_to, d_from + timedelta(days=2))
    ctx = await load_ctx(db, service, ist_at(d_from, "00:00"), ist_at(d_to, "23:59"), exclude_booking=b.id)
    site = (b.site_lat, b.site_lng)
    plans = ctx.suggest(site, duration_minutes(service, b.acres, ctx.conf), d_from, d_to, count, utcnow())
    return [slot_dict(p, b.quote_snapshot.get("estimated_paise", 0), ctx.warnings(p)) for p in plans]


# ---------------------------------------------------------------- THE booking function
async def confirm_booking(db, actor, *, booking: Booking, start: datetime | None = None,
                          resource_ids: list[uuid.UUID] | None = None, on_conflict: ConflictPolicy = ConflictPolicy.fail,
                          mode: str | None = None, reason: str | None = None, allow_past: bool = False,
                          notify: bool = True) -> bool:
    """Reserve every resource of the service bundle for `booking` in one transaction.

    mode: 'book' (waitlisted/new → confirmed), 'reschedule' (→ rescheduled), 'reassign' (same state, new resources).
    Returns True when reserved, False when waitlisted. Raises SLOT_CONFLICT (409) with next slots otherwise.
    """
    service = await db.get(Service, booking.service_id)
    prior = booking.state
    mode = mode or ("book" if prior in (B.waitlisted,) else "reschedule")
    target = {"book": B.confirmed, "reschedule": B.rescheduled, "reassign": prior}[mode]
    if mode != "reassign":
        check(BOOKING, prior, target)
    if booking.site_lat is None:
        raise AppError(ErrorCode.VALIDATION_FAILED, "The job site is unknown: link a field or village first.")
    site = (booking.site_lat, booking.site_lng)
    now = utcnow()
    if start and not allow_past and start < now:
        raise AppError(ErrorCode.VALIDATION_FAILED, "That slot is in the past. Pick a future slot.")
    conf = await cfg.get_all(db)
    dur = duration_minutes(service, booking.acres, conf)

    if start:
        lo, hi = start - timedelta(hours=6), start + timedelta(minutes=dur) + timedelta(hours=6)
    else:
        d_from, d_to = _window(booking, allow_past)
        lo, hi = ist_at(d_from, "00:00"), ist_at(d_to, "23:59")
    ctx = await load_ctx(db, service, lo, hi, exclude_booking=booking.id)
    old_held = await _held(db, booking.id) if mode == "reschedule" else []

    explicit = None
    if start and resource_ids:
        rs = (await db.execute(select(Resource).where(Resource.id.in_(resource_ids)))).scalars().all()
        if len(rs) != len(set(resource_ids)):
            raise not_found("Resource")
        explicit = list(rs)

    def candidates(c: Ctx) -> list[Plan]:
        if explicit:
            return [c.explicit_plan(start, dur, site, explicit)]
        if start:
            return c.plans_at(start, dur, site)
        return c.suggest(site, dur, d_from, d_to, 3, None if allow_past else now)

    def key(pl: Plan):
        return (pl.start, tuple(r.id for r in pl.resources))

    won: Plan | None = None
    tried: set = set()
    for _ in range(MAX_ATTEMPTS):
        plans = [p for p in candidates(ctx) if key(p) not in tried]
        if not plans:
            break
        pl = plans[0]
        try:
            async with db.begin_nested():
                await _release(db, Reservation.booking_id == booking.id)
                ids = [r.id for r in pl.resources]
                # A chained job replaces the previous job's soft return leg.
                await _release(db, Reservation.resource_id.in_(ids), Reservation.kind == RK.travel, Reservation.leg == "return",
                               Reservation.slot.op("&&")(func.tstzrange(pl.reserved_from, pl.reserved_to)))
                rows = []
                for r in sorted(pl.resources, key=lambda x: str(x.id)):
                    if pl.tb:
                        rows.append(Reservation(resource_id=r.id, booking_id=booking.id, kind=RK.travel, leg="outbound",
                                                slot=Range(pl.reserved_from, pl.start, bounds="[)"), created_by=getattr(actor, "id", None)))
                    rows.append(Reservation(resource_id=r.id, booking_id=booking.id, kind=RK.job,
                                            slot=Range(pl.start, pl.end, bounds="[)"), created_by=getattr(actor, "id", None)))
                    if pl.ta:
                        rows.append(Reservation(resource_id=r.id, booking_id=booking.id, kind=RK.travel, leg="return",
                                                slot=Range(pl.end, pl.reserved_to, bounds="[)"), created_by=getattr(actor, "id", None)))
                db.add_all(rows)
                await db.flush()
            won = pl
            break
        except DBAPIError as e:
            if not _is_conflict(e):
                raise
            # Someone else committed first: refresh what is busy and re-plan.
            tried.add(key(pl))
            ctx = await load_ctx(db, service, lo, hi, exclude_booking=booking.id)

    if won is None:
        if on_conflict == ConflictPolicy.waitlist and prior in (B.waitlisted, B.interrupted):
            if prior != B.waitlisted:
                check(BOOKING, prior, B.waitlisted)
            booking.state = B.waitlisted
            booking.queue_rank = booking.queue_rank or booking.received_at.timestamp()
            await db.flush()
            await _after_waitlist(db, actor, booking, notify)
            return False
        raise AppError(ErrorCode.SLOT_CONFLICT, "This slot was just taken or no capacity is free. Here are the next options.",
                       {"next_slots": await next_slots(db, booking, service)})

    if old_held:
        await restore_return_legs(db, old_held)
    before = {"state": prior, "window": booking.job_window and [booking.job_window.lower, booking.job_window.upper]}
    booking.job_window = Range(won.start, won.end, bounds="[)")
    booking.state = target
    booking.queue_rank = None
    booking.needs_attention = False
    booking.attention_reason = None
    primary = won.resources[0]
    op = next((r for r in won.resources if r.kind == ResourceKind.operator), None)
    job = (await db.execute(select(Job).where(Job.booking_id == booking.id))).scalar_one_or_none()
    if job is None:
        db.add(Job(booking_id=booking.id, operator_id=op and op.id, primary_resource_id=primary.id, state=JobState.assigned))
    else:
        job.operator_id, job.primary_resource_id = op and op.id, primary.id
        if job.state in (JobState.interrupted, JobState.cancelled):
            job.state = JobState.assigned
    if booking.request_id:
        req = await db.get(Request, booking.request_id)
        if req and req.state != RequestState.converted:
            req.state = RequestState.converted
    await db.flush()
    action = {"book": "booking.confirmed", "reschedule": "booking.rescheduled", "reassign": "booking.reassigned"}[mode]
    await emit(db, actor, action, "booking", booking.id, channels=(CH.board, CH.queue, CH.jobs),
               data={"ref": booking.ref, "state": booking.state, "start": won.start, "resources": [r.code for r in won.resources]},
               before=before, after={"state": booking.state, "window": [won.start, won.end],
                                     "resources": [str(r.id) for r in won.resources]}, reason=reason)
    if notify and mode != "reassign":
        await _notify_slot(db, booking, service, won, TemplateKey.confirmed if mode == "book" else TemplateKey.rescheduled)
    return True


async def _farmer_ref(db, booking: Booking) -> tuple[Farmer, str]:
    farmer = await db.get(Farmer, booking.farmer_id)
    req = booking.request_id and await db.get(Request, booking.request_id)
    return farmer, (req.ref if req else booking.ref)


async def _notify_slot(db, booking, service, pl: Plan, tpl: TemplateKey) -> None:
    farmer, ref = await _farmer_ref(db, booking)
    op = next((r for r in pl.resources if r.kind == ResourceKind.operator), None)
    params = {"ref": ref, "service": SERVICE_HI[service.code], "date": fmt_ist(pl.start, "%d/%m/%Y"),
              "time_window": f"{fmt_ist(pl.start, '%H:%M')}–{fmt_ist(pl.end, '%H:%M')}", "operator": op.name if op else "-",
              "amount": inr(booking.quote_snapshot.get("estimated_paise", 0))}
    await queue_message(db, farmer.phone, tpl, params, farmer.id,
                        dedupe_key=f"{tpl.value}:{booking.id}:{pl.start.isoformat()}")


async def _after_waitlist(db, actor, booking: Booking, notify: bool) -> None:
    await emit(db, actor, "booking.waitlisted", "booking", booking.id, channels=(CH.queue, CH.board),
               data={"ref": booking.ref}, after={"state": B.waitlisted, "queue_rank": booking.queue_rank})
    if notify:
        farmer, ref = await _farmer_ref(db, booking)
        await queue_message(db, farmer.phone, TemplateKey.waitlisted, {"ref": ref}, farmer.id, dedupe_key=f"waitlisted:{booking.id}")


# ---------------------------------------------------------------- create from request
async def create_booking(db, actor, request_id: uuid.UUID, start=None, resource_ids=None,
                         on_conflict: ConflictPolicy = ConflictPolicy.fail, note: str | None = None,
                         allow_past: bool = False, notify: bool = True) -> Booking:
    req = (await db.execute(select(Request).where(Request.id == request_id).with_for_update())).scalar_one_or_none()
    if not req:
        raise not_found("Request")
    if req.state in (RequestState.converted, RequestState.rejected, RequestState.merged):
        raise AppError(ErrorCode.ALREADY_BOOKED if req.state == RequestState.converted else ErrorCode.INVALID_TRANSITION,
                       f"Request {req.ref} is {req.state}; it cannot be booked again.", {"current_state": req.state})
    missing = [k for k in ("farmer_id", "service_code") if getattr(req, k) is None]
    if missing:
        raise AppError(ErrorCode.VALIDATION_FAILED, "Link the farmer and set the service before booking.", {"required": missing})
    service = (await db.execute(select(Service).where(Service.code == req.service_code))).scalar_one()
    farmer = await db.get(Farmer, req.farmer_id)
    site = await site_of(db, req.field_id, req.village_id, farmer)
    acres = req.acres
    if acres is None and req.field_id:
        acres = (await db.get(Field, req.field_id)).acres
    if acres is None and service.billing_unit != BillingUnit.day:
        raise AppError(ErrorCode.VALIDATION_FAILED, "Area is missing. Ask the farmer or pick a saved field.", {"required": ["acres"]})
    group_id = req.group_id
    if not group_id and req.parent_request_id:
        group_id = (await db.get(Request, req.parent_request_id)).group_id
    quote_day = start.astimezone(IST).date() if start else (req.preferred_from or ist_today())
    b = Booking(request_id=req.id, farmer_id=req.farmer_id, field_id=req.field_id, service_id=service.id,
                village_id=req.village_id or farmer.village_id, group_id=group_id, acres=acres,
                site_lat=site and site[0], site_lng=site and site[1],
                quote_snapshot=await build_quote(db, service, acres, quote_day, group_id),
                preferred_from=req.preferred_from, preferred_to=req.preferred_to, state=B.waitlisted,
                received_at=req.received_at)
    db.add(b)
    await db.flush()
    await confirm_booking(db, actor, booking=b, start=start, resource_ids=resource_ids, on_conflict=on_conflict, reason=note,
                          allow_past=allow_past, notify=notify)
    if b.state == B.waitlisted and req.state != RequestState.converted:
        req.state = RequestState.converted
    return b


# ---------------------------------------------------------------- return-leg restore
async def _held(db, booking_id) -> list[tuple[uuid.UUID, datetime]]:
    """(resource, earliest reserved start) of the booking's active reservations."""
    rows = (await db.execute(select(Reservation.resource_id, Reservation.slot).where(
        Reservation.booking_id == booking_id, Reservation.status == ReservationStatus.active))).tuples().all()
    first: dict = {}
    for rid, slot in rows:
        first[rid] = min(first.get(rid, slot.lower), slot.lower)
    return list(first.items())


async def restore_return_legs(db, held: list[tuple[uuid.UUID, datetime]]) -> int:
    """A chained job replaced the previous job's soft return leg. When the chained job goes away, give it back,
    unless something else now occupies that time."""
    conf = await cfg.get_all(db)
    depot = (conf["depot_lat"], conf["depot_lng"])
    restored = 0
    for rid, start in held:
        prev = (await db.execute(select(Reservation).where(
            Reservation.resource_id == rid, Reservation.kind == RK.job, Reservation.status == ReservationStatus.active,
            func.upper(Reservation.slot) <= start, Reservation.booking_id.is_not(None))
            .order_by(func.upper(Reservation.slot).desc()).limit(1))).scalar_one_or_none()
        if prev is None or ist_date(prev.slot.upper) != ist_date(start):
            continue
        has_return = (await db.execute(select(Reservation.id).where(
            Reservation.booking_id == prev.booking_id, Reservation.resource_id == rid, Reservation.kind == RK.travel,
            Reservation.leg == "return", Reservation.status == ReservationStatus.active).limit(1))).first()
        pb = await db.get(Booking, prev.booking_id)
        if has_return or pb is None or pb.site_lat is None:
            continue
        ta = travel_minutes(haversine_km((pb.site_lat, pb.site_lng), depot), conf)
        if ta <= 0:
            continue
        try:
            async with db.begin_nested():
                db.add(Reservation(resource_id=rid, booking_id=pb.id, kind=RK.travel, leg="return",
                                   slot=Range(prev.slot.upper, prev.slot.upper + timedelta(minutes=ta), bounds="[)")))
                await db.flush()
            restored += 1
        except DBAPIError as e:
            if not _is_conflict(e):
                raise
    return restored


# ---------------------------------------------------------------- transitions
REASON_NEEDED = {B.cancelled, B.interrupted, B.rescheduled}


async def transition(db, actor, b: Booking, to: B, reason: str | None, start=None, resource_ids=None,
                     farmer_agreement: str | None = None, promote: bool = True) -> Booking:
    if to in EVIDENCE_DRIVEN:
        raise AppError(ErrorCode.INVALID_TRANSITION, f"'{to}' is set from operator evidence or billing, not by hand.",
                       {"current_state": b.state})
    check(BOOKING, b.state, to)
    if to in REASON_NEEDED and not (reason and reason.strip()):
        raise AppError(ErrorCode.REASON_REQUIRED, "Enter a reason for this change.", {"required": ["reason"]})
    service = await db.get(Service, b.service_id)
    if to == B.confirmed:
        await confirm_booking(db, actor, booking=b, start=start, resource_ids=resource_ids, mode="book", reason=reason)
        return b
    if to == B.rescheduled:
        if not (farmer_agreement and farmer_agreement.strip()):
            raise AppError(ErrorCode.REASON_REQUIRED, "Record the farmer's agreement (WhatsApp reply or staff note).",
                           {"required": ["farmer_agreement"]})
        await confirm_booking(db, actor, booking=b, start=start, resource_ids=resource_ids, mode="reschedule",
                              reason=f"{reason} | agreement: {farmer_agreement}")
        return b
    before = {"state": b.state}
    held = b.state in ACTIVE_BOOKING
    job = (await db.execute(select(Job).where(Job.booking_id == b.id))).scalar_one_or_none()
    if to in (B.cancelled, B.interrupted):
        held_at = await _held(db, b.id)
        await _release(db, Reservation.booking_id == b.id)
        await restore_return_legs(db, held_at)
        b.cancel_reason = reason if to == B.cancelled else b.cancel_reason
        if job:
            job.state = JobState.cancelled if to == B.cancelled else JobState.interrupted
    if to == B.waitlisted:
        b.queue_rank = b.received_at.timestamp()
    if to == B.dispatched and job:
        job.state = JobState.travelling
        job.travel_started_at = job.travel_started_at or utcnow()
    b.state = to
    await db.flush()
    await emit(db, actor, f"booking.{to.value}", "booking", b.id, channels=(CH.board, CH.queue, CH.jobs),
               data={"ref": b.ref, "state": to}, before=before, after={"state": to}, reason=reason)
    farmer, ref = await _farmer_ref(db, b)
    if to == B.cancelled:
        await queue_message(db, farmer.phone, TemplateKey.cancelled, {"ref": ref, "reason": reason}, farmer.id,
                            dedupe_key=f"cancelled:{b.id}")
    if to == B.dispatched and job and job.operator_id:
        op = await db.get(Resource, job.operator_id)
        u = (await db.execute(select(StaffUser).where(StaffUser.resource_id == op.id))).scalar_one_or_none()
        await queue_message(db, farmer.phone, TemplateKey.operator_on_way, {"ref": ref, "operator": op.name, "phone": u.phone if u else ""},
                            farmer.id, dedupe_key=f"on_way:{b.id}")
    if held and promote and to in (B.cancelled, B.interrupted):
        await enqueue(db, "promote_waitlist", {"service_id": str(service.id)})
    return b


# ---------------------------------------------------------------- fair queue
async def waitlist(db, service_id) -> list[Booking]:
    return list((await db.execute(select(Booking).where(Booking.service_id == service_id, Booking.state == B.waitlisted)
                                  .order_by(Booking.queue_rank, Booking.received_at, Booking.id))).scalars().all())


async def queue_position(db, b: Booking) -> int | None:
    if b.state != B.waitlisted:
        return None
    ids = [x.id for x in await waitlist(db, b.service_id)]
    return ids.index(b.id) + 1 if b.id in ids else None


async def override_queue(db, actor, booking_id, to_position: int, reason_code: QueueOverrideReason | None,
                         note: str | None) -> QueueOverride:
    if reason_code is None or not (note and note.strip()):
        raise AppError(ErrorCode.REASON_REQUIRED, "A queue jump needs a reason from the list and a note.",
                       {"required": [k for k, v in (("reason_code", reason_code), ("note", note and note.strip())) if not v]})
    b = (await db.execute(select(Booking).where(Booking.id == booking_id).with_for_update())).scalar_one_or_none()
    if not b:
        raise not_found("Booking")
    if b.state != B.waitlisted:
        raise AppError(ErrorCode.INVALID_TRANSITION, "Only waitlisted bookings can be moved in the queue.", {"current_state": b.state})
    items = await waitlist(db, b.service_id)
    cur = [x.id for x in items].index(b.id)
    rest = [x for x in items if x.id != b.id]
    to = min(max(to_position, 1), len(items))
    prev = rest[to - 2] if to >= 2 else None
    nxt = rest[to - 1] if to - 1 < len(rest) else None
    if prev and nxt:
        rank = (prev.queue_rank + nxt.queue_rank) / 2
    elif prev:
        rank = prev.queue_rank + 1
    elif nxt:
        rank = nxt.queue_rank - 1
    else:
        rank = b.queue_rank
    b.queue_rank = rank
    ov = QueueOverride(booking_id=b.id, from_rank=cur + 1, to_rank=to, reason_code=reason_code, note=note.strip(), actor_id=actor.id)
    db.add(ov)
    await db.flush()
    await emit(db, actor, "queue.overridden", "booking", b.id, channels=(CH.queue,),
               data={"ref": b.ref, "from_position": cur + 1, "to_position": to, "reason_code": reason_code},
               before={"position": cur + 1}, after={"position": to}, reason=f"{reason_code}: {note}")
    return ov


async def queue_view(db, service: Service) -> dict:
    items = await waitlist(db, service.id)
    surge = (await cfg.get_all(db))["surge"]["enabled"]
    farmers = {f.id: f for f in (await db.execute(select(Farmer).where(Farmer.id.in_([b.farmer_id for b in items])))).scalars()}
    vids = {b.village_id for b in items} | {f.village_id for f in farmers.values()}
    villages = {v.id: v for v in (await db.execute(select(Village).where(Village.id.in_(vids)))).scalars()}
    reqs = {r.id: r.ref for r in (await db.execute(select(Request).where(Request.id.in_([b.request_id for b in items])))).scalars()}
    ovs: dict = {}
    for ov, name in (await db.execute(select(QueueOverride, StaffUser.name).join(StaffUser, StaffUser.id == QueueOverride.actor_id)
                                      .where(QueueOverride.booking_id.in_([b.id for b in items]))
                                      .order_by(QueueOverride.created_at))).tuples():
        ovs[ov.booking_id] = {"reason_code": ov.reason_code, "note": ov.note, "actor_name": name, "at": ov.created_at,
                              "from_position": ov.from_rank, "to_position": ov.to_rank}

    def vref(vid):
        v = villages.get(vid)
        return v and {"id": v.id, "name": v.name, "name_hi": v.name_hi}

    out, clusters = [], {}
    for i, b in enumerate(items, 1):
        f = farmers[b.farmer_id]
        out.append({"booking_id": b.id, "ref": b.ref, "request_ref": reqs.get(b.request_id), "position": i,
                    "farmer": {"id": f.id, "name": f.name, "phone": f.phone, "village": vref(f.village_id)},
                    "village": vref(b.village_id), "received_at": b.received_at, "acres": b.acres,
                    "preferred_from": b.preferred_from, "preferred_to": b.preferred_to, "group_id": b.group_id,
                    "override": ovs.get(b.id)})
        if surge:
            c = clusters.setdefault(b.village_id, {"village": vref(b.village_id), "count": 0, "booking_ids": []})
            c["count"] += 1
            c["booking_ids"].append(b.id)
    return {"service_code": service.code, "surge": surge, "items": out,
            "clusters": sorted(clusters.values(), key=lambda c: -c["count"]), "next_cursor": None}


async def promote_waitlist(db, service_id, actor=None) -> list[Booking]:
    """Capacity freed: offer slots to waitlisted bookings in fair order (first eligible first)."""
    promoted = []
    for b in await waitlist(db, service_id):
        try:
            async with db.begin_nested():
                await confirm_booking(db, actor, booking=b, mode="book", reason="promoted from waitlist")
            promoted.append(b)
        except AppError:
            continue
    return promoted


# ---------------------------------------------------------------- surge
async def surge_out(db, conf: dict | None = None) -> dict:
    conf = conf or await cfg.get_all(db)
    s = dict(conf["surge"])
    s["public_queue_url"] = public_url("queue", {"s": "all"}) if s.get("enabled") else None
    return s


async def toggle_surge(db, actor, enabled: bool, note: str | None) -> dict:
    conf = await cfg.get_all(db)
    before = conf["surge"]
    value = {"enabled": enabled, "trigger_note": note or before.get("trigger_note"), "toggled_at": utcnow().isoformat(),
             "toggled_by": str(actor.id)}
    await cfg.put(db, "surge", value)
    await emit(db, actor, "surge.toggled", "setting", None, channels=(CH.queue, CH.board), data=value, before=before, after=value,
               reason=note)
    if enabled:
        stamp = utcnow().strftime("%Y%m%d%H%M")
        for service in (await db.execute(select(Service))).scalars():
            for i, b in enumerate(await waitlist(db, service.id), 1):
                farmer, ref = await _farmer_ref(db, b)
                await queue_message(db, farmer.phone, TemplateKey.queue_position, {"position": i, "ref": ref}, farmer.id,
                                    dedupe_key=f"qpos:{b.id}:{i}:{stamp}")
    return await surge_out(db)


# ---------------------------------------------------------------- operator leave (EMP-01 / AT-08)
async def add_leave(db, actor, operator_id, start: datetime, end: datetime, kind: RK, note: str | None) -> dict:
    if end <= start:
        raise AppError(ErrorCode.VALIDATION_FAILED, "Leave end must be after start.")
    if kind not in (RK.leave, RK.away):
        raise AppError(ErrorCode.VALIDATION_FAILED, "kind must be 'leave' or 'away'.")
    op = await db.get(Resource, operator_id)
    if not op or op.kind != ResourceKind.operator:
        raise not_found("Operator")
    hit = (await db.execute(select(Reservation.booking_id).distinct().where(
        Reservation.resource_id == op.id, Reservation.status == ReservationStatus.active, Reservation.booking_id.is_not(None),
        Reservation.slot.op("&&")(func.tstzrange(start, end))))).scalars().all()
    affected_bookings = (await db.execute(select(Booking).where(Booking.id.in_(hit)).order_by(Booking.received_at))).scalars().all()
    for b in affected_bookings:
        await _release(db, Reservation.booking_id == b.id, Reservation.resource_id == op.id)
    leave = Reservation(resource_id=op.id, kind=kind, slot=Range(start, end, bounds="[)"), note=note, created_by=actor.id)
    db.add(leave)
    try:
        async with db.begin_nested():
            await db.flush()
    except DBAPIError as e:
        if _is_conflict(e):
            raise AppError(ErrorCode.CONFLICT, "This overlaps another leave/maintenance block for the operator.") from e
        raise
    await emit(db, actor, "operator.leave", "resource", op.id, channels=(CH.board,),
               data={"code": op.code, "start": start, "end": end, "kind": kind}, after={"start": start, "end": end, "kind": kind},
               reason=note)
    affected = []
    for b in affected_bookings:
        machines = (await db.execute(select(Reservation.resource_id).distinct().where(
            Reservation.booking_id == b.id, Reservation.status == ReservationStatus.active))).scalars().all()
        auth_kinds = {r.kind.value for r in (await db.execute(select(Resource).where(Resource.id.in_(machines)))).scalars()}
        cands = (await db.execute(select(Resource).join(OperatorAuth, OperatorAuth.operator_id == Resource.id).where(
            Resource.kind == ResourceKind.operator, Resource.status == ResourceStatus.active, Resource.id != op.id,
            OperatorAuth.resource_kind.in_(auth_kinds)).distinct().order_by(Resource.code))).scalars().all()
        new_op = None
        for c in cands:
            try:
                async with db.begin_nested():
                    await confirm_booking(db, actor, booking=b, start=b.job_window.lower, resource_ids=[*machines, c.id],
                                          mode="reassign", reason=f"{op.code} on {kind}", allow_past=True)
                new_op = c
                break
            except AppError:
                continue
        if new_op is None:
            b.needs_attention = True
            b.attention_reason = f"operator_unavailable:{op.code}"
            job = (await db.execute(select(Job).where(Job.booking_id == b.id))).scalar_one_or_none()
            if job:
                job.operator_id = None
            await emit(db, actor, "booking.attention", "booking", b.id, channels=(CH.board,),
                       data={"ref": b.ref, "reason": b.attention_reason}, after={"needs_attention": True}, reason=note)
        affected.append({"booking_id": b.id, "ref": b.ref, "outcome": "reassigned" if new_op else "needs_attention",
                         "new_operator": new_op and {"id": new_op.id, "kind": new_op.kind, "code": new_op.code, "name": new_op.name}})
    await db.flush()
    return {"reservation_id": leave.id, "operator": {"id": op.id, "kind": op.kind, "code": op.code, "name": op.name},
            "start": start, "end": end, "kind": kind, "affected": affected}


# ---------------------------------------------------------------- weather hold (SCH-06)
async def _proposal(db, b: Booking, after: date) -> dict | None:
    service = await db.get(Service, b.service_id)
    ctx = await load_ctx(db, service, ist_at(after, "00:00"), ist_at(after + timedelta(days=3), "23:59"), exclude_booking=b.id)
    plans = ctx.suggest((b.site_lat, b.site_lng), duration_minutes(service, b.acres, ctx.conf), after, after + timedelta(days=3), 1, utcnow())
    return json.loads(json.dumps(slot_dict(plans[0], b.quote_snapshot.get("estimated_paise", 0), ctx.warnings(plans[0])), default=str)) if plans else None


def hold_out(h: WeatherHold) -> dict:
    return {"id": h.id, "on_date": h.on_date, "village_ids": h.village_ids, "note": h.note, "approved": h.approved,
            "affected": [{k: a[k] for k in ("booking_id", "ref", "outcome", "new_operator")} for a in h.affected],
            "proposals": [a["proposal"] for a in h.affected if a.get("proposal")]}


async def create_weather_hold(db, actor, on_date: date, village_ids: list[uuid.UUID], note: str | None) -> WeatherHold:
    lo, hi = ist_at(on_date, "00:00"), ist_at(on_date, "23:59")
    hit = (await db.execute(select(Booking).where(
        Booking.state.in_([B.confirmed, B.rescheduled]), Booking.village_id.in_(village_ids),
        Booking.job_window.op("&&")(func.tstzrange(lo, hi))).order_by(Booking.received_at).with_for_update())).scalars().all()
    hold = WeatherHold(on_date=on_date, village_ids=village_ids, note=note, actor_id=actor.id, affected=[])
    db.add(hold)
    await db.flush()
    out = []
    for b in hit:
        await transition(db, actor, b, B.interrupted, f"Weather hold {on_date}: {note or 'rain'}", promote=False)
        out.append({"booking_id": str(b.id), "ref": b.ref, "outcome": "proposed", "new_operator": None,
                    "proposal": await _proposal(db, b, on_date + timedelta(days=1))})
    hold.affected = out
    await emit(db, actor, "weather.hold", "weather_hold", hold.id, channels=(CH.board, CH.queue),
               data={"on_date": on_date, "affected": len(out)}, after={"on_date": on_date, "village_ids": [str(v) for v in village_ids]},
               reason=note)
    return hold


async def approve_weather_hold(db, actor, hold: WeatherHold) -> WeatherHold:
    if hold.approved:
        raise AppError(ErrorCode.CONFLICT, "This weather hold is already approved; farmers were notified.")
    hold.approved = True
    items = []
    for a in hold.affected:
        b = await db.get(Booking, uuid.UUID(a["booking_id"]))
        farmer, ref = await _farmer_ref(db, b)
        p = a.get("proposal")
        if p:
            start = datetime.fromisoformat(str(p["start"]))
            end = datetime.fromisoformat(str(p["end"]))
            await queue_message(db, farmer.phone, TemplateKey.weather_hold,
                                {"ref": ref, "new_date": fmt_ist(start, "%d/%m/%Y"),
                                 "time_window": f"{fmt_ist(start, '%H:%M')}–{fmt_ist(end, '%H:%M')}"},
                                farmer.id, dedupe_key=f"weather:{hold.id}:{b.id}")
        items.append({**a, "outcome": "notified" if p else "needs_attention"})
    hold.affected = items
    await db.flush()
    await emit(db, actor, "weather.approved", "weather_hold", hold.id, channels=(CH.board,), data={"notified": len(items)},
               after={"approved": True})
    return hold


# ---------------------------------------------------------------- read models
async def booking_out(db, b: Booking) -> dict:
    farmer = await db.get(Farmer, b.farmer_id)
    service = await db.get(Service, b.service_id)
    villages = {v.id: v for v in (await db.execute(select(Village).where(Village.id.in_([b.village_id, farmer.village_id])))).scalars()}

    def vref(vid):
        v = villages.get(vid)
        return v and {"id": v.id, "name": v.name, "name_hi": v.name_hi}
    rows = (await db.execute(select(Reservation, Resource).join(Resource, Resource.id == Reservation.resource_id).where(
        Reservation.booking_id == b.id, Reservation.status == ReservationStatus.active))).tuples().all()
    res, seen = [], set()
    for r, x in sorted(rows, key=lambda t: (t[1].kind != ResourceKind.operator, t[1].code), reverse=True):
        if x.id not in seen:
            seen.add(x.id)
            res.append({"id": x.id, "kind": x.kind, "code": x.code, "name": x.name})
    res.sort(key=lambda r: ["tractor", "combine", "tool", "rotavator", "seed_drill", "straw_reaper", "operator"].index(r["kind"].value))
    lo = min((r.slot.lower for r, _ in rows), default=None)
    hi = max((r.slot.upper for r, _ in rows), default=None)
    req = b.request_id and await db.get(Request, b.request_id)
    return {"id": b.id, "ref": b.ref, "request_id": b.request_id, "request_ref": req.ref if req else None,
            "farmer": {"id": farmer.id, "name": farmer.name, "phone": farmer.phone, "village": vref(farmer.village_id)},
            "field_id": b.field_id, "village": vref(b.village_id), "service_code": service.code, "acres": b.acres, "state": b.state,
            "job_start": b.job_window and b.job_window.lower, "job_end": b.job_window and b.job_window.upper,
            "reserved_from": lo, "reserved_to": hi, "resources": res,
            "operator": next((r for r in res if r["kind"] == ResourceKind.operator), None),
            "quote": b.quote_snapshot or None, "queue_position": await queue_position(db, b), "received_at": b.received_at,
            "preferred_from": b.preferred_from, "preferred_to": b.preferred_to, "needs_attention": b.needs_attention,
            "attention_reason": b.attention_reason, "group_id": b.group_id, "created_at": b.created_at,
            "allowed_transitions": sorted(s for s in BOOKING[b.state] if s not in EVIDENCE_DRIVEN)}


KIND_ORDER = ["tractor", "combine", "rotavator", "seed_drill", "straw_reaper", "operator", "tool"]


async def board(db, lo: datetime, hi: datetime, kinds: list[ResourceKind] | None) -> dict:
    q = select(Resource).where(Resource.status != ResourceStatus.retired)
    if kinds:
        q = q.where(Resource.kind.in_(kinds))
    resources = sorted((await db.execute(q)).scalars().all(), key=lambda r: (KIND_ORDER.index(r.kind.value), r.code))
    rows = (await db.execute(
        select(Reservation, Booking.ref, Booking.state, Booking.needs_attention, Service.code, Farmer.name, Village.name)
        .outerjoin(Booking, Booking.id == Reservation.booking_id).outerjoin(Service, Service.id == Booking.service_id)
        .outerjoin(Farmer, Farmer.id == Booking.farmer_id).outerjoin(Village, Village.id == Booking.village_id)
        .where(Reservation.status == ReservationStatus.active, Reservation.slot.op("&&")(func.tstzrange(lo, hi)),
               Reservation.resource_id.in_([r.id for r in resources]))
        .order_by(func.lower(Reservation.slot)))).tuples().all()
    blocks: dict = {}
    for r, ref, st, att, code, fname, vname in rows:
        blocks.setdefault(r.resource_id, []).append(
            {"reservation_id": r.id, "kind": r.kind, "leg": r.leg, "start": r.slot.lower, "end": r.slot.upper,
             "booking_id": r.booking_id, "booking_ref": ref, "booking_state": st, "service_code": code, "farmer_name": fname,
             "village_name": vname, "needs_attention": bool(att), "note": r.note})
    return {"range_from": lo, "range_to": hi, "rows": [
        {"resource": {"id": r.id, "kind": r.kind, "code": r.code, "name": r.name}, "status": r.status,
         "blocks": blocks.get(r.id, [])} for r in resources]}


async def suggest_for_request(db, req: Request, d_from: date | None, d_to: date | None, count: int) -> dict:
    if req.service_code is None:
        raise AppError(ErrorCode.VALIDATION_FAILED, "Set the service first.", {"required": ["service_code"]})
    service = (await db.execute(select(Service).where(Service.code == req.service_code))).scalar_one()
    farmer = req.farmer_id and await db.get(Farmer, req.farmer_id)
    site = await site_of(db, req.field_id, req.village_id, farmer)
    if not site:
        raise AppError(ErrorCode.VALIDATION_FAILED, "Set the village or field so travel can be computed.", {"required": ["village_id"]})
    acres = req.acres or (req.field_id and (await db.get(Field, req.field_id)).acres)
    today = ist_today()
    d_from = max(d_from or req.preferred_from or today, today)
    d_to = max(d_to or (req.preferred_to if req.preferred_to and req.preferred_to >= d_from else d_from + timedelta(days=2)), d_from)
    ctx = await load_ctx(db, service, ist_at(d_from, "00:00"), ist_at(d_to, "23:59"))
    dur = duration_minutes(service, acres, ctx.conf)
    quote = await build_quote(db, service, acres, d_from, req.group_id)
    plans = ctx.suggest(site, dur, d_from, d_to, count, utcnow())
    warnings = ["surge_mode"] if ctx.conf["surge"]["enabled"] else []
    return {"request_id": req.id, "service_code": service.code, "acres": acres, "duration_minutes": dur, "window_from": d_from,
            "window_to": d_to, "options": [slot_dict(p, quote["estimated_paise"], ctx.warnings(p)) for p in plans], "quote": quote,
            "warnings": warnings}


__all__ = ["confirm_booking", "create_booking", "transition", "override_queue", "queue_view", "promote_waitlist",
           "toggle_surge", "surge_out", "add_leave", "booking_out", "board", "suggest_for_request", "tariff_for",
           "InboundSource", "and_"]
