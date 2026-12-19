"""Small-tool custody (TOOL-01). The deposit lives in its own ledger account and is never revenue."""
import uuid
from datetime import timedelta

from sqlalchemy import func, select

from app.audit.service import emit
from app.billing import service as billing
from app.billing.models import Invoice, InvoiceLine
from app.core import media
from app.core.enums import (CallbackReason, DisputeState, ErrorCode, InvoiceLineKind as K, InvoiceState, LedgerAccount as A, MediaPurpose as MP,
                            PaymentMethod, ResourceKind, ResourceStatus, SseChannel as CH, TemplateKey, ToolCondition, ToolStatus)
from app.core.errors import AppError, not_found
from app.core.timeutil import ist_date, ist_today, utcnow
from app.farmers.models import Farmer
from app.fleet.models import Resource
from app.intake.models import CallbackTask
from app.jobs.models import Dispute
from app.notify.service import queue_message
from app.notify.templates import inr
from app.scheduling.models import Service
from app.scheduling.service import tariff_for
from app.tools.models import ToolCheckout

CALLBACK_AFTER_DAYS = 3


def _rref(r: Resource) -> dict:
    return {"id": r.id, "kind": r.kind, "code": r.code, "name": r.name}


async def get_tool(db, tool_id, lock: bool = False) -> Resource:
    q = select(Resource).where(Resource.id == tool_id, Resource.kind == ResourceKind.tool)
    t = (await db.execute(q.with_for_update() if lock else q)).scalar_one_or_none()
    if not t:
        raise not_found("Tool")
    return t


async def open_checkout(db, tool_id) -> ToolCheckout | None:
    return (await db.execute(select(ToolCheckout).where(ToolCheckout.tool_id == tool_id, ToolCheckout.in_at.is_(None)))).scalar_one_or_none()


def status_of(tool: Resource, co: ToolCheckout | None) -> ToolStatus:
    if co:
        return ToolStatus.overdue if co.due_at < utcnow() else ToolStatus.out
    return ToolStatus.damaged if tool.status != ResourceStatus.active else ToolStatus.available


def days_overdue(co: ToolCheckout) -> int:
    return max((ist_today() - ist_date(co.due_at)).days, 0) if co.in_at is None and co.due_at < utcnow() else 0


def day_counts(co: ToolCheckout, at=None) -> tuple[int, int]:
    """(rental_days, late_days) in IST calendar days. Late days are charged as their own line."""
    end = at or co.in_at or utcnow()
    rental = max(1, (ist_date(end) - ist_date(co.out_at)).days)
    late = max(0, (ist_date(end) - ist_date(co.due_at)).days) if end > co.due_at else 0
    return rental, late


async def checkout_out(db, co: ToolCheckout) -> dict:
    tool = await db.get(Resource, co.tool_id)
    f = await billing.farmer_ref(db, co.farmer_id)
    rental = late = rent = late_p = refund = inv_id = None
    if co.in_at:
        rental, late = day_counts(co)
        rent, late_p = rental * co.rate_paise, late * co.rate_paise
        inv_id = (await db.execute(select(InvoiceLine.invoice_id).join(Invoice).where(
            InvoiceLine.checkout_id == co.id, Invoice.state != InvoiceState.void).order_by(Invoice.created_at).limit(1))).scalar()
        disputed = (await db.execute(select(Dispute.id).where(Dispute.checkout_id == co.id, Dispute.state == DisputeState.open).limit(1))).first()
        refund = None if disputed else max(co.deposit_paise - (co.damage_paise if co.damage_agreed else 0), 0)
    return {"id": co.id, "tool": _rref(tool), "farmer": f, "out_at": co.out_at, "due_at": co.due_at, "in_at": co.in_at,
            "condition_out": co.condition_out, "condition_in": co.condition_in, "deposit_paise": co.deposit_paise,
            "rate_paise": co.rate_paise, "rental_days": rental, "late_days": late, "rent_paise": rent, "late_paise": late_p,
            "damage_paise": co.damage_paise if co.damage_agreed else 0, "refund_paise": refund, "invoice_id": inv_id,
            "days_overdue": days_overdue(co)}


async def tool_out(db, tool: Resource, co: ToolCheckout | None) -> dict:
    return {"id": tool.id, "kind": "tool", "code": tool.code, "name": tool.name, "status": status_of(tool, co),
            "qr_payload": f"dharti:tool:{tool.code}", "current_checkout": co and await checkout_out(db, co)}


async def list_tools(db, status: ToolStatus | None) -> list[dict]:
    tools = (await db.execute(select(Resource).where(Resource.kind == ResourceKind.tool).order_by(Resource.code))).scalars().all()
    opens = {c.tool_id: c for c in (await db.execute(select(ToolCheckout).where(ToolCheckout.in_at.is_(None)))).scalars()}
    out = []
    for t in tools:
        if status and status_of(t, opens.get(t.id)) != status:
            continue
        out.append(await tool_out(db, t, opens.get(t.id)))
    return out


