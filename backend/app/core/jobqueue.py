from datetime import datetime

from sqlalchemy.dialects.postgresql import insert

from app.core.models import JobQueue


async def enqueue(db, kind: str, payload: dict, run_at: datetime | None = None, dedupe_key: str | None = None):
    values = {"kind": kind, "payload": payload, "dedupe_key": dedupe_key}
    if run_at:
        values["run_at"] = run_at
    await db.execute(insert(JobQueue).values(**values).on_conflict_do_nothing(index_elements=["dedupe_key"]))
