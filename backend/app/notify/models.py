import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, Index, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import E, Entity
from app.core.enums import OutboxState, TemplateKey


class OutboxMessage(Entity):
    __tablename__ = "outbox_message"
    to_phone: Mapped[str]
    farmer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("farmer.id"), index=True)
    template: Mapped[TemplateKey] = mapped_column(E(TemplateKey))
    params: Mapped[dict] = mapped_column(default=dict)
    body: Mapped[str]
    state: Mapped[OutboxState] = mapped_column(E(OutboxState), default=OutboxState.pending)
    attempts: Mapped[int] = mapped_column(default=0)
    next_attempt_at: Mapped[datetime] = mapped_column(server_default=func.now())
    provider_msg_id: Mapped[str | None]
    last_error: Mapped[str | None]
    sent_at: Mapped[datetime | None]
    dedupe_key: Mapped[str | None] = mapped_column(unique=True)
    __table_args__ = (Index("ix_outbox_pick", "state", "next_attempt_at"),)
