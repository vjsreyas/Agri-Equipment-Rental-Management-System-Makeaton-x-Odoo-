import uuid
from datetime import date, timedelta

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response, StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.analytics import forecast as forecast_svc, service
from app.analytics.schemas import (AnalyticsTodayOut, CollectionsOut, FleetAnalyticsOut, ForecastOut, PublicBillOut, PublicQueueOut, SeasonOut,
                                   ShareIn, ShareOut, SnapshotOut, SseEvent, TodayOut)
from app.audit.service import emit
from app.billing import public
from app.core.common import OkOut
from app.core.db import get_db
from app.core.enums import AnalyticsRange, ErrorCode, ExportView, Role, ServiceCode, SseChannel, TemplateKey
from app.core.errors import AppError, not_found
from app.core.links import public_url, verify
from app.core.security import STAFF, require, stream_user
from app.core.sse import stream
from app.core.timeutil import utcnow
from app.notify.service import queue_message
from app.scheduling.schemas import PublicBookingOut

router = APIRouter(tags=["analytics"])
public_router = APIRouter(tags=["public"])
live = APIRouter(tags=["live"])
OWNER = require()


async def _filters(range: AnalyticsRange = AnalyticsRange.today, date_from: date | None = Query(None, alias="from"),
                   date_to: date | None = Query(None, alias="to"), village_id: uuid.UUID | None = None,
                   machine_id: uuid.UUID | None = None, db: AsyncSession = Depends(get_db)) -> service.Rng:
    return await service.resolve(db, range, date_from, date_to, village_id, machine_id)


@router.get("/today", response_model=TodayOut, tags=["today"], summary="Home: counters + action list for staff")
async def today(db: AsyncSession = Depends(get_db), _=Depends(require(*STAFF, Role.mechanic))):
    return await service.home(db)


@router.get("/forecast/bookings", response_model=ForecastOut, tags=["today"],
            summary="Likely bookings this season, crafted live from each farmer's past pattern (AI when enabled)")
async def forecast_bookings(db: AsyncSession = Depends(get_db), _=Depends(require(*STAFF, Role.owner))):
    return await forecast_svc.forecast(db)


@router.get("/analytics/today", response_model=AnalyticsTodayOut, summary="Owner: today")
async def a_today(db: AsyncSession = Depends(get_db), _=Depends(OWNER)):
    return await service.today_view(db)


@router.get("/analytics/fleet", response_model=FleetAnalyticsOut, summary="Owner: per-machine economics & utilisation")
async def a_fleet(r: service.Rng = Depends(_filters), db: AsyncSession = Depends(get_db), _=Depends(OWNER)):
    return await service.fleet(db, r)


@router.get("/analytics/collections", response_model=CollectionsOut, summary="Owner: earned vs collected, ageing, dues by village")
async def a_collections(r: service.Rng = Depends(_filters), db: AsyncSession = Depends(get_db), _=Depends(OWNER)):
    return await service.collections(db, r)


@router.get("/analytics/season", response_model=SeasonOut, summary="Owner: season trends, EMI & subsidy")
async def a_season(r: service.Rng = Depends(_filters), db: AsyncSession = Depends(get_db), _=Depends(OWNER)):
    return await service.season(db, r)


@router.get("/exports/{view}.csv", response_class=Response, summary="CSV export of a view",
            responses={200: {"content": {"text/csv": {"schema": {"type": "string"}}}, "description": "CSV file"}})
