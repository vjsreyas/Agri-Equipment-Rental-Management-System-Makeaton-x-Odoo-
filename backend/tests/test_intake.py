import hashlib
import hmac
import json
import uuid
from datetime import timedelta

import pytest
from sqlalchemy import select, text

from app import ai
from app.ai.fake import FakeWhatsApp
from app.core import storage
from app.core.config import settings
from app.core.enums import OutboxState
from app.core.timeutil import ist_today, utcnow
from app.farmers import service as farmers
from app.farmers.models import Farmer, FarmerGroup
from app.notify.models import OutboxMessage
from app.notify.sender import send_outbox
from app.scheduling.models import Service
from app.worker.__main__ import run_one
from tests import factories as fx

SECRET = "test-app-secret"
PHONE = "919826012345"


@pytest.fixture(autouse=True)
def _env(monkeypatch):
    monkeypatch.setattr(settings, "whatsapp_app_secret", SECRET)
    monkeypatch.setattr(settings, "ai_mode", "fake")
    stored = {}

    async def put_bytes(key, data, content_type):
        stored[key] = data
    monkeypatch.setattr(storage, "put_bytes", put_bytes)
    FakeWhatsApp.reset()
    return stored


def envelope(msg_id="wamid.1", kind="audio", phone=PHONE, body="", media="m1"):
    m = {"from": phone, "id": msg_id, "timestamp": str(int(utcnow().timestamp()) - 5), "type": kind}
    m.update({"audio": {"id": media, "mime_type": "audio/ogg"}} if kind == "audio" else {"text": {"body": body}})
    return {"object": "whatsapp_business_account", "entry": [{"id": "1", "changes": [{"field": "messages", "value": {
        "messaging_product": "whatsapp", "messages": [m]}}]}]}


def signed(payload, secret=SECRET):
    raw = json.dumps(payload).encode()
    return raw, {"X-Hub-Signature-256": "sha256=" + hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest(),
                 "Content-Type": "application/json"}


async def post_wa(client, payload):
    raw, h = signed(payload)
    return await client.post("/api/v1/webhooks/whatsapp", content=raw, headers=h)


async def drain():
    while await run_one():
        pass
    await send_outbox()


async def count(db, table):
    return (await db.execute(text(f"SELECT count(*) FROM {table}"))).scalar()


async def registered(db, v=None):
    'Farmers are onboarded on WhatsApp first (name + village), so most intake tests start from a registered number.'
    from app.farmers.models import Village
    v = v or (await db.execute(select(Village).where(Village.name == "Rampur"))).scalar_one_or_none() or await fx.village(db)
    f = Farmer(name="Ramu Patel", phone="+" + PHONE, village_id=v.id)
    db.add(f)
    await db.flush()
    return f


async def only_request(db):
    return (await db.execute(text("SELECT id FROM request"))).scalar_one()


async def test_at01_hindi_voice_note_becomes_request(owner_db, client, _env):
    db = owner_db
    mgr = await fx.user(db)
    await registered(db)
    await db.commit()
    FakeWhatsApp.media["m1"] = ("Rampur se bol raha hoon, 12 bigha soybean, kal seed drill chahiye.".encode(), "audio/ogg")
    r = await post_wa(client, envelope())
    assert r.status_code == 200 and r.json()["status"] == "accepted"
    assert await count(db, "request") == 0
    await drain()
    rid = await only_request(db)
    body = (await client.get(f"/api/v1/requests/{rid}", headers=fx.auth(mgr))).json()
    assert body["village"]["name"] == "Rampur" and body["crop"] is None and body["service_code"] == "seed_drill"
    assert "seed drill" in body["notes"] and "soybean" in body["notes"]
    assert body["area_value"] == "12.000" and body["area_unit"] == "bigha"
    assert body["land_factor"] == "0.6250" and body["acres"] == "7.500"
    assert body["preferred_from"] == (ist_today() + timedelta(days=1)).isoformat()
    assert body["state"] == "converted" and body["needs_review"] is False and body["booking_id"]
    assert {"area_value", "area_unit", "service", "preferred_date"} <= set(body["confidence"])
    assert body["media_key"] and body["media_key"] in _env and body["transcript"]
    sent = [b for _, b in FakeWhatsApp.sent]
    assert any(body["ref"] in b and "कतार" in b for b in sent)


async def test_at02_same_webhook_twice(owner_db, client):
    db = owner_db
    await registered(db)
    await db.commit()
    a = await post_wa(client, envelope())
    b = await post_wa(client, envelope())
    assert a.status_code == b.status_code == 200 and b.json()["status"] == "duplicate"
    assert a.json()["event_id"] == b.json()["event_id"]
    await drain()
    assert await count(db, "inbound_event") == 1 and await count(db, "request") == 1 and await count(db, "booking") == 1
    assert len(FakeWhatsApp.sent) == await count(db, "outbox_message") == 1


