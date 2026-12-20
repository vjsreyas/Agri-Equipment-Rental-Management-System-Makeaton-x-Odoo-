import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.errors import not_found
from app.core.schema import Page
from app.core.security import require
from app.core.enums import Role
from app.feedback import service
from app.feedback.models import Feedback, FeedbackChannel, FeedbackOrigin, FeedbackState, Sentiment
from app.feedback.schemas import (FeedbackIn, FeedbackOut, FeedbackPatch, FeedbackRequestIn, FeedbackRequestOut, InsightsOut)

router = APIRouter(tags=["feedback"])
DEP = require(Role.manager)  # owner always allowed; permission feedback.manage is granted to owner + manager


@router.get("/feedback", response_model=Page(FeedbackOut), summary="Farmer feedback, newest first")
async def list_feedback(q: str | None = None, sentiment: Sentiment | None = None, channel: FeedbackChannel | None = None,
                        origin: FeedbackOrigin | None = None, state: FeedbackState | None = None, service_code: str | None = None,
                        village_id: uuid.UUID | None = None, rating: int | None = Query(None, ge=1, le=5),
                        date_from: date | None = None, date_to: date | None = None, cursor: str | None = None,
                        limit: int = Query(50, le=200), db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    items, nxt = await service.list_page(db, q=q, sentiment=sentiment, channel=channel, origin=origin, state=state,
                                         service_code=service_code, village_id=village_id, rating=rating, date_from=date_from,
                                         date_to=date_to, cursor=cursor, limit=limit)
    return {"items": items, "next_cursor": nxt}


@router.get("/feedback/insights", response_model=InsightsOut, summary="Feedback insights and ranked focus areas")
async def insights(range: str = Query("week", description="today, week, season or custom"),
                   date_from: date | None = Query(None, alias="from"), date_to: date | None = Query(None, alias="to"),
                   db: AsyncSession = Depends(get_db), _=Depends(DEP)):
    return await service.insights(db, range, date_from, date_to)


@router.post("/feedback", response_model=FeedbackOut, status_code=201, summary="Record feedback taken on a call or walk-in")
async def create(body: FeedbackIn, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    fb = await service.record_manual(db, actor, body)
    await db.commit()
    return (await service.out_many(db, [fb]))[0]


@router.post("/feedback/request", response_model=FeedbackRequestOut, summary="Send the WhatsApp feedback request again for a booking")
async def request_again(body: FeedbackRequestIn, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    fb, queued = await service.request_for_booking(db, actor, body.booking_id)
    await db.commit()
    return {"feedback_id": fb.id, "queued": queued}


@router.patch("/feedback/{feedback_id}", response_model=FeedbackOut, summary="Fix tags, sentiment or summary")
async def patch(feedback_id: uuid.UUID, body: FeedbackPatch, db: AsyncSession = Depends(get_db), actor=Depends(DEP)):
    fb = await db.get(Feedback, feedback_id)
    if fb is None:
        raise not_found("Feedback")
    await service.patch(db, actor, fb, body)
    await db.commit()
    return (await service.out_many(db, [fb]))[0]
