import uuid
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import and_, func, select, text

from app.audit.service import emit
from app.billing.models import Invoice, InvoiceLine, LedgerEntry, Payment, PaymentAllocation
from app.config import service as cfg
from app.core.enums import (BookingState as B, ErrorCode, InvoiceLineKind, InvoiceState, LedgerAccount as A, PaymentMethod,
                            PaymentTerms, SseChannel as CH, TemplateKey)
from app.core.errors import AppError, not_found
from app.core.links import public_url
from app.core.state import BOOKING, check
from app.core.timeutil import ist_date, ist_today, utcnow
from app.farmers.models import Farmer, Village
from app.notify.service import queue_message
from app.notify.templates import inr

UNIT_HI = {"hour": "घंटा", "acre": "एकड़", "day": "दिन"}
KIND_HI = {InvoiceLineKind.tool_rent: "औज़ार किराया", InvoiceLineKind.late_days: "देरी के दिन", InvoiceLineKind.damage: "नुकसान",
           InvoiceLineKind.group_discount: "समूह छूट", InvoiceLineKind.adjustment: "समायोजन"}


def money(d: Decimal | float | int) -> int:
    return int(Decimal(str(d)).quantize(Decimal("1"), ROUND_HALF_UP))


def post(db, group: uuid.UUID, farmer_id, rows: list[tuple[A, int]], ref_type: str, ref_id, actor, resource_id=None,
         reason: str | None = None) -> list[LedgerEntry]:
    assert sum(a for _, a in rows) == 0, "ledger group must balance"
    out = []
    for account, amount in rows:
        if amount == 0:
            continue
        e = LedgerEntry(account=account, farmer_id=farmer_id, amount_paise=amount, ref_type=ref_type, ref_id=ref_id, entry_group=group,
                        actor_id=getattr(actor, "id", None), resource_id=resource_id if account == A.revenue else None, reason=reason)
        db.add(e)
        out.append(e)
    return out


async def balance(db, farmer_id) -> int:
    return (await db.execute(text("SELECT balance_paise FROM v_farmer_balance WHERE farmer_id = :f"), {"f": farmer_id})).scalar() or 0


async def deposit_held(db, farmer_id) -> int:
    return (await db.execute(text("SELECT held_paise FROM v_deposit_balance WHERE farmer_id = :f"), {"f": farmer_id})).scalar() or 0


async def paid_by_invoice(db, invoice_ids: list) -> dict:
    if not invoice_ids:
        return {}
    rows = (await db.execute(text("""
        SELECT pa.invoice_id, SUM(pa.amount_paise)::bigint FROM payment_allocation pa
        WHERE pa.invoice_id = ANY(:ids) AND NOT EXISTS (
            SELECT 1 FROM ledger_entry o JOIN ledger_entry r ON r.reverses_id = o.id
            WHERE o.ref_type = 'payment' AND o.ref_id = pa.payment_id)
        GROUP BY 1"""), {"ids": invoice_ids})).tuples().all()
    paid = dict(rows)
    for iid, v in (await db.execute(text("""
        SELECT ref_id, (-SUM(amount_paise))::bigint FROM ledger_entry
        WHERE ref_type = 'deposit_settle' AND account = 'farmer_receivable' AND ref_id = ANY(:ids) GROUP BY 1"""), {"ids": invoice_ids})).tuples().all():
        paid[iid] = paid.get(iid, 0) + v
    return paid


