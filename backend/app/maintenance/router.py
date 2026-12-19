import uuid

from fastapi import APIRouter, Depends, Response

from app.core.enums import ResourceKind, Role, ServiceStatus, TicketState
from app.core.mock import MOCK, mock
from app.core.schema import Page
from app.core.security import require
from app.maintenance.schemas import (FleetItem, NotifyFarmersIn, NotifyOut, PartIn, PartMovementIn, PartOut, PreSeasonOut, TicketIn,
                                     TicketOut, TicketPatch)

router = APIRouter(tags=["maintenance"])
DEP = require(Role.mechanic, Role.manager)


@router.get("/fleet", response_model=Page(FleetItem), tags=["fleet"], summary="Machine cards: engine hours, service status, tickets", **MOCK)
async def fleet(response: Response, kind: ResourceKind | None = None, status: ServiceStatus | None = None, _=Depends(DEP)):
    return mock(response, Page(FleetItem))


@router.get("/tickets", response_model=Page(TicketOut), summary="Service and breakdown tickets", **MOCK)
async def list_tickets(response: Response, state: TicketState | None = None, resource_id: uuid.UUID | None = None,
                       cursor: str | None = None, _=Depends(DEP)):
    return mock(response, Page(TicketOut))


@router.post("/tickets", response_model=TicketOut, status_code=201, summary="Open a ticket (blocks the machine)", **MOCK)
async def create_ticket(body: TicketIn, response: Response, _=Depends(DEP)):
    return mock(response, TicketOut, kind=body.kind, reason=body.reason)


@router.patch("/tickets/{ticket_id}", response_model=TicketOut, summary="Log labour/parts, change state", **MOCK)
async def patch_ticket(ticket_id: uuid.UUID, body: TicketPatch, response: Response, _=Depends(DEP)):
    return mock(response, TicketOut, id=str(ticket_id))


@router.post("/tickets/{ticket_id}/release", response_model=TicketOut, summary="Release the machine (manager)", **MOCK)
async def release(ticket_id: uuid.UUID, response: Response, _=Depends(require(Role.manager))):
    return mock(response, TicketOut, id=str(ticket_id), state="released", released_at="2026-12-19T10:00:00Z")


@router.post("/tickets/{ticket_id}/notify-farmers", response_model=NotifyOut, summary="Approve Hindi delay messages to affected farmers", **MOCK)
async def notify(ticket_id: uuid.UUID, body: NotifyFarmersIn, response: Response, _=Depends(require(Role.manager))):
    return mock(response, NotifyOut, queued=len(body.booking_ids))


@router.get("/parts", response_model=Page(PartOut), summary="Parts stock with reorder alerts", **MOCK)
async def list_parts(response: Response, below_reorder: bool | None = None, _=Depends(DEP)):
    return mock(response, Page(PartOut))


@router.post("/parts", response_model=PartOut, status_code=201, summary="Add a part", **MOCK)
async def create_part(body: PartIn, response: Response, _=Depends(DEP)):
    return mock(response, PartOut, name=body.name)


@router.post("/parts/{part_id}/movements", response_model=PartOut, status_code=201, summary="Receive/issue stock", **MOCK)
async def move_part(part_id: uuid.UUID, body: PartMovementIn, response: Response, _=Depends(DEP)):
    return mock(response, PartOut, id=str(part_id))


@router.get("/reports/pre-season", response_model=PreSeasonOut, summary="Parts needed for next season vs stock", **MOCK)
async def pre_season(response: Response, season: str | None = None, _=Depends(DEP)):
    return mock(response, PreSeasonOut)