async def summary(db) -> dict:
    tools = (await db.execute(select(Resource).where(Resource.kind == ResourceKind.tool))).scalars().all()
    opens = {c.tool_id: c for c in (await db.execute(select(ToolCheckout).where(ToolCheckout.in_at.is_(None)))).scalars()}
    today = ist_today()
    due_today = sum(1 for c in opens.values() if ist_date(c.due_at) == today and c.due_at >= utcnow())
    overdue = sum(1 for c in opens.values() if c.due_at < utcnow())
    disputes = (await db.execute(select(func.count()).select_from(Dispute).where(Dispute.checkout_id.is_not(None), Dispute.state == DisputeState.open))).scalar()
    return {"out": len(opens), "due_today": due_today, "overdue": overdue, "damage_disputes_open": disputes,
            "available": sum(1 for t in tools if status_of(t, opens.get(t.id)) == ToolStatus.available)}


async def checkout(db, actor, tool_id, body) -> ToolCheckout:
    tool = await get_tool(db, tool_id, lock=True)
    if await open_checkout(db, tool.id):
        raise AppError(ErrorCode.CONFLICT, "This tool is already checked out. Check it in first.")
    if tool.status != ResourceStatus.active:
        raise AppError(ErrorCode.CONFLICT, "This tool is damaged and awaiting repair.")
    farmer = await db.get(Farmer, body.farmer_id)
    if not farmer:
        raise not_found("Farmer")
    if body.deposit_method == PaymentMethod.upi and not body.upi_ref and body.deposit_paise:
        raise AppError(ErrorCode.VALIDATION_FAILED, "A UPI deposit needs the UPI reference.", {"required": ["upi_ref"]})
    await media.require(body.photo_media_key, MP.tool_condition)
    now = utcnow()
    svc = (await db.execute(select(Service).where(Service.code == "small_tool"))).scalar_one()
    rate = (await tariff_for(db, svc.id, ist_today())).rate_paise
    co = ToolCheckout(tool_id=tool.id, farmer_id=farmer.id, out_at=now, due_at=body.due_at, condition_out=body.condition,
                      photo_out_key=body.photo_media_key, rate_paise=rate, deposit_paise=body.deposit_paise, out_by=actor.id)
    db.add(co)
    await db.flush()
    if body.deposit_paise:
        cash = A.cash if body.deposit_method == PaymentMethod.cash else A.upi
        billing.post(db, uuid.uuid4(), farmer.id, [(cash, body.deposit_paise), (A.deposit, -body.deposit_paise)], "tool_checkout", co.id, actor)
    await emit(db, actor, "tool.checked_out", "tool_checkout", co.id, channels=(CH.tools,),
               data={"tool_code": tool.code, "farmer_id": str(farmer.id)}, after={"deposit_paise": co.deposit_paise, "due_at": co.due_at})
    return co


async def _settle_deposit(db, actor, co: ToolCheckout, inv: Invoice | None, damage: int, dispute_open: bool) -> None:
    """Take the AGREED damage from the deposit, refund the rest. Rent and late days are never taken from the deposit."""
    deduct = min(damage, co.deposit_paise)
    if deduct and inv:
        billing.post(db, uuid.uuid4(), co.farmer_id, [(A.farmer_receivable, -deduct), (A.deposit, deduct)], "deposit_settle", inv.id, actor,
                     reason="Agreed tool damage settled against deposit")
    if not dispute_open:
        refund = co.deposit_paise - deduct
        if refund:
            billing.post(db, uuid.uuid4(), co.farmer_id, [(A.deposit, refund), (A.refund, -refund)], "tool_refund", co.id, actor)


