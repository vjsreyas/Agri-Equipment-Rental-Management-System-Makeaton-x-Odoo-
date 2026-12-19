from sqlalchemy.dialects.postgresql import insert

from app.core.enums import TemplateKey
from app.notify.models import OutboxMessage
from app.notify.templates import render


async def queue_message(db, to_phone: str, template: TemplateKey, params: dict, farmer_id=None,
                        dedupe_key: str | None = None, body: str | None = None) -> None:
    from app.config import service as cfg
    params = {k: str(v) for k, v in params.items()}
    lang = (await cfg.get_all(db)).get("farmer_language", "hi")
    await db.execute(insert(OutboxMessage).values(
        to_phone=to_phone, farmer_id=farmer_id, template=template.value, params=params,
        body=body or render(template, params, lang), dedupe_key=dedupe_key,
    ).on_conflict_do_nothing(index_elements=["dedupe_key"]))
