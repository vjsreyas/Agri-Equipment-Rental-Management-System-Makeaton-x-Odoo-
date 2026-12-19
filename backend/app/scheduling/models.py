import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import ARRAY, Float, ForeignKey, Integer, Numeric, String, text
from sqlalchemy.dialects.postgresql import JSONB, TSTZRANGE, UUID, ExcludeConstraint, Range
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import E, Entity
from app.core.enums import (BillingUnit, BookingState, QueueOverrideReason, ReservationKind, ReservationStatus,
                            ServiceCode)


class Service(Entity):
    __tablename__ = "service"
    code: Mapped[ServiceCode] = mapped_column(E(ServiceCode), unique=True)
    name: Mapped[str]
    name_hi: Mapped[str]
    bundle: Mapped[list[str]] = mapped_column(ARRAY(String))
    billing_unit: Mapped[BillingUnit] = mapped_column(E(BillingUnit))
    work_rate_acres_per_hour: Mapped[Decimal | None] = mapped_column(Numeric(6, 3))
    setup_minutes: Mapped[int] = mapped_column(Integer, default=15)
    active: Mapped[bool] = mapped_column(default=True)


class Tariff(Entity):
    __tablename__ = "tariff"
    service_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("service.id"), index=True)
    season: Mapped[str]
    rate_paise: Mapped[int]
    deposit_paise: Mapped[int] = mapped_column(default=0)
    valid_from: Mapped[date]
    valid_to: Mapped[date]


class Booking(Entity):
    __tablename__ = "booking"
    ref: Mapped[str] = mapped_column(unique=True, server_default=text("'BK-' || nextval('booking_ref_seq')"))
    request_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("request.id"), unique=True)
    farmer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("farmer.id"), index=True)
    field_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("field.id"))
    service_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("service.id"), index=True)
    village_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("village.id"))
    group_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("farmer_group.id"))
    acres: Mapped[Decimal | None] = mapped_column(Numeric(8, 3))
    site_lat: Mapped[float | None] = mapped_column(Float)
    site_lng: Mapped[float | None] = mapped_column(Float)
    quote_snapshot: Mapped[dict] = mapped_column(default=dict)
    preferred_from: Mapped[date | None]
    preferred_to: Mapped[date | None]
    job_window: Mapped[Range[datetime] | None] = mapped_column(TSTZRANGE)
    state: Mapped[BookingState] = mapped_column(E(BookingState), index=True)
    queue_rank: Mapped[float | None] = mapped_column(Float)
    received_at: Mapped[datetime]
    needs_attention: Mapped[bool] = mapped_column(default=False)
    attention_reason: Mapped[str | None]
    cancel_reason: Mapped[str | None]


class Reservation(Entity):
    __tablename__ = "reservation"
    resource_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("resource.id"))
    booking_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("booking.id"), index=True)
    kind: Mapped[ReservationKind] = mapped_column(E(ReservationKind))
    leg: Mapped[str | None]
    slot: Mapped[Range[datetime]] = mapped_column(TSTZRANGE)
    status: Mapped[ReservationStatus] = mapped_column(E(ReservationStatus), default=ReservationStatus.active)
    note: Mapped[str | None]
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))
    __table_args__ = (
        ExcludeConstraint(("resource_id", "="), ("slot", "&&"), using="gist",
                          where=text("status <> 'released'"), name="reservation_no_overlap"),
    )


class QueueOverride(Entity):
    """Insert-only."""
    __tablename__ = "queue_override"
    booking_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("booking.id"), index=True)
    from_rank: Mapped[int] = mapped_column(Integer)
    to_rank: Mapped[int] = mapped_column(Integer)
    reason_code: Mapped[QueueOverrideReason] = mapped_column(E(QueueOverrideReason))
    note: Mapped[str]
    actor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("staff_user.id"))


class WeatherHold(Entity):
    __tablename__ = "weather_hold"
    on_date: Mapped[date]
    village_ids: Mapped[list[uuid.UUID]] = mapped_column(ARRAY(UUID(as_uuid=True)))
    note: Mapped[str | None]
    approved: Mapped[bool] = mapped_column(default=False)
    affected: Mapped[list] = mapped_column(JSONB, default=list, server_default="[]")
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))
