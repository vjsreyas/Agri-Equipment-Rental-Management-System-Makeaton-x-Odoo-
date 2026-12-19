from datetime import datetime
from decimal import Decimal
from uuid import UUID

from app.core.common import (ID_BOOKING, ID_FARMER, ID_GENERIC, ID_JOB, ID_TICKET, ID_TRACTOR, SLOT_EXAMPLE, TS2,
                             TS3, ErrorOut, GeoPoint, ResourceRef, SlotOption)
from app.core.enums import (BookingState, ConfirmMethod, DisputeState, DowntimeReason, EvidenceKind, JobEventType, JobState,
                            LandUnit, ServiceCode, SyncDraftKind, SyncStatus)
from app.core.schema import F, O, Schema, ex, example_of

GPS = example_of(GeoPoint)
TRACTOR, DRILL, OPR = SLOT_EXAMPLE["resources"]


class OpFarmer(Schema):
    model_config = ex({"name": "Ramu Patel", "phone": "+919826012345", "village": "Rampur", "village_hi": "रामपुर"})
    name: str = F("Farmer name (visible only while the job is open).")
    phone: str = F("Tap-to-call phone (only while the job is open).")
    village: str | None = O("Village.")
    village_hi: str | None = O("Village in Devanagari.")


class OpField(Schema):
    model_config = ex({"label": "Nadi wala khet", "lat": 22.812, "lng": 75.791, "acres": "7.500", "raw": "12 bigha"})
    label: str | None = O("Field name.")
    lat: float | None = O("Pin latitude.")
    lng: float | None = O("Pin longitude.")
    acres: Decimal | None = O("Booked acres.")
    raw: str | None = O("Area as the farmer says it, e.g. '12 bigha'.")


OPJOB = {"id": ID_JOB, "booking_id": ID_BOOKING, "booking_ref": "BK-5001", "state": "assigned", "service_code": "seed_drill",
         "farmer": example_of(OpFarmer), "field": example_of(OpField), "machine": TRACTOR, "implement": DRILL, "window_start": TS2,
         "window_end": TS3, "expected_minutes": 245, "distance_km": 8.4, "meter_start": None, "meter_end": None, "acres_done": None,
         "next_step": "start_travel", "otp_sent": False}


class OpJobOut(Schema):
    model_config = ex(OPJOB)
    id: UUID = F("Job id.")
    booking_id: UUID = F("Booking.")
    booking_ref: str = F("Booking ref.")
    state: JobState = F("Job state.")
    service_code: ServiceCode = F("Service.")
    farmer: OpFarmer = F("Farmer contact (assigned jobs only).")
    field: OpField = F("Field location.")
    machine: ResourceRef = F("Tractor/combine.")
    implement: ResourceRef | None = O("Implement.")
    window_start: datetime = F("Planned start.")
    window_end: datetime = F("Planned end.")
    expected_minutes: int = F("Expected duration.")
    distance_km: float | None = O("Road distance from depot/previous job.")
    meter_start: Decimal | None = O("Start hour-meter reading.")
    meter_end: Decimal | None = O("End hour-meter reading.")
    acres_done: Decimal | None = O("Area covered (acres).")
    next_step: str | None = O("Next step for the one-step-at-a-time flow.")
    otp_sent: bool = F("Farmer OTP has been sent.")


class JobEventIn(Schema):
    model_config = ex({"type": "meter_start", "at": TS2, "client_key": "dev1-job5-meter_start-1", "meter_value": "1204.0",
                       "ocr_value": "1204.0", "media_key": "meter_photo/2026/12/20/a.jpg", "gps": GPS})
    type: JobEventType = F("Step/event type.")
    at: datetime = F("Device time of the event (offline drafts keep their real time).")
    client_key: str = F("Client-generated unique key per draft (dedupe on sync).")
    meter_value: Decimal | None = O("Hour-meter reading (meter_start / meter_end).")
    ocr_value: Decimal | None = O("What OCR read (kept as evidence even if corrected).")
    media_key: str | None = O("Photo uploaded via /media/upload-url.")
    gps: GeoPoint | None = O("GPS point.")
    downtime_reason: DowntimeReason | None = O("Downtime reason (type=downtime).")
    downtime_minutes: int | None = O("Downtime minutes (type=downtime).", gt=0)
    area_value: Decimal | None = O("Area covered as said (type=area).", gt=0)
    area_unit: LandUnit | None = O("Unit for area_value; converted via district factor.")
    note: str | None = O("Note.")


