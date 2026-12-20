from datetime import date as Date, datetime
from decimal import Decimal
from uuid import UUID

from app.core.common import ID_FARMER, ID_GENERIC, ID_INVOICE, ID_JOB, ID_OPERATOR, ID_PAYMENT, ID_TRACTOR, SLOT_EXAMPLE, TS, FarmerRef, ResourceRef, VillageRef
from app.core.enums import (InvoiceLineKind, InvoiceState, LedgerAccount, PaymentMethod, PaymentTerms, SubsidyState, TemplateKey)
from app.core.schema import F, O, Schema, ex, example_of

FR = example_of(FarmerRef)
TRACTOR = SLOT_EXAMPLE["resources"][0]


class EvidenceRef(Schema):
    model_config = ex({"kind": "meter_end", "media_key": "meter_photo/2026/12/20/b.jpg", "value": "1209.0"})
    kind: str = F("Evidence kind (meter_start, meter_end, field, farmer, otp, checkout).")
    media_key: str | None = O("Media key (GET /media/url).")
    value: str | None = O("Reading/value shown.")


LINE = {"id": ID_GENERIC, "kind": "service", "description": "Tractor + Rotavator, 19 Dec", "job_id": ID_JOB, "checkout_id": None,
        "qty": "4.000", "unit": "hour", "rate_paise": 100000, "amount_paise": 400000, "evidence": [example_of(EvidenceRef)]}


class InvoiceLineOut(Schema):
    model_config = ex(LINE)
    id: UUID = F("Line id.")
    kind: InvoiceLineKind = F("Line kind.")
    description: str = F("Description.")
    job_id: UUID | None = O("Verified job it comes from.")
    checkout_id: UUID | None = O("Tool checkout it comes from.")
    qty: Decimal = F("Quantity (hours, acres or days).")
    unit: str = F("Unit.")
    rate_paise: int = F("Rate from the tariff snapshot.")
    amount_paise: int = F("Amount (negative for discounts).")
    evidence: list[EvidenceRef] = F("Evidence behind the number.")


INV = {"id": ID_INVOICE, "number": "INV-1", "farmer": FR, "state": "posted", "payment_terms": "after_mandi", "issued_at": TS,
       "due_on": "2027-01-15", "total_paise": 1270000, "paid_paise": 300000, "balance_paise": 970000, "tax_note": "No GST applicable",
       "lines": [LINE], "bill_url": "http://localhost:8000/api/v1/p/bill/eyJmIjoiOGIwYyJ9.sig",
       "pdf_url": "http://localhost:8000/api/v1/p/bill/eyJmIjoiOGIwYyJ9.sig/pdf"}


class InvoiceOut(Schema):
    model_config = ex(INV)
    id: UUID = F("Invoice id.")
    number: str = F("Invoice number.")
    farmer: FarmerRef = F("Farmer.")
    state: InvoiceState = F("draft | posted | void.")
    payment_terms: PaymentTerms = F("immediate or after mandi sale.")
    issued_at: datetime | None = O("Posted at.")
    due_on: Date | None = O("Due date (mandi date for credit).")
    total_paise: int = F("Total.")
    paid_paise: int = F("Allocated payments.")
    balance_paise: int = F("Outstanding on this invoice.")
    tax_note: str = F("'No GST applicable' for machine hire.")
    lines: list[InvoiceLineOut] = F("Lines, each linked to evidence.")
    bill_url: str = F("Signed public Hindi bill link.")
    pdf_url: str | None = O("Signed link to the bill as PDF.")


class InvoiceCreate(Schema):
    model_config = ex({"payment_terms": "after_mandi", "due_on": "2027-01-15"})
    payment_terms: PaymentTerms = O("Terms.", PaymentTerms.immediate)
    due_on: Date | None = O("Due date (required for after_mandi).")


class AllocationIn(Schema):
    model_config = ex({"invoice_id": ID_INVOICE, "amount_paise": 300000})
    invoice_id: UUID = F("Invoice.")
    amount_paise: int = F("Amount.", gt=0)


