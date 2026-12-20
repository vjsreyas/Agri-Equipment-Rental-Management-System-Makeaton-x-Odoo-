import hashlib
import hmac
import json
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, Header, Query, Request as HttpRequest
from fastapi.responses import PlainTextResponse
from pydantic import ValidationError
from sqlalchemy import func, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.common import OkOut
from app.audit.service import emit
from app.core.config import settings
from app.core.db import get_db
from app.core.enums import ErrorCode, InboundSource, RequestState, ServiceCode, SseChannel as CH
from app.core.errors import AppError, not_found
from app.core.pagination import decode, encode, paginate
from app.core.schema import Page, example_of
from app.core.timeutil import utcnow
from app.core.security import STAFF, require
from app.intake import service
from app.farmers.models import Farmer
from app.intake.models import CallbackTask, InboundEvent, Request
from app.intake.schemas import (AskFarmerIn, CallbackOut, ChatSendIn, ChatMessage, ChatThread, CallbackPatch, InboxItem, MergeIn, MissedCallIn, MissedCallSimIn,
                                RejectIn, RequestCreate, RequestOut, RequestPatch, VoiceWebhookIn, WebhookAck, WhatsAppWebhookIn)

router = APIRouter(tags=["intake"])
hooks = APIRouter(tags=["webhooks"])
STAFF_DEP = require(*STAFF)


@router.get("/inbox", response_model=Page(InboxItem), summary="Unified inbox, newest first by default (order=oldest for the fairness view); q searches name, phone, ref, notes, transcript")
async def inbox(village_id: uuid.UUID | None = None, service_code: ServiceCode | None = None,
                source: InboundSource | None = None, state: RequestState | None = None, urgent: bool | None = None,
                cursor: str | None = None, limit: int = Query(50, le=200), q: str | None = Query(None, max_length=80),
                order: str = Query("newest", pattern="^(newest|oldest)$"),
                include_activity: bool = Query(False, description="Include converted requests and WhatsApp messages without a request or callback."),
                db: AsyncSession = Depends(get_db), _=Depends(STAFF_DEP)):
    items, nxt = await service.inbox_page(db, village_id=village_id, service_code=service_code, source=source, state=state,
                                          urgent=urgent, cursor=cursor, limit=limit, q=q, newest_first=order == "newest",
                                          include_activity=include_activity)
    return {"items": items, "next_cursor": nxt}


@router.get("/chats", response_model=Page(ChatThread), summary="WhatsApp threads, latest first (both directions)")
async def chats(q: str | None = None, limit: int = Query(100, le=300), db: AsyncSession = Depends(get_db), _=Depends(STAFF_DEP)):
    from sqlalchemy import text
    rows = (await db.execute(text("""
        WITH m AS (
            SELECT phone, received_at AS at, coalesce(transcript, payload->'text'->>'body') AS txt, 'in' AS dir
              FROM inbound_event WHERE phone IS NOT NULL AND source IN ('whatsapp_text', 'whatsapp_voice', 'missed_call')
            UNION ALL
            SELECT to_phone, coalesce(sent_at, created_at), body, 'out' FROM outbox_message)
        SELECT * FROM (
            SELECT DISTINCT ON (m.phone) m.phone, m.at, m.txt, m.dir, count(*) OVER (PARTITION BY m.phone) AS n, f.id AS fid, f.name
              FROM m LEFT JOIN farmer f ON f.phone = m.phone
             WHERE (CAST(:q AS text) IS NULL OR m.phone ILIKE '%' || CAST(:q AS text) || '%' OR f.name ILIKE '%' || CAST(:q AS text) || '%')
             ORDER BY m.phone, m.at DESC) t
        ORDER BY at DESC LIMIT :lim"""), {"q": q, "lim": limit})).all()
    return {"items": [{"phone": r.phone, "farmer_id": r.fid, "farmer_name": r.name, "last_at": r.at, "last_text": r.txt,
                       "last_direction": r.dir, "message_count": r.n} for r in rows], "next_cursor": None}