class OtpOut(Schema):
    model_config = ex({"sent": True, "expires_at": TS3, "masked_phone": "+91******2345"})
    sent: bool = F("OTP queued to the farmer's WhatsApp.")
    expires_at: datetime = F("OTP expiry.")
    masked_phone: str = F("Where it was sent (masked).")


class JobConfirmIn(Schema):
    model_config = ex({"method": "otp", "otp": "4821", "client_key": "dev1-job5-confirm"})
    method: ConfirmMethod = F("otp, tap_photo (no phone) or refused.")
    otp: str | None = O("4-digit OTP (method=otp).")
    photo_media_key: str | None = O("Photo of farmer with field (method=tap_photo).")
    refusal_reason: str | None = O("Why the farmer refused (method=refused → DISPUTED).")
    client_key: str | None = O("Draft key when synced offline.")


class EvidenceOut(Schema):
    model_config = ex({"id": ID_GENERIC, "kind": "meter_start", "media_url": "http://localhost:9100/dharti-media/m.jpg?sig",
                       "ocr_value": "1204.0", "value": "1204.0", "gps": GPS, "created_at": TS2})
    id: UUID = F("Evidence id.")
    kind: EvidenceKind = F("Evidence kind.")
    media_url: str | None = O("Signed photo URL.")
    ocr_value: Decimal | None = O("OCR reading.")
    value: Decimal | None = O("Confirmed value.")
    gps: GeoPoint | None = O("GPS.")
    created_at: datetime = F("Captured at.")


class DowntimeOut(Schema):
    model_config = ex({"id": ID_GENERIC, "job_id": ID_JOB, "reason": "stuck", "minutes": 60, "billable": False,
                       "approved_by": None, "approved_at": None, "note": "Stuck in black soil"})
    id: UUID = F("Downtime id.")
    job_id: UUID = F("Job.")
    reason: DowntimeReason = F("Reason.")
    minutes: int = F("Minutes.")
    billable: bool = F("Billable (default non-billable).")
    approved_by: UUID | None = O("Manager who approved.")
    approved_at: datetime | None = O("Approved at.")
    note: str | None = O("Note.")


class DowntimePatch(Schema):
    model_config = ex({"approve": True, "billable": False})
    approve: bool = F("Approve the entry.")
    billable: bool | None = O("Override billing policy.")


class TimelineItem(Schema):
    model_config = ex({"at": TS2, "action": "job.started", "actor_name": "Suresh Yadav", "detail": "meter 1204.0"})
    at: datetime = F("When.")
    action: str = F("Event type.")
    actor_name: str | None = O("Who.")
    detail: str | None = O("Short detail.")


class FuelAllocOut(Schema):
    model_config = ex({"fuel_entry_id": ID_GENERIC, "job_id": ID_JOB, "share": "0.625000", "amount_paise": 187500})
    fuel_entry_id: UUID = F("Fill.")
    job_id: UUID = F("Job.")
    share: Decimal = F("Share of the fill (by hours worked).")
    amount_paise: int = F("Allocated cost (sums exactly to the fill).")


JOB = {"id": ID_JOB, "booking_id": ID_BOOKING, "booking_ref": "BK-5001", "booking_state": "verified", "state": "verified",
       "service_code": "rotavator", "farmer_id": ID_FARMER, "farmer_name": "Ramu Patel", "village_name": "Rampur", "operator": OPR,
       "machine": TRACTOR, "implement": None, "window_start": TS2, "window_end": TS3, "travel_started_at": TS2, "arrived_at": TS2,
       "started_at": TS2, "ended_at": TS3, "meter_start": "1204.0", "meter_end": "1209.0", "hours": "5.0", "billable_hours": "4.0",
       "acres_done": "5.000", "confirm_method": "otp", "farmer_confirmed_at": TS3, "otp_status": "verified",
       "evidence": [example_of(EvidenceOut)], "downtime": [example_of(DowntimeOut)], "fuel": [example_of(FuelAllocOut)],
       "timeline": [example_of(TimelineItem)], "invoice_id": None}


