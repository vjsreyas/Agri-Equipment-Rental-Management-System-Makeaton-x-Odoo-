import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import ARRAY, ForeignKey, Numeric, String, UniqueConstraint, func, text
from sqlalchemy.ext.hybrid import hybrid_property
from sqlalchemy.orm import Mapped, mapped_column, validates

from app.core.db import E, Entity
from app.core.enums import CallbackReason, InboundSource, InboundStatus, LandUnit, RequestState, ServiceCode
from app.farmers.models import converted_acres, raw_area_precision


class InboundEvent(Entity):
    __tablename__ = "inbound_event"
    source: Mapped[InboundSource] = mapped_column(E(InboundSource))
    provider_msg_id: Mapped[str]
    phone: Mapped[str | None] = mapped_column(index=True)
    payload: Mapped[dict] = mapped_column(default=dict)
    media_key: Mapped[str | None]
    transcript: Mapped[str | None]
    received_at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)
    status: Mapped[InboundStatus] = mapped_column(E(InboundStatus), default=InboundStatus.received)
    error: Mapped[str | None]
    __table_args__ = (UniqueConstraint("source", "provider_msg_id"),)


class Request(Entity):
    __tablename__ = "request"
    ref: Mapped[str] = mapped_column(unique=True, server_default=text("'AG-' || nextval('request_ref_seq')"))
    event_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("inbound_event.id"), index=True)
    farmer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("farmer.id"), index=True)
    field_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("field.id"))
    group_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("farmer_group.id"))
    parent_request_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("request.id"), index=True)
    merged_into_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("request.id"))
    duplicate_of_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("request.id"))
    origin_job_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("job.id", use_alter=True))
    dedupe_key: Mapped[str | None] = mapped_column(unique=True)
    source: Mapped[InboundSource] = mapped_column(E(InboundSource))
    phone: Mapped[str | None]
    service_code: Mapped[ServiceCode | None] = mapped_column(E(ServiceCode))
    village_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("village.id"))
    crop: Mapped[str | None]
    area_value: Mapped[Decimal | None] = mapped_column(Numeric())
    area_unit: Mapped[LandUnit | None] = mapped_column(E(LandUnit))
    land_factor: Mapped[Decimal | None] = mapped_column(Numeric(8, 4))
    acres_override: Mapped[Decimal | None] = mapped_column(Numeric(8, 3))
    preferred_from: Mapped[date | None]
    preferred_to: Mapped[date | None]
    group_size: Mapped[int | None]
    notes: Mapped[str | None]
    transcript: Mapped[str | None]
    extracted: Mapped[dict] = mapped_column(default=dict)
    confidence: Mapped[dict] = mapped_column(default=dict)
    missing_fields: Mapped[list[str]] = mapped_column(ARRAY(String), default=list, server_default="{}")
    state: Mapped[RequestState] = mapped_column(E(RequestState), default=RequestState.needs_review, index=True)
    received_at: Mapped[datetime] = mapped_column(index=True)
    reject_reason: Mapped[str | None]

    @validates("area_value")
    def _area_value_precision(self, _, value: Decimal | None) -> Decimal | None:
        return raw_area_precision(value) if value is not None else None

    @hybrid_property
    def acres(self) -> Decimal | None:
        if self.acres_override is not None:
            return self.acres_override
        if self.area_value is None or self.land_factor is None:
            return None
        return converted_acres(self.area_value, self.land_factor)

    @acres.inplace.expression
    @classmethod
    def _acres_expression(cls):
        return func.coalesce(cls.acres_override, func.round(cls.area_value * cls.land_factor, 3))


class CallbackTask(Entity):
    __tablename__ = "callback_task"
    event_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("inbound_event.id"))
    request_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("request.id"))
    farmer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("farmer.id"))
    phone: Mapped[str]
    reason: Mapped[CallbackReason] = mapped_column(E(CallbackReason))
    due_at: Mapped[datetime]
    done_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))
    done_at: Mapped[datetime | None]
    outcome: Mapped[str | None]


class WaConversation(Entity):
    'One open WhatsApp dialogue per phone: first-contact details (ask_details) or a slot choice (pick_slot).'
    __tablename__ = "wa_conversation"
    phone: Mapped[str] = mapped_column(unique=True)
    step: Mapped[str]
    data: Mapped[dict] = mapped_column(default=dict)