class AllocationOut(Schema):
    model_config = ex({"invoice_id": ID_INVOICE, "invoice_number": "INV-1", "amount_paise": 300000})
    invoice_id: UUID = F("Invoice.")
    invoice_number: str = F("Number.")
    amount_paise: int = F("Amount.")


class PaymentIn(Schema):
    model_config = ex({"farmer_id": ID_FARMER, "method": "upi", "amount_paise": 300000, "upi_ref": "412398765432", "allocations": None})
    farmer_id: UUID = F("Farmer paying.")
    method: PaymentMethod = F("cash or upi (recorded by staff, not processed).")
    amount_paise: int = F("Amount.", gt=0)
    upi_ref: str | None = O("UPI reference (required for upi; staff verify it).")
    received_at: datetime | None = O("When received (default now).")
    allocations: list[AllocationIn] | None = O("Explicit allocation; default oldest invoice first.")
    note: str | None = O("Note.")


class PaymentOut(Schema):
    model_config = ex({"id": ID_PAYMENT, "farmer": FR, "method": "upi", "amount_paise": 300000, "upi_ref": "412398765432",
                       "verified": True, "received_at": TS, "allocations": [example_of(AllocationOut)], "unallocated_paise": 0,
                       "balance_after_paise": 970000})
    id: UUID = F("Payment id.")
    farmer: FarmerRef = F("Farmer.")
    method: PaymentMethod = F("Method.")
    amount_paise: int = F("Amount.")
    upi_ref: str | None = O("UPI ref.")
    verified: bool = F("Staff verified.")
    received_at: datetime = F("Received at.")
    allocations: list[AllocationOut] = F("Allocations.")
    unallocated_paise: int = F("Advance not yet allocated.")
    balance_after_paise: int = F("Farmer balance after this payment.")


class Ageing(Schema):
    model_config = ex({"d0_30_paise": 970000, "d31_60_paise": 0, "d60_plus_paise": 0})
    d0_30_paise: int = F("0–30 days after due date.")
    d31_60_paise: int = F("31–60 days.")
    d60_plus_paise: int = F("60+ days.")


class KhataRow(Schema):
    model_config = ex({"farmer": FR, "village": example_of(VillageRef), "balance_paise": 970000, "oldest_due_on": "2027-01-15",
                       "ageing": example_of(Ageing), "last_payment_at": TS, "reminders_sent": 1})
    farmer: FarmerRef = F("Farmer.")
    village: VillageRef | None = O("Village.")
    balance_paise: int = F("Outstanding (from ledger view).")
    oldest_due_on: Date | None = O("Oldest unpaid due date.")
    ageing: Ageing = F("Ageing buckets.")
    last_payment_at: datetime | None = O("Last payment.")
    reminders_sent: int = F("Reminders sent.")


class StatementLine(Schema):
    model_config = ex({"date": "2026-12-19", "kind": "invoice", "description": "Tractor + Rotavator 4 h @ ₹1,000", "ref": "INV-1",
                       "qty": "4.000", "unit": "hour", "rate_paise": 100000, "debit_paise": 400000, "credit_paise": 0, "balance_paise": 400000})
    date: Date = F("Date.")
    kind: str = F("invoice | payment | reversal | writeoff.")
    description: str = F("Description.")
    ref: str | None = O("Reference.")
    qty: Decimal | None = O("Qty.")
    unit: str | None = O("Unit.")
    rate_paise: int | None = O("Rate.")
    debit_paise: int = F("Charge.")
    credit_paise: int = F("Payment/credit.")
    balance_paise: int = F("Running balance.")


class StatementOut(Schema):
    model_config = ex({"farmer": FR, "lines": [example_of(StatementLine)], "total_billed_paise": 1270000, "total_paid_paise": 300000,
                       "balance_paise": 970000, "deposit_held_paise": 0, "bill_url": INV["bill_url"], "pdf_url": None})
    farmer: FarmerRef = F("Farmer.")
    lines: list[StatementLine] = F("Every job, payment and correction.")
    total_billed_paise: int = F("Billed.")
    total_paid_paise: int = F("Paid.")
    balance_paise: int = F("Balance.")
    deposit_held_paise: int = F("Deposits held (separate).")
    bill_url: str = F("Signed Hindi bill link.")
    pdf_url: str | None = O("PDF link.")


