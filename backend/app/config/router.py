import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit.service import emit
from app.config import integrations as integrations_mod
from app.config import service as cfg
from app.config.schemas import (DistrictUnitIn, DistrictUnitOut, EnumsOut, IntegrationStatusOut, JobQueueOut, MediaUrlOut,
                                ServiceOut, ServicePatch, SettingsOut, SettingsPatch, SurgeIn, SurgeOut, TariffIn,
                                TariffOut, TemplateOut, UploadUrlIn, UploadUrlOut, VillageOut)
from app.core import media, storage
from app.core.db import get_db
from app.core.config import settings
from app.core.enums import ErrorCode, QueueJobState, Role, ServiceCode
from app.core.errors import AppError, not_found
from app.core.models import JobQueue
from app.core.schema import Page, example_of
from app.core.security import ANY_STAFF, STAFF, current_user, require
from app.core.timeutil import ist_today, utcnow
from app.farmers.models import DistrictLandUnit, Village
from app.notify.templates import TEMPLATES, params_of
from app.scheduling import service as sched
from app.scheduling.models import Service, Tariff

router = APIRouter()
STAFFISH = require(*ANY_STAFF)


@router.get("/settings", response_model=SettingsOut, tags=["settings"], summary="All business settings")
async def get_settings(db: AsyncSession = Depends(get_db), _=Depends(require(*STAFF, Role.mechanic))):
    s = await cfg.get_all(db)
    s["surge"] = await sched.surge_out(db, s)
    return s


@router.patch("/settings", response_model=SettingsOut, tags=["settings"], summary="Update settings (owner)")
async def patch_settings(body: SettingsPatch, db: AsyncSession = Depends(get_db), actor=Depends(require())):
    changes = body.model_dump(mode="json", exclude_unset=True)
    before = await cfg.get_all(db)
    for k, v in changes.items():
        await cfg.put(db, k, v)
    await emit(db, actor, "settings.updated", "setting", None, before={k: before.get(k) for k in changes}, after=changes)
    await db.commit()
    return await get_settings(db)


@router.put("/settings/surge", response_model=SurgeOut, tags=["scheduling"], summary="Toggle 'Sowing window open' (surge mode)")
async def put_surge(body: SurgeIn, db: AsyncSession = Depends(get_db), actor=Depends(require(*STAFF))):
    out = await sched.toggle_surge(db, actor, body.enabled, body.trigger_note)
    await db.commit()
    return out


async def _service_out(db, s: Service) -> dict:
    t = await sched.tariff_for(db, s.id, ist_today(), required=False)
    return {**{c: getattr(s, c) for c in ("id", "code", "name", "name_hi", "bundle", "billing_unit",
                                          "work_rate_acres_per_hour", "setup_minutes", "active")},
            "season": t and t.season, "rate_paise": t and t.rate_paise, "deposit_paise": t and t.deposit_paise}


@router.get("/services", response_model=Page(ServiceOut), tags=["settings"], summary="Service catalogue with today's rates")
async def list_services(db: AsyncSession = Depends(get_db), _=Depends(STAFFISH)):
    rows = (await db.execute(select(Service).order_by(Service.code))).scalars().all()
    return {"items": [await _service_out(db, s) for s in rows], "next_cursor": None}


@router.patch("/services/{code}", response_model=ServiceOut, tags=["settings"], summary="Edit work rate / setup (owner)")
async def patch_service(code: ServiceCode, body: ServicePatch, db: AsyncSession = Depends(get_db), actor=Depends(require())):
    s = (await db.execute(select(Service).where(Service.code == code))).scalar_one_or_none()
    if not s:
        raise not_found("Service")
    ch = body.model_dump(exclude_unset=True)
    before = {k: getattr(s, k) for k in ch}
    for k, v in ch.items():
        setattr(s, k, v)
    await emit(db, actor, "service.updated", "service", s.id, before=before, after=ch)
    await db.commit()
    return await _service_out(db, s)


def _tariff_out(t: Tariff, code) -> dict:
    return {"id": t.id, "service_code": code, "season": t.season, "rate_paise": t.rate_paise, "deposit_paise": t.deposit_paise,
            "valid_from": t.valid_from, "valid_to": t.valid_to}


@router.get("/tariffs", response_model=Page(TariffOut), tags=["settings"], summary="Seasonal tariffs")
async def list_tariffs(service_code: ServiceCode | None = None, db: AsyncSession = Depends(get_db), _=Depends(require(*STAFF))):
    q = select(Tariff, Service.code).join(Service).order_by(Service.code, Tariff.valid_from)
    if service_code:
        q = q.where(Service.code == service_code)
    return {"items": [_tariff_out(t, c) for t, c in (await db.execute(q)).all()], "next_cursor": None}


@router.post("/tariffs", response_model=TariffOut, status_code=201, tags=["settings"], summary="Add a tariff (owner)")
async def create_tariff(body: TariffIn, db: AsyncSession = Depends(get_db), actor=Depends(require())):
    s = (await db.execute(select(Service).where(Service.code == body.service_code))).scalar_one_or_none()
    if not s:
        raise not_found("Service")
    if body.valid_to < body.valid_from:
        raise AppError(ErrorCode.VALIDATION_FAILED, "valid_to must be on/after valid_from.")
    t = Tariff(service_id=s.id, **body.model_dump(exclude={"service_code"}))
    db.add(t)
    await db.flush()
    await emit(db, actor, "tariff.created", "tariff", t.id, after=body.model_dump(mode="json"))
    await db.commit()
    return _tariff_out(t, s.code)


