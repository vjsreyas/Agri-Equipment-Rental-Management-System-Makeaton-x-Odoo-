"""Service bands (MNT-01): by engine hours and by date, whichever comes first."""
from datetime import timedelta
from decimal import Decimal

from sqlalchemy import select

from app.core.enums import ServiceStatus
from app.fleet.models import Resource
from app.maintenance.models import ServicePlan


def band(engine_hours, plan: ServicePlan | None, today) -> dict:
    out = {"status": ServiceStatus.ok, "next_hours": None, "next_on": None, "hours_overdue": None, "days_overdue": None}
    if plan is None:
        return out
    soon = overdue = False
    if plan.interval_hours:
        nxt = Decimal(plan.last_service_hours) + Decimal(plan.interval_hours)
        left = nxt - Decimal(engine_hours)
        out["next_hours"] = nxt
        overdue |= left <= 0
        soon |= 0 < left <= Decimal(plan.interval_hours) * Decimal("0.1")
        if left <= 0:
            out["hours_overdue"] = -left
    if plan.interval_days and plan.last_service_on:
        nxt_on = plan.last_service_on + timedelta(days=plan.interval_days)
        left_d = (nxt_on - today).days
        out["next_on"] = nxt_on
        overdue |= left_d <= 0
        soon |= 0 < left_d <= plan.interval_days * 0.1
        if left_d <= 0:
            out["days_overdue"] = -left_d
    out["status"] = ServiceStatus.overdue if overdue else ServiceStatus.due_soon if soon else ServiceStatus.ok
    return out


async def overdue_map(db, today) -> dict:
    """{resource_id: code} for machines past a service interval."""
    rows = (await db.execute(select(Resource, ServicePlan).join(ServicePlan, ServicePlan.resource_id == Resource.id))).tuples().all()
    return {r.id: r.code for r, p in rows if band(r.engine_hours, p, today)["status"] == ServiceStatus.overdue}
