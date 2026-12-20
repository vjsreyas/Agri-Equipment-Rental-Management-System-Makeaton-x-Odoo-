import hashlib
import re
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
                   P.jobs_read, P.tools_manage, P.fleet_read, P.payments_record, P.khata_read, P.invoices_manage, P.feedback_manage],
    Role.mechanic: [P.tools_manage, P.maintenance_manage, P.fleet_read, P.board_read],
    Role.operator: [P.op_jobs],
}


def hash_secret(raw: str) -> str:
    return bcrypt.hashpw(raw.encode(), bcrypt.gensalt(rounds=10)).decode()


def verify_secret(raw: str, hashed: str | None) -> bool:
    return bool(hashed) and bcrypt.checkpw(raw.encode(), hashed.encode())


def token_ttl(kind: str) -> timedelta:
    if kind == "refresh":
        return timedelta(days=settings.refresh_token_days)
    if kind == "stream":
        return timedelta(seconds=60)
    return timedelta(minutes=settings.access_token_minutes)


def make_token(user_id: uuid.UUID, role: Role, kind: str, sid: uuid.UUID | None = None, jti: str | None = None) -> tuple[str, int]:
    ttl = token_ttl(kind)
    now = utcnow()
    payload = {"sub": str(user_id), "role": role.value, "typ": kind, "iat": now, "exp": now + ttl, "jti": jti or uuid.uuid4().hex}
    if sid:
        payload["sid"] = str(sid)
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256"), int(ttl.total_seconds())


def jti_hash(jti: str) -> str:
    return hashlib.sha256(jti.encode()).hexdigest()


def decode_token(token: str, kind: str) -> dict:
    try:
        data = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError as e:
        raise AppError(ErrorCode.UNAUTHORIZED, "Session expired or invalid. Sign in again.") from e
    if data.get("typ") != kind:
        raise AppError(ErrorCode.UNAUTHORIZED, "Wrong token type.")
    return data


_bearer = HTTPBearer(auto_error=False)


async def _user_for(db: AsyncSession, data: dict):
    from app.auth.models import AuthSession, StaffUser
    user = await db.get(StaffUser, uuid.UUID(data["sub"]))
    if not user or not user.active:
        raise AppError(ErrorCode.UNAUTHORIZED, "Account disabled. Ask the owner.")
    sid = data.get("sid")
    if sid:
        sess = await db.get(AuthSession, uuid.UUID(sid))
        if not sess or sess.revoked_at is not None or sess.user_id != user.id:
            raise AppError(ErrorCode.UNAUTHORIZED, "Session ended. Sign in again.")
    return user


async def current_user(creds: HTTPAuthorizationCredentials | None = Depends(_bearer), db: AsyncSession = Depends(get_db)):
    if not creds:
        raise AppError(ErrorCode.UNAUTHORIZED, "Sign in first (Authorization: Bearer <access_token>).")
    return await _user_for(db, decode_token(creds.credentials, "access"))


async def stream_user(ticket: str | None = Query(None, include_in_schema=False), creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
                      db: AsyncSession = Depends(get_db)):
    """SSE auth: a 60 s stream ticket (never the long-lived access token in a URL) or the Bearer header."""
    if creds:
        return await _user_for(db, decode_token(creds.credentials, "access"))
    if not ticket:
        raise AppError(ErrorCode.UNAUTHORIZED, "Sign in first (stream ticket or Bearer header).")
    return await _user_for(db, decode_token(ticket, "stream"))


def require(*roles: Role):
    allowed = set(roles) | {Role.owner}

    async def dep(user=Depends(current_user)):
        if user.role not in allowed:
            raise AppError(ErrorCode.FORBIDDEN, f"Your role ({user.role}) cannot do this. Ask the owner or a manager.")
        return user
    return dep


STAFF = (Role.manager,)
ANY_STAFF = (Role.manager, Role.mechanic, Role.operator)


class RateLimiter:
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
refresh_limiter = RateLimiter(limit=60, window_s=60)


WEAK_SECRETS = {"password", "password1", "password123", "123456", "12345678", "123456789", "1234567890", "qwerty", "qwerty123",
                "owner123", "manager123", "mechanic123", "admin123", "welcome123", "dharti123", "letmein", "iloveyou", "abc12345"}


def password_problem(pw: str, identity: str = "") -> str | None:
    """Return why a staff password is too weak, or None when it is acceptable."""
    if len(pw) < 10:
        return "Use at least 10 characters."
    if len(pw) > 128:
        return "Use at most 128 characters."
    low = pw.lower()
    if low in WEAK_SECRETS or re.fullmatch(r"(.)\1+", pw):
        return "That password is too common. Pick something harder to guess."
    if not (re.search(r"[A-Za-z]", pw) and re.search(r"\d|[^A-Za-z0-9]", pw)):
        return "Mix letters with at least one number or symbol."
    ident = identity.split("@")[0].lower()
    if len(ident) >= 4 and ident in low:
        return "Do not put your username or email in the password."
    return None


def pin_problem(pin: str) -> str | None:
    if not re.fullmatch(r"\d{4,6}", pin):
        return "The PIN must be 4 to 6 digits."
    if len(set(pin)) == 1 or pin in "0123456789" or pin in "9876543210":
        return "That PIN is too easy to guess (like 1234 or 0000)."
    return None
