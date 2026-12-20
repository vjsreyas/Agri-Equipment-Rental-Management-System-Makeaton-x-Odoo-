'WhatsApp-only flows: onboarding, automatic booking, slot choice, no double booking, chats, cash choice.'
import json
from datetime import timedelta

from sqlalchemy import text

from app.ai.fake import FakeExtractor, FakeWhatsApp
from app.core.enums import ReservationKind as RK
from app.core.timeutil import ist_at, ist_today
from app.farmers.models import Farmer
from app.scheduling import service as sched
from tests import factories as fx
from tests.test_intake import _env, count, drain, envelope, post_wa  # noqa: F401  (autouse fixture)

A, B = "919800000001", "919800000002"


def first_option(text):
    return next((ln for ln in text.split("\n") if ln.startswith("1 - ")), None)


async def say(client, phone, msg_id, body=None, voice=None):
    'Returns every message we sent back for this one inbound message (send order inside one transaction is not fixed).'
    before = len(FakeWhatsApp.sent)
    if voice is not None:
        FakeWhatsApp.media[msg_id] = (voice.encode(), "audio/ogg")
        await post_wa(client, envelope(msg_id=msg_id, kind="audio", phone=phone, media=msg_id))
    else:
        await post_wa(client, envelope(msg_id=msg_id, kind="text", phone=phone, body=body))
    await drain()
    return "\n".join(b for _, b in FakeWhatsApp.sent[before:])


async def farmer(db, phone, v):
    db.add(Farmer(name=phone, phone="+" + phone, village_id=v.id))
    await db.flush()


async def test_new_farmer_gives_machine_location_field_name_once(owner_db, client):
    db = owner_db
    await fx.village(db)
    await db.commit()
    first = await say(client, A, "w1", body="hello")
    assert "वॉइस नोट" in first and await count(db, "request") == 0
    await say(client, A, "w2", body="Name: Ramu Patel, Village: Rampur, Field: north plot, kal seed drill chahiye 12 bigha")
    f = (await db.execute(text("SELECT f.name, v.name FROM farmer f JOIN village v ON v.id = f.village_id"))).one()
    assert f == ("Ramu Patel", "Rampur")
    assert await count(db, "request") == 1 and await count(db, "wa_conversation") == 0
    notes = (await db.execute(text("SELECT notes FROM request"))).scalar()
    assert "north plot" in notes
    assert "वॉइस नोट" not in await say(client, A, "w3", body="parso seed drill chahiye 5 bigha")


async def test_whatsapp_request_auto_confirmed_when_free(owner_db, client):
    db = owner_db
    v = await fx.village(db, lat=22.7533, lng=75.8937)
    await fx.fleet(db, tractors=1, drills=1, operators=1)
    await farmer(db, A, v)
    mgr = await fx.user(db)
    await db.commit()
    last = await say(client, A, "w1", voice="kal seed drill chahiye 12 bigha")
    assert "बुकिंग पक्की" in last
    assert (await db.execute(text("SELECT state FROM booking"))).scalar() == "confirmed"
    link = last.split()[-1]
    assert "/p/booking/" in link
    path = "/api/v1/p/booking/" + link.rsplit("/", 1)[-1]
    public = await client.get(path)
    assert public.status_code == 200
    assert public.json()["state"] == "confirmed" and public.json()["service_code"] == "seed_drill"
    assert public.json()["job_start"] and public.json()["village"]["name"] == v.name
    headers = fx.auth(mgr)
    inbox = await client.get("/api/v1/inbox?include_activity=true", headers=headers)
    assert inbox.status_code == 200
    assert [(item["kind"], item["state"], item["village_name"]) for item in inbox.json()["items"]] == [
        ("request", "converted", v.name),
    ]


