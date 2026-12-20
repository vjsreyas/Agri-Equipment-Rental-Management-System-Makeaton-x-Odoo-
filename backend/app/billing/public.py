import html
import uuid
from decimal import Decimal

from sqlalchemy import BigInteger, func, select, text

from app.billing import service as billing
from app.billing.models import Invoice, InvoiceLine, Payment, PaymentAllocation
from app.config import service as cfg
from app.core.enums import InvoiceLineKind, InvoiceState
from app.core.links import verify
from app.core.timeutil import ist_date, utcnow
from app.farmers.models import Farmer, Village
from app.notify.templates import inr

KIND_EN = {"tool_rent": "Tool rent", "late_days": "Late days", "damage": "Damage", "group_discount": "Group discount", "adjustment": "Adjustment"}


def mask_phone(p: str) -> str:
    return p[:3] + "*" * max(len(p) - 7, 0) + p[-4:]


async def _work(db, job, bk) -> dict:
    'What the operator recorded, so the farmer can see the bill follows from the work.'
    from app.core import storage
    from app.core.enums import EvidenceKind
    from app.farmers.models import Field
    from app.fleet.models import Resource
    from app.jobs.models import Downtime, JobEvidence
    from app.jobs.service import _implement_of
    machine = job.primary_resource_id and await db.get(Resource, job.primary_resource_id)
    op = job.operator_id and await db.get(Resource, job.operator_id)
    imp = await _implement_of(db, bk.id)
    fld = bk.field_id and await db.get(Field, bk.field_id)
    dts = (await db.execute(select(Downtime).where(Downtime.job_id == job.id))).scalars().all()
    photo = (await db.execute(select(JobEvidence.media_key).where(
        JobEvidence.job_id == job.id, JobEvidence.kind == EvidenceKind.field, JobEvidence.media_key.is_not(None))
        .order_by(JobEvidence.created_at.desc()).limit(1))).scalar()
    hours = (Decimal(job.meter_end) - Decimal(job.meter_start)) if job.meter_end is not None and job.meter_start is not None else None
    return {"booking_ref": bk.ref, "field_label": fld.label if fld else None,
            "machine": machine and f"{machine.name} ({machine.code})", "implement": imp and imp.name, "operator": op and op.name,
            "started_at": job.started_at, "ended_at": job.ended_at, "meter_start": job.meter_start, "meter_end": job.meter_end,
            "meter_hours": hours, "non_billable_minutes": sum(d.minutes for d in dts if d.approved_by and not d.billable),
            "acres_done": job.acres_done, "confirm_method": job.confirm_method.value if job.confirm_method else None,
            "field_photo_url": storage.get_url(photo, 60 * 24) if photo else None}


async def bill(db, token: str) -> dict:
    from app.jobs.models import Job
    from app.scheduling.models import Booking, Service
    data = verify(token)
    if data.get("k") != "bill":
        from app.core.errors import not_found
        raise not_found("Bill")
    if "i" in data:
        invs = [await db.get(Invoice, uuid.UUID(data["i"]))]
    else:
        invs = list((await db.execute(select(Invoice).where(Invoice.farmer_id == uuid.UUID(data["f"]), Invoice.state == InvoiceState.posted)
                                      .order_by(func.cast(func.substr(Invoice.number, 5), BigInteger).desc(), Invoice.id.desc()))).scalars())
    if not invs or invs[0] is None:
        from app.core.errors import not_found
        raise not_found("Bill")
    farmer = await db.get(Farmer, invs[0].farmer_id)
    v = farmer.village_id and await db.get(Village, farmer.village_id)
    conf = await cfg.get_all(db)
    lines, total, cards = [], 0, []
    paid = await billing.paid_by_invoice(db, [i.id for i in invs])
    for inv in invs:
        if inv.state == InvoiceState.void:
            continue
        total += inv.total_paise
        inv_bal = inv.total_paise - paid.get(inv.id, 0)
        card = {"number": inv.number, "date": ist_date(inv.issued_at), "services_hi": [], "services_en": [], "total_paise": inv.total_paise,
                "paid_paise": paid.get(inv.id, 0), "balance_paise": inv_bal,
                "upi_qr_payload": f"upi://pay?pa={conf['upi_id']}&am={max(inv_bal, 0) / 100:.2f}&cu=INR&tn=Dharti%20{inv.number}"}
        cards.append(card)
        for ln in (await db.execute(select(InvoiceLine).where(InvoiceLine.invoice_id == inv.id).order_by(InvoiceLine.created_at))).scalars():
            name_en, name_hi, day = KIND_EN.get(ln.kind.value, ln.description), billing.KIND_HI.get(ln.kind, ln.description), ist_date(inv.issued_at)
            work = None
            if ln.job_id:
                job = await db.get(Job, ln.job_id)
                bk = await db.get(Booking, job.booking_id)
                svc = await db.get(Service, bk.service_id)
                name_en, name_hi = svc.name, svc.name_hi or svc.name
                day = ist_date(job.started_at) if job.started_at else day
                if ln.kind == InvoiceLineKind.service:
                    work = await _work(db, job, bk)
            if ln.kind == InvoiceLineKind.service:
                card["date"] = day
                card["services_hi"].append(name_hi)
                card["services_en"].append(name_en)
            lines.append({"invoice_number": inv.number, "date": day, "service_hi": name_hi, "service_en": name_en, "qty": ln.qty, "unit_hi": billing.UNIT_HI.get(ln.unit, ln.unit),
                          "rate_paise": ln.rate_paise, "amount_paise": ln.amount_paise, "kind": ln.kind.value, "work": work})
    ids = [i.id for i in invs]
    pays = (await db.execute(select(Payment).join(PaymentAllocation, PaymentAllocation.payment_id == Payment.id)
                             .where(PaymentAllocation.invoice_id.in_(ids)).distinct().order_by(Payment.received_at))).scalars().all() \
        if "i" in data else (await db.execute(select(Payment).where(Payment.farmer_id == farmer.id).order_by(Payment.received_at))).scalars().all()
    reversed_ids = {r for (r,) in (await db.execute(text("""SELECT o.ref_id FROM ledger_entry o JOIN ledger_entry r ON r.reverses_id = o.id
        WHERE o.ref_type = 'payment'"""))).tuples().all()}
    pays = [p for p in pays if p.id not in reversed_ids]
    paid_total = sum(paid.get(i.id, 0) for i in invs if i.state != InvoiceState.void)
    balance = total - paid_total
    return {"invoices": cards, "farmer_name": farmer.name, "village": v and v.name, "phone_masked": mask_phone(farmer.phone), "lines": lines,
            "payments": [{"date": ist_date(p.received_at), "method": p.method.value, "amount_paise": p.amount_paise} for p in pays],
            "total_paise": total, "paid_paise": paid_total, "balance_paise": balance,
            "tax_note_hi": "कोई GST लागू नहीं" if not conf["tax_rate_pct"] else f"GST {conf['tax_rate_pct']}% लागू",
            "upi_id": conf["upi_id"], "upi_qr_payload": f"upi://pay?pa={conf['upi_id']}&am={max(balance, 0) / 100:.2f}&cu=INR&tn=Dharti%20Agri",
            "generated_at": utcnow()}


