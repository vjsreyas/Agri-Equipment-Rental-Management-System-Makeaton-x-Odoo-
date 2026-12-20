#!/usr/bin/env python3
"""New farmer (real WhatsApp number) -> request -> booking -> operator works the job -> OTP sent to the farmer's WhatsApp. Stops before confirm."""
import sys, time, uuid
from datetime import datetime, timedelta, timezone
src = open(__file__.replace("demo_whatsapp_otp", "simulate_job_and_payment")).read()
exec("import json, re, subprocess, urllib.request, urllib.error\nBASE = 'http://localhost:8000/api/v1'\ndef call" + src.split("def call", 1)[1].split("run = uuid")[0])
PHONE, NAME = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else "Demo Farmer")
run = uuid.uuid4().hex[:6]
mgr = call("POST", "/auth/login", {"username": "manager@dharti.local", "password": "manager123"})["access_token"]
village = sql("SELECT id FROM village ORDER BY name LIMIT 1")
day = (datetime.now() + timedelta(days=1)).date().isoformat()
r = call("POST", "/requests", {"village_id": village, "name": NAME, "source": "walk_in", "phone": PHONE, "service_code": "rotavator",
         "area_value": "5", "area_unit": "acre", "preferred_from": day, "preferred_to": day}, mgr, f"w-{run}")
b = call("POST", "/bookings", {"request_id": r["id"], "on_conflict": "waitlist"}, mgr, f"wb-{run}")
j = sql(f"SELECT id FROM job WHERE booking_id='{b['id']}'")
p = sql(f"SELECT u.phone FROM job j JOIN staff_user u ON u.resource_id=j.operator_id WHERE j.id='{j}'")
op = call("POST", "/auth/operator-login", {"phone": p, "pin": "1234"})["access_token"]
t = datetime.now(timezone.utc) - timedelta(hours=8)
for k, m, kw in [("start_travel", 0, {}), ("arrive", 10, {}), ("meter_start", 15, {"meter_value": "1204.0", "ocr_value": "1204.0"}),
        ("start_work", 20, {}), ("area", 120, {"area_value": "5", "area_unit": "acre"}), ("meter_end", 320, {"meter_value": "1209.0"}), ("end_work", 320, {})]:
    call("POST", f"/op/jobs/{j}/events", {"type": k, "at": (t + timedelta(minutes=m)).isoformat(), "client_key": f"{run}-{k}", **kw}, op); time.sleep(.2)
call("POST", f"/op/jobs/{j}/otp", token=op)
time.sleep(5)
print("booking", b["ref"], "| job", j, "| operator", p, "PIN 1234")
print(sql(f"SELECT state, left(coalesce(last_error,''),120), provider_msg_id IS NOT NULL FROM outbox_message WHERE to_phone='{PHONE}' AND template='otp' ORDER BY created_at DESC LIMIT 1"))
