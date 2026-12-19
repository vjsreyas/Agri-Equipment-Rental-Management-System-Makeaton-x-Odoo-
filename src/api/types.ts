// Types generated strictly from Dharti Agri Rentals OpenAPI 3.1.0 contract

export type Role = 'owner' | 'manager' | 'operator' | 'mechanic';

export type Permission =
  | 'inbox.manage'
  | 'farmers.manage'
  | 'bookings.manage'
  | 'queue.override'
  | 'surge.toggle'
  | 'board.read'
  | 'jobs.read'
  | 'op.jobs'
  | 'tools.manage'
  | 'maintenance.manage'
  | 'fleet.read'
  | 'payments.record'
  | 'khata.read'
  | 'invoices.manage'
  | 'ledger.void'
  | 'payroll.read'
  | 'analytics.read'
  | 'settings.write'
  | 'users.manage';

export type ServiceCode = 'rotavator' | 'seed_drill' | 'combine' | 'straw_reaper' | 'small_tool';
export type BillingUnit = 'hour' | 'acre' | 'day';
export type LandUnit = 'acre' | 'bigha' | 'hectare';
export type InboundSource = 'whatsapp_text' | 'whatsapp_voice' | 'missed_call' | 'voice_call' | 'walk_in' | 'phone_entry';
export type RequestState = 'needs_review' | 'ready' | 'clarification_requested' | 'converted' | 'rejected' | 'merged';
export type CallbackReason = 'missed_call' | 'unclear_message' | 'low_confidence' | 'tool_overdue' | 'outbox_failed' | 'voice_dropped';
export type BookingState =
  | 'waitlisted'
  | 'confirmed'
  | 'dispatched'
  | 'in_progress'
  | 'completed'
  | 'verified'
  | 'invoiced'
  | 'closed'
  | 'rescheduled'
  | 'cancelled'
  | 'interrupted'
  | 'disputed';
export type JobState = 'assigned' | 'travelling' | 'arrived' | 'working' | 'work_ended' | 'verified' | 'disputed' | 'interrupted' | 'cancelled';
export type JobEventType = 'start_travel' | 'arrive' | 'meter_start' | 'start_work' | 'downtime' | 'end_work' | 'meter_end' | 'area';
export type DowntimeReason = 'stuck' | 'waiting_farmer' | 'breakdown' | 'weather' | 'other';
export type ConfirmMethod = 'otp' | 'tap_photo' | 'refused';
export type ResourceKind = 'tractor' | 'rotavator' | 'seed_drill' | 'combine' | 'straw_reaper' | 'operator' | 'tool';
export type ResourceStatus = 'active' | 'down' | 'retired';
export type ReservationKind = 'job' | 'travel' | 'leave' | 'away' | 'maintenance';
export type QueueOverrideReason = 'medical_urgency' | 'crop_loss_risk' | 'pre_agreed_group_slot' | 'staff_error';
export type ToolStatus = 'available' | 'out' | 'overdue' | 'damaged';
export type ToolCondition = 'good' | 'minor_wear' | 'damaged';
export type ServiceStatus = 'ok' | 'due_soon' | 'overdue';
export type TicketKind = 'preventive' | 'breakdown';
export type TicketState = 'open' | 'in_progress' | 'waiting_parts' | 'resolved' | 'released';
export type InvoiceState = 'draft' | 'posted' | 'void';
export type InvoiceLineKind = 'service' | 'tool_rent' | 'late_days' | 'damage' | 'group_discount' | 'adjustment';
export type PaymentMethod = 'cash' | 'upi';
export type PaymentTerms = 'immediate' | 'after_mandi';
export type LedgerAccount = 'farmer_receivable' | 'deposit' | 'revenue' | 'cash' | 'upi' | 'refund' | 'writeoff';
export type DisputeState = 'open' | 'resolved';
export type SubsidyState = 'draft' | 'submitted' | 'under_review' | 'approved' | 'disbursed' | 'rejected';
export type AnalyticsRange = 'today' | 'week' | 'season' | 'custom';
export type OverduePolicy = 'warn' | 'block';
export type SseChannel = 'inbox' | 'board' | 'queue' | 'jobs' | 'tools' | 'fleet';

