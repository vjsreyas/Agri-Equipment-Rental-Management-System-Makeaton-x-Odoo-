"""Allowed state transitions (defined once). Every move must go through `check` + an audit event."""
from app.core.enums import BookingState as B
from app.core.enums import ErrorCode, JobState as J, RequestState as R, SubsidyState as S
from app.core.errors import AppError

BOOKING: dict[B, set[B]] = {
    B.waitlisted: {B.confirmed, B.cancelled},
    B.confirmed: {B.dispatched, B.rescheduled, B.cancelled, B.interrupted},
    B.rescheduled: {B.dispatched, B.rescheduled, B.cancelled, B.interrupted},
    B.dispatched: {B.in_progress, B.interrupted, B.cancelled},
    B.in_progress: {B.completed, B.interrupted},
    B.completed: {B.verified, B.disputed},
    B.interrupted: {B.rescheduled, B.waitlisted, B.cancelled, B.in_progress},
    B.disputed: {B.verified, B.cancelled},
    B.verified: {B.invoiced},
    B.invoiced: {B.closed},
    B.closed: set(),
    B.cancelled: set(),
}
REQUEST: dict[R, set[R]] = {
    R.needs_review: {R.ready, R.clarification_requested, R.rejected, R.merged, R.converted},
    R.ready: {R.needs_review, R.clarification_requested, R.rejected, R.merged, R.converted},
    R.clarification_requested: {R.needs_review, R.ready, R.rejected, R.merged, R.converted},
    R.converted: set(), R.rejected: set(), R.merged: set(),
}
# Booking states that hold reservations.
ACTIVE_BOOKING = {B.confirmed, B.rescheduled, B.dispatched, B.in_progress}
# Transitions driven by operator job evidence or billing, not by PATCH /bookings.
EVIDENCE_DRIVEN = {B.in_progress, B.completed, B.verified, B.disputed, B.invoiced}

JOB: dict[J, set[J]] = {
    J.assigned: {J.travelling, J.interrupted, J.cancelled},
    J.travelling: {J.arrived, J.interrupted, J.cancelled},
    J.arrived: {J.working, J.interrupted, J.cancelled},
    J.working: {J.work_ended, J.interrupted},
    J.work_ended: {J.verified, J.disputed},
    J.interrupted: {J.assigned, J.working, J.cancelled},
    J.disputed: {J.verified, J.cancelled},
    J.verified: set(),
    J.cancelled: set(),
}

SUBSIDY: dict[S, set[S]] = {
    S.draft: {S.submitted},
    S.submitted: {S.under_review, S.rejected},
    S.under_review: {S.approved, S.rejected},
    S.approved: {S.disbursed},
    S.disbursed: set(),
    S.rejected: set(),
}


def check(table: dict, current, target, entity: str = "booking") -> None:
    if target not in table.get(current, set()):
        raise AppError(ErrorCode.INVALID_TRANSITION, f"A {entity} cannot move from {current} to {target}.",
                       {"current_state": str(current), "allowed": sorted(str(s) for s in table.get(current, set()))})


def allowed(table: dict, current) -> list:
    return sorted(table.get(current, set()))
