from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from app.core import enums as en
from app.core.common import ID_GENERIC, ID_USER, ID_VILLAGE, TS
from app.core.schema import F, O, Schema, ex

SURGE = {"enabled": True, "trigger_note": "100 mm rain advisory", "toggled_at": TS, "toggled_by": ID_USER,
         "public_queue_url": "http://localhost:8000/api/v1/p/queue/eyJzIjoic2VlZF9kcmlsbCJ9.abc"}


class SurgeIn(Schema):
    model_config = ex({"enabled": True, "trigger_note": "100 mm rain reached (IMD advisory)"})
    enabled: bool = F("True = 'Sowing window open' (surge mode).")
    trigger_note: str | None = O("Why surge was toggled; shown on the queue board.")


class SurgeOut(Schema):
    model_config = ex(SURGE)
    enabled: bool = F("Whether surge mode is on.")
    trigger_note: str | None = O("Trigger note.")
    toggled_at: datetime | None = O("When it was last toggled.")
    toggled_by: UUID | None = O("Staff user who toggled it.")
    public_queue_url: str | None = O("Signed public queue page link (surge only).")


SETTINGS = {"working_hours_start": "07:00", "working_hours_end": "19:00", "timezone": "Asia/Kolkata", "holidays": ["2026-12-25"],
            "depot_lat": 22.7533, "depot_lng": 75.8937, "road_factor": 1.3, "avg_speed_kmph": 20.0, "slot_step_minutes": 15,
            "confidence_threshold": 0.75, "overdue_service_policy": "warn", "downtime_default_billable": False,
            "tax_rate_pct": 0.0, "upi_id": "dhartiagri@upi", "farmer_language": "hi", "feedback_delay_minutes": 120, "surge": SURGE}


class SettingsOut(Schema):
    model_config = ex(SETTINGS)
    working_hours_start: str = F("Daily shift start, HH:MM IST.")
    working_hours_end: str = F("Daily shift end, HH:MM IST.")
    timezone: str = F("Business timezone (display only; storage is UTC).")
    holidays: list[date] = F("Closed dates (no slots offered).")
    depot_lat: float = F("Depot latitude (travel origin).")
    depot_lng: float = F("Depot longitude.")
    road_factor: float = F("Haversine distance multiplier for road distance.")
    avg_speed_kmph: float = F("Average tractor road speed.")
    slot_step_minutes: int = F("Granularity of suggested start times.")
    confidence_threshold: float = F("Below this per-field AI confidence, a draft needs review.")
    overdue_service_policy: en.OverduePolicy = F("Overdue machines: warn at booking or block.")
    downtime_default_billable: bool = F("Default billing policy for downtime entries.")
    tax_rate_pct: float = F("Tax rate; 0 for machine hire (nil-rated GST).")
    upi_id: str = F("UPI id shown on bills.")
    farmer_language: str = F("Language of WhatsApp messages to farmers: hi (default) or en (for testing).")
    feedback_delay_minutes: int = F("Minutes after a job is verified before the WhatsApp feedback request is sent.")
    surge: SurgeOut = F("Surge mode state.")


class SettingsPatch(Schema):
    model_config = ex({"working_hours_end": "18:30", "confidence_threshold": 0.8})
    working_hours_start: str | None = O("HH:MM IST.", pattern=r"^\d\d:\d\d$")
    working_hours_end: str | None = O("HH:MM IST.", pattern=r"^\d\d:\d\d$")
    holidays: list[date] | None = O("Closed dates.")
    depot_lat: float | None = O("Depot latitude.")
    depot_lng: float | None = O("Depot longitude.")
    road_factor: float | None = O("Road factor.", gt=0)
    avg_speed_kmph: float | None = O("Average speed.", gt=0)
    slot_step_minutes: int | None = O("Slot step.", ge=5, le=60)
    confidence_threshold: float | None = O("AI confidence threshold.", ge=0, le=1)
    overdue_service_policy: en.OverduePolicy | None = O("warn|block.")
    downtime_default_billable: bool | None = O("Downtime default.")
    tax_rate_pct: float | None = O("Tax rate.", ge=0)
    upi_id: str | None = O("UPI id.")
    farmer_language: str | None = O("hi or en.", pattern=r"^(hi|en)$")
    feedback_delay_minutes: int | None = O("Delay before the feedback request.", ge=0, le=10080)


class ServiceOut(Schema):
    model_config = ex({"id": ID_GENERIC, "code": "seed_drill", "name": "Seed Drill", "name_hi": "सीड ड्रिल",
                       "bundle": ["tractor", "seed_drill", "operator"], "billing_unit": "acre", "work_rate_acres_per_hour": "2.000",
                       "setup_minutes": 20, "active": True, "season": "rabi-2026", "rate_paise": 90000, "deposit_paise": 0})
    id: UUID = F("Service id.")
    code: en.ServiceCode = F("Stable service code.")
    name: str = F("English name.")
    name_hi: str = F("Hindi name.")
    bundle: list[en.ResourceKind] = F("Resource kinds reserved together.")
    billing_unit: en.BillingUnit = F("Billing unit.")
    work_rate_acres_per_hour: Decimal | None = O("Acres per hour (duration estimate); null for tools.")
    setup_minutes: int = F("Setup time added to every job.")
    active: bool = F("Inactive services are not offered.")
    season: str | None = O("Season of the tariff in force today.")
    rate_paise: int | None = O("Rate in force today, in paise per billing unit.")
    deposit_paise: int | None = O("Deposit in force today (tools).")


