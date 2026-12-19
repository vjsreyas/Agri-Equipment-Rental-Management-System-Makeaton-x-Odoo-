import uuid
from decimal import Decimal

from sqlalchemy import ARRAY, Float, ForeignKey, Index, Numeric, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import E, Entity
from app.core.enums import LandUnit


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
    """Versioned: an edit inserts a new row with the same lineage_id and version+1."""
    __tablename__ = "field"
    farmer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("farmer.id"), index=True)
    village_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("village.id"))
    lineage_id: Mapped[uuid.UUID]
    version: Mapped[int] = mapped_column(default=1)
    is_current: Mapped[bool] = mapped_column(default=True)
    label: Mapped[str | None]
    raw_area: Mapped[Decimal] = mapped_column(Numeric(10, 3))
    raw_unit: Mapped[LandUnit] = mapped_column(E(LandUnit))
    district: Mapped[str]
    district_factor: Mapped[Decimal] = mapped_column(Numeric(8, 4))
    acres: Mapped[Decimal] = mapped_column(Numeric(8, 3))
    lat: Mapped[float | None] = mapped_column(Float)
    lng: Mapped[float | None] = mapped_column(Float)
    crop_by_season: Mapped[dict] = mapped_column(default=dict)
    __table_args__ = (
        UniqueConstraint("lineage_id", "version"),
        Index("uq_field_current", "lineage_id", unique=True, postgresql_where=text("is_current")),
    )
