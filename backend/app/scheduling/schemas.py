from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from app.core.common import (ID_BOOKING, ID_DRILL, ID_FIELD, ID_GENERIC, ID_OPERATOR, ID_REQUEST, ID_TRACTOR, ID_USER,
                             SLOT_EXAMPLE, TS, TS2, TS3, FarmerRef, ResourceRef, SlotOption, VillageRef)
from app.core.enums import (BillingUnit, BookingState, ConflictPolicy, QueueOverrideReason, ReservationKind,
                            ResourceKind, ResourceStatus, ServiceCode)
from app.core.schema import F, O, Schema, ex, example_of

QUOTE = {"service_code": "seed_drill", "season": "rabi-2026", "tariff_id": ID_GENERIC, "billing_unit": "acre", "rate_paise": 90000,
         "estimated_qty": "7.500", "gross_paise": 675000, "group_discount_pct": 0, "discount_paise": 0, "estimated_paise": 675000,
         "deposit_paise": 0, "tax_rate_pct": 0.0, "tax_note": "No GST applicable", "computed_at": TS}


class PublicBookingOut(Schema):
    model_config = ex({"ref": "BK-5001", "state": "confirmed", "service_code": "seed_drill",
                       "village": example_of(VillageRef), "job_start": TS, "job_end": TS2, "estimated_paise": 675000})
    ref: str = F("Booking reference.")
    state: BookingState = F("Current booking status.")
    service_code: ServiceCode = F("Booked service.")
    village: VillageRef | None = O("Village of the job site.")
    job_start: datetime | None = O("Scheduled start.")
    job_end: datetime | None = O("Estimated finish.")
    estimated_paise: int | None = O("Price estimate in paise when the booking was made.")


class QuoteOut(Schema):
    model_config = ex(QUOTE)
    service_code: ServiceCode = F("Service quoted.")
    season: str = F("Tariff season used.")
    tariff_id: UUID = F("Tariff row snapshotted.")
    billing_unit: BillingUnit = F("Billing unit.")
    rate_paise: int = F("Rate per unit at booking time (snapshot; later tariff edits never change it).")
    estimated_qty: Decimal = F("Estimated quantity (acres, hours or days).")
    gross_paise: int = F("rate × qty.")
    group_discount_pct: float = F("Group rate discount applied (percent).")
    discount_paise: int = F("Discount amount.")
    estimated_paise: int = F("Estimated price after discount.")
    deposit_paise: int = F("Refundable deposit (tools), never revenue.")
    tax_rate_pct: float = F("Tax rate (0 – machine hire is nil-rated).")
    tax_note: str = F("Tax wording printed on bills.")
    computed_at: datetime = F("When the quote was computed.")


class SlotRequestIn(Schema):
    model_config = ex({"date_from": "2026-12-20", "date_to": "2026-12-22", "count": 3})
    date_from: date | None = O("First day (IST) to search; defaults to the request's preferred window or today.")
    date_to: date | None = O("Last day (IST) to search; defaults to date_from + 2 days.")
    count: int = O("How many options to return.", 3, ge=1, le=10)


class SlotSuggestionOut(Schema):
    model_config = ex({"request_id": ID_REQUEST, "service_code": "seed_drill", "acres": "7.500", "duration_minutes": 245,
                       "window_from": "2026-12-20", "window_to": "2026-12-22", "options": [SLOT_EXAMPLE], "quote": QUOTE,
                       "warnings": []})
    request_id: UUID = F("Request the slots are for.")
    service_code: ServiceCode = F("Service.")
    acres: Decimal | None = O("Acres used for the duration estimate.")
    duration_minutes: int = F("Estimated job duration (area ÷ work rate + setup).")
    window_from: date = F("Search window start (IST).")
    window_to: date = F("Search window end (IST).")
    options: list[SlotOption] = F("Earliest feasible slots, each naming the exact resources. Empty = no capacity → waitlist.")
    quote: QuoteOut = F("Estimated price from today's tariff.")
    warnings: list[str] = F("Request-level warnings (e.g. 'surge_mode').")


class SlotChoice(Schema):
    model_config = ex({"start": TS2, "resource_ids": [ID_TRACTOR, ID_DRILL, ID_OPERATOR]})
    start: datetime = F("Exact job start chosen from a suggestion.")
    resource_ids: list[UUID] | None = O("Exact resources from the suggestion. Omit to let the server pick any free bundle at `start`.")


