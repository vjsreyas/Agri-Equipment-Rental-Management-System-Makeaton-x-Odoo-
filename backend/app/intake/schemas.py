from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from app.core.common import ID_BOOKING, ID_EVENT, ID_FARMER, ID_FIELD, ID_GENERIC, ID_REQUEST, ID_VILLAGE, TS, FarmerRef, VillageRef
from app.core.enums import CallbackReason, InboundSource, InboundStatus, LandUnit, RequestState, ServiceCode
from app.core.schema import F, O, Schema, ex, example_of
from app.farmers.schemas import FIELD, FieldOut

CONF = {"village": 0.94, "area_value": 0.91, "area_unit": 0.97, "service": 0.95, "preferred_date": 0.88, "crop": 0.9}
REQ = {"id": ID_REQUEST, "ref": "AG-1042", "event_id": ID_EVENT, "source": "whatsapp_voice", "state": "ready", "received_at": TS,
       "phone": "+919826012345", "farmer": example_of(FarmerRef), "field_id": ID_FIELD, "suggested_fields": [FIELD],
       "parent_request_id": None, "child_count": 0, "group_id": None, "service_code": "seed_drill", "village": example_of(VillageRef),
       "crop": "soybean", "area_value": "12.000", "area_unit": "bigha", "land_factor": "0.6250", "acres": "7.500",
       "preferred_from": "2026-12-20", "preferred_to": "2026-12-20", "group_size": None, "notes": None,
       "transcript": "Rampur se bol raha hoon, 12 bigha soybean, kal seed drill chahiye.", "media_key": "voice_note/2026/12/19/a1.ogg",
       "confidence": CONF, "missing_fields": [], "needs_review": False, "duplicate_of_id": None, "booking_id": ID_BOOKING,
       "callback_task_id": None, "reject_reason": None}


class RequestOut(Schema):
    model_config = ex(REQ)
    id: UUID = F("Request id.")
    ref: str = F("Farmer-facing reference, e.g. AG-1042.")
    event_id: UUID | None = O("Inbound event it came from.")
    source: InboundSource = F("Channel (drives the source icon).")
    state: RequestState = F("Review state.")
    received_at: datetime = F("Original receipt time; never changes; decides fair order.")
    phone: str | None = O("Caller phone.")
    farmer: FarmerRef | None = O("Matched/linked farmer.")
    field_id: UUID | None = O("Linked field version.")
    suggested_fields: list[FieldOut] = F("Saved fields of the matched farmer – suggested, never auto-applied.")
    parent_request_id: UUID | None = O("Parent (group request).")
    child_count: int = F("Number of child line items (group request).")
    group_id: UUID | None = O("Farmer group for group rate.")
    service_code: ServiceCode | None = O("Requested service.")
    village: VillageRef | None = O("Village.")
    crop: str | None = O("Crop.")
    area_value: Decimal | None = O("Area as said.")
    area_unit: LandUnit | None = O("Unit as said.")
    land_factor: Decimal | None = O("District factor used for conversion.")
    acres: Decimal | None = O("Acres = area_value × land_factor (backend, never the LLM).")
    preferred_from: date | None = O("Preferred window start (IST).")
    preferred_to: date | None = O("Preferred window end (IST).")
    group_size: int | None = O("Families in a group request.")
    notes: str | None = O("Notes.")
    transcript: str | None = O("Speech-to-text transcript.")
    media_key: str | None = O("Voice note media key (GET /media/url to play).")
    confidence: dict[str, float] = F("Per-field AI confidence 0..1 (highlight below threshold).")
    missing_fields: list[str] = F("Fields still needed before booking.")
    needs_review: bool = F("True if any field is missing/low-confidence/invalid.")
    duplicate_of_id: UUID | None = O("Possible duplicate of this request.")
    booking_id: UUID | None = O("Booking created from it.")
    callback_task_id: UUID | None = O("Open callback task, if any.")
    reject_reason: str | None = O("Why it was rejected.")


