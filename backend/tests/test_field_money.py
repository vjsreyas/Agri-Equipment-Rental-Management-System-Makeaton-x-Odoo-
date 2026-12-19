"""AT-11..AT-25: field ops, tools, maintenance, money, analytics (+ weather hold, return-leg restore, EMI/subsidy, bills)."""
from datetime import timedelta
from decimal import Decimal

from sqlalchemy import select, text

from app.billing.models import WageRule
from app.core.enums import ResourceKind as RK, Role
from app.core.timeutil import ist_today, utcnow
from app.fleet.models import Resource, Compatibility
from app.maintenance.models import ServicePlan
from app.tools.models import ToolCheckout
from app.worker.__main__ import run_one
from tests import factories as fx
from tests.ops import TOMORROW, at, book, done_job, ev, invoice, post_ev, verify, work, world
from app.notify.sender import send_outbox


def rel(u):
    return "/api/v1" + u.split("/api/v1")[1]


async def count(db, sql, **p):
    return (await db.execute(text(sql), p)).scalar()


async def drain():
    while await run_one():
        pass
    await send_outbox()


# ------------------------------------------------------------------ AT-11 / AT-12 / AT-13
async def test_at11_meter_hours_minus_approved_non_billable_is_4000_rupees(owner_db, client):
    db = owner_db
    w = await world(db)
    b, job_id = await book(client, db, w)
    opu = w.ops[0]
    await work(client, opu, job_id, "1204.0", "1209.0", acres="5", downtime_min=60)
    await verify(client, db, opu, job_id)
    mgr = fx.auth(w.mgr)
    job = (await client.get(f"/api/v1/jobs/{job_id}", headers=mgr)).json()
    assert job["state"] == "verified" and job["hours"] == "5.0" and job["otp_status"] == "verified"
    assert job["billable_hours"] == "5.0"  # unapproved downtime is still billable
    dt = job["downtime"][0]
    assert dt["billable"] is False and dt["approved_by"] is None
    patched = await client.patch(f"/api/v1/downtime/{dt['id']}", headers=mgr, json={"approve": True, "billable": False})
    assert patched.status_code == 200 and patched.json()["approved_by"]
    assert (await client.get(f"/api/v1/jobs/{job_id}", headers=mgr)).json()["billable_hours"] == "4.0"
    inv = await invoice(client, w, job_id)
    assert inv["total_paise"] == 400000 and inv["lines"][0]["qty"] == "4.000" and inv["lines"][0]["rate_paise"] == 100000
    kinds = {e["kind"] for e in inv["lines"][0]["evidence"]}
    assert {"meter_start", "meter_end", "field", "confirmation"} <= kinds
    assert inv["balance_paise"] == 400000 and inv["tax_note"] == "No GST applicable"
    again = await client.post(f"/api/v1/jobs/{job_id}/invoice", headers=mgr, json={})
    assert again.status_code == 409  # one invoice per job
    assert await count(db, "SELECT balance_paise FROM v_farmer_balance WHERE farmer_id = :f", f=b["farmer"]["id"]) == 400000
    assert (await client.get("/api/v1/op/jobs", headers=fx.auth(opu))).json()["items"] == []  # verified jobs leave the operator's list


async def test_at12_end_meter_lower_than_start_cannot_finalise(owner_db, client):
    db = owner_db
    w = await world(db)
    b, job_id = await book(client, db, w)
    opu, t = w.ops[0], utcnow() - timedelta(hours=10)
    for kind, mins, kw in (("start_travel", 0, {}), ("arrive", 5, {}), ("meter_start", 6, {"meter_value": "1204.0"}), ("start_work", 7, {})):
        await post_ev(client, opu, job_id, kind, t + timedelta(minutes=mins), **kw)
    bad = await post_ev(client, opu, job_id, "meter_end", t + timedelta(hours=2), ok=False, meter_value="1203.5")
    assert bad.status_code == 422 and bad.json()["code"] == "VALIDATION_FAILED"
    eq = await post_ev(client, opu, job_id, "meter_end", t + timedelta(hours=2), ok=False, meter_value="1204.0")
    assert eq.status_code == 422
    early = await post_ev(client, opu, job_id, "end_work", t + timedelta(hours=2), ok=False)  # no end meter / area yet
    assert early.status_code == 422 and early.json()["details"]["required"]
    assert (await db.execute(text("SELECT state FROM job WHERE id = :j"), {"j": job_id})).scalar() == "working"
    from sqlalchemy.exc import DBAPIError
    try:  # and the database refuses it too
        await db.execute(text("UPDATE job SET meter_end = 1.0 WHERE id = :j"), {"j": job_id})
        raise AssertionError("constraint missing")
    except DBAPIError:
        await db.rollback()


async def test_at13_farmer_refuses_goes_to_disputed_no_invoice(owner_db, client):
    db = owner_db
    w = await world(db)
    b, job_id = await book(client, db, w)
    opu = w.ops[0]
    await work(client, opu, job_id, "10.0", "13.0", acres="3")
    r = await client.post(f"/api/v1/op/jobs/{job_id}/confirm", headers=fx.auth(opu), json={"method": "refused"})
    assert r.status_code == 422 and r.json()["code"] == "REASON_REQUIRED"
    r = await client.post(f"/api/v1/op/jobs/{job_id}/confirm", headers=fx.auth(opu), json={"method": "refused", "refusal_reason": "Says 2 acres only"})
    assert r.status_code == 200 and r.json()["state"] == "disputed"
    row = (await db.execute(text("SELECT state, meter_start, meter_end FROM job WHERE id = :j"), {"j": job_id})).one()
    assert row == ("disputed", Decimal("10.0"), Decimal("13.0"))  # both readings kept
    assert (await db.execute(text("SELECT state FROM booking WHERE id = :b"), {"b": b["id"]})).scalar() == "disputed"
    inv = await client.post(f"/api/v1/jobs/{job_id}/invoice", headers=fx.auth(w.mgr), json={})
    assert inv.status_code == 409 and inv.json()["code"] == "INVALID_TRANSITION"
    assert await count(db, "SELECT count(*) FROM invoice") == 0
    ds = (await client.get("/api/v1/disputes", headers=fx.auth(w.mgr))).json()["items"]
    assert len(ds) == 1 and ds[0]["job_id"] == str(job_id)
    res = await client.patch(f"/api/v1/disputes/{ds[0]['id']}", headers=fx.auth(w.mgr),
                             json={"resolution": "Re-measured 2.5 acres", "acres_agreed": "2.5", "hours_agreed": "2.0"})
    assert res.status_code == 200 and res.json()["state"] == "resolved"
    inv = await invoice(client, w, job_id)
    assert inv["lines"][0]["qty"] == "2.000"  # 3 h on the meter, 1 h cut by the settlement


