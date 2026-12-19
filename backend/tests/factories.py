import uuid
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.auth.models import StaffUser
from app.core.enums import InboundSource, LandUnit, RequestState, ResourceKind, Role
from app.core.security import hash_secret, make_token
from app.core.timeutil import ist_today, utcnow
from app.farmers.models import Farmer, Village
from app.fleet.models import Compatibility, OperatorAuth, Resource
from app.intake.models import Request


async def user(db, role=Role.manager, resource_id=None):
    u = StaffUser(name=f"{role} user", phone=f"+91{uuid.uuid4().int % 10**10:010d}", email=f"{uuid.uuid4().hex[:8]}@t",
                  role=role, password_hash=hash_secret("pw123456"), pin_hash=hash_secret("1234"), resource_id=resource_id)
    db.add(u)
    await db.flush()
    return u


def auth(u):
    return {"Authorization": f"Bearer {make_token(u.id, u.role, 'access')[0]}"}


async def village(db, name="Rampur", lat=22.75, lng=75.80, district="Indore"):
    v = Village(name=name, district=district, lat=lat, lng=lng)
    db.add(v)
    await db.flush()
    return v


async def fleet(db, tractors=8, drills=8, operators=10):
    ts = [Resource(kind=ResourceKind.tractor, code=f"T-{i:02d}", name=f"Tractor {i}") for i in range(tractors)]
    ds = [Resource(kind=ResourceKind.seed_drill, code=f"SD-{i:02d}", name=f"Drill {i}") for i in range(drills)]
    os_ = [Resource(kind=ResourceKind.operator, code=f"OP-{i:02d}", name=f"Operator {i}") for i in range(operators)]
    db.add_all(ts + ds + os_)
    await db.flush()
    for t in ts:
        for d in ds:
            db.add(Compatibility(tractor_id=t.id, implement_id=d.id))
    for o in os_:
        db.add(OperatorAuth(operator_id=o.id, resource_kind=ResourceKind.tractor))
    await db.flush()
    return ts, ds, os_


async def request(db, v, acres="7.5", day: date | None = None, received=None, phone=None, service="seed_drill"):
    f = None
    if phone:
        f = (await db.execute(select(Farmer).where(Farmer.phone == phone))).scalar_one_or_none()
    if not f:
        f = Farmer(name="Farmer", phone=phone or f"+91{uuid.uuid4().int % 10**10:010d}", village_id=v.id)
        db.add(f)
        await db.flush()
    day = day or ist_today() + timedelta(days=1)
    r = Request(farmer_id=f.id, source=InboundSource.walk_in, phone=f.phone, service_code=service, village_id=v.id,
                area_value=Decimal(acres), area_unit=LandUnit.acre, land_factor=Decimal(1),
                preferred_from=day, preferred_to=day, state=RequestState.ready,
                received_at=received or utcnow())
    db.add(r)
    await db.flush()
    return r
