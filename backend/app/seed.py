"""Demo seed: `python -m app.seed` (runs as the DB owner; wipes and reloads everything).

SEED_SCENARIO=rain adds 3 hired-in seed drills so the AT-06 demo (20 requests on 8 tractors) confirms exactly 8.
"""
import asyncio
import os
import random
import uuid
from datetime import date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app import models_all  # noqa: F401
from app.auth.models import StaffUser
from app.billing.models import (Invoice, InvoiceLine, LedgerEntry, LoanEmi, Payment, PaymentAllocation, SubsidyClaim, WageRule)
from app.config import service as cfg
from app.core.config import settings
from app.core.db import Base
from app.core.enums import (BillingUnit, BookingState, ConfirmMethod, InboundSource, InvoiceLineKind, InvoiceState, JobState,
                            LandUnit, LedgerAccount, PaymentMethod, PaymentTerms, RequestState, ReservationKind, ResourceKind,
                            Role, ServiceCode, SubsidyState, TicketKind, TicketState, ToolCondition)
from app.core.security import hash_secret
from app.core.timeutil import ist_at, ist_today
from app.farmers.models import DistrictLandUnit, Farmer, FarmerGroup, Field, Village
from app.fleet.models import Compatibility, OperatorAuth, Resource
from app.intake.models import CallbackTask, InboundEvent, Request
from app.jobs.models import Job
from app.maintenance.models import Part, PartMovement, ServicePlan, ServiceTicket
from app.scheduling import service as sched
from app.scheduling.models import Booking, Reservation, Service, Tariff
from app.tools.models import ToolCheckout

SERVICES = [
    # code, name, name_hi, bundle, unit, acres/hour, setup
    (ServiceCode.rotavator, "Tractor + Rotavator", "ट्रैक्टर + रोटावेटर", ["tractor", "rotavator", "operator"], BillingUnit.hour, "1.000", 15),
    (ServiceCode.seed_drill, "Seed Drill", "सीड ड्रिल", ["tractor", "seed_drill", "operator"], BillingUnit.acre, "2.000", 20),
    (ServiceCode.combine, "Combine Harvester", "कंबाइन हार्वेस्टर", ["combine", "operator"], BillingUnit.acre, "1.500", 20),
    (ServiceCode.straw_reaper, "Straw Reaper", "स्ट्रॉ रीपर", ["tractor", "straw_reaper", "operator"], BillingUnit.acre, "1.500", 15),
    (ServiceCode.small_tool, "Small Tools", "छोटे औज़ार", ["tool"], BillingUnit.day, None, 0),
]
RATES = {ServiceCode.rotavator: (100000, 0), ServiceCode.seed_drill: (90000, 0), ServiceCode.combine: (200000, 0),
         ServiceCode.straw_reaper: (120000, 0), ServiceCode.small_tool: (30000, 100000)}
SEASONS = [("kharif-2026", date(2026, 6, 1), date(2026, 10, 31)), ("rabi-2026", date(2026, 11, 1), date(2027, 3, 31)),
           ("zaid-2027", date(2027, 4, 1), date(2027, 5, 31)), ("kharif-2027", date(2027, 6, 1), date(2027, 10, 31))]