@router.get("/chats/{phone}", response_model=Page(ChatMessage), summary="One WhatsApp thread, oldest first, voice notes with transcript")
async def chat_thread(phone: str, limit: int = Query(300, ge=1, le=500),
                      cursor: str | None = Query(None, description="Use next_cursor to load older messages."),
                      db: AsyncSession = Depends(get_db), _=Depends(STAFF_DEP)):
    from app.core import storage
    from app.notify.models import OutboxMessage
    outbound_at = func.coalesce(OutboxMessage.sent_at, OutboxMessage.created_at)
    incoming = select(InboundEvent).where(InboundEvent.phone == phone)
    outgoing = select(OutboxMessage).where(OutboxMessage.to_phone == phone)
    if cursor:
        try:
            at, message_id = decode(cursor)
            before = tuple_(datetime.fromisoformat(at), uuid.UUID(message_id))
        except (ValueError, TypeError) as exc:
            raise AppError(ErrorCode.VALIDATION_FAILED, "Invalid cursor; restart from the first page.") from exc
        incoming = incoming.where(tuple_(InboundEvent.received_at, InboundEvent.id) < before)
        outgoing = outgoing.where(tuple_(outbound_at, OutboxMessage.id) < before)
    evs = (await db.execute(incoming.order_by(InboundEvent.received_at.desc(), InboundEvent.id.desc())
                            .limit(limit + 1))).scalars().all()
    reqs = {r.event_id: r for r in (await db.execute(select(Request).where(
        Request.event_id.in_([e.id for e in evs]), Request.parent_request_id.is_(None),
    ))).scalars()} if evs else {}
    outs = (await db.execute(outgoing.order_by(outbound_at.desc(), OutboxMessage.id.desc())
                             .limit(limit + 1))).scalars().all()
    items = [{"id": e.id, "direction": "in", "kind": e.source.value, "at": e.received_at,
              "text": (e.payload.get("text") or {}).get("body") if isinstance(e.payload, dict) else None,
              "transcript": e.transcript or (reqs[e.id].transcript if e.id in reqs and e.source == InboundSource.whatsapp_voice else None),
              "media_url": storage.get_url(e.media_key, 60) if e.media_key else None,
              "request_ref": reqs[e.id].ref if e.id in reqs else None,
              "request_id": reqs[e.id].id if e.id in reqs else None, "state": e.status.value} for e in evs]
    items += [{"id": o.id, "direction": "out", "kind": o.template.value, "at": o.sent_at or o.created_at, "text": o.body,
               "transcript": None, "media_url": None, "request_ref": None, "state": o.state.value} for o in outs]
    items.sort(key=lambda x: (x["at"], x["id"]))
    page = items[-limit:]
    next_cursor = encode(page[0]["at"].isoformat(), page[0]["id"]) if len(items) > limit else None
    return {"items": page, "next_cursor": next_cursor}


@router.delete("/chats", response_model=OkOut, summary="Owner only: delete all chats plus every farmer, request, booking, job, bill and payment")
async def clear_chats(db: AsyncSession = Depends(get_db), actor=Depends(require())):
    from sqlalchemy import text
    from app.core import storage
    keys = (await db.execute(text("SELECT media_key FROM inbound_event WHERE media_key IS NOT NULL"))).scalars().all()
    from types import SimpleNamespace
    who = SimpleNamespace(id=actor.id, role=actor.role)
    await db.rollback()
    from sqlalchemy.ext.asyncio import create_async_engine
    eng = create_async_engine(settings.migration_database_url)
    try:
        async with eng.begin() as conn:
            await conn.execute(text("TRUNCATE inbound_event, outbox_message, wa_conversation, callback_task, request, booking, farmer "
                                    "RESTART IDENTITY CASCADE"))
            for seq, start in (("request_ref_seq", 1001), ("booking_ref_seq", 5001), ("invoice_no_seq", 1)):
                await conn.execute(text(f"ALTER SEQUENCE {seq} RESTART WITH {start}"))
    finally:
        await eng.dispose()
    await emit(db, who, "chat.cleared", "chat", None, channels=(CH.inbox,), data={"media_files": len(keys)})
    await db.commit()
    for k in keys:
        try:
            await storage.remove(k)
        except Exception:
            pass
    return {"ok": True}


@router.post("/chats/{phone}/messages", response_model=OkOut, status_code=201, summary="Manager sends a free-text WhatsApp message to a farmer")
async def chat_send(phone: str, body: ChatSendIn, db: AsyncSession = Depends(get_db), actor=Depends(STAFF_DEP)):
    from app.core.enums import TemplateKey
    from app.notify.service import queue_message
    text_ = body.text.strip()
    if not text_:
        raise AppError(ErrorCode.VALIDATION_FAILED, "Message is empty.", {"required": ["text"]})
    f = (await db.execute(select(Farmer).where(Farmer.phone == phone))).scalar_one_or_none()
    await queue_message(db, phone, TemplateKey.staff_message, {"text": text_}, f and f.id, dedupe_key=f"staff:{uuid.uuid4()}")
    await emit(db, actor, "chat.staff_message", "chat", f.id if f else uuid.uuid4(), data={"phone": phone})
    await db.commit()
    return {"ok": True}