class InboxItem(Schema):
    model_config = ex({"kind": "request", "id": ID_REQUEST, "event_id": ID_EVENT, "ref": "AG-1042", "source": "whatsapp_voice",
                       "received_at": TS, "age_seconds": 540, "farmer_name": "Ramu Patel", "village_name": "Rampur", "phone": "+919826012345",
                       "service_code": "seed_drill", "preferred_from": "2026-12-20", "min_confidence": 0.88, "missing_fields": [],
                       "duplicate": False, "callback_status": None, "state": "ready", "urgent": False})
    kind: str = F("'request', 'callback', 'unhandled', or 'message' (WhatsApp activity without a request or callback).")
    id: UUID = F("Request, callback task or event id (by kind).")
    event_id: UUID | None = O("Inbound event.")
    ref: str | None = O("Request ref.")
    source: InboundSource = F("Source icon.")
    received_at: datetime = F("Original receipt time (sort key).")
    age_seconds: int = F("Age timer.")
    farmer_name: str | None = O("Farmer.")
    village_name: str | None = O("Village.")
    phone: str | None = O("Phone.")
    service_code: ServiceCode | None = O("Service.")
    preferred_from: date | None = O("Preferred date.")
    min_confidence: float | None = O("Lowest field confidence (confidence chip).")
    missing_fields: list[str] = F("Missing-field chips.")
    duplicate: bool = F("Duplicate badge.")
    callback_status: str | None = O("'open' / 'done' when a callback task exists.")
    state: str = F("Request state, 'open' callback, or inbound event status.")
    urgent: bool = F("Preferred date is today/tomorrow or the item is older than 2 h.")


class RequestChildIn(Schema):
    model_config = ex({"farmer_id": ID_FARMER, "field_id": ID_FIELD})
    farmer_id: UUID | None = O("Family's farmer record.")
    name: str | None = O("Name, if creating a new farmer.")
    phone: str | None = O("Phone, if creating a new farmer.")
    field_id: UUID | None = O("Field.")
    area_value: Decimal | None = O("Area as said.")
    area_unit: LandUnit | None = O("Unit.")


class RequestCreate(Schema):
    model_config = ex({"source": "walk_in", "phone": "+919826012345", "farmer_id": ID_FARMER, "field_id": ID_FIELD,
                       "service_code": "seed_drill", "village_id": ID_VILLAGE, "crop": "soybean", "area_value": "12", "area_unit": "bigha",
                       "preferred_from": "2026-12-20", "preferred_to": "2026-12-21", "notes": "Prefers morning"})
    source: InboundSource = O("walk_in or phone_entry for manual entry.", InboundSource.walk_in)
    phone: str = F("Farmer phone (identity).")
    farmer_id: UUID | None = O("Existing farmer (else matched by phone).")
    name: str | None = O("Name for a new farmer.")
    field_id: UUID | None = O("Saved field to use.")
    service_code: ServiceCode | None = O("Service.")
    village_id: UUID | None = O("Village.")
    crop: str | None = O("Crop.")
    area_value: Decimal | None = O("Area as said.", gt=0)
    area_unit: LandUnit | None = O("Unit as said.")
    preferred_from: date | None = O("Preferred window start.")
    preferred_to: date | None = O("Preferred window end.")
    group_id: UUID | None = O("Farmer group (group rate; no queue jump).")
    notes: str | None = O("Notes.")
    children: list[RequestChildIn] | None = O("Group request line items (one per family).")


class RequestPatch(Schema):
    model_config = ex({"area_value": "14", "area_unit": "bigha", "preferred_from": "2026-12-21"})
    farmer_id: UUID | None = O("Link farmer.")
    field_id: UUID | None = O("Link field.")
    service_code: ServiceCode | None = O("Service.")
    village_id: UUID | None = O("Village.")
    crop: str | None = O("Crop.")
    area_value: Decimal | None = O("Area.", gt=0)
    area_unit: LandUnit | None = O("Unit.")
    preferred_from: date | None = O("Window start.")
    preferred_to: date | None = O("Window end.")
    notes: str | None = O("Notes.")
    mark_verified: bool | None = O("Staff confirms all fields → state 'ready'.")


class MergeIn(Schema):
    model_config = ex({"into_request_id": ID_GENERIC, "note": "Same farmer called twice"})
    into_request_id: UUID = F("Surviving request (history kept on both).")
    note: str | None = O("Note.")


class RejectIn(Schema):
    model_config = ex({"reason": "Outside service area"})
    reason: str = F("Reason (required).", min_length=2)


class AskFarmerIn(Schema):
    model_config = ex({"field": "area_value"})
    field: str = F("Which field to ask about; selects a fixed Hindi question.")


class ChatSendIn(Schema):
    model_config = ex({"text": "Namaste, aapki mashin kal subah 8 baje pahunch jayegi."})
    text: str = F("Free-text message from staff, sent to the farmer on WhatsApp.", min_length=1, max_length=1000)


class CallbackOut(Schema):
    model_config = ex({"id": ID_GENERIC, "event_id": ID_EVENT, "request_id": None, "farmer": example_of(FarmerRef),
                       "phone": "+919826012345", "reason": "missed_call", "due_at": TS, "done_at": None, "done_by": None,
                       "outcome": None, "age_seconds": 300, "created_at": TS})
    id: UUID = F("Callback task id.")
    event_id: UUID | None = O("Source event.")
    request_id: UUID | None = O("Related request.")
    farmer: FarmerRef | None = O("Matched farmer.")
    phone: str = F("Number to call.")
    reason: CallbackReason = F("Why a callback is needed.")
    due_at: datetime = F("Call by.")
    done_at: datetime | None = O("Completed at.")
    done_by: UUID | None = O("Staff who called.")
    outcome: str | None = O("Outcome note.")
    age_seconds: int = F("Age.")
    created_at: datetime = F("Created at.")


