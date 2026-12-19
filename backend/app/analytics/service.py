"""Owner analytics. Definitions follow PRD AN-01 so the numbers never mislead:
earned = posted invoice lines (no deposits, no voided invoices); collected = payments not reversed;
running cost = diesel + operator wages + maintenance + approved expenses (EMIs are shown separately);
utilisation = hours worked / (shift hours x open days - maintenance blocks), denominator always shown."""
import calendar
import csv
import io
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select, text

from app.billing import finance, service as billing
from app.config import service as cfg
from app.core.enums import (AnalyticsRange, BookingState as B, CallbackReason, ExportView, InboundStatus, RequestState, ResourceKind,
                            ResourceStatus, ServiceCode, TemplateKey, TicketState)
from app.core.errors import AppError
from app.core.enums import ErrorCode
from app.core.timeutil import ist_at, ist_today, utcnow
from app.fleet.models import Resource
from app.intake.models import CallbackTask, InboundEvent, Request
from app.maintenance.models import ServicePlan
from app.maintenance.status import band
from app.scheduling.models import Booking, Reservation, Tariff
from app.tools import service as tools

MACHINE_KINDS = (ResourceKind.tractor, ResourceKind.combine)


@dataclass
class Rng:
    lo: date
    hi: date
    village_id: uuid.UUID | None = None
    machine_id: uuid.UUID | None = None
    season: str | None = None

    @property
    def a(self) -> datetime:
        return ist_at(self.lo, "00:00")

    @property
    def b(self) -> datetime:
        return ist_at(self.hi + timedelta(days=1), "00:00")

    @property
    def params(self) -> dict:
        return {"a": self.a, "b": self.b, "lo": self.lo, "hi": self.hi, "v": self.village_id}


async def resolve(db, rng: AnalyticsRange, d_from: date | None, d_to: date | None, village_id=None, machine_id=None) -> Rng:
    today = ist_today()
    season = None
    if rng == AnalyticsRange.today:
        lo, hi = today, today
    elif rng == AnalyticsRange.week:
        lo, hi = today - timedelta(days=today.weekday()), today
    elif rng == AnalyticsRange.season:
        t = (await db.execute(select(Tariff).where(Tariff.valid_from <= today, Tariff.valid_to >= today).limit(1))).scalar_one_or_none()
        lo, hi, season = (t.valid_from, min(t.valid_to, today), t.season) if t else (today.replace(month=1, day=1), today, None)
    else:
        if not (d_from and d_to) or d_to < d_from:
            raise AppError(ErrorCode.VALIDATION_FAILED, "range=custom needs from and to (to >= from).", {"required": ["from", "to"]})
        lo, hi = d_from, d_to
    return Rng(lo, hi, village_id, machine_id, season)


def open_days(r: Rng, conf: dict) -> int:
    holidays = {str(h) for h in conf.get("holidays", [])}
    end = min(r.hi, ist_today())
    n, d = 0, r.lo
    while d <= end:
        n += str(d) not in holidays
        d += timedelta(days=1)
    return n


def shift_hours(conf: dict) -> Decimal:
    h = lambda s: int(s[:2]) + int(s[3:]) / 60  # noqa: E731
    return Decimal(str(h(conf["working_hours_end"]) - h(conf["working_hours_start"])))


def emis_in_range(loan, r: Rng) -> int:
    n, y, m = 0, r.lo.year, r.lo.month
    while (y, m) <= (r.hi.year, r.hi.month):
        d = date(y, m, min(loan.due_day, calendar.monthrange(y, m)[1]))
        if r.lo <= d <= r.hi and d >= loan.start_on and (not loan.end_on or d <= loan.end_on):
            n += 1
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return n * loan.emi_paise


