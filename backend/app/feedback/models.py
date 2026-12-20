import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import ForeignKey, Index, SmallInteger, String
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import E, Entity


class FeedbackChannel(StrEnum):
    whatsapp_text = "whatsapp_text"
    whatsapp_voice = "whatsapp_voice"
    call = "call"
    walk_in = "walk_in"


class FeedbackOrigin(StrEnum):
    auto = "auto"
    manual = "manual"


class FeedbackState(StrEnum):
    requested = "requested"
    received = "received"


class Sentiment(StrEnum):
    positive = "positive"
    neutral = "neutral"
    negative = "negative"


class Feedback(Entity):
    'One farmer opinion. Auto rows start as state=requested and become received when the farmer answers on WhatsApp.'
    __tablename__ = "feedback"
    farmer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("farmer.id"), index=True)
    phone: Mapped[str | None] = mapped_column(index=True)
    booking_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("booking.id"), index=True)
    job_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("job.id"))
    service_code: Mapped[str | None]
    village_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("village.id"))
    channel: Mapped[FeedbackChannel | None] = mapped_column(E(FeedbackChannel))
    origin: Mapped[FeedbackOrigin] = mapped_column(E(FeedbackOrigin))
    state: Mapped[FeedbackState] = mapped_column(E(FeedbackState))
    rating: Mapped[int | None] = mapped_column(SmallInteger)
    text: Mapped[str | None]
    transcript: Mapped[str | None]
    media_key: Mapped[str | None]
    sentiment: Mapped[Sentiment | None] = mapped_column(E(Sentiment))
    tags: Mapped[list[str]] = mapped_column(ARRAY(String), default=list, server_default="{}")
    summary: Mapped[str | None]
    requested_at: Mapped[datetime | None]
    received_at: Mapped[datetime | None]
    recorded_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))
    __table_args__ = (
        Index("ix_feedback_received", "state", "received_at"),
        Index("ix_feedback_service", "service_code"),
        Index("uq_feedback_job_auto", "job_id", unique=True, postgresql_where="origin = 'auto' AND job_id IS NOT NULL"),
    )
