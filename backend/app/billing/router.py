import uuid
from datetime import date, datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy import BigInteger, column, func, select, table
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit.service import emit
from app.billing import finance, service
from app.billing.models import Expense, Invoice, LedgerEntry, LoanEmi, Payment, SubsidyClaim
from app.billing.schemas import (ExpenseIn, ExpenseOut, InvoiceCreate, InvoiceOut, KhataRow, LedgerEntryOut, LoanIn, LoanOut,
                                 LoanPatch, PaymentIn, PaymentOut, PayrollOut, ReminderOut, ReversalIn, ReversalOut, StatementOut,
                                 SubsidyIn, SubsidyOut, SubsidyPatch, VoidIn, WriteOffIn)
from app.core.db import get_db
from app.core.enums import ErrorCode, InvoiceState, SubsidyState, TemplateKey
from app.core.errors import AppError, not_found
from app.core.pagination import paginate
from app.core.schema import Page
from app.core.security import STAFF, require
from app.core.timeutil import utcnow
from app.farmers.models import Farmer
from app.fleet.models import Resource
from app.notify.models import OutboxMessage

router = APIRouter(tags=["billing"])
fin = APIRouter(tags=["finance"])
DEP = require(*STAFF)
OWNER = require()
ISO = datetime.fromisoformat


