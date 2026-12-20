from uuid import UUID

from app.core.common import ID_OPERATOR, ID_USER
from app.core.enums import Permission, Role
from app.core.schema import F, O, Schema, ex

ME = {"id": ID_USER, "name": "Meena Sharma", "phone": "+919000000002", "email": "manager@dharti.local", "role": "manager",
      "permissions": ["inbox.manage", "bookings.manage", "queue.override"], "resource_id": None, "language": "en"}


class LoginIn(Schema):
    model_config = ex({"username": "manager@example.com", "password": "correct-horse-battery"})
    username: str = F("Email or phone of a staff user.")
    password: str = F("Password.")


class OperatorLoginIn(Schema):
    model_config = ex({"phone": "+919000000101", "pin": "4821"})
    phone: str = F("Operator phone (E.164).")
    pin: str = F("4-digit PIN.", min_length=4, max_length=6)


class RefreshIn(Schema):
    model_config = ex({"refresh_token": "eyJhbGciOiJIUzI1NiJ9.refresh"})
    refresh_token: str | None = O("Refresh token from login. Browsers send none: the HttpOnly session cookie is used instead.")


class MeOut(Schema):
    model_config = ex(ME)
    id: UUID = F("Staff user id.")
    name: str = F("Display name.")
    phone: str = F("Phone (E.164).")
    email: str | None = O("Email, if any.")
    role: Role = F("Role; drives which screens the UI shows.")
    permissions: list[Permission] = F("Effective permissions for UI gating (API enforces them too).")
    resource_id: UUID | None = O("Operator resource id (operators only).")
    language: str = F("Preferred UI language: 'en' or 'hi'.")
    must_change_password: bool = O("True while the account still uses a weak or default password; the UI forces a change.", False)


class ChangePasswordIn(Schema):
    model_config = ex({"current_password": "old secret", "new_password": "a-much-longer-new-one-7"})
    current_password: str = F("Current password (operators: current PIN).")
    new_password: str = F("New password, at least 10 characters mixing letters and a digit or symbol (operators: 4-6 digit PIN).", max_length=128)


class StreamTicketOut(Schema):
    model_config = ex({"ticket": "eyJhbGciOiJIUzI1NiJ9.stream", "expires_in": 60})
    ticket: str = F("Single-purpose token valid for 60 seconds, passed as ?ticket= to /stream (never put the access token in a URL).")
    expires_in: int = F("Seconds until the ticket expires.")


class TokenOut(Schema):
    model_config = ex({"access_token": "eyJhbGciOiJIUzI1NiJ9.access", "refresh_token": "eyJhbGciOiJIUzI1NiJ9.refresh",
                       "token_type": "bearer", "expires_in": 900, "user": ME})
    access_token: str = F("Short-lived JWT for the Authorization: Bearer header.")
    refresh_token: str = F("Long-lived JWT for POST /auth/refresh.")
    token_type: str = F("Always 'bearer'.")
    expires_in: int = F("Access token lifetime in seconds.")
    user: MeOut = F("The signed-in user.")


class UserOut(Schema):
    model_config = ex({"id": ID_USER, "name": "Suresh Yadav", "phone": "+919000000101", "email": None, "role": "operator",
                       "resource_id": ID_OPERATOR, "language": "hi", "active": True})
    id: UUID = F("User id.")
    name: str = F("Display name.")
    phone: str = F("Phone (E.164), unique.")
    email: str | None = O("Email, unique if set.")
    role: Role = F("Role.")
    resource_id: UUID | None = O("Linked operator resource (operators only).")
    language: str = F("UI language.")
    active: bool = F("Inactive users cannot sign in.")


class UserIn(Schema):
    model_config = ex({"name": "Suresh Yadav", "phone": "+919000000111", "role": "operator", "pin": "4821",
                       "resource_id": ID_OPERATOR, "language": "hi"})
    name: str = F("Display name.")
    phone: str = F("Phone (E.164).")
    email: str | None = O("Email (staff).")
    role: Role = F("Role.")
    password: str | None = O("Password (owner/manager/mechanic).", min_length=6)
    pin: str | None = O("4-6 digit PIN (operators).", min_length=4, max_length=6)
    resource_id: UUID | None = O("Operator resource to link (operators).")
    language: str = O("UI language.", "en")


class UserPatch(Schema):
    model_config = ex({"active": False})
    name: str | None = O("New display name.")
    role: Role | None = O("New role.")
    password: str | None = O("New password.", min_length=6)
    pin: str | None = O("New PIN.", min_length=4, max_length=6)
    language: str | None = O("UI language.")
    active: bool | None = O("Enable/disable sign-in.")
