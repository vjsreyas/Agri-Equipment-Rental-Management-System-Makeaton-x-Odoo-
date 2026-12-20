#!/usr/bin/env python3
"""Live simulation: farmer request -> booking -> operator does the job -> OTP verify -> invoice -> farmer payment link -> UPI payment.
Run against a running stack:  python3 scripts/simulate_job_and_payment.py
"""
import json, re, subprocess, sys, time, urllib.request, urllib.error, uuid
from datetime import datetime, timedelta, timezone

BASE = "http://localhost:8000/api/v1"
PHONE = "+919826012345"


def call(method, path, body=None, token=None, key=None):
    h = {"Content-Type": "application/json"}
    if token: h["Authorization"] = f"Bearer {token}"
    if key: h["Idempotency-Key"] = key
    req = urllib.request.Request(path if path.startswith("http") else BASE + path, method=method, headers=h,
                                 data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read()
            return json.loads(raw) if raw and r.headers.get_content_type() == "application/json" else raw
    except urllib.error.HTTPError as e:
        print("  !! HTTP", e.code, e.read().decode()[:400]); sys.exit(1)


def step(t): print(f"\n\033[1;32m== {t}\033[0m")
def say(k, v): print(f"  {k:<18}{v}")
def rupees(p): return f"Rs {p/100:,.2f}"


def sql(q):
    return subprocess.run(["docker", "exec", "dharti-db-1", "psql", "-U", "dharti", "-d", "dharti", "-Atc", q],
                          capture_output=True, text=True).stdout.strip()


run = uuid.uuid4().hex[:6]
step("1. Manager logs in, enters farmer's request (walk-in)")
mgr = call("POST", "/auth/login", {"username": "manager@dharti.local", "password": "manager123"})["access_token"]
tomorrow = (datetime.now() + timedelta(days=3)).date().isoformat()
village = sql(f"SELECT id FROM village ORDER BY name LIMIT 1")
req = call("POST", "/requests", {"village_id": village, "source": "walk_in", "phone": PHONE, "service_code": "rotavator", "area_value": "5",
           "area_unit": "acre", "preferred_from": tomorrow, "preferred_to": tomorrow}, mgr, f"sim-req-{run}")
say("request", req.get("ref", req["id"]))

step("2. Booking confirmed (tractor + rotavator + operator reserved together)")
bk = call("POST", "/bookings", {"request_id": req["id"], "on_conflict": "waitlist"}, mgr, f"sim-bk-{run}")
say("booking", f'{bk["ref"]}  state={bk["state"]}')
job_id = sql(f"SELECT id FROM job WHERE booking_id = '{bk['id']}'")
op_phone = sql(f"SELECT u.phone FROM job j JOIN staff_user u ON u.resource_id = j.operator_id WHERE j.id = '{job_id}'")
say("operator phone", op_phone)

step("3. Operator logs in on phone and sees the job")
op = call("POST", "/auth/operator-login", {"phone": op_phone, "pin": "1234"})["access_token"]
jobs = call("GET", "/op/jobs", token=op)
say("jobs today/tmrw", len(jobs["items"]))

step("4. Operator works the job (travel, arrive, meter, work, area, end)")
t = datetime.now(timezone.utc) - timedelta(hours=8)
def ev(kind, mins, **kw):
    r = call("POST", f"/op/jobs/{job_id}/events", {"type": kind, "at": (t + timedelta(minutes=mins)).isoformat(),
             "client_key": f"{run}-{kind}", **kw}, op)
    say(kind, f'job state -> {r.get("state")}'); time.sleep(0.2)
ev("start_travel", 0); ev("arrive", 10)
ev("meter_start", 15, meter_value="1204.0", ocr_value="1204.0"); ev("start_work", 20)
ev("area", 120, area_value="5", area_unit="acre")
ev("meter_end", 320, meter_value="1209.0"); ev("end_work", 320)

step("5. Farmer receives OTP on WhatsApp, tells operator, job verified")
call("POST", f"/op/jobs/{job_id}/otp", token=op)
body = sql("SELECT body FROM outbox_message WHERE template='otp' ORDER BY created_at DESC LIMIT 1")
say("WhatsApp to farmer", body)
otp = re.search(r"(\d{4})", body.split("कोड:")[-1]).group(1)
r = call("POST", f"/op/jobs/{job_id}/confirm", {"method": "otp", "otp": otp}, op)
say("job", f'state={r.get("state")}')

step("6. Manager generates invoice from verified job")
inv = call("POST", f"/jobs/{job_id}/invoice", {}, mgr)
say("invoice", f'{inv.get("number", inv["id"])}  total={rupees(inv["total_paise"])}')
for ln in inv["lines"]: say("  line", f'{ln["description"]}  {rupees(ln["amount_paise"])}')

step("7. Farmer's payment link (public, signed, no login)")
say("Hindi bill", inv["bill_url"]); say("PDF", inv.get("pdf_url"))
local = lambda u: BASE + "/p/" + u.split("/p/", 1)[1]
bill = call("GET", local(inv["bill_url"]))
say("bill shows", f'balance={rupees(bill.get("balance_paise", inv["balance_paise"]))}')
say("UPI QR payload", bill.get("upi_qr_payload") or [v for k, v in bill.items() if "upi" in k])
pdf = call("GET", local(inv["pdf_url"] or inv["bill_url"] + "/pdf"))
say("PDF bytes", len(pdf))
say("reminder msg", sql("SELECT body FROM outbox_message WHERE body LIKE '%http%' ORDER BY created_at DESC LIMIT 1"))

step("8. Farmer pays via UPI, staff record it, ledger settles")
farmer_id = inv["farmer"]["id"] if isinstance(inv.get("farmer"), dict) else inv["farmer_id"]
pay = call("POST", "/payments", {"farmer_id": farmer_id, "method": "upi", "amount_paise": inv["total_paise"],
           "upi_ref": f"4123{int(time.time())}", "allocations": [{"invoice_id": inv["id"], "amount_paise": inv["total_paise"]}]}, mgr, f"sim-pay-{run}")
say("payment", f'{rupees(pay["amount_paise"])} via {pay["method"]}')
after = call("GET", f"/invoices/{inv['id']}", token=mgr)
say("invoice now", f'state={after["state"]} paid={rupees(after["paid_paise"])} balance={rupees(after["balance_paise"])}')
print("\n\033[1;32mSimulation complete.\033[0m")