async def test_at03_missed_call_is_a_callback_only(owner_db, client):
    db = owner_db
    body = {"provider_call_id": "call_1", "phone": "+919826012345"}
    h = {"X-Webhook-Secret": settings.telephony_webhook_secret}
    assert (await client.post("/api/v1/webhooks/missed-call", json=body, headers=h)).status_code == 200
    assert (await client.post("/api/v1/webhooks/missed-call", json=body, headers=h)).json()["status"] == "duplicate"
    await drain()
    rows = (await db.execute(text("SELECT reason, phone FROM callback_task"))).all()
    assert rows == [("missed_call", "+919826012345")]
    assert await count(db, "request") == 0 and await count(db, "booking") == 0
    assert len(FakeWhatsApp.sent) == 1 and "वापस कॉल" in FakeWhatsApp.sent[0][1]
    mgr = await fx.user(db)
    await db.commit()
    sim = await client.post("/api/v1/intake/simulate-missed-call", json={"phone": "+919826055555"}, headers=fx.auth(mgr))
    assert sim.status_code == 200 and "x-mock" not in sim.headers


async def test_at04_returning_farmer_matched_and_field_suggested(owner_db, client):
    db = owner_db
    mgr = await fx.user(db)
    v = await fx.village(db)
    f = Farmer(name="Ramu Patel", phone="+" + PHONE, village_id=v.id)
    db.add(f)
    await db.flush()
    field = await farmers.create_field(db, f.id, {"village_id": v.id, "label": "Rampur field", "raw_area": 7.5, "raw_unit": "acre"})
    await db.commit()
    FakeWhatsApp.media["m1"] = (b"seed drill chahiye kal", "audio/ogg")
    await post_wa(client, envelope())
    await drain()
    rid = await only_request(db)
    body = (await client.get(f"/api/v1/requests/{rid}", headers=fx.auth(mgr))).json()
    assert body["farmer"]["id"] == str(f.id) and await count(db, "farmer") == 1
    assert body["field_id"] == str(field.id)
    assert [x["id"] for x in body["suggested_fields"]] == [str(field.id)]
    assert body["village"]["name"] == "Rampur" and body["acres"] == "7.500"


async def test_at05_group_request_for_20_families(owner_db, client):
    db = owner_db
    mgr = await fx.user(db)
    v = await fx.village(db)
    g = FarmerGroup(name="Rampur sarpanch group", agreed_rate_rules={"discount_pct": 10})
    db.add(g)
    await db.commit()
    kids = [{"name": f"Family {i}", "phone": f"+9198260{i:05d}", "area_value": "2", "area_unit": "bigha"} for i in range(20)]
    r = await client.post("/api/v1/requests", headers=fx.auth(mgr), json={
        "phone": "+919826000000", "name": "Sarpanch", "village_id": str(v.id), "service_code": "seed_drill", "group_id": str(g.id),
        "preferred_from": (ist_today() + timedelta(days=3)).isoformat(), "children": kids})
    assert r.status_code == 201 and r.json()["child_count"] == 20
    parent = r.json()
    rows = (await db.execute(text("SELECT parent_request_id, group_id, farmer_id, received_at FROM request WHERE parent_request_id IS NOT NULL"))).all()
    assert len(rows) == 20 and {x[0] for x in rows} == {uuid.UUID(parent["id"])} and len({x[2] for x in rows}) == 20
    assert {x[1] for x in rows} == {g.id}
    assert await count(db, "audit_event WHERE action = 'queue.overridden'") == 0 and all(x[3] >= utcnow() - timedelta(minutes=5) for x in rows)
    svc = (await db.execute(select(Service).where(Service.code == "seed_drill"))).scalar_one()
    from app.scheduling.service import build_quote
    q = await build_quote(db, svc, 1.25, ist_today() + timedelta(days=3), g.id)
    assert q["group_discount_pct"] == 10 and q["discount_paise"] == q["gross_paise"] // 10


async def test_at26_unsigned_webhook_rejected_nothing_stored(owner_db, client):
    db = owner_db
    raw = json.dumps(envelope()).encode()
    no_sig = await client.post("/api/v1/webhooks/whatsapp", content=raw, headers={"Content-Type": "application/json"})
    bad_sig = await client.post("/api/v1/webhooks/whatsapp", content=raw, headers={"X-Hub-Signature-256": "sha256=00", "Content-Type": "application/json"})
    wrong_key = await client.post("/api/v1/webhooks/whatsapp", content=raw, headers=signed(envelope(), "other")[1])
    bad_mc = await client.post("/api/v1/webhooks/missed-call", json={"provider_call_id": "c", "phone": "+91982"}, headers={"X-Webhook-Secret": "nope"})
    for resp in (no_sig, bad_sig, wrong_key, bad_mc):
        assert resp.status_code == 401 and resp.json()["code"] == "INVALID_SIGNATURE"
    assert await count(db, "inbound_event") == 0 and await count(db, "job_queue") == 0


