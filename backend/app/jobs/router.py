import uuid

from fastapi import APIRouter, Depends, Query, Response

from app.core.enums import JobState, Role, ServiceCode
from app.core.mock import MOCK, mock
from app.core.schema import Page
from app.core.security import STAFF, require
from app.jobs.schemas import (BreakdownIn, BreakdownOut, DisputeOut, DisputePatch, DowntimeOut, DowntimePatch, FuelIn, FuelOut,
                              JobConfirmIn, JobEventIn, JobOut, OpJobOut, OtpOut, SyncIn, SyncOut)

op = APIRouter(tags=["operator"])
staff = APIRouter(tags=["jobs"])
OP = require(Role.operator)
DEP = require(*STAFF)


@op.get("/op/jobs", response_model=Page(OpJobOut), summary="My assigned jobs for today and tomorrow", **MOCK)
async def my_jobs(response: Response, _=Depends(OP)):
    return mock(response, Page(OpJobOut))


@op.post("/op/jobs/{job_id}/events", response_model=OpJobOut, summary="Job step: start_travel, arrive, meter, downtime, end, area", **MOCK)
async def job_event(job_id: uuid.UUID, body: JobEventIn, response: Response, _=Depends(OP)):
    return mock(response, OpJobOut, id=str(job_id))


@op.post("/op/jobs/{job_id}/otp", response_model=OtpOut, summary="Send the farmer a 4-digit OTP on WhatsApp", **MOCK)
async def send_otp(job_id: uuid.UUID, response: Response, _=Depends(OP)):
    return mock(response, OtpOut)


@op.post("/op/jobs/{job_id}/confirm", response_model=OpJobOut, summary="Farmer confirms (OTP / tap+photo) or refuses (→ DISPUTED)", **MOCK)
async def confirm(job_id: uuid.UUID, body: JobConfirmIn, response: Response, _=Depends(OP)):
    return mock(response, OpJobOut, id=str(job_id), state="verified")


@op.post("/op/sync", response_model=SyncOut, summary="Batch-sync offline drafts (idempotent per client_key)", **MOCK)
async def sync(body: SyncIn, response: Response, _=Depends(OP)):
    return mock(response, SyncOut)


@op.post("/op/fuel", response_model=FuelOut, status_code=201, summary="Log diesel fill", **MOCK)
async def fuel(body: FuelIn, response: Response, _=Depends(require(Role.operator, Role.manager))):
    return mock(response, FuelOut)


@op.post("/op/breakdown", response_model=BreakdownOut, status_code=201, summary="Report breakdown (blocks machine, alerts staff)", **MOCK)
async def breakdown(body: BreakdownIn, response: Response, _=Depends(require(Role.operator, Role.manager, Role.mechanic))):
    return mock(response, BreakdownOut)


@staff.get("/jobs", response_model=Page(JobOut), summary="Jobs for the Kanban (filter by state/date)", **MOCK)
async def list_jobs(response: Response, state: JobState | None = None, service_code: ServiceCode | None = None,
                    day: str | None = Query(None, description="IST date YYYY-MM-DD"), cursor: str | None = None,
                    limit: int = Query(50, le=200), _=Depends(DEP)):
    return mock(response, Page(JobOut))


@staff.get("/jobs/{job_id}", response_model=JobOut, summary="Job card with evidence, downtime, fuel and timeline", **MOCK)
async def get_job(job_id: uuid.UUID, response: Response, _=Depends(DEP)):
    return mock(response, JobOut, id=str(job_id))


@staff.patch("/downtime/{downtime_id}", response_model=DowntimeOut, summary="Approve downtime / set billable", **MOCK)
async def patch_downtime(downtime_id: uuid.UUID, body: DowntimePatch, response: Response, _=Depends(DEP)):
    return mock(response, DowntimeOut, id=str(downtime_id))


@staff.get("/disputes", response_model=Page(DisputeOut), summary="Open/closed disputes", **MOCK)
async def list_disputes(response: Response, open_only: bool = True, cursor: str | None = None, _=Depends(DEP)):
    return mock(response, Page(DisputeOut))


@staff.patch("/disputes/{dispute_id}", response_model=DisputeOut, summary="Resolve a dispute", **MOCK)
async def patch_dispute(dispute_id: uuid.UUID, body: DisputePatch, response: Response, _=Depends(DEP)):
    return mock(response, DisputeOut, id=str(dispute_id), state="resolved", resolution=body.resolution)


@staff.get("/fuel", response_model=Page(FuelOut), tags=["fleet"], summary="Diesel log with unusual-consumption flags", **MOCK)
async def list_fuel(response: Response, resource_id: uuid.UUID | None = None, unusual: bool | None = None,
                    cursor: str | None = None, _=Depends(require(*STAFF, Role.mechanic))):
    return mock(response, Page(FuelOut))
