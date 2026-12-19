// Types aligned with Dharti Agri Rentals OpenAPI v1 contract

export type UserRole = 'owner' | 'manager' | 'operator' | 'mechanic';

export type BookingState =
  | 'requested'
  | 'needs_clarification'
  | 'slot_offered'
  | 'confirmed'
  | 'waitlisted'
  | 'dispatched'
  | 'in_progress'
  | 'interrupted'
  | 'completed'
  | 'verified'
  | 'invoiced'
  | 'closed'
  | 'rescheduled'
  | 'reassigned'
  | 'cancelled';

export type JobState =
  | 'confirmed'
  | 'dispatched'
  | 'in_progress'
  | 'interrupted'
  | 'completed'
  | 'verified'
  | 'disputed';

export type RequestState =
  | 'new'
  | 'needs_staff'
  | 'needs_clarification'
  | 'slot_offered'
  | 'booked'
  | 'waitlisted'
  | 'rejected'
  | 'merged';

export type ServiceType =
  | 'seed_drill'
  | 'rotavator'
  | 'combine'
  | 'straw_reaper'
  | 'small_tool';

export type RequestSource = 'whatsapp_voice' | 'whatsapp_text' | 'missed_call' | 'walk_in';

export type ResourceKind = 'tractor' | 'implement' | 'harvester' | 'operator' | 'small_tool';

export type QueueOverrideReason =
  | 'medical_urgency'
  | 'crop_loss_risk'
  | 'pre_agreed_group_slot'
  | 'staff_error';

export type PaymentMethod = 'cash' | 'upi';

export type LandUnit = 'acre' | 'bigha' | 'hectare';

export type RouteId =
  | 'today'
  | 'inbox'
  | 'schedule'
  | 'queue'
  | 'farmers'
  | 'jobs'
  | 'fleet'
  | 'khata'
  | 'analytics'
  | 'settings'
  | 'help';

export interface AuthUser {
  id: string;
  name: string;
  initials: string;
  role: UserRole;
  email?: string;
  phone?: string;
  permissions: string[];
}

