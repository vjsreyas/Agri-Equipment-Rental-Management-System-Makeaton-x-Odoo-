import uuid
import logging
import re
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from app import ai
from app.ai.base import Catalogue, Extraction, parse_extraction
from app.audit.service import emit
from app.config.integrations import tracked
from app.core.config import settings
from app.core.enums import (CallbackReason, InboundSource, InboundStatus, LandUnit, RequestState, ServiceCode, SseChannel as CH,
                            TemplateKey)
from app.core.errors import AppError, not_found
from app.core.jobqueue import enqueue
from app.core.timeutil import ist_today, utcnow
from app.farmers import service as farmers
from app.farmers.models import Farmer, Field, Village
from app.intake.models import CallbackTask, InboundEvent, Request
from app.notify.service import queue_message

CONF_THRESHOLD = settings.confidence_threshold
REQUIRED = ("farmer_id", "service_code", "village_id", "acres", "preferred_from")
EXTRACTED_LAND_UNITS = {
    "एकड़": "acre", "एकड़": "acre", "acres": "acre",
    "बीघा": "bigha", "bighas": "bigha",
    "हेक्टेयर": "hectare", "hectares": "hectare",
}

log = logging.getLogger(__name__)


def missing(r: Request) -> list[str]:
    # acres is derived from area + unit + the village's district; if the farmer gave a size, only the village is missing.
    given = r.area_value is not None and r.area_unit is not None
    return [k for k in REQUIRED if getattr(r, k) is None and not (k == "acres" and given)]


async def recompute_area(db, r: Request) -> None:
    r.acres_override = r.land_factor = None
    if r.field_id and r.area_value is None:
        f = await db.get(Field, r.field_id)
        r.acres_override, r.land_factor, r.village_id = f.acres, f.district_factor, r.village_id or f.village_id
        return
    if r.area_value is not None and r.area_unit is not None and r.village_id:
        v = await db.get(Village, r.village_id)
        r.land_factor = await farmers.factor(db, v.district, r.area_unit)


async def find_or_create_farmer(db, phone: str, name: str | None, village_id) -> Farmer:
    f = (await db.execute(select(Farmer).where(Farmer.phone == phone))).scalar_one_or_none()
    if f is None:
        f = Farmer(name=name or phone, phone=phone, village_id=village_id)
        db.add(f)
        await db.flush()
    return f


_DEVA = dict(zip("कखगघङचछजझञटठडढणतथदधनपफबभमरलवशषसळं",
                 "kkggnccjjnttddnttddnpfbbmrlvsssln")) | dict(zip("\u0958\u0959\u095a\u095b\u095c\u095d\u095e", "kkgjddf"))  # precomposed nukta letters; य/ह skipped like y/h
# Speech-to-text and farmers blur voiced/unvoiced and d/r ("bhagoda", "pagoda", "भागोड़ों" all mean Bhagora),
# so compare consonant skeletons with those pairs folded together.
_FOLD = str.maketrans("pbdrkgcjfvwzqx", "bbrrggjjfvvjgk")


def _sound_key(s: str) -> str:
    out = []
    s = re.sub(r"[ंँ](?![\u0900-\u097f])", "", s)  # oblique "भागोड़ों" -> "भागोड़ो"
    for ch in s.lower():
        if ch in _DEVA:
            out.append(_DEVA[ch])
        elif "a" <= ch <= "z" and ch not in "aeiouyh":
            out.append(ch)
    k = "".join(out).translate(_FOLD)
    return re.sub(r"(.)\1+", r"\1", k)


async def _match_village(db, text_: str, inside: bool = False):
    'inside=True only accepts a village name found within a longer message, never the reverse.'
    t = text_.strip().lower()
    if not t:
        return None
    villages = (await db.execute(select(Village))).scalars().all()
    for v in villages:
        names = [n.lower() for n in (v.name, v.name_hi) if n]
        if any(n in t or (not inside and t in n) for n in names):
            return v
    # Fuzzy pass: unique consonant-skeleton match per word, so "bhagoda" / "pagoda" / "भागोड़ों" find Bhagora.
    words = {_sound_key(w) for w in re.findall(r"[\w\u0900-\u097f]+", t)}
    if not inside:
        words.add(_sound_key(t))
    words = {w for w in words if len(w) >= 3}
    hits = {v.id: v for v in villages for n in (v.name, v.name_hi) if n and _sound_key(n) in words}
    return next(iter(hits.values())) if len(hits) == 1 else None