@router.post("/requests", response_model=RequestOut, status_code=201, summary="Manual entry (walk-in / phone), incl. group requests")
async def create_request(body: RequestCreate, db: AsyncSession = Depends(get_db), actor=Depends(STAFF_DEP)):
    r = await service.create_manual(db, actor, body)
    await db.commit()
    return await service.request_out(db, r)


async def _req(db, request_id) -> Request:
    r = await db.get(Request, request_id)
    if not r:
        raise not_found("Request")
    return r


@router.get("/requests/{request_id}", response_model=RequestOut, summary="Request detail with transcript, confidence and suggestions")
async def get_request(request_id: uuid.UUID, db: AsyncSession = Depends(get_db), _=Depends(STAFF_DEP)):
    return await service.request_out(db, await _req(db, request_id))


@router.patch("/requests/{request_id}", response_model=RequestOut, summary="Edit extracted fields / link farmer & field")
async def patch_request(request_id: uuid.UUID, body: RequestPatch, db: AsyncSession = Depends(get_db), actor=Depends(STAFF_DEP)):
    r = await service.patch_request(db, actor, await _req(db, request_id), body.model_dump(exclude_unset=True))
    await db.commit()
    return await service.request_out(db, r)


@router.post("/requests/{request_id}/merge", response_model=RequestOut, summary="Mark duplicate and merge (history kept)")
async def merge_request(request_id: uuid.UUID, body: MergeIn, db: AsyncSession = Depends(get_db), actor=Depends(STAFF_DEP)):
    r = await service.merge_request(db, actor, await _req(db, request_id), body.into_request_id, body.note)
    await db.commit()
    return await service.request_out(db, r)


@router.post("/requests/{request_id}/reject", response_model=RequestOut, summary="Reject with reason")
async def reject_request(request_id: uuid.UUID, body: RejectIn, db: AsyncSession = Depends(get_db), actor=Depends(STAFF_DEP)):
    r = await service.reject_request(db, actor, await _req(db, request_id), body.reason)
    await db.commit()
    return await service.request_out(db, r)


@router.post("/requests/{request_id}/ask-farmer", response_model=RequestOut, summary="Send a fixed Hindi clarification question")
async def ask_farmer(request_id: uuid.UUID, body: AskFarmerIn, db: AsyncSession = Depends(get_db), actor=Depends(STAFF_DEP)):
    r = await service.ask_farmer(db, actor, await _req(db, request_id), body.field)
    await db.commit()
    return await service.request_out(db, r)


async def _callback_out(db, cb: CallbackTask) -> dict:
    f = cb.farmer_id and await db.get(Farmer, cb.farmer_id)
    ref = None
    if f:
        from app.farmers.models import Village
        v = f.village_id and await db.get(Village, f.village_id)
        ref = {"id": f.id, "name": f.name, "phone": f.phone, "village": v and {"id": v.id, "name": v.name, "name_hi": v.name_hi}}
    return {"id": cb.id, "event_id": cb.event_id, "request_id": cb.request_id, "farmer": ref, "phone": cb.phone, "reason": cb.reason,
            "due_at": cb.due_at, "done_at": cb.done_at, "done_by": cb.done_by, "outcome": cb.outcome,
            "age_seconds": int((utcnow() - cb.created_at).total_seconds()), "created_at": cb.created_at}


@router.get("/callbacks", response_model=Page(CallbackOut), summary="Callback tasks (missed calls, unclear messages)")
async def list_callbacks(open_only: bool = True, cursor: str | None = None, limit: int = Query(50, le=200),
                         db: AsyncSession = Depends(get_db), _=Depends(STAFF_DEP)):
    stmt = select(CallbackTask)
    if open_only:
        stmt = stmt.where(CallbackTask.done_at.is_(None))
    items, nxt = await paginate(db, stmt, CallbackTask.created_at, CallbackTask.id, cursor, limit, cast=datetime.fromisoformat)
    return {"items": [await _callback_out(db, c) for c in items], "next_cursor": nxt}


