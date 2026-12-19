"""Shared response building blocks (refs, slots, errors)."""
from datetime import datetime
from uuid import UUID

from app.core.enums import ErrorCode, ResourceKind
from app.core.schema import F, O, Schema, ex

# Stable example ids used across fixtures/examples.
ID_FARMER = "8b0c6f0e-3d1a-4a52-9a43-0f1f6c1b2a01"
ID_VILLAGE = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e01"
ID_FIELD = "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c01"
ID_REQUEST = "3b4c5d6e-7f80-4a91-8b2c-3d4e5f607101"
ID_BOOKING = "4c5d6e7f-8091-4ab2-9c3d-4e5f60718201"
ID_JOB = "5d6e7f80-91a2-4bc3-8d4e-5f6071829301"
ID_TRACTOR = "6e7f8091-a2b3-4cd4-9e5f-607182930a01"
ID_DRILL = "6e7f8091-a2b3-4cd4-9e5f-607182930b01"
ID_OPERATOR = "6e7f8091-a2b3-4cd4-9e5f-607182930c01"
ID_TOOL = "6e7f8091-a2b3-4cd4-9e5f-607182930d01"
ID_USER = "7f8091a2-b3c4-4de5-8f60-718293a4b501"
ID_INVOICE = "8091a2b3-c4d5-4ef6-9071-8293a4b5c601"
ID_PAYMENT = "91a2b3c4-d5e6-4f07-8182-93a4b5c6d701"
ID_EVENT = "a2b3c4d5-e6f7-4018-9293-a4b5c6d7e801"
ID_TICKET = "b3c4d5e6-f708-4129-83a4-b5c6d7e8f901"
ID_GENERIC = "c4d5e6f7-0819-4a3b-94b5-c6d7e8f90a01"
TS = "2026-12-19T03:30:00Z"
TS2 = "2026-12-20T02:30:00Z"
TS3 = "2026-12-20T06:30:00Z"


class OkOut(Schema):
    model_config = ex({"ok": True})
    ok: bool = F("Always true when the operation succeeded.")


class GeoPoint(Schema):
    model_config = ex({"lat": 22.7196, "lng": 75.8577, "accuracy_m": 12})
    lat: float = F("Latitude (WGS84).")
    lng: float = F("Longitude (WGS84).")
    accuracy_m: float | None = O("Reported GPS accuracy in metres.")


class VillageRef(Schema):
    model_config = ex({"id": ID_VILLAGE, "name": "Rampur", "name_hi": "रामपुर"})
    id: UUID = F("Village id.")
    name: str = F("Village name (Latin script).")
    name_hi: str | None = O("Village name in Devanagari.")


class FarmerRef(Schema):
    model_config = ex({"id": ID_FARMER, "name": "Ramu Patel", "phone": "+919826012345", "village": VillageRef.model_config["json_schema_extra"]["examples"][0]})
    id: UUID = F("Farmer id.")
    name: str = F("Farmer display name.")
    phone: str = F("Farmer phone in E.164.")
    village: VillageRef | None = O("Farmer's home village.")


class ResourceRef(Schema):
    model_config = ex({"id": ID_TRACTOR, "kind": "tractor", "code": "T-03", "name": "Mahindra 575 DI"})
    id: UUID = F("Resource id.")
    kind: ResourceKind = F("Resource kind.")
    code: str = F("Short fleet code shown on the board.")
    name: str = F("Human name of the machine, tool or operator.")


_res = [
    {"id": ID_TRACTOR, "kind": "tractor", "code": "T-03", "name": "Mahindra 575 DI"},
    {"id": ID_DRILL, "kind": "seed_drill", "code": "SD-02", "name": "Seed drill 9-tine"},
    {"id": ID_OPERATOR, "kind": "operator", "code": "OP-04", "name": "Suresh Yadav"},
]
SLOT_EXAMPLE = {
    "start": "2026-12-20T02:30:00Z", "end": "2026-12-20T06:35:00Z",
    "travel_before_minutes": 25, "travel_after_minutes": 30,
    "reserved_from": "2026-12-20T02:05:00Z", "reserved_to": "2026-12-20T07:05:00Z",
    "resources": _res, "distance_km": 8.4, "estimated_price_paise": 675000, "warnings": [],
}


class SlotOption(Schema):
    model_config = ex(SLOT_EXAMPLE)
    start: datetime = F("Job start (work begins at the field).")
    end: datetime = F("Job end (estimated from area × work rate + setup).")
    travel_before_minutes: int = F("Travel buffer reserved before the job.")
    travel_after_minutes: int = F("Travel buffer reserved after the job (return leg).")
    reserved_from: datetime = F("Start of the full reservation including travel.")
    reserved_to: datetime = F("End of the full reservation including travel.")
    resources: list[ResourceRef] = F("Exact resources that would be reserved together.")
    distance_km: float = F("Road-adjusted distance from the previous location to the field.")
    estimated_price_paise: int = F("Estimated price from the tariff snapshot, in paise.")
    warnings: list[str] = F("Non-blocking warnings, e.g. 'service_overdue:T-03'.")


class FieldError(Schema):
    model_config = ex({"field": "body.slot.start", "message": "Input should be a valid datetime"})
    field: str = F("Dotted path of the invalid input.")
    message: str = F("What is wrong with it.")


class ErrorDetails(Schema):
    model_config = ex({"next_slots": [SLOT_EXAMPLE]})
    next_slots: list[SlotOption] | None = O("SLOT_CONFLICT: the next feasible slots.")
    fields: list[FieldError] | None = O("VALIDATION_FAILED: per-field problems.")
    current_state: str | None = O("INVALID_TRANSITION: the entity's current state.")
    allowed: list[str] | None = O("INVALID_TRANSITION: states reachable from the current state.")
    required: list[str] | None = O("REASON_REQUIRED: inputs that must be provided.")
    entity_id: UUID | None = O("Id of the conflicting/related entity, when relevant.")
    retry_after_s: int | None = O("RATE_LIMITED: seconds to wait.")


class ErrorOut(Schema):
    model_config = ex({"code": "SLOT_CONFLICT", "message": "This slot was just taken. Here are the next 3.",
                       "details": {"next_slots": [SLOT_EXAMPLE]}})
    code: ErrorCode = F("Stable machine-readable error code.")
    message: str = F("Human-readable explanation with what to do next.")
    details: ErrorDetails | None = O("Structured details for the code.")