class BookingCreate(Schema):
    model_config = ex({"request_id": ID_REQUEST, "slot": example_of(SlotChoice), "on_conflict": "fail"})
    request_id: UUID = F("Request (draft) to convert into a booking.")
    slot: SlotChoice | None = O("Chosen slot. Omit to take the earliest feasible slot in the preferred window.")
    on_conflict: ConflictPolicy = O("fail → 409 SLOT_CONFLICT with next slots; waitlist → join the fair queue.", ConflictPolicy.fail)
    note: str | None = O("Staff note stored in the audit log.")


BOOKING = {"id": ID_BOOKING, "ref": "BK-5001", "request_id": ID_REQUEST, "request_ref": "AG-1042", "farmer": example_of(FarmerRef),
           "field_id": ID_FIELD, "village": example_of(VillageRef), "service_code": "seed_drill", "acres": "7.500", "state": "confirmed",
           "job_start": TS2, "job_end": TS3, "reserved_from": "2026-12-20T02:05:00Z", "reserved_to": "2026-12-20T07:05:00Z",
           "resources": SLOT_EXAMPLE["resources"], "operator": SLOT_EXAMPLE["resources"][2], "quote": QUOTE, "queue_position": None,
           "received_at": TS, "preferred_from": "2026-12-20", "preferred_to": "2026-12-20", "needs_attention": False,
           "attention_reason": None, "group_id": None, "created_at": TS, "allowed_transitions": ["cancelled", "dispatched", "interrupted", "rescheduled"]}


class BookingOut(Schema):
    model_config = ex(BOOKING)
    id: UUID = F("Booking id.")
    ref: str = F("Booking reference.")
    request_id: UUID | None = O("Source request.")
    request_ref: str | None = O("Farmer-facing reference (AG-xxxx) used in WhatsApp messages.")
    farmer: FarmerRef = F("Farmer.")
    field_id: UUID | None = O("Field version booked.")
    village: VillageRef | None = O("Village of the job site.")
    service_code: ServiceCode = F("Service.")
    acres: Decimal | None = O("Acres for the job.")
    state: BookingState = F("Lifecycle state.")
    job_start: datetime | None = O("Job start (null while waitlisted).")
    job_end: datetime | None = O("Job end estimate.")
    reserved_from: datetime | None = O("Start incl. travel buffer.")
    reserved_to: datetime | None = O("End incl. travel buffer.")
    resources: list[ResourceRef] = F("Reserved resources (machines, implement, operator).")
    operator: ResourceRef | None = O("Assigned operator.")
    quote: QuoteOut | None = O("Quote snapshot agreed at booking.")
    queue_position: int | None = O("1-based position in the fair queue (waitlisted only).")
    received_at: datetime = F("Original receipt time of the request (decides fair order).")
    preferred_from: date | None = O("Farmer's preferred window start.")
    preferred_to: date | None = O("Farmer's preferred window end.")
    needs_attention: bool = F("Flagged, e.g. operator went on leave and no replacement was free.")
    attention_reason: str | None = O("Why it is flagged.")
    group_id: UUID | None = O("Farmer group (group rate).")
    created_at: datetime = F("Created at.")
    allowed_transitions: list[BookingState] = F("States reachable via PATCH from here.")


class BookingSummary(Schema):
    model_config = ex({k: BOOKING[k] for k in ("id", "ref", "service_code", "state", "job_start", "acres", "created_at")})
    id: UUID = F("Booking id.")
    ref: str = F("Reference.")
    service_code: ServiceCode = F("Service.")
    state: BookingState = F("State.")
    job_start: datetime | None = O("Job start.")
    acres: Decimal | None = O("Acres.")
    created_at: datetime = F("Created at.")


class BookingPatch(Schema):
    model_config = ex({"to_state": "rescheduled", "reason": "Farmer asked for next day", "slot": example_of(SlotChoice),
                       "farmer_agreement": "WhatsApp reply '2' at 10:42"})
    to_state: BookingState = F("Target state (must be an allowed transition).")
    reason: str | None = O("Required for cancelled, interrupted and rescheduled.")
    slot: SlotChoice | None = O("New slot (required for rescheduled and for confirming a waitlisted booking).")
    farmer_agreement: str | None = O("Rescheduling needs farmer agreement: WhatsApp reply or staff note.")


