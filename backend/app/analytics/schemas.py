from datetime import date as Date, datetime
from decimal import Decimal
from uuid import UUID

from app.billing.schemas import Ageing, LoanOut, SubsidyOut
from app.core.common import ID_GENERIC, SLOT_EXAMPLE, TS, ResourceRef, VillageRef
from app.core.enums import AnalyticsRange, BookingState, ExportView, ServiceCode, ServiceStatus
from app.core.schema import F, O, Schema, ex, example_of

TRACTOR = SLOT_EXAMPLE["resources"][0]


class TodayCounters(Schema):
    model_config = ex({"unhandled_events": 1, "drafts_to_review": 4, "jobs_today": 9, "tools_overdue": 1, "machines_down": 1,
                       "callbacks_open": 2, "bookings_needing_attention": 1})
    unhandled_events: int = F("Inbound events with neither request nor callback.")
    drafts_to_review: int = F("Requests needing review.")
    jobs_today: int = F("Jobs scheduled today.")
    tools_overdue: int = F("Tools overdue.")
    machines_down: int = F("Machines blocked/down.")
    callbacks_open: int = F("Open callback tasks.")
    bookings_needing_attention: int = F("Flagged bookings (e.g. operator on leave).")


class ActionItem(Schema):
    model_config = ex({"kind": "review_request", "title": "Review AG-1042 (Rampur, seed drill)", "entity": "request", "id": ID_GENERIC,
                       "urgency": 2, "since": TS})
    kind: str = F("Action kind (review_request, callback, attention_booking, tool_overdue, machine_down, unhandled_event).")
    title: str = F("One-line title.")
    entity: str = F("Entity type to open.")
    id: UUID = F("Entity id.")
    urgency: int = F("0 = highest.")
    since: datetime = F("Waiting since.")


class TodayOut(Schema):
    model_config = ex({"counters": example_of(TodayCounters), "actions": [example_of(ActionItem)]})
    counters: TodayCounters = F("Home counters.")
    actions: list[ActionItem] = F("Action list sorted by urgency.")


class StateCount(Schema):
    model_config = ex({"state": "confirmed", "count": 6})
    state: BookingState = F("Booking state.")
    count: int = F("Count.")


class AnalyticsTodayOut(Schema):
    model_config = ex({"date": "2026-12-19", "jobs_by_status": [example_of(StateCount)], "open_requests": 4, "unhandled_events": 1,
                       "available_machines": 11, "tools_overdue": 1, "earned_today_paise": 1270000, "collected_today_paise": 300000})
    date: Date = F("IST date.")
    jobs_by_status: list[StateCount] = F("Jobs today by status.")
    open_requests: int = F("Open requests.")
    unhandled_events: int = F("Unhandled events.")
    available_machines: int = F("Machines available now.")
    tools_overdue: int = F("Tools overdue.")
    earned_today_paise: int = F("Posted invoice lines today.")
    collected_today_paise: int = F("Payments today.")


class CostBreakdown(Schema):
    model_config = ex({"wages_paise": 120000, "maintenance_paise": 50000, "diesel_paise": 80000, "diesel_litres": "850.0", "other_paise": 0})
    wages_paise: int = F("Operator wages for its jobs.")
    maintenance_paise: int = F("Maintenance labour + parts.")
    diesel_paise: int = F("Diesel fills in the period (seasonal entries, owner-approved).")
    diesel_litres: Decimal = F("Litres of diesel filled in the period.")
    other_paise: int = F("Other approved expenses (excluding diesel).")


