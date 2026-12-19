"""SSE hub: one LISTEN connection per API process, fan-out to subscribers by channel."""
import asyncio
import json
import logging

import asyncpg

from app.audit.service import EVENT_CHANNEL
from app.core.config import settings

log = logging.getLogger("app.sse")


class Hub:
    def __init__(self):
        self.subs: set[tuple[asyncio.Queue, frozenset]] = set()
        self.conn = None
        self.lock = asyncio.Lock()

    async def ensure(self):
        async with self.lock:
            if self.conn is not None and not self.conn.is_closed():
                return
            self.conn = await asyncpg.connect(settings.database_url.replace("+asyncpg", ""))
            await self.conn.add_listener(EVENT_CHANNEL, self._on)

    def _on(self, _conn, _pid, _channel, payload: str):
        try:
            msg = json.loads(payload)
        except ValueError:
            return
        for q, chans in list(self.subs):
            if msg.get("channel") in chans and not q.full():
                q.put_nowait(msg)

    async def close(self):
        if self.conn is not None:
            await self.conn.close()


hub = Hub()


async def stream(channels: frozenset[str]):
    await hub.ensure()
    q: asyncio.Queue = asyncio.Queue(maxsize=1000)
    sub = (q, channels)
    hub.subs.add(sub)
    try:
        yield "retry: 3000\n\n"
        while True:
            try:
                msg = await asyncio.wait_for(q.get(), 15)
            except TimeoutError:
                yield ": keepalive\n\n"
                continue
            data = {k: msg.get(k) for k in ("channel", "type", "entity", "id", "data")}
            yield f"event: {msg['channel']}\ndata: {json.dumps(data, default=str)}\n\n"
    finally:
        hub.subs.discard(sub)
