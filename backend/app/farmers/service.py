import uuid
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select, text

from app.core.enums import ErrorCode, LandUnit
from app.core.errors import AppError, not_found
from app.farmers.models import DistrictLandUnit, Field, Village


async def factor(db, district: str, unit: LandUnit) -> Decimal:
    """The ONLY place land units become acres: district_land_unit."""
    f = (await db.execute(select(DistrictLandUnit.acres_per_unit).where(
        DistrictLandUnit.district == district, DistrictLandUnit.unit == unit))).scalar_one_or_none()
    if f is None:
        raise AppError(ErrorCode.UNKNOWN_UNIT, f"No '{unit}' factor for district {district}. Add it in Settings → Land units.")
    return f


async def to_acres(db, district: str, unit: LandUnit, value: Decimal) -> tuple[Decimal, Decimal]:
    f = await factor(db, district, unit)
    return f, (Decimal(value) * f).quantize(Decimal("0.001"), ROUND_HALF_UP)


async def create_field(db, farmer_id: uuid.UUID, data: dict, lineage_id=None, version: int = 1) -> Field:
    v = await db.get(Village, data["village_id"])
    if not v:
        raise not_found("Village")
    f, acres = await to_acres(db, v.district, data["raw_unit"], data["raw_area"])
    row = Field(farmer_id=farmer_id, lineage_id=lineage_id or uuid.uuid4(), version=version, is_current=True,
                district=v.district, district_factor=f, acres=acres, **data)
    db.add(row)
    await db.flush()
    return row


async def amend_field(db, field: Field, changes: dict) -> Field:
    """Edits never mutate history: the old version is closed and a new version inserted."""
    if not field.is_current:
        raise AppError(ErrorCode.CONFLICT, "Only the current version of a field can be edited.")
    data = {k: getattr(field, k) for k in ("village_id", "label", "raw_area", "raw_unit", "lat", "lng", "crop_by_season")}
    data.update(changes)
    field.is_current = False
    await db.flush()
    return await create_field(db, field.farmer_id, data, lineage_id=field.lineage_id, version=field.version + 1)


async def balance(db, farmer_id) -> int:
    return (await db.execute(text("SELECT balance_paise FROM v_farmer_balance WHERE farmer_id = :f"), {"f": farmer_id})).scalar() or 0
