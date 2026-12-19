import json
from datetime import timedelta

import pytest
from sqlalchemy import text

from app.core import storage
from app.core.config import settings
from app.core.enums import Role
from app.core.models import JobQueue
from app.core.security import login_limiter
from app.core.timeutil import utcnow
from app.worker.__main__ import run_one
from tests import factories as fx
from tests.ops import book, ev, post_ev, read_otp, work, world
from tests.test_intake import SECRET, envelope, signed


@pytest.fixture(autouse=True)
def _wa_secret(monkeypatch):
    monkeypatch.setattr(settings, "whatsapp_app_secret", SECRET)
    monkeypatch.setattr(settings, "ai_mode", "fake")
    login_limiter.hits.clear()


async def count(db, sql, **p):
    return (await db.execute(text(sql), p)).scalar()


async def test_staff_login_locks_after_five_failures_for_fifteen_minutes(owner_db, client):
    db = owner_db
    u = await fx.user(db)
    await db.commit()
    codes = []
    for _ in range(5):
        r = await client.post("/api/v1/auth/login", json={"username": u.email, "password": "wrong"})
        codes.append(r.status_code)
    assert codes == [401, 401, 401, 401, 429] and r.json()["code"] == "RATE_LIMITED" and r.json()["details"]["retry_after_s"] == 900
    login_limiter.hits.clear()
    locked = await client.post("/api/v1/auth/login", json={"username": u.email, "password": "pw123456"})
    assert locked.status_code == 429 and 0 < locked.json()["details"]["retry_after_s"] <= 901
    await db.execute(text("UPDATE staff_user SET locked_until = now() - interval '1 minute'"))
    await db.commit()
    ok = await client.post("/api/v1/auth/login", json={"username": u.email, "password": "pw123456"})
    assert ok.status_code == 200
    assert await count(db, "SELECT failed_logins FROM staff_user") == 0
    login_limiter.hits.clear()
    for _ in range(4):
        await client.post("/api/v1/auth/login", json={"username": u.email, "password": "bad"})
    assert (await client.post("/api/v1/auth/login", json={"username": u.email, "password": "pw123456"})).status_code == 200
    login_limiter.hits.clear()
    assert (await client.post("/api/v1/auth/login", json={"username": u.email, "password": "bad"})).status_code == 401


async def test_operator_pin_locks_the_same_way(owner_db, client):
    db = owner_db
    w = await world(db)
    op = w.ops[0]
    await db.commit()
    codes = [(await client.post("/api/v1/auth/operator-login", json={"phone": op.phone, "pin": "9999"})).status_code for _ in range(5)]
    assert codes == [401, 401, 401, 401, 429]
    login_limiter.hits.clear()
    assert (await client.post("/api/v1/auth/operator-login", json={"phone": op.phone, "pin": "1234"})).status_code == 429
    await db.execute(text("UPDATE staff_user SET locked_until = NULL"))
    await db.commit()
    assert (await client.post("/api/v1/auth/operator-login", json={"phone": op.phone, "pin": "1234"})).status_code == 200


async def test_farmer_otp_locks_after_five_wrong_codes(owner_db, client):
    db = owner_db
    w = await world(db)
    b, job_id = await book(client, db, w)
    opu, h = w.ops[0], fx.auth(w.ops[0])
    await work(client, opu, job_id)
    assert (await client.post(f"/api/v1/op/jobs/{job_id}/otp", headers=h)).status_code == 200
    again = await client.post(f"/api/v1/op/jobs/{job_id}/otp", headers=h)
    assert again.status_code == 429
    otp = await read_otp(db)
    wrong = "0000" if otp != "0000" else "1111"
    res = [await client.post(f"/api/v1/op/jobs/{job_id}/confirm", headers=h, json={"method": "otp", "otp": wrong}) for _ in range(5)]
    assert [r.status_code for r in res] == [422, 422, 422, 422, 429]
    right = await client.post(f"/api/v1/op/jobs/{job_id}/confirm", headers=h, json={"method": "otp", "otp": otp})
    assert right.status_code in (422, 429) and (await db.execute(text("SELECT state FROM job"))).scalar() == "work_ended"
    assert (await client.post(f"/api/v1/op/jobs/{job_id}/otp", headers=h)).status_code == 429
    await db.execute(text("UPDATE job SET otp_locked_until = now() - interval '1 minute', otp_expires_at = now() - interval '1 hour'"))
    await db.commit()
    assert (await client.post(f"/api/v1/op/jobs/{job_id}/otp", headers=h)).status_code == 200
    ok = await client.post(f"/api/v1/op/jobs/{job_id}/confirm", headers=h, json={"method": "otp", "otp": await read_otp(db)})
    assert ok.status_code == 200 and ok.json()["state"] == "verified"