async def create_manual(db, actor, body) -> Request:
    now = utcnow()
    ev = InboundEvent(source=body.source, provider_msg_id=f"manual-{uuid.uuid4()}", phone=body.phone,
                      payload=body.model_dump(mode="json"), received_at=now, status=InboundStatus.linked)
    db.add(ev)
    await db.flush()
    farmer = await db.get(Farmer, body.farmer_id) if body.farmer_id else await find_or_create_farmer(db, body.phone, body.name, body.village_id)
    if not farmer:
        raise not_found("Farmer")
    data = body.model_dump(exclude={"children", "source", "phone", "name", "farmer_id"})
    r = Request(event_id=ev.id, farmer_id=farmer.id, source=body.source, phone=body.phone, received_at=now,
                extracted={}, confidence={}, **data)
    r.village_id = r.village_id or farmer.village_id
    await recompute_area(db, r)
    db.add(r)
    await db.flush()
    for ch in body.children or []:
        cf = await db.get(Farmer, ch.farmer_id) if ch.farmer_id else await find_or_create_farmer(db, ch.phone or f"{body.phone}-{uuid.uuid4().hex[:4]}", ch.name, r.village_id)
        c = Request(event_id=ev.id, farmer_id=cf.id, parent_request_id=r.id, group_id=body.group_id, source=body.source,
                    phone=cf.phone, received_at=now, service_code=r.service_code, village_id=cf.village_id or r.village_id,
                    crop=r.crop, field_id=ch.field_id, area_value=ch.area_value, area_unit=ch.area_unit,
                    preferred_from=r.preferred_from, preferred_to=r.preferred_to, extracted={}, confidence={})
        await recompute_area(db, c)
        c.missing_fields = missing(c)
        c.state = RequestState.ready if not c.missing_fields else RequestState.needs_review
        db.add(c)
    r.missing_fields = [m for m in missing(r) if not (body.children and m == "acres")]
    r.state = RequestState.ready if not r.missing_fields else RequestState.needs_review
    await db.flush()
    await emit(db, actor, "request.drafted", "request", r.id, channels=(CH.inbox,),
               data={"ref": r.ref, "source": r.source, "state": r.state}, after={"state": r.state})
    await queue_message(db, body.phone, TemplateKey.ack, {"ref": r.ref}, farmer.id, dedupe_key=f"ack:{r.id}")
    return r


async def request_out(db, r: Request) -> dict:
    from app.scheduling.models import Booking
    farmer = r.farmer_id and await db.get(Farmer, r.farmer_id)
    vids = {x for x in (r.village_id, farmer and farmer.village_id) if x}
    villages = {v.id: v for v in (await db.execute(select(Village).where(Village.id.in_(vids)))).scalars()} if vids else {}

    def vref(vid):
        v = villages.get(vid)
        return v and {"id": v.id, "name": v.name, "name_hi": v.name_hi}
    fields = []
    if farmer:
        fields = (await db.execute(select(Field).where(Field.farmer_id == farmer.id, Field.is_current))).scalars().all()
        fv = {v.id: v for v in (await db.execute(select(Village).where(Village.id.in_({f.village_id for f in fields})))).scalars()}
        fields = [{**{c: getattr(f, c) for c in ("id", "lineage_id", "version", "farmer_id", "label", "raw_area", "raw_unit",
                                               "district", "district_factor", "acres", "lat", "lng", "crop_by_season", "created_at")},
                   "village": fv.get(f.village_id) and {"id": f.village_id, "name": fv[f.village_id].name, "name_hi": fv[f.village_id].name_hi}}
                  for f in fields]
    booking_id = (await db.execute(select(Booking.id).where(Booking.request_id == r.id))).scalar_one_or_none()
    children = (await db.execute(select(Request.id).where(Request.parent_request_id == r.id))).scalars().all()
    ev = r.event_id and await db.get(InboundEvent, r.event_id)
    thr = CONF_THRESHOLD
    return {"id": r.id, "ref": r.ref, "event_id": r.event_id, "source": r.source, "state": r.state, "received_at": r.received_at,
            "phone": r.phone, "farmer": farmer and {"id": farmer.id, "name": farmer.name, "phone": farmer.phone, "village": vref(farmer.village_id)},
            "field_id": r.field_id, "suggested_fields": fields, "parent_request_id": r.parent_request_id, "child_count": len(children),
            "group_id": r.group_id, "service_code": r.service_code, "village": vref(r.village_id), "crop": r.crop,
            "area_value": r.area_value, "area_unit": r.area_unit, "land_factor": r.land_factor, "acres": r.acres,
            "preferred_from": r.preferred_from, "preferred_to": r.preferred_to, "group_size": r.group_size, "notes": r.notes,
            "transcript": r.transcript, "media_key": ev.media_key if ev else None, "confidence": r.confidence or {}, "missing_fields": r.missing_fields or [],
            "needs_review": bool(r.missing_fields) or bool((r.extracted or {}).get("invalid")) or any(v < thr for v in (r.confidence or {}).values()),
            "duplicate_of_id": r.duplicate_of_id, "booking_id": booking_id, "callback_task_id": None, "reject_reason": r.reject_reason}