export type ErrorCode =
  | 'VALIDATION_FAILED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'SLOT_CONFLICT'
  | 'INVALID_TRANSITION'
  | 'REASON_REQUIRED'
  | 'CONFLICT'
  | 'ALREADY_BOOKED'
  | 'IDEMPOTENCY_CONFLICT'
  | 'IDEMPOTENCY_IN_PROGRESS'
  | 'RATE_LIMITED'
  | 'INVALID_SIGNATURE'
  | 'FEATURE_DISABLED'
  | 'UNKNOWN_UNIT'
  | 'NO_TARIFF'
  | 'INTERNAL';

export interface ApiErrorBody {
  code: ErrorCode | string;
  message: string;
  details?: Record<string, unknown>;
}

export interface Page<T> {
  items: T[];
  next_cursor: string | null;
}

export interface MeOut {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  role: Role;
  permissions: Permission[];
  resource_id: string | null;
  language: string;
}

export interface UserOut extends Omit<MeOut, 'permissions'> {
  active: boolean;
}

export interface TokenOut {
  access_token: string;
  refresh_token: string;
  user: MeOut;
}

export interface SurgeOut {
  enabled: boolean;
  trigger_note: string | null;
  toggled_at: string | null;
  toggled_by: string | null;
  public_queue_url: string;
}

export interface SettingsOut {
  working_hours_start: string;
  working_hours_end: string;
  timezone: string;
  holidays: string[];
  depot_lat: number;
  depot_lng: number;
  road_factor: number;
  avg_speed_kmph: number;
  slot_step_minutes: number;
  confidence_threshold: number;
  overdue_service_policy: OverduePolicy;
  downtime_default_billable: boolean;
  tax_rate_pct: number;
  upi_id: string;
  surge: SurgeOut;
}

export interface ServiceOut {
  id: string;
  code: ServiceCode;
  name: string;
  name_hi: string;
  bundle: string[];
  billing_unit: BillingUnit;
  work_rate_acres_per_hour: string;
  setup_minutes: number;
  active: boolean;
  season: string;
  rate_paise: number;
  deposit_paise: number;
}

export interface TariffOut {
  id: string;
  service_code: ServiceCode;
  season: string;
  rate_paise: number;
  deposit_paise: number;
  valid_from: string;
  valid_to: string | null;
}

export interface DistrictUnitOut {
  id: string;
  district: string;
  unit: LandUnit;
  acres_per_unit: string;
}

export interface VillageOut {
  id: string;
  name: string;
  name_hi: string;
  district: string;
  lat: number;
  lng: number;
}

export interface TemplateOut {
  key: string;
  label: string;
  body_hi: string;
  variables: string[];
}

export interface IntegrationStatusItem {
  name: string;
  mode: 'live' | 'mock';
  ok: boolean;
  detail: string;
}

export interface ResourceRef {
  id: string;
  code: string;
  kind: ResourceKind;
  name: string;
  status: ResourceStatus;
}

export interface ResourceOut extends ResourceRef {
  hired_in?: boolean;
  model?: string;
  phone?: string;
  meter_hours?: number;
  active_booking_ref?: string | null;
  skills?: ServiceCode[];
  leave_today?: boolean;
}

export interface FarmerRef {
  id: string;
  name: string;
  name_hi?: string;
  phone: string;
  village_name: string;
}

export interface FarmerOut {
  id: string;
  name: string;
  name_hi?: string;
  phone: string;
  village: VillageOut;
  language: string;
  group_ids: string[];
  group_note?: string | null;
  balance_paise: number;
  total_earned_paise: number;
  total_collected_paise: number;
  verified_otp?: boolean;
  created_at: string;
}

export interface FieldOut {
  id: string;
  lineage_id: string;
  version: number;
  farmer_id: string;
  village: VillageOut;
  label: string;
  raw_area: string;
  raw_unit: LandUnit;
  district: string;
  district_factor: string;
  acres: string;
  lat: number;
  lng: number;
  crop_by_season: Record<string, string>;
  created_at: string;
}

export interface InboxItem {
  kind: 'request' | 'callback';
  id: string;
  event_id: string;
  ref: string;
  source: InboundSource;
  received_at: string;
  age_seconds: number;
  farmer_name: string;
  village_name: string;
  phone: string;
  service_code: ServiceCode | null;
  preferred_from: string | null;
  min_confidence: number;
  missing_fields: string[];
  duplicate: boolean;
  callback_status: 'open' | 'done' | null;
  state: RequestState | 'open' | 'done';
  urgent: boolean;
  snippet?: string;
}