class ServicePatch(Schema):
    model_config = ex({"work_rate_acres_per_hour": "2.200", "setup_minutes": 15})
    work_rate_acres_per_hour: Decimal | None = O("Acres per hour.", gt=0)
    setup_minutes: int | None = O("Setup minutes.", ge=0)
    active: bool | None = O("Offer the service.")


class TariffOut(Schema):
    model_config = ex({"id": ID_GENERIC, "service_code": "seed_drill", "season": "rabi-2026", "rate_paise": 90000,
                       "deposit_paise": 0, "valid_from": "2026-11-01", "valid_to": "2027-03-31"})
    id: UUID = F("Tariff id.")
    service_code: en.ServiceCode = F("Service.")
    season: str = F("Season label, e.g. 'kharif-2026'.")
    rate_paise: int = F("Rate per billing unit, paise.")
    deposit_paise: int = F("Deposit, paise (tools).")
    valid_from: date = F("First valid date (IST).")
    valid_to: date = F("Last valid date (IST).")


class TariffIn(Schema):
    model_config = ex({"service_code": "straw_reaper", "season": "rabi-2026", "rate_paise": 120000, "deposit_paise": 0,
                       "valid_from": "2026-11-01", "valid_to": "2027-03-31"})
    service_code: en.ServiceCode = F("Service.")
    season: str = F("Season label.")
    rate_paise: int = F("Rate per unit, paise.", ge=0)
    deposit_paise: int = O("Deposit, paise.", 0, ge=0)
    valid_from: date = F("First valid date.")
    valid_to: date = F("Last valid date.")


class DistrictUnitOut(Schema):
    model_config = ex({"id": ID_GENERIC, "district": "Indore", "unit": "bigha", "acres_per_unit": "0.6250"})
    id: UUID = F("Row id.")
    district: str = F("District.")
    unit: en.LandUnit = F("Local unit.")
    acres_per_unit: Decimal = F("Acres per 1 unit in this district (the only source of conversions).")


class DistrictUnitIn(Schema):
    model_config = ex({"district": "Indore", "unit": "bigha", "acres_per_unit": "0.6250"})
    district: str = F("District.")
    unit: en.LandUnit = F("Unit.")
    acres_per_unit: Decimal = F("Acres per unit.", gt=0)


class VillageOut(Schema):
    model_config = ex({"id": ID_VILLAGE, "name": "Rampur", "name_hi": "रामपुर", "district": "Indore", "lat": 22.81, "lng": 75.79})
    id: UUID = F("Village id.")
    name: str = F("Name.")
    name_hi: str | None = O("Devanagari name.")
    district: str = F("District (selects the land-unit factor).")
    lat: float = F("Latitude.")
    lng: float = F("Longitude.")


class TemplateOut(Schema):
    model_config = ex({"key": "ack", "body_hi": "आपका अनुरोध मिल गया ({ref})। अभी बुकिंग पक्की नहीं है, हमारी टीम जल्द पुष्टि करेगी।",
                       "params": ["ref"]})
    key: en.TemplateKey = F("Template key.")
    body_hi: str = F("Fixed Hindi text with {param} placeholders.")
    params: list[str] = F("Placeholders filled by the backend.")


class IntegrationOut(Schema):
    model_config = ex({"name": "whatsapp", "mode": "live", "ok": True, "last_success_at": TS, "last_error_at": None, "last_error": None})
    name: str = F("Integration: whatsapp, stt, llm, storage.")
    mode: str = F("live | fake | disabled.")
    ok: bool = F("Healthy right now.")
    last_success_at: datetime | None = O("Last successful call.")
    last_error_at: datetime | None = O("Last failure.")
    last_error: str | None = O("Last error message.")


class IntegrationStatusOut(Schema):
    model_config = ex({"items": [IntegrationOut.model_config["json_schema_extra"]["examples"][0]]})
    items: list[IntegrationOut] = F("One row per integration.")