@router.patch("/callbacks/{callback_id}", response_model=CallbackOut, summary="Complete a callback task")
async def patch_callback(callback_id: uuid.UUID, body: CallbackPatch, db: AsyncSession = Depends(get_db), actor=Depends(STAFF_DEP)):
    cb = await db.get(CallbackTask, callback_id)
    if not cb:
        raise not_found("Callback")
    if body.done and cb.done_at is None:
        cb.done_at, cb.done_by = utcnow(), actor.id
    elif not body.done:
        cb.done_at = cb.done_by = None
    if body.outcome is not None:
        cb.outcome = body.outcome
    await emit(db, actor, "callback.done" if body.done else "callback.reopened", "callback_task", cb.id, channels=(CH.inbox,),
               data={"phone": cb.phone})
    await db.commit()
    return await _callback_out(db, cb)


@router.post("/intake/simulate-missed-call", response_model=WebhookAck, summary="'Simulate missed call' button (same handler as the webhook)")
async def simulate_missed_call(body: MissedCallSimIn, db: AsyncSession = Depends(get_db), _=Depends(STAFF_DEP)):
    st, eid = await service.ingest_missed_call(db, f"sim-{uuid.uuid4()}", body.phone, None, {"simulated": True, "phone": body.phone})
    await db.commit()
    return {"status": st, "event_id": eid}


def _verify_signature(raw: bytes, header: str | None) -> None:
    secret = settings.whatsapp_app_secret
    if not secret or not header:
        raise AppError(ErrorCode.INVALID_SIGNATURE, "Missing webhook signature.")
    want = "sha256=" + hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(want, header):
        raise AppError(ErrorCode.INVALID_SIGNATURE, "Webhook signature does not match.")


@hooks.get("/webhooks/whatsapp", response_class=PlainTextResponse, summary="Meta webhook verification (hub.challenge)")
async def wa_verify(mode: str = Query(alias="hub.mode"), token: str = Query(alias="hub.verify_token"),
                    challenge: str = Query(alias="hub.challenge")):
    if mode != "subscribe" or token != settings.whatsapp_verify_token:
        raise AppError(ErrorCode.FORBIDDEN, "Verify token mismatch.")
    return challenge


@hooks.post("/webhooks/whatsapp", response_model=WebhookAck, summary="Receive WhatsApp messages (X-Hub-Signature-256)",
            openapi_extra={"requestBody": {"required": True, "content": {"application/json": {
                "schema": {"type": "object", "description": "Meta WhatsApp Cloud API envelope; signature is over the raw body."},
                "example": WhatsAppWebhookIn.model_config["json_schema_extra"]["examples"][0]}}}})
async def wa_receive(request: HttpRequest, db: AsyncSession = Depends(get_db),
                     x_hub_signature_256: str | None = Header(None, description="sha256=HMAC of the RAW body with the app secret.")):
    raw = await request.body()
    _verify_signature(raw, x_hub_signature_256)
    try:
        WhatsAppWebhookIn.model_validate_json(raw)
    except ValidationError as e:
        raise AppError(ErrorCode.VALIDATION_FAILED, "Not a WhatsApp webhook payload.") from e
    st, eid = await service.ingest_whatsapp(db, json.loads(raw))
    await db.commit()
    return {"status": st, "event_id": eid}


@hooks.post("/webhooks/missed-call", response_model=WebhookAck, summary="Missed call (X-Webhook-Secret); creates a callback task")
async def missed_call(body: MissedCallIn, db: AsyncSession = Depends(get_db),
                      x_webhook_secret: str | None = Header(None, description="Shared telephony secret.")):
    import hmac as _h
    if not x_webhook_secret or not _h.compare_digest(x_webhook_secret, settings.telephony_webhook_secret):
        raise AppError(ErrorCode.INVALID_SIGNATURE, "Missing or wrong X-Webhook-Secret.")
    st, eid = await service.ingest_missed_call(db, body.provider_call_id, body.phone, body.called_at, body.model_dump(mode="json"))
    await db.commit()
    return {"status": st, "event_id": eid}


@hooks.post("/webhooks/voice", response_model=WebhookAck, summary="P2 voice agent webhook (FEATURE_VOICE_AGENT)")
async def voice(body: VoiceWebhookIn, request: HttpRequest):
    if not settings.feature_voice_agent:
        raise AppError(ErrorCode.FEATURE_DISABLED, "The after-hours voice agent (P2) is disabled. Set FEATURE_VOICE_AGENT=true.")
    raise AppError(ErrorCode.FEATURE_DISABLED, "Voice agent provider not configured.")


__all__ = ["router", "hooks", "OkOut", "example_of", "InboundEvent"]