async def checkin(db, actor, tool_id, body) -> ToolCheckout:
    tool = await get_tool(db, tool_id, lock=True)
    co = await open_checkout(db, tool.id)
    if not co:
        raise AppError(ErrorCode.CONFLICT, "This tool is not checked out.")
    await media.require(body.photo_media_key, MP.tool_condition)
    now = utcnow()
    co.in_at, co.condition_in, co.photo_in_key, co.in_by = now, body.condition, body.photo_media_key, actor.id
    co.damage_paise = body.damage_paise
    agreed = body.damage_paise > 0 and body.damage_agreed
    co.damage_agreed = agreed
    rental, late = day_counts(co, now)
    lines = [dict(kind=K.tool_rent, description=f"{tool.name} {tool.code}: {rental} day rent", qty=rental, unit="day", rate_paise=co.rate_paise,
                  amount_paise=rental * co.rate_paise, checkout_id=co.id, resource_id=tool.id, evidence={"items": [
                      {"kind": "checkout", "media_key": co.photo_out_key, "value": co.condition_out.value},
                      {"kind": "checkin", "media_key": co.photo_in_key, "value": co.condition_in.value}]})]
    if late:
        lines.append(dict(kind=K.late_days, description=f"{tool.code}: {late} days late", qty=late, unit="day", rate_paise=co.rate_paise,
                          amount_paise=late * co.rate_paise, checkout_id=co.id, resource_id=tool.id, evidence={"items": []}))
    if agreed:
        lines.append(dict(kind=K.damage, description=f"{tool.code}: agreed damage", qty=1, unit="x", rate_paise=body.damage_paise,
                          amount_paise=body.damage_paise, checkout_id=co.id, resource_id=tool.id,
                          evidence={"items": [{"kind": "checkin", "media_key": co.photo_in_key, "value": "damaged"}]}))
    inv = await billing.post_invoice(db, actor, co.farmer_id, lines)
    dispute_open = body.damage_paise > 0 and not body.damage_agreed
    if dispute_open:
        db.add(Dispute(farmer_id=co.farmer_id, checkout_id=co.id, invoice_id=inv.id,
                       reason=f"Damage claim of {inr(body.damage_paise)} rupees not agreed. {body.note or ''}".strip()))
    await _settle_deposit(db, actor, co, inv, body.damage_paise if agreed else 0, dispute_open)
    if body.condition == ToolCondition.damaged:
        tool.status = ResourceStatus.down
    await db.flush()
    await emit(db, actor, "tool.returned", "tool_checkout", co.id, channels=(CH.tools,),
               data={"tool_code": tool.code, "farmer_id": str(co.farmer_id)},
               after={"rental_days": rental, "late_days": late, "damage_paise": body.damage_paise, "agreed": agreed})
    return co


async def settle_damage_dispute(db, actor, checkout_id, agreed_paise: int) -> None:
    co = await db.get(ToolCheckout, checkout_id)
    if co is None or co.in_at is None:
        raise not_found("Checkout")
    if co.damage_agreed:
        raise AppError(ErrorCode.CONFLICT, "Damage was already settled for this checkout.")
    tool = await db.get(Resource, co.tool_id)
    inv = None
    if agreed_paise:
        inv = await billing.post_invoice(db, actor, co.farmer_id, [dict(
            kind=K.damage, description=f"{tool.code}: damage (dispute settled)", qty=1, unit="x", rate_paise=agreed_paise,
            amount_paise=agreed_paise, checkout_id=co.id, resource_id=tool.id, evidence={"items": []})])
    co.damage_paise, co.damage_agreed = agreed_paise, True
    await _settle_deposit(db, actor, co, inv, agreed_paise, False)
    await db.flush()


# ---------------------------------------------------------------- daily scan (08:00 IST)
async def overdue_scan(db) -> dict:
    """Mark overdue, send the daily Hindi reminder, raise a staff callback after 3 days."""
    today = ist_today()
    sent = callbacks = 0
    for co in (await db.execute(select(ToolCheckout).where(ToolCheckout.in_at.is_(None)))).scalars().all():
        tool = await db.get(Resource, co.tool_id)
        farmer = await db.get(Farmer, co.farmer_id)
        if ist_date(co.due_at) == today and co.due_at >= utcnow() - timedelta(days=1):
            await queue_message(db, farmer.phone, TemplateKey.tool_due_reminder, {"tool": tool.name + " " + tool.code, "date": today.strftime("%d/%m/%Y")},
                                farmer.id, dedupe_key=f"tool_due:{co.id}:{today}")
        n = days_overdue(co)
        if n < 1:
            continue
        await queue_message(db, farmer.phone, TemplateKey.tool_overdue, {"tool": tool.name + " " + tool.code, "days": n}, farmer.id,
                            dedupe_key=f"tool_overdue:{co.id}:{today}")
        sent += 1
        await emit(db, None, "tool.overdue", "tool_checkout", co.id, channels=(CH.tools,), audit=False,
                   data={"tool_code": tool.code, "farmer_id": str(farmer.id), "days": n})
        if n >= CALLBACK_AFTER_DAYS:
            exists = (await db.execute(select(CallbackTask.id).where(
                CallbackTask.farmer_id == farmer.id, CallbackTask.reason == CallbackReason.tool_overdue, CallbackTask.done_at.is_(None)).limit(1))).first()
            if not exists:
                db.add(CallbackTask(farmer_id=farmer.id, phone=farmer.phone, reason=CallbackReason.tool_overdue, due_at=utcnow(),
                                    outcome=f"{tool.code} is {n} days overdue"))
                callbacks += 1
    await db.flush()
    return {"reminders": sent, "callbacks": callbacks}