UNITS = {"Indore": "0.6250", "Dewas": "0.6250", "Ujjain": "0.6000", "Dhar": "0.5000"}
VILLAGES = [("Rampur", "रामपुर"), ("Sanwer", "सांवेर"), ("Kampel", "कम्पेल"), ("Simrol", "सिमरोल"), ("Pigdamber", "पिगडम्बर"),
            ("Manpur", "मानपुर"), ("Gautampura", "गौतमपुरा"), ("Betma", "बेटमा"), ("Hatod", "हातोद"), ("Khudel", "खुडैल"),
            ("Tillore", "तिल्लौर"), ("Badgonda", "बड़गोंदा"), ("Dharnavad", "धरनावद"), ("Jamli", "जामली"), ("Asrawad", "असरावद"),
            ("Bhagora", "भगोरा"), ("Sinhasa", "सिंहासा"), ("Palda", "पालदा"), ("Bisnawada", "बिसनावदा"), ("Kadwali", "कड़वाली"),
            ("Ralamandal", "रालामंडल"), ("Nevri", "नेवरी"), ("Kodariya", "कोदरिया"), ("Bhicholi", "भिचोली"), ("Umaria", "उमरिया"),
            ("Bardari", "बरदरी"), ("Pipliya", "पिपलिया"), ("Machla", "मचला"), ("Jamburdi", "जम्बूड़ी"), ("Navda", "नावदा"),
            ("Hingoniya", "हिंगोनिया"), ("Pedmi", "पेडमी"), ("Ajnod", "अजनोद"), ("Datoda", "दतोदा"), ("Kalaria", "कलारिया"),
            ("Shivni", "शिवनी"), ("Baroli", "बरोली"), ("Panod", "पनोद"), ("Chapda", "चापड़ा"), ("Gawli Palasia", "गवली पलासिया")]
FIRST = ["Ramu", "Shyam", "Mohan", "Suresh", "Gopal", "Rajesh", "Mahesh", "Dinesh", "Kailash", "Bhagirath", "Prakash", "Rameshwar",
         "Lakhan", "Devi Singh", "Jagdish", "Om Prakash", "Kamla", "Sita", "Radha", "Savitri", "Bherulal", "Nandkishore", "Mangilal",
         "Hukum Singh", "Ratan"]
LAST = ["Patel", "Yadav", "Chouhan", "Patidar", "Thakur", "Verma", "Malviya", "Choudhary", "Solanki", "Mukati"]
OPERATORS = ["Suresh Yadav", "Ramesh Chouhan", "Ajay Patidar", "Vikram Thakur", "Sunil Verma", "Manoj Malviya", "Rakesh Solanki",
             "Pappu Yadav", "Dilip Mukati", "Santosh Patel"]


async def seed_reference(db) -> dict:
    """Services, seasonal tariffs and district land units (also used by tests)."""
    svc = {}
    for code, name, hi, bundle, unit, rate, setup in SERVICES:
        s = Service(code=code, name=name, name_hi=hi, bundle=bundle, billing_unit=unit,
                    work_rate_acres_per_hour=Decimal(rate) if rate else None, setup_minutes=setup)
        db.add(s)
        svc[code] = s
    await db.flush()
    for code, s in svc.items():
        r, dep = RATES[code]
        for season, a, b in SEASONS:
            db.add(Tariff(service_id=s.id, season=season, rate_paise=r, deposit_paise=dep, valid_from=a, valid_to=b))
    for district, bigha in UNITS.items():
        for unit, f in ((LandUnit.bigha, bigha), (LandUnit.acre, "1.0000"), (LandUnit.hectare, "2.4711")):
            db.add(DistrictLandUnit(district=district, unit=unit, acres_per_unit=Decimal(f)))
    await db.flush()
    return svc


async def wipe(db) -> None:
    tables = ", ".join(t.name for t in Base.metadata.sorted_tables)
    await db.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
    for seq, start in (("request_ref_seq", 1001), ("booking_ref_seq", 5001), ("invoice_no_seq", 1), ("ticket_ref_seq", 101)):
        await db.execute(text(f"ALTER SEQUENCE {seq} RESTART WITH {start}"))


def ledger(db, group, farmer_id, rows, ref_type, ref_id, actor_id, resource_id=None):
    for account, amount in rows:
        db.add(LedgerEntry(account=account, farmer_id=farmer_id, amount_paise=amount, ref_type=ref_type, ref_id=ref_id,
                           entry_group=group, actor_id=actor_id, resource_id=resource_id if account == LedgerAccount.revenue else None))