# ---------------------------------------------------------------- fleet
async def fleet(db, r: Rng) -> dict:
    from app.billing.models import LoanEmi
    conf = await cfg.get_all(db)
    q = select(Resource).where(Resource.kind.in_(MACHINE_KINDS)).order_by(Resource.code)
    if r.machine_id:
        q = q.where(Resource.id == r.machine_id)
    machines = (await db.execute(q)).scalars().all()
    p = r.params

    async def by_res(query: str) -> dict:
        return {k: v for k, v in (await db.execute(text(query), p)).tuples().all()}

    rev = await by_res("""SELECT il.resource_id, SUM(il.amount_paise)::bigint FROM invoice_line il JOIN invoice i ON i.id = il.invoice_id
        JOIN farmer f ON f.id = i.farmer_id WHERE i.state = 'posted' AND i.issued_at >= :a AND i.issued_at < :b
        AND il.resource_id IS NOT NULL AND (CAST(:v AS uuid) IS NULL OR f.village_id = :v) GROUP BY 1""")
    diesel = await by_res("SELECT resource_id, SUM(total_paise)::bigint FROM fuel_entry WHERE filled_at >= :a AND filled_at < :b GROUP BY 1")
    litres = await by_res("SELECT resource_id, SUM(litres) FROM fuel_entry WHERE filled_at >= :a AND filled_at < :b GROUP BY 1")
    wages = await by_res("""SELECT j.primary_resource_id, SUM(ROUND(EXTRACT(EPOCH FROM (j.ended_at - j.started_at)) / 3600.0 * w.per_hour_paise))::bigint
        FROM job j JOIN wage_rule w ON w.operator_id = j.operator_id WHERE j.started_at >= :a AND j.started_at < :b
        AND j.ended_at IS NOT NULL AND j.primary_resource_id IS NOT NULL GROUP BY 1""")
    maint = await by_res("""SELECT t.resource_id, SUM(t.labour_paise + COALESCE((SELECT SUM(-pm.qty * pm.unit_cost_paise) FROM part_movement pm
        WHERE pm.ticket_id = t.id AND pm.qty < 0), 0))::bigint FROM service_ticket t WHERE t.opened_at >= :a AND t.opened_at < :b GROUP BY 1""")
    other = await by_res("SELECT resource_id, SUM(amount_paise)::bigint FROM expense WHERE resource_id IS NOT NULL AND approved_by IS NOT NULL AND spent_on BETWEEN :lo AND :hi GROUP BY 1")
    worked = await by_res("""SELECT j.primary_resource_id, SUM(EXTRACT(EPOCH FROM (j.ended_at - j.started_at)) / 3600.0)
        FROM job j WHERE j.started_at >= :a AND j.started_at < :b AND j.ended_at IS NOT NULL GROUP BY 1""")
    jobdays = await by_res("""SELECT j.primary_resource_id, COUNT(DISTINCT (j.started_at AT TIME ZONE 'Asia/Kolkata')::date)
        FROM job j WHERE j.started_at >= :a AND j.started_at < :b AND j.ended_at IS NOT NULL GROUP BY 1""")
    blocked = await by_res("""SELECT resource_id, SUM(EXTRACT(EPOCH FROM (upper(slot) - lower(slot))) / 3600.0) FROM reservation
        WHERE status = 'active' AND kind = 'maintenance' AND lower(slot) >= :a AND lower(slot) < :b GROUP BY 1""")
    plans = {x.resource_id: x for x in (await db.execute(select(ServicePlan))).scalars()}
    loans = (await db.execute(select(LoanEmi))).scalars().all()
    days, sh = open_days(r, conf), shift_hours(conf)
    items = []
    for m in machines:
        d_, w_, mt_, o_ = (int(diesel.get(m.id) or 0), int(wages.get(m.id) or 0), int(maint.get(m.id) or 0), int(other.get(m.id) or 0))
        revenue = int(rev.get(m.id) or 0)
        cost = d_ + w_ + mt_ + o_
        hw = Decimal(str(worked.get(m.id) or 0)).quantize(Decimal("0.1"))
        avail = (sh * days - Decimal(str(blocked.get(m.id) or 0))).quantize(Decimal("0.1"))
        items.append({
            "resource": finance.rref(m), "revenue_paise": revenue, "running_cost_paise": cost,
            "cost_breakdown": {"diesel_paise": d_, "wages_paise": w_, "maintenance_paise": mt_, "other_paise": o_},
            "contribution_paise": revenue - cost, "hours_working": hw, "hours_available": max(avail, Decimal(0)),
            "utilisation_pct": round(float(hw / avail * 100), 1) if avail > 0 else 0.0,
            "utilisation_denominator": f"shift hours ({sh:.0f} h/day x {days} open days) minus maintenance blocks",
            "idle_days": max(days - int(jobdays.get(m.id) or 0), 0), "service_status": band(m.engine_hours, plans.get(m.id), ist_today())["status"],
            "diesel_l_per_hour": (Decimal(str(litres.get(m.id))) / hw).quantize(Decimal("0.01")) if litres.get(m.id) and hw > 0 else None,
            "emi_paise": sum(emis_in_range(x, r) for x in loans if x.resource_id == m.id)})
    return {"range_from": r.lo, "range_to": r.hi, "items": items}