class ReversalIn(Schema):
    model_config = ex({"ledger_entry_id": ID_GENERIC, "reason": "UPI ref typed wrong; payment not received"})
    ledger_entry_id: UUID | None = O("Entry group to reverse (one of ledger_entry_id/payment_id).")
    payment_id: UUID | None = O("Payment to reverse.")
    reason: str = F("Reason (audit).", min_length=3)


class ReversalOut(Schema):
    model_config = ex({"reversal_entry_ids": [ID_GENERIC], "original_ids": [ID_GENERIC], "balance_after_paise": 1270000})
    reversal_entry_ids: list[UUID] = F("New reversing entries.")
    original_ids: list[UUID] = F("Original entries (untouched).")
    balance_after_paise: int = F("Farmer balance after.")


class VoidIn(Schema):
    model_config = ex({"reason": "Duplicate invoice"})
    reason: str = F("Reason.", min_length=3)


class WriteOffIn(Schema):
    model_config = ex({"farmer_id": ID_FARMER, "amount_paise": 5000, "reason": "Rounding"})
    farmer_id: UUID = F("Farmer.")
    amount_paise: int = F("Amount.", gt=0)
    reason: str = F("Reason.", min_length=3)


class LedgerEntryOut(Schema):
    model_config = ex({"id": ID_GENERIC, "account": "farmer_receivable", "farmer_id": ID_FARMER, "amount_paise": 1270000,
                       "ref_type": "invoice", "ref_id": ID_INVOICE, "reason": None, "reverses_id": None, "created_at": TS})
    id: UUID = F("Entry id.")
    account: LedgerAccount = F("Account.")
    farmer_id: UUID | None = O("Farmer.")
    amount_paise: int = F("Signed amount (debit +).")
    ref_type: str = F("Source type.")
    ref_id: UUID | None = O("Source id.")
    reason: str | None = O("Reason.")
    reverses_id: UUID | None = O("Entry this reverses.")
    created_at: datetime = F("Posted at.")


class ReminderOut(Schema):
    model_config = ex({"id": ID_GENERIC, "farmer": FR, "template": "due_reminder", "state": "sent", "created_at": TS, "sent_at": TS})
    id: UUID = F("Message id.")
    farmer: FarmerRef = F("Farmer.")
    template: TemplateKey = F("Template.")
    state: str = F("Delivery state.")
    created_at: datetime = F("Queued.")
    sent_at: datetime | None = O("Sent.")


class PayLine(Schema):
    model_config = ex({"operator": SLOT_EXAMPLE["resources"][2], "hours": "52.50", "overtime_hours": "4.50", "amount_paise": 945000})
    operator: ResourceRef = F("Operator.")
    hours: Decimal = F("Verified hours.")
    overtime_hours: Decimal = F("Overtime hours (after 8 h/day).")
    amount_paise: int = F("Pay.")


class PayrollOut(Schema):
    model_config = ex({"period_start": "2026-12-01", "period_end": "2026-12-15", "lines": [example_of(PayLine)], "total_paise": 945000})
    period_start: Date = F("Period start.")
    period_end: Date = F("Period end.")
    lines: list[PayLine] = F("One line per operator.")
    total_paise: int = F("Total.")


class LoanOut(Schema):
    model_config = ex({"id": ID_GENERIC, "resource": TRACTOR, "lender": "SBI Agri", "emi_paise": 1850000, "due_day": 5,
                       "paid_through": "2026-11-30", "next_due_on": "2027-01-05", "overdue": False})
    id: UUID = F("Loan id.")
    resource: ResourceRef = F("Financed machine.")
    lender: str = F("Lender.")
    emi_paise: int = F("EMI.")
    due_day: int = F("Day of month.")
    paid_through: Date | None = O("Paid through.")
    next_due_on: Date | None = O("Next due date.")
    overdue: bool = F("EMI overdue.")


