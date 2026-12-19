"""Scenario helpers for phase 3 tests: a small fleet, booked jobs, and a driver that runs the operator flow."""
import re
import uuid
from datetime import timedelta
from decimal import Decimal
from types import SimpleNamespace

from sqlalchemy import text

from app.auth.models import StaffUser
from app.core.enums import ResourceKind as RK, Role
from app.core.security import hash_secret
from app.core.timeutil import ist_at, ist_today, utcnow
from app.fleet.models import Compatibility, OperatorAuth, Resource
from tests import factories as fx

TOMORROW = ist_today() + timedelta(days=1)


def at(hhmm, day=None):
    return ist_at(day or TOMORROW, hhmm)


async def world(db, tractors=1, rotavators=1, operators=1, combines=0, straws=0, lat=22.7533, lng=75.8937, tag=""):
    w = SimpleNamespace()
    w.village = await fx.village(db, name=f"Rampur{tag}", lat=lat, lng=lng)
    w.mgr = await fx.user(db)
    mk = lambda kind, code: Resource(kind=kind, code=f"{tag}{code}", name=f"{tag}{code} unit")  # noqa: E731
    w.tractors = [mk(RK.tractor, f"T-{i:02d}") for i in range(tractors)]
    w.rotavators = [mk(RK.rotavator, f"RT-{i:02d}") for i in range(rotavators)]
    w.combines = [mk(RK.combine, f"CH-{i:02d}") for i in range(combines)]
    w.straws = [mk(RK.straw_reaper, f"SR-{i:02d}") for i in range(straws)]
    w.op_res = [mk(RK.operator, f"OP-{i:02d}") for i in range(operators)]
    db.add_all(w.tractors + w.rotavators + w.combines + w.straws + w.op_res)
    await db.flush()
    for t in w.tractors:
        for i in w.rotavators + w.straws:
            db.add(Compatibility(tractor_id=t.id, implement_id=i.id))
    for o in w.op_res:
        for k in (RK.tractor, RK.combine):
            db.add(OperatorAuth(operator_id=o.id, resource_kind=k))
    w.ops = []
    for o in w.op_res:
        u = StaffUser(name=o.name, phone=f"+91{uuid.uuid4().int % 10**10:010d}", role=Role.operator, pin_hash=hash_secret("1234"), resource_id=o.id)
        db.add(u)
        w.ops.append(u)
    await db.flush()
    return w


async def book(client, db, w, service="rotavator", start="09:00", day=None, acres="5", phone=None, req_day=None):
    r = await fx.request(db, w.village, acres=acres, service=service, phone=phone, day=req_day)
    await db.commit()
    res = await client.post("/api/v1/bookings", headers=fx.auth(w.mgr), json={"request_id": str(r.id), "slot": {"start": at(start, day).isoformat()}})
    assert res.status_code == 201, res.json()
    b = res.json()
    job_id = (await db.execute(text("SELECT id FROM job WHERE booking_id = :b"), {"b": b["id"]})).scalar_one()
    return b, job_id


def ev(kind, when, **kw):
    return {"type": kind, "at": when.isoformat(), "client_key": uuid.uuid4().hex, **{k: str(v) if isinstance(v, Decimal) else v for k, v in kw.items()}}


async def post_ev(client, opu, job_id, kind, when, ok=True, **kw):
    r = await client.post(f"/api/v1/op/jobs/{job_id}/events", headers=fx.auth(opu), json=ev(kind, when, **kw))
    if ok:
        assert r.status_code == 200, r.json()
    return r


async def read_otp(db) -> str:
    body = (await db.execute(text("SELECT body FROM outbox_message WHERE template = 'otp' ORDER BY created_at DESC LIMIT 1"))).scalar_one()
    return re.search(r"कोड: (\d{4})", body).group(1)


async def work(client, opu, job_id, m0="1204.0", m1="1209.0", acres="5", base=None, downtime_min=None):
    """Travel -> arrive -> meter -> work -> (downtime) -> area -> meter end -> end work. Leaves the job WORK_ENDED."""
    t = base or (utcnow() - timedelta(hours=20))
    hrs = Decimal(m1) - Decimal(m0)
    await post_ev(client, opu, job_id, "start_travel", t)
    await post_ev(client, opu, job_id, "arrive", t + timedelta(minutes=10))
    await post_ev(client, opu, job_id, "meter_start", t + timedelta(minutes=15), meter_value=m0, ocr_value=m0)
    await post_ev(client, opu, job_id, "start_work", t + timedelta(minutes=20))
    if downtime_min:
        await post_ev(client, opu, job_id, "downtime", t + timedelta(minutes=60), downtime_reason="stuck", downtime_minutes=downtime_min)
    await post_ev(client, opu, job_id, "area", t + timedelta(hours=1), area_value=acres, area_unit="acre")
    end = t + timedelta(minutes=20) + timedelta(hours=float(hrs))
    await post_ev(client, opu, job_id, "meter_end", end, meter_value=m1)
    return await post_ev(client, opu, job_id, "end_work", end)


async def verify(client, db, opu, job_id):
    h = fx.auth(opu)
    r = await client.post(f"/api/v1/op/jobs/{job_id}/otp", headers=h)
    assert r.status_code == 200, r.json()
    r = await client.post(f"/api/v1/op/jobs/{job_id}/confirm", headers=h, json={"method": "otp", "otp": await read_otp(db)})
    assert r.status_code == 200, r.json()
    return r.json()


async def done_job(client, db, w, **kw):
    """Book, run and verify one job; returns (booking json, job id, operator user)."""
    bk = {k: kw.pop(k) for k in ("service", "start", "day", "phone") if k in kw}
    if "acres" in kw:
        bk["acres"] = kw["acres"]
    b, job_id = await book(client, db, w, **bk)
    rid = (await db.execute(text("SELECT operator_id FROM job WHERE id = :j"), {"j": job_id})).scalar_one()
    opu = next(u for u in w.ops if u.resource_id == rid)
    await work(client, opu, job_id, **kw)
    await verify(client, db, opu, job_id)
    return b, job_id, opu


async def invoice(client, w, job_id, **body):
    r = await client.post(f"/api/v1/jobs/{job_id}/invoice", headers=fx.auth(w.mgr), json=body)
    assert r.status_code == 201, r.json()
    return r.json()