export interface RequestOut {
  id: string;
  ref: string;
  event_id: string;
  source: InboundSource;
  state: RequestState;
  received_at: string;
  phone: string;
  farmer: FarmerRef | null;
  field_id: string | null;
  suggested_fields: { id: string; label: string; raw_area: string; raw_unit: LandUnit; acres: string }[];
  parent_request_id: string | null;
  child_count: number;
  group_id: string | null;
  service_code: ServiceCode | null;
  village: VillageOut | null;
  crop: string | null;
  area_value: string | null;
  area_unit: LandUnit | null;
  land_factor: string | null;
  acres: string | null;
  preferred_from: string | null;
  preferred_to: string | null;
  group_size: number | null;
  notes: string | null;
  transcript: string | null;
  media_key: string | null;
  voice_duration_sec?: number;
  confidence: Record<string, number>;
  missing_fields: string[];
  needs_review: boolean;
  duplicate_of_id: string | null;
  booking_id: string | null;
  callback_task_id: string | null;
  reject_reason: string | null;
}

export interface CallbackOut {
  id: string;
  event_id: string;
  request_id: string | null;
  farmer: FarmerRef | null;
  phone: string;
  reason: CallbackReason;
  due_at: string;
  done_at: string | null;
  done_by: string | null;
  outcome: string | null;
  age_seconds: number;
  created_at: string;
}

export interface SlotOption {
  start: string;
  end: string;
  travel_before_minutes: number;
  travel_after_minutes: number;
  reserved_from: string;
  reserved_to: string;
  resources: ResourceRef[];
  distance_km: number;
  estimated_price_paise: number;
  warnings: string[];
}

export interface BookingOut {
  id: string;
  ref: string;
  request_id: string;
  request_ref: string;
  farmer: FarmerRef;
  field_id: string | null;
  village: VillageOut;
  service_code: ServiceCode;
  acres: string;
  state: BookingState;
  job_start: string | null;
  job_end: string | null;
  reserved_from: string | null;
  reserved_to: string | null;
  resources: ResourceRef[];
  operator: ResourceRef | null;
  quote: {
    estimated_price_paise: number;
    billing_unit: BillingUnit;
    rate_paise: number;
    hours_est: string;
    tax_note: string;
  };
  queue_position: number | null;
  received_at: string;
  preferred_from: string | null;
  preferred_to: string | null;
  needs_attention: boolean;
  attention_reason: string | null;
  group_id: string | null;
  created_at: string;
  allowed_transitions: BookingState[];
}

export interface BoardReservation {
  id: string;
  booking_id: string | null;
  booking_ref: string | null;
  kind: ReservationKind;
  leg: 'job' | 'outbound' | 'return' | 'leave' | 'maintenance' | 'away';
  start: string;
  end: string;
  farmer_name?: string;
  village_name?: string;
  service_code?: ServiceCode;
  acres?: string;
  booking_state?: BookingState;
  needs_attention?: boolean;
  note?: string;
}

export interface BoardRow {
  resource: ResourceOut;
  reservations: BoardReservation[];
}

export interface BoardOut {
  range_from: string;
  range_to: string;
  rows: BoardRow[];
}

export interface QueueItem {
  booking_id: string;
  ref: string;
  position: number;
  farmer_name: string;
  phone: string;
  village_id: string;
  village_name: string;
  village_name_hi: string;
  service_code: ServiceCode;
  acres: string;
  received_at: string;
  preferred_from: string | null;
  status_note: string;
  override_reason_code: QueueOverrideReason | null;
  override_note: string | null;
  group_id: string | null;
}

export interface QueueCluster {
  village_id: string;
  village_name: string;
  count: number;
  total_acres: string;
}

export interface QueueOverrideLog {
  id: string;
  booking_ref: string;
  from_position: number;
  to_position: number;
  reason_code: QueueOverrideReason;
  note: string;
  actor: string;
  at: string;
}

export interface QueueOut {
  service_code: ServiceCode;
  surge: SurgeOut;
  items: QueueItem[];
  clusters: QueueCluster[];
  override_log: QueueOverrideLog[];
  next_cursor: string | null;
}

export interface TodayAction {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category: 'callback' | 'draft' | 'tool_overdue' | 'breakdown' | 'service_due' | 'dispute';
  title: string;
  subtitle: string;
  target_screen: string;
  target_id: string;
  age_label: string;
  cta_label: string;
}

