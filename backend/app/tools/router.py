import uuid

from fastapi import APIRouter, Depends, Response

from app.core.enums import Role, ToolStatus
from app.core.mock import MOCK, mock
from app.core.schema import Page
from app.core.security import require
from app.tools.schemas import CheckinIn, CheckoutIn, CheckoutOut, ToolOut, ToolSummaryOut

router = APIRouter(tags=["tools"])
DEP = require(Role.manager, Role.mechanic)


@router.get("/tools", response_model=Page(ToolOut), summary="Tool units grid", **MOCK)
async def list_tools(response: Response, status: ToolStatus | None = None, _=Depends(DEP)):
    return mock(response, Page(ToolOut))


@router.get("/tools/summary", response_model=ToolSummaryOut, summary="Dashboard tiles: out, due today, overdue, disputes", **MOCK)
async def summary(response: Response, _=Depends(DEP)):
    return mock(response, ToolSummaryOut)


@router.post("/tools/{tool_id}/checkout", response_model=CheckoutOut, status_code=201, summary="Check out (QR scan → farmer → deposit)", **MOCK)
async def checkout(tool_id: uuid.UUID, body: CheckoutIn, response: Response, _=Depends(DEP)):
    return mock(response, CheckoutOut)


@router.post("/tools/{tool_id}/checkin", response_model=CheckoutOut, summary="Check in: rental days, late days, damage, refund", **MOCK)
async def checkin(tool_id: uuid.UUID, body: CheckinIn, response: Response, _=Depends(DEP)):
    return mock(response, CheckoutOut, in_at="2026-12-23T05:00:00Z", condition_in=body.condition, rental_days=4, late_days=3,
                rent_paise=120000, late_paise=90000, damage_paise=25000, refund_paise=75000)