def norm_phone(p: str) -> str:
    digits = "".join(c for c in p if c.isdigit())
    return "+" + digits


async def store_event(db, source: InboundSource, provider_msg_id: str, phone: str | None, payload: dict,
                      received_at: datetime, status: InboundStatus = InboundStatus.received,
                      error: str | None = None) -> tuple[uuid.UUID, bool]:
    row = (await db.execute(insert(InboundEvent).values(
        source=source, provider_msg_id=provider_msg_id, phone=phone, payload=payload, received_at=received_at, status=status, error=error,
    ).on_conflict_do_nothing(index_elements=["source", "provider_msg_id"]).returning(InboundEvent.id))).scalar_one_or_none()
    if row:
        return row, True
    eid = (await db.execute(select(InboundEvent.id).where(InboundEvent.source == source,
                                                          InboundEvent.provider_msg_id == provider_msg_id))).scalar_one()
    return eid, False


async def voice_throttled(db, phone: str) -> bool:
    since = utcnow() - timedelta(minutes=settings.voice_note_window_minutes)
    n = (await db.execute(select(func.count()).select_from(InboundEvent).where(
        InboundEvent.phone == phone, InboundEvent.source == InboundSource.whatsapp_voice, InboundEvent.received_at > since,
        InboundEvent.error.is_(None)))).scalar()
    return n >= settings.voice_note_limit


async def ingest_whatsapp(db, envelope: dict) -> tuple[str, uuid.UUID | None]:
    status, last = "duplicate", None
    for entry in envelope.get("entry", []):
        for change in entry.get("changes", []):
            for m in (change.get("value") or {}).get("messages", []) or []:
                kind = m.get("type")
                if kind in ("audio", "voice"):
                    source = InboundSource.whatsapp_voice
                elif kind == "text":
                    source = InboundSource.whatsapp_text
                else:
                    source = None
                try:
                    at = datetime.fromtimestamp(int(m["timestamp"]), tz=utcnow().tzinfo)
                except (KeyError, ValueError, TypeError):
                    at = utcnow()
                phone = norm_phone(m.get("from", ""))
                throttled = source == InboundSource.whatsapp_voice and await voice_throttled(db, phone)
                eid, created = await store_event(
                    db, source or InboundSource.whatsapp_text, m["id"], phone, m, min(at, utcnow()),
                    InboundStatus.received if source and not throttled else InboundStatus.unhandled,
                    "throttled: too many voice notes from this sender" if throttled else None)
                last = eid
                if created:
                    status = "accepted"
                    await emit(db, None, "event.received", "inbound_event", eid, channels=(CH.inbox,), audit=False,
                               data={"source": (source or InboundSource.whatsapp_text).value, "phone": norm_phone(m.get("from", ""))})
                    if source and not throttled:
                        await enqueue(db, "process_inbound", {"event_id": str(eid)}, dedupe_key=f"process_inbound:{eid}")
    return status, last


async def ingest_missed_call(db, provider_call_id: str, phone: str, called_at: datetime | None,
                             raw: dict | None = None) -> tuple[str, uuid.UUID]:
    eid, created = await store_event(db, InboundSource.missed_call, provider_call_id, norm_phone(phone),
                                     raw or {"provider_call_id": provider_call_id, "phone": phone},
                                     min(called_at or utcnow(), utcnow()))
    if created:
        await emit(db, None, "event.received", "inbound_event", eid, channels=(CH.inbox,), audit=False,
                   data={"source": "missed_call", "phone": norm_phone(phone)})
        await enqueue(db, "process_inbound", {"event_id": str(eid)}, dedupe_key=f"process_inbound:{eid}")
    return ("accepted" if created else "duplicate"), eid


async def farmer_by_phone(db, phone: str) -> Farmer | None:
    return (await db.execute(select(Farmer).where(Farmer.phone == phone))).scalar_one_or_none()


