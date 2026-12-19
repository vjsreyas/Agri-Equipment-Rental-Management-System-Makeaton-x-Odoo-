import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Index, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import E, Entity
from app.core.enums import QueueJobState


class JobQueue(Entity):
    __tablename__ = "job_queue"
    kind: Mapped[str]
    payload: Mapped[dict] = mapped_column(default=dict)
    run_at: Mapped[datetime] = mapped_column(server_default=func.now())
    state: Mapped[QueueJobState] = mapped_column(E(QueueJobState), default=QueueJobState.pending)
    attempts: Mapped[int] = mapped_column(default=0)
    max_attempts: Mapped[int] = mapped_column(default=5)
    locked_by: Mapped[str | None]
    locked_at: Mapped[datetime | None]
    last_error: Mapped[str | None]
    dedupe_key: Mapped[str | None] = mapped_column(unique=True)
    __table_args__ = (Index("ix_job_queue_pick", "state", "run_at"),)


class IdempotencyKey(Entity):
    __tablename__ = "idempotency_key"
    key: Mapped[str] = mapped_column(unique=True)
    route: Mapped[str]
    actor_id: Mapped[uuid.UUID | None]
    request_hash: Mapped[str]
    status_code: Mapped[int | None]
    response_body: Mapped[Any | None]
    response_hash: Mapped[str | None]
