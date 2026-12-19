from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from app.core.common import ID_GENERIC, ID_TICKET, ID_TRACTOR, SLOT_EXAMPLE, TS, GeoPoint, ResourceRef
from app.core.enums import ResourceKind, ServiceStatus, TicketKind, TicketState
from app.core.schema import F, O, Schema, ex, example_of
from app.jobs.schemas import ImpactItem
from app.scheduling.schemas import ResourceOut

TRACTOR = SLOT_EXAMPLE["resources"][0]


class FleetItem(Schema):
    model_config = ex({"resource": example_of(ResourceOut), "service_status": "overdue", "next_service_hours": "1124.0",
                       "next_service_on": "2026-12-01", "hours_overdue": "80.0", "days_overdue": 18, "open_ticket_id": None,
                       "blocked": False, "hours_this_season": "412.5", "utilisation_pct": 61.2})
    resource: ResourceOut = F("Machine.")
    service_status: ServiceStatus = F("ok | due_soon (within 10%) | overdue (hours or days, whichever first).")
    next_service_hours: Decimal | None = O("Engine hours at next service.")
    next_service_on: date | None = O("Date of next service.")
    hours_overdue: Decimal | None = O("Engine hours past service.")
    days_overdue: int | None = O("Days past service date.")
    open_ticket_id: UUID | None = O("Open service/breakdown ticket.")
    blocked: bool = F("Blocked from new assignments.")
    hours_this_season: Decimal = F("Verified working hours this season.")
    utilisation_pct: float | None = O("Utilisation this season.")


class PartUseIn(Schema):
    model_config = ex({"part_id": ID_GENERIC, "qty": 1})
    part_id: UUID = F("Part.")
    qty: int = F("Quantity used.", gt=0)


class PartUseOut(Schema):
    model_config = ex({"part_id": ID_GENERIC, "name": "Harvester belt B-62", "qty": 1, "unit_cost_paise": 180000})
    part_id: UUID = F("Part.")
    name: str = F("Part name.")
    qty: int = F("Quantity used.")
    unit_cost_paise: int = F("Unit cost.")


TICKET = {"id": ID_TICKET, "ref": "TK-101", "resource": TRACTOR, "kind": "breakdown", "state": "open", "reason": "Belt broken mid-field",
          "photo_url": None, "location": example_of(GeoPoint), "labour_paise": 0, "parts": [example_of(PartUseOut)], "notes": None,
          "opened_at": TS, "resolved_at": None, "released_at": None, "impact": [example_of(ImpactItem)]}


class TicketOut(Schema):
    model_config = ex(TICKET)
    id: UUID = F("Ticket id.")
    ref: str = F("Ticket ref.")
    resource: ResourceRef = F("Machine.")
    kind: TicketKind = F("preventive | breakdown.")
    state: TicketState = F("State.")
    reason: str = F("Reason.")
    photo_url: str | None = O("Signed photo URL.")
    location: GeoPoint | None = O("Where it broke.")
    labour_paise: int = F("Labour cost logged.")
    parts: list[PartUseOut] = F("Parts used.")
    notes: str | None = O("Mechanic notes.")
    opened_at: datetime = F("Opened.")
    resolved_at: datetime | None = O("Repaired.")
    released_at: datetime | None = O("Released by manager (machine bookable again).")
    impact: list[ImpactItem] = F("Affected bookings with alternatives (breakdowns).")


class TicketIn(Schema):
    model_config = ex({"resource_id": ID_TRACTOR, "kind": "preventive", "reason": "250-hour service"})
    resource_id: UUID = F("Machine.")
    kind: TicketKind = F("Kind.")
    reason: str = F("Reason.")
    photo_media_key: str | None = O("Photo.")


class TicketPatch(Schema):
    model_config = ex({"state": "resolved", "labour_paise": 50000, "parts": [example_of(PartUseIn)], "notes": "Belt replaced"})
    state: TicketState | None = O("New state (release via /release).")
    labour_paise: int | None = O("Labour cost.", ge=0)
    parts: list[PartUseIn] | None = O("Parts consumed (stock movements).")
    notes: str | None = O("Notes.")


class NotifyFarmersIn(Schema):
    model_config = ex({"booking_ids": [ID_GENERIC]})
    booking_ids: list[UUID] = F("Affected bookings to send the Hindi delay message to (manager approval).")


class NotifyOut(Schema):
    model_config = ex({"queued": 3})
    queued: int = F("Messages queued in the outbox.")


class PartOut(Schema):
    model_config = ex({"id": ID_GENERIC, "name": "Harvester belt B-62", "unit": "pcs", "qty_in_stock": 2, "reorder_level": 2,
                       "below_reorder": True, "unit_cost_paise": 180000, "fits_kinds": ["combine"]})
    id: UUID = F("Part id.")
    name: str = F("Name.")
    unit: str = F("Unit.")
    qty_in_stock: int = F("Stock = sum of movements.")
    reorder_level: int = F("Reorder level.")
    below_reorder: bool = F("Reorder alert.")
    unit_cost_paise: int = F("Unit cost.")
    fits_kinds: list[ResourceKind] = F("Machine kinds it fits.")


class PartIn(Schema):
    model_config = ex({"name": "Rotavator blade", "unit": "pcs", "reorder_level": 12, "unit_cost_paise": 35000,
                       "fits_kinds": ["rotavator"], "opening_qty": 24})
    name: str = F("Name.")
    unit: str = O("Unit.", "pcs")
    reorder_level: int = O("Reorder level.", 0, ge=0)
    unit_cost_paise: int = O("Unit cost.", 0, ge=0)
    fits_kinds: list[ResourceKind] = O("Fits.", default_factory=list)
    opening_qty: int = O("Opening stock (inserted as a movement).", 0, ge=0)


class PartMovementIn(Schema):
    model_config = ex({"qty": 10, "unit_cost_paise": 35000, "note": "Purchase from Indore dealer"})
    qty: int = F("Signed quantity: + received, − issued.")
    unit_cost_paise: int | None = O("Unit cost.")
    ticket_id: UUID | None = O("Ticket (issues).")
    note: str | None = O("Note.")


class PreSeasonItem(Schema):
    model_config = ex({"part": example_of(PartOut), "needed_qty": 4, "in_stock": 2, "shortfall": 2})
    part: PartOut = F("Part.")
    needed_qty: int = F("Needed for forecast services.")
    in_stock: int = F("In stock.")
    shortfall: int = F("To order.")


class PreSeasonOut(Schema):
    model_config = ex({"season": "kharif-2027", "forecast_basis": "Last kharif bookings +10%", "items": [example_of(PreSeasonItem)]})
    season: str = F("Season forecast.")
    forecast_basis: str = F("How the forecast was built.")
    items: list[PreSeasonItem] = F("Parts needed vs stock.")
