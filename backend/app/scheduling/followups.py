"""Scheduled and event-driven follow-ups: straw-reaper prompt (SCH-07), dues reminders (FIN-02), service-due scan (MNT-01)."""
import uuid
from datetime import timedelta

from sqlalchemy import func, select

from app.audit.models import AuditEvent
from app.audit.service import emit
from app.billing import service as billing
from app.config import service as cfg
from app.core.enums import InboundSource, LandUnit, RequestState, ServiceCode, SseChannel as CH, TemplateKey
from app.core.links import public_url
from app.core.timeutil import fmt_ist, ist_at, ist_today, utcnow
from app.farmers.models import Farmer
from app.fleet.models import Resource
from app.intake.models import Request
from app.jobs.models import Job
from app.maintenance.models import ServicePlan
from app.maintenance.status import band
from app.notify.models import OutboxMessage
from app.notify.service import queue_message
from app.notify.templates import inr
from app.scheduling import service as sched
from app.scheduling.models import Booking, Service


async def straw_reaper_prompt(db, job_id: uuid.UUID) -> Request | None:
    """Combine job VERIFIED -> one linked straw-reaper request (not a booking) + Hindi offer. One per field per season."""
    job = await db.get(Job, job_id)
    b = await db.get(Booking, job.booking_id)
    straw = (await db.execute(select(Service).where(Service.code == ServiceCode.straw_reaper))).scalar_one()
    today = ist_today()
    t = await sched.tariff_for(db, straw.id, today, required=False)
    season = t.season if t else str(today.year)
    key = f"straw:{b.field_id or b.farmer_id}:{season}"
    if (await db.execute(select(Request.id).where(Request.dedupe_key == key))).first():
        return None
    farmer = await db.get(Farmer, b.farmer_id)
    acres = job.acres_done or b.acres
    first = today + timedelta(days=1)
    r = Request(farmer_id=farmer.id, field_id=b.field_id, source=InboundSource.phone_entry, phone=farmer.phone, service_code=ServiceCode.straw_reaper,
                village_id=b.village_id, area_value=acres, area_unit=LandUnit.acre, land_factor=1, acres=acres, preferred_from=first,
                preferred_to=first + timedelta(days=7), state=RequestState.ready, received_at=utcnow(), origin_job_id=job.id, dedupe_key=key,
                notes="Auto: post-harvest straw reaper offer after combine job", extracted={}, confidence={}, missing_fields=[])
    db.add(r)
    await db.flush()
    await emit(db, None, "request.drafted", "request", r.id, channels=(CH.inbox,), data={"ref": r.ref, "source": r.source, "state": r.state},
               after={"state": r.state, "origin_job_id": str(job.id)})
    site = await sched.site_of(db, b.field_id, b.village_id, farmer)
    if site:
        ctx = await sched.load_ctx(db, straw, ist_at(first, "00:00"), ist_at(first + timedelta(days=10), "23:59"))
        plans = ctx.suggest(site, sched.duration_minutes(straw, acres, ctx.conf), first, first + timedelta(days=10), 1, utcnow())
        if plans:  # the date comes from availability, never from a model
            await queue_message(db, farmer.phone, TemplateKey.straw_reaper_offer, {"date": fmt_ist(plans[0].start, "%d/%m/%Y"), "ref": r.ref},
                                farmer.id, dedupe_key=f"straw_offer:{r.id}")
    return r


async def dues_reminders(db) -> int:
    """Hindi reminder on the due date, then weekly, until the balance is zero."""
    today = ist_today()
    sent = 0
    from app.billing.models import Invoice
    from app.core.enums import InvoiceState
    due = (await db.execute(select(Invoice.farmer_id).where(Invoice.state == InvoiceState.posted, Invoice.due_on <= today).distinct())).scalars().all()
    for fid in due:
        bal = await billing.balance(db, fid)
        if bal <= 0:
            continue
        last = (await db.execute(select(func.max(OutboxMessage.created_at)).where(
            OutboxMessage.farmer_id == fid, OutboxMessage.template == TemplateKey.due_reminder.value))).scalar()
        if last and utcnow() - last < timedelta(days=7):
            continue
        f = await db.get(Farmer, fid)
        await queue_message(db, f.phone, TemplateKey.due_reminder,
                            {"name": f.name, "balance": inr(bal), "link": public_url("bill", {"k": "bill", "f": str(fid)})}, fid,
                            dedupe_key=f"due:{fid}:{today}")
        sent += 1
    return sent


async def service_due_scan(db) -> int:
    """Flag due-soon and overdue machines once per status change per day."""
    today = ist_today()
    start = ist_at(today, "00:00")
    n = 0
    for r, p in (await db.execute(select(Resource, ServicePlan).join(ServicePlan, ServicePlan.resource_id == Resource.id))).tuples().all():
        st = band(r.engine_hours, p, today)["status"]
        if st.value == "ok":
            continue
        seen = (await db.execute(select(AuditEvent.id).where(AuditEvent.entity_id == r.id, AuditEvent.action == "service.due",
                                                             AuditEvent.created_at >= start, AuditEvent.after["status"].astext == st.value).limit(1))).first()
        if seen:
            continue
        await emit(db, None, "service.due", "resource", r.id, channels=(CH.fleet, CH.board), data={"code": r.code, "status": st.value},
                   after={"status": st.value})
        n += 1
    return n


__all__ = ["cfg", "RequestState"]