async def seed(db, scenario: str | None) -> dict:
    rnd = random.Random(42)
    await wipe(db)
    svc = await seed_reference(db)
    await cfg.put(db, "surge", {"enabled": False, "trigger_note": "100 mm rain advisory", "toggled_at": None, "toggled_by": None})

    # ---- villages
    villages = []
    for i, (n, hi) in enumerate(VILLAGES):
        district = "Indore" if i < 34 else ("Dewas" if i < 37 else "Ujjain")
        v = Village(name=n, name_hi=hi, district=district, lat=round(22.62 + rnd.random() * 0.32, 5), lng=round(75.62 + rnd.random() * 0.4, 5))
        villages.append(v)
        db.add(v)
    villages[0].lat, villages[0].lng = 22.8121, 75.7912  # Rampur (demo)
    await db.flush()

    # ---- staff
    owner = StaffUser(name="Harish Patidar", phone="+919000000001", email="owner@dharti.local", role=Role.owner,
                      password_hash=hash_secret("owner123"))
    manager = StaffUser(name="Meena Sharma", phone="+919000000002", email="manager@dharti.local", role=Role.manager,
                        password_hash=hash_secret("manager123"))
    mechanic = StaffUser(name="Iqbal Khan", phone="+919000000003", email="mechanic@dharti.local", role=Role.mechanic,
                         password_hash=hash_secret("mechanic123"))
    db.add_all([owner, manager, mechanic])

    # ---- fleet
    def res(kind, code, name, **specs):
        r = Resource(kind=kind, code=code, name=name, specs=specs, engine_hours=Decimal(specs.pop("hours", 0)))
        db.add(r)
        return r
    tractors = [res(ResourceKind.tractor, f"T-{i:02d}", m, hp=hp, hours=rnd.randint(900, 2400)) for i, (m, hp) in enumerate(
        [("Mahindra 575 DI", 47), ("Swaraj 744 FE", 48), ("Sonalika DI 745", 50), ("John Deere 5050D", 50), ("Mahindra 475 DI", 42),
         ("Massey 1035 DI", 36), ("Eicher 485", 45), ("New Holland 3630", 55)], 1)]
    rotavators = [res(ResourceKind.rotavator, f"RV-{i:02d}", "Rotavator 6 ft") for i in range(1, 4)]
    drills = [res(ResourceKind.seed_drill, f"SD-{i:02d}", "Seed drill 9-tine") for i in range(1, 6)]
    if scenario == "rain":
        drills += [res(ResourceKind.seed_drill, f"SD-H{i}", "Hired-in seed drill") for i in range(1, 4)]
    combines = [res(ResourceKind.combine, "CH-01", "Kartar 4000 combine", hours=1950),
                res(ResourceKind.combine, "CH-02", "Preet 987 combine (new, subsidy)", hours=140)]
    reapers = [res(ResourceKind.straw_reaper, f"SR-{i:02d}", "Straw reaper") for i in range(1, 3)]
    tools = [res(ResourceKind.tool, f"TL-SP-{i:02d}", "Battery sprayer 16L") for i in range(1, 11)] + \
            [res(ResourceKind.tool, f"TL-PU-{i:02d}", "Water pump 5 HP") for i in range(1, 5)]
    ops = [res(ResourceKind.operator, f"OP-{i:02d}", n) for i, n in enumerate(OPERATORS, 1)]
    await db.flush()
    for t in tractors:
        for imp in rotavators + drills + reapers:
            db.add(Compatibility(tractor_id=t.id, implement_id=imp.id))
    for i, o in enumerate(ops):
        if i < 8 or i == 9:
            db.add(OperatorAuth(operator_id=o.id, resource_kind=ResourceKind.tractor))
        if i in (0, 1, 8, 9):
            db.add(OperatorAuth(operator_id=o.id, resource_kind=ResourceKind.combine))
        db.add(StaffUser(name=o.name, phone=f"+9190000001{i + 1:02d}", role=Role.operator, pin_hash=hash_secret("1234"),
                         resource_id=o.id, language="hi"))
        db.add(WageRule(operator_id=o.id, per_hour_paise=15000, per_day_paise=None))
    # maintenance: CH-01 is 80 engine hours past its 250 h service (exception demo)
    for m in tractors + combines:
        last = m.engine_hours - (Decimal(330) if m.code == "CH-01" else Decimal(rnd.randint(20, 200)))
        db.add(ServicePlan(resource_id=m.id, interval_hours=Decimal(250), interval_days=180, last_service_hours=last,
                           last_service_on=ist_today() - timedelta(days=rnd.randint(20, 150))))
    for name, kinds, lvl, cost, qty in [("Harvester belt B-62", ["combine"], 2, 180000, 1), ("Rotavator blade", ["rotavator"], 12, 35000, 30),
                                        ("Engine oil 15W-40 (L)", ["tractor", "combine"], 20, 32000, 45), ("Oil filter", ["tractor"], 8, 45000, 6),
                                        ("Seed drill tine", ["seed_drill"], 10, 60000, 14)]:
        p = Part(name=name, fits_kinds=kinds, reorder_level=lvl, unit_cost_paise=cost)
        db.add(p)
        await db.flush()
        db.add(PartMovement(part_id=p.id, qty=qty, unit_cost_paise=cost, note="Opening stock"))
    db.add(LoanEmi(resource_id=combines[1].id, lender="SBI Agri", emi_paise=4200000, due_day=5, start_on=date(2026, 7, 5),
                   paid_through=date(2026, 11, 30)))
    db.add(LoanEmi(resource_id=tractors[7].id, lender="Mahindra Finance", emi_paise=1850000, due_day=10, start_on=date(2025, 3, 10),
                   paid_through=date(2026, 12, 10)))
    db.add(SubsidyClaim(resource_id=combines[1].id, scheme="SMAM 40% harvester", rate=Decimal("0.4000"), amount_paise=1080000000,
                        state=SubsidyState.submitted, submitted_on=date(2026, 9, 20), docs=[]))

    # ---- farmers, groups, fields
    group = FarmerGroup(name="Rampur sarpanch group", agreed_rate_rules={"discount_pct": 10})
    db.add(group)
    await db.flush()
    farmers, fields = [], []
    phones = set()
    for i in range(200):
        v = villages[0] if i < 12 else rnd.choice(villages)
        name = "Ramu Patel" if i == 0 else f"{rnd.choice(FIRST)} {rnd.choice(LAST)}"
        phone = "+919826012345" if i == 0 else f"+9198{rnd.randint(10000000, 99999999)}"
        while phone in phones:
            phone = f"+9198{rnd.randint(10000000, 99999999)}"
        phones.add(phone)
        f = Farmer(name=name, phone=phone, village_id=v.id, group_ids=[group.id] if i < 12 else [])
        db.add(f)
        farmers.append((f, v))
    await db.flush()
    group.leader_farmer_id = farmers[1][0].id
    for i, (f, v) in enumerate(farmers):
        for k in range(1 if i % 3 else 2):
            bigha = Decimal(12) if i == 0 and k == 0 else Decimal(rnd.choice([4, 6, 8, 10, 12, 15, 20]))
            factor = Decimal(UNITS[v.district])
            fl = Field(farmer_id=f.id, village_id=v.id, lineage_id=uuid.uuid4(), version=1, is_current=True,
                       label="Nadi wala khet" if k == 0 else "Sadak wala khet", raw_area=bigha, raw_unit=LandUnit.bigha,
                       district=v.district, district_factor=factor, acres=(bigha * factor).quantize(Decimal("0.001")),
                       lat=round(v.lat + rnd.uniform(-0.01, 0.01), 5), lng=round(v.lng + rnd.uniform(-0.01, 0.01), 5),
                       crop_by_season={"kharif-2026": "soybean", "rabi-2026": "wheat"})
            db.add(fl)
            fields.append((f, v, fl))
    await db.flush()

    # ---- history: kharif sowing (seed drill), soybean harvest (combine), rabi prep (rotavator) – all via confirm_booking
    async def request_for(f, v, fl, code, day, source=InboundSource.whatsapp_voice, state=RequestState.ready, received=None):
        ev = InboundEvent(source=source, provider_msg_id=f"seed-{uuid.uuid4()}", phone=f.phone, payload={"seed": True},
                          received_at=received or ist_at(day - timedelta(days=1), "18:00"))
        db.add(ev)
        await db.flush()
        r = Request(event_id=ev.id, farmer_id=f.id, field_id=fl.id, source=source, phone=f.phone, service_code=code, village_id=v.id,
                    crop=fl.crop_by_season.get("kharif-2026"), area_value=fl.raw_area, area_unit=fl.raw_unit, land_factor=fl.district_factor,
                    acres=fl.acres, preferred_from=day, preferred_to=day + timedelta(days=1), state=state, received_at=ev.received_at,
                    confidence={"village": 0.95, "area_value": 0.93, "service": 0.97, "preferred_date": 0.9}, missing_fields=[])
        db.add(r)
        await db.flush()
        return r

    history = [(ServiceCode.seed_drill, date(2026, 6, 22), 70), (ServiceCode.combine, date(2026, 10, 5), 30),
               (ServiceCode.straw_reaper, date(2026, 10, 12), 10), (ServiceCode.rotavator, date(2026, 11, 3), 40),
               (ServiceCode.seed_drill, date(2026, 11, 16), 30)]
    inv_count = 0
    for code, start_day, n in history:
        for j in range(n):
            f, v, fl = fields[rnd.randrange(len(fields))]
            day = start_day + timedelta(days=j // 6)
            r = await request_for(f, v, fl, code, day)
            try:
                async with db.begin_nested():
                    b = await sched.create_booking(db, owner, r.id, allow_past=True, notify=False)
            except Exception:  # noqa: BLE001 - fleet full that day; skip
                continue
            if b.state != BookingState.confirmed:
                continue
            job = (await db.execute(select(Job).where(Job.booking_id == b.id))).scalar_one()
            s, e = b.job_window.lower, b.job_window.upper
            hours = Decimal((e - s).total_seconds() / 3600).quantize(Decimal("0.1"))
            prim = await db.get(Resource, job.primary_resource_id)
            job.state, job.travel_started_at, job.arrived_at, job.started_at, job.ended_at = JobState.verified, s - timedelta(minutes=20), s, s, e
            job.meter_start = prim.engine_hours
            job.meter_end = prim.engine_hours + hours
            prim.engine_hours = job.meter_end
            job.acres_done, job.farmer_confirmed_at, job.confirm_method = b.acres, e + timedelta(minutes=5), ConfirmMethod.otp
            # invoice + ledger (posted), most paid partly or fully
            rate = b.quote_snapshot["rate_paise"]
            qty = hours if code == ServiceCode.rotavator else b.acres
            amount = int((Decimal(qty) * rate).to_integral_value())
            inv = Invoice(farmer_id=f.id, state=InvoiceState.posted, payment_terms=PaymentTerms.after_mandi, issued_at=e + timedelta(hours=2),
                          due_on=(e + timedelta(days=30)).date(), total_paise=amount)
            db.add(inv)
            await db.flush()
            db.add(InvoiceLine(invoice_id=inv.id, job_id=job.id, resource_id=prim.id, kind=InvoiceLineKind.service,
                               description=f"{code.value} {s.date()}", qty=Decimal(qty), unit="hour" if code == ServiceCode.rotavator else "acre",
                               rate_paise=rate, amount_paise=amount, evidence={"meter_start": str(job.meter_start), "meter_end": str(job.meter_end)}))
            ledger(db, uuid.uuid4(), f.id, [(LedgerAccount.farmer_receivable, amount), (LedgerAccount.revenue, -amount)],
                   "invoice", inv.id, owner.id, prim.id)
            b.state = BookingState.closed
            inv_count += 1
            paid = rnd.choice([amount, amount, amount // 2, 0]) if start_day < date(2026, 11, 1) else rnd.choice([amount, 0, 0])
            if paid:
                method = rnd.choice([PaymentMethod.cash, PaymentMethod.upi])
                pay = Payment(farmer_id=f.id, method=method, amount_paise=paid, received_at=e + timedelta(days=rnd.randint(3, 40)),
                              upi_ref=f"4{rnd.randint(10**10, 10**11)}" if method == PaymentMethod.upi else None, recorded_by=manager.id,
                              verified_by=manager.id, verified_at=e + timedelta(days=3))
                db.add(pay)
                await db.flush()
                db.add(PaymentAllocation(payment_id=pay.id, invoice_id=inv.id, amount_paise=paid))
                ledger(db, uuid.uuid4(), f.id, [(LedgerAccount.farmer_receivable, -paid),
                                                (LedgerAccount.upi if method == PaymentMethod.upi else LedgerAccount.cash, paid)],
                       "payment", pay.id, manager.id)
    await db.flush()

    # ---- today / tomorrow: maintenance block on T-08, confirmed jobs, inbox drafts
    today = ist_today()
    db.add(Reservation(resource_id=tractors[7].id, kind=ReservationKind.maintenance,
                       slot=Range(ist_at(today + timedelta(days=1), "07:00"), ist_at(today + timedelta(days=1), "11:00"), bounds="[)"),
                       note="Clutch plate check", created_by=mechanic.id))
    db.add(ServiceTicket(resource_id=tractors[7].id, kind=TicketKind.preventive, state=TicketState.open, reason="Clutch plate check",
                         opened_at=ist_at(today, "09:00"), reported_by=mechanic.id))
    upcoming = 0
    for j in range(14):
        f, v, fl = fields[rnd.randrange(12, len(fields))]
        code = rnd.choice([ServiceCode.rotavator, ServiceCode.seed_drill])
        day = today + timedelta(days=j % 2)
        r = await request_for(f, v, fl, code, day, received=ist_at(today - timedelta(days=1), f"{8 + j % 10:02d}:{(j * 7) % 60:02d}"))
        try:
            async with db.begin_nested():
                await sched.create_booking(db, manager, r.id, notify=False)
            upcoming += 1
        except Exception:  # noqa: BLE001
            pass
    for j in range(5):
        f, v, fl = fields[rnd.randrange(len(fields))]
        await request_for(f, v, fl, ServiceCode.seed_drill if j % 2 else ServiceCode.rotavator, today + timedelta(days=1),
                          state=RequestState.needs_review, received=ist_at(today, f"0{6 + j}:15"))
    # one missed call waiting for a callback
    ev = InboundEvent(source=InboundSource.missed_call, provider_msg_id=f"seed-mc-{uuid.uuid4()}", phone=farmers[5][0].phone,
                      payload={"seed": True}, received_at=ist_at(today, "07:40"))
    db.add(ev)
    await db.flush()
    db.add(CallbackTask(event_id=ev.id, farmer_id=farmers[5][0].id, phone=farmers[5][0].phone, reason="missed_call",
                        due_at=ist_at(today, "08:10")))

    # ---- tools: 5 out, one 3 days overdue
    for k, t in enumerate(tools[:5]):
        f = farmers[20 + k][0]
        out = ist_at(today - timedelta(days=6 if k == 0 else 1), "09:00")
        co = ToolCheckout(tool_id=t.id, farmer_id=f.id, out_at=out, due_at=out + timedelta(days=3 if k == 0 else 4),
                          condition_out=ToolCondition.good, rate_paise=30000, deposit_paise=100000, out_by=manager.id)
        db.add(co)
        await db.flush()
        ledger(db, uuid.uuid4(), f.id, [(LedgerAccount.cash, 100000), (LedgerAccount.deposit, -100000)], "tool_checkout", co.id, manager.id)
    await db.flush()
    return {"villages": len(villages), "farmers": len(farmers), "fields": len(fields), "invoices": inv_count, "upcoming": upcoming,
            "drills": len(drills)}


async def main():
    engine = create_async_engine(settings.migration_database_url)
    async with async_sessionmaker(engine, expire_on_commit=False)() as db:
        stats = await seed(db, os.environ.get("SEED_SCENARIO") or None)
        await db.commit()
    await engine.dispose()
    print("seeded:", stats)
    print("logins: owner@dharti.local/owner123, manager@dharti.local/manager123, mechanic@dharti.local/mechanic123, "
          "operator +919000000101 PIN 1234")


if __name__ == "__main__":
    asyncio.run(main())