def render_html(b: dict) -> str:
    e = html.escape
    rows_by_invoice: dict[str, list[str]] = {}
    for x in b["lines"]:
        rows_by_invoice.setdefault(x["invoice_number"], []).append(
            f"<tr><td>{x['date']:%d/%m/%Y}</td><td>{e(x['service_hi'])}<br><small>{e(x['service_en'])}</small></td>"
            f"<td class=n>{Decimal(x['qty']).normalize():f} {e(x['unit_hi'])}</td><td class=n>₹{inr(x['rate_paise'])}</td>"
            f"<td class=n>₹{inr(x['amount_paise'])}</td></tr>"
        )
    sections = []
    for invoice in b["invoices"]:
        number = invoice["number"]
        rows = "".join(rows_by_invoice.get(number, []))
        sections.append(f"""<section>
<h2>{e(number)} <small>· {invoice['date']:%d/%m/%Y}</small></h2>
<table><thead><tr><th>तारीख</th><th>सेवा</th><th class=n>मात्रा</th><th class=n>दर</th><th class=n>राशि</th></tr></thead>
<tbody>{rows}</tbody></table>
<p>कुल ₹{inr(invoice['total_paise'])} · जमा ₹{inr(invoice['paid_paise'])} · <b>बकाया ₹{inr(max(invoice['balance_paise'], 0))}</b></p>
</section>""")
    pays = "".join(f"<tr><td>{x['date']:%d/%m/%Y}</td><td>{e(x['method'].upper())}</td><td class=n>₹{inr(x['amount_paise'])}</td></tr>" for x in b["payments"])
    return f"""<!doctype html><html lang="hi"><head><meta charset="utf-8"><style>
body{{font-family:'Noto Sans Devanagari','Lohit Devanagari','DejaVu Sans',sans-serif;font-size:13px;color:#111;margin:24px}}
h1{{font-size:20px;margin:0}} table{{width:100%;border-collapse:collapse;margin:12px 0}} th,td{{border-bottom:1px solid #ccc;padding:6px;text-align:left}}
h2{{font-size:16px;color:#17452c;margin:0;break-after:avoid}} section{{border-top:1px solid #b7cfbf;padding-top:12px;margin-top:18px}}
.n{{text-align:right}} .tot td{{font-weight:bold;font-size:15px}} small{{color:#555}}</style></head><body>
<h1>धरती एग्री रेंटल्स - बिल</h1><p>{e(b['farmer_name'])} · {e(b['village'] or '')} · {e(b['phone_masked'])}</p>
{''.join(sections)}
<table class=tot><tr><td>कुल</td><td class=n>₹{inr(b['total_paise'])}</td></tr><tr><td>जमा</td><td class=n>₹{inr(b['paid_paise'])}</td></tr>
<tr><td>बकाया</td><td class=n>₹{inr(max(b['balance_paise'], 0))}</td></tr></table>
{('<h3>भुगतान</h3><table>' + pays + '</table>') if pays else ''}
<p>{e(b['tax_note_hi'])} · UPI: {e(b['upi_id'])}</p></body></html>"""


def render_pdf(b: dict) -> bytes:
    from weasyprint import HTML
    return HTML(string=render_html(b)).write_pdf()