class MachineEconomics(Schema):
    model_config = ex({"resource": TRACTOR, "revenue_paise": 1270000, "running_cost_paise": 170000, "cost_breakdown": example_of(CostBreakdown),
                       "contribution_paise": 1100000, "hours_working": "41.5", "hours_available": "72.0", "utilisation_pct": 57.6,
                       "utilisation_denominator": "shift hours minus maintenance blocks", "idle_days": 2, "service_status": "ok",
                       "emi_paise": 1850000})
    resource: ResourceRef = F("Machine.")
    revenue_paise: int = F("Revenue earned (posted lines, excl. deposits & reversals).")
    running_cost_paise: int = F("Running cost.")
    cost_breakdown: CostBreakdown = F("Running cost parts.")
    contribution_paise: int = F("Revenue − running cost.")
    hours_working: Decimal = F("Numerator.")
    hours_available: Decimal = F("Denominator (always shown).")
    utilisation_pct: float = F("hours_working ÷ hours_available.")
    utilisation_denominator: str = F("Denominator definition.")
    idle_days: int = F("Days without a job in range.")
    service_status: ServiceStatus = F("Service band.")
    emi_paise: int = F("EMI in range (shown separately, not in running cost).")


class FleetAnalyticsOut(Schema):
    model_config = ex({"range_from": "2026-11-01", "range_to": "2026-12-19", "items": [example_of(MachineEconomics)]})
    range_from: Date = F("Range start.")
    range_to: Date = F("Range end.")
    items: list[MachineEconomics] = F("Per machine.")


class VillageDues(Schema):
    model_config = ex({"village": example_of(VillageRef), "outstanding_paise": 970000, "farmers_with_dues": 1})
    village: VillageRef = F("Village.")
    outstanding_paise: int = F("Outstanding.")
    farmers_with_dues: int = F("Farmers owing.")


class CollectionsOut(Schema):
    model_config = ex({"range_from": "2026-11-01", "range_to": "2026-12-19", "earned_paise": 1270000, "collected_paise": 300000,
                       "outstanding_paise": 970000, "deposits_held_paise": 100000, "ageing": example_of(Ageing),
                       "by_village": [example_of(VillageDues)], "reminders_sent": 3})
    range_from: Date = F("Range start.")
    range_to: Date = F("Range end.")
    earned_paise: int = F("Earned (never shown as cash).")
    collected_paise: int = F("Collected.")
    outstanding_paise: int = F("Outstanding.")
    deposits_held_paise: int = F("Deposits held (reconciled separately).")
    ageing: Ageing = F("Ageing buckets after due date.")
    by_village: list[VillageDues] = F("Dues by village.")
    reminders_sent: int = F("Reminders sent in range.")


class RevenuePoint(Schema):
    model_config = ex({"service_code": "seed_drill", "month": "2026-07-01", "revenue_paise": 4500000})
    service_code: ServiceCode = F("Service.")
    month: Date = F("Month (first day).")
    revenue_paise: int = F("Revenue.")


class SeasonOut(Schema):
    model_config = ex({"season": "kharif-2026", "revenue_by_service_month": [example_of(RevenuePoint)],
                       "top_villages": [example_of(VillageDues)], "machines": [example_of(MachineEconomics)],
                       "emis": [example_of(LoanOut)], "subsidies": [example_of(SubsidyOut)]})
    season: str = F("Season.")
    revenue_by_service_month: list[RevenuePoint] = F("Trend.")
    top_villages: list[VillageDues] = F("Top villages by revenue/dues.")
    machines: list[MachineEconomics] = F("Machines that made/lost money.")
    emis: list[LoanOut] = F("EMI status.")
    subsidies: list[SubsidyOut] = F("Subsidy status.")


class ShareIn(Schema):
    model_config = ex({"view": "collections", "range": "season", "village_id": None, "machine_id": None})
    view: ExportView = F("View to snapshot.")
    range: AnalyticsRange = O("Range.", AnalyticsRange.today)
    date_from: Date | None = O("Custom range start.")
    date_to: Date | None = O("Custom range end.")
    village_id: UUID | None = O("Village filter.")
    machine_id: UUID | None = O("Machine filter.")


class ShareOut(Schema):
    model_config = ex({"url": "http://localhost:8000/api/v1/p/snapshot/eyJ2IjoiY29sbGVjdGlvbnMifQ.sig", "expires_at": TS,
                       "sent_to": "+919000000001"})
    url: str = F("Read-only snapshot link.")
    expires_at: datetime = F("Expiry.")
    sent_to: str | None = O("Owner's WhatsApp it was sent to.")


