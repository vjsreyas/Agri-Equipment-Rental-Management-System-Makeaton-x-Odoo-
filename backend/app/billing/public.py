"""Public Hindi bill (signed link, no login) + PDF (WeasyPrint with Devanagari fonts in the image)."""
import html
import uuid
from decimal import Decimal

from sqlalchemy import select, text

from app.billing import service as billing
from app.billing.models import Invoice, InvoiceLine, Payment, PaymentAllocation
from app.config import service as cfg
from app.core.enums import InvoiceState
from app.core.links import verify
from app.core.timeutil import ist_date, utcnow
from app.farmers.models import Farmer, Village
from app.notify.templates import inr

KIND_EN = {"tool_rent": "Tool rent", "late_days": "Late days", "damage": "Damage", "group_discount": "Group discount", "adjustment": "Adjustment"}


def mask_phone(p: str) -> str:
    return p[:3] + "*" * max(len(p) - 7, 0) + p[-4:]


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
                                      .order_by(Invoice.issued_at))).scalars())
    if not invs or invs[0] is None:
        from app.core.errors import not_found
        raise not_found("Bill")
    farmer = await db.get(Farmer, invs[0].farmer_id)
    v = farmer.village_id and await db.get(Village, farmer.village_id)
    conf = await cfg.get_all(db)
    lines, total = [], 0
    paid = await billing.paid_by_invoice(db, [i.id for i in invs])
    for inv in invs:
        if inv.state == InvoiceState.void:
            continue
        total += inv.total_paise
        for ln in (await db.execute(select(InvoiceLine).where(InvoiceLine.invoice_id == inv.id).order_by(InvoiceLine.created_at))).scalars():
            name_en, name_hi, day = KIND_EN.get(ln.kind.value, ln.description), billing.KIND_HI.get(ln.kind, ln.description), ist_date(inv.issued_at)
            if ln.job_id:
                job = await db.get(Job, ln.job_id)
                svc = await db.get(Service, (await db.get(Booking, job.booking_id)).service_id)
                name_en, name_hi = svc.name, svc.name_hi or svc.name
                day = ist_date(job.started_at) if job.started_at else day
            lines.append({"date": day, "service_hi": name_hi, "service_en": name_en, "qty": ln.qty, "unit_hi": billing.UNIT_HI.get(ln.unit, ln.unit),
                          "rate_paise": ln.rate_paise, "amount_paise": ln.amount_paise})
    ids = [i.id for i in invs]
    pays = (await db.execute(select(Payment).join(PaymentAllocation, PaymentAllocation.payment_id == Payment.id)
                             .where(PaymentAllocation.invoice_id.in_(ids)).distinct().order_by(Payment.received_at))).scalars().all() \
        if "i" in data else (await db.execute(select(Payment).where(Payment.farmer_id == farmer.id).order_by(Payment.received_at))).scalars().all()
    reversed_ids = {r for (r,) in (await db.execute(text("""SELECT o.ref_id FROM ledger_entry o JOIN ledger_entry r ON r.reverses_id = o.id
        WHERE o.ref_type = 'payment'"""))).tuples().all()}
    pays = [p for p in pays if p.id not in reversed_ids]
    paid_total = sum(paid.get(i.id, 0) for i in invs if i.state != InvoiceState.void)
    balance = total - paid_total
    return {"farmer_name": farmer.name, "village": v and v.name, "phone_masked": mask_phone(farmer.phone), "lines": lines,
            "payments": [{"date": ist_date(p.received_at), "method": p.method.value, "amount_paise": p.amount_paise} for p in pays],
            "total_paise": total, "paid_paise": paid_total, "balance_paise": balance,
            "tax_note_hi": "कोई GST लागू नहीं" if not conf["tax_rate_pct"] else f"GST {conf['tax_rate_pct']}% लागू",
            "upi_id": conf["upi_id"], "upi_qr_payload": f"upi://pay?pa={conf['upi_id']}&am={max(balance, 0) / 100:.2f}&cu=INR&tn=Dharti%20Agri",
            "generated_at": utcnow()}


def render_html(b: dict) -> str:
    e = html.escape
    rows = "".join(
        f"<tr><td>{x['date']:%d/%m/%Y}</td><td>{e(x['service_hi'])}<br><small>{e(x['service_en'])}</small></td>"
        f"<td class=n>{Decimal(x['qty']).normalize():f} {e(x['unit_hi'])}</td><td class=n>₹{inr(x['rate_paise'])}</td>"
        f"<td class=n>₹{inr(x['amount_paise'])}</td></tr>" for x in b["lines"])
    pays = "".join(f"<tr><td>{x['date']:%d/%m/%Y}</td><td>{e(x['method'].upper())}</td><td class=n>₹{inr(x['amount_paise'])}</td></tr>" for x in b["payments"])
    return f"""<!doctype html><html lang="hi"><head><meta charset="utf-8"><style>
body{{font-family:'Noto Sans Devanagari','Lohit Devanagari','DejaVu Sans',sans-serif;font-size:13px;color:#111;margin:24px}}
h1{{font-size:20px;margin:0}} table{{width:100%;border-collapse:collapse;margin:12px 0}} th,td{{border-bottom:1px solid #ccc;padding:6px;text-align:left}}
.n{{text-align:right}} .tot td{{font-weight:bold;font-size:15px}} small{{color:#555}}</style></head><body>
<h1>धरती एग्री रेंटल्स - बिल</h1><p>{e(b['farmer_name'])} · {e(b['village'] or '')} · {e(b['phone_masked'])}</p>
<table><tr><th>तारीख</th><th>सेवा</th><th class=n>मात्रा</th><th class=n>दर</th><th class=n>राशि</th></tr>{rows}</table>
<table class=tot><tr><td>कुल</td><td class=n>₹{inr(b['total_paise'])}</td></tr><tr><td>जमा</td><td class=n>₹{inr(b['paid_paise'])}</td></tr>
<tr><td>बकाया</td><td class=n>₹{inr(max(b['balance_paise'], 0))}</td></tr></table>
{('<h3>भुगतान</h3><table>' + pays + '</table>') if pays else ''}
<p>{e(b['tax_note_hi'])} · UPI: {e(b['upi_id'])}</p></body></html>"""


def render_pdf(b: dict) -> bytes:
    from weasyprint import HTML
    return HTML(string=render_html(b)).write_pdf()
