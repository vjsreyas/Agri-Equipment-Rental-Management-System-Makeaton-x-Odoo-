import uuid

from fastapi import APIRouter, Depends, Request
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit.service import emit
from app.auth.models import StaffUser
from app.auth.schemas import LoginIn, MeOut, OperatorLoginIn, RefreshIn, TokenOut, UserIn, UserOut, UserPatch
from datetime import timedelta

from app.core.config import settings
from app.core.db import get_db
from app.core.enums import ErrorCode, Role
from app.core.errors import AppError, not_found
from app.core.schema import Page
from app.core.timeutil import utcnow
from app.core.security import (ROLE_PERMISSIONS, current_user, decode_token, hash_secret, login_limiter, make_token,
                               require, verify_secret)

router = APIRouter(tags=["auth"])


def me_of(u: StaffUser) -> MeOut:
    return MeOut(id=u.id, name=u.name, phone=u.phone, email=u.email, role=u.role, permissions=ROLE_PERMISSIONS[u.role],
                 resource_id=u.resource_id, language=u.language)


def tokens(u: StaffUser) -> TokenOut:
    access, ttl = make_token(u.id, u.role, "access")
    refresh, _ = make_token(u.id, u.role, "refresh")
    return TokenOut(access_token=access, refresh_token=refresh, token_type="bearer", expires_in=ttl, user=me_of(u))


BAD = "Wrong username or password."


def _locked(u: StaffUser) -> None:
    now = utcnow()
    if u.locked_until and u.locked_until > now:
        raise AppError(ErrorCode.RATE_LIMITED, "This account is locked after too many wrong attempts. Try again later or ask the owner.",
                       {"retry_after_s": int((u.locked_until - now).total_seconds()) + 1})


async def _failed(db, u: StaffUser, msg: str) -> None:
    """Count the failure (committed even though we raise) and lock the account after N in a row."""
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
        await db.commit()


@router.post("/auth/login", response_model=TokenOut, summary="Staff login (email/phone + password)")
async def login(body: LoginIn, request: Request, db: AsyncSession = Depends(get_db)):
    login_limiter.check(request, body.username)
    u = (await db.execute(select(StaffUser).where(or_(StaffUser.email == body.username, StaffUser.phone == body.username)))).scalar_one_or_none()
    if not u or not u.active:
        raise AppError(ErrorCode.UNAUTHORIZED, BAD)
    _locked(u)
    if not verify_secret(body.password, u.password_hash):
        await _failed(db, u, BAD)
    await _ok(db, u)
    return tokens(u)


@router.post("/auth/operator-login", response_model=TokenOut, summary="Operator login (phone + PIN)")
async def operator_login(body: OperatorLoginIn, request: Request, db: AsyncSession = Depends(get_db)):
    login_limiter.check(request, body.phone)
    u = (await db.execute(select(StaffUser).where(StaffUser.phone == body.phone, StaffUser.role == Role.operator))).scalar_one_or_none()
    if not u or not u.active:
        raise AppError(ErrorCode.UNAUTHORIZED, "Wrong phone or PIN.")
    _locked(u)
    if not verify_secret(body.pin, u.pin_hash):
        await _failed(db, u, "Wrong phone or PIN.")
    await _ok(db, u)
    return tokens(u)


@router.post("/auth/refresh", response_model=TokenOut, summary="Exchange a refresh token for new tokens")
async def refresh(body: RefreshIn, db: AsyncSession = Depends(get_db)):
    data = decode_token(body.refresh_token, "refresh")
    u = await db.get(StaffUser, uuid.UUID(data["sub"]))
    if not u or not u.active:
        raise AppError(ErrorCode.UNAUTHORIZED, "Account disabled. Ask the owner.")
    return tokens(u)


@router.get("/me", response_model=MeOut, summary="Current user, role and permissions")
async def me(user: StaffUser = Depends(current_user)):
    return me_of(user)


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
    for k, v in body.model_dump(exclude_unset=True).items():
        if k == "password":
            u.password_hash = hash_secret(v)
        elif k == "pin":
            u.pin_hash = hash_secret(v)
        else:
            setattr(u, k, v)
    await emit(db, actor, "user.updated", "staff_user", u.id, before=before, after={"role": u.role, "active": u.active})
    await db.commit()
    return u
