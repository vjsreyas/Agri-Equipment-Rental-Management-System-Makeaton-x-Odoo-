"""Integration health: last success / last error per external service, written by the worker and read by the status panel."""
from contextlib import asynccontextmanager

from app.config import service as cfg
from app.core.db import SessionLocal
from app.core.timeutil import utcnow

NAMES = ("whatsapp", "stt", "llm", "storage")


async def record(name: str, ok: bool, error: str | None = None) -> None:
    try:
        async with SessionLocal() as db:
            cur = (await cfg.get_all(db)).get(f"integration.{name}") or {}
            now = utcnow().isoformat()
            cur = {**cur, "last_success_at": now} if ok else {**cur, "last_error_at": now, "last_error": (error or "")[:300]}
            await cfg.put(db, f"integration.{name}", cur)
            await db.commit()
    except Exception:  # noqa: BLE001  (health tracking must never break the work it observes)
        pass


@asynccontextmanager
async def tracked(name: str):
    try:
        yield
    except Exception as e:  # noqa: BLE001
        await record(name, False, str(e))
        raise
    else:
        await record(name, True)