async def post_invoice(db, actor, farmer_id, lines: list[dict], terms: PaymentTerms = PaymentTerms.immediate,
                       due_on: date | None = None) -> Invoice:
    if terms == PaymentTerms.after_mandi and not due_on:
        raise AppError(ErrorCode.VALIDATION_FAILED, "Pay-after-mandi needs the expected due date.", {"required": ["due_on"]})
    total = sum(x["amount_paise"] for x in lines)
    inv = Invoice(farmer_id=farmer_id, state=InvoiceState.posted, payment_terms=terms, issued_at=utcnow(),
                  due_on=due_on or (ist_today() + timedelta(days=15)))
    db.add(inv)
    await db.flush()
    for x in lines:
        db.add(InvoiceLine(invoice_id=inv.id, **x))
    group = uuid.uuid4()
    by_res: dict = {}
    for x in lines:
        by_res[x.get("resource_id")] = by_res.get(x.get("resource_id"), 0) + x["amount_paise"]
    for rid, amt in by_res.items():
        post(db, group, farmer_id, [(A.revenue, -amt), (A.farmer_receivable, amt)], "invoice", inv.id, actor, resource_id=rid)
    await db.flush()
    await emit(db, actor, "invoice.posted", "invoice", inv.id, channels=(CH.jobs,), data={"number": inv.number, "total_paise": total},
               after={"total_paise": total, "lines": len(lines)})
    return inv


async def job_lines(db, job) -> tuple[list[dict], dict]:
    from app.jobs.models import Downtime, JobEvidence
    from app.scheduling.models import Booking, Service
    b = await db.get(Booking, job.booking_id)
    snap = b.quote_snapshot or {}
    svc = await db.get(Service, b.service_id)
    unit = snap.get("billing_unit", svc.billing_unit.value)
    rate = int(snap["rate_paise"])
    hours = (job.meter_end - job.meter_start) if job.meter_end is not None and job.meter_start is not None else Decimal(0)
    dts = (await db.execute(select(Downtime).where(Downtime.job_id == job.id))).scalars().all()
    nonbill = sum((d.minutes for d in dts if d.approved_by and not d.billable), 0)
    billable_h = max(Decimal(0), hours - Decimal(nonbill) / 60)
    if unit == "hour":
        qty = billable_h.quantize(Decimal("0.001"))
    elif unit == "acre":
        if job.acres_done is None:
            raise AppError(ErrorCode.VALIDATION_FAILED, "Confirmed area is missing on this job.", {"required": ["acres_done"]})
        qty = Decimal(job.acres_done)
    else:
        qty = Decimal(1)
    amount = money(qty * rate)
    ev = [{"kind": e.kind.value, "media_key": e.media_key, "value": str(e.value) if e.value is not None else None}
          for e in (await db.execute(select(JobEvidence).where(JobEvidence.job_id == job.id))).scalars()]
    ev.append({"kind": "confirmation", "media_key": None, "value": job.confirm_method.value if job.confirm_method else None})
    day = ist_date(job.started_at).strftime("%d %b") if job.started_at else ""
    lines = [dict(kind=InvoiceLineKind.service, description=f"{svc.name}, {day}".strip(", "), qty=qty, unit=unit, rate_paise=rate,
                  amount_paise=amount, job_id=job.id, resource_id=job.primary_resource_id, evidence={"items": ev, "non_billable_minutes": nonbill})]
    pct = float(snap.get("group_discount_pct") or 0)
    if pct:
        disc = -money(Decimal(amount) * Decimal(str(pct)) / 100)
        lines.append(dict(kind=InvoiceLineKind.group_discount, description=f"Group rate {pct:g}%", qty=Decimal(1), unit="x",
                          rate_paise=disc, amount_paise=disc, job_id=job.id, resource_id=job.primary_resource_id, evidence={"items": []}))
    return lines, snap


async def invoice_job(db, actor, job_id, terms: PaymentTerms, due_on: date | None) -> Invoice:
    from app.jobs.models import Job
    from app.scheduling.models import Booking
    job = (await db.execute(select(Job).where(Job.id == job_id).with_for_update())).scalar_one_or_none()
    if not job:
        raise not_found("Job")
    b = await db.get(Booking, job.booking_id)
    if job.state.value != "verified" or b.state != B.verified:
        raise AppError(ErrorCode.INVALID_TRANSITION, "Only a VERIFIED job can be invoiced.",
                       {"current_state": job.state.value, "allowed": ["verified"]})
    if (await db.execute(select(InvoiceLine.id).join(Invoice).where(InvoiceLine.job_id == job.id,
                                                                      Invoice.state != InvoiceState.void).limit(1))).first():
        raise AppError(ErrorCode.CONFLICT, "This job is already invoiced.")
    lines, _ = await job_lines(db, job)
    inv = await post_invoice(db, actor, b.farmer_id, lines, terms, due_on)
    check(BOOKING, b.state, B.invoiced)
    b.state = B.invoiced
    await emit(db, actor, "booking.invoiced", "booking", b.id, channels=(CH.board, CH.jobs), data={"ref": b.ref, "state": B.invoiced})
    from app.notify.service import queue_message
    farmer = await db.get(Farmer, b.farmer_id)
    await queue_message(db, farmer.phone, TemplateKey.completed_bill, {"ref": b.ref, "link": bill_url(inv.id)}, farmer.id,
                        dedupe_key=f"completed_bill:{inv.id}")
    return inv