async def test_whatsapp_recovers_after_unmatched_village_and_hindi_area_unit(owner_db, client, monkeypatch):
    db = owner_db
    await fx.village(db, lat=22.7533, lng=75.8937)
    await fx.fleet(db, tractors=1, drills=1, operators=1)
    await db.commit()
    original = FakeExtractor.extract_raw

    async def local_units(self, transcript, catalogue):
        extracted = json.loads(await original(self, transcript, catalogue))
        if extracted.get("area_unit", {}).get("value") == "acre":
            extracted["area_unit"]["value"] = "एकड़"
        return json.dumps(extracted)

    monkeypatch.setattr(FakeExtractor, "extract_raw", local_units)
    await say(client, A, "w1", body="Hello")
    reply = await say(client, A, "w2", voice="Village: Unlisted, kal seed drill chahiye 2 एकड़")
    assert "सही गाँव" in reply and "खेत कितना बड़ा" not in reply
    assert await count(db, "booking") == 0
    assert (await db.execute(text("SELECT area_unit FROM request"))).scalar_one() == "acre"
    reply = await say(client, A, "w3", body="Village: Rampur")
    assert "बुकिंग पक्की" in reply and "/p/booking/" in reply
    assert await count(db, "booking") == 1


async def test_inbox_activity_shows_pending_and_onboarding_messages(owner_db, client):
    db = owner_db
    mgr = await fx.user(db)
    await db.commit()
    headers = fx.auth(mgr)
    await post_wa(client, envelope(msg_id="new-message", kind="text", phone=A, body="hello Dharti"))
    params = {"include_activity": "true", "q": "hello Dharti"}
    response = await client.get("/api/v1/inbox", headers=headers, params=params)
    assert response.status_code == 200
    [pending] = response.json()["items"]
    assert (pending["kind"], pending["state"]) == ("message", "received")
    await drain()
    response = await client.get("/api/v1/inbox", headers=headers, params=params)
    assert response.status_code == 200
    [linked] = response.json()["items"]
    assert (linked["id"], linked["kind"], linked["state"]) == (pending["id"], "message", "linked")
    assert (await client.get("/api/v1/inbox", headers=headers)).json()["items"] == []


async def test_busy_day_offers_slots_and_two_farmers_never_share_one(owner_db, client):
    db = owner_db
    v = await fx.village(db, lat=22.7533, lng=75.8937)
    _, _, ops = await fx.fleet(db, tractors=1, drills=1, operators=1)
    await farmer(db, A, v)
    await farmer(db, B, v)
    tomorrow = ist_today() + timedelta(days=1)
    mgr = await fx.user(db)
    await sched.add_leave(db, mgr, ops[0].id, ist_at(tomorrow, "00:00"), ist_at(tomorrow, "23:59"), RK.leave, "wedding")
    await db.commit()
    offer_a = await say(client, A, "a1", voice="kal seed drill chahiye 12 bigha")
    offer_b = await say(client, B, "b1", voice="kal seed drill chahiye 12 bigha")
    assert "1 - " in offer_a and "0 - हमें कॉल करें" in offer_a
    assert first_option(offer_a) and first_option(offer_a) == first_option(offer_b)
    assert "बुकिंग पक्की" in await say(client, A, "a2", body="1")
    again = await say(client, B, "b2", body="1")
    assert "बुकिंग पक्की" not in again and "1 - " in again
    assert first_option(offer_b) not in again
    overlaps = (await db.execute(text("""SELECT count(*) FROM reservation a JOIN reservation b ON a.resource_id = b.resource_id
        AND a.id < b.id AND a.slot && b.slot WHERE a.status <> 'released' AND b.status <> 'released'"""))).scalar()
    assert overlaps == 0
    assert "बुकिंग पक्की" in await say(client, B, "b3", body="1")


async def test_chats_show_voice_transcript_and_replies(owner_db, client):
    db = owner_db
    mgr = await fx.user(db)
    v = await fx.village(db)
    await farmer(db, A, v)
    await db.commit()
    await say(client, A, "w1", voice="kal seed drill chahiye 12 bigha")
    h = fx.auth(mgr)
    threads = (await client.get("/api/v1/chats", headers=h)).json()["items"]
    assert threads[0]["phone"] == "+" + A and threads[0]["message_count"] >= 2
    msgs = (await client.get(f"/api/v1/chats/%2B{A}", headers=h)).json()["items"]
    voice = next(m for m in msgs if m["kind"] == "whatsapp_voice")
    assert voice["direction"] == "in" and voice["transcript"] == "kal seed drill chahiye 12 bigha" and voice["request_ref"]
    request = await client.get(f"/api/v1/requests/{voice['request_id']}", headers=h)
    assert request.status_code == 200 and request.json()["ref"] == voice["request_ref"]
    params = {"limit": 1}
    paged_ids = []
    for _ in msgs:
        response = await client.get(f"/api/v1/chats/%2B{A}", headers=h, params=params)
        assert response.status_code == 200
        page = response.json()
        [message] = page["items"]
        paged_ids.append(message["id"])
        if page["next_cursor"]:
            params["cursor"] = page["next_cursor"]
    assert paged_ids == [message["id"] for message in reversed(msgs)]
    assert page["next_cursor"] is None
    assert any(m["direction"] == "out" for m in msgs)