@router.get("/district-units", response_model=Page(DistrictUnitOut), tags=["settings"], summary="District land-unit factors")
async def list_units(db: AsyncSession = Depends(get_db), _=Depends(STAFFISH)):
    rows = (await db.execute(select(DistrictLandUnit).order_by(DistrictLandUnit.district, DistrictLandUnit.unit))).scalars().all()
    return {"items": rows, "next_cursor": None}


@router.put("/district-units", response_model=DistrictUnitOut, tags=["settings"], summary="Upsert one district factor (owner)")
async def put_unit(body: DistrictUnitIn, db: AsyncSession = Depends(get_db), actor=Depends(require())):
    row = (await db.execute(select(DistrictLandUnit).where(DistrictLandUnit.district == body.district,
                                                           DistrictLandUnit.unit == body.unit))).scalar_one_or_none()
    before = row and {"acres_per_unit": row.acres_per_unit}
    if row:
        row.acres_per_unit = body.acres_per_unit
    else:
        row = DistrictLandUnit(**body.model_dump())
        db.add(row)
    await db.flush()
    await emit(db, actor, "district_unit.updated", "district_land_unit", row.id, before=before, after=body.model_dump(mode="json"))
    await db.commit()
    return row


@router.get("/villages", response_model=Page(VillageOut), tags=["farmers"], summary="All villages")
async def list_villages(district: str | None = None, db: AsyncSession = Depends(get_db), _=Depends(STAFFISH)):
    q = select(Village).order_by(Village.name)
    if district:
        q = q.where(Village.district == district)
    return {"items": (await db.execute(q)).scalars().all(), "next_cursor": None}


@router.get("/templates", response_model=Page(TemplateOut), tags=["settings"], summary="Fixed Hindi farmer templates")
async def list_templates(_=Depends(require(*STAFF))):
    return {"items": [{"key": k, "body_hi": v, "params": params_of(k)} for k, v in TEMPLATES.items()], "next_cursor": None}


@router.get("/meta/enums", response_model=EnumsOut, tags=["meta"], summary="Every enum, for TS type generation")
async def enums():
    return example_of(EnumsOut)


@router.get("/integrations/status", response_model=IntegrationStatusOut, tags=["meta"], summary="Integration status panel")
async def integrations(db: AsyncSession = Depends(get_db), _=Depends(require(*STAFF))):
    conf = await cfg.get_all(db)
    mode = settings.ai_mode if settings.ai_mode in ("fake", "live") else "fake"
    items = []
    for name in integrations_mod.NAMES:
        d = conf.get(f"integration.{name}") or {}
        ok_at, err_at = d.get("last_success_at"), d.get("last_error_at")
        items.append({"name": name, "mode": "live" if name == "storage" else mode, "ok": not err_at or bool(ok_at and ok_at >= err_at),
                      "last_success_at": ok_at, "last_error_at": err_at, "last_error": d.get("last_error")})
    failed = (await db.execute(select(JobQueue).where(JobQueue.state == QueueJobState.failed).order_by(JobQueue.updated_at.desc()))).scalars().all()
    items.append({"name": "job_queue", "mode": "live", "ok": not failed, "last_success_at": None,
                  "last_error_at": failed[0].updated_at if failed else None,
                  "last_error": f"{len(failed)} failed job(s), latest: {failed[0].kind}: {failed[0].last_error}" if failed else None})
    return {"items": items}


@router.get("/system/jobs", response_model=Page(JobQueueOut), tags=["meta"], summary="Background jobs (default: failed ones that need attention)")
async def system_jobs(state: QueueJobState = QueueJobState.failed, limit: int = Query(50, le=200), db: AsyncSession = Depends(get_db),
                      _=Depends(require())):
    rows = (await db.execute(select(JobQueue).where(JobQueue.state == state).order_by(JobQueue.updated_at.desc()).limit(limit))).scalars().all()
    return {"items": rows, "next_cursor": None}


@router.post("/system/jobs/{job_id}/retry", response_model=JobQueueOut, tags=["meta"], summary="Give a failed job a fresh set of attempts (owner)")
async def retry_job(job_id: uuid.UUID, db: AsyncSession = Depends(get_db), actor=Depends(require())):
    j = await db.get(JobQueue, job_id)
    if not j:
        raise not_found("Job")
    if j.state != QueueJobState.failed:
        raise AppError(ErrorCode.CONFLICT, "Only failed jobs can be retried.")
    j.state, j.attempts, j.run_at = QueueJobState.pending, 0, utcnow()
    await emit(db, actor, "job_queue.retried", "job_queue", j.id, data={"kind": j.kind}, after={"state": "pending"})
    await db.commit()
    return j


@router.post("/media/upload-url", response_model=UploadUrlOut, tags=["media"], summary="Presigned PUT URL for direct upload")
async def upload_url(body: UploadUrlIn, _=Depends(current_user)):
    media.validate_declared(body.purpose, body.content_type, body.size_bytes)
    ext = body.content_type.split("/")[-1].replace("jpeg", "jpg").split("+")[0]
    now = utcnow()
    key = f"{body.purpose.value}/{now:%Y/%m/%d}/{uuid.uuid4().hex}.{ext}"
    return {"upload_url": storage.put_url(key), "media_key": key, "method": "PUT",
            "headers": {"Content-Type": body.content_type}, "expires_at": now + timedelta(minutes=15)}


@router.get("/media/url", response_model=MediaUrlOut, tags=["media"], summary="Signed GET URL for a media key")
async def media_url(key: str, _=Depends(current_user)):
    return {"url": storage.get_url(key), "expires_at": utcnow() + timedelta(minutes=15)}
