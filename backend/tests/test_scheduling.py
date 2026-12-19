"""AT-06..AT-10 + state machine (SCH-01..05)."""
import asyncio
from datetime import timedelta

from sqlalchemy import select, text

from app.audit.models import AuditEvent
from app.core.enums import ReservationKind, Role
from app.core.timeutil import ist_at, ist_today
from app.scheduling.models import Reservation
from sqlalchemy.dialects.postgresql import Range
from tests import factories as fx

TOMORROW = ist_today() + timedelta(days=1)


def at(hhmm):
    return ist_at(TOMORROW, hhmm).isoformat()


async def overlaps(db) -> int:
    return (await db.execute(text("""SELECT count(*) FROM reservation a JOIN reservation b ON a.resource_id = b.resource_id
        AND a.id < b.id AND a.slot && b.slot WHERE a.status <> 'released' AND b.status <> 'released'"""))).scalar()


async def test_at06_twenty_concurrent_on_eight_tractors(owner_db, client):
    db = owner_db
    mgr = await fx.user(db)
    v = await fx.village(db, lat=22.7533, lng=75.8937)  # at the depot: no travel buffer
    await fx.fleet(db, tractors=8, drills=8, operators=10)
    base = ist_at(ist_today(), "06:00")
    reqs = [await fx.request(db, v, received=base + timedelta(minutes=i)) for i in range(20)]
    await db.commit()
    h = fx.auth(mgr)

    async def book(r):
        return await client.post("/api/v1/bookings", headers=h,
                                 json={"request_id": str(r.id), "slot": {"start": at("09:00")}, "on_conflict": "waitlist"})
    res = await asyncio.gather(*[book(r) for r in reversed(reqs)])
    assert all(x.status_code == 201 for x in res), [x.json() for x in res if x.status_code != 201]
    states = [x.json()["state"] for x in res]
    assert states.count("confirmed") == 8 and states.count("waitlisted") == 12
    assert await overlaps(db) == 0
    q = (await client.get("/api/v1/queue?service=seed_drill", headers=h)).json()
    waitlisted_reqs = [r.ref for r in reqs if any(x.json()["request_ref"] == r.ref and x.json()["state"] == "waitlisted" for x in res)]
    assert [i["request_ref"] for i in q["items"]] == waitlisted_reqs  # receipt order
    assert [i["position"] for i in q["items"]] == list(range(1, 13))


async def test_at07_free_drill_but_no_tractor(owner_db, client):
    db = owner_db
    mgr = await fx.user(db)
    v = await fx.village(db, lat=22.7533, lng=75.8937)
    ts, _, _ = await fx.fleet(db, tractors=1, drills=2, operators=1)
    db.add(Reservation(resource_id=ts[0].id, kind=ReservationKind.maintenance, slot=Range(ist_at(TOMORROW, "07:00"), ist_at(TOMORROW, "12:00"), bounds="[)")))
    r = await fx.request(db, v)
    await db.commit()
    res = await client.post("/api/v1/bookings", headers=fx.auth(mgr), json={"request_id": str(r.id), "slot": {"start": at("09:00")}})
    assert res.status_code == 409
    body = res.json()
    assert body["code"] == "SLOT_CONFLICT"
    nxt = body["details"]["next_slots"]
    assert nxt and nxt[0]["start"] >= ist_at(TOMORROW, "12:00").isoformat().replace("+00:00", "Z")


async def test_at08_operator_leave(owner_db, client):
    db = owner_db
    mgr = await fx.user(db)
    v = await fx.village(db, lat=22.7533, lng=75.8937)
    ts, ds, ops = await fx.fleet(db, tractors=2, drills=2, operators=2)
    r1, r2 = await fx.request(db, v), await fx.request(db, v)
    await db.commit()
    h = fx.auth(mgr)
    b1 = (await client.post("/api/v1/bookings", headers=h, json={"request_id": str(r1.id), "slot": {
        "start": at("09:00"), "resource_ids": [str(ts[0].id), str(ds[0].id), str(ops[0].id)]}})).json()
    b2 = (await client.post("/api/v1/bookings", headers=h, json={"request_id": str(r2.id), "slot": {
        "start": at("09:00"), "resource_ids": [str(ts[1].id), str(ds[1].id), str(ops[1].id)]}})).json()
    # OP-00 on leave tomorrow: OP-01 is busy at the same time → booking flagged
    leave = await client.post(f"/api/v1/operators/{ops[0].id}/leave", headers=h,
                              json={"start": at("07:00"), "end": at("19:00"), "kind": "leave", "note": "Gone home to sow"})
    assert leave.status_code == 201, leave.json()
    assert leave.json()["affected"][0]["outcome"] == "needs_attention"
    got = (await client.get(f"/api/v1/bookings/{b1['id']}", headers=h)).json()
    assert got["needs_attention"] and got["operator"] is None
    # no new assignment of OP-00 in the leave window
    r3 = await fx.request(db, v)
    await db.commit()
    bad = await client.post("/api/v1/bookings", headers=h, json={"request_id": str(r3.id), "slot": {
        "start": at("14:00"), "resource_ids": [str(ts[0].id), str(ds[0].id), str(ops[0].id)]}})
    assert bad.status_code == 409
    sug = (await client.post(f"/api/v1/requests/{r3.id}/slots", headers=h, json={})).json()
    assert all(str(ops[0].id) not in [x["id"] for x in o["resources"]] for o in sug["options"])
    # OP-01 on leave the day after with a free colleague → reassigned
    assert b2["state"] == "confirmed"


