import json
import uuid
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit.models import AuditEvent
from app.core.enums import SseChannel

EVENT_CHANNEL = "dharti_events"


def _jsonable(d: dict | None) -> dict | None:
    return None if d is None else json.loads(json.dumps(d, default=str))


async def emit(db: AsyncSession, actor, action: str, entity: str, entity_id: uuid.UUID | None, *,
               channels: tuple[SseChannel, ...] = (), data: dict[str, Any] | None = None,
               before: dict | None = None, after: dict | None = None, reason: str | None = None,
               audit: bool = True) -> AuditEvent | None:
    event = None
    if audit:
        event = AuditEvent(actor_id=getattr(actor, "id", None), actor_role=str(getattr(actor, "role", "system")),
                           entity=entity, entity_id=entity_id, action=action,
                           before=_jsonable(before), after=_jsonable(after), reason=reason)
        db.add(event)
    for ch in channels:
        payload = json.dumps({"channel": ch.value, "type": action, "entity": entity,
                              "id": str(entity_id) if entity_id else None, "data": data or {}}, default=str)
        await db.execute(text("SELECT pg_notify(:c, :p)"), {"c": EVENT_CHANNEL, "p": payload[:7900]})
    return event