async def _callback(db, ev: InboundEvent, reason: CallbackReason, farmer: Farmer | None, request_id=None, due_in=timedelta(hours=1)):
    cb = CallbackTask(event_id=ev.id, request_id=request_id, farmer_id=farmer and farmer.id, phone=ev.phone or "",
                      reason=reason, due_at=utcnow() + due_in)
    db.add(cb)
    await db.flush()
    await emit(db, None, "callback.created", "callback_task", cb.id, channels=(CH.inbox,), data={"reason": reason.value, "phone": ev.phone})


async def process_missed_call(db, ev: InboundEvent) -> None:
    farmer = await farmer_by_phone(db, ev.phone)
    await _callback(db, ev, CallbackReason.missed_call, farmer)
    await queue_message(db, ev.phone, TemplateKey.missed_call, {}, farmer and farmer.id, dedupe_key=f"missed_call:{ev.id}")
    ev.status = InboundStatus.linked


async def _transcript_of(db, ev: InboundEvent) -> tuple[str, str]:
    if ev.source == InboundSource.whatsapp_text:
        return ((ev.payload.get("text") or {}).get("body") or "").strip(), "text"
    from app.core import storage
    from app.media import ogg_to_wav
    media_id = (ev.payload.get("audio") or ev.payload.get("voice") or {}).get("id")
    if not media_id:
        return "", "none"
    data, mime = await ai.get_whatsapp().download_media(media_id)
    d = utcnow()
    ev.media_key = f"voice_note/{d:%Y/%m/%d}/{ev.id}.ogg"
    async with tracked("storage"):
        await storage.put_bytes(ev.media_key, data, mime)
    if settings.ai_mode == "live":
        data, mime = await ogg_to_wav(data), "audio/wav"
    stt = ai.get_stt()
    async with tracked("stt"):
        try:
            text = (await stt.transcribe(data, mime)).strip()
        except Exception:
            fb = settings.stt_fallback
            if settings.ai_mode != "live" or not fb or fb == settings.stt_provider:
                raise
            log.warning("stt primary failed, falling back to %s", fb, exc_info=True)
            stt = ai.get_stt(fb)
            text = (await stt.transcribe(data, mime)).strip()
    return text, stt.name


def _num(v) -> Decimal | None:
    try:
        d = Decimal(str(v))
        return d if d > 0 else None
    except (InvalidOperation, ValueError, TypeError):
        return None


MERGE_WINDOW = timedelta(hours=6)


async def _open_request_for(db, phone: str, at) -> Request | None:
    q = (select(Request).where(Request.phone == phone, Request.state.in_([RequestState.needs_review, RequestState.ready]),
                               Request.received_at >= at - MERGE_WINDOW)
         .order_by(Request.received_at.desc()).limit(1))
    return (await db.execute(q)).scalar_one_or_none()


async def _fold_into(db, old: Request, new: Request, village, conf: dict, invalid: list, ev: InboundEvent) -> Request:
    'Same farmer, still-open draft: fold the follow-up message into it instead of creating another enquiry.'
    for k in ("service_code", "crop", "area_value", "area_unit", "preferred_from", "preferred_to", "group_size"):
        if getattr(new, k) is not None:
            setattr(old, k, getattr(new, k))
    if village:
        old.village_id = village.id
    old.transcript = f"{old.transcript or ''}\n{new.transcript or ''}".strip()
    old.notes = " | ".join(x for x in (old.notes, new.notes) if x) or None
    old.confidence = {**(old.confidence or {}), **conf}
    old.extracted = {**old.extracted, "invalid": invalid, "followups": [*old.extracted.get("followups", []), str(ev.id)]}
    await recompute_area(db, old)
    old.missing_fields = missing(old)
    low = any(v < CONF_THRESHOLD for v in old.confidence.values())
    old.state = RequestState.needs_review if (old.missing_fields or invalid or low) else RequestState.ready
    await db.flush()
    await emit(db, None, "request.followup_merged", "request", old.id, channels=(CH.inbox,),
               data={"ref": old.ref, "source": ev.source, "state": old.state}, after={"state": old.state})
    return old