class Stub:
    def __init__(self, raw):
        self.raw = raw

    async def extract_raw(self, transcript, cat):
        return self.raw


@pytest.mark.parametrize("raw,invalid", [
    ("not json at all {{", "llm_output"),
    ('{"service": {"value": "hot_air_balloon", "confidence": 0.99}}', "service_code"),
    ('{"unexpected_key": 1}', "llm_output"),
])
async def test_at27_invalid_llm_output_flagged_nothing_guessed(owner_db, client, monkeypatch, raw, invalid):
    db = owner_db
    mgr = await fx.user(db)
    await fx.village(db)
    await db.commit()
    await registered(db)
    await db.commit()
    monkeypatch.setattr(ai, "get_extractor", lambda: Stub(raw))
    await post_wa(client, envelope())
    await drain()
    body = (await client.get(f"/api/v1/requests/{await only_request(db)}", headers=fx.auth(mgr))).json()
    assert body["state"] == "needs_review" and body["needs_review"] is True
    assert body["service_code"] is None and body["acres"] is None and body["preferred_from"] is None
    assert "service_code" in body["missing_fields"]
    assert invalid in (await db.execute(text("SELECT extracted->'invalid' FROM request"))).scalar()
    assert body["transcript"]


async def test_outbox_retries_then_raises_staff_task(owner_db, client):
    db = owner_db
    await fx.village(db)
    await db.commit()
    await post_wa(client, envelope())
    while await run_one():
        pass
    FakeWhatsApp.fail_next = 99
    for i in range(1, 6):
        await send_outbox()
        m = (await db.execute(select(OutboxMessage))).scalar_one()
        await db.refresh(m)
        assert m.attempts == i
        if i < 5:
            assert m.state == OutboxState.pending and m.next_attempt_at > utcnow()
            await db.execute(text("UPDATE outbox_message SET next_attempt_at = now()"))
            await db.commit()
    assert m.state == OutboxState.failed and "simulated" in m.last_error
    assert (await db.execute(text("SELECT reason FROM callback_task"))).scalar() == "outbox_failed"
    assert FakeWhatsApp.sent == []


async def test_inbox_orders_by_original_receipt_and_removes_mock(owner_db, client):
    db = owner_db
    mgr = await fx.user(db)
    v = await fx.village(db)
    old = await fx.request(db, v, received=utcnow() - timedelta(hours=5))
    new = await fx.request(db, v)
    await db.commit()
    await client.post("/api/v1/webhooks/missed-call", json={"provider_call_id": "c9", "phone": "+919826077777"},
                      headers={"X-Webhook-Secret": settings.telephony_webhook_secret})
    await drain()
    newest = (await client.get("/api/v1/inbox", headers=fx.auth(mgr))).json()["items"]
    assert [i["kind"] for i in newest] == ["callback", "request", "request"] and newest[2]["id"] == str(old.id)
    assert len((await client.get("/api/v1/inbox?q=Farmer", headers=fx.auth(mgr))).json()["items"]) == 2
    found = await client.get("/api/v1/inbox", headers=fx.auth(mgr), params={"q": "6077777"})
    assert found.status_code == 200
    assert [item["kind"] for item in found.json()["items"]] == ["callback"]
    resp = await client.get("/api/v1/inbox?order=oldest", headers=fx.auth(mgr))
    assert "x-mock" not in resp.headers
    items = resp.json()["items"]
    assert [i["kind"] for i in items] == ["request", "request", "callback"]
    assert [i["id"] for i in items[:2]] == [str(old.id), str(new.id)] and items[0]["urgent"] is True
    page = (await client.get("/api/v1/inbox?order=oldest&limit=2", headers=fx.auth(mgr))).json()
    rest = (await client.get(f"/api/v1/inbox?order=oldest&limit=2&cursor={page['next_cursor']}", headers=fx.auth(mgr))).json()
    assert len(page["items"]) == 2 and [i["kind"] for i in rest["items"]] == ["callback"] and rest["next_cursor"] is None


async def test_followup_from_same_phone_folds_into_open_request(owner_db, client):
    db = owner_db
    await registered(db)
    await db.commit()
    FakeWhatsApp.media["m1"] = (b"12 bigha seed drill chahiye", "audio/ogg")
    FakeWhatsApp.media["m2"] = (b"kal aa jana", "audio/ogg")
    await post_wa(client, envelope(msg_id="wamid.a"))
    await drain()
    await post_wa(client, envelope(msg_id="wamid.b", kind="audio", media="m2"))
    await drain()
    assert await count(db, "inbound_event") == 2 and await count(db, "request") == 1
    assert (await db.execute(text("SELECT state FROM request"))).scalar() == "converted"