# ---------------------------------------------------------------- collections
async def collections(db, r: Rng) -> dict:
    p = r.params
    earned = (await db.execute(text("""SELECT COALESCE(SUM(il.amount_paise), 0)::bigint FROM invoice_line il JOIN invoice i ON i.id = il.invoice_id
        JOIN farmer f ON f.id = i.farmer_id WHERE i.state = 'posted' AND i.issued_at >= :a AND i.issued_at < :b
        AND (CAST(:v AS uuid) IS NULL OR f.village_id = :v)"""), p)).scalar()
    collected = (await db.execute(text("""SELECT COALESCE(SUM(pay.amount_paise), 0)::bigint FROM payment pay JOIN farmer f ON f.id = pay.farmer_id
        WHERE pay.received_at >= :a AND pay.received_at < :b AND (CAST(:v AS uuid) IS NULL OR f.village_id = :v)
        AND NOT EXISTS (SELECT 1 FROM ledger_entry o JOIN ledger_entry x ON x.reverses_id = o.id WHERE o.ref_type = 'payment' AND o.ref_id = pay.id)"""), p)).scalar()
    outstanding = (await db.execute(text("""SELECT COALESCE(SUM(balance_paise) FILTER (WHERE balance_paise > 0), 0)::bigint FROM v_farmer_balance
        WHERE CAST(:v AS uuid) IS NULL OR village_id = :v"""), p)).scalar()
    held = (await db.execute(text("""SELECT COALESCE(SUM(d.held_paise), 0)::bigint FROM v_deposit_balance d JOIN farmer f ON f.id = d.farmer_id
        WHERE CAST(:v AS uuid) IS NULL OR f.village_id = :v"""), p)).scalar()
    age = await billing.ageing_for(db)
    ageing = {"d0_30_paise": 0, "d31_60_paise": 0, "d60_plus_paise": 0}
    if r.village_id:
        from app.farmers.models import Farmer
        ok = set((await db.execute(select(Farmer.id).where(Farmer.village_id == r.village_id))).scalars())
        age = {k: v for k, v in age.items() if k in ok}
    for v in age.values():
        for k in ageing:
            ageing[k] += v["ageing"][k]
    from app.notify.models import OutboxMessage
    reminders = (await db.execute(select(func.count()).select_from(OutboxMessage).where(
        OutboxMessage.template == TemplateKey.due_reminder.value, OutboxMessage.state == "sent",
        OutboxMessage.sent_at >= r.a, OutboxMessage.sent_at < r.b))).scalar()
    rows = (await db.execute(text("""SELECT v.id, v.name, v.name_hi, d.outstanding_paise, d.farmers_with_dues FROM v_dues_by_village d
        JOIN village v ON v.id = d.village_id WHERE d.outstanding_paise > 0 AND (CAST(:v AS uuid) IS NULL OR v.id = :v)
        ORDER BY d.outstanding_paise DESC"""), p)).tuples().all()
    return {"range_from": r.lo, "range_to": r.hi, "earned_paise": earned, "collected_paise": collected, "outstanding_paise": outstanding,
            "deposits_held_paise": held, "ageing": ageing, "reminders_sent": reminders,
            "by_village": [{"village": {"id": i, "name": n, "name_hi": h}, "outstanding_paise": o, "farmers_with_dues": c} for i, n, h, o, c in rows]}


# ---------------------------------------------------------------- season
async def season(db, r: Rng) -> dict:
    from app.billing.models import LoanEmi, SubsidyClaim
    p = r.params
    rows = (await db.execute(text("""SELECT COALESCE(s.code, 'small_tool'), date_trunc('month', i.issued_at AT TIME ZONE 'Asia/Kolkata')::date,
        SUM(il.amount_paise)::bigint FROM invoice_line il JOIN invoice i ON i.id = il.invoice_id AND i.state = 'posted'
        JOIN farmer f ON f.id = i.farmer_id LEFT JOIN job j ON j.id = il.job_id LEFT JOIN booking b ON b.id = j.booking_id
        LEFT JOIN service s ON s.id = b.service_id WHERE i.issued_at >= :a AND i.issued_at < :b
        AND (CAST(:v AS uuid) IS NULL OR f.village_id = :v) GROUP BY 1, 2 ORDER BY 2, 1"""), p)).tuples().all()
    top = (await db.execute(text("""SELECT v.id, v.name, v.name_hi, COALESCE(d.outstanding_paise, 0), COALESCE(d.farmers_with_dues, 0), SUM(il.amount_paise)
        FROM invoice_line il JOIN invoice i ON i.id = il.invoice_id AND i.state = 'posted' JOIN farmer f ON f.id = i.farmer_id
        JOIN village v ON v.id = f.village_id LEFT JOIN v_dues_by_village d ON d.village_id = v.id
        WHERE i.issued_at >= :a AND i.issued_at < :b GROUP BY v.id, v.name, v.name_hi, d.outstanding_paise, d.farmers_with_dues
        ORDER BY SUM(il.amount_paise) DESC LIMIT 10"""), p)).tuples().all()
    fl = await fleet(db, r)
    loans = (await db.execute(select(LoanEmi))).scalars().all()
    subs = (await db.execute(select(SubsidyClaim))).scalars().all()
    return {"season": r.season or f"{r.lo}..{r.hi}",
            "revenue_by_service_month": [{"service_code": ServiceCode(c), "month": m, "revenue_paise": v} for c, m, v in rows],
            "top_villages": [{"village": {"id": i, "name": n, "name_hi": h}, "outstanding_paise": o, "farmers_with_dues": c} for i, n, h, o, c, _ in top],
            "machines": sorted(fl["items"], key=lambda x: x["contribution_paise"]),
            "emis": [await finance.loan_out(db, x) for x in loans], "subsidies": [await finance.subsidy_out(db, c) for c in subs]}


