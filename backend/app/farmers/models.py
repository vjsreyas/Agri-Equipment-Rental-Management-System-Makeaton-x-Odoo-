import uuid
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import ARRAY, Float, ForeignKey, Index, Numeric, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.ext.hybrid import hybrid_property
from sqlalchemy.orm import Mapped, mapped_column, validates

from app.core.db import E, Entity
from app.core.enums import LandUnit


def converted_acres(value: Decimal, factor: Decimal) -> Decimal:
    return (Decimal(value) * Decimal(factor)).quantize(Decimal("0.001"), ROUND_HALF_UP)


def raw_area_precision(value: Decimal) -> Decimal:
    value = Decimal(value)
    return value.quantize(Decimal("0.001")) if value.as_tuple().exponent > -3 else value


class Village(Entity):
    __tablename__ = "village"
    name: Mapped[str]
    name_hi: Mapped[str | None]
    district: Mapped[str]
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    __table_args__ = (UniqueConstraint("name", "district"),)


class DistrictLandUnit(Entity):
    __tablename__ = "district_land_unit"
    district: Mapped[str]
    unit: Mapped[LandUnit] = mapped_column(E(LandUnit))
    acres_per_unit: Mapped[Decimal] = mapped_column(Numeric(8, 4))
    __table_args__ = (UniqueConstraint("district", "unit"),)


class FarmerGroup(Entity):
    __tablename__ = "farmer_group"
    name: Mapped[str]
    leader_farmer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("farmer.id", use_alter=True))
    agreed_rate_rules: Mapped[dict] = mapped_column(default=dict)


class Farmer(Entity):
    __tablename__ = "farmer"
    name: Mapped[str]
    phone: Mapped[str] = mapped_column(unique=True)
    village_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("village.id"), index=True)
    language: Mapped[str] = mapped_column(default="hi", server_default="hi")
    group_ids: Mapped[list[uuid.UUID]] = mapped_column(ARRAY(UUID(as_uuid=True)), default=list, server_default="{}")


class Field(Entity):
    __tablename__ = "field"
    farmer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("farmer.id"), index=True)
    village_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("village.id"))
    lineage_id: Mapped[uuid.UUID]
    version: Mapped[int] = mapped_column(default=1)
    is_current: Mapped[bool] = mapped_column(default=True)
    label: Mapped[str | None]
    raw_area: Mapped[Decimal] = mapped_column(Numeric())
    raw_unit: Mapped[LandUnit] = mapped_column(E(LandUnit))
    district: Mapped[str]
    district_factor: Mapped[Decimal] = mapped_column(Numeric(8, 4))
    acres_override: Mapped[Decimal | None] = mapped_column(Numeric(8, 3))
    lat: Mapped[float | None] = mapped_column(Float)
    lng: Mapped[float | None] = mapped_column(Float)
    crop_by_season: Mapped[dict] = mapped_column(default=dict)
    @validates("raw_area")
    def _raw_area_precision(self, _, value: Decimal) -> Decimal:
        return raw_area_precision(value)

    @hybrid_property
    def acres(self) -> Decimal:
        if self.acres_override is not None:
            return self.acres_override
        return converted_acres(self.raw_area, self.district_factor)

    @acres.inplace.expression
    @classmethod
    def _acres_expression(cls):
        return func.coalesce(cls.acres_override, func.round(cls.raw_area * cls.district_factor, 3))

    __table_args__ = (
        UniqueConstraint("lineage_id", "version"),
        Index("uq_field_current", "lineage_id", unique=True, postgresql_where=text("is_current")),
    )