async def auto_invoice(db, actor, job) -> Invoice | None:
    """One bill per completed task per day: when a job is verified, bill it at once and send the payment request.
    A failure here (for example a missing tariff) must never undo the farmer's confirmation, so it runs in a savepoint."""
    import logging
    from app.core.config import settings
    if not settings.auto_invoice:
        return None
    try:
        async with db.begin_nested():
            return await invoice_job(db, actor, job.id, PaymentTerms.immediate, None)
    except AppError as e:
        logging.getLogger("app.billing").warning("auto invoice skipped for job %s: %s", job.id, e.message)
        return None


def bill_url(inv_id) -> str:
    return public_url("bill", {"k": "bill", "i": str(inv_id)})


async def farmer_ref(db, farmer_id) -> dict:
    f = await db.get(Farmer, farmer_id)
    v = f.village_id and await db.get(Village, f.village_id)
    return {"id": f.id, "name": f.name, "phone": f.phone, "village": v and {"id": v.id, "name": v.name, "name_hi": v.name_hi}}


async def invoice_out(db, inv: Invoice) -> dict:
    lines = (await db.execute(select(InvoiceLine).where(InvoiceLine.invoice_id == inv.id).order_by(InvoiceLine.created_at, InvoiceLine.id))).scalars().all()
    total = sum(line.amount_paise for line in lines)
    paid = (await paid_by_invoice(db, [inv.id])).get(inv.id, 0)
    conf = await cfg.get_all(db)
    return {"id": inv.id, "number": inv.number, "farmer": await farmer_ref(db, inv.farmer_id), "state": inv.state,
            "payment_terms": inv.payment_terms, "issued_at": inv.issued_at, "due_on": inv.due_on, "total_paise": total,
            "paid_paise": paid, "balance_paise": 0 if inv.state == InvoiceState.void else total - paid,
            "tax_note": "No GST applicable" if not conf["tax_rate_pct"] else "GST applicable",
            "lines": [{"id": x.id, "kind": x.kind, "description": x.description, "job_id": x.job_id, "checkout_id": x.checkout_id,
                       "qty": x.qty, "unit": x.unit, "rate_paise": x.rate_paise, "amount_paise": x.amount_paise,
                       "evidence": (x.evidence or {}).get("items", [])} for x in lines],
            "bill_url": bill_url(inv.id), "pdf_url": bill_url(inv.id) + "/pdf"}


async def void_invoice(db, actor, inv: Invoice, reason: str) -> Invoice:
    if inv.state == InvoiceState.void:
        raise AppError(ErrorCode.CONFLICT, "Invoice is already void.")
    if (await paid_by_invoice(db, [inv.id])).get(inv.id, 0):
        raise AppError(ErrorCode.CONFLICT, "Payments are allocated to this invoice. Reverse them first.")
    ents = (await db.execute(select(LedgerEntry).where(LedgerEntry.ref_type == "invoice", LedgerEntry.ref_id == inv.id))).scalars().all()
    await _reverse(db, actor, ents, reason)
    inv.state, inv.voided_by, inv.void_reason = InvoiceState.void, actor.id, reason
    await emit(db, actor, "invoice.voided", "invoice", inv.id, channels=(CH.jobs,), data={"number": inv.number},
               before={"state": "posted"}, after={"state": "void"}, reason=reason)
    return inv


