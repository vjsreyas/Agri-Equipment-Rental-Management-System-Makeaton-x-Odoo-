#!/usr/bin/env python3
"""Prepare live-demo data: (A) a job waiting for the operator, (B) a finished job with an UNPAID invoice + farmer bill link."""
import json, re, subprocess, sys, time, urllib.request, urllib.error, uuid
from datetime import datetime, timedelta, timezone
exec(open(__file__.replace("demo_prepare", "simulate_job_and_payment")).read().split("run = uuid")[0].split("BASE =")[0])
BASE = "http://localhost:8000/api/v1"; PHONE = "+919826012345"
exec("def call" + open(__file__.replace("demo_prepare", "simulate_job_and_payment")).read().split("def call", 1)[1].split("run = uuid")[0])
run = uuid.uuid4().hex[:6]
mgr = call("POST", "/auth/login", {"username": "manager@dharti.local", "password": "manager123"})["access_token"]
village = sql("SELECT id FROM village ORDER BY name LIMIT 1")
day = (datetime.now() + timedelta(days=1)).date().isoformat()
def book(tag):
    r = call("POST", "/requests", {"village_id": village, "source": "walk_in", "phone": PHONE, "service_code": "rotavator", "area_value": "5",
             "area_unit": "acre", "preferred_from": day, "preferred_to": day}, mgr, f"d-{run}-{tag}")
    b = call("POST", "/bookings", {"request_id": r["id"], "on_conflict": "waitlist"}, mgr, f"db-{run}-{tag}")
    j = sql(f"SELECT id FROM job WHERE booking_id='{b['id']}'")
    p = sql(f"SELECT u.phone FROM job j JOIN staff_user u ON u.resource_id=j.operator_id WHERE j.id='{j}'")
    return b, j, p
b, j, p = book("b")
op = call("POST", "/auth/operator-login", {"phone": p, "pin": "1234"})["access_token"]
t = datetime.now(timezone.utc) - timedelta(hours=8)
for i, (k, m, kw) in enumerate([("start_travel", 0, {}), ("arrive", 10, {}), ("meter_start", 15, {"meter_value": "1204.0", "ocr_value": "1204.0"}),
        ("start_work", 20, {}), ("area", 120, {"area_value": "5", "area_unit": "acre"}), ("meter_end", 320, {"meter_value": "1209.0"}), ("end_work", 320, {})]):
    call("POST", f"/op/jobs/{j}/events", {"type": k, "at": (t + timedelta(minutes=m)).isoformat(), "client_key": f"{run}-{k}", **kw}, op); time.sleep(.2)
call("POST", f"/op/jobs/{j}/otp", token=op)
otp = re.search(r": (\d{4}) ", sql("SELECT body FROM outbox_message WHERE template='otp' ORDER BY created_at DESC LIMIT 1")).group(1)
call("POST", f"/op/jobs/{j}/confirm", {"method": "otp", "otp": otp}, op)
inv = call("POST", f"/jobs/{j}/invoice", {}, mgr)
b2, j2, p2 = book("a")
print(json.dumps({"bill_url": inv["bill_url"], "bill_ref": b["ref"], "waiting_booking": b2["ref"], "operator_phone": p2, "pin": "1234"}))
