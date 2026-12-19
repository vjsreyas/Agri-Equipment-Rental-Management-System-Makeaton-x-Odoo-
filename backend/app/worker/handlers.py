import uuid

from app.scheduling.service import promote_waitlist


async def h_promote_waitlist(db, payload: dict) -> None:
    await promote_waitlist(db, uuid.UUID(payload["service_id"]))


HANDLERS = {
    "promote_waitlist": h_promote_waitlist,
}
