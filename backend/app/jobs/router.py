import uuid
from datetime import date, datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.enums import DisputeState, ErrorCode, JobState, Role, ServiceCode, SyncDraftKind, SyncStatus
from app.core.errors import AppError, not_found
from app.core.pagination import paginate
from app.core.schema import Page
from app.core.security import STAFF, require
from app.core.timeutil import IST, ist_at, utcnow
from app.jobs import service
from app.jobs.models import Dispute, Downtime, FuelEntry, Job
from app.jobs.schemas import (BreakdownIn, BreakdownOut, DisputeOut, DisputePatch, DowntimeOut, DowntimePatch, FuelIn, FuelOut,
                              JobConfirmIn, JobEventIn, JobOut, OpJobOut, OtpOut, SyncIn, SyncOut)
from app.maintenance import service as maint
from app.scheduling.models import Booking, Service

op = APIRouter(tags=["operator"])
staff = APIRouter(tags=["jobs"])
OP = require(Role.operator)
DEP = require(*STAFF)
FIELD_ROLES = require(Role.operator, Role.manager)
ISO = datetime.fromisoformat


def err_body(e: AppError) -> dict:
    from app.core.errors import body
    return body(e.code, e.message, e.details)


@op.get("/op/jobs", response_model=Page(OpJobOut), summary="My assigned jobs for today and tomorrow")
async def my_jobs(db: AsyncSession = Depends(get_db), user=Depends(OP)):
    return {"items": await service.my_jobs(db, user), "next_cursor": None}


@op.post("/op/jobs/{job_id}/events", response_model=OpJobOut, summary="Job step: start_travel, arrive, meter, downtime, end, area")
async def job_event(job_id: uuid.UUID, body: JobEventIn, db: AsyncSession = Depends(get_db), user=Depends(OP)):
    job = await service.load_job(db, user, job_id)
    await service.apply_event(db, user, job, body)
    await db.commit()
    return await service.op_job_out(db, job)


@op.post("/op/jobs/{job_id}/otp", response_model=OtpOut, summary="Send the farmer a 4-digit OTP on WhatsApp")
async def send_otp(job_id: uuid.UUID, db: AsyncSession = Depends(get_db), user=Depends(OP)):
    job = await service.load_job(db, user, job_id)
    out = await service.send_otp(db, user, job)
    await db.commit()
    return out


@op.post("/op/jobs/{job_id}/confirm", response_model=OpJobOut, summary="Farmer confirms (OTP / tap+photo) or refuses (→ DISPUTED)")
async def confirm(job_id: uuid.UUID, body: JobConfirmIn, db: AsyncSession = Depends(get_db), user=Depends(OP)):
    job = await service.load_job(db, user, job_id)
    err = await service.confirm_job(db, user, job, body)
    await db.commit()  # wrong-OTP counters and lockouts must persist even when we answer with an error
    if err:
        raise err
    return await service.op_job_out(db, job)


async def _apply_draft(db, user, d):
    """Apply one offline draft. Never creates or moves a reservation.
    Returns (entity_id, applied, error). `error` is a returned (not raised) AppError so counters it changed persist."""
    if d.kind == SyncDraftKind.event:
        if not (d.event and d.job_id):
            raise AppError(ErrorCode.VALIDATION_FAILED, "kind=event needs job_id and event.")
        job = await service.load_job(db, user, d.job_id)
        return job.id, await service.apply_event(db, user, job, d.event), None
    if d.kind == SyncDraftKind.confirm:
        if not (d.confirm and d.job_id):
            raise AppError(ErrorCode.VALIDATION_FAILED, "kind=confirm needs job_id and confirm.")
        job = await service.load_job(db, user, d.job_id)
        err = await service.confirm_job(db, user, job, d.confirm)
        return job.id, err is None, err
    if d.kind == SyncDraftKind.fuel:
        if not d.fuel:
            raise AppError(ErrorCode.VALIDATION_FAILED, "kind=fuel needs fuel.")
        return (await service.log_fuel(db, user, d.fuel)).id, True, None
    if not d.breakdown:
        raise AppError(ErrorCode.VALIDATION_FAILED, "kind=breakdown needs breakdown.")
    return (await maint.report_breakdown(db, user, d.breakdown))["ticket_id"], True, None


@op.post("/op/sync", response_model=SyncOut, summary="Batch-sync offline drafts (idempotent per client_key)")
async def sync(body: SyncIn, db: AsyncSession = Depends(get_db), user=Depends(OP)):
    results = []
    for d in body.drafts:
        try:
            async with db.begin_nested():
                eid, applied, err = await _apply_draft(db, user, d)
            if err:
                results.append({"client_key": d.client_key, "status": SyncStatus.rejected, "entity_id": None, "error": err_body(err)})
            else:
                results.append({"client_key": d.client_key, "status": SyncStatus.applied if applied else SyncStatus.duplicate,
                                "entity_id": eid, "error": None})
        except AppError as e:
            results.append({"client_key": d.client_key, "status": SyncStatus.rejected, "entity_id": None, "error": err_body(e)})
    await db.commit()
    return {"results": results, "server_time": utcnow()}


