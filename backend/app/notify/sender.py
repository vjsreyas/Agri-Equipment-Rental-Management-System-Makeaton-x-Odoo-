"""Outbox sender (PRD §11 send_outbox): pending -> sent, exponential backoff, max 5 attempts, then a staff callback task."""
import logging
from datetime import timedelta

from sqlalchemy import select

from app import ai
from app.config.integrations import tracked
from app.core.db import SessionLocal
from app.core.enums import CallbackReason, OutboxState
from app.core.timeutil import utcnow
from app.intake.models import CallbackTask
from app.notify.models import OutboxMessage

log = logging.getLogger("app.outbox")
MAX_ATTEMPTS = 5
BATCH = 20


def backoff(attempts: int) -> timedelta:
    return timedelta(seconds=min(2 ** attempts * 5, 900))  # 10 s, 20 s, 40 s, 80 s


async def send_one(db, wa) -> bool:
    """Claim one due message, send, record the outcome, commit. False when nothing is due."""
    m = (await db.execute(select(OutboxMessage).where(OutboxMessage.state == OutboxState.pending, OutboxMessage.next_attempt_at <= utcnow())
                          .order_by(OutboxMessage.next_attempt_at, OutboxMessage.id).limit(1).with_for_update(skip_locked=True))).scalar_one_or_none()
    if m is None:
        return False
    try:
        async with tracked("whatsapp"):
            m.provider_msg_id = await wa.send_text(m.to_phone, m.body)
        m.state, m.sent_at, m.last_error = OutboxState.sent, utcnow(), None
        m.attempts += 1
    except Exception as e:  # noqa: BLE001
        m.attempts += 1
        m.last_error = str(e)[:500]
        if m.attempts >= MAX_ATTEMPTS:
            m.state = OutboxState.failed
            db.add(CallbackTask(farmer_id=m.farmer_id, phone=m.to_phone, reason=CallbackReason.outbox_failed, due_at=utcnow(),
                                outcome=f"WhatsApp {m.template} not delivered after {m.attempts} tries: {m.last_error}"[:300]))
            log.error("outbox %s failed permanently", m.id)
        else:
            m.next_attempt_at = utcnow() + backoff(m.attempts)
    await db.commit()
    return True


async def send_outbox() -> int:
    wa = ai.get_whatsapp()
    n = 0
    async with SessionLocal() as db:
        while n < BATCH and await send_one(db, wa):
            n += 1
    return n
