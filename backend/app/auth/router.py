import uuid
from datetime import timedelta

import jwt
from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import delete, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit.service import emit
from app.auth.models import AuthSession, StaffUser
from app.auth.schemas import (ChangePasswordIn, LoginIn, MeOut, OperatorLoginIn, RefreshIn, StreamTicketOut, TokenOut, UserIn, UserOut,
                              UserPatch)
from app.core.common import OkOut
from app.core.config import settings
from app.core.db import get_db
from app.core.enums import ErrorCode, Role
from app.core.errors import AppError, not_found
from app.core.schema import Page
from app.core.timeutil import utcnow
from app.core.security import (ROLE_PERMISSIONS, current_user, decode_token, hash_secret, jti_hash, login_limiter, make_token,
                               password_problem, pin_problem, refresh_limiter, require, token_ttl, verify_secret)

router = APIRouter(tags=["auth"])

COOKIE = "dharti_rt_"
GRACE = timedelta(seconds=30)
DUMMY_HASH = hash_secret("not-a-real-password")


def me_of(u: StaffUser) -> MeOut:
    return MeOut(id=u.id, name=u.name, phone=u.phone, email=u.email, role=u.role, permissions=ROLE_PERMISSIONS[u.role],
                 resource_id=u.resource_id, language=u.language, must_change_password=bool(u.must_change_password))


def _realm(role: Role | str) -> str:
    return "operator" if str(getattr(role, "value", role)) == "operator" else "staff"


def _cookie_mode(request: Request) -> bool:
    return request.headers.get("x-auth-mode") == "cookie"


def _secure(request: Request) -> bool:
    return settings.cookie_secure if settings.cookie_secure is not None else request.url.scheme == "https"


def _set_cookie(request: Request, response: Response, realm: str, refresh: str) -> None:
    response.set_cookie(COOKIE + realm, refresh, max_age=int(token_ttl("refresh").total_seconds()), httponly=True, samesite="strict",
                        secure=_secure(request), path="/api/v1/auth")


def _clear_cookies(response: Response) -> None:
    for realm in ("staff", "operator"):
        response.delete_cookie(COOKIE + realm, path="/api/v1/auth")


def _ua(request: Request) -> str | None:
    return (request.headers.get("user-agent") or "")[:200] or None


async def start_session(db: AsyncSession, request: Request, response: Response, u: StaffUser) -> TokenOut:
    'Create a device session and return tokens. In cookie mode the refresh token only ever travels in an HttpOnly cookie.'
    now = utcnow()
    await db.execute(delete(AuthSession).where(AuthSession.expires_at < now - timedelta(days=30)))
    sid, jti = uuid.uuid4(), uuid.uuid4().hex
    db.add(AuthSession(id=sid, user_id=u.id, refresh_hash=jti_hash(jti), expires_at=now + token_ttl("refresh"), last_used_at=now,
                       ip=request.client.host if request.client else None, user_agent=_ua(request)))
    await db.flush()
    access, ttl = make_token(u.id, u.role, "access", sid)
    refresh, _ = make_token(u.id, u.role, "refresh", sid, jti)
    if _cookie_mode(request):
        _set_cookie(request, response, _realm(u.role), refresh)
        refresh = ""
    return TokenOut(access_token=access, refresh_token=refresh, token_type="bearer", expires_in=ttl, user=me_of(u))


BAD = "Wrong username or password."


def _locked(u: StaffUser) -> None:
    now = utcnow()
    if u.locked_until and u.locked_until > now:
        raise AppError(ErrorCode.RATE_LIMITED, "This account is locked after too many wrong attempts. Try again later or ask the owner.",
                       {"retry_after_s": int((u.locked_until - now).total_seconds()) + 1})