# ------------------------------------------------------------------ AT-14
async def test_at14_offline_closeout_synced_twice_is_one_record(owner_db, client):
    db = owner_db
    w = await world(db)
    b, job_id = await book(client, db, w)
    opu, t = w.ops[0], utcnow() - timedelta(hours=9)
    res_before = await count(db, "SELECT count(*) FROM reservation WHERE status = 'active'")
    steps = [("start_travel", 0, {}), ("arrive", 5, {}), ("meter_start", 6, {"meter_value": "500.0", "ocr_value": "500.0"}),
             ("start_work", 7, {}), ("area", 60, {"area_value": "4", "area_unit": "acre"}), ("meter_end", 240, {"meter_value": "504.0"}),
             ("end_work", 241, {})]
    drafts = [{"client_key": f"dev1-{k}", "kind": "event", "job_id": str(job_id), "created_at": t.isoformat(),
               "event": {**ev(k, t + timedelta(minutes=m), **kw), "client_key": f"dev1-{k}"}} for k, m, kw in steps]
    body = {"device_id": "pixel-op1", "drafts": drafts}
    first = await client.post("/api/v1/op/sync", headers=fx.auth(opu), json=body)
    assert first.status_code == 200 and [r["status"] for r in first.json()["results"]] == ["applied"] * 7
    ev_count = await count(db, "SELECT count(*) FROM job_evidence")
    second = await client.post("/api/v1/op/sync", headers=fx.auth(opu), json=body)
    assert [r["status"] for r in second.json()["results"]] == ["duplicate"] * 7
    assert await count(db, "SELECT count(*) FROM job") == 1 and await count(db, "SELECT count(*) FROM job_evidence") == ev_count == 3
    assert await count(db, "SELECT count(*) FROM reservation WHERE status = 'active'") == res_before  # sync never moves reservations
    row = (await db.execute(text("SELECT state, meter_start, meter_end, acres_done FROM job"))).one()
    assert row == ("work_ended", Decimal("500.0"), Decimal("504.0"), Decimal("4.000"))
    bad = await client.post("/api/v1/op/sync", headers=fx.auth(opu), json={"device_id": "d", "drafts": [
        {"client_key": "dev1-late", "kind": "event", "job_id": str(job_id), "created_at": t.isoformat(),
         "event": {**ev("start_travel", t), "client_key": "dev1-late"}}]})
    assert bad.json()["results"][0]["status"] == "rejected" and bad.json()["results"][0]["error"]["code"] == "INVALID_TRANSITION"


# ------------------------------------------------------------------ AT-15
async def test_at15_diesel_fill_shared_across_two_jobs_splits_by_hours(owner_db, client):
    db = owner_db
    w = await world(db)
    b1, j1 = await book(client, db, w, start="08:00")
    b2, j2 = await book(client, db, w, start="14:00")
    opu = w.ops[0]
    assert (await db.execute(text("SELECT count(DISTINCT primary_resource_id) FROM job"))).scalar() == 1  # same tractor
    base = utcnow() - timedelta(hours=40)
    await work(client, opu, j1, "100.0", "103.0", acres="3", base=base)
    await work(client, opu, j2, "103.0", "104.0", acres="1", base=base + timedelta(hours=6))
    tractor = w.tractors[0]
    fill = {"resource_id": str(tractor.id), "litres": "30.00", "price_per_litre_paise": 9500, "meter": "104.0", "filled_at": utcnow().isoformat(),
            "client_key": "fuel-1"}
    r = await client.post("/api/v1/op/fuel", headers=fx.auth(opu), json=fill)
    assert r.status_code == 201, r.json()
    out = r.json()
    assert out["total_paise"] == 285000
    amounts = sorted(a["amount_paise"] for a in out["allocations"])
    assert amounts == [71250, 213750] and sum(amounts) == out["total_paise"]  # 3 h : 1 h, exact to the paisa
    assert sorted(a["share"] for a in out["allocations"]) == ["0.250000", "0.750000"]
    again = await client.post("/api/v1/op/fuel", headers=fx.auth(opu), json={**fill, "litres": "10.00", "client_key": "fuel-2",
                                                                              "filled_at": (utcnow() + timedelta(minutes=5)).isoformat()})
    assert again.json()["allocations"] == []  # those jobs already carry a fill: never counted twice
    replay = await client.post("/api/v1/op/fuel", headers=fx.auth(opu), json=fill)
    assert replay.json()["id"] == out["id"] and await count(db, "SELECT count(*) FROM fuel_entry") == 2
    assert await count(db, "SELECT SUM(amount_paise) FROM fuel_allocation") == 285000
    other = await world(db, tag="X")
    await db.commit()
    nope = await client.post("/api/v1/op/fuel", headers=fx.auth(other.ops[0]), json={**fill, "client_key": "x"})
    assert nope.status_code == 403  # not their machine


async def test_unusual_diesel_consumption_is_flagged(owner_db, client):
    db = owner_db
    w = await world(db)
    b, job_id = await book(client, db, w)
    opu, t0 = w.ops[0], utcnow() - timedelta(days=5)
    for i, (litres, meter) in enumerate([("20", "100.0"), ("30", "110.0"), ("30", "120.0"), ("60", "130.0")]):
        r = await client.post("/api/v1/op/fuel", headers=fx.auth(opu), json={
            "resource_id": str(w.tractors[0].id), "litres": litres, "price_per_litre_paise": 9000, "meter": meter,
            "filled_at": (t0 + timedelta(days=i)).isoformat(), "client_key": f"f{i}"})
        assert r.status_code == 201, r.json()
    flags = [e["unusual"] for e in sorted((await client.get("/api/v1/fuel", headers=fx.auth(w.mgr))).json()["items"], key=lambda x: x["filled_at"])]
    assert flags == [False, False, False, True]  # 3.0 L/h, 3.0 L/h, then 6.0 L/h
    assert (await client.get("/api/v1/fuel?unusual=true", headers=fx.auth(w.mgr))).json()["items"][0]["litres_per_hour"] == "6.00"


