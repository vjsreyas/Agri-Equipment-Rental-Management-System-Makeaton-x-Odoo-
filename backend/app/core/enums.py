from enum import StrEnum


class Role(StrEnum):
    owner = "owner"
    manager = "manager"
    operator = "operator"
    mechanic = "mechanic"


class Permission(StrEnum):
    inbox_manage = "inbox.manage"
    farmers_manage = "farmers.manage"
    bookings_manage = "bookings.manage"
    queue_override = "queue.override"
    surge_toggle = "surge.toggle"
    board_read = "board.read"
    jobs_read = "jobs.read"
    op_jobs = "op.jobs"
    tools_manage = "tools.manage"
    maintenance_manage = "maintenance.manage"
    fleet_read = "fleet.read"
    payments_record = "payments.record"
    khata_read = "khata.read"
    invoices_manage = "invoices.manage"
    ledger_void = "ledger.void"
    payroll_read = "payroll.read"
    analytics_read = "analytics.read"
    settings_write = "settings.write"
    users_manage = "users.manage"
    feedback_manage = "feedback.manage"


class InboundSource(StrEnum):
    whatsapp_text = "whatsapp_text"
    whatsapp_voice = "whatsapp_voice"
    missed_call = "missed_call"
    voice_call = "voice_call"
    walk_in = "walk_in"
    phone_entry = "phone_entry"


class InboundStatus(StrEnum):
    received = "received"
    processing = "processing"
    linked = "linked"
    unhandled = "unhandled"
    failed = "failed"


class RequestState(StrEnum):
    needs_review = "needs_review"
    ready = "ready"
    clarification_requested = "clarification_requested"
    converted = "converted"
    rejected = "rejected"
    merged = "merged"


class CallbackReason(StrEnum):
    missed_call = "missed_call"
    unclear_message = "unclear_message"
    low_confidence = "low_confidence"
    tool_overdue = "tool_overdue"
    outbox_failed = "outbox_failed"
    voice_dropped = "voice_dropped"


class ServiceCode(StrEnum):
    rotavator = "rotavator"
    seed_drill = "seed_drill"
    combine = "combine"
    straw_reaper = "straw_reaper"
    small_tool = "small_tool"


class BillingUnit(StrEnum):
    hour = "hour"
    acre = "acre"
    day = "day"


class LandUnit(StrEnum):
    acre = "acre"
    bigha = "bigha"
    hectare = "hectare"


class ResourceKind(StrEnum):
    tractor = "tractor"
    rotavator = "rotavator"
    seed_drill = "seed_drill"
    combine = "combine"
    straw_reaper = "straw_reaper"
    operator = "operator"
    tool = "tool"


class ResourceStatus(StrEnum):
    active = "active"
    down = "down"
    retired = "retired"


class ReservationKind(StrEnum):
    job = "job"
    travel = "travel"
    leave = "leave"
    away = "away"
    maintenance = "maintenance"


class TravelLeg(StrEnum):
    outbound = "outbound"
    return_ = "return"


class ReservationStatus(StrEnum):
    active = "active"
    released = "released"


class BookingState(StrEnum):
    waitlisted = "waitlisted"
    confirmed = "confirmed"
    dispatched = "dispatched"
    in_progress = "in_progress"
    completed = "completed"
    verified = "verified"
    invoiced = "invoiced"
    closed = "closed"
    rescheduled = "rescheduled"
    cancelled = "cancelled"
    interrupted = "interrupted"
    disputed = "disputed"


class ConflictPolicy(StrEnum):
    fail = "fail"
    waitlist = "waitlist"


class QueueOverrideReason(StrEnum):
    medical_urgency = "medical_urgency"
    crop_loss_risk = "crop_loss_risk"
    pre_agreed_group_slot = "pre_agreed_group_slot"
    staff_error = "staff_error"


class JobState(StrEnum):
    assigned = "assigned"
    travelling = "travelling"
    arrived = "arrived"
    working = "working"
    work_ended = "work_ended"
    verified = "verified"
    disputed = "disputed"
    interrupted = "interrupted"
    cancelled = "cancelled"


class JobEventType(StrEnum):
    start_travel = "start_travel"
    arrive = "arrive"
    meter_start = "meter_start"
    start_work = "start_work"
    downtime = "downtime"
    end_work = "end_work"
    meter_end = "meter_end"
    area = "area"


class ConfirmMethod(StrEnum):
    otp = "otp"
    tap_photo = "tap_photo"
    refused = "refused"


class EvidenceKind(StrEnum):
    meter_start = "meter_start"
    meter_end = "meter_end"
    field = "field"
    farmer = "farmer"


class DowntimeReason(StrEnum):
    stuck = "stuck"
    waiting_farmer = "waiting_farmer"
    breakdown = "breakdown"
    weather = "weather"
    other = "other"


class DisputeState(StrEnum):
    open = "open"
    resolved = "resolved"


class SyncDraftKind(StrEnum):
    event = "event"
    confirm = "confirm"
    breakdown = "breakdown"


