'''WhatsApp dialogues that need no staff: farmer onboarding and picking a free slot.

Farmers reply with a single number, so nothing here needs typing skill or an LLM.
All farmer-facing text is a fixed Hindi template.
'''
import logging
import re
import uuid
from datetime import datetime

from sqlalchemy import delete, select

from app.core.enums import CallbackReason, ConflictPolicy, ErrorCode, InboundSource, RequestState, TemplateKey
from app.core.errors import AppError
from app.core.timeutil import fmt_ist
from app.farmers.models import Farmer
from app.intake.models import InboundEvent, Request, WaConversation
from app.notify.service import queue_message

log = logging.getLogger(__name__)
HI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
WHATSAPP = (InboundSource.whatsapp_text, InboundSource.whatsapp_voice)


def choice(text: str) -> int | None:
    m = re.fullmatch(r"\s*(\d{1,2})\s*[.)]?\s*", (text or "").translate(HI_DIGITS))
    return int(m.group(1)) if m else None


async def get(db, phone: str) -> WaConversation | None:
    return (await db.execute(select(WaConversation).where(WaConversation.phone == phone).with_for_update())).scalar_one_or_none()


async def _set(db, phone: str, step: str, data: dict) -> None:
    c = await get(db, phone)
    if c is None:
        db.add(WaConversation(phone=phone, step=step, data=data))
    else:
        c.step, c.data = step, data
    await db.flush()


async def _end(db, phone: str) -> None:
    await db.execute(delete(WaConversation).where(WaConversation.phone == phone))


async def needs_onboarding(db, phone: str, farmer: Farmer | None) -> bool:
    'First contact: a number we have never taken a request from and whose village is unknown.'
    if farmer is not None and farmer.village_id is not None:
        return False
    return (await db.execute(select(Request.id).where(Request.phone == phone).limit(1))).first() is None


async def start_onboarding(db, ev: InboundEvent, transcript: str, farmer: Farmer | None) -> None:
    'Ask once for machine + location + field + name in a single message; the first message is kept.'
    from app.intake.service import find_or_create_farmer
    farmer = farmer or await find_or_create_farmer(db, ev.phone, None, None)
    await _set(db, ev.phone, "ask_details", {"first": transcript})
    await queue_message(db, ev.phone, TemplateKey.onboard_details, {}, farmer.id, dedupe_key=f"onboard_details:{ev.id}")


def _slot_opts(slots: list[dict]) -> str:
    return "\n".join(f"{i} - {s['label']}" for i, s in enumerate(slots, 1))


async def ack(db, r: Request) -> None:
    await queue_message(db, r.phone, TemplateKey.ack, {"ref": r.ref}, r.farmer_id, dedupe_key=f"ack:{r.id}")


async def ask_missing(db, r: Request) -> bool:
    'Ask the farmer once, in one message, for whatever the request still lacks. Their reply folds into the open draft.'
    from app.config import service as cfg
    from app.notify.templates import MISSING_ASK
    asks = [k for k in ("service_code", "village_id", "acres", "preferred_from") if k in (r.missing_fields or [])]
    said_place = ((r.extracted or {}).get("fields", {}).get("location") or {}).get("value")
    if said_place:
        asks = [k for k in asks if k != "village_id"]
    if not asks:
        return False
    lang = (await cfg.get_all(db)).get("farmer_language", "hi")
    items = ", ".join(f"{i}) {MISSING_ASK[lang][k]}" for i, k in enumerate(asks, 1))
    from app.ai import compose_followup
    from app.notify.templates import render
    fallback = render(TemplateKey.ask_missing, {"ref": r.ref, "items": items}, lang)
    body = await compose_followup(r.ref, r.transcript or "", [MISSING_ASK["en"][k] for k in asks], lang, fallback)
    await queue_message(db, r.phone, TemplateKey.ask_missing, {"ref": r.ref, "items": items}, r.farmer_id, body=body,
                        dedupe_key=f"ask_missing:{r.id}:{'-'.join(asks)}")
    return True