@op.post("/op/fuel", response_model=FuelOut, status_code=201, summary="Log diesel fill")
async def fuel(body: FuelIn, db: AsyncSession = Depends(get_db), user=Depends(FIELD_ROLES)):
    e = await service.log_fuel(db, user, body)
    await db.commit()
    return await service.fuel_out(db, e)


@op.post("/op/breakdown", response_model=BreakdownOut, status_code=201, summary="Report breakdown (blocks machine, alerts staff)")
async def breakdown(body: BreakdownIn, db: AsyncSession = Depends(get_db), user=Depends(require(Role.operator, Role.manager, Role.mechanic))):
    out = await maint.report_breakdown(db, user, body)
    await db.commit()
    return out


@staff.get("/jobs", response_model=Page(JobOut), summary="Jobs for the Kanban (filter by state/date)")
async def list_jobs(state: JobState | None = None, service_code: ServiceCode | None = None,
                    day: date | None = Query(None, description="IST date YYYY-MM-DD"), cursor: str | None = None,
                    limit: int = Query(50, le=200), db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    stmt = select(Job)
    if state:
        stmt = stmt.where(Job.state == state)
    if service_code or day:
        stmt = stmt.join(Booking, Booking.id == Job.booking_id)
    if service_code:
        stmt = stmt.join(Service, Service.id == Booking.service_id).where(Service.code == service_code)
    if day:
        stmt = stmt.where(Booking.job_window.op("&&")(func.tstzrange(ist_at(day, "00:00"), ist_at(day, "23:59"))))
    items, nxt = await paginate(db, stmt, Job.created_at, Job.id, cursor, limit, desc=True, cast=ISO)
    return {"items": [await service.job_out(db, j) for j in items], "next_cursor": nxt}




@staff.get("/jobs/{job_id}", response_model=JobOut, summary="Job card with evidence, downtime, fuel and timeline")
async def get_job(job_id: uuid.UUID, db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    job = await db.get(Job, job_id)
    if not job:
        raise not_found("Job")
    return await service.job_out(db, job)


@staff.patch("/downtime/{downtime_id}", response_model=DowntimeOut, summary="Approve downtime / set billable")
async def patch_downtime(downtime_id: uuid.UUID, body: DowntimePatch, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    d = await db.get(Downtime, downtime_id)
    if not d:
        raise not_found("Downtime")
    await service.approve_downtime(db, actor, d, body.approve, body.billable)
    await db.commit()
    return d


@staff.get("/disputes", response_model=Page(DisputeOut), summary="Open/closed disputes")
async def list_disputes(open_only: bool = True, cursor: str | None = None, limit: int = Query(50, le=200),
                        db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    stmt = select(Dispute)
    if open_only:
        stmt = stmt.where(Dispute.state == DisputeState.open)
    items, nxt = await paginate(db, stmt, Dispute.created_at, Dispute.id, cursor, limit, desc=True, cast=ISO)
    return {"items": [await service.dispute_out(db, d) for d in items], "next_cursor": nxt}


@staff.patch("/disputes/{dispute_id}", response_model=DisputeOut, summary="Resolve a dispute")
async def patch_dispute(dispute_id: uuid.UUID, body: DisputePatch, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    d = await db.get(Dispute, dispute_id)
    if not d:
        raise not_found("Dispute")
    await service.resolve_dispute(db, actor, d, body)
    await db.commit()
    return await service.dispute_out(db, d)


@staff.get("/fuel", response_model=Page(FuelOut), tags=["fleet"], summary="Diesel log with unusual-consumption flags")
async def list_fuel(resource_id: uuid.UUID | None = None, unusual: bool | None = None, cursor: str | None = None,
                    limit: int = Query(50, le=200), db: AsyncSession = Depends(get_db), _=Depends(require(*STAFF, Role.mechanic))):
    stmt = select(FuelEntry)
    if resource_id:
        stmt = stmt.where(FuelEntry.resource_id == resource_id)
    if unusual is not None:
        stmt = stmt.where(FuelEntry.unusual == unusual)
    items, nxt = await paginate(db, stmt, FuelEntry.filled_at, FuelEntry.id, cursor, limit, desc=True, cast=ISO)
    return {"items": [await service.fuel_out(db, e) for e in items], "next_cursor": nxt}


__all__ = ["IST"]