async def draft_request(db, ev: InboundEvent, transcript: str, stt_name: str) -> Request:
    from app.scheduling.models import Service
    today = ist_today()
    svc_rows = (await db.execute(select(Service.code, Service.name_hi).where(Service.active))).all()
    services = [c for c, _ in svc_rows]
    cat = Catalogue(today=today, services=[str(c) for c in services], units=[u.value for u in LandUnit],
                    villages=[],
                    service_labels={str(c): n for c, n in svc_rows if n})
    async with tracked("llm"):
        raw = await ai.get_extractor().extract_raw(transcript, cat)
    ex = parse_extraction(raw)
    invalid: list[str] = [] if ex else ["llm_output"]
    ex = ex or Extraction()
    conf: dict[str, float] = {}

    def score(key, f):
        if f.value is not None:
            conf[key] = f.confidence

    service_code = None
    if ex.service.value is not None:
        score("service", ex.service)
        if str(ex.service.value) in {str(c) for c in services}:
            service_code = ServiceCode(str(ex.service.value))
        else:
            invalid.append("service_code")
    unit = None
    if ex.area_unit.value is not None:
        score("area_unit", ex.area_unit)
        try:
            raw_unit = str(ex.area_unit.value).strip().casefold()
            unit = LandUnit(EXTRACTED_LAND_UNITS.get(raw_unit, raw_unit))
        except ValueError:
            invalid.append("area_unit")
    area = None
    if ex.area_value.value is not None:
        score("area_value", ex.area_value)
        area = _num(ex.area_value.value)
        if area is None:
            invalid.append("area_value")
    pref = None
    if ex.preferred_from.value is not None:
        score("preferred_date", ex.preferred_from)
        try:
            pref = datetime.fromisoformat(str(ex.preferred_from.value)).date()
            if pref < today:
                invalid.append("preferred_from")
                pref = None
        except ValueError:
            invalid.append("preferred_from")
    pref_to = None
    if pref and ex.preferred_to.value is not None:
        try:
            pref_to = max(pref, datetime.fromisoformat(str(ex.preferred_to.value)).date())
        except ValueError:
            pass
    farmer = await farmer_by_phone(db, ev.phone) or await find_or_create_farmer(db, ev.phone, None, None)
    village, village_id, field_id = None, farmer.village_id, None
    if ex.farmer_name.value and farmer.name == farmer.phone:
        farmer.name = re.sub(r"\s+", " ", str(ex.farmer_name.value)).strip(" .,!")[:60] or farmer.name
    if village_id is None:
        # The model may return a spelling we do not know ("रामेश्वरम") or no location for a bare "रामपुर" reply:
        # fall back to spotting a known village name anywhere in what the farmer said.
        village = (await _match_village(db, str(ex.location.value)) if ex.location.value else None) or await _match_village(db, transcript, inside=True)
        village_id = village and village.id
        if village:
            farmer.village_id = village.id
    first_time = [f"{k}: {v.value}" for k, v in (("location", ex.location), ("field", ex.field_name)) if v.value and not (k == "location" and village)]
    if area is None:
        fids = (await db.execute(select(Field.id).where(Field.farmer_id == farmer.id, Field.is_current))).scalars().all()
        field_id = fids[0] if len(fids) == 1 else None
    crop = group_size = None
    r = Request(event_id=ev.id, farmer_id=farmer.id, source=ev.source, phone=ev.phone, received_at=ev.received_at,
                dedupe_key=f"event:{ev.id}", service_code=service_code, village_id=village_id, field_id=field_id, crop=crop, area_value=area,
                area_unit=unit, preferred_from=pref, preferred_to=pref_to or pref, group_size=group_size,
                notes=" | ".join(x for x in ([str(ex.notes.value)] if ex.notes.value else []) + first_time) or None, transcript=transcript,
                extracted={"fields": ex.model_dump(mode="json"), "invalid": invalid, "stt": stt_name}, confidence=conf)
    if field_id or (area is not None and unit is not None and village_id):
        try:
            await recompute_area(db, r)
        except AppError:
            invalid.append("area_unit")
            r.extracted = {**r.extracted, "invalid": invalid}
    existing = await _open_request_for(db, ev.phone, ev.received_at)
    if existing:
        return await _fold_into(db, existing, r, village, conf, invalid, ev)
    r.missing_fields = missing(r)
    low = any(v < CONF_THRESHOLD for v in conf.values())
    r.state = RequestState.needs_review if (r.missing_fields or invalid or low) else RequestState.ready
    db.add(r)
    await db.flush()
    await emit(db, None, "request.drafted", "request", r.id, channels=(CH.inbox,),
               data={"ref": r.ref, "source": r.source, "state": r.state}, after={"state": r.state})
    from app.intake import conversation
    if r.source not in conversation.WHATSAPP:
        await queue_message(db, ev.phone, TemplateKey.ack, {"ref": r.ref}, farmer.id, dedupe_key=f"ack:{r.id}")
    return r