# ------------------------------------------------------------------ AT-16 / AT-17 tools
async def tool_world(db):
    mgr = await fx.user(db)
    v = await fx.village(db)
    tool = Resource(kind=RK.tool, code="TL-SP-01", name="Battery sprayer")
    db.add(tool)
    from app.farmers.models import Farmer
    f = Farmer(name="Ramu Patel", phone="+919826000111", village_id=v.id)
    db.add(f)
    await db.commit()
    return mgr, tool, f


async def checkout_in_past(client, db, mgr, tool, f, out_days=5, due_days=3):
    r = await client.post(f"/api/v1/tools/{tool.id}/checkout", headers=fx.auth(mgr), json={
        "farmer_id": str(f.id), "due_at": (utcnow() + timedelta(days=1)).isoformat(), "condition": "good", "deposit_paise": 100000})
    assert r.status_code == 201, r.json()
    await db.execute(text("UPDATE tool_checkout SET out_at = now() - make_interval(days => :o), due_at = now() - make_interval(days => :d)"),
                     {"o": out_days, "d": due_days})
    await db.commit()
    return r.json()


async def test_at16_tool_three_days_late_with_agreed_damage_refunds_750(owner_db, client):
    db = owner_db
    mgr, tool, f = await tool_world(db)
    co = await checkout_in_past(client, db, mgr, tool, f)
    assert await count(db, "SELECT held_paise FROM v_deposit_balance WHERE farmer_id = :f", f=f.id) == 100000
    r = await client.post(f"/api/v1/tools/{tool.id}/checkin", headers=fx.auth(mgr), json={
        "condition": "damaged", "damage_paise": 25000, "damage_agreed": True, "note": "Nozzle cracked"})
    assert r.status_code == 200, r.json()
    out = r.json()
    assert (out["rental_days"], out["late_days"]) == (5, 3)
    assert (out["rent_paise"], out["late_paise"], out["damage_paise"], out["refund_paise"]) == (150000, 90000, 25000, 75000)
    inv = (await client.get(f"/api/v1/invoices/{out['invoice_id']}", headers=fx.auth(mgr))).json()
    lines = {x["kind"]: x["amount_paise"] for x in inv["lines"]}
    assert lines == {"tool_rent": 150000, "late_days": 90000, "damage": 25000}  # late days are their own line
    assert await count(db, "SELECT held_paise FROM v_deposit_balance WHERE farmer_id = :f", f=f.id) == 0
    assert await count(db, "SELECT -SUM(amount_paise) FROM ledger_entry WHERE account = 'refund'") == 75000
    assert await count(db, "SELECT -SUM(amount_paise) FROM ledger_entry WHERE account = 'revenue'") == 265000  # deposit never revenue
    assert await count(db, "SELECT balance_paise FROM v_farmer_balance WHERE farmer_id = :f", f=f.id) == 240000  # rent + late stay owed
    assert inv["balance_paise"] == 240000
    assert (await db.execute(text("SELECT status FROM resource WHERE id = :t"), {"t": tool.id})).scalar() == "down"  # damaged tool is out of service
    assert (await client.get("/api/v1/tools?status=damaged", headers=fx.auth(mgr))).json()["items"][0]["code"] == "TL-SP-01"
    again = await client.post(f"/api/v1/tools/{tool.id}/checkin", headers=fx.auth(mgr), json={"condition": "good"})
    assert again.status_code == 409 and co["id"]


async def test_tool_damage_not_agreed_holds_deposit_until_dispute_resolved(owner_db, client):
    db = owner_db
    mgr, tool, f = await tool_world(db)
    await checkout_in_past(client, db, mgr, tool, f, out_days=2, due_days=0)
    r = await client.post(f"/api/v1/tools/{tool.id}/checkin", headers=fx.auth(mgr), json={"condition": "damaged", "damage_paise": 40000})
    assert r.json()["refund_paise"] is None and r.json()["damage_paise"] == 0
    assert await count(db, "SELECT held_paise FROM v_deposit_balance WHERE farmer_id = :f", f=f.id) == 100000
    assert (await client.get("/api/v1/tools/summary", headers=fx.auth(mgr))).json()["damage_disputes_open"] == 1
    d = (await client.get("/api/v1/disputes", headers=fx.auth(mgr))).json()["items"][0]
    assert d["checkout_id"]
    res = await client.patch(f"/api/v1/disputes/{d['id']}", headers=fx.auth(mgr), json={"resolution": "Agreed 300", "damage_paise": 30000})
    assert res.status_code == 200
    assert await count(db, "SELECT held_paise FROM v_deposit_balance WHERE farmer_id = :f", f=f.id) == 0
    assert await count(db, "SELECT -SUM(amount_paise) FROM ledger_entry WHERE account = 'refund'") == 70000


async def test_at17_overdue_tool_listed_reminded_daily_callback_after_three_days(owner_db, client):
    db = owner_db
    mgr, tool, f = await tool_world(db)
    await checkout_in_past(client, db, mgr, tool, f, out_days=6, due_days=4)
    items = (await client.get("/api/v1/tools?status=overdue", headers=fx.auth(mgr))).json()["items"]
    assert [i["code"] for i in items] == ["TL-SP-01"] and items[0]["current_checkout"]["days_overdue"] == 4
    s = (await client.get("/api/v1/tools/summary", headers=fx.auth(mgr))).json()
    assert s["overdue"] == 1 and s["out"] == 1
    from app.core.jobqueue import enqueue
    from app.core.db import SessionLocal
    for _ in range(2):  # the scan twice on the same day: one reminder, one callback
        async with SessionLocal() as s2:
            from app.tools.service import overdue_scan
            await overdue_scan(s2)
            await s2.commit()
    await send_outbox()
    msgs = (await db.execute(text("SELECT body FROM outbox_message WHERE template = 'tool_overdue'"))).scalars().all()
    assert len(msgs) == 1 and "4 दिन" in msgs[0]
    assert (await db.execute(text("SELECT reason FROM callback_task"))).scalars().all() == ["tool_overdue"]
    assert enqueue


# ------------------------------------------------------------------ AT-18 breakdown + weather
async def combine_world(db, combines=2):
    w = await world(db, tractors=0, rotavators=0, combines=combines)
    return w


