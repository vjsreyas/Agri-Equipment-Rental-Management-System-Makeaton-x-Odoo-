import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query, Response
from fastapi.responses import StreamingResponse

from app.analytics.schemas import (AnalyticsTodayOut, CollectionsOut, FleetAnalyticsOut, PublicBillOut, PublicQueueOut, SeasonOut,
                                   SseEvent, ShareIn, ShareOut, TodayOut)
from app.core.enums import AnalyticsRange, ExportView, Role, SseChannel
from app.core.mock import MOCK, mock
from app.core.security import STAFF, current_user, require
from app.core.sse import stream

router = APIRouter(tags=["analytics"])
public = APIRouter(tags=["public"])
live = APIRouter(tags=["live"])
OWNER = require()


def _filters(range: AnalyticsRange = AnalyticsRange.today, date_from: date | None = Query(None, alias="from"),
             date_to: date | None = Query(None, alias="to"), village_id: uuid.UUID | None = None, machine_id: uuid.UUID | None = None):
    return None


@router.get("/today", response_model=TodayOut, tags=["today"], summary="Home: counters + action list for staff", **MOCK)
async def today(response: Response, _=Depends(require(*STAFF, Role.mechanic))):
    return mock(response, TodayOut)


@router.get("/analytics/today", response_model=AnalyticsTodayOut, summary="Owner: today", **MOCK)
async def a_today(response: Response, _f=Depends(_filters), _=Depends(OWNER)):
    return mock(response, AnalyticsTodayOut)


@router.get("/analytics/fleet", response_model=FleetAnalyticsOut, summary="Owner: per-machine economics & utilisation", **MOCK)
async def a_fleet(response: Response, _f=Depends(_filters), _=Depends(OWNER)):
    return mock(response, FleetAnalyticsOut)


@router.get("/analytics/collections", response_model=CollectionsOut, summary="Owner: earned vs collected, ageing, dues by village", **MOCK)
async def a_collections(response: Response, _f=Depends(_filters), _=Depends(OWNER)):
    return mock(response, CollectionsOut)


@router.get("/analytics/season", response_model=SeasonOut, summary="Owner: season trends, EMI & subsidy", **MOCK)
async def a_season(response: Response, _f=Depends(_filters), _=Depends(OWNER)):
    return mock(response, SeasonOut)


@router.get("/exports/{view}.csv", response_class=Response, summary="CSV export of a view",
            responses={200: {"content": {"text/csv": {"schema": {"type": "string"}}}, "description": "CSV file"}}, **MOCK)
async def export_csv(view: ExportView, _f=Depends(_filters), _=Depends(OWNER)):
    return Response("resource,revenue_paise\nT-03,1270000\n", media_type="text/csv", headers={"X-Mock": "true"})


@router.post("/share", response_model=ShareOut, status_code=201, summary="Read-only snapshot link to the owner's WhatsApp", **MOCK)
async def share(body: ShareIn, response: Response, _=Depends(OWNER)):
    return mock(response, ShareOut)


@public.get("/p/bill/{token}", response_model=PublicBillOut, summary="Public Hindi bill (signed link, no login)", **MOCK)
async def bill(token: str, response: Response):
    return mock(response, PublicBillOut)


@public.get("/p/queue/{token}", response_model=PublicQueueOut, summary="Public queue page in surge mode (masked names)", **MOCK)
async def queue_page(token: str, response: Response):
    return mock(response, PublicQueueOut)


@live.get("/stream", response_class=StreamingResponse, summary="Server-sent events. Auth: Bearer header or ?access_token=",
          responses={200: {"model": SseEvent, "content": {"text/event-stream": {}}, "description": "SSE stream; data = SseEvent JSON"}})
async def sse(channels: list[SseChannel] = Query(list(SseChannel), description="Channels to subscribe to"),
              user=Depends(current_user)):
    if user.role == Role.operator:
        channels = [c for c in channels if c == SseChannel.jobs]
    return StreamingResponse(stream(frozenset(c.value for c in channels)), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