async def _reverse(db, actor, entries: list[LedgerEntry], reason: str) -> list[LedgerEntry]:
    if not entries:
        raise not_found("Ledger entries")
    ids = [e.id for e in entries]
    if (await db.execute(select(LedgerEntry.id).where(LedgerEntry.reverses_id.in_(ids)).limit(1))).first():
        raise AppError(ErrorCode.CONFLICT, "These entries were already reversed.")
    group = uuid.uuid4()
    out = []
    for e in entries:
        r = LedgerEntry(account=e.account, farmer_id=e.farmer_id, resource_id=e.resource_id, amount_paise=-e.amount_paise,
                        ref_type="reversal", ref_id=e.ref_id, entry_group=group, actor_id=actor.id, reason=reason, reverses_id=e.id)
        db.add(r)
        out.append(r)
    await db.flush()
    return out


async def reverse(db, actor, ledger_entry_id, payment_id, reason: str) -> dict:
    if payment_id:
        ents = (await db.execute(select(LedgerEntry).where(LedgerEntry.ref_type == "payment", LedgerEntry.ref_id == payment_id,
                                                           LedgerEntry.reverses_id.is_(None)))).scalars().all()
    elif ledger_entry_id:
        e = await db.get(LedgerEntry, ledger_entry_id)
        if not e:
            raise not_found("Ledger entry")
        ents = (await db.execute(select(LedgerEntry).where(LedgerEntry.entry_group == e.entry_group))).scalars().all()
    else:
        raise AppError(ErrorCode.VALIDATION_FAILED, "Give ledger_entry_id or payment_id.", {"required": ["payment_id"]})
    rev = await _reverse(db, actor, ents, reason)
    fid = next((e.farmer_id for e in ents if e.farmer_id), None)
    await emit(db, actor, "ledger.reversed", "ledger_entry", ents[0].id, channels=(CH.jobs,), data={"count": len(rev)},
               after={"reversal_ids": [str(r.id) for r in rev]}, reason=reason)
    return {"reversal_entry_ids": [r.id for r in rev], "original_ids": [e.id for e in ents],
            "balance_after_paise": await balance(db, fid) if fid else 0}


async def write_off(db, actor, farmer_id, amount: int, reason: str) -> dict:
    if not await db.get(Farmer, farmer_id):
        raise not_found("Farmer")
    bal = await balance(db, farmer_id)
    if amount > bal:
        raise AppError(ErrorCode.CONFLICT, f"The balance is only {bal} paise; cannot write off more.")
    g = uuid.uuid4()
    es = post(db, g, farmer_id, [(A.farmer_receivable, -amount), (A.writeoff, amount)], "writeoff", farmer_id, actor, reason=reason)
    await db.flush()
    await emit(db, actor, "ledger.writeoff", "farmer", farmer_id, channels=(CH.jobs,), data={"amount_paise": amount}, reason=reason)
    return {"reversal_entry_ids": [e.id for e in es], "original_ids": [], "balance_after_paise": await balance(db, farmer_id)}


async def open_invoices(db, farmer_id) -> list[tuple[Invoice, int]]:
    invs = (await db.execute(select(Invoice).where(Invoice.farmer_id == farmer_id, Invoice.state == InvoiceState.posted)
                             .order_by(Invoice.issued_at, Invoice.id))).scalars().all()
    paid = await paid_by_invoice(db, [i.id for i in invs])
    return [(i, i.total_paise - paid.get(i.id, 0)) for i in invs if i.total_paise - paid.get(i.id, 0) > 0]


