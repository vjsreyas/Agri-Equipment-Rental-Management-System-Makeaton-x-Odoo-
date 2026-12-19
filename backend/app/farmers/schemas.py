from datetime import datetime
from decimal import Decimal
from uuid import UUID

from app.core.common import ID_FARMER, ID_FIELD, ID_GENERIC, ID_VILLAGE, TS, VillageRef
from app.core.enums import LandUnit
from app.core.schema import F, O, Schema, ex, example_of
from app.notify.schemas import MessageOut
from app.scheduling.schemas import BookingSummary

V = example_of(VillageRef)
FIELD = {"id": ID_FIELD, "lineage_id": ID_FIELD, "version": 1, "farmer_id": ID_FARMER, "village": V, "label": "Nadi wala khet",
         "raw_area": "12.000", "raw_unit": "bigha", "district": "Indore", "district_factor": "0.6250", "acres": "7.500",
         "lat": 22.812, "lng": 75.791, "crop_by_season": {"kharif-2026": "soybean", "rabi-2026": "wheat"}, "created_at": TS}


class FieldOut(Schema):
    model_config = ex(FIELD)
    id: UUID = F("Field version id (use this on requests/bookings).")
    lineage_id: UUID = F("Stable id across versions.")
    version: int = F("Version number; edits create a new version.")
    farmer_id: UUID = F("Owner farmer.")
    village: VillageRef | None = O("Village of the field.")
    label: str | None = O("Farmer's name for the field.")
    raw_area: Decimal = F("Area exactly as the farmer said it.")
    raw_unit: LandUnit = F("Unit the farmer used.")
    district: str = F("District whose factor was used.")
    district_factor: Decimal = F("Acres per raw unit, from district_land_unit at the time.")
    acres: Decimal = F("Canonical area in acres.")
    lat: float | None = O("Field pin latitude.")
    lng: float | None = O("Field pin longitude.")
    crop_by_season: dict[str, str] = F("Crop per season label, e.g. {'kharif-2026': 'soybean'}.")
    created_at: datetime = F("When this version was created.")


class FieldIn(Schema):
    model_config = ex({"village_id": ID_VILLAGE, "label": "Nadi wala khet", "raw_area": "12", "raw_unit": "bigha",
                       "lat": 22.812, "lng": 75.791, "crop_by_season": {"kharif-2026": "soybean"}})
    village_id: UUID = F("Village (its district picks the conversion factor).")
    label: str | None = O("Name for the field.")
    raw_area: Decimal = F("Area as stated.", gt=0)
    raw_unit: LandUnit = F("Unit as stated.")
    lat: float | None = O("Pin latitude.")
    lng: float | None = O("Pin longitude.")
    crop_by_season: dict[str, str] = O("Crop per season.", default_factory=dict)


class FieldPatch(Schema):
    model_config = ex({"raw_area": "14", "raw_unit": "bigha"})
    village_id: UUID | None = O("Village.")
    label: str | None = O("Name.")
    raw_area: Decimal | None = O("Area.", gt=0)
    raw_unit: LandUnit | None = O("Unit.")
    lat: float | None = O("Latitude.")
    lng: float | None = O("Longitude.")
    crop_by_season: dict[str, str] | None = O("Crop per season (replaces).")


FARMER = {"id": ID_FARMER, "name": "Ramu Patel", "phone": "+919826012345", "village": V, "language": "hi",
          "group_ids": [ID_GENERIC], "balance_paise": 970000, "created_at": TS}


class FarmerOut(Schema):
    model_config = ex(FARMER)
    id: UUID = F("Farmer id.")
    name: str = F("Name.")
    phone: str = F("Phone (E.164); identity of the farmer.")
    village: VillageRef | None = O("Home village.")
    language: str = F("Message language ('hi').")
    group_ids: list[UUID] = F("Farmer groups (e.g. sarpanch group).")
    balance_paise: int = F("Outstanding khata balance from the ledger view (positive = farmer owes).")
    created_at: datetime = F("Created at.")


class FarmerDetail(FarmerOut):
    model_config = ex({**FARMER, "fields": [FIELD], "recent_bookings": [example_of(BookingSummary)],
                       "messages": [example_of(MessageOut)], "deposit_held_paise": 100000})
    fields: list[FieldOut] = F("Current field versions.")
    recent_bookings: list[BookingSummary] = F("Last 20 bookings, newest first.")
    messages: list[MessageOut] = F("Last 20 WhatsApp messages sent.")
    deposit_held_paise: int = F("Tool deposits currently held (not revenue).")


class FarmerIn(Schema):
    model_config = ex({"name": "Ramu Patel", "phone": "+919826012345", "village_id": ID_VILLAGE, "language": "hi"})
    name: str = F("Name.", min_length=1)
    phone: str = F("Phone (E.164).", pattern=r"^\+?\d{10,15}$")
    village_id: UUID | None = O("Home village.")
    language: str = O("Message language.", "hi")
    group_ids: list[UUID] = O("Groups.", default_factory=list)


class FarmerPatch(Schema):
    model_config = ex({"name": "Ramu Patel", "village_id": ID_VILLAGE})
    name: str | None = O("Name.")
    village_id: UUID | None = O("Village.")
    language: str | None = O("Language.")
    group_ids: list[UUID] | None = O("Groups (replaces).")