export interface ApiError {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface Paginated<T> {
  items: T[];
  next_cursor: string | null;
}

export interface DecisionItem {
  id: string;
  priority: 3 | 2 | 1;
  category: 'emergency' | 'vehicles' | 'employee';
  title: string;
  summary: string;
  primary_action_label: string;
  secondary_action_label: string;
  detail_lines: { label: string; text: string }[];
  resolved: boolean;
  resolution?: string;
  resolved_at?: string;
  resolved_by?: string;
  linked_entity_type?: 'ticket' | 'queue' | 'operator' | 'part' | 'booking' | 'tool';
  linked_entity_id?: string;
}

export interface TodayResponse {
  date_ist: string;
  decisions: DecisionItem[];
  counts: {
    inbox_new: number;
    fleet_attention: number;
    emergency: number;
    vehicles: number;
    employee: number;
  };
  surge_enabled: boolean;
  surge_note: string | null;
}

export interface ChatMessage {
  id: string;
  direction: 'in' | 'out';
  kind: 'voice' | 'text';
  text: string;
  hindi_text?: string;
  duration?: string;
  time_ist: string;
  read?: boolean;
}

export interface SlotOption {
  id: string;
  label: string;
  window_label: string;
  start_iso: string;
  end_iso: string;
  recommended?: boolean;
  tractor_code: string;
  tractor_label: string;
  tool_code: string;
  tool_label: string;
  driver_code: string;
  driver_label: string;
  travel_label?: string;
  cost_label?: string;
  cost_paise: number;
  resource_ids: string[];
}

export interface InboxRequest {
  id: string;
  ref: string;
  farmer_id: string;
  farmer_name: string;
  village: string;
  phone: string;
  source: RequestSource;
  source_label: string;
  duration?: string;
  preview: string;
  meta_label: string;
  received_time_ist: string;
  state: RequestState;
  needs_staff: boolean;
  staff_note: string;
  service: ServiceType;
  service_label: string;
  service_subtitle: string;
  field_name: string;
  area_bigha?: string;
  area_acres: string;
  crop: string;
  preferred_date_label: string;
  note: string;
  messages: ChatMessage[];
  status_footer_hindi: string;
  slots: SlotOption[];
}

export interface QueueItem {
  id: string;
  ref: string;
  position: number;
  service: ServiceType;
  farmer_id: string;
  farmer_name: string;
  village: string;
  acres: string;
  asked_at_label: string;
  age_label?: string;
  tag?: string;
  tag_tone?: 'warning' | 'neutral';
  override_reason?: QueueOverrideReason;
  override_note?: string;
  state: 'waiting' | 'offered' | 'booked';
}

export interface BoardBlock {
  id: string;
  ref: string;
  resource_id: string;
  start_hour: number; // 0 = 07:00, 12 = 19:00
  span_hours: number;
  label: string;
  tone: 'working' | 'booked' | 'travel' | 'broken' | 'off';
  farmer_name?: string;
  village?: string;
  booking_state?: BookingState;
}

export interface BoardRow {
  id: string;
  group: 'TRACTORS' | 'TOOLS' | 'DRIVERS';
  code: string;
  label: string;
  kind: ResourceKind;
  blocks: BoardBlock[];
}

export interface BoardResponse {
  date_label: string;
  now_label: string;
  rows: BoardRow[];
  waitlist: QueueItem[];
}

export interface FarmerField {
  id: string;
  farmer_id: string;
  name: string;
  area_acres: string;
  area_bigha: string;
  crops: string;
  landmark: string;
}

export interface FarmerPrediction {
  service: string;
  confidence: 'High' | 'Likely' | 'Possible';
  reason: string;
  estimated_paise: number;
}

export interface FarmerPurchase {
  id: string;
  date_label: string;
  service: string;
  field_name: string;
  area_label: string;
  amount_paise: number;
  status: 'On Khata' | 'Paid';
}

export interface Farmer {
  id: string;
  name: string;
  hindi_name?: string;
  phone: string;
  otp_verified: boolean;
  village: string;
  district_label: string;
  language: string;
  group_badge?: string;
  fields_summary: string;
  active_booking_label?: string;
  total_earned_paise: number;
  collected_paise: number;
  outstanding_paise: number;
  due_label?: string;
  overdue?: boolean;
  fields: FarmerField[];
  predictions: FarmerPrediction[];
  purchases: FarmerPurchase[];
}

export interface JobRecord {
  id: string;
  ref: string;
  farmer_name: string;
  village: string;
  field_label: string;
  service: ServiceType;
  service_label: string;
  area_label: string;
  resource_label: string;
  operator_label: string;
  time_line: string;
  meter_line?: string;
  progress_line?: string;
  extra_line?: string;
  amount_paise?: number;
  badge_label?: string;
  badge_tone?: 'success' | 'neutral' | 'info' | 'danger';
  state: JobState;
  downtime_reason?: string;
  dispute_note?: string;
  otp_verified?: boolean;
}

export interface FuelLog {
  id: string;
  date_label: string;
  machine_code: string;
  operator_name: string;
  liters: number;
  cost_paise: number;
  meter_reading: string;
  note?: string;
}

export interface FleetAsset {
  id: string;
  code: string;
  name: string;
  model: string;
  kind: ResourceKind;
  status: 'ok' | 'breakdown' | 'service_overdue' | 'maintenance';
  pain_title?: string;
  pain_status?: string;
  engine_hours: number;
  next_service_in: number;
  location_note: string;
  service_pct: number;
  operator_name?: string;
}

export interface MaintenanceTicket {
  id: string;
  ref: string;
  machine_code: string;
  machine_label: string;
  reported_label: string;
  issue: string;
  mechanic: string;
  status: 'open' | 'in_progress' | 'released';
  allocated_parts: string;
  cost_estimate_paise: number;
  affected_bookings: number;
}

export interface PartItem {
  id: string;
  code: string;
  name: string;
  qty_on_hand: number;
  reorder_level: number;
  unit_cost_paise: number;
  per_service_qty: number;
}

export interface SmallTool {
  id: string;
  code: string;
  name: string;
  status: 'available' | 'checked_out' | 'overdue';
  holder_name?: string;
  village?: string;
  due_date?: string;
  deposit_paise: number;
  daily_rate_paise: number;
}

export interface KhataFarmerBalance {
  farmer_id: string;
  farmer_name: string;
  village: string;
  total_billed_paise: number;
  paid_paise: number;
  outstanding_paise: number;
  due_primary: string;
  due_secondary?: string;
  overdue?: boolean;
  settled?: boolean;
  last_reminder: string;
  invoice_ref?: string;
}

export interface LedgerEntry {
  id: string;
  date_label: string;
  farmer_name: string;
  village: string;
  method_label: string;
  amount_paise: number;
  alloc_label: string;
  is_reversal?: boolean;
  reverses_id?: string;
  actor?: string;
}

export interface KhataResponse {
  total_invoiced_paise: number;
  total_collected_paise: number;
  outstanding_paise: number;
  deposits_held_paise: number;
  ageing: {
    d0_30_paise: number;
    d31_60_paise: number;
    d60_plus_paise: number;
  };
  balances: KhataFarmerBalance[];
  ledger: LedgerEntry[];
}

export interface AnalyticsFleetRow {
  id: string;
  asset: string;
  machine_label: string;
  hours_label: string;
  revenue_paise: number;
  cost_paise: number;
  net_paise: number;
}

export interface AnalyticsVillageRow {
  village: string;
  earned_paise: number;
  collected_paise: number;
  dues_paise: number;
}

export interface AnalyticsPaymentRow {
  id: string;
  date_label: string;
  farmer_label: string;
  amount_paise: number;
  method: string;
  status: string;
  is_reversal?: boolean;
}

export interface AnalyticsResponse {
  season_label: string;
  revenue_earned_paise: number;
  collected_paise: number;
  outstanding_paise: number;
  running_cost_paise: number;
  net_contribution_paise: number;
  collection_pct: number;
  credit_pct: number;
  fleet_utilisation_pct: number;
  fleet_hours_label: string;
  fleet_rows: AnalyticsFleetRow[];
  ageing: {
    d0_30_paise: number;
    d31_60_paise: number;
    d60_plus_paise: number;
  };
  village_rows: AnalyticsVillageRow[];
  recent_payments: AnalyticsPaymentRow[];
}

export interface HubSettings {
  hub_name: string;
  region_label: string;
  timezone: string;
  currency: string;
  surge_enabled: boolean;
  surge_note: string;
  working_hours_label: string;
  default_bigha_to_acre: string;
  travel_speed_kmph: number;
  whatsapp_language: string;
  auto_ack_enabled: boolean;
  tariffs: { service: ServiceType; label: string; rate_paise: number; unit: string }[];
  integrations: { name: string; status: 'connected' | 'sandbox' | 'ready'; detail: string }[];
  templates: { id: string; key: string; title: string; hindi_body: string }[];
}

export interface SSEEventPayload {
  channel: string;
  type: string;
  entity: string;
  id: string;
  data: Record<string, unknown>;
}