class BoardBlock(Schema):
    model_config = ex({"reservation_id": ID_GENERIC, "kind": "job", "leg": None, "start": TS2, "end": TS3, "booking_id": ID_BOOKING,
                       "booking_ref": "BK-5001", "booking_state": "confirmed", "service_code": "seed_drill", "farmer_name": "Ramu Patel",
                       "village_name": "Rampur", "needs_attention": False, "note": None})
    reservation_id: UUID = F("Reservation row.")
    kind: ReservationKind = F("job, travel (hatched), leave/away/maintenance (greyed).")
    leg: str | None = O("For travel: 'outbound' or 'return'.")
    start: datetime = F("Block start.")
    end: datetime = F("Block end.")
    booking_id: UUID | None = O("Booking (job/travel).")
    booking_ref: str | None = O("Booking ref.")
    booking_state: BookingState | None = O("Booking state (colour).")
    service_code: ServiceCode | None = O("Service.")
    farmer_name: str | None = O("Farmer.")
    village_name: str | None = O("Village.")
    needs_attention: bool = F("Booking flagged.")
    note: str | None = O("Leave/maintenance note.")


class BoardRow(Schema):
    model_config = ex({"resource": SLOT_EXAMPLE["resources"][0], "status": "active", "blocks": [example_of(BoardBlock)]})
    resource: ResourceRef = F("Row resource.")
    status: ResourceStatus = F("Machine/operator status.")
    blocks: list[BoardBlock] = F("Reservations overlapping the range, by start.")


class BoardOut(Schema):
    model_config = ex({"range_from": TS, "range_to": "2026-12-26T18:30:00Z", "rows": [example_of(BoardRow)]})
    range_from: datetime = F("Range start.")
    range_to: datetime = F("Range end.")
    rows: list[BoardRow] = F("Rows: tractors, implements, combines, operators, tools – grouped by kind.")


class QueueBadge(Schema):
    model_config = ex({"reason_code": "crop_loss_risk", "note": "Seed already treated, must sow today", "actor_name": "Meena Sharma",
                       "at": TS, "from_position": 9, "to_position": 2})
    reason_code: QueueOverrideReason = F("Reason from the fixed list.")
    note: str = F("Free-text note.")
    actor_name: str = F("Who moved it.")
    at: datetime = F("When.")
    from_position: int = F("Position before.")
    to_position: int = F("Position after.")


class QueueItem(Schema):
    model_config = ex({"booking_id": ID_BOOKING, "ref": "BK-5009", "request_ref": "AG-1050", "position": 2, "farmer": example_of(FarmerRef),
                       "village": example_of(VillageRef), "received_at": TS, "acres": "7.500", "preferred_from": "2026-12-20",
                       "preferred_to": "2026-12-22", "group_id": None, "override": example_of(QueueBadge)})
    booking_id: UUID = F("Waitlisted booking.")
    ref: str = F("Booking ref.")
    request_ref: str | None = O("Farmer-facing ref.")
    position: int = F("1-based position (receipt order unless overridden).")
    farmer: FarmerRef = F("Farmer.")
    village: VillageRef | None = O("Village.")
    received_at: datetime = F("Original receipt time.")
    acres: Decimal | None = O("Acres.")
    preferred_from: date | None = O("Preferred window start.")
    preferred_to: date | None = O("Preferred window end.")
    group_id: UUID | None = O("Group (no automatic jump).")
    override: QueueBadge | None = O("Latest manual move, shown as a badge.")


class QueueCluster(Schema):
    model_config = ex({"village": example_of(VillageRef), "count": 4, "booking_ids": [ID_BOOKING]})
    village: VillageRef | None = O("Village.")
    count: int = F("Waitlisted bookings in this village.")
    booking_ids: list[UUID] = F("Bookings in queue order.")


class QueueOut(Schema):
    model_config = ex({"service_code": "seed_drill", "surge": True, "items": [example_of(QueueItem)],
                       "clusters": [example_of(QueueCluster)], "next_cursor": None})
    service_code: ServiceCode = F("Service queue.")
    surge: bool = F("Surge mode on.")
    items: list[QueueItem] = F("Waitlist in fair order.")
    clusters: list[QueueCluster] = F("Surge mode: waitlist grouped by village to cut travel (empty otherwise).")
    next_cursor: str | None = O("Always null; the queue is returned whole.")


class QueueOverrideIn(Schema):
    model_config = ex({"booking_id": ID_BOOKING, "to_position": 2, "reason_code": "crop_loss_risk",
                       "note": "Seed already treated, must sow today"})
    booking_id: UUID = F("Waitlisted booking to move.")
    to_position: int = F("New 1-based position.", ge=1)
    reason_code: QueueOverrideReason | None = O("Required. Missing → 422 REASON_REQUIRED.")
    note: str | None = O("Required free-text note.")