class JobOut(Schema):
    model_config = ex(JOB)
    id: UUID = F("Job id.")
    booking_id: UUID = F("Booking.")
    booking_ref: str = F("Booking ref.")
    booking_state: BookingState = F("Booking state.")
    state: JobState = F("Job state (Kanban column).")
    service_code: ServiceCode = F("Service.")
    farmer_id: UUID = F("Farmer.")
    farmer_name: str = F("Farmer.")
    village_name: str | None = O("Village.")
    operator: ResourceRef | None = O("Operator.")
    machine: ResourceRef | None = O("Machine.")
    implement: ResourceRef | None = O("Implement.")
    window_start: datetime | None = O("Planned start.")
    window_end: datetime | None = O("Planned end.")
    travel_started_at: datetime | None = O("Start travel tap.")
    arrived_at: datetime | None = O("Arrived tap.")
    started_at: datetime | None = O("Work start.")
    ended_at: datetime | None = O("Work end.")
    meter_start: Decimal | None = O("Start reading.")
    meter_end: Decimal | None = O("End reading (> start).")
    hours: Decimal | None = O("meter_end − meter_start.")
    billable_hours: Decimal | None = O("Hours minus approved non-billable downtime.")
    acres_done: Decimal | None = O("Confirmed area.")
    confirm_method: ConfirmMethod | None = O("How the farmer confirmed.")
    farmer_confirmed_at: datetime | None = O("Confirmed at.")
    otp_status: str = F("none | sent | verified | failed.")
    evidence: list[EvidenceOut] = F("Meter, field and farmer photos.")
    downtime: list[DowntimeOut] = F("Downtime entries.")
    fuel: list[FuelAllocOut] = F("Diesel allocated to this job.")
    timeline: list[TimelineItem] = F("Audit timeline.")
    invoice_id: UUID | None = O("Invoice, once generated.")


class FuelIn(Schema):
    model_config = ex({"resource_id": ID_TRACTOR, "litres": "30.00", "price_per_litre_paise": 9500, "meter": "1209.0",
                       "receipt_media_key": "receipt/2026/12/20/r.jpg", "job_id": None, "filled_at": TS3, "client_key": "dev1-fuel-7"})
    resource_id: UUID = F("Machine filled.")
    litres: Decimal = F("Litres.", gt=0)
    price_per_litre_paise: int = F("Price per litre, paise.", gt=0)
    meter: Decimal | None = O("Hour-meter at fill.")
    receipt_media_key: str | None = O("Receipt photo.")
    job_id: UUID | None = O("Job, if the fill is for one job.")
    filled_at: datetime = F("Fill time.")
    client_key: str | None = O("Offline draft key.")


class FuelOut(Schema):
    model_config = ex({"id": ID_GENERIC, "resource": TRACTOR, "litres": "30.00", "price_per_litre_paise": 9500, "total_paise": 285000,
                       "meter": "1209.0", "filled_at": TS3, "unusual": False, "litres_per_hour": "3.10", "rolling_avg_lph": "3.00",
                       "allocations": [example_of(FuelAllocOut)], "receipt_url": None})
    id: UUID = F("Fill id.")
    resource: ResourceRef = F("Machine.")
    litres: Decimal = F("Litres.")
    price_per_litre_paise: int = F("Price/litre.")
    total_paise: int = F("Total cost.")
    meter: Decimal | None = O("Meter at fill.")
    filled_at: datetime = F("When.")
    unusual: bool = F("L/engine-hour above rolling average by more than the threshold.")
    litres_per_hour: Decimal | None = O("This fill's L/h.")
    rolling_avg_lph: Decimal | None = O("Machine rolling average L/h.")
    allocations: list[FuelAllocOut] = F("Split across jobs by hours worked.")
    receipt_url: str | None = O("Signed receipt URL.")


class BreakdownIn(Schema):
    model_config = ex({"resource_id": ID_TRACTOR, "job_id": ID_JOB, "reason": "Belt broken", "photo_media_key": "breakdown/b.jpg",
                       "gps": GPS, "client_key": "dev1-bd-1"})
    resource_id: UUID = F("Machine that broke.")
    job_id: UUID | None = O("Job in progress.")
    reason: str = F("What happened.")
    photo_media_key: str | None = O("Photo.")
    gps: GeoPoint | None = O("Location.")
    client_key: str | None = O("Offline draft key.")


