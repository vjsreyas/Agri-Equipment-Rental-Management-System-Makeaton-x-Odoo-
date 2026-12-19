from datetime import datetime
from uuid import UUID

from app.core.common import ID_FARMER, ID_GENERIC, ID_INVOICE, ID_TOOL, TS, TS2, FarmerRef, ResourceRef
from app.core.enums import PaymentMethod, ToolCondition, ToolStatus
from app.core.schema import F, O, Schema, ex, example_of

TOOL = {"id": ID_TOOL, "kind": "tool", "code": "TL-SP-03", "name": "Battery sprayer 16L"}
CHK = {"id": ID_GENERIC, "tool": TOOL, "farmer": example_of(FarmerRef), "out_at": TS, "due_at": TS2, "in_at": None,
       "condition_out": "good", "condition_in": None, "deposit_paise": 100000, "rate_paise": 30000, "rental_days": None,
       "late_days": None, "rent_paise": None, "late_paise": None, "damage_paise": 0, "refund_paise": None, "invoice_id": None,
       "days_overdue": 0}


class CheckoutOut(Schema):
    model_config = ex(CHK)
    id: UUID = F("Checkout id.")
    tool: ResourceRef = F("Tool unit.")
    farmer: FarmerRef = F("Farmer.")
    out_at: datetime = F("Checked out.")
    due_at: datetime = F("Due back.")
    in_at: datetime | None = O("Returned.")
    condition_out: ToolCondition = F("Condition at checkout.")
    condition_in: ToolCondition | None = O("Condition at return.")
    deposit_paise: int = F("Deposit held (separate ledger account, never revenue).")
    rate_paise: int = F("Rent per day (snapshot).")
    rental_days: int | None = O("Days rented (on return).")
    late_days: int | None = O("Days late (separate invoice line).")
    rent_paise: int | None = O("Rent amount.")
    late_paise: int | None = O("Late-day amount.")
    damage_paise: int = F("Agreed damage deduction (only this is taken from the deposit).")
    refund_paise: int | None = O("Deposit refunded = deposit − agreed damage.")
    invoice_id: UUID | None = O("Invoice for rent + late days.")
    days_overdue: int = F("Days past due (open checkouts).")


class ToolOut(Schema):
    model_config = ex({**TOOL, "status": "out", "qr_payload": "dharti:tool:TL-SP-03", "current_checkout": CHK})
    id: UUID = F("Tool id.")
    kind: str = F("Always 'tool'.")
    code: str = F("Asset id printed on the QR label.")
    name: str = F("Name.")
    status: ToolStatus = F("available | out | overdue | damaged.")
    qr_payload: str = F("Text encoded in the QR code.")
    current_checkout: CheckoutOut | None = O("Open checkout.")


class ToolSummaryOut(Schema):
    model_config = ex({"out": 6, "due_today": 2, "overdue": 1, "damage_disputes_open": 0, "available": 8})
    out: int = F("Tools out.")
    due_today: int = F("Due today.")
    overdue: int = F("Overdue.")
    damage_disputes_open: int = F("Open damage disputes.")
    available: int = F("Available.")


class CheckoutIn(Schema):
    model_config = ex({"farmer_id": ID_FARMER, "due_at": TS2, "condition": "good", "photo_media_key": "tool_condition/t.jpg",
                       "deposit_paise": 100000, "deposit_method": "cash", "upi_ref": None})
    farmer_id: UUID = F("Farmer taking the tool.")
    due_at: datetime = F("Due back.")
    condition: ToolCondition = F("Condition now.")
    photo_media_key: str | None = O("Condition photo.")
    deposit_paise: int = O("Deposit collected.", 100000, ge=0)
    deposit_method: PaymentMethod = O("How the deposit was paid.", PaymentMethod.cash)
    upi_ref: str | None = O("UPI reference if paid by UPI.")


class CheckinIn(Schema):
    model_config = ex({"condition": "damaged", "photo_media_key": "tool_condition/t2.jpg", "damage_paise": 25000, "damage_agreed": True,
                       "note": "Nozzle cracked"})
    condition: ToolCondition = F("Condition on return.")
    photo_media_key: str | None = O("Photo.")
    damage_paise: int = O("Damage deduction proposed.", 0, ge=0)
    damage_agreed: bool = O("Farmer agreed the deduction (else a damage dispute opens).", False)
    note: str | None = O("Note.")


__all__ = ["ID_INVOICE"]