async def process_inbound(db, event_id: uuid.UUID) -> None:
    ev = (await db.execute(select(InboundEvent).where(InboundEvent.id == event_id).with_for_update())).scalar_one_or_none()
    if ev is None or ev.status != InboundStatus.received:
        return
    if ev.source == InboundSource.missed_call:
        return await process_missed_call(db, ev)
    transcript, stt_name = await _transcript_of(db, ev)
    ev.transcript = transcript or None
    if not transcript:
        farmer = await farmer_by_phone(db, ev.phone)
        await _callback(db, ev, CallbackReason.unclear_message, farmer)
        ev.status = InboundStatus.linked
        return
    from app.intake import conversation
    ev.status = InboundStatus.linked
    if await conversation.handle(db, ev, transcript, stt_name):
        return
    farmer = await farmer_by_phone(db, ev.phone)
    if await conversation.needs_onboarding(db, ev.phone, farmer):
        return await conversation.start_onboarding(db, ev, transcript, farmer)
    await draft_and_book(db, ev, transcript, stt_name)


async def draft_and_book(db, ev: InboundEvent, transcript: str, stt_name: str) -> Request:
    'WhatsApp requests are booked automatically when complete; incomplete ones wait for staff in the inbox.'
    from app.intake import conversation
    r = await draft_request(db, ev, transcript, stt_name)
    if r.state == RequestState.ready and r.source in conversation.WHATSAPP:
        await conversation.book(db, r.id)
    elif r.state == RequestState.needs_review and r.source in conversation.WHATSAPP:
        if not await conversation.ask_missing(db, r):
            await conversation.ack(db, r)
    return r


async def mark_event_failed(db, event_id: uuid.UUID, error: str) -> None:
    ev = await db.get(InboundEvent, event_id)
    if ev and ev.status == InboundStatus.received:
        ev.status, ev.error = InboundStatus.failed, error[:500]


STAFF_CONF_KEY = {"service_code": "service", "village_id": "village", "area_value": "area_value", "area_unit": "area_unit",
                  "preferred_from": "preferred_date", "crop": "crop"}


async def patch_request(db, actor, r: Request, changes: dict) -> Request:
    from app.core.enums import ErrorCode
    from app.core.state import REQUEST, check
    verify = changes.pop("mark_verified", None)
    before = {k: getattr(r, k) for k in changes}
    if "farmer_id" in changes and changes["farmer_id"] and not await db.get(Farmer, changes["farmer_id"]):
        raise not_found("Farmer")
    if changes.get("field_id"):
        f = await db.get(Field, changes["field_id"])
        if not f or f.farmer_id != (changes.get("farmer_id") or r.farmer_id):
            raise AppError(ErrorCode.VALIDATION_FAILED, "That field does not belong to this farmer.", {"required": ["field_id"]})
    for k, v in changes.items():
        setattr(r, k, v)
    if changes.get("field_id") and "area_value" not in changes:
        r.area_value = r.area_unit = None
    if {"area_value", "area_unit", "village_id", "field_id"} & changes.keys():
        try:
            await recompute_area(db, r)
        except AppError as e:
            raise AppError(ErrorCode.UNKNOWN_UNIT, e.message) from e
    conf = dict(r.confidence or {})
    for k in changes:
        if k in STAFF_CONF_KEY:
            conf[STAFF_CONF_KEY[k]] = 1.0
    ex = dict(r.extracted or {})
    ex["invalid"] = [x for x in ex.get("invalid", []) if x not in changes]
    r.confidence, r.extracted = conf, ex
    r.missing_fields = missing(r)
    if verify:
        if r.missing_fields and settings.strict_required_fields:
            raise AppError(ErrorCode.VALIDATION_FAILED, "Fill the missing fields before marking verified.", {"required": r.missing_fields})
        ex["invalid"] = []
        r.extracted = ex
        r.confidence = {k: 1.0 for k in conf}
        if r.state != RequestState.ready:
            check(REQUEST, r.state, RequestState.ready, "request")
            r.state = RequestState.ready
    elif r.state == RequestState.ready and r.missing_fields:
        r.state = RequestState.needs_review
    await db.flush()
    await emit(db, actor, "request.verified" if verify else "request.updated", "request", r.id, channels=(CH.inbox,),
               data={"ref": r.ref, "state": r.state}, before=before, after={k: getattr(r, k) for k in changes})
    return r


async def reject_request(db, actor, r: Request, reason: str) -> Request:
    from app.core.state import REQUEST, check
    check(REQUEST, r.state, RequestState.rejected, "request")
    before = r.state
    r.state, r.reject_reason = RequestState.rejected, reason
    await emit(db, actor, "request.rejected", "request", r.id, channels=(CH.inbox,), data={"ref": r.ref},
               before={"state": before}, after={"state": r.state}, reason=reason)
    return r