export interface ActivityFeedItem {
  id: string;
  actor: string;
  message: string;
  category: 'booking' | 'payment' | 'fleet' | 'tool' | 'whatsapp' | 'queue';
  at: string;
}

export interface TodayOut {
  counters: {
    unhandled_events: number;
    drafts_to_review: number;
    jobs_today: number;
    overdue_tools: number;
    fleet_alerts: number;
    waitlisted: number;
    capacity_pct: number;
    active_operators: number;
    total_operators: number;
    machines_down: number;
  };
  actions: TodayAction[];
  feed: ActivityFeedItem[];
}

export interface JobEvidence {
  id: string;
  kind: 'meter_start' | 'meter_end' | 'field' | 'farmer';
  label: string;
  captured_at: string;
  url: string;
}

export interface DowntimeRecord {
  id: string;
  reason: DowntimeReason;
  minutes: number;
  billable: boolean;
  approved: boolean;
  note: string;
  started_at: string;
}

export interface FuelRecord {
  id: string;
  resource: ResourceRef;
  litres: string;
  price_per_litre_paise: number;
  total_paise: number;
  meter: string;
  filled_at: string;
  unusual: boolean;
  litres_per_hour: string;
  rolling_avg_lph: string;
  allocations: { job_id: string; booking_ref: string; litres: string; amount_paise: number }[];
  receipt_url: string | null;
}

export interface JobOut {
  id: string;
  booking_id: string;
  booking_ref: string;
  booking_state: BookingState;
  state: JobState;
  service_code: ServiceCode;
  farmer_id: string;
  farmer_name: string;
  village_name: string;
  operator: ResourceRef;
  machine: ResourceRef;
  implement: ResourceRef | null;
  window_start: string;
  window_end: string;
  travel_started_at: string | null;
  arrived_at: string | null;
  started_at: string | null;
  ended_at: string | null;
  meter_start: string | null;
  meter_end: string | null;
  hours: string | null;
  billable_hours: string | null;
  acres_done: string | null;
  acres_planned: string;
  confirm_method: ConfirmMethod | null;
  farmer_confirmed_at: string | null;
  otp_status: 'not_sent' | 'sent' | 'verified' | 'fallback_photo' | null;
  evidence: JobEvidence[];
  downtime: DowntimeRecord[];
  fuel: { id: string; litres: string; amount_paise: number; filled_at: string }[];
  timeline: { type: string; label: string; at: string; actor: string }[];
  invoice_id: string | null;
  estimated_amount_paise: number;
}

