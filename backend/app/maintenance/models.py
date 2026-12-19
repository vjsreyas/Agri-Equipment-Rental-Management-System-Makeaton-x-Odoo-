import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import ARRAY, ForeignKey, Integer, Numeric, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import E, Entity
from app.core.enums import TicketKind, TicketState


class ServicePlan(Entity):
    __tablename__ = "service_plan"
    resource_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("resource.id"), unique=True)
    interval_hours: Mapped[Decimal | None] = mapped_column(Numeric(10, 1))
    interval_days: Mapped[int | None] = mapped_column(Integer)
    last_service_hours: Mapped[Decimal] = mapped_column(Numeric(10, 1), default=0)
    last_service_on: Mapped[date | None]


class ServiceTicket(Entity):
    __tablename__ = "service_ticket"
    ref: Mapped[str] = mapped_column(unique=True, server_default=text("'TK-' || nextval('ticket_ref_seq')"))
    resource_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("resource.id"), index=True)
    job_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("job.id"))
    kind: Mapped[TicketKind] = mapped_column(E(TicketKind))
    state: Mapped[TicketState] = mapped_column(E(TicketState), default=TicketState.open)
    reason: Mapped[str]
    photo_key: Mapped[str | None]
    location: Mapped[dict | None]
    labour_paise: Mapped[int] = mapped_column(default=0)
    notes: Mapped[str | None]
    reported_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))
    opened_at: Mapped[datetime]
    resolved_at: Mapped[datetime | None]
    released_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))
    released_at: Mapped[datetime | None]
    client_key: Mapped[str | None] = mapped_column(unique=True)


class Part(Entity):
    """Stock = sum(part_movement.qty) (view v_part_stock)."""
    __tablename__ = "part"
    name: Mapped[str] = mapped_column(unique=True)
    unit: Mapped[str] = mapped_column(default="pcs")
    reorder_level: Mapped[int] = mapped_column(Integer, default=0)
    unit_cost_paise: Mapped[int] = mapped_column(default=0)
    fits_kinds: Mapped[list[str]] = mapped_column(ARRAY(String), default=list, server_default="{}")
    per_service_qty: Mapped[int] = mapped_column(Integer, default=1)


class PartMovement(Entity):
    __tablename__ = "part_movement"
    part_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("part.id"), index=True)
    ticket_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("service_ticket.id"))
    qty: Mapped[int] = mapped_column(Integer)
    unit_cost_paise: Mapped[int] = mapped_column(default=0)
    note: Mapped[str | None]
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))
