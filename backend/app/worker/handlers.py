import uuid

from app.intake import service as intake
from app.scheduling import followups
from app.scheduling.service import promote_waitlist
from app.tools import service as tools


async def h_promote_waitlist(db, payload: dict) -> None:
    await promote_waitlist(db, uuid.UUID(payload["service_id"]))


async def h_process_inbound(db, payload: dict) -> None:
    await intake.process_inbound(db, uuid.UUID(payload["event_id"]))


async def h_straw_reaper_prompt(db, payload: dict) -> None:
    await followups.straw_reaper_prompt(db, uuid.UUID(payload["job_id"]))


async def h_tool_overdue_scan(db, payload: dict) -> None:
    await tools.overdue_scan(db)


async def h_dues_reminders(db, payload: dict) -> None:
    await followups.dues_reminders(db)


async def h_service_due_scan(db, payload: dict) -> None:
    await followups.service_due_scan(db)


async def h_feedback_request(db, payload: dict) -> None:
    from app.feedback.service import send_request
    await send_request(db, uuid.UUID(payload["job_id"]))


async def f_process_inbound(db, payload: dict, error: str) -> None:
    await intake.mark_event_failed(db, uuid.UUID(payload["event_id"]), error)


async def h_feedback_request(db, payload: dict) -> None:
    from app.feedback import service as feedback
    await feedback.send_request(db, uuid.UUID(payload["job_id"]))


HANDLERS = {
    "feedback_request": h_feedback_request,
    "promote_waitlist": h_promote_waitlist,
    "process_inbound": h_process_inbound,
    "straw_reaper_prompt": h_straw_reaper_prompt,
    "tool_overdue_scan": h_tool_overdue_scan,
    "dues_reminders": h_dues_reminders,
    "service_due_scan": h_service_due_scan,
    "feedback_request": h_feedback_request,
}
ON_FINAL_FAILURE = {
    "process_inbound": f_process_inbound,
}