async def export_csv(view: ExportView, r: service.Rng = Depends(_filters), db: AsyncSession = Depends(get_db), _=Depends(OWNER)):
    return Response(await service.export(db, view, r), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{view.value}-{r.lo}-{r.hi}.csv"'})


@router.post("/share", response_model=ShareOut, status_code=201, summary="Read-only snapshot link to the owner's WhatsApp")
async def share(body: ShareIn, db: AsyncSession = Depends(get_db), owner=Depends(OWNER)):
    if body.view not in (ExportView.today, ExportView.fleet, ExportView.collections, ExportView.season):
        raise AppError(ErrorCode.VALIDATION_FAILED, "Only today, fleet, collections and season can be shared as a link. Use the CSV export for others.")
    r = await service.resolve(db, body.range, body.date_from, body.date_to, body.village_id, body.machine_id)
    exp = utcnow() + timedelta(days=7)
    payload = {"k": "snap", "v": body.view.value, "a": r.lo.isoformat(), "b": r.hi.isoformat(), "vi": r.village_id and str(r.village_id),
               "m": r.machine_id and str(r.machine_id), "s": r.season, "exp": int(exp.timestamp())}
    url = public_url("snapshot", payload)
    await queue_message(db, owner.phone, TemplateKey.owner_snapshot, {"view": body.view.value, "link": url}, None,
                        dedupe_key=f"snapshot:{url[-40:]}")
    await emit(db, owner, "report.shared", "report", None, data={"view": body.view.value})
    await db.commit()
    return {"url": url, "expires_at": exp, "sent_to": owner.phone}


@public_router.get("/p/snapshot/{token}", response_model=SnapshotOut, summary="Read-only analytics snapshot (signed link, no login)")
async def snapshot(token: str, db: AsyncSession = Depends(get_db)):
    d = verify(token)
    if d.get("k") != "snap" or d["exp"] < utcnow().timestamp():
        raise not_found("Snapshot")
    r = service.Rng(date.fromisoformat(d["a"]), date.fromisoformat(d["b"]), d["vi"] and uuid.UUID(d["vi"]), d["m"] and uuid.UUID(d["m"]), d["s"])
    out = {"view": d["v"], "generated_at": utcnow()}
    out[d["v"]] = await {"today": lambda: service.today_view(db), "fleet": lambda: service.fleet(db, r),
                         "collections": lambda: service.collections(db, r), "season": lambda: service.season(db, r)}[d["v"]]()
    return out


@public_router.get("/p/booking/{token}", response_model=PublicBookingOut, summary="Public booking details (signed link, no login)")
async def public_booking(token: str, db: AsyncSession = Depends(get_db)):
    from app.farmers.models import Village
    from app.scheduling.models import Booking, Service
    payload = verify(token)
    if payload.get("k") != "booking" or not isinstance(payload.get("b"), str):
        raise not_found("Booking")
    try:
        booking_id = uuid.UUID(payload["b"])
    except ValueError as exc:
        raise not_found("Booking") from exc
    booking = await db.get(Booking, booking_id)
    if not booking:
        raise not_found("Booking")
    svc = await db.get(Service, booking.service_id)
    village = await db.get(Village, booking.village_id) if booking.village_id else None
    return {
        "ref": booking.ref, "state": booking.state, "service_code": svc.code,
        "village": {"id": village.id, "name": village.name, "name_hi": village.name_hi} if village else None,
        "job_start": booking.job_window.lower if booking.job_window else None,
        "job_end": booking.job_window.upper if booking.job_window else None,
        "estimated_paise": (booking.quote_snapshot or {}).get("estimated_paise"),
    }


@public_router.get("/p/bill/{token}", response_model=PublicBillOut, summary="Public Hindi bill (signed link, no login)")
async def bill(token: str, db: AsyncSession = Depends(get_db)):
    return await public.bill(db, token)


@public_router.get("/p/bill/{token}/pdf", response_class=Response, summary="The same bill as a PDF",
                   responses={200: {"content": {"application/pdf": {"schema": {"type": "string", "format": "binary"}}}, "description": "PDF"}})
async def bill_pdf(token: str, db: AsyncSession = Depends(get_db)):
    data = await public.bill(db, token)
    return Response(public.render_pdf(data), media_type="application/pdf", headers={"Content-Disposition": 'inline; filename="bill.pdf"'})


@public_router.post("/p/bill/{token}/cash", response_model=OkOut,
                    summary="Farmer chooses to pay cash to the operator (staff records the payment when collected)")
async def bill_cash(token: str, db: AsyncSession = Depends(get_db)):
    import uuid as _u
    from app.farmers.models import Farmer
    from app.notify.templates import inr
    b = await public.bill(db, token)
    fid = verify(token).get("f")
    if not fid:
        from app.billing.models import Invoice
        fid = str((await db.get(Invoice, _u.UUID(verify(token)["i"]))).farmer_id)
    farmer = await db.get(Farmer, _u.UUID(fid))
    await emit(db, None, "payment.cash_promised", "farmer", farmer.id, channels=(SseChannel.jobs,),
               data={"farmer": farmer.name, "amount_paise": b["balance_paise"]})
    await queue_message(db, farmer.phone, TemplateKey.cash_noted, {"amount": inr(max(b["balance_paise"], 0))}, farmer.id,
                        dedupe_key=f"cash_noted:{farmer.id}:{b['balance_paise']}")
    await db.commit()
    return {"ok": True}


@public_router.get("/p/queue/{token}", response_model=PublicQueueOut, summary="Public queue page in surge mode (masked names)")
async def queue_page(token: str, service_code: ServiceCode = Query(ServiceCode.seed_drill, alias="service"), db: AsyncSession = Depends(get_db)):
    from sqlalchemy import select
    from app.config import service as cfg
    from app.notify.templates import SERVICE_HI
    from app.scheduling import service as sched
    from app.scheduling.models import Service
    d = verify(token)
    if d.get("s") != "all" or not (await cfg.get_all(db))["surge"]["enabled"]:
        raise not_found("Queue page")
    svc = (await db.execute(select(Service).where(Service.code == service_code))).scalar_one()
    q = await sched.queue_view(db, svc)

    def mask(name: str) -> str:
        parts = name.split()
        return parts[0] + (f" {parts[-1][0]}." if len(parts) > 1 else "")
    return {"service_code": service_code, "service_hi": SERVICE_HI[service_code],
            "items": [{"position": i["position"], "name_masked": mask(i["farmer"]["name"]),
                       "village": (i["village"] or {}).get("name_hi") or (i["village"] or {}).get("name"),
                       "estimated_day": i["preferred_from"]} for i in q["items"]], "updated_at": utcnow()}


@live.get("/stream", response_class=StreamingResponse, summary="Server-sent events. Auth: Bearer header or a 60 s ?ticket= from POST /auth/stream-ticket",
          responses={200: {"model": SseEvent, "content": {"text/event-stream": {}}, "description": "SSE stream; data = SseEvent JSON"}})
async def sse(channels: list[SseChannel] = Query(list(SseChannel), description="Channels to subscribe to"),
              user=Depends(stream_user)):
    if user.role == Role.operator:
        channels = [c for c in channels if c == SseChannel.jobs]
    return StreamingResponse(stream(frozenset(c.value for c in channels)), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
