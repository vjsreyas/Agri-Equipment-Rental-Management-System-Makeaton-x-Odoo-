import base64
import hashlib
import hmac
import json

from app.core.config import settings
from app.core.enums import ErrorCode
from app.core.errors import AppError


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")


def sign(payload: dict) -> str:
    body = _b64(json.dumps(payload, separators=(",", ":")).encode())
    mac = _b64(hmac.new(settings.public_link_secret.encode(), body.encode(), hashlib.sha256).digest()[:16])
    return f"{body}.{mac}"


def verify(token: str) -> dict:
    try:
        body, mac = token.split(".")
        good = _b64(hmac.new(settings.public_link_secret.encode(), body.encode(), hashlib.sha256).digest()[:16])
        if not hmac.compare_digest(mac, good):
            raise ValueError
        return json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
    except Exception as e:  # noqa: BLE001
        raise AppError(ErrorCode.NOT_FOUND, "This link is invalid or has expired. Ask for a new one.") from e


def public_url(path: str, payload: dict) -> str:
    if settings.public_web_url:
        return f"{settings.public_web_url.rstrip('/')}/p/{path}/{sign(payload)}"
    return f"{settings.public_base_url}/api/v1/p/{path}/{sign(payload)}"