async def handle(db, ev: InboundEvent, transcript: str, stt_name: str) -> bool:
    'Returns True when the message was an answer inside an open dialogue.'
    c = await get(db, ev.phone)
    if c is None:
        from app.feedback import service as fb
        if (pending := await fb.open_request(db, ev.phone)) is not None:
            await fb.answer(db, pending, ev, transcript)
            return True
        return await _reply_one(db, ev, transcript)
    farmer = (await db.execute(select(Farmer).where(Farmer.phone == ev.phone))).scalar_one_or_none()
    fid = farmer and farmer.id
    if c.step == "ask_details":
        await _end(db, ev.phone)
        from app.intake.service import draft_and_book
        await draft_and_book(db, ev, f"{c.data.get('first', '')}\n{transcript}".strip(), stt_name)
        return True
    if c.step == "pick_slot":
        n = choice(transcript)
        if n is None:
            await _end(db, ev.phone)
            return False
        slots = c.data["slots"]
        if n == 0:
            from app.intake.service import _callback
            await _end(db, ev.phone)
            await _callback(db, ev, CallbackReason.low_confidence, farmer, request_id=uuid.UUID(c.data["request_id"]))
            return True
        if n > len(slots):
            await queue_message(db, ev.phone, TemplateKey.invalid_choice, {"options": _slot_opts(slots)}, fid,
                                dedupe_key=f"invalid_choice:{ev.id}")
            return True
        s = slots[n - 1]
        await _end(db, ev.phone)
        await book(db, uuid.UUID(c.data["request_id"]), datetime.fromisoformat(s["start"]), [uuid.UUID(x) for x in s["resource_ids"]])
        return True
    return False


async def book(db, request_id: uuid.UUID, start: datetime | None = None, resource_ids: list[uuid.UUID] | None = None) -> None:
    '''Fully automatic WhatsApp booking. Capacity is still guarded only by confirm_booking and the
    reservation EXCLUDE constraint, so two farmers can never hold the same machine: the loser gets fresh options.'''
    from app.scheduling.service import create_booking
    r = await db.get(Request, request_id)
    if r is None or r.state != RequestState.ready:
        return
    ref, phone, farmer_id, pref = r.ref, r.phone, r.farmer_id, r.preferred_from
    try:
        async with db.begin_nested():
            await create_booking(db, None, request_id, start=start, resource_ids=resource_ids)
        return
    except AppError as e:
        await db.refresh(r)
        if e.code != ErrorCode.SLOT_CONFLICT:
            log.info("auto-book %s left for staff: %s", ref, e.message)
            await queue_message(db, phone, TemplateKey.ack, {"ref": ref}, farmer_id, dedupe_key=f"ack:{request_id}")
            return
        slots = (e.details or {}).get("next_slots") or []
    if not slots:
        try:
            async with db.begin_nested():
                await create_booking(db, None, request_id, on_conflict=ConflictPolicy.waitlist)
        except AppError as e:
            await db.refresh(r)
            log.info("auto-waitlist %s left for staff: %s", ref, e.message)
            await queue_message(db, phone, TemplateKey.ack, {"ref": ref}, farmer_id, dedupe_key=f"ack:{request_id}")
        return
    offer = [{"start": s["start"].isoformat(), "resource_ids": [str(x["id"]) for x in s["resources"]],
              "label": f"{fmt_ist(s['start'], '%d/%m')} {fmt_ist(s['start'], '%H:%M')}–{fmt_ist(s['end'], '%H:%M')}"} for s in slots[:3]]
    r.extracted = {**(r.extracted or {}), "offer": offer}
    await _set(db, phone, "pick_slot", {"request_id": str(request_id), "slots": offer})
    day = fmt_ist(start, "%d/%m") if start else (pref.strftime("%d/%m") if pref else "")
    await queue_message(db, phone, TemplateKey.slot_options, {"ref": ref, "date": day, "options": _slot_opts(offer)}, farmer_id,
                        dedupe_key=f"slot_options:{request_id}:{offer[0]['start']}")


async def _reply_one(db, ev: InboundEvent, transcript: str) -> bool:
    '''"Send 1": the last message we sent decides the meaning. confirmed -> cancel that booking, straw_reaper_offer -> book it.'''
    if choice(transcript) != 1:
        return False
    from app.notify.models import OutboxMessage
    last = (await db.execute(select(OutboxMessage).where(
        OutboxMessage.to_phone == ev.phone, OutboxMessage.template.in_([TemplateKey.confirmed.value, TemplateKey.straw_reaper_offer.value]))
        .order_by(OutboxMessage.created_at.desc()).limit(1))).scalar_one_or_none()
    any_last = (await db.execute(select(OutboxMessage.template).where(OutboxMessage.to_phone == ev.phone)
                                 .order_by(OutboxMessage.created_at.desc()).limit(1))).scalar_one_or_none()
    if last is None or any_last != last.template:
        return False
    r = (await db.execute(select(Request).where(Request.ref == last.params.get("ref")))).scalar_one_or_none()
    if r is None:
        return False
    if last.template == TemplateKey.straw_reaper_offer.value:
        await book(db, r.id)
        return True
    from app.core.enums import BookingState
    from app.scheduling.models import Booking
    from app.scheduling.service import transition
    b = (await db.execute(select(Booking).where(Booking.request_id == r.id))).scalar_one_or_none()
    if b is None:
        return False
    try:
        async with db.begin_nested():
            await transition(db, None, b, BookingState.cancelled, "Cancelled by farmer on WhatsApp")
    except AppError as e:
        log.info("cancel by reply refused for %s: %s", b.ref, e.message)
        return False
    return True
