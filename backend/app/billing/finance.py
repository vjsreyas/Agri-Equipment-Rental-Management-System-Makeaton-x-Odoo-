"""Loans/EMI, subsidy workflow, expenses, payroll (FIN-03)."""
import calendar
from collections import defaultdict
from datetime import date
from decimal import Decimal

from sqlalchemy import select

from app.audit.service import emit
from app.billing.models import Expense, LoanEmi, SubsidyClaim, WageRule
from app.billing.service import money
from app.core.enums import ErrorCode, SubsidyState as S
from app.core.errors import AppError, not_found
from app.core.state import SUBSIDY, allowed, check
from app.core.timeutil import IST, ist_today, utcnow
from app.fleet.models import Resource


def rref(r: Resource) -> dict:
    return {"id": r.id, "kind": r.kind, "code": r.code, "name": r.name}


def _on(y: int, m: int, day: int) -> date:
    return date(y, m, min(day, calendar.monthrange(y, m)[1]))


def next_due(loan: LoanEmi) -> date | None:
    """First due date after `paid_through` (or on/after the start date when nothing is paid yet)."""
    floor = loan.paid_through
    y, m = (floor or loan.start_on).year, (floor or loan.start_on).month
    d = _on(y, m, loan.due_day)
    for _ in range(600):
        if (floor is None and d >= loan.start_on) or (floor is not None and d > floor):
            break
        y, m = _add_month(y, m)
        d = _on(y, m, loan.due_day)
    return None if loan.end_on and d > loan.end_on else d


def _add_month(y: int, m: int) -> tuple[int, int]:
    return (y + 1, 1) if m == 12 else (y, m + 1)


async def loan_out(db, loan: LoanEmi) -> dict:
    nd = next_due(loan)
    return {"id": loan.id, "resource": rref(await db.get(Resource, loan.resource_id)), "lender": loan.lender, "emi_paise": loan.emi_paise,
            "due_day": loan.due_day, "paid_through": loan.paid_through, "next_due_on": nd, "overdue": bool(nd and nd < ist_today())}


async def subsidy_out(db, c: SubsidyClaim) -> dict:
    return {"id": c.id, "resource": rref(await db.get(Resource, c.resource_id)), "scheme": c.scheme, "rate_pct": float(c.rate) * 100,
            "amount_paise": c.amount_paise, "state": c.state, "docs": c.docs or [], "submitted_on": c.submitted_on,
            "decided_on": c.decided_on, "disbursed_on": c.disbursed_on, "notes": c.notes,
            "allowed_transitions": allowed(SUBSIDY, c.state)}


async def advance_subsidy(db, actor, c: SubsidyClaim, to: S | None, docs, note) -> SubsidyClaim:
    before = c.state
    if docs is not None:
        c.docs = docs
    if note:
        c.notes = (c.notes + "\n" if c.notes else "") + note
    if to is not None and to != c.state:
        check(SUBSIDY, c.state, to, "subsidy claim")
        today = ist_today()
        if to == S.submitted:
            if not c.docs:
                raise AppError(ErrorCode.VALIDATION_FAILED, "Attach at least one document before submitting.", {"required": ["docs"]})
            c.submitted_on = today
        elif to in (S.approved, S.rejected):
            c.decided_on = today
        elif to == S.disbursed:
            c.disbursed_on = today
        c.state = to
    await db.flush()
    await emit(db, actor, "subsidy.updated", "subsidy_claim", c.id, before={"state": before}, after={"state": c.state}, reason=note)
    return c


async def payroll(db, start: date, end: date) -> dict:
    """Verified hours per operator per IST day; overtime beyond the rule's daily threshold."""
    from app.jobs.models import Job
    from app.core.enums import JobState
    rows = (await db.execute(select(Job).where(Job.state == JobState.verified, Job.started_at.is_not(None), Job.ended_at.is_not(None),
                                               Job.operator_id.is_not(None)))).scalars().all()
    per: dict = defaultdict(lambda: defaultdict(Decimal))
    for j in rows:
        d = j.started_at.astimezone(IST).date()
        if start <= d <= end:
            per[j.operator_id][d] += Decimal(str((j.ended_at - j.started_at).total_seconds() / 3600))
    lines, total = [], 0
    for oid, days in per.items():
        rule = (await db.execute(select(WageRule).where(WageRule.operator_id == oid))).scalar_one_or_none()
        op = await db.get(Resource, oid)
        hours = ot = Decimal(0)
        amount = 0
        for h in days.values():
            thr = Decimal(rule.overtime_after_hours) if rule else Decimal(8)
            reg, extra = min(h, thr), max(h - thr, Decimal(0))
            hours += h
            ot += extra
            if rule:
                base = rule.per_day_paise if rule.per_day_paise else money(reg * rule.per_hour_paise)
                amount += base + money(extra * rule.per_hour_paise * Decimal(rule.overtime_multiplier))
        lines.append({"operator": rref(op), "hours": hours.quantize(Decimal("0.01")), "overtime_hours": ot.quantize(Decimal("0.01")),
                      "amount_paise": amount})
        total += amount
    lines.sort(key=lambda x: x["operator"]["code"])
    return {"period_start": start, "period_end": end, "lines": lines, "total_paise": total}


__all__ = ["Expense", "not_found", "utcnow"]