async def record_payment(db, actor, body) -> Payment:
    farmer = await db.get(Farmer, body.farmer_id)
    if not farmer:
        raise not_found("Farmer")
    if body.method == PaymentMethod.upi and not body.upi_ref:
        raise AppError(ErrorCode.VALIDATION_FAILED, "A UPI payment needs the UPI reference.", {"required": ["upi_ref"]})
    p = Payment(farmer_id=farmer.id, method=body.method, amount_paise=body.amount_paise, upi_ref=body.upi_ref,
                received_at=body.received_at or utcnow(), recorded_by=actor.id, note=body.note,
                verified_by=actor.id if body.upi_ref else None, verified_at=utcnow() if body.upi_ref else None)
    db.add(p)
    await db.flush()
    opens = await open_invoices(db, farmer.id)
    owed = {i.id: o for i, o in opens}
    remaining = body.amount_paise
    plan: list[tuple[uuid.UUID, int]] = []
    if body.allocations:
        for a in body.allocations:
            if a.invoice_id not in owed or a.amount_paise > owed[a.invoice_id]:
                raise AppError(ErrorCode.VALIDATION_FAILED, "Allocation is not an open invoice of this farmer or exceeds its balance.",
                               {"invoice_id": str(a.invoice_id)})
            plan.append((a.invoice_id, a.amount_paise))
        if sum(x for _, x in plan) > remaining:
            raise AppError(ErrorCode.VALIDATION_FAILED, "Allocations exceed the payment amount.")
    else:
        for inv, o in opens:
            if remaining <= 0:
                break
            take = min(o, remaining)
            plan.append((inv.id, take))
            remaining -= take
    for iid, amt in plan:
        db.add(PaymentAllocation(payment_id=p.id, invoice_id=iid, amount_paise=amt))
    cash = A.cash if body.method == PaymentMethod.cash else A.upi
    post(db, uuid.uuid4(), farmer.id, [(cash, body.amount_paise), (A.farmer_receivable, -body.amount_paise)], "payment", p.id, actor)
    await db.flush()
    await emit(db, actor, "payment.recorded", "payment", p.id, channels=(CH.jobs,), data={"amount_paise": p.amount_paise},
               after={"amount_paise": p.amount_paise, "allocations": [(str(i), a) for i, a in plan]})
    bal = await balance(db, farmer.id)
    await queue_message(db, farmer.phone, TemplateKey.payment_received, {"amount": inr(p.amount_paise), "balance": inr(max(bal, 0))},
                        farmer.id, dedupe_key=f"payment:{p.id}")
    return p


async def payment_out(db, p: Payment) -> dict:
    allocs = (await db.execute(select(PaymentAllocation, Invoice.number).join(Invoice, Invoice.id == PaymentAllocation.invoice_id)
                               .where(PaymentAllocation.payment_id == p.id))).tuples().all()
    return {"id": p.id, "farmer": await farmer_ref(db, p.farmer_id), "method": p.method, "amount_paise": p.amount_paise,
            "upi_ref": p.upi_ref, "verified": p.verified_by is not None, "received_at": p.received_at,
            "allocations": [{"invoice_id": a.invoice_id, "invoice_number": n, "amount_paise": a.amount_paise} for a, n in allocs],
            "unallocated_paise": p.amount_paise - sum(a.amount_paise for a, _ in allocs),
            "balance_after_paise": await balance(db, p.farmer_id)}


def bucket(days_after_due: int) -> str:
    return "d0_30_paise" if days_after_due <= 30 else "d31_60_paise" if days_after_due <= 60 else "d60_plus_paise"


async def ageing_for(db, farmer_ids: list | None = None) -> dict:
    q = select(Invoice).where(Invoice.state == InvoiceState.posted)
    if farmer_ids is not None:
        q = q.where(Invoice.farmer_id.in_(farmer_ids))
    invs = (await db.execute(q)).scalars().all()
    paid = await paid_by_invoice(db, [i.id for i in invs])
    today, out = ist_today(), {}
    for i in invs:
        o = i.total_paise - paid.get(i.id, 0)
        if o <= 0:
            continue
        due = i.due_on or ist_date(i.issued_at)
        d = out.setdefault(i.farmer_id, {"ageing": {"d0_30_paise": 0, "d31_60_paise": 0, "d60_plus_paise": 0}, "oldest_due_on": due})
        d["ageing"][bucket(max((today - due).days, 0))] += o
        d["oldest_due_on"] = min(d["oldest_due_on"], due)
    return out