async def test_at18_combine_breakdown_blocks_machine_lists_three_bookings_delay_messages_after_approval(owner_db, client):
    db = owner_db
    w = await combine_world(db)
    mech = await fx.user(db, Role.mechanic)
    bookings = []
    for i in range(3):
        b, job_id = await book(client, db, w, service="combine", start="08:00", day=TOMORROW + timedelta(days=i), acres="4")
        bookings.append(b)
    assert {x["resources"][0]["code"] for x in bookings} == {"CH-00"}
    opu = w.ops[0]
    rep = await client.post("/api/v1/op/breakdown", headers=fx.auth(opu), json={"resource_id": str(w.combines[0].id), "reason": "Belt broken",
                                                                                 "client_key": "bd-1"})
    assert rep.status_code == 201, rep.json()
    out = rep.json()
    assert out["resource"]["code"] == "CH-00" and len(out["affected"]) == 3
    assert all(a["alternatives"] and not a["notified"] for a in out["affected"])
    assert {r["code"] for a in out["affected"] for alt in a["alternatives"] for r in alt["resources"] if r["kind"] == "combine"} == {"CH-01"}
    assert (await db.execute(text("SELECT status FROM resource WHERE code = 'CH-00'"))).scalar() == "down"
    assert await count(db, "SELECT count(*) FROM audit_event WHERE action = 'machine.breakdown'") == 1  # staff alert (SSE + audit)
    assert await count(db, "SELECT count(*) FROM outbox_message WHERE template = 'delay_notice'") == 0  # nothing to farmers yet
    again = await client.post("/api/v1/op/breakdown", headers=fx.auth(opu), json={"resource_id": str(w.combines[0].id), "reason": "Belt broken",
                                                                                   "client_key": "bd-1"})
    assert again.json()["ticket_id"] == out["ticket_id"] and await count(db, "SELECT count(*) FROM service_ticket") == 1
    # a new request can no longer be slotted on the blocked machine
    r = await fx.request(db, w.village, service="combine", acres="2")
    await db.commit()
    opts = (await client.post(f"/api/v1/requests/{r.id}/slots", headers=fx.auth(w.mgr), json={})).json()["options"]
    assert opts and all(res["code"] != "CH-00" for o in opts for res in o["resources"])
    tid = out["ticket_id"]
    assert (await client.post(f"/api/v1/tickets/{tid}/notify-farmers", headers=fx.auth(mech), json={"booking_ids": [bookings[0]["id"]]})).status_code == 403
    ids = [a["booking_id"] for a in out["affected"]]
    n = await client.post(f"/api/v1/tickets/{tid}/notify-farmers", headers=fx.auth(w.mgr), json={"booking_ids": ids})
    assert n.json()["queued"] == 3
    n2 = await client.post(f"/api/v1/tickets/{tid}/notify-farmers", headers=fx.auth(w.mgr), json={"booking_ids": ids})
    assert n2.status_code == 200 and await count(db, "SELECT count(*) FROM outbox_message WHERE template = 'delay_notice'") == 3  # deduped
    await drain()
    assert await count(db, "SELECT count(*) FROM outbox_message WHERE template = 'delay_notice' AND state = 'sent'") == 3
    # repair log, then only the manager releases
    part = (await client.post("/api/v1/parts", headers=fx.auth(mech), json={"name": "Belt B-62", "unit_cost_paise": 180000, "opening_qty": 2,
                                                                             "fits_kinds": ["combine"], "reorder_level": 2})).json()
    assert part["qty_in_stock"] == 2 and part["below_reorder"] is True
    early = await client.post(f"/api/v1/tickets/{tid}/release", headers=fx.auth(w.mgr))
    assert early.status_code == 409 and early.json()["code"] == "INVALID_TRANSITION"
    p = await client.patch(f"/api/v1/tickets/{tid}", headers=fx.auth(mech), json={
        "state": "resolved", "labour_paise": 50000, "parts": [{"part_id": part["id"], "qty": 1}], "notes": "Belt replaced"})
    assert p.status_code == 200 and p.json()["parts"][0]["qty"] == 1 and p.json()["labour_paise"] == 50000
    assert (await client.get("/api/v1/parts", headers=fx.auth(mech))).json()["items"][0]["qty_in_stock"] == 1
    assert (await client.post(f"/api/v1/tickets/{tid}/release", headers=fx.auth(mech))).status_code == 403
    rel = await client.post(f"/api/v1/tickets/{tid}/release", headers=fx.auth(w.mgr))
    assert rel.status_code == 200 and rel.json()["state"] == "released"
    assert (await db.execute(text("SELECT status FROM resource WHERE code = 'CH-00'"))).scalar() == "active"


async def test_at19_machine_80_hours_past_service_is_overdue_with_booking_warning(owner_db, client):
    db = owner_db
    w = await world(db)
    t = w.tractors[0]
    t.engine_hours = Decimal("1130.0")
    db.add(ServicePlan(resource_id=t.id, interval_hours=Decimal(250), interval_days=365, last_service_hours=Decimal(800),
                       last_service_on=ist_today() - timedelta(days=10)))
    r = await fx.request(db, w.village, service="rotavator", acres="2")
    await db.commit()
    card = next(i for i in (await client.get("/api/v1/fleet", headers=fx.auth(w.mgr))).json()["items"] if i["resource"]["code"] == "T-00")
    assert card["service_status"] == "overdue" and card["hours_overdue"] == "80.0" and card["next_service_hours"] == "1050.0"
    opts = (await client.post(f"/api/v1/requests/{r.id}/slots", headers=fx.auth(w.mgr), json={})).json()["options"]
    assert opts and "service_overdue:T-00" in opts[0]["warnings"]
    assert (await client.get("/api/v1/fleet?status=overdue", headers=fx.auth(w.mgr))).json()["items"][0]["resource"]["code"] == "T-00"
    owner = await fx.user(db, Role.owner)
    await db.commit()
    assert (await client.patch("/api/v1/settings", headers=fx.auth(owner), json={"overdue_service_policy": "block"})).status_code == 200
    blocked = await client.post(f"/api/v1/requests/{r.id}/slots", headers=fx.auth(w.mgr), json={})
    assert blocked.json()["options"] == []  # the configurable rule blocks it
    assert Compatibility


