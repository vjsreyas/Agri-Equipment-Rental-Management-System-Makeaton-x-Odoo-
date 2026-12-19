import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import ARRAY, CheckConstraint, ForeignKey, Integer, Numeric, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import E, Entity
from app.core.enums import InvoiceLineKind, InvoiceState, LedgerAccount, PaymentMethod, PaymentTerms, SubsidyState


class Invoice(Entity):
    __tablename__ = "invoice"
    number: Mapped[str] = mapped_column(unique=True, server_default=text("'INV-' || nextval('invoice_no_seq')"))
    farmer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("farmer.id"), index=True)
    state: Mapped[InvoiceState] = mapped_column(E(InvoiceState), default=InvoiceState.draft)
    payment_terms: Mapped[PaymentTerms] = mapped_column(E(PaymentTerms), default=PaymentTerms.immediate)
    issued_at: Mapped[datetime | None]
    due_on: Mapped[date | None]
    total_paise: Mapped[int] = mapped_column(default=0)
    voided_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))
    void_reason: Mapped[str | None]


class InvoiceLine(Entity):
    __tablename__ = "invoice_line"
    invoice_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("invoice.id"), index=True)
    job_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("job.id"))
    checkout_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("tool_checkout.id"))
    resource_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("resource.id"))
    kind: Mapped[InvoiceLineKind] = mapped_column(E(InvoiceLineKind))
    description: Mapped[str]
    qty: Mapped[Decimal] = mapped_column(Numeric(10, 3))
    unit: Mapped[str]
    rate_paise: Mapped[int]
    amount_paise: Mapped[int]
    evidence: Mapped[dict] = mapped_column(default=dict)
    __table_args__ = (CheckConstraint("job_id IS NOT NULL OR checkout_id IS NOT NULL OR kind = 'adjustment'",
                                      name="verified_source"),)


class LedgerEntry(Entity):
    """Insert-only. amount_paise > 0 = debit. Receivable balance = sum over farmer_receivable."""
    __tablename__ = "ledger_entry"
    account: Mapped[LedgerAccount] = mapped_column(E(LedgerAccount), index=True)
    farmer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("farmer.id"), index=True)
    resource_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("resource.id"))
    amount_paise: Mapped[int]
    ref_type: Mapped[str]
    ref_id: Mapped[uuid.UUID | None]
    entry_group: Mapped[uuid.UUID]
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))
    reason: Mapped[str | None]
    reverses_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("ledger_entry.id"), unique=True)


class Payment(Entity):
    __tablename__ = "payment"
    farmer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("farmer.id"), index=True)
    method: Mapped[PaymentMethod] = mapped_column(E(PaymentMethod))
    amount_paise: Mapped[int]
    upi_ref: Mapped[str | None]
    received_at: Mapped[datetime]
    recorded_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))
    verified_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))
    verified_at: Mapped[datetime | None]
    note: Mapped[str | None]
    __table_args__ = (CheckConstraint("amount_paise > 0", name="positive"),)


class PaymentAllocation(Entity):
    """Sum per payment <= payment amount (deferred constraint trigger)."""
    __tablename__ = "payment_allocation"
    payment_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("payment.id"), index=True)
    invoice_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("invoice.id"), index=True)
    amount_paise: Mapped[int]
    __table_args__ = (CheckConstraint("amount_paise > 0", name="positive"), UniqueConstraint("payment_id", "invoice_id"))


class LoanEmi(Entity):
    __tablename__ = "loan_emi"
    resource_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("resource.id"), index=True)
    lender: Mapped[str]
    emi_paise: Mapped[int]
    due_day: Mapped[int] = mapped_column(Integer)
    start_on: Mapped[date]
    end_on: Mapped[date | None]
    paid_through: Mapped[date | None]


class SubsidyClaim(Entity):
    __tablename__ = "subsidy_claim"
    resource_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("resource.id"))
    scheme: Mapped[str]
    rate: Mapped[Decimal] = mapped_column(Numeric(5, 4))
    amount_paise: Mapped[int]
    state: Mapped[SubsidyState] = mapped_column(E(SubsidyState), default=SubsidyState.draft)
    docs: Mapped[list[str]] = mapped_column(ARRAY(String), default=list, server_default="{}")
    submitted_on: Mapped[date | None]
    decided_on: Mapped[date | None]
    disbursed_on: Mapped[date | None]
    notes: Mapped[str | None]


class Expense(Entity):
    __tablename__ = "expense"
    resource_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("resource.id"), index=True)
    category: Mapped[str]
    amount_paise: Mapped[int]
    spent_on: Mapped[date]
    note: Mapped[str | None]
    approved_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))


class WageRule(Entity):
    __tablename__ = "wage_rule"
    operator_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("resource.id"), unique=True)
    per_hour_paise: Mapped[int]
    per_day_paise: Mapped[int | None]
    overtime_after_hours: Mapped[Decimal] = mapped_column(Numeric(4, 1), default=8)
    overtime_multiplier: Mapped[Decimal] = mapped_column(Numeric(4, 2), default=Decimal("1.5"))


class PayPeriodLine(Entity):
    __tablename__ = "pay_period_line"
    operator_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("resource.id"))
    period_start: Mapped[date]
    period_end: Mapped[date]
    hours: Mapped[Decimal] = mapped_column(Numeric(8, 2))
    overtime_hours: Mapped[Decimal] = mapped_column(Numeric(8, 2), default=0)
    amount_paise: Mapped[int]
    __table_args__ = (UniqueConstraint("operator_id", "period_start", "period_end"),)