async def test_job_retry_cap_gives_a_visible_failed_state(owner_db, client):
    db = owner_db
    owner = await fx.user(db, Role.owner)
    mgr = await fx.user(db)
    await db.commit()
    from app.core.db import SessionLocal
    async with SessionLocal() as s:
        s.add(JobQueue(kind="no_such_handler", payload={"x": 1}))
        await s.commit()
    for i in range(1, 6):
        assert await run_one() is True
        await db.execute(text("UPDATE job_queue SET run_at = now()"))
        await db.commit()
        row = (await db.execute(text("SELECT state, attempts FROM job_queue"))).one()
        assert row == ("pending" if i < 5 else "failed", i)
    assert await run_one() is False
    own = fx.auth(owner)
    failed = (await client.get("/api/v1/system/jobs", headers=own)).json()["items"]
    assert len(failed) == 1 and failed[0]["state"] == "failed" and failed[0]["attempts"] == 5 and "no_such_handler" in failed[0]["last_error"]
    assert (await client.get("/api/v1/system/jobs", headers=fx.auth(mgr))).status_code == 403
    st = (await client.get("/api/v1/integrations/status", headers=fx.auth(mgr))).json()["items"]
    q = next(i for i in st if i["name"] == "job_queue")
    assert q["ok"] is False and "1 failed job" in q["last_error"] and {"whatsapp", "stt", "llm", "storage"} <= {i["name"] for i in st}
    retry = await client.post(f"/api/v1/system/jobs/{failed[0]['id']}/retry", headers=own)
    assert retry.status_code == 200 and retry.json()["state"] == "pending" and retry.json()["attempts"] == 0
    assert (await client.post(f"/api/v1/system/jobs/{failed[0]['id']}/retry", headers=own)).status_code == 409


async def test_voice_notes_are_throttled_per_sender(owner_db, client):
    db = owner_db
    await fx.village(db)
    await db.commit()
    codes = []
    for i in range(settings.voice_note_limit + 2):
        raw, h = signed(envelope(msg_id=f"wamid.spam{i}", phone="919826055555"))
        codes.append((await client.post("/api/v1/webhooks/whatsapp", content=raw, headers=h)).status_code)
    assert set(codes) == {200}
    rows = (await db.execute(text("SELECT status, error FROM inbound_event ORDER BY received_at, provider_msg_id"))).all()
    assert sum(1 for r in rows if r[0] == "received") == settings.voice_note_limit
    throttled = [r for r in rows if r[0] == "unhandled"]
    assert len(throttled) == 2 and all("throttled" in r[1] for r in throttled)
    assert await count(db, "SELECT count(*) FROM job_queue WHERE kind = 'process_inbound'") == settings.voice_note_limit
    raw, h = signed(envelope(msg_id="wamid.other", phone="919826066666"))
    assert (await client.post("/api/v1/webhooks/whatsapp", content=raw, headers=h)).json()["status"] == "accepted"
    assert await count(db, "SELECT count(*) FROM job_queue WHERE kind = 'process_inbound'") == settings.voice_note_limit + 1
    mgr = await fx.user(db)
    await db.commit()
    inbox = (await client.get("/api/v1/inbox?limit=50", headers=fx.auth(mgr))).json()["items"]
    assert sum(1 for i in inbox if i["kind"] == "unhandled") == 2