export interface DisputeOut {
  id: string;
  farmer_id: string;
  farmer_name: string;
  job_id: string | null;
  booking_ref?: string;
  checkout_id: string | null;
  invoice_id: string | null;
  reason: string;
  state: DisputeState;
  resolution: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface ToolCheckoutInfo {
  id: string;
  farmer_id: string;
  farmer_name: string;
  village_name: string;
  phone: string;
  checked_out_at: string;
  due_on: string;
  condition_out: ToolCondition;
  deposit_paise: number;
  daily_rent_paise: number;
  late_days: number;
  photo_out_url?: string | null;
}

export interface ToolOut {
  id: string;
  kind: string;
  code: string;
  name: string;
  name_hi?: string;
  status: ToolStatus;
  daily_rent_paise: number;
  default_deposit_paise: number;
  qr_payload: string;
  current_checkout: ToolCheckoutInfo | null;
}

export interface ToolSummaryOut {
  out: number;
  due_today: number;
  overdue: number;
  damage_disputes_open: number;
  available: number;
  deposits_held_paise: number;
}

export interface FleetItemOut {
  resource: ResourceOut;
  service_status: ServiceStatus;
  next_service_hours: number;
  next_service_on: string | null;
  hours_overdue: number;
  days_overdue: number;
  open_ticket_id: string | null;
  blocked: boolean;
  hours_this_season: number;
  utilisation_pct: number;
  revenue_paise: number;
  running_cost_paise: number;
}

export interface TicketPartUsed {
  part_id: string;
  part_name: string;
  qty: number;
  unit_cost_paise: number;
}

export interface TicketOut {
  id: string;
  ref: string;
  resource: ResourceRef;
  kind: TicketKind;
  state: TicketState;
  reason: string;
  photo_url: string | null;
  location: string;
  labour_paise: number;
  parts: TicketPartUsed[];
  notes: string;
  opened_at: string;
  resolved_at: string | null;
  released_at: string | null;
  impact: {
    affected_bookings: number;
    booking_refs: string[];
    farmers_notified: boolean;
  };
}

export interface PartOut {
  id: string;
  name: string;
  unit: string;
  qty_in_stock: number;
  reorder_level: number;
  below_reorder: boolean;
  unit_cost_paise: number;
  per_service_qty: number;
  fits_kinds: ResourceKind[];
}

export interface InvoiceLine {
  id: string;
  kind: InvoiceLineKind;
  description: string;
  qty: string;
  unit_price_paise: number;
  amount_paise: number;
  resource_id: string | null;
}

export interface InvoiceOut {
  id: string;
  number: string;
  farmer: FarmerRef;
  booking_ref?: string;
  state: InvoiceState;
  payment_terms: PaymentTerms;
  issued_at: string;
  due_on: string;
  total_paise: number;
  paid_paise: number;
  balance_paise: number;
  tax_note: string;
  lines: InvoiceLine[];
  bill_url: string;
  bill_token: string;
}

export interface PaymentOut {
  id: string;
  farmer: FarmerRef;
  method: PaymentMethod;
  amount_paise: number;
  upi_ref: string | null;
  verified: boolean;
  received_at: string;
  allocations: { invoice_number: string; amount_paise: number }[];
  unallocated_paise: number;
  balance_after_paise: number;
  note?: string;
}

export interface KhataRowOut {
  farmer: FarmerRef;
  village: VillageOut;
  balance_paise: number;
  oldest_due_on: string | null;
  ageing: {
    d0_30_paise: number;
    d31_60_paise: number;
    d60_plus_paise: number;
  };
  last_payment_at: string | null;
  reminders_sent: number;
  latest_bill_token: string | null;
}

export interface LedgerEntryOut {
  id: string;
  account: LedgerAccount;
  farmer_id: string | null;
  farmer_name?: string | null;
  amount_paise: number;
  ref_type: 'invoice' | 'payment' | 'deposit' | 'refund' | 'reversal' | 'writeoff';
  ref_id: string;
  reason: string;
  reverses_id: string | null;
  created_at: string;
}

export interface PublicBillOut {
  token: string;
  farmer_name: string;
  village: string;
  phone_masked: string;
  invoice_number: string;
  issued_at: string;
  lines: InvoiceLine[];
  payments: { method: PaymentMethod; amount_paise: number; received_at: string; upi_ref: string | null }[];
  total_paise: number;
  paid_paise: number;
  balance_paise: number;
  tax_note_hi: string;
  upi_id: string;
  upi_qr_payload: string;
  generated_at: string;
}

export interface PublicQueueOut {
  token: string;
  service_code: ServiceCode;
  service_hi: string;
  surge_note: string | null;
  items: { position: number; farmer_masked: string; village_hi: string; acres: string; eta_label: string }[];
  updated_at: string;
}

export interface LoanOut {
  id: string;
  resource: ResourceRef;
  lender: string;
  emi_paise: number;
  due_day: number;
  paid_through: string;
  next_due_on: string;
  overdue: boolean;
}

export interface SubsidyClaimOut {
  id: string;
  scheme_name: string;
  resource: ResourceRef;
  amount_paise: number;
  state: SubsidyState;
  reference_no: string;
  submitted_on: string;
  notes: string;
}

export interface PayrollRowOut {
  operator: ResourceRef;
  days_worked: number;
  acres_covered: string;
  base_paise: number;
  incentive_paise: number;
  advance_paise: number;
  net_payable_paise: number;
}

export interface MessageLogItem {
  id: string;
  farmer_id: string;
  direction: 'in' | 'out';
  channel: 'whatsapp_voice' | 'whatsapp_text' | 'missed_call';
  template_key?: string;
  body: string;
  at: string;
  status: 'sent' | 'delivered' | 'received' | 'failed';
}

export interface OperatorSyncDraft {
  client_id: string;
  kind: 'event' | 'confirm' | 'fuel' | 'breakdown';
  job_id: string;
  label: string;
  payload: Record<string, unknown>;
  created_at: string;
  status: 'pending' | 'applied' | 'duplicate' | 'rejected';
}

export interface SseEvent {
  channel: SseChannel;
  type: string;
  entity: string;
  id: string;
  data: Record<string, unknown>;
}
