from sqlalchemy.dialects.postgresql import insert

from app.core.enums import TemplateKey
from app.notify.models import OutboxMessage
from app.notify.templates import render


async def queue_message(db, to_phone: str, template: TemplateKey, params: dict, farmer_id=None,
                        dedupe_key: str | None = None) -> None:
    """Transactional outbox: the row commits with the business change; the worker sends it."""
    params = {k: str(v) for k, v in params.items()}
    await db.execute(insert(OutboxMessage).values(
        to_phone=to_phone, farmer_id=farmer_id, template=template.value, params=params,
        body=render(template, params), dedupe_key=dedupe_key,
    ).on_conflict_do_nothing(index_elements=["dedupe_key"]))