# ---------------------------------------------------------------- today
async def today_view(db) -> dict:
    t = ist_today()
    a, b = ist_at(t, "00:00"), ist_at(t + timedelta(days=1), "00:00")
    states = (await db.execute(select(Booking.state, func.count()).where(Booking.job_window.op("&&")(func.tstzrange(a, b)),
                                                                          Booking.state.not_in([B.waitlisted, B.cancelled])).group_by(Booking.state))).tuples().all()
    open_req = (await db.execute(select(func.count()).select_from(Request).where(
        Request.parent_request_id.is_(None), Request.state.in_([RequestState.needs_review, RequestState.ready, RequestState.clarification_requested])))).scalar()
    unhandled = (await db.execute(select(func.count()).select_from(InboundEvent).where(
        InboundEvent.status.in_([InboundStatus.unhandled, InboundStatus.failed])))).scalar()
    now = utcnow()
    busy = select(Reservation.resource_id).where(Reservation.status == "active", Reservation.kind == "job",
                                                 Reservation.slot.op("@>")(now))
    avail = (await db.execute(select(func.count()).select_from(Resource).where(
        Resource.kind.in_(MACHINE_KINDS), Resource.status == ResourceStatus.active, Resource.id.not_in(busy)))).scalar()
    ts = await tools.summary(db)
    pr = {"a": a, "b": b}
    earned = (await db.execute(text("SELECT COALESCE(SUM(il.amount_paise),0)::bigint FROM invoice_line il JOIN invoice i ON i.id=il.invoice_id WHERE i.state='posted' AND i.issued_at >= :a AND i.issued_at < :b"), pr)).scalar()
    coll = (await db.execute(text("""SELECT COALESCE(SUM(amount_paise),0)::bigint FROM payment pay WHERE received_at >= :a AND received_at < :b AND NOT EXISTS
        (SELECT 1 FROM ledger_entry o JOIN ledger_entry x ON x.reverses_id = o.id WHERE o.ref_type='payment' AND o.ref_id = pay.id)"""), pr)).scalar()
    return {"date": t, "jobs_by_status": [{"state": s, "count": c} for s, c in states], "open_requests": open_req, "unhandled_events": unhandled,
            "available_machines": avail, "tools_overdue": ts["overdue"], "earned_today_paise": earned, "collected_today_paise": coll}