@router.post("/jobs/{job_id}/invoice", response_model=InvoiceOut, status_code=201, summary="Generate & post invoice from a VERIFIED job")
async def invoice_job(job_id: uuid.UUID, body: InvoiceCreate, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    inv = await service.invoice_job(db, actor, job_id, body.payment_terms, body.due_on)
    await db.commit()
    return await service.invoice_out(db, inv)


@router.get("/invoices", response_model=Page(InvoiceOut), summary="Invoices, highest bill number first")
async def list_invoices(farmer_id: uuid.UUID | None = None, state: InvoiceState | None = None, cursor: str | None = None,
                        limit: int = Query(50, le=200), db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    stmt = select(Invoice)
    if farmer_id:
        stmt = stmt.where(Invoice.farmer_id == farmer_id)
    if state:
        stmt = stmt.where(Invoice.state == state)
    seq = func.cast(func.substr(Invoice.number, 5), BigInteger)
    if cursor:
        from app.core.pagination import decode
        stmt = stmt.where(seq < int(decode(cursor)[0]))
    items = list((await db.execute(stmt.order_by(seq.desc(), Invoice.id.desc()).limit(limit + 1))).scalars())
    nxt = None
    if len(items) > limit:
        items = items[:limit]
        from app.core.pagination import encode
        nxt = encode(int(items[-1].number[4:]))
    return {"items": [await service.invoice_out(db, i) for i in items], "next_cursor": nxt}


async def _inv(db, invoice_id) -> Invoice:
    inv = await db.get(Invoice, invoice_id)
    if not inv:
        raise not_found("Invoice")
    return inv


@router.get("/invoices/{invoice_id}", response_model=InvoiceOut, summary="Invoice with evidence per line")
async def get_invoice(invoice_id: uuid.UUID, db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    return await service.invoice_out(db, await _inv(db, invoice_id))


@router.post("/invoices/{invoice_id}/void", response_model=InvoiceOut, summary="Void (owner; reversal entries)")
async def void_invoice(invoice_id: uuid.UUID, body: VoidIn, db: AsyncSession = Depends(get_db), actor=Depends(OWNER)):
    inv = await service.void_invoice(db, actor, await _inv(db, invoice_id), body.reason)
    await db.commit()
    return await service.invoice_out(db, inv)


@router.post("/payments", response_model=PaymentOut, status_code=201, summary="Record cash/UPI payment, allocate oldest first")
async def record_payment(body: PaymentIn, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    p = await service.record_payment(db, actor, body)
    await db.commit()
    return await service.payment_out(db, p)


@router.get("/payments", response_model=Page(PaymentOut), summary="Payments (newest first)")
async def list_payments(farmer_id: uuid.UUID | None = None, cursor: str | None = None, limit: int = Query(50, le=200),
                        db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    stmt = select(Payment)
    if farmer_id:
        stmt = stmt.where(Payment.farmer_id == farmer_id)
    items, nxt = await paginate(db, stmt, Payment.received_at, Payment.id, cursor, limit, desc=True, cast=ISO)
    return {"items": [await service.payment_out(db, p) for p in items], "next_cursor": nxt}


@router.get("/khata", response_model=Page(KhataRow), summary="Farmer balances with ageing")
async def khata(village_id: uuid.UUID | None = None, min_balance_paise: int | None = Query(None, description="Default: any non-zero balance"),
                cursor: str | None = None, limit: int = Query(50, le=200), db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    v = table("v_farmer_balance", column("farmer_id"), column("balance_paise"))
    cond = (v.c.balance_paise >= min_balance_paise) if min_balance_paise is not None else (v.c.balance_paise != 0)
    stmt = select(Farmer).where(Farmer.id.in_(select(v.c.farmer_id).where(cond)))
    if village_id:
        stmt = stmt.where(Farmer.village_id == village_id)
    items, nxt = await paginate(db, stmt, Farmer.name, Farmer.id, cursor, limit)
    return {"items": await service.khata_rows(db, items), "next_cursor": nxt}


@router.get("/farmers/{farmer_id}/statement", response_model=StatementOut, summary="Consolidated farmer statement")
async def statement(farmer_id: uuid.UUID, db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    return await service.statement(db, farmer_id)


@router.get("/ledger", response_model=Page(LedgerEntryOut), summary="Ledger entries (insert-only, newest first)")
async def ledger(farmer_id: uuid.UUID | None = None, cursor: str | None = None, limit: int = Query(50, le=200),
                 db: AsyncSession = Depends(get_db), _=Depends(OWNER)):
    stmt = select(LedgerEntry)
    if farmer_id:
        stmt = stmt.where(LedgerEntry.farmer_id == farmer_id)
    items, nxt = await paginate(db, stmt, LedgerEntry.created_at, LedgerEntry.id, cursor, limit, desc=True, cast=ISO)
    return {"items": items, "next_cursor": nxt}


@router.post("/ledger/reversal", response_model=ReversalOut, status_code=201, summary="Correct a posted entry by reversal (owner)")
async def reversal(body: ReversalIn, db: AsyncSession = Depends(get_db), actor=Depends(OWNER)):
    out = await service.reverse(db, actor, body.ledger_entry_id, body.payment_id, body.reason)
    await db.commit()
    return out


@router.post("/ledger/write-off", response_model=ReversalOut, status_code=201, summary="Write off a balance (owner)")
async def write_off(body: WriteOffIn, db: AsyncSession = Depends(get_db), actor=Depends(OWNER)):
    out = await service.write_off(db, actor, body.farmer_id, body.amount_paise, body.reason)
    await db.commit()
    return out


@router.get("/reminders", response_model=Page(ReminderOut), summary="Reminder log (due-date reminders sent to farmers)")
async def reminders(farmer_id: uuid.UUID | None = None, cursor: str | None = None, limit: int = Query(50, le=200),
                    db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    stmt = select(OutboxMessage).where(OutboxMessage.template == TemplateKey.due_reminder.value)
    if farmer_id:
        stmt = stmt.where(OutboxMessage.farmer_id == farmer_id)
    items, nxt = await paginate(db, stmt, OutboxMessage.created_at, OutboxMessage.id, cursor, limit, desc=True, cast=ISO)
    return {"items": [{"id": m.id, "farmer": await service.farmer_ref(db, m.farmer_id), "template": m.template, "state": m.state.value,
                       "created_at": m.created_at, "sent_at": m.sent_at} for m in items], "next_cursor": nxt}


@fin.get("/payroll", response_model=PayrollOut, summary="Operator pay sheet for a period (owner)")
async def payroll(period_start: date, period_end: date, db: AsyncSession = Depends(get_db), _=Depends(OWNER)):
    return await finance.payroll(db, period_start, period_end)


@fin.get("/loans", response_model=Page(LoanOut), summary="Machine loans / EMIs")
async def loans(db: AsyncSession = Depends(get_db), _=Depends(OWNER)):
    rows = (await db.execute(select(LoanEmi).order_by(LoanEmi.created_at))).scalars().all()
    return {"items": [await finance.loan_out(db, x) for x in rows], "next_cursor": None}


@fin.post("/loans", response_model=LoanOut, status_code=201, summary="Add a loan")
async def add_loan(body: LoanIn, db: AsyncSession = Depends(get_db), actor=Depends(OWNER)):
    if not await db.get(Resource, body.resource_id):
        raise not_found("Machine")
    x = LoanEmi(**body.model_dump())
    db.add(x)
    await db.flush()
    await emit(db, actor, "loan.created", "loan_emi", x.id, after=body.model_dump(mode="json"))
    await db.commit()
    return await finance.loan_out(db, x)


@fin.patch("/loans/{loan_id}", response_model=LoanOut, summary="Mark EMI paid")
async def patch_loan(loan_id: uuid.UUID, body: LoanPatch, db: AsyncSession = Depends(get_db), actor=Depends(OWNER)):
    x = await db.get(LoanEmi, loan_id)
    if not x:
        raise not_found("Loan")
    if x.paid_through and body.paid_through < x.paid_through:
        raise AppError(ErrorCode.VALIDATION_FAILED, "paid_through cannot move backwards.", {"current": str(x.paid_through)})
    before = x.paid_through
    x.paid_through = body.paid_through
    await emit(db, actor, "loan.paid", "loan_emi", x.id, before={"paid_through": before}, after={"paid_through": x.paid_through})
    await db.commit()
    return await finance.loan_out(db, x)


@fin.get("/subsidy-claims", response_model=Page(SubsidyOut), summary="Subsidy claims")
async def subsidies(db: AsyncSession = Depends(get_db), _=Depends(OWNER)):
    rows = (await db.execute(select(SubsidyClaim).order_by(SubsidyClaim.created_at))).scalars().all()
    return {"items": [await finance.subsidy_out(db, c) for c in rows], "next_cursor": None}


@fin.post("/subsidy-claims", response_model=SubsidyOut, status_code=201, summary="Create a subsidy claim (Draft)")
async def add_subsidy(body: SubsidyIn, db: AsyncSession = Depends(get_db), actor=Depends(OWNER)):
    if not await db.get(Resource, body.resource_id):
        raise not_found("Machine")
    c = SubsidyClaim(resource_id=body.resource_id, scheme=body.scheme, rate=body.rate_pct / 100, amount_paise=body.amount_paise,
                     state=SubsidyState.draft, notes=body.notes)
    db.add(c)
    await db.flush()
    await emit(db, actor, "subsidy.created", "subsidy_claim", c.id, after={"state": "draft", "amount_paise": c.amount_paise})
    await db.commit()
    return await finance.subsidy_out(db, c)


@fin.patch("/subsidy-claims/{claim_id}", response_model=SubsidyOut, summary="Advance the subsidy workflow")
async def patch_subsidy(claim_id: uuid.UUID, body: SubsidyPatch, db: AsyncSession = Depends(get_db), actor=Depends(OWNER)):
    c = await db.get(SubsidyClaim, claim_id)
    if not c:
        raise not_found("Subsidy claim")
    await finance.advance_subsidy(db, actor, c, body.to_state, body.docs, body.note)
    await db.commit()
    return await finance.subsidy_out(db, c)


async def _expense_out(db, e: Expense) -> dict:
    r = e.resource_id and await db.get(Resource, e.resource_id)
    return {"id": e.id, "resource": r and finance.rref(r), "category": e.category, "amount_paise": e.amount_paise,
            "spent_on": e.spent_on, "note": e.note, "litres": e.litres, "approved": e.approved_by is not None}


@fin.get("/expenses", response_model=Page(ExpenseOut), summary="Other expenses")
async def expenses(resource_id: uuid.UUID | None = None, db: AsyncSession = Depends(get_db), _=Depends(OWNER)):
    q = select(Expense).order_by(Expense.spent_on.desc(), Expense.id)
    if resource_id:
        q = q.where(Expense.resource_id == resource_id)
    return {"items": [await _expense_out(db, e) for e in (await db.execute(q)).scalars()], "next_cursor": None}


@fin.post("/expenses", response_model=ExpenseOut, status_code=201, summary="Record an expense (owner-approved)")
async def add_expense(body: ExpenseIn, db: AsyncSession = Depends(get_db), actor=Depends(OWNER)):
    if body.resource_id and not await db.get(Resource, body.resource_id):
        raise not_found("Machine")
    e = Expense(**body.model_dump(), approved_by=actor.id)
    db.add(e)
    await db.flush()
    await emit(db, actor, "expense.recorded", "expense", e.id, after=body.model_dump(mode="json"))
    await db.commit()
    return await _expense_out(db, e)


__all__ = ["func", "utcnow"]