class EnumsOut(Schema):
    'All enums in one place so the frontend can generate TS union types.'
    model_config = ex({k: [m.value for m in getattr(en, c)] for k, c in [
        ("roles", "Role"), ("permissions", "Permission"), ("booking_states", "BookingState"), ("job_states", "JobState"),
        ("request_states", "RequestState"), ("services", "ServiceCode"), ("sources", "InboundSource"),
        ("resource_kinds", "ResourceKind"), ("reservation_kinds", "ReservationKind"), ("queue_override_reasons", "QueueOverrideReason"),
        ("tool_statuses", "ToolStatus"), ("ticket_states", "TicketState"), ("invoice_states", "InvoiceState"),
        ("payment_methods", "PaymentMethod"), ("subsidy_states", "SubsidyState"), ("sse_channels", "SseChannel"),
        ("error_codes", "ErrorCode"), ("land_units", "LandUnit"), ("downtime_reasons", "DowntimeReason"),
        ("callback_reasons", "CallbackReason"), ("media_purposes", "MediaPurpose"), ("template_keys", "TemplateKey"),
        ("ledger_accounts", "LedgerAccount"), ("service_statuses", "ServiceStatus"), ("job_event_types", "JobEventType"),
        ("confirm_methods", "ConfirmMethod"), ("tool_conditions", "ToolCondition"), ("invoice_line_kinds", "InvoiceLineKind")]})
    roles: list[en.Role] = F("Staff roles.")
    permissions: list[en.Permission] = F("Permission strings.")
    booking_states: list[en.BookingState] = F("Booking lifecycle states.")
    job_states: list[en.JobState] = F("Job states.")
    request_states: list[en.RequestState] = F("Request (draft) states.")
    services: list[en.ServiceCode] = F("Service codes.")
    sources: list[en.InboundSource] = F("Inbound sources.")
    resource_kinds: list[en.ResourceKind] = F("Resource kinds.")
    reservation_kinds: list[en.ReservationKind] = F("Reservation kinds.")
    queue_override_reasons: list[en.QueueOverrideReason] = F("Allowed queue override reasons.")
    tool_statuses: list[en.ToolStatus] = F("Tool statuses.")
    ticket_states: list[en.TicketState] = F("Service ticket states.")
    invoice_states: list[en.InvoiceState] = F("Invoice states.")
    payment_methods: list[en.PaymentMethod] = F("Payment methods.")
    subsidy_states: list[en.SubsidyState] = F("Subsidy claim states.")
    sse_channels: list[en.SseChannel] = F("SSE channels.")
    error_codes: list[en.ErrorCode] = F("Error codes.")
    land_units: list[en.LandUnit] = F("Land units.")
    downtime_reasons: list[en.DowntimeReason] = F("Downtime reasons.")
    callback_reasons: list[en.CallbackReason] = F("Callback reasons.")
    media_purposes: list[en.MediaPurpose] = F("Upload purposes.")
    template_keys: list[en.TemplateKey] = F("Farmer message templates.")
    ledger_accounts: list[en.LedgerAccount] = F("Ledger accounts.")
    service_statuses: list[en.ServiceStatus] = F("Machine service status bands.")
    job_event_types: list[en.JobEventType] = F("Operator job event types.")
    confirm_methods: list[en.ConfirmMethod] = F("Farmer confirmation methods.")
    tool_conditions: list[en.ToolCondition] = F("Tool condition grades.")
    invoice_line_kinds: list[en.InvoiceLineKind] = F("Invoice line kinds.")


class UploadUrlIn(Schema):
    model_config = ex({"purpose": "meter_photo", "content_type": "image/jpeg", "size_bytes": 204800})
    purpose: en.MediaPurpose = F("What the file is for (sets the key prefix).")
    content_type: str = F("MIME type the client will PUT.", pattern=r"^[\w.+-]+/[\w.+-]+$")
    size_bytes: int | None = O("Expected size; photos should be ~200 KB.", le=20_000_000)


class UploadUrlOut(Schema):
    model_config = ex({"upload_url": "http://localhost:9100/dharti-media/meter_photo/2026/12/19/abc.jpg?X-Amz-Signature=...",
                       "media_key": "meter_photo/2026/12/19/abc.jpg", "method": "PUT",
                       "headers": {"Content-Type": "image/jpeg"}, "expires_at": TS})
    upload_url: str = F("Presigned URL; PUT the raw bytes here.")
    media_key: str = F("Send this key back in the related API call.")
    method: str = F("HTTP method to use (PUT).")
    headers: dict[str, str] = F("Headers to send with the PUT.")
    expires_at: datetime = F("URL expiry.")


class MediaUrlOut(Schema):
    model_config = ex({"url": "http://localhost:9100/dharti-media/meter_photo/abc.jpg?X-Amz-Signature=...", "expires_at": TS})
    url: str = F("Short-lived signed GET URL.")
    expires_at: datetime = F("URL expiry.")


class HealthOut(Schema):
    model_config = ex({"status": "ok", "db": True})
    status: str = F("'ok' or 'degraded'.")
    db: bool | None = O("Database reachable (ready only).")


class JobQueueOut(Schema):
    'Background job. `failed` = retries exhausted (visible, never retried silently again).'
    model_config = ex({"id": ID_GENERIC, "kind": "process_inbound", "state": "failed", "attempts": 5, "max_attempts": 5,
                       "last_error": "STT provider timeout", "run_at": TS, "created_at": TS})
    id: UUID = F("Job id.")
    kind: str = F("Job kind (process_inbound, promote_waitlist, straw_reaper_prompt, ...).")
    state: en.QueueJobState = F("pending | running | done | failed.")
    attempts: int = F("Attempts so far.")
    max_attempts: int = F("Retry cap.")
    last_error: str | None = O("Last error message.")
    run_at: datetime = F("Next run time (backoff).")
    created_at: datetime = F("Queued at.")