async def merge_request(db, actor, r: Request, into_id: uuid.UUID, note: str | None) -> Request:
    from app.core.enums import ErrorCode
    from app.core.state import REQUEST, check
    target = await db.get(Request, into_id)
    if not target:
        raise not_found("Request")
    if target.id == r.id or target.state in (RequestState.merged, RequestState.rejected):
        raise AppError(ErrorCode.CONFLICT, "Pick a different, still-open request to merge into.")
    check(REQUEST, r.state, RequestState.merged, "request")
    before = r.state
    r.state, r.merged_into_id, r.duplicate_of_id = RequestState.merged, target.id, target.id
    await emit(db, actor, "request.merged", "request", r.id, channels=(CH.inbox,), data={"ref": r.ref, "into": target.ref},
               before={"state": before}, after={"state": r.state, "merged_into_id": target.id}, reason=note)
    return r


async def ask_farmer(db, actor, r: Request, field: str) -> Request:
    from app.core.enums import ErrorCode
    from app.core.state import REQUEST, check
    from app.notify.templates import QUESTIONS
    if field not in QUESTIONS:
        raise AppError(ErrorCode.VALIDATION_FAILED, "Pick one of the supported questions.", {"allowed": sorted(QUESTIONS)})
    if r.state != RequestState.clarification_requested:
        check(REQUEST, r.state, RequestState.clarification_requested, "request")
    before = r.state
    r.state = RequestState.clarification_requested
    await queue_message(db, r.phone, TemplateKey.clarify, {"ref": r.ref, "question": QUESTIONS[field]}, r.farmer_id,
                        dedupe_key=f"clarify:{r.id}:{field}")
    await emit(db, actor, "request.clarification_requested", "request", r.id, channels=(CH.inbox,), data={"ref": r.ref, "field": field},
               before={"state": before}, after={"state": r.state})
    return r


def _urgent(pref, received: datetime) -> bool:
    return bool(pref and pref <= ist_today() + timedelta(days=1)) or utcnow() - received > timedelta(hours=2)