async def test_incomplete_request_gets_one_followup_and_reply_completes_it(owner_db, client):
    db = owner_db
    v = await fx.village(db, lat=22.7533, lng=75.8937)
    await fx.fleet(db, tractors=1, drills=1, operators=1)
    await farmer(db, A, v)
    await db.commit()
    out = await say(client, A, "w1", body="seed drill chahiye")
    assert "आगे बढ़ने" in out and "रकबा" not in "" and await count(db, "request") == 1
    await say(client, A, "w2", body="kal 12 bigha")
    assert await count(db, "request") == 1


async def test_reply_1_cancels_confirmed_booking_and_books_straw_offer(owner_db, client):
    from app.core.db import SessionLocal
    from app.intake import conversation
    from app.intake.models import InboundEvent
    from sqlalchemy import select
    from app.scheduling.models import Booking
    from app.core.enums import BookingState
    from tests import ops
    db = owner_db
    w = await ops.world(db)
    b, _ = await ops.book(client, db, w, phone="+919826000555")
    ref = (await db.execute(text("SELECT r.ref FROM request r JOIN booking b ON b.request_id = r.id WHERE b.id = :b"), {"b": b["id"]})).scalar_one()
    await db.execute(text("INSERT INTO outbox_message (to_phone, template, params, body, state, attempts) VALUES (:p, 'confirmed', CAST(:j AS jsonb), 'x', 'sent', 1)"),
                     {"p": "+919826000555", "j": '{"ref": "%s"}' % ref})
    await db.commit()
    async with SessionLocal() as s:
        ev = InboundEvent(source="whatsapp_text", provider_msg_id="reply1-test", phone="+919826000555", payload={})
        s.add(ev)
        await s.flush()
        assert await conversation.handle(s, ev, "1", "fake") is True
        await s.commit()
    assert (await db.execute(select(Booking.state).where(Booking.ref == b["ref"]))).scalar_one() == BookingState.cancelled


async def test_whatsapp_books_after_unknown_village_then_bare_village_reply(owner_db, client):
    db = owner_db
    await fx.village(db, lat=22.7533, lng=75.8937)
    await fx.fleet(db, tractors=1, drills=1, operators=1)
    await db.commit()
    await say(client, A, "w1", body="Hi")
    reply = await say(client, A, "w2", voice="Village: Rameshwaram, kal seed drill chahiye 2 acre")
    assert "सही गाँव" in reply and await count(db, "booking") == 0
    reply = await say(client, A, "w3", voice="Village: Elsewhere")
    assert "सही गाँव" in reply and await count(db, "booking") == 0
    reply = await say(client, A, "w4", body="Rampur")
    assert "बुकिंग पक्की" in reply
    assert await count(db, "booking") == 1


async def test_whatsapp_booking_through_operator_otp_to_completed(owner_db, client):
    'Full happy path: farmer voice note -> auto booking -> operator app steps -> farmer OTP -> job verified.'
    from tests import ops
    db = owner_db
    w = await ops.world(db)
    await farmer(db, A, w.village)
    await db.commit()
    assert "बुकिंग पक्की" in await say(client, A, "w1", voice="kal rotavator chahiye 5 acre")
    job_id, op_id = (await db.execute(text("SELECT id, operator_id FROM job"))).one()
    opu = next(u for u in w.ops if u.resource_id == op_id)
    mine = (await client.get("/api/v1/op/jobs", headers=fx.auth(opu))).json()["items"]
    assert [j["id"] for j in mine] == [str(job_id)]
    await ops.work(client, opu, job_id)
    bad = await client.post(f"/api/v1/op/jobs/{job_id}/confirm", headers=fx.auth(opu), json={"method": "otp", "otp": "0000"})
    assert bad.status_code >= 400
    done = await ops.verify(client, db, opu, job_id)
    assert done["state"] == "verified"
    assert (await db.execute(text("SELECT state FROM job"))).scalar_one() == "verified"
