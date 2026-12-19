import uuid

from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Entity


class AuditEvent(Entity):
    """Insert-only (trigger + grants)."""
    __tablename__ = "audit_event"
    actor_id: Mapped[uuid.UUID | None]
    actor_role: Mapped[str | None]
    entity: Mapped[str] = mapped_column(index=True)
    entity_id: Mapped[uuid.UUID | None] = mapped_column(index=True)
    action: Mapped[str]
    before: Mapped[dict | None]
    after: Mapped[dict | None]
    reason: Mapped[str | None]
