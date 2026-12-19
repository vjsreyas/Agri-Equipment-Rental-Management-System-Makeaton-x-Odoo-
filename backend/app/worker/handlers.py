import uuid

from app.intake import service as intake
from app.scheduling.service import promote_waitlist


async def h_promote_waitlist(db, payload: dict) -> None:
    await promote_waitlist(db, uuid.UUID(payload["service_id"]))


async def h_process_inbound(db, payload: dict) -> None:
    await intake.process_inbound(db, uuid.UUID(payload["event_id"]))


async def f_process_inbound(db, payload: dict, error: str) -> None:
    """Called once when a job exhausts its attempts: the event shows as Unhandled in the inbox."""
    await intake.mark_event_failed(db, uuid.UUID(payload["event_id"]), error)


HANDLERS = {
    "promote_waitlist": h_promote_waitlist,
    "process_inbound": h_process_inbound,
}
ON_FINAL_FAILURE = {
    "process_inbound": f_process_inbound,
}