async def test_at20_combine_job_verified_creates_one_straw_reaper_request_and_offer(owner_db, client):
    db = owner_db
    w = await world(db, tractors=1, rotavators=0, combines=1, straws=1)
    b, job_id, opu = await done_job(client, db, w, service="combine", acres="6", m0="900.0", m1="906.0")
    assert (await db.execute(text("SELECT state FROM booking WHERE id = :b"), {"b": b["id"]})).scalar() == "verified"
    assert (await db.execute(text("SELECT engine_hours FROM resource WHERE code = 'CH-00'"))).scalar() == Decimal("906.0")  # from the verified reading
    await drain()
    rows = (await db.execute(text("SELECT service_code, state, origin_job_id, acres FROM request WHERE service_code = 'straw_reaper'"))).all()
    assert len(rows) == 1, rows
    assert rows[0][1] == "ready" and rows[0][2] == job_id and rows[0][3] == Decimal("6.000"), rows
    assert await count(db, "SELECT count(*) FROM booking WHERE service_id = (SELECT id FROM service WHERE code = 'straw_reaper')") == 0  # a request, not a booking
    offers = (await db.execute(text("SELECT body FROM outbox_message WHERE template = 'straw_reaper_offer'"))).scalars().all()
    assert len(offers) == 1 and "किसान सम्मान निधि" in offers[0]
    from app.core.db import SessionLocal
    from app.scheduling import followups
    async with SessionLocal() as s2:  # re-verify / second prompt for the same field and season
        assert await followups.straw_reaper_prompt(s2, job_id) is None
        await s2.commit()
    assert await count(db, "SELECT count(*) FROM request WHERE service_code = 'straw_reaper'") == 1
    assert await count(db, "SELECT count(*) FROM outbox_message WHERE template = 'straw_reaper_offer'") == 1


async def test_weather_hold_interrupts_proposes_and_notifies_only_after_approval(owner_db, client):
    db = owner_db
    w = await world(db, tractors=2, rotavators=2, operators=2)
    b1, _ = await book(client, db, w, start="08:00")
    b2, _ = await book(client, db, w, start="11:00")
    mgr = fx.auth(w.mgr)
    r = await client.post("/api/v1/weather-holds", headers=mgr, json={"on_date": TOMORROW.isoformat(), "village_ids": [str(w.village.id)],
                                                                      "note": "Heavy rain"})
    assert r.status_code == 201, r.json()
    hold = r.json()
    assert {a["booking_id"] for a in hold["affected"]} == {b1["id"], b2["id"]} and len(hold["proposals"]) == 2 and not hold["approved"]
    assert all(p["start"] >= at("00:00", TOMORROW + timedelta(days=1)).isoformat().replace("+00:00", "Z") for p in hold["proposals"])
    assert (await client.get(f"/api/v1/bookings/{b1['id']}", headers=mgr)).json()["state"] == "interrupted"
    assert await count(db, "SELECT count(*) FROM reservation WHERE status = 'active'") == 0
    assert await count(db, "SELECT count(*) FROM outbox_message WHERE template = 'weather_hold'") == 0
    assert await count(db, "SELECT count(*) FROM job_queue WHERE kind = 'promote_waitlist'") == 0  # the freed slots are not re-offered into the rain
    ok = await client.post(f"/api/v1/weather-holds/{hold['id']}/approve", headers=mgr)
    assert ok.status_code == 200 and ok.json()["approved"] and {a["outcome"] for a in ok.json()["affected"]} == {"notified"}
    assert await count(db, "SELECT count(*) FROM outbox_message WHERE template = 'weather_hold'") == 2
    assert (await client.post(f"/api/v1/weather-holds/{hold['id']}/approve", headers=mgr)).status_code == 409


async def test_cancelling_a_chained_job_restores_the_previous_jobs_return_leg(owner_db, client):
    db = owner_db
    w = await world(db, lat=22.95, lng=76.10)  # ~30 km from the depot, so every job has a return leg
    b1, _ = await book(client, db, w, start="09:00", acres="2")
    legs = lambda: db.execute(text("""SELECT count(*) FROM reservation WHERE booking_id = :b AND kind = 'travel' AND leg = 'return'
                                      AND status = 'active'"""), {"b": b1["id"]})  # noqa: E731
    assert (await legs()).scalar() >= 1
    r2 = await fx.request(db, w.village, service="rotavator", acres="2")
    await db.commit()
    mgr = fx.auth(w.mgr)
    opts = (await client.post(f"/api/v1/requests/{r2.id}/slots", headers=mgr, json={})).json()["options"]
    nxt = next((o for o in opts if o["start"] >= b1["job_end"]), None)
    assert nxt, (b1["job_end"], [o["start"] for o in opts])
    b2 = (await client.post("/api/v1/bookings", headers=mgr, json={"request_id": str(r2.id), "slot": {"start": nxt["start"]}})).json()
    assert b2["state"] == "confirmed"
    assert (await legs()).scalar() == 0  # the chained job took over that time
    c = await client.patch(f"/api/v1/bookings/{b2['id']}", headers=mgr, json={"to_state": "cancelled", "reason": "Farmer cancelled"})
    assert c.status_code == 200, c.json()
    assert (await legs()).scalar() >= 1  # restored
    assert (await db.execute(text("""SELECT count(*) FROM reservation a JOIN reservation b ON a.resource_id = b.resource_id AND a.id < b.id
        AND a.slot && b.slot WHERE a.status <> 'released' AND b.status <> 'released'"""))).scalar() == 0