async def test_at08_reassign_when_colleague_free(owner_db, client):
    db = owner_db
    mgr = await fx.user(db)
    v = await fx.village(db, lat=22.7533, lng=75.8937)
    ts, ds, ops = await fx.fleet(db, tractors=1, drills=1, operators=2)
    r = await fx.request(db, v)
    await db.commit()
    h = fx.auth(mgr)
    b = (await client.post("/api/v1/bookings", headers=h, json={"request_id": str(r.id), "slot": {
        "start": at("09:00"), "resource_ids": [str(ts[0].id), str(ds[0].id), str(ops[0].id)]}})).json()
    out = (await client.post(f"/api/v1/operators/{ops[0].id}/leave", headers=h,
                             json={"start": at("07:00"), "end": at("19:00"), "note": "sick"})).json()
    assert out["affected"][0]["outcome"] == "reassigned"
    got = (await client.get(f"/api/v1/bookings/{b['id']}", headers=h)).json()
    assert got["operator"]["id"] == str(ops[1].id) and got["state"] == "confirmed"
    assert await overlaps(db) == 0


async def test_at09_queue_jump_needs_reason(owner_db, client):
    db = owner_db
    mgr = await fx.user(db)
    v = await fx.village(db)
    base = ist_at(ist_today(), "06:00")
    reqs = [await fx.request(db, v, received=base + timedelta(minutes=i)) for i in range(3)]  # no fleet → all waitlisted
    await db.commit()
    h = fx.auth(mgr)
    ids = [(await client.post("/api/v1/bookings", headers=h, json={"request_id": str(r.id), "on_conflict": "waitlist"})).json()["id"]
           for r in reqs]
    blocked = await client.post("/api/v1/queue/override", headers=h, json={"booking_id": ids[2], "to_position": 1})
    assert blocked.status_code == 422 and blocked.json()["code"] == "REASON_REQUIRED"
    ok = await client.post("/api/v1/queue/override", headers=h, json={"booking_id": ids[2], "to_position": 1,
                                                                       "reason_code": "crop_loss_risk", "note": "Seed treated"})
    assert ok.status_code == 200 and ok.json()["from_position"] == 3
    q = (await client.get("/api/v1/queue?service=seed_drill", headers=h)).json()
    assert [i["booking_id"] for i in q["items"]] == [ids[2], ids[0], ids[1]]
    assert q["items"][0]["override"]["reason_code"] == "crop_loss_risk"
    audit = (await db.execute(select(AuditEvent).where(AuditEvent.action == "queue.overridden"))).scalars().all()
    assert len(audit) == 1 and audit[0].actor_id == mgr.id and "Seed treated" in audit[0].reason


async def test_at10_travel_buffer(owner_db, client):
    db = owner_db
    mgr = await fx.user(db)
    a = await fx.village(db, "A", lat=22.7533, lng=75.8937)
    b = await fx.village(db, "B", lat=22.7533 + 12 / 111.195, lng=75.8937)  # 12 km north
    ts, ds, ops = await fx.fleet(db, tractors=1, drills=1, operators=1)
    ra, rb = await fx.request(db, a, acres="2"), await fx.request(db, b, acres="2")
    await db.commit()
    h = fx.auth(mgr)
    ids = [str(ts[0].id), str(ds[0].id), str(ops[0].id)]
    ba = (await client.post("/api/v1/bookings", headers=h, json={"request_id": str(ra.id), "slot": {"start": at("09:00"), "resource_ids": ids}})).json()
    end_a = ba["job_end"]
    too_soon = await client.post("/api/v1/bookings", headers=h, json={"request_id": str(rb.id), "slot": {"start": at("10:30"), "resource_ids": ids}})
    assert too_soon.status_code == 409  # 12 km × 1.3 ÷ 20 km/h = 47 min travel
    ok = await client.post("/api/v1/bookings", headers=h, json={"request_id": str(rb.id), "slot": {"start": at("11:10"), "resource_ids": ids}})
    assert ok.status_code == 201, ok.json()
    assert ok.json()["reserved_from"] >= end_a  # outbound leg starts after A's job
    assert ok.json()["reserved_to"] > ok.json()["job_end"]  # return leg to depot reserved
    assert await overlaps(db) == 0


async def test_state_machine_and_roles(owner_db, client):
    db = owner_db
    mgr, mech = await fx.user(db), await fx.user(db, Role.mechanic)
    v = await fx.village(db, lat=22.7533, lng=75.8937)
    await fx.fleet(db, 1, 1, 1)
    r = await fx.request(db, v)
    await db.commit()
    assert (await client.post("/api/v1/bookings", headers=fx.auth(mech), json={"request_id": str(r.id)})).status_code == 403
    b = (await client.post("/api/v1/bookings", headers=fx.auth(mgr), json={"request_id": str(r.id)})).json()
    bad = await client.patch(f"/api/v1/bookings/{b['id']}", headers=fx.auth(mgr), json={"to_state": "closed"})
    assert bad.status_code == 409 and bad.json()["code"] == "INVALID_TRANSITION"
    no_reason = await client.patch(f"/api/v1/bookings/{b['id']}", headers=fx.auth(mgr), json={"to_state": "cancelled"})
    assert no_reason.json()["code"] == "REASON_REQUIRED"
    ok = await client.patch(f"/api/v1/bookings/{b['id']}", headers=fx.auth(mgr), json={"to_state": "cancelled", "reason": "Rain"})
    assert ok.json()["state"] == "cancelled" and ok.json()["resources"] == []
