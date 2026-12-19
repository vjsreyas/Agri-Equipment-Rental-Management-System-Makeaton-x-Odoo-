import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, Query, Request as HttpRequest, Response
from fastapi.responses import PlainTextResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.common import OkOut
from app.core.config import settings
from app.core.db import get_db
from app.core.enums import ErrorCode, InboundSource, RequestState, ServiceCode
from app.core.errors import AppError, not_found
from app.core.mock import MOCK, mock
from app.core.schema import Page
from app.core.security import STAFF, require
from app.intake import service
from app.intake.models import Request
from app.intake.schemas import (AskFarmerIn, CallbackOut, CallbackPatch, InboxItem, MergeIn, MissedCallIn, MissedCallSimIn,
                                RejectIn, RequestCreate, RequestOut, RequestPatch, VoiceWebhookIn, WebhookAck, WhatsAppWebhookIn)

router = APIRouter(tags=["intake"])
hooks = APIRouter(tags=["webhooks"])
STAFF_DEP = require(*STAFF)


@router.get("/inbox", response_model=Page(InboxItem), summary="Unified inbox sorted by original receipt time", **MOCK)
async def inbox(response: Response, village_id: uuid.UUID | None = None, service_code: ServiceCode | None = None,
                source: InboundSource | None = None, state: RequestState | None = None, urgent: bool | None = None,
                cursor: str | None = None, limit: int = Query(50, le=200), _=Depends(STAFF_DEP)):
    return mock(response, Page(InboxItem))


@router.post("/requests", response_model=RequestOut, status_code=201, summary="Manual entry (walk-in / phone), incl. group requests")
async def create_request(body: RequestCreate, db: AsyncSession = Depends(get_db), actor=Depends(STAFF_DEP)):
    r = await service.create_manual(db, actor, body)
    await db.commit()
    return await service.request_out(db, r)


@router.get("/requests/{request_id}", response_model=RequestOut, summary="Request detail with transcript, confidence and suggestions")
async def get_request(request_id: uuid.UUID, db: AsyncSession = Depends(get_db), _=Depends(STAFF_DEP)):
    r = await db.get(Request, request_id)
    if not r:
        raise not_found("Request")
    return await service.request_out(db, r)


@router.patch("/requests/{request_id}", response_model=RequestOut, summary="Edit extracted fields / link farmer & field", **MOCK)
async def patch_request(request_id: uuid.UUID, body: RequestPatch, response: Response, _=Depends(STAFF_DEP)):
    return mock(response, RequestOut, id=str(request_id))


@router.post("/requests/{request_id}/merge", response_model=RequestOut, summary="Mark duplicate and merge (history kept)", **MOCK)
async def merge_request(request_id: uuid.UUID, body: MergeIn, response: Response, _=Depends(STAFF_DEP)):
    return mock(response, RequestOut, state="merged")


@router.post("/requests/{request_id}/reject", response_model=RequestOut, summary="Reject with reason", **MOCK)
async def reject_request(request_id: uuid.UUID, body: RejectIn, response: Response, _=Depends(STAFF_DEP)):
    return mock(response, RequestOut, state="rejected", reject_reason=body.reason)


@router.post("/requests/{request_id}/ask-farmer", response_model=RequestOut, summary="Send a fixed Hindi clarification question", **MOCK)
async def ask_farmer(request_id: uuid.UUID, body: AskFarmerIn, response: Response, _=Depends(STAFF_DEP)):
    return mock(response, RequestOut, state="clarification_requested")


@router.get("/callbacks", response_model=Page(CallbackOut), summary="Callback tasks (missed calls, unclear messages)", **MOCK)
async def list_callbacks(response: Response, open_only: bool = True, cursor: str | None = None, limit: int = Query(50, le=200),
                         _=Depends(STAFF_DEP)):
    return mock(response, Page(CallbackOut))


@router.patch("/callbacks/{callback_id}", response_model=CallbackOut, summary="Complete a callback task", **MOCK)
async def patch_callback(callback_id: uuid.UUID, body: CallbackPatch, response: Response, _=Depends(STAFF_DEP)):
    return mock(response, CallbackOut, id=str(callback_id), outcome=body.outcome)


@router.post("/intake/simulate-missed-call", response_model=WebhookAck, summary="'Simulate missed call' button (same handler as the webhook)", **MOCK)
async def simulate_missed_call(body: MissedCallSimIn, response: Response, _=Depends(STAFF_DEP)):
    return mock(response, WebhookAck)


# ---------------- webhooks (signature-verified, not JWT)
@hooks.get("/webhooks/whatsapp", response_class=PlainTextResponse, summary="Meta webhook verification (hub.challenge)")
async def wa_verify(mode: str = Query(alias="hub.mode"), token: str = Query(alias="hub.verify_token"),
                    challenge: str = Query(alias="hub.challenge")):
    if mode != "subscribe" or token != settings.whatsapp_verify_token:
        raise AppError(ErrorCode.FORBIDDEN, "Verify token mismatch.")
    return challenge


@hooks.post("/webhooks/whatsapp", response_model=WebhookAck, summary="Receive WhatsApp messages (X-Hub-Signature-256)", **MOCK)
async def wa_receive(body: WhatsAppWebhookIn, response: Response):
    return mock(response, WebhookAck)


@hooks.post("/webhooks/missed-call", response_model=WebhookAck, summary="Missed call (X-Webhook-Secret); creates a callback task", **MOCK)
async def missed_call(body: MissedCallIn, response: Response):
    return mock(response, WebhookAck)


@hooks.post("/webhooks/voice", response_model=WebhookAck, summary="P2 voice agent webhook (FEATURE_VOICE_AGENT)")
async def voice(body: VoiceWebhookIn, request: HttpRequest):
    if not settings.feature_voice_agent:
        raise AppError(ErrorCode.FEATURE_DISABLED, "The after-hours voice agent (P2) is disabled. Set FEATURE_VOICE_AGENT=true.")
    raise AppError(ErrorCode.FEATURE_DISABLED, "Voice agent provider not configured.")


__all__ = ["router", "hooks", "OkOut", "datetime"]