# ------------------------------------------------------------------ AT-21..AT-23 money
async def test_at21_invoice_12700_payment_3000_leaves_9700(owner_db, client):
    db = owner_db
    w = await world(db)
    owner = await fx.user(db, Role.owner)
    await db.commit()
    b, job_id, opu = await done_job(client, db, w, m0="1000.0", m1="1012.7", acres="12")
    inv = await invoice(client, w, job_id, payment_terms="after_mandi", due_on=(ist_today() + timedelta(days=60)).isoformat())
    assert inv["total_paise"] == 1270000 and inv["payment_terms"] == "after_mandi"
    mgr = fx.auth(w.mgr)
    pay = await client.post("/api/v1/payments", headers=mgr, json={"farmer_id": b["farmer"]["id"], "method": "upi", "amount_paise": 300000,
                                                                  "upi_ref": "412398765432"})
    assert pay.status_code == 201, pay.json()
    p = pay.json()
    assert p["verified"] is True and p["balance_after_paise"] == 970000 and p["allocations"][0]["amount_paise"] == 300000 and p["unallocated_paise"] == 0
    assert (await client.get(f"/api/v1/invoices/{inv['id']}", headers=mgr)).json()["balance_paise"] == 970000
    k = (await client.get("/api/v1/khata", headers=mgr)).json()["items"]
    assert [(x["balance_paise"], x["ageing"]["d0_30_paise"]) for x in k] == [(970000, 970000)]
    st = (await client.get(f"/api/v1/farmers/{b['farmer']['id']}/statement", headers=mgr)).json()
    assert (st["total_billed_paise"], st["total_paid_paise"], st["balance_paise"]) == (1270000, 300000, 970000) and st["lines"][-1]["balance_paise"] == 970000
    col = (await client.get("/api/v1/analytics/collections?range=today", headers=fx.auth(owner))).json()
    assert (col["earned_paise"], col["collected_paise"], col["outstanding_paise"]) == (1270000, 300000, 970000)  # earned is not cash
    assert col["deposits_held_paise"] == 0 and col["by_village"][0]["outstanding_paise"] == 970000
    cash_only = await client.post("/api/v1/payments", headers=mgr, json={"farmer_id": b["farmer"]["id"], "method": "upi", "amount_paise": 100})
    assert cash_only.status_code == 422  # a UPI payment needs its reference


async def test_at22_payment_allocated_oldest_invoice_first_and_reconciles(owner_db, client):
    db = owner_db
    w = await world(db)
    mgr = fx.auth(w.mgr)
    b1, j1, _ = await done_job(client, db, w, start="08:00", phone="+919826000777", m0="10.0", m1="14.0")  # 4 h = 400000
    inv1 = await invoice(client, w, j1)
    b2, j2, _ = await done_job(client, db, w, start="14:00", phone="+919826000777", m0="14.0", m1="20.0")  # 6 h = 600000
    inv2 = await invoice(client, w, j2)
    assert inv1["total_paise"] == 400000 and inv2["total_paise"] == 600000
    farmer = b1["farmer"]["id"]
    assert b2["farmer"]["id"] == farmer
    r = await client.post("/api/v1/payments", headers=mgr, json={"farmer_id": farmer, "method": "cash", "amount_paise": 700000})
    assert [(a["invoice_number"], a["amount_paise"]) for a in r.json()["allocations"]] == [(inv1["number"], 400000), (inv2["number"], 300000)]
    assert (await client.get(f"/api/v1/invoices/{inv1['id']}", headers=mgr)).json()["balance_paise"] == 0
    assert (await client.get(f"/api/v1/invoices/{inv2['id']}", headers=mgr)).json()["balance_paise"] == 300000
    ledger = await count(db, "SELECT SUM(amount_paise) FROM ledger_entry WHERE account = 'farmer_receivable' AND farmer_id = :f", f=farmer)
    assert ledger == await count(db, "SELECT balance_paise FROM v_farmer_balance WHERE farmer_id = :f", f=farmer) == 300000
    assert await count(db, "SELECT SUM(amount_paise) FROM ledger_entry") == 0  # every entry group balances
    over = await client.post("/api/v1/payments", headers=mgr, json={"farmer_id": farmer, "method": "cash", "amount_paise": 500000, "allocations": [
        {"invoice_id": inv2["id"], "amount_paise": 400000}]})
    assert over.status_code == 422
    adv = await client.post("/api/v1/payments", headers=mgr, json={"farmer_id": farmer, "method": "cash", "amount_paise": 500000})
    assert adv.json()["unallocated_paise"] == 200000 and adv.json()["balance_after_paise"] == -200000  # advance, never lost


async def test_at23_correcting_a_payment_is_a_reversal_original_untouched(owner_db, client):
    db = owner_db
    w = await world(db)
    owner = await fx.user(db, Role.owner)
    await db.commit()
    b, job_id, _ = await done_job(client, db, w, m0="10.0", m1="14.0")
    inv = await invoice(client, w, job_id)
    mgr, own = fx.auth(w.mgr), fx.auth(owner)
    pay = (await client.post("/api/v1/payments", headers=mgr, json={"farmer_id": b["farmer"]["id"], "method": "cash", "amount_paise": 400000})).json()
    before = (await db.execute(text("SELECT id, amount_paise, account FROM ledger_entry WHERE ref_type = 'payment' ORDER BY id"))).all()
    assert (await client.post("/api/v1/ledger/reversal", headers=mgr, json={"payment_id": pay["id"], "reason": "Wrong farmer"})).status_code == 403
    rev = await client.post("/api/v1/ledger/reversal", headers=own, json={"payment_id": pay["id"], "reason": "UPI ref typed wrong"})
    assert rev.status_code == 201, rev.json()
    assert rev.json()["balance_after_paise"] == 400000 and len(rev.json()["reversal_entry_ids"]) == 2
    after = (await db.execute(text("SELECT id, amount_paise, account FROM ledger_entry WHERE ref_type = 'payment' ORDER BY id"))).all()
    assert after == before  # original rows untouched
    rows = (await db.execute(text("SELECT amount_paise, reason, actor_id, reverses_id FROM ledger_entry WHERE ref_type = 'reversal'"))).all()
    assert len(rows) == 2 and all(r[1] == "UPI ref typed wrong" and r[2] == owner.id and r[3] for r in rows)
    assert sorted(r[0] for r in rows) == [-400000, 400000]
    assert (await client.get(f"/api/v1/invoices/{inv['id']}", headers=mgr)).json()["balance_paise"] == 400000  # the allocation no longer counts
    assert (await client.post("/api/v1/ledger/reversal", headers=own, json={"payment_id": pay["id"], "reason": "again"})).status_code == 409
    voided = await client.post(f"/api/v1/invoices/{inv['id']}/void", headers=own, json={"reason": "Duplicate invoice"})
    assert voided.status_code == 200 and voided.json()["state"] == "void" and voided.json()["balance_paise"] == 0
    assert await count(db, "SELECT balance_paise FROM v_farmer_balance WHERE farmer_id = :f", f=b["farmer"]["id"]) == 0
    wo = await client.post("/api/v1/ledger/write-off", headers=own, json={"farmer_id": b["farmer"]["id"], "amount_paise": 5, "reason": "x1"})
    assert wo.status_code in (409, 422)  # nothing left to write off