class ImpactItem(Schema):
    model_config = ex({"booking_id": ID_BOOKING, "ref": "BK-5003", "farmer_name": "Ramu Patel", "farmer_phone": "+919826012345",
                       "job_start": TS2, "alternatives": [SLOT_EXAMPLE], "notified": False})
    booking_id: UUID = F("Affected booking.")
    ref: str = F("Ref.")
    farmer_name: str = F("Farmer.")
    farmer_phone: str = F("Phone.")
    job_start: datetime | None = O("Planned start.")
    alternatives: list[SlotOption] = F("Suggested alternative slots.")
    notified: bool = F("Hindi delay message queued (after manager approval).")


class BreakdownOut(Schema):
    model_config = ex({"ticket_id": ID_TICKET, "ticket_ref": "TK-101", "resource": TRACTOR, "affected": [example_of(ImpactItem)]})
    ticket_id: UUID = F("Breakdown ticket.")
    ticket_ref: str = F("Ticket ref.")
    resource: ResourceRef = F("Machine (now blocked).")
    affected: list[ImpactItem] = F("Bookings affected, with alternatives.")


class SyncDraft(Schema):
    model_config = ex({"client_key": "dev1-job5-meter_start-1", "kind": "event", "job_id": ID_JOB, "event": example_of(JobEventIn),
                       "created_at": TS2})
    client_key: str = F("Unique per draft; replays are ignored.")
    kind: SyncDraftKind = F("Draft kind.")
    job_id: UUID | None = O("Job (event/confirm).")
    event: JobEventIn | None = O("Payload for kind=event.")
    confirm: JobConfirmIn | None = O("Payload for kind=confirm.")
    fuel: FuelIn | None = O("Payload for kind=fuel.")
    breakdown: BreakdownIn | None = O("Payload for kind=breakdown.")
    created_at: datetime = F("Created on device.")


class SyncIn(Schema):
    model_config = ex({"device_id": "pixel-6a-op04", "drafts": [example_of(SyncDraft)]})
    device_id: str = F("Device id.")
    drafts: list[SyncDraft] = F("Queued drafts in creation order (max 200).", max_length=200)


class SyncResult(Schema):
    model_config = ex({"client_key": "dev1-job5-meter_start-1", "status": "applied", "entity_id": ID_GENERIC, "error": None})
    client_key: str = F("Draft key.")
    status: SyncStatus = F("applied | duplicate | rejected.")
    entity_id: UUID | None = O("Created/affected entity.")
    error: ErrorOut | None = O("Why it was rejected (needs attention).")


class SyncOut(Schema):
    model_config = ex({"results": [example_of(SyncResult)], "server_time": TS3})
    results: list[SyncResult] = F("One result per draft, same order.")
    server_time: datetime = F("Server clock.")


class DisputeOut(Schema):
    model_config = ex({"id": ID_GENERIC, "farmer_id": ID_FARMER, "farmer_name": "Ramu Patel", "job_id": ID_JOB, "checkout_id": None,
                       "invoice_id": None, "reason": "Farmer says 4 acres, not 5", "state": "open", "resolution": None,
                       "created_at": TS3, "resolved_at": None})
    id: UUID = F("Dispute id.")
    farmer_id: UUID = F("Farmer.")
    farmer_name: str = F("Farmer.")
    job_id: UUID | None = O("Job.")
    checkout_id: UUID | None = O("Tool checkout.")
    invoice_id: UUID | None = O("Invoice.")
    reason: str = F("Reason.")
    state: DisputeState = F("State.")
    resolution: str | None = O("Resolution.")
    created_at: datetime = F("Opened.")
    resolved_at: datetime | None = O("Resolved.")


class DisputePatch(Schema):
    model_config = ex({"resolution": "Re-measured: 4.6 acres agreed", "acres_agreed": "4.600"})
    resolution: str = F("Resolution note.")
    acres_agreed: Decimal | None = O("Agreed area (job then moves to VERIFIED).")
    hours_agreed: Decimal | None = O("Agreed hours.")
    damage_paise: int | None = O("Agreed damage deduction (tool damage disputes; settled against the deposit).", ge=0)
