"""Worker: Postgres job_queue (FOR UPDATE SKIP LOCKED) + APScheduler for timed jobs.

The API and the worker only talk through rows (job_queue, outbox_message).
"""
import asyncio
import logging
import os
import socket
from datetime import timedelta

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy import select, update

from app import models_all  # noqa: F401
from app.core.db import SessionLocal
from app.core.enums import QueueJobState
from app.core.jobqueue import enqueue
from app.core.models import JobQueue
from app.core.timeutil import ist_today, utcnow
from app.notify.sender import send_outbox
from app.worker.handlers import HANDLERS, ON_FINAL_FAILURE

log = logging.getLogger("app.worker")
WORKER_ID = f"{socket.gethostname()}:{os.getpid()}"


async def run_one() -> bool:
    """Claim and run one due job. Handler effects and job completion commit in ONE transaction."""
    async with SessionLocal() as db:
        job = (await db.execute(select(JobQueue).where(JobQueue.state == QueueJobState.pending, JobQueue.run_at <= utcnow())
                                .order_by(JobQueue.run_at).limit(1).with_for_update(skip_locked=True))).scalar_one_or_none()
        if job is None:
            return False
        job_id, kind, payload, attempts, max_attempts = job.id, job.kind, dict(job.payload), job.attempts, job.max_attempts
        try:
            handler = HANDLERS[kind]
            job.locked_by, job.locked_at = WORKER_ID, utcnow()
            await handler(db, payload)
            job.state, job.attempts = QueueJobState.done, attempts + 1
            await db.commit()
        except Exception as e:  # noqa: BLE001
            await db.rollback()
            log.exception("job %s (%s) failed", job_id, kind)
            async with SessionLocal() as db2:
                n = attempts + 1
                await db2.execute(update(JobQueue).where(JobQueue.id == job_id).values(
                    attempts=n, last_error=str(e)[:500],
                    state=QueueJobState.failed if n >= max_attempts else QueueJobState.pending,
                    run_at=utcnow() + timedelta(seconds=2 ** n)))
                if n >= max_attempts and kind in ON_FINAL_FAILURE:
                    await ON_FINAL_FAILURE[kind](db2, payload, str(e))
                await db2.commit()
    return True


async def enqueue_scan(kind: str) -> None:
    async with SessionLocal() as db:
        await enqueue(db, kind, {}, dedupe_key=f"{kind}:{ist_today().isoformat()}:{utcnow().hour}")
        await db.commit()


async def loop(stop: asyncio.Event):
    while not stop.is_set():
        try:
            busy = await run_one()
        except Exception:  # noqa: BLE001
            log.exception("worker loop error")
            busy = False
        if not busy:
            await asyncio.sleep(1)


async def main():
    stop = asyncio.Event()
    scheduler = AsyncIOScheduler(timezone="Asia/Kolkata")
    scheduler.add_job(send_outbox, "interval", seconds=2, id="send_outbox", max_instances=1, coalesce=True)
    # Timed scans go through the same job_queue (retry cap, visible failed state); dedupe key = one per period.
    for kind, trigger in (("tool_overdue_scan", {"hour": 8, "minute": 0}), ("dues_reminders", {"hour": 10, "minute": 0}),
                          ("service_due_scan", {"minute": 5})):
        scheduler.add_job(enqueue_scan, "cron", args=[kind], id=kind, **trigger)
    scheduler.start()
    log.info("worker %s started", WORKER_ID)
    await loop(stop)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