async def home(db) -> dict:
    from app.farmers.models import Village
    t = ist_today()
    a, b = ist_at(t, "00:00"), ist_at(t + timedelta(days=1), "00:00")
    drafts = (await db.execute(select(Request).where(Request.parent_request_id.is_(None), Request.state == RequestState.needs_review)
                               .order_by(Request.received_at).limit(20))).scalars().all()
    cbs = (await db.execute(select(CallbackTask).where(CallbackTask.done_at.is_(None)).order_by(CallbackTask.due_at).limit(20))).scalars().all()
    attn = (await db.execute(select(Booking).where(Booking.needs_attention.is_(True)).order_by(Booking.received_at).limit(20))).scalars().all()
    unh = (await db.execute(select(InboundEvent).where(InboundEvent.status.in_([InboundStatus.unhandled, InboundStatus.failed]))
                            .order_by(InboundEvent.received_at).limit(20))).scalars().all()
    down = (await db.execute(select(Resource).where(Resource.status == ResourceStatus.down).order_by(Resource.code))).scalars().all()
    overdue = (await db.execute(text("""SELECT c.id, c.due_at, r.code FROM tool_checkout c JOIN resource r ON r.id = c.tool_id
        WHERE c.in_at IS NULL AND c.due_at < now() ORDER BY c.due_at LIMIT 20"""))).tuples().all()
    vn = {v.id: v.name for v in (await db.execute(select(Village))).scalars()}
    jobs_today = (await db.execute(select(func.count()).select_from(Booking).where(
        Booking.job_window.op("&&")(func.tstzrange(a, b)), Booking.state.not_in([B.waitlisted, B.cancelled])))).scalar()
    acts = [{"kind": "review_request", "title": f"Review {r.ref} ({vn.get(r.village_id, '-')}, {r.service_code or 'service?'})", "entity": "request",
             "id": r.id, "urgency": 2, "since": r.received_at} for r in drafts]
    acts += [{"kind": "callback", "title": f"Call back {c.phone} ({c.reason})", "entity": "callback_task", "id": c.id, "urgency": 1,
              "since": c.created_at} for c in cbs]
    acts += [{"kind": "attention_booking", "title": f"{x.ref}: {x.attention_reason}", "entity": "booking", "id": x.id, "urgency": 0,
              "since": x.updated_at} for x in attn]
    acts += [{"kind": "unhandled_event", "title": f"Unhandled {e.source} from {e.phone}", "entity": "inbound_event", "id": e.id, "urgency": 3,
              "since": e.received_at} for e in unh]
    acts += [{"kind": "machine_down", "title": f"{m.code} is down", "entity": "resource", "id": m.id, "urgency": 0, "since": m.updated_at} for m in down]
    acts += [{"kind": "tool_overdue", "title": f"{code} overdue", "entity": "tool_checkout", "id": i, "urgency": 2, "since": due} for i, due, code in overdue]
    acts.sort(key=lambda x: (x["urgency"], x["since"]))
    return {"counters": {"unhandled_events": len(unh), "drafts_to_review": len(drafts), "jobs_today": jobs_today, "tools_overdue": len(overdue),
                         "machines_down": len(down), "callbacks_open": len(cbs), "bookings_needing_attention": len(attn)},
            "actions": acts[:50]}


# ---------------------------------------------------------------- CSV
def to_csv(rows: list[list]) -> str:
    buf = io.StringIO()
    csv.writer(buf).writerows(rows)
    return buf.getvalue()


async def export(db, view: ExportView, r: Rng) -> str:
    if view == ExportView.fleet:
        f = await fleet(db, r)
        return to_csv([["machine", "revenue_paise", "diesel_paise", "wages_paise", "maintenance_paise", "other_paise", "running_cost_paise",
                        "contribution_paise", "hours_working", "hours_available", "utilisation_pct", "emi_paise"]] +
                      [[i["resource"]["code"], i["revenue_paise"], i["cost_breakdown"]["diesel_paise"], i["cost_breakdown"]["wages_paise"],
                        i["cost_breakdown"]["maintenance_paise"], i["cost_breakdown"]["other_paise"], i["running_cost_paise"],
                        i["contribution_paise"], i["hours_working"], i["hours_available"], i["utilisation_pct"], i["emi_paise"]] for i in f["items"]])
    if view == ExportView.collections:
        c = await collections(db, r)
        return to_csv([["village", "outstanding_paise", "farmers_with_dues"]] +
                      [[v["village"]["name"], v["outstanding_paise"], v["farmers_with_dues"]] for v in c["by_village"]] +
                      [["EARNED", c["earned_paise"], ""], ["COLLECTED", c["collected_paise"], ""], ["DEPOSITS_HELD", c["deposits_held_paise"], ""]])
    if view == ExportView.season:
        s = await season(db, r)
        return to_csv([["service", "month", "revenue_paise"]] + [[x["service_code"], x["month"], x["revenue_paise"]] for x in s["revenue_by_service_month"]])
    if view == ExportView.today:
        t = await today_view(db)
        return to_csv([["state", "count"]] + [[x["state"], x["count"]] for x in t["jobs_by_status"]])
    if view == ExportView.payroll:
        p = await finance.payroll(db, r.lo, r.hi)
        return to_csv([["operator", "hours", "overtime_hours", "amount_paise"]] +
                      [[x["operator"]["code"], x["hours"], x["overtime_hours"], x["amount_paise"]] for x in p["lines"]])
    rows = (await db.execute(text("""SELECT f.name, f.phone, b.balance_paise FROM v_farmer_balance b JOIN farmer f ON f.id = b.farmer_id
        WHERE b.balance_paise <> 0 ORDER BY b.balance_paise DESC"""))).tuples().all()
    return to_csv([["farmer", "phone", "balance_paise"]] + [list(x) for x in rows])


__all__ = ["CallbackReason", "TicketState"]