async def test_upload_type_and_size_limits(owner_db, client, monkeypatch):
    db = owner_db
    w = await world(db)
    await db.commit()
    h = fx.auth(w.mgr)
    url = "/api/v1/media/upload-url"
    ok = await client.post(url, headers=h, json={"purpose": "meter_photo", "content_type": "image/jpeg", "size_bytes": 200_000})
    assert ok.status_code == 200 and ok.json()["media_key"].startswith("meter_photo/")
    for body in ({"purpose": "meter_photo", "content_type": "application/x-msdownload"}, {"purpose": "meter_photo", "content_type": "text/html"},
                 {"purpose": "meter_photo", "content_type": "image/jpeg", "size_bytes": settings.max_image_bytes + 1},
                 {"purpose": "voice_note", "content_type": "image/png"}, {"purpose": "subsidy_doc", "content_type": "application/zip"}):
        r = await client.post(url, headers=h, json=body)
        assert r.status_code == 422 and r.json()["code"] == "VALIDATION_FAILED", body
    assert (await client.post(url, headers=h, json={"purpose": "subsidy_doc", "content_type": "application/pdf", "size_bytes": 3_000_000})).status_code == 200
    b, job_id = await book(client, db, w)
    opu, t = w.ops[0], utcnow() - timedelta(hours=2)
    await post_ev(client, opu, job_id, "start_travel", t)
    await post_ev(client, opu, job_id, "arrive", t + timedelta(minutes=5))
    removed, objs = [], {}

    async def stat(key):
        return objs.get(key)

    async def remove(key):
        removed.append(key)
    monkeypatch.setattr(storage, "stat", stat)
    monkeypatch.setattr(storage, "remove", remove)
    key = "meter_photo/2026/12/19/abc.jpg"

    async def meter(k, **kw):
        return await client.post(f"/api/v1/op/jobs/{job_id}/events", headers=fx.auth(opu),
                                 json=ev("meter_start", t + timedelta(minutes=6), meter_value="10.0", media_key=k, **kw))
    assert (await meter(key)).status_code == 422 and "not uploaded" in (await meter(key)).json()["message"]
    objs[key] = (settings.max_image_bytes + 1, "image/jpeg")
    big = await meter(key)
    assert big.status_code == 422 and removed == [key]
    objs[key] = (1000, "application/x-msdownload")
    assert (await meter(key)).status_code == 422 and removed == [key, key]
    assert (await meter("voice_note/2026/12/19/a.ogg")).status_code == 422
    assert (await meter("meter_photo/../../etc/passwd")).status_code == 422
    objs[key] = (180_000, "image/jpeg")
    assert (await meter(key)).status_code == 200
    assert await count(db, "SELECT count(*) FROM job_evidence WHERE media_key = :k", k=key) == 1
    assert json and Role


def test_public_link_points_at_web_app_when_configured(monkeypatch):
    from app.core.links import public_url
    monkeypatch.setattr(settings, "public_web_url", "")
    assert "/api/v1/p/bill/" in public_url("bill", {"k": "bill"})
    monkeypatch.setattr(settings, "public_web_url", "https://app.example.com/")
    assert public_url("bill", {"k": "bill"}).startswith("https://app.example.com/p/bill/")


@pytest.mark.asyncio
async def test_seed_empty_scenario_has_no_demo_data(owner_db):
    db = owner_db
    from sqlalchemy import func, select
    from app.farmers.models import Farmer
    from app.auth.models import StaffUser
    from app.seed import seed
    await seed(db, "empty")
    assert (await db.execute(select(func.count()).select_from(Farmer))).scalar() == 0
    from app.fleet.models import Resource
    assert (await db.execute(select(func.count()).select_from(StaffUser))).scalar() == 13  # owner, manager, mechanic, 10 operators
    assert (await db.execute(select(func.count()).select_from(Resource))).scalar() == 44  # the brief's fleet (+rotavators, tools, operators)


def test_gemini_extractor_selected(monkeypatch):
    from app import ai
    monkeypatch.setattr(settings, "ai_mode", "live")
    monkeypatch.setattr(settings, "llm_provider", "gemini")
    assert type(ai.get_extractor()).__name__ == "GeminiExtractor"


def test_sarvam_stt_registered():
    from app import ai
    assert "sarvam" in ai.STT_NAMES