async def khata_rows(db, farmers: list[Farmer]) -> list[dict]:
    ids = [f.id for f in farmers]
    bal = dict((await db.execute(text("SELECT farmer_id, balance_paise FROM v_farmer_balance WHERE farmer_id = ANY(:i)"), {"i": ids})).tuples().all()) if ids else {}
    age = await ageing_for(db, ids)
    last = dict((await db.execute(select(Payment.farmer_id, func.max(Payment.received_at)).where(Payment.farmer_id.in_(ids)).group_by(Payment.farmer_id))).tuples().all()) if ids else {}
    from app.notify.models import OutboxMessage
    rem = dict((await db.execute(select(OutboxMessage.farmer_id, func.count()).where(
        OutboxMessage.farmer_id.in_(ids), OutboxMessage.template == TemplateKey.due_reminder.value, OutboxMessage.state == "sent")
        .group_by(OutboxMessage.farmer_id))).tuples().all()) if ids else {}
    out = []
    for f in farmers:
        a = age.get(f.id)
        ref = await farmer_ref(db, f.id)
        out.append({"farmer": ref, "village": ref["village"], "balance_paise": bal.get(f.id, 0),
                    "oldest_due_on": a and a["oldest_due_on"], "ageing": a["ageing"] if a else {"d0_30_paise": 0, "d31_60_paise": 0, "d60_plus_paise": 0},
                    "last_payment_at": last.get(f.id), "reminders_sent": rem.get(f.id, 0)})
    return out


async def statement(db, farmer_id) -> dict:
    f = await db.get(Farmer, farmer_id)
    if not f:
        raise not_found("Farmer")
    events: list[tuple[datetime, int, dict]] = []
    inv_rows = (await db.execute(select(Invoice, InvoiceLine).join(InvoiceLine, InvoiceLine.invoice_id == Invoice.id)
                                 .where(Invoice.farmer_id == farmer_id))).tuples().all()
    for inv, ln in inv_rows:
        events.append((inv.issued_at, 0, {"date": ist_date(inv.issued_at), "kind": "invoice", "description": ln.description,
                                          "ref": inv.number, "qty": ln.qty, "unit": ln.unit, "rate_paise": ln.rate_paise,
                                          "debit_paise": max(ln.amount_paise, 0), "credit_paise": max(-ln.amount_paise, 0)}))
    ents = (await db.execute(select(LedgerEntry).where(LedgerEntry.farmer_id == farmer_id, LedgerEntry.account == A.farmer_receivable,
                                                       LedgerEntry.ref_type != "invoice"))).scalars().all()
    kinds = {"payment": "payment", "reversal": "reversal", "writeoff": "writeoff", "deposit_settle": "deposit"}
    for e in ents:
        events.append((e.created_at, 1, {"date": ist_date(e.created_at), "kind": kinds.get(e.ref_type, e.ref_type),
                                         "description": (e.reason or e.ref_type).capitalize(), "ref": None, "qty": None, "unit": None,
                                         "rate_paise": None, "debit_paise": max(e.amount_paise, 0), "credit_paise": max(-e.amount_paise, 0)}))
    events.sort(key=lambda t: (t[0], t[1]))
    run, lines = 0, []
    for _, _, d in events:
        run += d["debit_paise"] - d["credit_paise"]
        lines.append({**d, "balance_paise": run})
    billed = sum(x["debit_paise"] for x in lines if x["kind"] == "invoice")
    paid = sum(x["credit_paise"] for x in lines if x["kind"] == "payment")
    return {"farmer": await farmer_ref(db, farmer_id), "lines": lines, "total_billed_paise": billed, "total_paid_paise": paid,
            "balance_paise": await balance(db, farmer_id), "deposit_held_paise": await deposit_held(db, farmer_id),
            "bill_url": public_url("bill", {"k": "bill", "f": str(farmer_id)}),
            "pdf_url": public_url("bill", {"k": "bill", "f": str(farmer_id)}) + "/pdf"}


__all__ = ["and_"]