async def test_due_reminders_on_due_date_then_weekly(owner_db, client):
    db = owner_db
    w = await world(db)
    b, job_id, _ = await done_job(client, db, w, m0="10.0", m1="12.0")
    await invoice(client, w, job_id, payment_terms="after_mandi", due_on=ist_today().isoformat())
    from app.core.db import SessionLocal
    from app.scheduling.followups import dues_reminders
    for _ in range(2):
        async with SessionLocal() as s2:
            await dues_reminders(s2)
            await s2.commit()
    assert await count(db, "SELECT count(*) FROM outbox_message WHERE template = 'due_reminder'") == 1
    await db.execute(text("UPDATE outbox_message SET dedupe_key = 'old', created_at = now() - interval '8 days' WHERE template = 'due_reminder'"))
    await db.commit()
    async with SessionLocal() as s2:
        await dues_reminders(s2)
        await s2.commit()
    assert await count(db, "SELECT count(*) FROM outbox_message WHERE template = 'due_reminder'") == 2
    rem = (await client.get("/api/v1/reminders", headers=fx.auth(w.mgr))).json()["items"]
    assert len(rem) == 2 and rem[0]["template"] == "due_reminder"


# ------------------------------------------------------------------ AT-24 analytics
async def test_at24_owner_analytics_per_machine_village_dues_and_season(owner_db, client):
    db = owner_db
    w = await world(db)
    owner = await fx.user(db, Role.owner)
    db.add(WageRule(operator_id=w.op_res[0].id, per_hour_paise=10000))
    await db.commit()
    b, job_id, opu = await done_job(client, db, w, m0="1000.0", m1="1012.7", acres="12")
    await invoice(client, w, job_id)
    await client.post("/api/v1/payments", headers=fx.auth(w.mgr), json={"farmer_id": b["farmer"]["id"], "method": "cash", "amount_paise": 300000})
    fuel = await client.post("/api/v1/op/fuel", headers=fx.auth(opu), json={
        "resource_id": str(w.tractors[0].id), "litres": "30", "price_per_litre_paise": 9500, "filled_at": utcnow().isoformat(), "client_key": "a24"})
    assert fuel.status_code == 201
    own = fx.auth(owner)
    tk = (await client.post("/api/v1/tickets", headers=fx.auth(w.mgr), json={"resource_id": str(w.tractors[0].id), "kind": "preventive", "reason": "Service"})).json()
    await client.patch(f"/api/v1/tickets/{tk['id']}", headers=fx.auth(w.mgr), json={"state": "resolved", "labour_paise": 50000})
    await client.post(f"/api/v1/tickets/{tk['id']}/release", headers=fx.auth(w.mgr))
    exp = await client.post("/api/v1/expenses", headers=own, json={"resource_id": str(w.tractors[0].id), "category": "tyre", "amount_paise": 20000,
                                                                    "spent_on": ist_today().isoformat()})
    assert exp.status_code == 201 and exp.json()["approved"]
    q = f"range=custom&from={ist_today() - timedelta(days=3)}&to={ist_today()}"
    fl = (await client.get(f"/api/v1/analytics/fleet?{q}", headers=own)).json()
    m = next(i for i in fl["items"] if i["resource"]["code"] == "T-00")
    assert m["revenue_paise"] == 1270000
    assert m["cost_breakdown"] == {"diesel_paise": 285000, "wages_paise": 127000, "maintenance_paise": 50000, "other_paise": 20000}
    assert m["running_cost_paise"] == 482000 and m["contribution_paise"] == 788000
    assert m["hours_working"] == "12.7" and Decimal(m["hours_available"]) > 12 and "shift hours" in m["utilisation_denominator"]
    assert m["utilisation_pct"] == round(float(Decimal(m["hours_working"]) / Decimal(m["hours_available"]) * 100), 1)
    assert m["emi_paise"] == 0 and m["diesel_l_per_hour"] == "2.36"
    col = (await client.get(f"/api/v1/analytics/collections?{q}", headers=own)).json()
    assert col["by_village"][0]["village"]["name"] == "Rampur" and col["by_village"][0]["outstanding_paise"] == 970000
    se = (await client.get(f"/api/v1/analytics/season?{q}", headers=own)).json()
    assert se["revenue_by_service_month"][0]["service_code"] == "rotavator" and se["revenue_by_service_month"][0]["revenue_paise"] == 1270000
    assert se["top_villages"][0]["village"]["name"] == "Rampur" and se["machines"][0]["resource"]["code"] == "T-00"
    pr = (await client.get(f"/api/v1/payroll?period_start={ist_today() - timedelta(days=3)}&period_end={ist_today()}", headers=own)).json()
    assert pr["lines"][0]["overtime_hours"] == "4.70" and pr["lines"][0]["amount_paise"] == 8 * 10000 + 70500
    td = (await client.get("/api/v1/analytics/today", headers=own)).json()
    assert td["earned_today_paise"] == 1270000 and td["collected_today_paise"] == 300000
    home = (await client.get("/api/v1/today", headers=fx.auth(w.mgr))).json()
    assert home["counters"]["machines_down"] == 0 and isinstance(home["actions"], list)
    csv = await client.get(f"/api/v1/exports/fleet.csv?{q}", headers=own)
    assert csv.headers["content-type"].startswith("text/csv") and "T-00,1270000,285000" in csv.text
    assert (await client.get("/api/v1/analytics/fleet", headers=fx.auth(w.mgr))).status_code == 403  # owner only
    sh = await client.post("/api/v1/share", headers=own, json={"view": "collections", "range": "today"})
    assert sh.status_code == 201 and sh.json()["sent_to"] == owner.phone
    snap = await client.get(rel(sh.json()["url"]))
    assert snap.status_code == 200, (sh.json(), snap.text)
    assert snap.status_code == 200 and snap.json()["collections"]["earned_paise"] == 1270000
    assert (await client.get(rel(sh.json()["url"]) + "x")).status_code == 404
    assert await count(db, "SELECT count(*) FROM outbox_message WHERE template = 'owner_snapshot'") == 1


