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
    model_config = ex({"diesel_paise": 285000, "wages_paise": 120000, "maintenance_paise": 50000, "other_paise": 0})
    diesel_paise: int = F("Allocated diesel.")
    wages_paise: int = F("Operator wages for its jobs.")
    maintenance_paise: int = F("Maintenance labour + parts.")
    other_paise: int = F("Other approved expenses.")


class MachineEconomics(Schema):
    model_config = ex({"resource": TRACTOR, "revenue_paise": 1270000, "running_cost_paise": 455000, "cost_breakdown": example_of(CostBreakdown),
                       "contribution_paise": 815000, "hours_working": "41.5", "hours_available": "72.0", "utilisation_pct": 57.6,
                       "utilisation_denominator": "shift hours minus maintenance blocks", "idle_days": 2, "service_status": "ok",
                       "diesel_l_per_hour": "3.10", "emi_paise": 1850000})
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
    diesel_l_per_hour: Decimal | None = O("Diesel per engine hour.")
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


class PublicBillLine(Schema):
    model_config = ex({"date": "2026-12-19", "service_hi": "ट्रैक्टर + रोटावेटर", "service_en": "Tractor + Rotavator", "qty": "4.0",
                       "unit_hi": "घंटा", "rate_paise": 100000, "amount_paise": 400000})
    date: Date = F("Job date.")
    service_hi: str = F("Service in Hindi.")
    service_en: str = F("Service in English.")
    qty: Decimal = F("Acres/hours/days.")
    unit_hi: str = F("Unit in Hindi.")
    rate_paise: int = F("Rate.")
    amount_paise: int = F("Amount.")


class PublicPayment(Schema):
    model_config = ex({"date": "2026-12-19", "method": "upi", "amount_paise": 300000})
    date: Date = F("Date.")
    method: str = F("cash/upi.")
    amount_paise: int = F("Amount.")


class PublicBillOut(Schema):
    model_config = ex({"farmer_name": "Ramu Patel", "village": "Rampur", "phone_masked": "+91******2345", "lines": [example_of(PublicBillLine)],
                       "payments": [example_of(PublicPayment)], "total_paise": 1270000, "paid_paise": 300000, "balance_paise": 970000,
                       "tax_note_hi": "कोई GST लागू नहीं", "upi_id": "dhartiagri@upi", "upi_qr_payload": "upi://pay?pa=dhartiagri@upi&am=9700",
                       "generated_at": TS})
    farmer_name: str = F("Farmer.")
    village: str | None = O("Village.")
    phone_masked: str = F("Masked phone.")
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
    """Payload of every SSE message (`event:` line = channel)."""
    model_config = ex({"channel": "board", "type": "booking.confirmed", "entity": "booking", "id": ID_GENERIC,
                       "data": {"ref": "BK-5001", "state": "confirmed"}})
    channel: str = F("Channel: inbox, board, queue, jobs, tools, fleet.")
    type: str = F("Event type (see docs/EVENTS.md).")
    entity: str = F("Entity type.")
    id: UUID | None = O("Entity id.")
    data: dict[str, str | int | float | bool | list | None] = F("Small payload; refetch the entity for full data.")


class SnapshotOut(Schema):
    """Read-only snapshot behind the owner's share link. Exactly one of the view fields is filled."""
    model_config = ex({"view": "collections", "generated_at": TS, "collections": example_of(CollectionsOut), "today": None, "fleet": None,
                       "season": None})
    view: ExportView = F("Which view this snapshot holds.")
    generated_at: datetime = F("When the link was opened. Read-only; computed from the shared range and filters.")
    today: AnalyticsTodayOut | None = O("Today view.")
    fleet: FleetAnalyticsOut | None = O("Fleet view.")
    collections: CollectionsOut | None = O("Collections view.")
    season: SeasonOut | None = O("Season view.")
