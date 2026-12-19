"""Typed settings stored in `setting` (key -> JSONB). Defaults apply when a key is missing."""
from typing import Any

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.config.models import Setting

DEFAULTS: dict[str, Any] = {
    "working_hours_start": "07:00",
    "working_hours_end": "19:00",
    "timezone": "Asia/Kolkata",
    "holidays": [],
    "depot_lat": 22.7533,
    "depot_lng": 75.8937,
    "road_factor": 1.3,
    "avg_speed_kmph": 20.0,
    "slot_step_minutes": 15,
    "confidence_threshold": 0.75,
    "overdue_service_policy": "warn",
    "downtime_default_billable": False,
    "tax_rate_pct": 0.0,
    "upi_id": "dhartiagri@upi",
    "surge": {"enabled": False, "trigger_note": "100 mm rain advisory", "toggled_at": None, "toggled_by": None},
}


async def get_all(db) -> dict[str, Any]:
    rows = (await db.execute(select(Setting))).scalars().all()
    out = dict(DEFAULTS)
    out.update({r.key: r.value for r in rows})
    return out


async def put(db, key: str, value: Any) -> None:
    stmt = insert(Setting).values(key=key, value=value)
    await db.execute(stmt.on_conflict_do_update(index_elements=["key"], set_={"value": stmt.excluded.value}))