class QueueOverrideOut(Schema):
    model_config = ex({"override_id": ID_GENERIC, "booking_id": ID_BOOKING, "from_position": 9, "to_position": 2,
                       "reason_code": "crop_loss_risk", "note": "Seed already treated, must sow today", "actor_id": ID_USER, "at": TS})
    override_id: UUID = F("Insert-only override row.")
    booking_id: UUID = F("Booking moved.")
    from_position: int = F("Before.")
    to_position: int = F("After.")
    reason_code: QueueOverrideReason = F("Reason.")
    note: str = F("Note.")
    actor_id: UUID = F("Who moved it.")
    at: datetime = F("When.")


class LeaveIn(Schema):
    model_config = ex({"start": TS2, "end": "2026-12-21T13:30:00Z", "kind": "leave", "note": "Gone home to sow"})
    start: datetime = F("Leave start.")
    end: datetime = F("Leave end (after start).")
    kind: ReservationKind = O("leave or away.", ReservationKind.leave)
    note: str | None = O("Reason shown on the board.")


class AffectedBooking(Schema):
    model_config = ex({"booking_id": ID_BOOKING, "ref": "BK-5001", "outcome": "reassigned",
                       "new_operator": SLOT_EXAMPLE["resources"][2]})
    booking_id: UUID = F("Affected booking.")
    ref: str = F("Booking ref.")
    outcome: str = F("'reassigned' (another operator took it) or 'needs_attention' (flagged for staff).")
    new_operator: ResourceRef | None = O("Replacement operator, if reassigned.")


class LeaveOut(Schema):
    model_config = ex({"reservation_id": ID_GENERIC, "operator": SLOT_EXAMPLE["resources"][2], "start": TS2,
                       "end": "2026-12-21T13:30:00Z", "kind": "leave", "affected": [example_of(AffectedBooking)]})
    reservation_id: UUID = F("Leave reservation row.")
    operator: ResourceRef = F("Operator.")
    start: datetime = F("Start.")
    end: datetime = F("End.")
    kind: ReservationKind = F("leave or away.")
    affected: list[AffectedBooking] = F("Bookings that overlapped and what happened to them.")


class OperatorOut(Schema):
    model_config = ex({"id": ID_OPERATOR, "code": "OP-04", "name": "Suresh Yadav", "phone": "+919000000104", "status": "active",
                       "authorised_kinds": ["tractor"], "user_id": ID_USER, "on_leave_now": False})
    id: UUID = F("Operator resource id.")
    code: str = F("Code.")
    name: str = F("Name.")
    phone: str | None = O("Phone (from the linked user).")
    status: ResourceStatus = F("Status.")
    authorised_kinds: list[ResourceKind] = F("Machine kinds the operator may drive.")
    user_id: UUID | None = O("Linked login.")
    on_leave_now: bool = F("Currently on leave/away.")


class ResourceOut(Schema):
    model_config = ex({"id": ID_TRACTOR, "kind": "tractor", "code": "T-03", "name": "Mahindra 575 DI", "status": "active",
                       "engine_hours": "1204.0", "specs": {"hp": 47, "make": "Mahindra"}})
    id: UUID = F("Resource id.")
    kind: ResourceKind = F("Kind.")
    code: str = F("Code.")
    name: str = F("Name.")
    status: ResourceStatus = F("Status.")
    engine_hours: Decimal = F("Current engine hours (from verified readings).")
    specs: dict[str, str | int | float | bool | None] = F("Free-form specs (hp, make, width...).")


class WeatherHoldIn(Schema):
    model_config = ex({"on_date": "2026-12-21", "village_ids": [ID_GENERIC], "note": "Heavy rain forecast"})
    on_date: date = F("Date (IST) held.")
    village_ids: list[UUID] = F("Villages affected.")
    note: str | None = O("Reason.")


class WeatherHoldOut(Schema):
    model_config = ex({"id": ID_GENERIC, "on_date": "2026-12-21", "village_ids": [ID_GENERIC], "note": "Heavy rain forecast",
                       "approved": False, "affected": [{"booking_id": ID_BOOKING, "ref": "BK-5001", "outcome": "proposed",
                                                        "new_operator": None}], "proposals": [SLOT_EXAMPLE]})
    id: UUID = F("Hold id.")
    on_date: date = F("Date.")
    village_ids: list[UUID] = F("Villages.")
    note: str | None = O("Note.")
    approved: bool = F("Farmers are notified only after approval.")
    affected: list[AffectedBooking] = F("Interrupted bookings.")
    proposals: list[SlotOption] = F("Proposed new slots (same order as affected).")
