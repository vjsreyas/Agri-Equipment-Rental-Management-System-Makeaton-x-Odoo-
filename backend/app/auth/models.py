import uuid

from datetime import datetime

from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import E, Entity
from app.core.enums import Role


class StaffUser(Entity):
    __tablename__ = "staff_user"
    name: Mapped[str]
    phone: Mapped[str] = mapped_column(unique=True)
    email: Mapped[str | None] = mapped_column(unique=True)
    role: Mapped[Role] = mapped_column(E(Role))
    password_hash: Mapped[str | None]
    pin_hash: Mapped[str | None]
    resource_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("resource.id"), unique=True)
    language: Mapped[str] = mapped_column(default="en", server_default="en")
    active: Mapped[bool] = mapped_column(default=True, server_default="true")
    failed_logins: Mapped[int] = mapped_column(default=0, server_default="0")
    locked_until: Mapped[datetime | None]
    must_change_password: Mapped[bool] = mapped_column(default=False, server_default="false")


class AuthSession(Entity):
    'One signed-in device. The refresh token is rotated on every use; replaying an old one kills the session.'
    __tablename__ = "auth_session"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("staff_user.id"), index=True)
    refresh_hash: Mapped[str]
    prev_refresh_hash: Mapped[str | None]
    prev_valid_until: Mapped[datetime | None]
    expires_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]
    last_used_at: Mapped[datetime | None]
    ip: Mapped[str | None]
    user_agent: Mapped[str | None]