class PublicWorkDetail(Schema):
    model_config = ex({"booking_ref": "B-5012", "field_label": "Nadi wala khet", "machine": "Mahindra 575 DI (T-01)", "implement": "Rotavator 6 ft",
                       "operator": "Suresh Yadav", "started_at": TS, "ended_at": TS, "meter_start": "1200.0", "meter_end": "1205.0",
                       "meter_hours": "5.0", "non_billable_minutes": 60, "acres_done": "3.000", "confirm_method": "otp",
                       "field_photo_url": None})
    booking_ref: str = F("Booking reference.")
    field_label: str | None = O("Field name.")
    machine: str | None = O("Machine used.")
    implement: str | None = O("Implement used.")
    operator: str | None = O("Operator name.")
    started_at: datetime | None = O("Work started.")
    ended_at: datetime | None = O("Work ended.")
    meter_start: Decimal | None = O("Hour meter at start.")
    meter_end: Decimal | None = O("Hour meter at end.")
    meter_hours: Decimal | None = O("Meter hours (end minus start).")
    non_billable_minutes: int = O("Approved non-billable downtime (not charged).", 0)
    acres_done: Decimal | None = O("Area recorded by the operator, acres.")
    confirm_method: str | None = O("How the farmer confirmed (otp, tap_photo).")
    field_photo_url: str | None = O("Signed URL of the finished-field photo (short-lived).")


class PublicBillLine(Schema):
    model_config = ex({"date": "2026-12-19", "service_hi": "ट्रैक्टर + रोटावेटर", "service_en": "Tractor + Rotavator", "qty": "4.0",
                       "unit_hi": "घंटा", "rate_paise": 100000, "amount_paise": 400000, "kind": "service", "work": example_of(PublicWorkDetail)})
    invoice_number: str | None = O("Bill number this line belongs to (one bill per task per day).")
    date: Date = F("Job date.")
    service_hi: str = F("Service in Hindi.")
    service_en: str = F("Service in English.")
    qty: Decimal = F("Acres/hours/days.")
    unit_hi: str = F("Unit in Hindi.")
    rate_paise: int = F("Rate.")
    amount_paise: int = F("Amount.")
    kind: str | None = O("Line kind (service, tool_rent, late_days, damage, group_discount, adjustment).")
    work: PublicWorkDetail | None = O("Work-done details for machine jobs (meter, area, operator).")


class PublicPayment(Schema):
    model_config = ex({"date": "2026-12-19", "method": "upi", "amount_paise": 300000})
    date: Date = F("Date.")
    method: str = F("cash/upi.")
    amount_paise: int = F("Amount.")


class PublicInvoiceCard(Schema):
    model_config = ex({"number": "INV-12", "date": "2026-12-19", "services_hi": ["सीड ड्रिल"], "services_en": ["Seed Drill"], "total_paise": 400000,
                       "paid_paise": 0, "balance_paise": 400000, "upi_qr_payload": "upi://pay?pa=dhartiagri@upi&am=4000&cu=INR"})
    number: str = F("Bill number.")
    date: Date = F("Day the work was done.")
    services_hi: list[str] = F("Services billed, Hindi.")
    services_en: list[str] = F("Services billed, English.")
    total_paise: int = F("Bill total.")
    paid_paise: int = F("Paid against this bill.")
    balance_paise: int = F("Still to pay on this bill.")
    upi_qr_payload: str = F("UPI deep link for exactly this bill.")


class PublicBillOut(Schema):
    model_config = ex({"farmer_name": "Ramu Patel", "village": "Rampur", "phone_masked": "+91******2345", "lines": [example_of(PublicBillLine)],
                       "payments": [example_of(PublicPayment)], "total_paise": 1270000, "paid_paise": 300000, "balance_paise": 970000,
                       "tax_note_hi": "कोई GST लागू नहीं", "upi_id": "dhartiagri@upi", "upi_qr_payload": "upi://pay?pa=dhartiagri@upi&am=9700",
                       "generated_at": TS})
    farmer_name: str = F("Farmer.")
    village: str | None = O("Village.")
    phone_masked: str = F("Masked phone.")
    invoices: list[PublicInvoiceCard] = O("One card per bill (per task per day), highest bill number first.", default_factory=list)
    lines: list[PublicBillLine] = F("Job lines.")
    payments: list[PublicPayment] = F("Payments.")
    total_paise: int = F("Total.")
    paid_paise: int = F("Paid.")
    balance_paise: int = F("Balance.")
    tax_note_hi: str = F("Tax note in Hindi.")
    upi_id: str = F("UPI id (text).")
    upi_qr_payload: str = F("UPI deep link for the QR.")
    generated_at: datetime = F("Generated at.")