async def _failed(db, u: StaffUser, msg: str) -> None:
    u.failed_logins += 1
    locked = u.failed_logins >= settings.lockout_max_fails
    if locked:
        u.locked_until, u.failed_logins = utcnow() + timedelta(minutes=settings.lockout_minutes), 0
        await emit(db, None, "auth.locked", "staff_user", u.id, data={"minutes": settings.lockout_minutes})
    await db.commit()
    if locked:
        raise AppError(ErrorCode.RATE_LIMITED, f"Too many wrong attempts. Account locked for {settings.lockout_minutes} minutes.",
                       {"retry_after_s": settings.lockout_minutes * 60})
    raise AppError(ErrorCode.UNAUTHORIZED, msg)


async def _ok(db, u: StaffUser) -> None:
    if u.failed_logins or u.locked_until:
        u.failed_logins, u.locked_until = 0, None


@router.post("/auth/login", response_model=TokenOut, summary="Staff login (email/phone + password)")
async def login(body: LoginIn, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    login_limiter.check(request, body.username)
    u = (await db.execute(select(StaffUser).where(or_(StaffUser.email == body.username, StaffUser.phone == body.username)))).scalar_one_or_none()
    if not u or not u.active:
        verify_secret(body.password, DUMMY_HASH)  # same work as a real check, so timing does not reveal which accounts exist
        raise AppError(ErrorCode.UNAUTHORIZED, BAD)
    _locked(u)
    if not verify_secret(body.password, u.password_hash):
        await _failed(db, u, BAD)
    await _ok(db, u)
    out = await start_session(db, request, response, u)
    await emit(db, u, "auth.login", "staff_user", u.id)
    await db.commit()
    return out


@router.post("/auth/operator-login", response_model=TokenOut, summary="Operator login (phone + PIN)")
async def operator_login(body: OperatorLoginIn, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    login_limiter.check(request, body.phone)
    u = (await db.execute(select(StaffUser).where(StaffUser.phone == body.phone, StaffUser.role == Role.operator))).scalar_one_or_none()
    if not u or not u.active:
        verify_secret(body.pin, DUMMY_HASH)
        raise AppError(ErrorCode.UNAUTHORIZED, "Wrong phone or PIN.")
    _locked(u)
    if not verify_secret(body.pin, u.pin_hash):
        await _failed(db, u, "Wrong phone or PIN.")
    await _ok(db, u)
    out = await start_session(db, request, response, u)
    await emit(db, u, "auth.login", "staff_user", u.id)
    await db.commit()
    return out


def _refresh_token_of(request: Request, body: RefreshIn | None) -> tuple[str, bool]:
    realm = request.headers.get("x-auth-realm", "staff")
    cookie = request.cookies.get(COOKIE + ("operator" if realm == "operator" else "staff"))
    if body and body.refresh_token:
        return body.refresh_token, False
    if cookie:
        return cookie, True
    raise AppError(ErrorCode.UNAUTHORIZED, "Session expired or invalid. Sign in again.")


@router.post("/auth/refresh", response_model=TokenOut, summary="Exchange a refresh token (body or HttpOnly cookie) for new tokens")
async def refresh(request: Request, response: Response, body: RefreshIn | None = None, db: AsyncSession = Depends(get_db)):
    refresh_limiter.check(request, "refresh")
    token, from_cookie = _refresh_token_of(request, body)
    data = decode_token(token, "refresh")
    sid = data.get("sid")
    if not sid:
        raise AppError(ErrorCode.UNAUTHORIZED, "Session expired or invalid. Sign in again.")
    sess = (await db.execute(select(AuthSession).where(AuthSession.id == uuid.UUID(sid)).with_for_update())).scalar_one_or_none()
    now = utcnow()
    if not sess or sess.revoked_at or sess.expires_at < now or str(sess.user_id) != data["sub"]:
        raise AppError(ErrorCode.UNAUTHORIZED, "Session expired or invalid. Sign in again.")
    u = await db.get(StaffUser, sess.user_id)
    if not u or not u.active:
        raise AppError(ErrorCode.UNAUTHORIZED, "Account disabled. Ask the owner.")
    h = jti_hash(data["jti"])
    cookie_mode = from_cookie or _cookie_mode(request)
    if h != sess.refresh_hash:
        if cookie_mode and sess.prev_refresh_hash == h and sess.prev_valid_until and sess.prev_valid_until > now:
            access, ttl = make_token(u.id, u.role, "access", sess.id)  # parallel tab raced the rotation: no second rotation
            return TokenOut(access_token=access, refresh_token="", token_type="bearer", expires_in=ttl, user=me_of(u))
        sess.revoked_at = now
        await emit(db, u, "auth.refresh_reuse", "staff_user", u.id, reason="refresh token replayed; session revoked")
        await db.commit()
        _clear_cookies(response)
        raise AppError(ErrorCode.UNAUTHORIZED, "Session ended for your safety. Sign in again.")
    jti = uuid.uuid4().hex
    sess.prev_refresh_hash, sess.prev_valid_until = sess.refresh_hash, now + GRACE
    sess.refresh_hash, sess.last_used_at, sess.expires_at = jti_hash(jti), now, now + token_ttl("refresh")
    access, ttl = make_token(u.id, u.role, "access", sess.id)
    new_refresh, _ = make_token(u.id, u.role, "refresh", sess.id, jti)
    await db.commit()
    if cookie_mode:
        _set_cookie(request, response, _realm(u.role), new_refresh)
        new_refresh = ""
    return TokenOut(access_token=access, refresh_token=new_refresh, token_type="bearer", expires_in=ttl, user=me_of(u))


@router.post("/auth/logout", response_model=OkOut, summary="End this device's session and clear the cookie")
async def logout(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    sids: set[str] = set()
    auth = request.headers.get("authorization", "")
    cands = [auth[7:]] if auth.lower().startswith("bearer ") else []
    cands += [c for c in (request.cookies.get(COOKIE + "staff"), request.cookies.get(COOKIE + "operator")) if c]
    for t in cands:
        try:
            d = jwt.decode(t, settings.jwt_secret, algorithms=["HS256"], options={"verify_exp": False})
            if d.get("sid"):
                sids.add(d["sid"])
        except jwt.PyJWTError:
            continue
    for sid in sids:
        sess = await db.get(AuthSession, uuid.UUID(sid))
        if sess and not sess.revoked_at:
            sess.revoked_at = utcnow()
    await db.commit()
    _clear_cookies(response)
    return {"ok": True}


@router.post("/auth/logout-all", response_model=OkOut, summary="Sign out of every device")
async def logout_all(response: Response, db: AsyncSession = Depends(get_db), user: StaffUser = Depends(current_user)):
    await _revoke_all(db, user.id)
    await emit(db, user, "auth.logout_all", "staff_user", user.id)
    await db.commit()
    _clear_cookies(response)
    return {"ok": True}


async def _revoke_all(db, user_id) -> None:
    for sess in (await db.execute(select(AuthSession).where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None)))).scalars():
        sess.revoked_at = utcnow()


@router.post("/auth/change-password", response_model=TokenOut, summary="Change your password (operators: PIN); signs out other devices")
async def change_password(body: ChangePasswordIn, request: Request, response: Response, db: AsyncSession = Depends(get_db),
                          user: StaffUser = Depends(current_user)):
    login_limiter.check(request, f"chpw:{user.id}")
    op = user.role == Role.operator
    if not verify_secret(body.current_password, user.pin_hash if op else user.password_hash):
        raise AppError(ErrorCode.VALIDATION_FAILED, "The current password is wrong.", {"fields": [{"field": "current_password", "message": "wrong"}]})
    if body.new_password == body.current_password:
        raise AppError(ErrorCode.VALIDATION_FAILED, "Choose a different password from the current one.")
    why = pin_problem(body.new_password) if op else password_problem(body.new_password, user.email or user.phone)
    if why:
        raise AppError(ErrorCode.VALIDATION_FAILED, why, {"fields": [{"field": "new_password", "message": why}]})
    if op:
        user.pin_hash = hash_secret(body.new_password)
    else:
        user.password_hash = hash_secret(body.new_password)
    user.must_change_password = False
    await _revoke_all(db, user.id)
    await emit(db, user, "auth.password_changed", "staff_user", user.id)
    out = await start_session(db, request, response, user)
    await db.commit()
    return out


@router.post("/auth/stream-ticket", response_model=StreamTicketOut, summary="60 s ticket for the SSE stream (keeps the access token out of URLs)")
async def stream_ticket(user: StaffUser = Depends(current_user)):
    ticket, ttl = make_token(user.id, user.role, "stream")
    return StreamTicketOut(ticket=ticket, expires_in=ttl)


@router.get("/me", response_model=MeOut, summary="Current user, role and permissions")
async def me(user: StaffUser = Depends(current_user)):
    return me_of(user)


def _check_secrets(role: Role, password: str | None, pin: str | None, identity: str) -> None:
    why = (password and password_problem(password, identity)) or (pin and pin_problem(pin))
    if why:
        raise AppError(ErrorCode.VALIDATION_FAILED, why)


@router.get("/users", response_model=Page(UserOut), tags=["settings"], summary="List staff users")
async def list_users(role: Role | None = None, db: AsyncSession = Depends(get_db), _=Depends(require())):
    q = select(StaffUser).order_by(StaffUser.role, StaffUser.name)
    if role:
        q = q.where(StaffUser.role == role)
    return {"items": (await db.execute(q)).scalars().all(), "next_cursor": None}


@router.post("/users", response_model=UserOut, status_code=201, tags=["settings"], summary="Create a staff user")
async def create_user(body: UserIn, db: AsyncSession = Depends(get_db), actor=Depends(require())):
    if body.role == Role.operator and not (body.pin and body.resource_id):
        raise AppError(ErrorCode.VALIDATION_FAILED, "Operators need a PIN and a linked operator resource.")
    if body.role != Role.operator and not body.password:
        raise AppError(ErrorCode.VALIDATION_FAILED, "Staff users need a password.")
    _check_secrets(body.role, body.password, body.pin, body.email or body.phone)
    u = StaffUser(name=body.name, phone=body.phone, email=body.email, role=body.role, resource_id=body.resource_id,
                  language=body.language, password_hash=body.password and hash_secret(body.password),
                  pin_hash=body.pin and hash_secret(body.pin))
    db.add(u)
    try:
        await db.flush()
    except IntegrityError as e:
        raise AppError(ErrorCode.CONFLICT, "Phone, email or operator already linked to another user.") from e
    await emit(db, actor, "user.created", "staff_user", u.id, after={"role": u.role, "phone": u.phone})
    await db.commit()
    return u


@router.patch("/users/{user_id}", response_model=UserOut, tags=["settings"], summary="Update a staff user")
async def patch_user(user_id: uuid.UUID, body: UserPatch, db: AsyncSession = Depends(get_db), actor=Depends(require())):
    u = await db.get(StaffUser, user_id)
    if not u:
        raise not_found("User")
    before = {"role": u.role, "active": u.active}
    _check_secrets(u.role, body.password, body.pin, u.email or u.phone)
    changed = body.password is not None or body.pin is not None or body.active is False
    for k, v in body.model_dump(exclude_unset=True).items():
        if k == "password":
            u.password_hash = hash_secret(v)
        elif k == "pin":
            u.pin_hash = hash_secret(v)
        else:
            setattr(u, k, v)
    if changed:
        await _revoke_all(db, u.id)
    if body.password is not None:
        u.must_change_password = False
    await emit(db, actor, "user.updated", "staff_user", u.id, before=before, after={"role": u.role, "active": u.active})
    await db.commit()
    return u
