import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query, Response

from app.billing.schemas import (ExpenseIn, ExpenseOut, InvoiceCreate, InvoiceOut, KhataRow, LedgerEntryOut, LoanIn, LoanOut,
                                 LoanPatch, PaymentIn, PaymentOut, PayrollOut, ReminderOut, ReversalIn, ReversalOut, StatementOut,
                                 SubsidyIn, SubsidyOut, SubsidyPatch, VoidIn, WriteOffIn)
from app.core.enums import InvoiceState
from app.core.mock import MOCK, mock
from app.core.schema import Page
from app.core.security import STAFF, require

router = APIRouter(tags=["billing"])
fin = APIRouter(tags=["finance"])
DEP = require(*STAFF)
OWNER = require()


@router.post("/jobs/{job_id}/invoice", response_model=InvoiceOut, status_code=201, summary="Generate & post invoice from a VERIFIED job", **MOCK)
async def invoice_job(job_id: uuid.UUID, body: InvoiceCreate, response: Response, _=Depends(DEP)):
    return mock(response, InvoiceOut)


@router.get("/invoices", response_model=Page(InvoiceOut), summary="Invoices", **MOCK)
async def list_invoices(response: Response, farmer_id: uuid.UUID | None = None, state: InvoiceState | None = None,
                        cursor: str | None = None, _=Depends(DEP)):
    return mock(response, Page(InvoiceOut))


@router.get("/invoices/{invoice_id}", response_model=InvoiceOut, summary="Invoice with evidence per line", **MOCK)
async def get_invoice(invoice_id: uuid.UUID, response: Response, _=Depends(DEP)):
    return mock(response, InvoiceOut, id=str(invoice_id))


@router.post("/invoices/{invoice_id}/void", response_model=InvoiceOut, summary="Void (owner; reversal entries)", **MOCK)
async def void_invoice(invoice_id: uuid.UUID, body: VoidIn, response: Response, _=Depends(OWNER)):
    return mock(response, InvoiceOut, id=str(invoice_id), state="void")


@router.post("/payments", response_model=PaymentOut, status_code=201, summary="Record cash/UPI payment, allocate oldest first", **MOCK)
async def record_payment(body: PaymentIn, response: Response, _=Depends(DEP)):
    return mock(response, PaymentOut, method=body.method, amount_paise=body.amount_paise)


@router.get("/payments", response_model=Page(PaymentOut), summary="Payments", **MOCK)
async def list_payments(response: Response, farmer_id: uuid.UUID | None = None, cursor: str | None = None, _=Depends(DEP)):
    return mock(response, Page(PaymentOut))


@router.get("/khata", response_model=Page(KhataRow), summary="Farmer balances with ageing", **MOCK)
async def khata(response: Response, village_id: uuid.UUID | None = None, min_balance_paise: int | None = None,
                cursor: str | None = None, limit: int = Query(50, le=200), _=Depends(DEP)):
    return mock(response, Page(KhataRow))


@router.get("/farmers/{farmer_id}/statement", response_model=StatementOut, summary="Consolidated farmer statement", **MOCK)
async def statement(farmer_id: uuid.UUID, response: Response, _=Depends(DEP)):
    return mock(response, StatementOut)


@router.get("/ledger", response_model=Page(LedgerEntryOut), summary="Ledger entries (insert-only)", **MOCK)
async def ledger(response: Response, farmer_id: uuid.UUID | None = None, cursor: str | None = None, _=Depends(OWNER)):
    return mock(response, Page(LedgerEntryOut))


@router.post("/ledger/reversal", response_model=ReversalOut, status_code=201, summary="Correct a posted entry by reversal (owner)", **MOCK)
async def reversal(body: ReversalIn, response: Response, _=Depends(OWNER)):
    return mock(response, ReversalOut)


@router.post("/ledger/write-off", response_model=ReversalOut, status_code=201, summary="Write off a balance (owner)", **MOCK)
async def write_off(body: WriteOffIn, response: Response, _=Depends(OWNER)):
    return mock(response, ReversalOut)


@router.get("/reminders", response_model=Page(ReminderOut), summary="Reminder log", **MOCK)
async def reminders(response: Response, farmer_id: uuid.UUID | None = None, cursor: str | None = None, _=Depends(DEP)):
    return mock(response, Page(ReminderOut))


@fin.get("/payroll", response_model=PayrollOut, summary="Operator pay sheet for a period (owner)", **MOCK)
async def payroll(response: Response, period_start: date, period_end: date, _=Depends(OWNER)):
    return mock(response, PayrollOut)


@fin.get("/loans", response_model=Page(LoanOut), summary="Machine loans / EMIs", **MOCK)
async def loans(response: Response, _=Depends(OWNER)):
    return mock(response, Page(LoanOut))


@fin.post("/loans", response_model=LoanOut, status_code=201, summary="Add a loan", **MOCK)
async def add_loan(body: LoanIn, response: Response, _=Depends(OWNER)):
    return mock(response, LoanOut)


@fin.patch("/loans/{loan_id}", response_model=LoanOut, summary="Mark EMI paid", **MOCK)
async def patch_loan(loan_id: uuid.UUID, body: LoanPatch, response: Response, _=Depends(OWNER)):
    return mock(response, LoanOut, id=str(loan_id))


@fin.get("/subsidy-claims", response_model=Page(SubsidyOut), summary="Subsidy claims", **MOCK)
async def subsidies(response: Response, _=Depends(OWNER)):
    return mock(response, Page(SubsidyOut))


@fin.post("/subsidy-claims", response_model=SubsidyOut, status_code=201, summary="Create a subsidy claim (Draft)", **MOCK)
async def add_subsidy(body: SubsidyIn, response: Response, _=Depends(OWNER)):
    return mock(response, SubsidyOut, state="draft")


@fin.patch("/subsidy-claims/{claim_id}", response_model=SubsidyOut, summary="Advance the subsidy workflow", **MOCK)
async def patch_subsidy(claim_id: uuid.UUID, body: SubsidyPatch, response: Response, _=Depends(OWNER)):
    return mock(response, SubsidyOut, id=str(claim_id))


@fin.get("/expenses", response_model=Page(ExpenseOut), summary="Other expenses", **MOCK)
async def expenses(response: Response, resource_id: uuid.UUID | None = None, _=Depends(OWNER)):
    return mock(response, Page(ExpenseOut))


@fin.post("/expenses", response_model=ExpenseOut, status_code=201, summary="Record an expense (owner-approved)", **MOCK)
async def add_expense(body: ExpenseIn, response: Response, _=Depends(OWNER)):
    return mock(response, ExpenseOut)