class CallbackPatch(Schema):
    model_config = ex({"done": True, "outcome": "Farmer wants rotavator on Monday; request created"})
    done: bool = F("Mark done.")
    outcome: str | None = O("Outcome note.")


class MissedCallSimIn(Schema):
    model_config = ex({"phone": "+919826012345"})
    phone: str = F("Caller phone.")


class MissedCallIn(Schema):
    model_config = ex({"provider_call_id": "call_8f2a", "phone": "+919826012345", "called_at": TS})
    provider_call_id: str = F("Provider call id (dedupe key).")
    phone: str = F("Caller phone.")
    called_at: datetime | None = O("When the call came.")


class VoiceWebhookIn(Schema):
    model_config = ex({"call_id": "rt_123", "phone": "+919826012345", "event": "call_ended", "transcript": "...", "recording_url": None})
    call_id: str = F("Provider call id.")
    phone: str = F("Caller.")
    event: str = F("Provider event name.")
    transcript: str | None = O("Transcript so far.")
    recording_url: str | None = O("Recording URL (if consented).")


class WebhookAck(Schema):
    model_config = ex({"status": "accepted", "event_id": ID_EVENT})
    status: str = F("'accepted' or 'duplicate'.")
    event_id: UUID | None = O("Stored inbound event.")


class WhatsAppWebhookIn(Schema):
    'Meta WhatsApp Cloud API webhook envelope (only the parts we read; extra keys allowed).'
    model_config = ex({"object": "whatsapp_business_account", "entry": [{"id": "1", "changes": [{"field": "messages", "value": {
        "messaging_product": "whatsapp", "messages": [{"from": "919826012345", "id": "wamid.HBgM", "timestamp": "1797658775",
                                                       "type": "audio", "audio": {"id": "media123", "mime_type": "audio/ogg"}}]}}]}]})
    object: str = F("Always 'whatsapp_business_account'.")
    entry: list[dict] = F("Meta entries (raw; stored verbatim in inbound_event.payload).")


class InboundEventOut(Schema):
    model_config = ex({"id": ID_EVENT, "source": "whatsapp_voice", "provider_msg_id": "wamid.HBgM", "phone": "+919826012345",
                       "media_key": "voice_note/2026/12/19/a1.ogg", "received_at": TS, "status": "linked", "error": None})
    id: UUID = F("Event id.")
    source: InboundSource = F("Source.")
    provider_msg_id: str = F("Provider message id (unique per source).")
    phone: str | None = O("Phone.")
    media_key: str | None = O("Stored media.")
    received_at: datetime = F("Received at.")
    status: InboundStatus = F("Processing status.")
    error: str | None = O("Last processing error.")


class ChatThread(Schema):
    model_config = ex({"phone": "+919826012345", "farmer_id": ID_FARMER, "farmer_name": "Ramu Patel", "last_at": TS,
                       "last_text": "कल सीड ड्रिल चाहिए", "last_direction": "in", "message_count": 7})
    phone: str = F("Farmer WhatsApp number (thread key).")
    farmer_id: UUID | None = O("Registered farmer, if any.")
    farmer_name: str | None = O("Farmer name.")
    last_at: datetime = F("Time of the latest message in either direction.")
    last_text: str | None = O("Latest message text or voice transcript.")
    last_direction: str = F("'in' (from farmer) or 'out' (sent by us).")
    message_count: int = F("Messages in the thread.")


class ChatMessage(Schema):
    model_config = ex({"id": ID_EVENT, "direction": "in", "kind": "whatsapp_voice", "at": TS, "text": None,
                       "transcript": "Rampur se bol raha hoon, kal seed drill chahiye.", "media_url": "http://localhost:9000/dharti/voice_note/a1.ogg",
                       "request_ref": "AG-1042", "state": "linked"})
    id: UUID = F("Inbound event id or outbox message id.")
    direction: str = F("'in' (from farmer) or 'out' (sent by us).")
    kind: str = F("Inbound source (whatsapp_text, whatsapp_voice, missed_call...) or outbound template key.")
    at: datetime = F("Received or sent time.")
    text: str | None = O("Text body (typed message or outbound message).")
    transcript: str | None = O("Speech-to-text transcript for voice notes.")
    media_url: str | None = O("Short-lived playback URL for voice notes.")
    request_ref: str | None = O("Request created from this message.")
    request_id: UUID | None = O("ID of the request created from this message.")
    state: str = F("Inbound processing status or outbox delivery state.")
