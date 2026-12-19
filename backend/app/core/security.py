import time
import uuid
from collections import defaultdict, deque
from datetime import timedelta

import bcrypt
import jwt
from fastapi import Depends, Query, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.db import get_db
from app.core.enums import ErrorCode, Permission, Role
from app.core.errors import AppError
from app.core.timeutil import utcnow

P = Permission
ROLE_PERMISSIONS: dict[Role, list[Permission]] = {
    Role.owner: list(Permission),
    Role.manager: [P.inbox_manage, P.farmers_manage, P.bookings_manage, P.queue_override, P.surge_toggle, P.board_read,
                   P.jobs_read, P.tools_manage, P.fleet_read, P.payments_record, P.khata_read, P.invoices_manage],
    Role.mechanic: [P.tools_manage, P.maintenance_manage, P.fleet_read, P.board_read],
    Role.operator: [P.op_jobs],
}


def hash_secret(raw: str) -> str:
    return bcrypt.hashpw(raw.encode(), bcrypt.gensalt(rounds=10)).decode()


def verify_secret(raw: str, hashed: str | None) -> bool:
    return bool(hashed) and bcrypt.checkpw(raw.encode(), hashed.encode())


def make_token(user_id: uuid.UUID, role: Role, kind: str) -> tuple[str, int]:
    ttl = timedelta(minutes=settings.access_token_minutes) if kind == "access" else timedelta(days=settings.refresh_token_days)
    now = utcnow()
    payload = {"sub": str(user_id), "role": role.value, "typ": kind, "iat": now, "exp": now + ttl, "jti": uuid.uuid4().hex}
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256"), int(ttl.total_seconds())


def decode_token(token: str, kind: str) -> dict:
    try:
        data = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError as e:
        raise AppError(ErrorCode.UNAUTHORIZED, "Session expired or invalid. Sign in again.") from e
    if data.get("typ") != kind:
        raise AppError(ErrorCode.UNAUTHORIZED, "Wrong token type.")
    return data


_bearer = HTTPBearer(auto_error=False)


async def current_user(creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
                       access_token: str | None = Query(None, include_in_schema=False),
                       db: AsyncSession = Depends(get_db)):
    from app.auth.models import StaffUser
    token = creds.credentials if creds else access_token  # query param only for EventSource (SSE)
    if not token:
        raise AppError(ErrorCode.UNAUTHORIZED, "Sign in first (Authorization: Bearer <access_token>).")
    data = decode_token(token, "access")
    user = await db.get(StaffUser, uuid.UUID(data["sub"]))
    if not user or not user.active:
        raise AppError(ErrorCode.UNAUTHORIZED, "Account disabled. Ask the owner.")
    return user


def require(*roles: Role):
    """Role dependency. Owner is always allowed."""
    allowed = set(roles) | {Role.owner}

    async def dep(user=Depends(current_user)):
        if user.role not in allowed:
            raise AppError(ErrorCode.FORBIDDEN, f"Your role ({user.role}) cannot do this. Ask the owner or a manager.")
        return user
    return dep


STAFF = (Role.manager,)
ANY_STAFF = (Role.manager, Role.mechanic, Role.operator)


class RateLimiter:
    """In-memory sliding window (per API process) for login attempts."""

    def __init__(self, limit: int = 5, window_s: int = 60):
        self.limit, self.window, self.hits = limit, window_s, defaultdict(deque)

    def check(self, request: Request, key: str) -> None:
        k = f"{request.client.host if request.client else '-'}:{key}"
        q, now = self.hits[k], time.monotonic()
        while q and now - q[0] > self.window:
            q.popleft()
        if len(q) >= self.limit:
            raise AppError(ErrorCode.RATE_LIMITED, "Too many attempts. Wait a minute and try again.",
                           {"retry_after_s": int(self.window - (now - q[0])) + 1})
        q.append(now)


login_limiter = RateLimiter()