class SyncStatus(StrEnum):
    applied = "applied"
    duplicate = "duplicate"
    rejected = "rejected"


class ToolCondition(StrEnum):
    good = "good"
    minor_wear = "minor_wear"
    damaged = "damaged"


class ToolStatus(StrEnum):
    available = "available"
    out = "out"
    overdue = "overdue"
    damaged = "damaged"


class TicketKind(StrEnum):
    preventive = "preventive"
    breakdown = "breakdown"


class TicketState(StrEnum):
    open = "open"
    in_progress = "in_progress"
    waiting_parts = "waiting_parts"
    resolved = "resolved"
    released = "released"


class ServiceStatus(StrEnum):
    ok = "ok"
    due_soon = "due_soon"
    overdue = "overdue"


class InvoiceState(StrEnum):
    draft = "draft"
    posted = "posted"
    void = "void"


class InvoiceLineKind(StrEnum):
    service = "service"
    tool_rent = "tool_rent"
    late_days = "late_days"
    damage = "damage"
    group_discount = "group_discount"
    adjustment = "adjustment"


class PaymentTerms(StrEnum):
    immediate = "immediate"
    after_mandi = "after_mandi"


class PaymentMethod(StrEnum):
    cash = "cash"
    upi = "upi"


class LedgerAccount(StrEnum):
    farmer_receivable = "farmer_receivable"
    deposit = "deposit"
    revenue = "revenue"
    cash = "cash"
    upi = "upi"
    refund = "refund"
    writeoff = "writeoff"


class SubsidyState(StrEnum):
    draft = "draft"
    submitted = "submitted"
    under_review = "under_review"
    approved = "approved"
    disbursed = "disbursed"
    rejected = "rejected"


class OutboxState(StrEnum):
    pending = "pending"
    sending = "sending"
    sent = "sent"
    failed = "failed"


class QueueJobState(StrEnum):
    pending = "pending"
    running = "running"
    done = "done"
    failed = "failed"


class TemplateKey(StrEnum):
    ack = "ack"
    missed_call = "missed_call"
    clarify = "clarify"
    confirmed = "confirmed"
    waitlisted = "waitlisted"
    queue_position = "queue_position"
    operator_on_way = "operator_on_way"
    completed_bill = "completed_bill"
    rescheduled = "rescheduled"
    cancelled = "cancelled"
    otp = "otp"
    payment_received = "payment_received"
    due_reminder = "due_reminder"
    delay_notice = "delay_notice"
    straw_reaper_offer = "straw_reaper_offer"
    tool_due_reminder = "tool_due_reminder"
    tool_overdue = "tool_overdue"
    weather_hold = "weather_hold"
    owner_snapshot = "owner_snapshot"
    onboard_details = "onboard_details"
    staff_message = "staff_message"
    ask_missing = "ask_missing"
    feedback_request = "feedback_request"
    feedback_thanks = "feedback_thanks"
    slot_options = "slot_options"
    invalid_choice = "invalid_choice"
    cash_noted = "cash_noted"


class MediaPurpose(StrEnum):
    meter_photo = "meter_photo"
    field_photo = "field_photo"
    farmer_photo = "farmer_photo"
    tool_condition = "tool_condition"
    breakdown = "breakdown"
    subsidy_doc = "subsidy_doc"
    voice_note = "voice_note"


class SseChannel(StrEnum):
    inbox = "inbox"
    board = "board"
    queue = "queue"
    jobs = "jobs"
    tools = "tools"
    fleet = "fleet"


class OverduePolicy(StrEnum):
    warn = "warn"
    block = "block"


class AnalyticsRange(StrEnum):
    today = "today"
    week = "week"
    season = "season"
    custom = "custom"


class ExportView(StrEnum):
    today = "today"
    fleet = "fleet"
    collections = "collections"
    season = "season"
    payroll = "payroll"
    khata = "khata"


class ErrorCode(StrEnum):
    VALIDATION_FAILED = "VALIDATION_FAILED"
    UNAUTHORIZED = "UNAUTHORIZED"
    FORBIDDEN = "FORBIDDEN"
    NOT_FOUND = "NOT_FOUND"
    SLOT_CONFLICT = "SLOT_CONFLICT"
    INVALID_TRANSITION = "INVALID_TRANSITION"
    REASON_REQUIRED = "REASON_REQUIRED"
    CONFLICT = "CONFLICT"
    ALREADY_BOOKED = "ALREADY_BOOKED"
    IDEMPOTENCY_CONFLICT = "IDEMPOTENCY_CONFLICT"
    IDEMPOTENCY_IN_PROGRESS = "IDEMPOTENCY_IN_PROGRESS"
    RATE_LIMITED = "RATE_LIMITED"
    INVALID_SIGNATURE = "INVALID_SIGNATURE"
    FEATURE_DISABLED = "FEATURE_DISABLED"
    UNKNOWN_UNIT = "UNKNOWN_UNIT"
    NO_TARIFF = "NO_TARIFF"
    INTERNAL = "INTERNAL"