async def test_public_hindi_bill_and_pdf(owner_db, client):
    db = owner_db
    w = await world(db)
    b, job_id, _ = await done_job(client, db, w, m0="1000.0", m1="1004.0")
    inv = await invoice(client, w, job_id)
    path = rel(inv["bill_url"])
    resp = await client.get(path)  # no login
    assert resp.status_code == 200, (path, resp.text)
    bill = resp.json()
    assert bill["total_paise"] == 400000 and bill["balance_paise"] == 400000 and bill["tax_note_hi"] == "कोई GST लागू नहीं"
    assert bill["lines"][0]["service_hi"] and bill["lines"][0]["unit_hi"] == "घंटा" and "*" in bill["phone_masked"]
    assert b["farmer"]["phone"] not in str(bill) and "upi://pay" in bill["upi_qr_payload"] and "am=4000.00" in bill["upi_qr_payload"]
    pdf = await client.get(rel(inv["pdf_url"]))
    assert pdf.status_code == 200 and pdf.headers["content-type"] == "application/pdf" and pdf.content.startswith(b"%PDF") and len(pdf.content) > 2000
    assert (await client.get(path[:-3] + "abc")).status_code == 404  # tampered token
    st = (await client.get(f"/api/v1/farmers/{b['farmer']['id']}/statement", headers=fx.auth(w.mgr))).json()
    assert (await client.get(rel(st["bill_url"]))).json()["total_paise"] == 400000


# ------------------------------------------------------------------ AT-25
async def test_at25_operator_cannot_touch_another_operators_job(owner_db, client):
    db = owner_db
    w = await world(db, tractors=2, rotavators=2, operators=2)
    b1, j1 = await book(client, db, w, start="08:00")
    b2, j2 = await book(client, db, w, start="08:00")
    owners = {j1: (await db.execute(text("SELECT operator_id FROM job WHERE id = :j"), {"j": j1})).scalar(),
              j2: (await db.execute(text("SELECT operator_id FROM job WHERE id = :j"), {"j": j2})).scalar()}
    assert owners[j1] != owners[j2]
    mine = next(u for u in w.ops if u.resource_id == owners[j1])
    other = next(u for u in w.ops if u.resource_id == owners[j2])
    e = ev("start_travel", utcnow())
    assert (await client.post(f"/api/v1/op/jobs/{j1}/events", headers=fx.auth(other), json=e)).status_code == 403
    assert (await client.post(f"/api/v1/op/jobs/{j1}/otp", headers=fx.auth(other))).status_code == 403
    assert (await client.post(f"/api/v1/op/jobs/{j1}/confirm", headers=fx.auth(other), json={"method": "tap_photo"})).status_code == 403
    assert (await client.post(f"/api/v1/op/jobs/{j1}/events", headers=fx.auth(mine), json=e)).status_code == 200
    mine_list = (await client.get("/api/v1/op/jobs", headers=fx.auth(mine))).json()["items"]
    assert [i["id"] for i in mine_list] == [str(j1)]
    sync = await client.post("/api/v1/op/sync", headers=fx.auth(other), json={"device_id": "d", "drafts": [
        {"client_key": "x1", "kind": "event", "job_id": str(j1), "created_at": utcnow().isoformat(), "event": {**ev("arrive", utcnow()), "client_key": "x1"}}]})
    assert sync.json()["results"][0]["status"] == "rejected" and sync.json()["results"][0]["error"]["code"] == "FORBIDDEN"
    assert (await client.get("/api/v1/jobs", headers=fx.auth(other))).status_code == 403  # staff-only listing
    assert b1 and b2


# ------------------------------------------------------------------ EMI + subsidy
async def test_emi_and_subsidy_tracking_never_assumes_approval(owner_db, client):
    db = owner_db
    w = await world(db)
    owner = await fx.user(db, Role.owner)
    await db.commit()
    own = fx.auth(owner)
    rid = str(w.tractors[0].id)
    loan = await client.post("/api/v1/loans", headers=own, json={"resource_id": rid, "lender": "SBI Agri", "emi_paise": 1850000, "due_day": 5,
                                                                "start_on": (ist_today() - timedelta(days=100)).isoformat()})
    assert loan.status_code == 201 and loan.json()["overdue"] is True  # nothing paid yet
    paid = ist_today().isoformat()
    ok = await client.patch(f"/api/v1/loans/{loan.json()['id']}", headers=own, json={"paid_through": paid})
    assert ok.json()["overdue"] is False and ok.json()["next_due_on"] > paid
    assert (await client.patch(f"/api/v1/loans/{loan.json()['id']}", headers=own,
                               json={"paid_through": (ist_today() - timedelta(days=40)).isoformat()})).status_code == 422
    assert (await client.get("/api/v1/loans", headers=fx.auth(w.mgr))).status_code == 403
    c = await client.post("/api/v1/subsidy-claims", headers=own, json={"resource_id": rid, "scheme": "SMAM 40%", "rate_pct": 40, "amount_paise": 1000000000})
    assert c.status_code == 201 and c.json()["state"] == "draft" and c.json()["rate_pct"] == 40.0
    cid = c.json()["id"]
    skip = await client.patch(f"/api/v1/subsidy-claims/{cid}", headers=own, json={"to_state": "approved"})
    assert skip.status_code == 409 and skip.json()["code"] == "INVALID_TRANSITION"
    assert (await client.patch(f"/api/v1/subsidy-claims/{cid}", headers=own, json={"to_state": "submitted"})).status_code == 422  # needs documents
    for to in ("submitted", "under_review", "approved", "disbursed"):
        r = await client.patch(f"/api/v1/subsidy-claims/{cid}", headers=own, json={"to_state": to, "docs": ["subsidy_doc/2026/12/19/a.pdf"]})
        assert r.status_code == 200 and r.json()["state"] == to
    assert r.json()["disbursed_on"] and r.json()["allowed_transitions"] == []
    se = (await client.get("/api/v1/analytics/season?range=today", headers=own)).json()
    assert se["emis"][0]["lender"] == "SBI Agri" and se["subsidies"][0]["state"] == "disbursed"


async def test_no_route_is_mocked_any_more(owner_db, client):
    from app.main import app
    paths = app.openapi()["paths"]
    mocked = [f"{m.upper()} {p}" for p, ops in paths.items() for m, o in ops.items() if o.get("x-mock")]
    assert mocked == []
    assert select and ToolCheckout
