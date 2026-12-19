import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.enums import Role, ToolStatus
from app.core.schema import Page
from app.core.security import require
from app.tools import service
from app.tools.schemas import CheckinIn, CheckoutIn, CheckoutOut, ToolOut, ToolSummaryOut

router = APIRouter(tags=["tools"])
DEP = require(Role.manager, Role.mechanic)


@router.get("/tools", response_model=Page(ToolOut), summary="Tool units grid")
async def list_tools(status: ToolStatus | None = None, db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    return {"items": await service.list_tools(db, status), "next_cursor": None}


@router.get("/tools/summary", response_model=ToolSummaryOut, summary="Dashboard tiles: out, due today, overdue, disputes")
async def summary(db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    return await service.summary(db)


@router.post("/tools/{tool_id}/checkout", response_model=CheckoutOut, status_code=201, summary="Check out (QR scan → farmer → deposit)")
async def checkout(tool_id: uuid.UUID, body: CheckoutIn, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    co = await service.checkout(db, actor, tool_id, body)
    await db.commit()
    return await service.checkout_out(db, co)


@router.post("/tools/{tool_id}/checkin", response_model=CheckoutOut, summary="Check in: rental days, late days, damage, refund")
async def checkin(tool_id: uuid.UUID, body: CheckinIn, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    co = await service.checkin(db, actor, tool_id, body)
    await db.commit()
    return await service.checkout_out(db, co)
