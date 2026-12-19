import base64
import json
from typing import Any

from sqlalchemy import Select, and_, or_

from app.core.enums import ErrorCode
from app.core.errors import AppError


def encode(*values: Any) -> str:
    return base64.urlsafe_b64encode(json.dumps([str(v) for v in values]).encode()).decode().rstrip("=")


def decode(cursor: str) -> list[str]:
    try:
        return json.loads(base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)))
    except Exception as e:  # noqa: BLE001
        raise AppError(ErrorCode.VALIDATION_FAILED, "Invalid cursor; restart from the first page.") from e


async def paginate(db, stmt: Select, sort_col, id_col, cursor: str | None, limit: int, desc: bool = False, cast=None):
    """Keyset pagination on (sort_col, id) over a select of ORM entities. Returns (items, next_cursor)."""
    if cursor:
        sv, iv = decode(cursor)
        sv = cast(sv) if cast else sv
        if desc:
            stmt = stmt.where(or_(sort_col < sv, and_(sort_col == sv, id_col < iv)))
        else:
            stmt = stmt.where(or_(sort_col > sv, and_(sort_col == sv, id_col > iv)))
    order = (sort_col.desc(), id_col.desc()) if desc else (sort_col.asc(), id_col.asc())
    items = list((await db.execute(stmt.order_by(*order).limit(limit + 1))).scalars().unique().all())
    nxt = None
    if len(items) > limit:
        items = items[:limit]
        last = items[-1]
        v = getattr(last, sort_col.key)
        nxt = encode(v.isoformat() if hasattr(v, "isoformat") else v, last.id)
    return items, nxt
