from datetime import timedelta

from sqlalchemy import text

from app.ai.fake import FakeWhatsApp
from app.core.timeutil import utcnow
from tests import factories as fx
from tests import ops
from tests.test_intake import _env, drain  # noqa: F401  (autouse fixture)
from tests.test_whatsapp_flow import say


async def _verified(client, db):
    w = await ops.world(db)
    b, job_id, _ = await ops.done_job(client, db, w, phone="+919800000001")
    return w, b, job_id


async def test_verified_job_queues_one_delayed_request_then_answers(owner_db, client):
    db = owner_db
    w, b, job_id = await _verified(client, db)
    q = (await db.execute(text("SELECT run_at > now() + interval '60 minutes' FROM job_queue WHERE kind='feedback_request'"))).scalars().all()
    assert q == [True]
    await db.execute(text("UPDATE job_queue SET run_at = now() WHERE kind='feedback_request'"))
    await db.commit()
    await drain()
    await drain()
    rows = (await db.execute(text("SELECT state, origin FROM feedback"))).all()
    assert rows == [("requested", "auto")]
    assert (await db.execute(text("SELECT count(*) FROM outbox_message WHERE template='feedback_request'"))).scalar() == 1
    phone = (await db.execute(text("SELECT phone FROM feedback"))).scalar().lstrip("+")
    n_req = (await db.execute(text("SELECT count(*) FROM request"))).scalar()
    reply = await say(client, phone, "fb1", body="4 kaam achha tha par operator der se aaya, price bhi zyada")
    assert "धन्यवाद" in reply
    r = (await db.execute(text("SELECT state, rating, channel, sentiment, tags FROM feedback"))).one()
    assert r.state == "received" and r.rating == 4 and r.channel == "whatsapp_text"
    assert "delay" in r.tags and "price" in r.tags
    assert (await db.execute(text("SELECT count(*) FROM request"))).scalar() == n_req


async def test_voice_feedback_keeps_media_and_manual_entry_and_insights(owner_db, client):
    db = owner_db
    w, b, job_id = await _verified(client, db)
    await db.execute(text("UPDATE job_queue SET run_at = now() WHERE kind='feedback_request'"))
    await db.commit()
    await drain()
    phone = (await db.execute(text("SELECT phone FROM feedback"))).scalar().lstrip("+")
    await say(client, phone, "fb2", voice="5 bahut badhiya kaam, thanks")
    r = (await db.execute(text("SELECT rating, channel, media_key, transcript FROM feedback"))).one()
    assert r.rating == 5 and r.channel == "whatsapp_voice" and r.media_key and "badhiya" in r.transcript
    h = fx.auth(w.mgr)
    res = await client.post("/api/v1/feedback", headers=h, json={"booking_id": b["id"], "channel": "call", "rating": 2,
                                                                 "text": "Rate bahut mahanga hai, late bhi aaya"})
    assert res.status_code == 201, res.json()
    assert res.json()["origin"] == "manual" and "price" in res.json()["tags"]
    lst = await client.get("/api/v1/feedback?channel=call", headers=h)
    assert len(lst.json()["items"]) == 1
    assert (await client.get("/api/v1/feedback?q=badhiya", headers=h)).json()["items"][0]["audio_url"]
    ins = await client.get("/api/v1/feedback/insights?range=week", headers=h)
    assert ins.status_code == 200, ins.json()
    t = ins.json()["totals"]
    assert t["received"] == 2 and t["requested"] == 1 and t["response_rate"] == 1.0 and t["avg_rating"] == 3.5
    again = await client.post("/api/v1/feedback/request", headers=h, json={"booking_id": b["id"]})
    assert again.status_code == 200 and again.json()["queued"]


async def test_plain_messages_without_open_feedback_unchanged(owner_db, client):
    db = owner_db
    await fx.village(db)
    await db.commit()
    before = len(FakeWhatsApp.sent)
    await say(client, "919800000009", "x1", body="1")
    assert (await db.execute(text("SELECT count(*) FROM feedback"))).scalar() == 0
    assert len(FakeWhatsApp.sent) >= before


async def test_rating_parse():
    from app.feedback.service import parse_rating
    assert parse_rating("४ ठीक") == 4 and parse_rating("5/5") == 5 and parse_rating("12 bigha") is None and parse_rating("great") is None