class LoanIn(Schema):
    model_config = ex({"resource_id": ID_TRACTOR, "lender": "SBI Agri", "emi_paise": 1850000, "due_day": 5, "start_on": "2025-06-05"})
    resource_id: UUID = F("Machine.")
    lender: str = F("Lender.")
    emi_paise: int = F("EMI.", gt=0)
    due_day: int = F("Day of month.", ge=1, le=28)
    start_on: Date = F("First EMI date.")
    end_on: Date | None = O("Last EMI date.")


class LoanPatch(Schema):
    model_config = ex({"paid_through": "2026-12-31"})
    paid_through: Date = F("Mark paid through this date.")


class SubsidyOut(Schema):
    model_config = ex({"id": ID_GENERIC, "resource": TRACTOR, "scheme": "SMAM 40%", "rate_pct": 40.0, "amount_paise": 1000000000,
                       "state": "submitted", "docs": ["subsidy_doc/inv.pdf"], "submitted_on": "2026-10-02", "decided_on": None,
                       "disbursed_on": None, "notes": None, "allowed_transitions": ["under_review", "rejected"]})
    id: UUID = F("Claim id.")
    resource: ResourceRef = F("Machine (new harvester).")
    scheme: str = F("Scheme.")
    rate_pct: float = F("Subsidy rate.")
    amount_paise: int = F("Claimed amount.")
    state: SubsidyState = F("State (never assumed approved).")
    docs: list[str] = F("Document media keys.")
    submitted_on: Date | None = O("Submitted.")
    decided_on: Date | None = O("Decided.")
    disbursed_on: Date | None = O("Disbursed.")
    notes: str | None = O("Notes.")
    allowed_transitions: list[SubsidyState] = F("Next states.")


class SubsidyIn(Schema):
    model_config = ex({"resource_id": ID_TRACTOR, "scheme": "SMAM 40%", "rate_pct": 40.0, "amount_paise": 1000000000})
    resource_id: UUID = F("Machine.")
    scheme: str = F("Scheme.")
    rate_pct: float = F("Rate.", gt=0, le=100)
    amount_paise: int = F("Claimed amount.", gt=0)
    notes: str | None = O("Notes.")


class SubsidyPatch(Schema):
    model_config = ex({"to_state": "submitted", "docs": ["subsidy_doc/inv.pdf"], "note": "Filed at DDA office"})
    to_state: SubsidyState | None = O("Next state.")
    docs: list[str] | None = O("Document keys (replaces).")
    note: str | None = O("Note.")


class ExpenseIn(Schema):
    model_config = ex({"resource_id": ID_TRACTOR, "category": "tyre", "amount_paise": 1200000, "spent_on": "2026-12-10", "note": None, "litres": None})
    resource_id: UUID | None = O("Machine (null = overhead).")
    category: str = F("Category. Use 'diesel' for a diesel fill (seasonal, per machine).")
    amount_paise: int = F("Amount.", gt=0)
    spent_on: Date = F("Date.")
    note: str | None = O("Note.")
    litres: Decimal | None = O("Litres filled (diesel only).", gt=0)


class ExpenseOut(Schema):
    model_config = ex({"id": ID_GENERIC, "resource": TRACTOR, "category": "tyre", "amount_paise": 1200000, "spent_on": "2026-12-10",
                       "note": None, "litres": None, "approved": True})
    id: UUID = F("Expense id.")
    resource: ResourceRef | None = O("Machine.")
    category: str = F("Category.")
    amount_paise: int = F("Amount.")
    spent_on: Date = F("Date.")
    note: str | None = O("Note.")
    litres: Decimal | None = O("Litres filled (diesel only).")
    approved: bool = F("Owner-approved (counted in running cost).")


__all__ = ["ID_OPERATOR", "ID_PAYMENT"]