async def inbox_page(db, *, village_id=None, service_code=None, source=None, state=None, urgent=None,
                     cursor: str | None = None, limit: int = 50, q: str | None = None,
                     newest_first: bool = True, include_activity: bool = False) -> tuple[list[dict], str | None]:
    from sqlalchemy import and_, or_
    from app.core.pagination import decode, encode
    now = utcnow()
    cur = None
    if cursor:
        sv, iv = decode(cursor)
        cur = (datetime.fromisoformat(sv), iv)

    def after(col, idc):
        if not cur:
            return []
        if newest_first:
            return [or_(col < cur[0], and_(col == cur[0], idc < uuid.UUID(cur[1])))]
        return [or_(col > cur[0], and_(col == cur[0], idc > uuid.UUID(cur[1])))]

    def order(col, idc):
        return (col.desc(), idc.desc()) if newest_first else (col, idc)

    like = f"%{q.strip()}%" if q and q.strip() else None

    items: list[tuple[datetime, str, dict]] = []
    rq = select(Request).where(Request.parent_request_id.is_(None), *after(Request.received_at, Request.id))
    if state:
        rq = rq.where(Request.state == state)
    else:
        states = [RequestState.needs_review, RequestState.ready, RequestState.clarification_requested]
        if include_activity:
            states.append(RequestState.converted)
        rq = rq.where(Request.state.in_(states))
    for col, val in ((Request.village_id, village_id), (Request.service_code, service_code), (Request.source, source)):
        if val:
            rq = rq.where(col == val)
    if like:
        rq = rq.where(or_(Request.ref.ilike(like), Request.phone.ilike(like), Request.transcript.ilike(like), Request.notes.ilike(like),
                          Request.farmer_id.in_(select(Farmer.id).where(Farmer.name.ilike(like)))))
    reqs = (await db.execute(rq.order_by(*order(Request.received_at, Request.id)).limit(limit + 1))).scalars().all()
    farmers = {f.id: f for f in (await db.execute(select(Farmer).where(Farmer.id.in_({r.farmer_id for r in reqs if r.farmer_id})))).scalars()} if reqs else {}
    vids = {r.village_id for r in reqs if r.village_id}
    vname = {v.id: v.name for v in (await db.execute(select(Village).where(Village.id.in_(vids)))).scalars()} if vids else {}
    for r in reqs:
        f = farmers.get(r.farmer_id)
        u = _urgent(r.preferred_from, r.received_at)
        if urgent is not None and u != urgent:
            continue
        items.append((r.received_at, str(r.id), {
            "kind": "request", "id": r.id, "event_id": r.event_id, "ref": r.ref, "source": r.source, "received_at": r.received_at,
            "age_seconds": int((now - r.received_at).total_seconds()), "farmer_name": f and f.name, "village_name": vname.get(r.village_id),
            "phone": r.phone, "service_code": r.service_code, "preferred_from": r.preferred_from,
            "min_confidence": min((r.confidence or {}).values(), default=None), "missing_fields": r.missing_fields or [],
            "duplicate": r.duplicate_of_id is not None, "callback_status": None, "state": r.state, "urgent": u}))
    if not (village_id or service_code or state):
        ev_at = func.coalesce(InboundEvent.received_at, CallbackTask.created_at)
        cq = (select(CallbackTask, InboundEvent).outerjoin(InboundEvent, InboundEvent.id == CallbackTask.event_id)
              .where(CallbackTask.done_at.is_(None), *after(ev_at, CallbackTask.id)))
        if source:
            cq = cq.where(InboundEvent.source == source)
        if like:
            cq = cq.where(or_(CallbackTask.phone.ilike(like), CallbackTask.farmer_id.in_(select(Farmer.id).where(Farmer.name.ilike(like)))))
        for cb, ev in (await db.execute(cq.order_by(*order(ev_at, CallbackTask.id)).limit(limit + 1))).all():
            at = ev.received_at if ev else cb.created_at
            u = utcnow() - at > timedelta(hours=2)
            if urgent is not None and u != urgent:
                continue
            f = cb.farmer_id and await db.get(Farmer, cb.farmer_id)
            items.append((at, str(cb.id), {
                "kind": "callback", "id": cb.id, "event_id": cb.event_id, "ref": None, "source": ev.source if ev else InboundSource.phone_entry,
                "received_at": at, "age_seconds": int((now - at).total_seconds()), "farmer_name": f.name if f else None, "village_name": None,
                "phone": cb.phone, "service_code": None, "preferred_from": None, "min_confidence": None, "missing_fields": [],
                "duplicate": False, "callback_status": "open", "state": "open", "urgent": u}))
        unhandled = InboundEvent.status.in_([InboundStatus.unhandled, InboundStatus.failed])
        event_filter = unhandled
        if include_activity:
            event_filter = or_(unhandled, InboundEvent.source.in_([InboundSource.whatsapp_text, InboundSource.whatsapp_voice]))
        uq = (
            select(InboundEvent, Farmer.name, Village.name)
            .outerjoin(Farmer, Farmer.phone == InboundEvent.phone)
            .outerjoin(Village, Village.id == Farmer.village_id)
            .where(event_filter, *after(InboundEvent.received_at, InboundEvent.id))
        )
        if include_activity:
            uq = uq.where(
                ~select(Request.id).where(Request.event_id == InboundEvent.id, Request.parent_request_id.is_(None)).exists(),
                ~select(CallbackTask.id).where(CallbackTask.event_id == InboundEvent.id, CallbackTask.done_at.is_(None)).exists(),
            )
        if source:
            uq = uq.where(InboundEvent.source == source)
        if like:
            uq = uq.where(or_(InboundEvent.phone.ilike(like), InboundEvent.transcript.ilike(like), Farmer.name.ilike(like),
                              Village.name.ilike(like), Village.name_hi.ilike(like),
                              InboundEvent.payload["text"]["body"].as_string().ilike(like)))
        if urgent is not None:
            overdue = InboundEvent.received_at < now - timedelta(hours=2)
            uq = uq.where(overdue if urgent else ~overdue)
        for ev, farmer_name, village_name in (await db.execute(
            uq.order_by(*order(InboundEvent.received_at, InboundEvent.id)).limit(limit + 1)
        )).all():
            u = utcnow() - ev.received_at > timedelta(hours=2)
            kind = "unhandled" if ev.status in {InboundStatus.unhandled, InboundStatus.failed} else "message"
            items.append((ev.received_at, str(ev.id), {
                "kind": kind, "id": ev.id, "event_id": ev.id, "ref": None, "source": ev.source, "received_at": ev.received_at,
                "age_seconds": int((now - ev.received_at).total_seconds()), "farmer_name": farmer_name, "village_name": village_name, "phone": ev.phone,
                "service_code": None, "preferred_from": None, "min_confidence": None, "missing_fields": [], "duplicate": False,
                "callback_status": None, "state": ev.status.value if kind == "message" else "unhandled", "urgent": u}))
    items.sort(key=lambda t: (t[0], t[1]), reverse=newest_first)
    nxt = None
    if len(items) > limit:
        items = items[:limit]
        nxt = encode(items[-1][0].isoformat(), items[-1][1])
    return [i[2] for i in items], nxt