class PublicQueueItem(Schema):
    model_config = ex({"position": 7, "name_masked": "रामू कु.", "village": "रामपुर", "estimated_day": "2026-12-21"})
    position: int = F("Position.")
    name_masked: str = F("Masked name.")
    village: str | None = O("Village (Hindi when known).")
    estimated_day: Date | None = O("Estimated day.")


class PublicQueueOut(Schema):
    model_config = ex({"service_code": "seed_drill", "service_hi": "सीड ड्रिल", "items": [example_of(PublicQueueItem)], "updated_at": TS})
    service_code: ServiceCode = F("Service.")
    service_hi: str = F("Service in Hindi.")
    items: list[PublicQueueItem] = F("Queue.")
    updated_at: datetime = F("As of.")


class SseEvent(Schema):
    'Payload of every SSE message (`event:` line = channel).'
    model_config = ex({"channel": "board", "type": "booking.confirmed", "entity": "booking", "id": ID_GENERIC,
                       "data": {"ref": "BK-5001", "state": "confirmed"}})
    channel: str = F("Channel: inbox, board, queue, jobs, tools, fleet.")
    type: str = F("Event type (see docs/EVENTS.md).")
    entity: str = F("Entity type.")
    id: UUID | None = O("Entity id.")
    data: dict[str, str | int | float | bool | list | None] = F("Small payload; refetch the entity for full data.")


class SnapshotOut(Schema):
    "Read-only snapshot behind the owner's share link. Exactly one of the view fields is filled."
    model_config = ex({"view": "collections", "generated_at": TS, "collections": example_of(CollectionsOut), "today": None, "fleet": None,
                       "season": None})
    view: ExportView = F("Which view this snapshot holds.")
    generated_at: datetime = F("When the link was opened. Read-only; computed from the shared range and filters.")
    today: AnalyticsTodayOut | None = O("Today view.")
    fleet: FleetAnalyticsOut | None = O("Fleet view.")
    collections: CollectionsOut | None = O("Collections view.")
    season: SeasonOut | None = O("Season view.")


class ForecastItem(Schema):
    model_config = ex({"farmer_id": ID_GENERIC, "farmer_name": "Sreenivas", "service_code": "seed_drill", "village": None,
                       "expected_from": "2027-06-20", "expected_to": "2027-06-27", "expected_acres": "8.0", "confidence": 0.7,
                       "reason": "Booked every June for the last two seasons."})
    farmer_id: UUID = F("Farmer.")
    farmer_name: str = F("Farmer name.")
    service_code: ServiceCode = F("Service likely to be booked.")
    village: VillageRef | None = O("Village the work is usually done in.")
    expected_from: Date = F("Start of the likely booking window.")
    expected_to: Date = F("End of the likely booking window.")
    expected_acres: Decimal | None = O("Typical area.")
    confidence: float = F("0..1 confidence in this prediction.", ge=0, le=1)
    reason: str = F("Why, in one short sentence, based on the farmer's past pattern.")


class ForecastOut(Schema):
    model_config = ex({"generated_at": TS, "source": "ai", "season": "kharif-2027", "summary": "Seed drill demand is expected to peak in late June.",
                       "items": [example_of(ForecastItem)]})
    generated_at: datetime = F("When this forecast was computed (it is recomputed on every request).")
    source: str = F("'ai' when the language model crafted it, 'pattern' for the deterministic history-based fallback.")
    season: str = F("Season the forecast covers.")
    summary: str = F("One or two sentences summarising expected demand.")
    items: list[ForecastItem] = F("Likely bookings, soonest first.")
