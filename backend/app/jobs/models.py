import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, ForeignKey, Integer, Numeric, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import E, Entity
from app.core.enums import ConfirmMethod, DisputeState, DowntimeReason, EvidenceKind, JobState


class Job(Entity):
    __tablename__ = "job"
    booking_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("booking.id"), unique=True)
    operator_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("resource.id"), index=True)
    primary_resource_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("resource.id"), index=True)
    state: Mapped[JobState] = mapped_column(E(JobState), default=JobState.assigned)
    travel_started_at: Mapped[datetime | None]
    arrived_at: Mapped[datetime | None]
    started_at: Mapped[datetime | None]
    ended_at: Mapped[datetime | None]
    meter_start: Mapped[Decimal | None] = mapped_column(Numeric(10, 1))
    meter_end: Mapped[Decimal | None] = mapped_column(Numeric(10, 1))
    acres_done: Mapped[Decimal | None] = mapped_column(Numeric(8, 3))
    end_gps: Mapped[dict | None]
    farmer_confirmed_at: Mapped[datetime | None]
    confirm_method: Mapped[ConfirmMethod | None] = mapped_column(E(ConfirmMethod))
    otp_hash: Mapped[str | None]
    otp_expires_at: Mapped[datetime | None]
    otp_attempts: Mapped[int] = mapped_column(Integer, default=0)
    otp_locked_until: Mapped[datetime | None]
    __table_args__ = (CheckConstraint("meter_end IS NULL OR meter_start IS NULL OR meter_end > meter_start",
                                      name="meter_increases"),)


class JobEvidence(Entity):
    __tablename__ = "job_evidence"
    job_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("job.id"), index=True)
    kind: Mapped[EvidenceKind] = mapped_column(E(EvidenceKind))
    media_key: Mapped[str | None]
    ocr_value: Mapped[Decimal | None] = mapped_column(Numeric(10, 1))
    value: Mapped[Decimal | None] = mapped_column(Numeric(10, 3))
    gps: Mapped[dict | None]
    client_key: Mapped[str | None] = mapped_column(unique=True)


class Downtime(Entity):
    __tablename__ = "downtime"
    job_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("job.id"), index=True)
    reason: Mapped[DowntimeReason] = mapped_column(E(DowntimeReason))
    minutes: Mapped[int] = mapped_column(Integer)
    billable: Mapped[bool] = mapped_column(default=False)
    approved_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))
    approved_at: Mapped[datetime | None]
    note: Mapped[str | None]
    client_key: Mapped[str | None] = mapped_column(unique=True)
    __table_args__ = (CheckConstraint("minutes > 0", name="positive"),)


class Dispute(Entity):
    __tablename__ = "dispute"
    farmer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("farmer.id"), index=True)
    job_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("job.id"))
    checkout_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("tool_checkout.id"))
    invoice_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("invoice.id"))
    reason: Mapped[str]
    state: Mapped[DisputeState] = mapped_column(E(DisputeState), default=DisputeState.open)
    resolution: Mapped[str | None]
    resolved_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))
    resolved_at: Mapped[datetime | None]


class FuelEntry(Entity):
    __tablename__ = "fuel_entry"
    resource_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("resource.id"), index=True)
    operator_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("resource.id"))
    job_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("job.id"))
    litres: Mapped[Decimal] = mapped_column(Numeric(8, 2))
    price_paise: Mapped[int]
    total_paise: Mapped[int]
    meter: Mapped[Decimal | None] = mapped_column(Numeric(10, 1))
    receipt_key: Mapped[str | None]
    filled_at: Mapped[datetime]
    unusual: Mapped[bool] = mapped_column(default=False)
    client_key: Mapped[str | None] = mapped_column(unique=True)


class FuelAllocation(Entity):
    """Sum of amount_paise per fuel_entry must equal its total (deferred constraint trigger)."""
    __tablename__ = "fuel_allocation"
    fuel_entry_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("fuel_entry.id"), index=True)
    job_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("job.id"), index=True)
    share: Mapped[Decimal] = mapped_column(Numeric(7, 6))
    amount_paise: Mapped[int]
    __table_args__ = (UniqueConstraint("fuel_entry_id", "job_id"),)
