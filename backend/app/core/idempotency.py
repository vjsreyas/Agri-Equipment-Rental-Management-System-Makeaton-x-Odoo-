"""Idempotency-Key middleware for POST/PUT/PATCH/DELETE: reserve key -> run -> store response -> replay on retry."""
import hashlib
import json

from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError

from app.core.db import SessionLocal
from app.core.enums import ErrorCode
from app.core.errors import body as err_body
from app.core.models import IdempotencyKey

WRITE = {"POST", "PUT", "PATCH", "DELETE"}


async def _send_json(send, status: int, payload, extra: list | None = None):
    raw = json.dumps(payload).encode()
    headers = [(b"content-type", b"application/json"), (b"content-length", str(len(raw)).encode())] + (extra or [])
    await send({"type": "http.response.start", "status": status, "headers": headers})
    await send({"type": "http.response.body", "body": raw})


class IdempotencyMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] not in WRITE:
            return await self.app(scope, receive, send)
        key = dict(scope["headers"]).get(b"idempotency-key")
        if not key:
            return await self.app(scope, receive, send)
        key = key.decode()[:200]
        chunks, more = [], True
        while more:
            msg = await receive()
            chunks.append(msg.get("body", b""))
            more = msg.get("more_body", False)
        raw_body = b"".join(chunks)
        route = f"{scope['method']} {scope['path']}"
        auth = dict(scope["headers"]).get(b"authorization", b"")
        req_hash = hashlib.sha256(route.encode() + b"\0" + auth + b"\0" + raw_body).hexdigest()

        async with SessionLocal() as db:
            db.add(IdempotencyKey(key=key, route=route, request_hash=req_hash))
            try:
                await db.commit()
            except IntegrityError:
                await db.rollback()
                row = (await db.execute(select(IdempotencyKey).where(IdempotencyKey.key == key))).scalar_one()
                if row.request_hash != req_hash:
                    return await _send_json(send, 409, err_body(ErrorCode.IDEMPOTENCY_CONFLICT,
                                            "This Idempotency-Key was used for a different request. Generate a new key."))
                if row.status_code is None:
                    return await _send_json(send, 409, err_body(ErrorCode.IDEMPOTENCY_IN_PROGRESS,
                                            "The original request is still running. Retry in a moment."))
                return await _send_json(send, int(row.status_code), row.response_body,
                                        [(b"idempotent-replayed", b"true")])

        replayed = False

        async def recv():
            nonlocal replayed
            if not replayed:
                replayed = True
                return {"type": "http.request", "body": raw_body, "more_body": False}
            return await receive()

        status, out = 500, []

        async def snd(msg):
            nonlocal status
            if msg["type"] == "http.response.start":
                status = msg["status"]
            elif msg["type"] == "http.response.body":
                out.append(msg.get("body", b""))
            await send(msg)

        try:
            await self.app(scope, recv, snd)
        finally:
            async with SessionLocal() as db:
                if status >= 500:
                    await db.execute(delete(IdempotencyKey).where(IdempotencyKey.key == key))
                else:
                    data = b"".join(out)
                    try:
                        payload = json.loads(data) if data else None
                    except ValueError:
                        payload = {"raw": data.decode(errors="replace")}
                    await db.execute(update(IdempotencyKey).where(IdempotencyKey.key == key).values(
                        status_code=status, response_body=payload, response_hash=hashlib.sha256(data).hexdigest()))
                await db.commit()
