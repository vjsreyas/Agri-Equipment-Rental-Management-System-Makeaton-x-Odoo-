import uuid

from sqlalchemy import select

from app.audit.service import emit
from app.core.enums import InboundSource, InboundStatus, RequestState, SseChannel as CH, TemplateKey
from app.core.errors import not_found
from app.core.timeutil import utcnow
from app.farmers import service as farmers
from app.farmers.models import Farmer, Field, Village
from app.intake.models import InboundEvent, Request
from app.notify.service import queue_message

REQUIRED = ("farmer_id", "service_code", "village_id", "acres", "preferred_from")


def missing(r: Request) -> list[str]:
    return [k for k in REQUIRED if getattr(r, k) is None]


async def recompute_area(db, r: Request) -> None:
    """acres from district_land_unit only."""
    if r.field_id and r.area_value is None:
        f = await db.get(Field, r.field_id)
        r.acres, r.land_factor, r.village_id = f.acres, f.district_factor, r.village_id or f.village_id
        return
    if r.area_value is not None and r.area_unit is not None and r.village_id:
        v = await db.get(Village, r.village_id)
        r.land_factor, r.acres = await farmers.to_acres(db, v.district, r.area_unit, r.area_value)


async def find_or_create_farmer(db, phone: str, name: str | None, village_id) -> Farmer:
    f = (await db.execute(select(Farmer).where(Farmer.phone == phone))).scalar_one_or_none()
    if f is None:
        f = Farmer(name=name or phone, phone=phone, village_id=village_id)
        db.add(f)
        await db.flush()
    return f


async def create_manual(db, actor, body) -> Request:
    """Staff walk-in / phone entry: inbound_event first, then the structured request (INT-01)."""
    now = utcnow()
    ev = InboundEvent(source=body.source, provider_msg_id=f"manual-{uuid.uuid4()}", phone=body.phone,
                      payload=body.model_dump(mode="json"), received_at=now, status=InboundStatus.linked)
    db.add(ev)
    await db.flush()
    farmer = await db.get(Farmer, body.farmer_id) if body.farmer_id else await find_or_create_farmer(db, body.phone, body.name, body.village_id)
    if not farmer:
        raise not_found("Farmer")
    data = body.model_dump(exclude={"children", "source", "phone", "name", "farmer_id"})
    r = Request(event_id=ev.id, farmer_id=farmer.id, source=body.source, phone=body.phone, received_at=now,
                extracted={}, confidence={}, **data)
    r.village_id = r.village_id or farmer.village_id
    await recompute_area(db, r)
    db.add(r)
    await db.flush()
    for ch in body.children or []:
        cf = await db.get(Farmer, ch.farmer_id) if ch.farmer_id else await find_or_create_farmer(db, ch.phone or f"{body.phone}-{uuid.uuid4().hex[:4]}", ch.name, r.village_id)
        c = Request(event_id=ev.id, farmer_id=cf.id, parent_request_id=r.id, group_id=body.group_id, source=body.source,
                    phone=cf.phone, received_at=now, service_code=r.service_code, village_id=cf.village_id or r.village_id,
                    crop=r.crop, field_id=ch.field_id, area_value=ch.area_value, area_unit=ch.area_unit,
                    preferred_from=r.preferred_from, preferred_to=r.preferred_to, extracted={}, confidence={})
        await recompute_area(db, c)
        c.missing_fields = missing(c)
        c.state = RequestState.ready if not c.missing_fields else RequestState.needs_review
        db.add(c)
    r.missing_fields = [m for m in missing(r) if not (body.children and m == "acres")]
    r.state = RequestState.ready if not r.missing_fields else RequestState.needs_review
    await db.flush()
    await emit(db, actor, "request.drafted", "request", r.id, channels=(CH.inbox,),
               data={"ref": r.ref, "source": r.source, "state": r.state}, after={"state": r.state})
    await queue_message(db, body.phone, TemplateKey.ack, {"ref": r.ref}, farmer.id, dedupe_key=f"ack:{r.id}")
    return r


async def request_out(db, r: Request) -> dict:
    from app.scheduling.models import Booking
    farmer = r.farmer_id and await db.get(Farmer, r.farmer_id)
    vids = {x for x in (r.village_id, farmer and farmer.village_id) if x}
    villages = {v.id: v for v in (await db.execute(select(Village).where(Village.id.in_(vids)))).scalars()} if vids else {}

    def vref(vid):
        v = villages.get(vid)
        return v and {"id": v.id, "name": v.name, "name_hi": v.name_hi}
    fields = []
    if farmer:
        fields = (await db.execute(select(Field).where(Field.farmer_id == farmer.id, Field.is_current))).scalars().all()
        fv = {v.id: v for v in (await db.execute(select(Village).where(Village.id.in_({f.village_id for f in fields})))).scalars()}
        fields = [{**{c: getattr(f, c) for c in ("id", "lineage_id", "version", "farmer_id", "label", "raw_area", "raw_unit",
                                               "district", "district_factor", "acres", "lat", "lng", "crop_by_season", "created_at")},
                   "village": fv.get(f.village_id) and {"id": f.village_id, "name": fv[f.village_id].name, "name_hi": fv[f.village_id].name_hi}}
                  for f in fields]
    booking_id = (await db.execute(select(Booking.id).where(Booking.request_id == r.id))).scalar_one_or_none()
    children = (await db.execute(select(Request.id).where(Request.parent_request_id == r.id))).scalars().all()
    thr = 0.75
    return {"id": r.id, "ref": r.ref, "event_id": r.event_id, "source": r.source, "state": r.state, "received_at": r.received_at,
            "phone": r.phone, "farmer": farmer and {"id": farmer.id, "name": farmer.name, "phone": farmer.phone, "village": vref(farmer.village_id)},
            "field_id": r.field_id, "suggested_fields": fields, "parent_request_id": r.parent_request_id, "child_count": len(children),
            "group_id": r.group_id, "service_code": r.service_code, "village": vref(r.village_id), "crop": r.crop,
            "area_value": r.area_value, "area_unit": r.area_unit, "land_factor": r.land_factor, "acres": r.acres,
            "preferred_from": r.preferred_from, "preferred_to": r.preferred_to, "group_size": r.group_size, "notes": r.notes,
            "transcript": r.transcript, "media_key": None, "confidence": r.confidence or {}, "missing_fields": r.missing_fields or [],
            "needs_review": bool(r.missing_fields) or any(v < thr for v in (r.confidence or {}).values()),
            "duplicate_of_id": r.duplicate_of_id, "booking_id": booking_id, "callback_task_id": None, "reject_reason": r.reject_reason}


__all__ = ["create_manual", "request_out", "InboundSource"]
