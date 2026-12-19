import { createInitialDb, DEMO_USERS, HUB_DATE, ROLE_PERMISSIONS, type MockDb } from './fixtures';
import type {
  ApiErrorBody,
  BoardOut,
  BookingOut,
  CallbackOut,
  DisputeOut,
  DistrictUnitOut,
  FarmerOut,
  FieldOut,
  FleetItemOut,
  FuelRecord,
  InboxItem,
  IntegrationStatusItem,
  InvoiceOut,
  JobOut,
  KhataRowOut,
  LandUnit,
  LedgerEntryOut,
  LoanOut,
  MeOut,
  MessageLogItem,
  OperatorSyncDraft,
  Page,
  PartOut,
  PaymentMethod,
  PaymentOut,
  PaymentTerms,
  PayrollRowOut,
  PublicBillOut,
  PublicQueueOut,
  QueueItem,
  QueueOut,
  QueueOverrideReason,
  RequestOut,
  ResourceOut,
  Role,
  ServiceCode,
  ServiceOut,
  SettingsOut,
  SlotOption,
  SubsidyClaimOut,
  SurgeOut,
  TariffOut,
  TemplateOut,
  TicketKind,
  TicketOut,
  TodayOut,
  TokenOut,
  ToolCondition,
  ToolOut,
  ToolSummaryOut,
  UserOut,
  VillageOut,
} from './types';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) || 'http://localhost:8000/api/v1';

const DB_STORAGE_KEY = 'dharti_mock_db_v1';
const MODE_STORAGE_KEY = 'dharti_api_mode_v1';
const TOKENS_STORAGE_KEY = 'dharti_auth_tokens_v1';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.status = status;
    this.code = body.code;
    this.details = body.details;
  }
}

export type ApiMode = 'mock' | 'live';

export function getApiMode(): ApiMode {
  const stored = localStorage.getItem(MODE_STORAGE_KEY);
  return stored === 'live' ? 'live' : 'mock';
}

export function setApiMode(mode: ApiMode): void {
  localStorage.setItem(MODE_STORAGE_KEY, mode);
}

export function getStoredTokens(): { access: string; refresh: string; user: MeOut } | null {
  try {
    const raw = localStorage.getItem(TOKENS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as { access: string; refresh: string; user: MeOut }) : null;
  } catch {
    return null;
  }
}

export function saveTokens(access: string, refresh: string, user: MeOut): void {
  localStorage.setItem(TOKENS_STORAGE_KEY, JSON.stringify({ access, refresh, user }));
}

export function clearTokens(): void {
  localStorage.removeItem(TOKENS_STORAGE_KEY);
}

function loadDb(): MockDb {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as MockDb;
  } catch {
    // ignore corrupt cache
  }
  const initial = createInitialDb();
  localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(initial));
  return initial;
}

function persistDb(db: MockDb): void {
  localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
}

export function resetMockDb(): void {
  const fresh = createInitialDb();
  localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(fresh));
}

function makeId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function getIdempotencyKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Real HTTP request helper with Bearer token, Idempotency-Key, and 401 refresh retry */
export async function liveFetch<T>(
  path: string,
  options: RequestInit = {},
  retry = true,
): Promise<T> {
  const tokens = getStoredTokens();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof Blob)) {
    headers.set('Content-Type', 'application/json');
  }
  if (tokens?.access && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${tokens.access}`);
  }
  if (options.method && ['POST', 'PUT', 'PATCH'].includes(options.method.toUpperCase()) && !headers.has('Idempotency-Key')) {
    headers.set('Idempotency-Key', getIdempotencyKey());
  }

  const res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  if (res.status === 401 && retry && tokens?.refresh) {
    const refreshRes = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: tokens.refresh }),
    });
    if (refreshRes.ok) {
      const next = (await refreshRes.json()) as TokenOut;
      saveTokens(next.access_token, next.refresh_token, next.user);
      return liveFetch<T>(path, options, false);
    }
    clearTokens();
  }
  if (!res.ok) {
    let body: ApiErrorBody = { code: 'INTERNAL', message: `Request failed (${res.status})` };
    try {
      body = (await res.json()) as ApiErrorBody;
    } catch {
      // keep fallback
    }
    throw new ApiError(res.status, body);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const delay = (ms = 80) => new Promise((r) => setTimeout(r, ms));

function buildKhataRows(db: MockDb): KhataRowOut[] {
  return db.farmers.map((f) => {
    const farmerInvs = db.invoices.filter((i) => i.farmer.id === f.id && i.state === 'posted' && i.balance_paise > 0);
    let d0_30 = 0;
    let d31_60 = 0;
    let d60_plus = 0;
    const todayMs = new Date(`${HUB_DATE}T00:00:00Z`).getTime();
    let oldest: string | null = null;
    for (const inv of farmerInvs) {
      if (!oldest || inv.due_on < oldest) oldest = inv.due_on;
      const ageDays = Math.max(0, Math.floor((todayMs - new Date(inv.due_on).getTime()) / 86400000));
      if (ageDays <= 30) d0_30 += inv.balance_paise;
      else if (ageDays <= 60) d31_60 += inv.balance_paise;
      else d60_plus += inv.balance_paise;
    }
    // Reconcile display balance if seeded farmer has balance without matching invoice list
    const accounted = d0_30 + d31_60 + d60_plus;
    if (f.balance_paise > accounted) {
      d0_30 += f.balance_paise - accounted;
    }
    const lastPay = db.payments
      .filter((p) => p.farmer.id === f.id)
      .sort((a, b) => b.received_at.localeCompare(a.received_at))[0];
    return {
      farmer: { id: f.id, name: f.name, name_hi: f.name_hi, phone: f.phone, village_name: f.village.name },
      village: f.village,
      balance_paise: f.balance_paise,
      oldest_due_on: oldest,
      ageing: { d0_30_paise: d0_30, d31_60_paise: d31_60, d60_plus_paise: d60_plus },
      last_payment_at: lastPay?.received_at ?? null,
      reminders_sent: db.messages.filter((m) => m.farmer_id === f.id && m.template_key === 'due_reminder').length,
      latest_bill_token: farmerInvs[0]?.bill_token ?? null,
    };
  });
}

function buildQueue(db: MockDb, service: ServiceCode): QueueOut {
  const waitlisted = db.bookings
    .filter((b) => b.state === 'waitlisted' && b.service_code === service)
    .sort((a, b) => (a.queue_position ?? 999) - (b.queue_position ?? 999));

  const items: QueueItem[] = waitlisted.map((b, idx) => {
    const ovr = db.overrideLog.find((o) => o.booking_ref === b.ref);
    return {
      booking_id: b.id,
      ref: b.ref,
      position: idx + 1,
      farmer_name: b.farmer.name,
      phone: b.farmer.phone,
      village_id: b.village.id,
      village_name: b.village.name,
      village_name_hi: b.village.name_hi,
      service_code: b.service_code,
      acres: b.acres,
      received_at: b.received_at,
      preferred_from: b.preferred_from,
      status_note: b.group_id ? 'Clustered village run' : 'FIFO by request receipt',
      override_reason_code: ovr?.reason_code ?? null,
      override_note: ovr?.note ?? null,
      group_id: b.group_id,
    };
  });

  const clusterMap = new Map<string, { village_id: string; village_name: string; count: number; acres: number }>();
  for (const it of items) {
    const existing = clusterMap.get(it.village_id) ?? { village_id: it.village_id, village_name: it.village_name, count: 0, acres: 0 };
    existing.count += 1;
    existing.acres += parseFloat(it.acres) || 0;
    clusterMap.set(it.village_id, existing);
  }

  return {
    service_code: service,
    surge: db.settings.surge,
    items,
    clusters: Array.from(clusterMap.values()).map((c) => ({
      village_id: c.village_id,
      village_name: c.village_name,
      count: c.count,
      total_acres: c.acres.toFixed(1),
    })),
    override_log: db.overrideLog,
    next_cursor: null,
  };
}

export const api = {
  // === AUTH ===
  async login(email: string, password: string): Promise<TokenOut> {
    if (getApiMode() === 'live') {
      return liveFetch<TokenOut>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    }
    await delay(140);
    const hit = DEMO_USERS[email.trim().toLowerCase()];
    if (!hit || hit.password !== password) {
      throw new ApiError(401, { code: 'UNAUTHORIZED', message: 'Invalid email or password.' });
    }
    return { access_token: `mock-access-${hit.me.id}`, refresh_token: `mock-refresh-${hit.me.id}`, user: hit.me };
  },

  async operatorLogin(phone: string, pin: string): Promise<TokenOut> {
    if (getApiMode() === 'live') {
      return liveFetch<TokenOut>('/auth/operator-login', { method: 'POST', body: JSON.stringify({ phone, pin }) });
    }
    await delay(140);
    if (pin !== '1234') {
      throw new ApiError(401, { code: 'UNAUTHORIZED', message: 'Invalid PIN. Demo operator PIN is 1234.' });
    }
    const db = loadDb();
    const cleanPhone = phone.replace(/\s+/g, '');
    const op = db.resources.find((r) => r.kind === 'operator' && r.phone === cleanPhone) || db.resources.find((r) => r.code === 'OP-01')!;
    const me: MeOut = {
      id: `usr-${op.id}`,
      name: op.name,
      phone: op.phone ?? cleanPhone,
      email: null,
      role: 'operator',
      permissions: ROLE_PERMISSIONS.operator,
      resource_id: op.id,
      language: 'hi',
    };
    return { access_token: `mock-access-${me.id}`, refresh_token: `mock-refresh-${me.id}`, user: me };
  },

  async me(): Promise<MeOut> {
    if (getApiMode() === 'live') return liveFetch<MeOut>('/me');
    const tokens = getStoredTokens();
    if (!tokens) throw new ApiError(401, { code: 'UNAUTHORIZED', message: 'Not authenticated' });
    return tokens.user;
  },

  // === TODAY ===
  async getToday(): Promise<TodayOut> {
    if (getApiMode() === 'live') return liveFetch<TodayOut>('/today');
    await delay(60);
    const db = loadDb();
    const openCallbacks = db.callbacks.filter((c) => !c.done_at).length;
    const openReqs = db.requests.filter((r) => r.state === 'needs_review' || r.state === 'clarification_requested').length;
    const overdueTools = db.tools.filter((t) => t.status === 'overdue').length;
    const fleetAlerts = db.fleet.filter((f) => f.service_status === 'overdue' || f.blocked).length;
    const jobsToday = db.jobs.filter((j) => j.window_start.startsWith(HUB_DATE)).length;
    const waitlisted = db.bookings.filter((b) => b.state === 'waitlisted').length;
    const activeOps = db.resources.filter((r) => r.kind === 'operator' && !r.leave_today).length;
    const totalOps = db.resources.filter((r) => r.kind === 'operator').length;
    const machinesDown = db.resources.filter((r) => r.kind !== 'operator' && r.status === 'down').length;
    return {
      counters: {
        unhandled_events: openCallbacks + db.requests.filter((r) => r.state === 'needs_review').length,
        drafts_to_review: openReqs,
        jobs_today: jobsToday,
        overdue_tools: overdueTools,
        fleet_alerts: fleetAlerts,
        waitlisted,
        capacity_pct: 75,
        active_operators: activeOps,
        total_operators: totalOps,
        machines_down: machinesDown,
      },
      actions: db.actions,
      feed: db.feed,
    };
  },

  // === INBOX & REQUESTS ===
  async getInbox(): Promise<Page<InboxItem>> {
    if (getApiMode() === 'live') return liveFetch<Page<InboxItem>>('/inbox');
    await delay(60);
    const db = loadDb();
    const reqItems: InboxItem[] = db.requests
      .filter((r) => r.state !== 'merged')
      .map((r) => {
        const minConf = Math.min(...Object.values(r.confidence), 1);
        return {
          kind: 'request',
          id: r.id,
          event_id: r.event_id,
          ref: r.ref,
          source: r.source,
          received_at: r.received_at,
          age_seconds: r.id === 'req-412' ? 2880 : r.id === 'req-413' ? 1140 : 600,
          farmer_name: r.farmer?.name ?? 'Unknown caller',
          village_name: r.village?.name ?? '—',
          phone: r.phone,
          service_code: r.service_code,
          preferred_from: r.preferred_from,
          min_confidence: minConf,
          missing_fields: r.missing_fields,
          duplicate: Boolean(r.duplicate_of_id),
          callback_status: r.callback_task_id ? 'open' : null,
          state: r.state,
          urgent: r.needs_review || minConf < 0.75,
          snippet: r.transcript ?? r.notes ?? '',
        };
      });
    const cbItems: InboxItem[] = db.callbacks.map((c) => ({
      kind: 'callback',
      id: c.id,
      event_id: c.event_id,
      ref: c.id.toUpperCase(),
      source: c.reason === 'missed_call' ? 'missed_call' : 'whatsapp_voice',
      received_at: c.created_at,
      age_seconds: c.age_seconds,
      farmer_name: c.farmer?.name ?? 'Unknown caller',
      village_name: c.farmer?.village_name ?? '—',
      phone: c.phone,
      service_code: null,
      preferred_from: null,
      min_confidence: c.reason === 'low_confidence' ? 0.55 : 0,
      missing_fields: [],
      duplicate: false,
      callback_status: c.done_at ? 'done' : 'open',
      state: c.done_at ? 'done' : 'open',
      urgent: !c.done_at,
      snippet: c.reason === 'missed_call' ? 'Missed call · auto WhatsApp acknowledgment sent' : 'Low voice confidence · callback requested',
    }));
    const items = [...reqItems, ...cbItems].sort((a, b) => b.received_at.localeCompare(a.received_at));
    return { items, next_cursor: null };
  },

  async getRequest(id: string): Promise<RequestOut> {
    if (getApiMode() === 'live') return liveFetch<RequestOut>(`/requests/${id}`);
    const db = loadDb();
    const r = db.requests.find((x) => x.id === id);
    if (!r) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Request not found' });
    return r;
  },

  async createRequest(input: {
    farmer_id?: string;
    phone: string;
    village_id: string;
    service_code: ServiceCode;
    area_value: string;
    area_unit: LandUnit;
    crop?: string;
    preferred_from: string;
    notes?: string;
    source?: 'walk_in' | 'phone_entry';
    group_size?: number;
  }): Promise<RequestOut> {
    if (getApiMode() === 'live') {
      return liveFetch<RequestOut>('/requests', { method: 'POST', body: JSON.stringify(input) });
    }
    const db = loadDb();
    const village = db.villages.find((v) => v.id === input.village_id) ?? db.villages[0];
    const farmer = db.farmers.find((f) => f.id === input.farmer_id || f.phone === input.phone) ?? null;
    const unitRow = db.districtUnits.find((d) => d.district === village.district && d.unit === input.area_unit);
    const factor = unitRow ? parseFloat(unitRow.acres_per_unit) : input.area_unit === 'bigha' ? 0.625 : input.area_unit === 'hectare' ? 2.4711 : 1;
    const acres = ((parseFloat(input.area_value) || 1) * factor).toFixed(3);
    const nextNum = 416 + db.requests.length;
    const req: RequestOut = {
      id: makeId('req'),
      ref: `REQ-${nextNum}`,
      event_id: makeId('evt'),
      source: input.source ?? 'walk_in',
      state: 'ready',
      received_at: nowIso(),
      phone: input.phone,
      farmer: farmer ? { id: farmer.id, name: farmer.name, name_hi: farmer.name_hi, phone: farmer.phone, village_name: farmer.village.name } : null,
      field_id: farmer ? db.fields.find((fl) => fl.farmer_id === farmer.id)?.id ?? null : null,
      suggested_fields: [],
      parent_request_id: null,
      child_count: 0,
      group_id: input.group_size && input.group_size > 1 ? makeId('grp') : null,
      service_code: input.service_code,
      village,
      crop: input.crop ?? 'Wheat',
      area_value: input.area_value,
      area_unit: input.area_unit,
      land_factor: factor.toFixed(4),
      acres,
      preferred_from: input.preferred_from,
      preferred_to: null,
      group_size: input.group_size ?? null,
      notes: input.notes ?? null,
      transcript: null,
      media_key: null,
      confidence: { service_code: 1, village: 1, area_value: 1, area_unit: 1, preferred_from: 1 },
      missing_fields: [],
      needs_review: false,
      duplicate_of_id: null,
      booking_id: null,
      callback_task_id: null,
      reject_reason: null,
    };
    db.requests.unshift(req);
    db.feed.unshift({ id: makeId('fd'), actor: 'Vikram Joshi', message: `Logged ${req.source === 'walk_in' ? 'walk-in' : 'phone'} request ${req.ref} (${village.name}, ${acres} ac)`, category: 'booking', at: nowIso() });
    persistDb(db);
    return req;
  },

  async patchRequest(id: string, patch: Partial<Pick<RequestOut, 'service_code' | 'area_value' | 'area_unit' | 'notes' | 'preferred_from' | 'crop' | 'state'>>): Promise<RequestOut> {
    if (getApiMode() === 'live') {
      return liveFetch<RequestOut>(`/requests/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
    }
    const db = loadDb();
    const r = db.requests.find((x) => x.id === id);
    if (!r) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Request not found' });
    Object.assign(r, patch);
    if (patch.area_value || patch.area_unit) {
      const unit = r.area_unit ?? 'acre';
      const factor = unit === 'bigha' ? 0.625 : unit === 'hectare' ? 2.4711 : 1;
      r.land_factor = factor.toFixed(4);
      r.acres = ((parseFloat(r.area_value ?? '0') || 0) * factor).toFixed(3);
    }
    r.needs_review = false;
    r.state = 'ready';
    persistDb(db);
    return r;
  },

  async askFarmer(id: string, message: string): Promise<RequestOut> {
    if (getApiMode() === 'live') {
      return liveFetch<RequestOut>(`/requests/${id}/ask-farmer`, { method: 'POST', body: JSON.stringify({ message }) });
    }
    const db = loadDb();
    const r = db.requests.find((x) => x.id === id);
    if (!r) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Request not found' });
    r.state = 'clarification_requested';
    if (r.farmer) {
      db.messages.unshift({ id: makeId('msg'), farmer_id: r.farmer.id, direction: 'out', channel: 'whatsapp_text', template_key: 'clarify', body: message, at: nowIso(), status: 'sent' });
    }
    persistDb(db);
    return r;
  },

  async rejectRequest(id: string, reason: string): Promise<RequestOut> {
    if (getApiMode() === 'live') {
      return liveFetch<RequestOut>(`/requests/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) });
    }
    if (!reason.trim()) throw new ApiError(422, { code: 'REASON_REQUIRED', message: 'A rejection reason is required.' });
    const db = loadDb();
    const r = db.requests.find((x) => x.id === id);
    if (!r) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Request not found' });
    r.state = 'rejected';
    r.reject_reason = reason;
    persistDb(db);
    return r;
  },

  async markDuplicate(id: string): Promise<RequestOut> {
    if (getApiMode() === 'live') {
      return liveFetch<RequestOut>(`/requests/${id}/merge`, { method: 'POST', body: JSON.stringify({ target_id: null }) });
    }
    const db = loadDb();
    const r = db.requests.find((x) => x.id === id);
    if (!r) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Request not found' });
    r.state = 'merged';
    persistDb(db);
    return r;
  },

  async simulateMissedCall(): Promise<CallbackOut> {
    if (getApiMode() === 'live') {
      return liveFetch<CallbackOut>('/intake/simulate-missed-call', { method: 'POST', body: JSON.stringify({}) });
    }
    const db = loadDb();
    const farmer = db.farmers[Math.floor(Math.random() * db.farmers.length)];
    const cb: CallbackOut = {
      id: makeId('cb'),
      event_id: makeId('evt'),
      request_id: null,
      farmer: { id: farmer.id, name: farmer.name, name_hi: farmer.name_hi, phone: farmer.phone, village_name: farmer.village.name },
      phone: farmer.phone,
      reason: 'missed_call',
      due_at: nowIso(),
      done_at: null,
      done_by: null,
      outcome: null,
      age_seconds: 5,
      created_at: nowIso(),
    };
    db.callbacks.unshift(cb);
    db.feed.unshift({ id: makeId('fd'), actor: 'Voice Line', message: `Missed call from ${farmer.name} (${farmer.village.name}) · callback queued`, category: 'whatsapp', at: nowIso() });
    persistDb(db);
    return cb;
  },

  async completeCallback(id: string, outcome: string): Promise<CallbackOut> {
    if (getApiMode() === 'live') {
      return liveFetch<CallbackOut>(`/callbacks/${id}`, { method: 'PATCH', body: JSON.stringify({ done: true, outcome }) });
    }
    const db = loadDb();
    const cb = db.callbacks.find((c) => c.id === id);
    if (!cb) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Callback not found' });
    cb.done_at = nowIso();
    cb.done_by = 'Vikram Joshi';
    cb.outcome = outcome;
    persistDb(db);
    return cb;
  },

  // === SLOTS & BOOKINGS ===
  async getSlots(requestId: string): Promise<SlotOption[]> {
    if (getApiMode() === 'live') {
      const res = await liveFetch<{ slots: SlotOption[] }>(`/requests/${requestId}/slots`, { method: 'POST', body: JSON.stringify({}) });
      return res.slots;
    }
    await delay(110);
    const db = loadDb();
    const r = db.requests.find((x) => x.id === requestId);
    const srv = db.services.find((s) => s.code === (r?.service_code ?? 'seed_drill')) ?? db.services[1];
    const acres = parseFloat(r?.acres ?? '5') || 5;
    const estPrice = srv.billing_unit === 'acre'
      ? Math.round(acres * srv.rate_paise)
      : Math.round((acres / (parseFloat(srv.work_rate_acres_per_hour) || 1.5)) * srv.rate_paise);

    const pick = (id: string) => {
      const res = db.resources.find((x) => x.id === id)!;
      return { id: res.id, code: res.code, kind: res.kind, name: res.name, status: res.status };
    };
    const implId = srv.code === 'rotavator' ? 'res-rot02' : srv.code === 'straw_reaper' ? 'res-sr01' : 'res-sd03';

    return [
      {
        start: `${HUB_DATE}T12:00:00+05:30`,
        end: `${HUB_DATE}T15:30:00+05:30`,
        travel_before_minutes: 25,
        travel_after_minutes: 20,
        reserved_from: `${HUB_DATE}T11:35:00+05:30`,
        reserved_to: `${HUB_DATE}T15:50:00+05:30`,
        resources: srv.code === 'combine' ? [pick('res-ch01'), pick('res-op03')] : [pick('res-t05'), pick(implId), pick('res-op02')],
        distance_km: 10.4,
        estimated_price_paise: estPrice,
        warnings: r?.farmer?.id === 'frm-04' ? ['Farmer has overdue khata ₹19,200'] : [],
      },
      {
        start: `${HUB_DATE}T15:30:00+05:30`,
        end: `${HUB_DATE}T18:30:00+05:30`,
        travel_before_minutes: 15,
        travel_after_minutes: 20,
        reserved_from: `${HUB_DATE}T15:15:00+05:30`,
        reserved_to: `${HUB_DATE}T18:50:00+05:30`,
        resources: srv.code === 'combine' ? [pick('res-ch01'), pick('res-op03')] : [pick('res-t02'), pick(implId), pick('res-op04')],
        distance_km: 6.2,
        estimated_price_paise: estPrice,
        warnings: ['T-02 service overdue (+15 hrs) — warn policy allows booking'],
      },
      {
        start: '2026-12-20T07:30:00+05:30',
        end: '2026-12-20T11:00:00+05:30',
        travel_before_minutes: 25,
        travel_after_minutes: 20,
        reserved_from: '2026-12-20T07:05:00+05:30',
        reserved_to: '2026-12-20T11:20:00+05:30',
        resources: srv.code === 'combine' ? [pick('res-ch01'), pick('res-op03')] : [pick('res-t01'), pick(implId), pick('res-op01')],
        distance_km: 11.1,
        estimated_price_paise: estPrice,
        warnings: [],
      },
    ];
  },

  async createBooking(input: {
    request_id: string;
    slot?: { start: string; end: string; resource_ids: string[] };
    on_conflict?: 'fail' | 'waitlist';
  }): Promise<BookingOut> {
    if (getApiMode() === 'live') {
      return liveFetch<BookingOut>('/bookings', { method: 'POST', body: JSON.stringify(input) });
    }
    await delay(100);
    const db = loadDb();
    const r = db.requests.find((x) => x.id === input.request_id);
    if (!r) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Request not found' });
    const village = r.village ?? db.villages[0];
    const srv = db.services.find((s) => s.code === (r.service_code ?? 'seed_drill')) ?? db.services[1];
    const isWaitlist = input.on_conflict === 'waitlist' || !input.slot;
    const ref = `BK-${2414 + db.bookings.length}`;
    const resources = isWaitlist
      ? []
      : (input.slot?.resource_ids ?? [])
          .map((id) => db.resources.find((res) => res.id === id))
          .filter(Boolean)
          .map((res) => ({ id: res!.id, code: res!.code, kind: res!.kind, name: res!.name, status: res!.status }));
    const op = resources.find((x) => x.kind === 'operator') ?? null;
    const acres = parseFloat(r.acres ?? '5') || 5;
    const estPrice = srv.billing_unit === 'acre' ? Math.round(acres * srv.rate_paise) : Math.round(3 * srv.rate_paise);

    const bk: BookingOut = {
      id: makeId('bk'),
      ref,
      request_id: r.id,
      request_ref: r.ref,
      farmer: r.farmer ?? { id: makeId('frm'), name: 'Walk-in Farmer', phone: r.phone, village_name: village.name },
      field_id: r.field_id,
      village,
      service_code: srv.code,
      acres: acres.toFixed(3),
      state: isWaitlist ? 'waitlisted' : 'confirmed',
      job_start: isWaitlist ? null : input.slot!.start,
      job_end: isWaitlist ? null : input.slot!.end,
      reserved_from: isWaitlist ? null : input.slot!.start,
      reserved_to: isWaitlist ? null : input.slot!.end,
      resources,
      operator: op,
      quote: { estimated_price_paise: estPrice, billing_unit: srv.billing_unit, rate_paise: srv.rate_paise, hours_est: '3.0', tax_note: 'No GST applicable' },
      queue_position: isWaitlist ? db.bookings.filter((b) => b.state === 'waitlisted' && b.service_code === srv.code).length + 1 : null,
      received_at: r.received_at,
      preferred_from: r.preferred_from,
      preferred_to: r.preferred_to,
      needs_attention: false,
      attention_reason: null,
      group_id: r.group_id,
      created_at: nowIso(),
      allowed_transitions: isWaitlist ? ['confirmed', 'cancelled'] : ['dispatched', 'rescheduled', 'cancelled'],
    };

    db.bookings.push(bk);
    r.state = 'converted';
    r.booking_id = bk.id;

    if (!isWaitlist && input.slot && resources.length > 0) {
      for (const res of resources) {
        const row = db.boardRows.find((br) => br.resource.id === res.id);
        if (row) {
          row.reservations.push({
            id: makeId('rv'),
            booking_id: bk.id,
            booking_ref: bk.ref,
            kind: 'job',
            leg: 'job',
            start: input.slot.start,
            end: input.slot.end,
            farmer_name: bk.farmer.name,
            village_name: village.name,
            service_code: srv.code,
            acres: bk.acres,
            booking_state: 'confirmed',
          });
        }
      }
      db.jobs.unshift({
        id: makeId('job'),
        booking_id: bk.id,
        booking_ref: bk.ref,
        booking_state: 'confirmed',
        state: 'assigned',
        service_code: srv.code,
        farmer_id: bk.farmer.id,
        farmer_name: bk.farmer.name,
        village_name: village.name,
        operator: op ?? { id: 'res-op02', code: 'OP-02', kind: 'operator', name: 'Dinesh Yadav', status: 'active' },
        machine: resources.find((x) => x.kind === 'tractor' || x.kind === 'combine') ?? { id: 'res-t05', code: 'T-05', kind: 'tractor', name: 'Massey Ferguson 241', status: 'active' },
        implement: resources.find((x) => ['seed_drill', 'rotavator', 'straw_reaper'].includes(x.kind)) ?? null,
        window_start: input.slot.start,
        window_end: input.slot.end,
        travel_started_at: null,
        arrived_at: null,
        started_at: null,
        ended_at: null,
        meter_start: null,
        meter_end: null,
        hours: null,
        billable_hours: null,
        acres_done: null,
        acres_planned: bk.acres,
        confirm_method: null,
        farmer_confirmed_at: null,
        otp_status: 'not_sent',
        evidence: [],
        downtime: [],
        fuel: [],
        timeline: [{ type: 'confirmed', label: 'Atomic slot reserved from inbox', at: nowIso(), actor: 'Vikram Joshi' }],
        invoice_id: null,
        estimated_amount_paise: estPrice,
      });
    }

    db.feed.unshift({
      id: makeId('fd'),
      actor: 'Vikram Joshi',
      message: isWaitlist ? `Added ${bk.farmer.name} (${bk.ref}) to fair waitlist #${bk.queue_position}` : `Confirmed atomic booking ${bk.ref} for ${bk.farmer.name} (${village.name})`,
      category: isWaitlist ? 'queue' : 'booking',
      at: nowIso(),
    });
    persistDb(db);
    return bk;
  },

  async getBoard(): Promise<BoardOut> {
    if (getApiMode() === 'live') return liveFetch<BoardOut>(`/board?from=${HUB_DATE}&to=${HUB_DATE}`);
    await delay(60);
    const db = loadDb();
    return { range_from: `${HUB_DATE}T07:00:00+05:30`, range_to: `${HUB_DATE}T19:00:00+05:30`, rows: db.boardRows };
  },

  async getBookings(): Promise<Page<BookingOut>> {
    if (getApiMode() === 'live') return liveFetch<Page<BookingOut>>('/bookings');
    const db = loadDb();
    return { items: db.bookings, next_cursor: null };
  },

  async rescheduleBooking(id: string, input: { newStart: string; newEnd: string; reason: string; farmerAgreement: boolean }): Promise<BookingOut> {
    if (getApiMode() === 'live') {
      return liveFetch<BookingOut>(`/bookings/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ to_state: 'rescheduled', slot: { start: input.newStart, end: input.newEnd }, reason: input.reason, farmer_agreement: input.farmerAgreement }),
      });
    }
    if (!input.reason.trim()) throw new ApiError(422, { code: 'REASON_REQUIRED', message: 'Reason is required to reschedule a booking.' });
    const db = loadDb();
    const bk = db.bookings.find((b) => b.id === id);
    if (!bk) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Booking not found' });
    bk.job_start = input.newStart;
    bk.job_end = input.newEnd;
    bk.state = 'confirmed';
    bk.needs_attention = false;
    for (const row of db.boardRows) {
      for (const rv of row.reservations) {
        if (rv.booking_id === id && rv.kind === 'job') {
          rv.start = input.newStart;
          rv.end = input.newEnd;
          rv.needs_attention = false;
        }
      }
    }
    db.feed.unshift({ id: makeId('fd'), actor: 'Vikram Joshi', message: `Rescheduled ${bk.ref} (${input.reason})`, category: 'booking', at: nowIso() });
    persistDb(db);
    return bk;
  },

  async markOperatorLeave(operatorId: string, note: string): Promise<ResourceOut> {
    if (getApiMode() === 'live') {
      return liveFetch<ResourceOut>(`/operators/${operatorId}/leave`, {
        method: 'POST',
        body: JSON.stringify({ start: `${HUB_DATE}T07:00:00+05:30`, end: `${HUB_DATE}T19:00:00+05:30`, kind: 'leave', note }),
      });
    }
    const db = loadDb();
    const op = db.resources.find((r) => r.id === operatorId);
    if (!op) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Operator not found' });
    op.leave_today = true;
    const row = db.boardRows.find((br) => br.resource.id === operatorId);
    if (row) {
      row.resource = op;
      row.reservations.push({
        id: makeId('rv'),
        booking_id: null,
        booking_ref: null,
        kind: 'leave',
        leg: 'leave',
        start: `${HUB_DATE}T07:00:00+05:30`,
        end: `${HUB_DATE}T19:00:00+05:30`,
        note: note || 'Marked on leave',
      });
    }
    db.feed.unshift({ id: makeId('fd'), actor: 'Vikram Joshi', message: `Marked operator ${op.name} (${op.code}) on leave today`, category: 'booking', at: nowIso() });
    persistDb(db);
    return op;
  },

  // === QUEUE & SURGE ===
  async getQueue(service: ServiceCode): Promise<QueueOut> {
    if (getApiMode() === 'live') return liveFetch<QueueOut>(`/queue?service=${service}`);
    await delay(50);
    return buildQueue(loadDb(), service);
  },

  async toggleSurge(enabled: boolean, triggerNote: string): Promise<SurgeOut> {
    if (getApiMode() === 'live') {
      return liveFetch<SurgeOut>('/settings/surge', { method: 'PUT', body: JSON.stringify({ enabled, trigger_note: triggerNote }) });
    }
    const db = loadDb();
    db.settings.surge = {
      ...db.settings.surge,
      enabled,
      trigger_note: triggerNote || db.settings.surge.trigger_note,
      toggled_at: nowIso(),
      toggled_by: 'Vikram Joshi',
    };
    db.feed.unshift({ id: makeId('fd'), actor: 'Vikram Joshi', message: `Surge mode ${enabled ? 'enabled' : 'disabled'}: ${triggerNote || 'Peak demand update'}`, category: 'queue', at: nowIso() });
    persistDb(db);
    return db.settings.surge;
  },

  async overrideQueue(input: { booking_id: string; to_position: number; reason_code: QueueOverrideReason; note: string }): Promise<QueueOut> {
    if (getApiMode() === 'live') {
      return liveFetch<QueueOut>('/queue/override', { method: 'POST', body: JSON.stringify(input) });
    }
    if (!input.note.trim()) throw new ApiError(422, { code: 'REASON_REQUIRED', message: 'A written explanation note is required for every queue override.' });
    const db = loadDb();
    const target = db.bookings.find((b) => b.id === input.booking_id && b.state === 'waitlisted');
    if (!target) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Waitlisted booking not found' });
    const list = db.bookings
      .filter((b) => b.state === 'waitlisted' && b.service_code === target.service_code)
      .sort((a, b) => (a.queue_position ?? 999) - (b.queue_position ?? 999));
    const fromPos = list.findIndex((b) => b.id === target.id) + 1;
    const filtered = list.filter((b) => b.id !== target.id);
    const bounded = Math.max(0, Math.min(input.to_position - 1, filtered.length));
    filtered.splice(bounded, 0, target);
    filtered.forEach((b, i) => {
      b.queue_position = i + 1;
    });
    db.overrideLog.unshift({
      id: makeId('ovr'),
      booking_ref: target.ref,
      from_position: fromPos,
      to_position: bounded + 1,
      reason_code: input.reason_code,
      note: input.note,
      actor: 'Vikram Joshi',
      at: nowIso(),
    });
    db.feed.unshift({ id: makeId('fd'), actor: 'Vikram Joshi', message: `Queue override: ${target.ref} moved #${fromPos} → #${bounded + 1} (${input.reason_code})`, category: 'queue', at: nowIso() });
    persistDb(db);
    return buildQueue(db, target.service_code);
  },

  async promoteWaitlisted(bookingId: string): Promise<BookingOut> {
    const db = loadDb();
    const bk = db.bookings.find((b) => b.id === bookingId);
    if (!bk) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Waitlisted booking not found' });
    bk.state = 'confirmed';
    bk.queue_position = null;
    bk.job_start = `${HUB_DATE}T15:30:00+05:30`;
    bk.job_end = `${HUB_DATE}T18:00:00+05:30`;
    bk.operator = { id: 'res-op02', code: 'OP-02', kind: 'operator', name: 'Dinesh Yadav', status: 'active' };
    db.feed.unshift({ id: makeId('fd'), actor: 'Vikram Joshi', message: `Promoted ${bk.ref} (${bk.farmer.name}) from waitlist to confirmed slot`, category: 'queue', at: nowIso() });
    persistDb(db);
    return bk;
  },

  // === FARMERS & FIELDS ===
  async getFarmers(q?: string): Promise<Page<FarmerOut>> {
    if (getApiMode() === 'live') return liveFetch<Page<FarmerOut>>(`/farmers${q ? `?q=${encodeURIComponent(q)}` : ''}`);
    await delay(50);
    const db = loadDb();
    const needle = (q ?? '').trim().toLowerCase();
    const items = needle
      ? db.farmers.filter((f) => f.name.toLowerCase().includes(needle) || f.phone.includes(needle) || f.village.name.toLowerCase().includes(needle))
      : db.farmers;
    return { items, next_cursor: null };
  },

  async getFarmerDetail(id: string): Promise<{ farmer: FarmerOut; fields: FieldOut[]; bookings: BookingOut[]; messages: MessageLogItem[]; invoices: InvoiceOut[] }> {
    const db = loadDb();
    const farmer = db.farmers.find((f) => f.id === id);
    if (!farmer) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Farmer not found' });
    return {
      farmer,
      fields: db.fields.filter((fl) => fl.farmer_id === id),
      bookings: db.bookings.filter((b) => b.farmer.id === id),
      messages: db.messages.filter((m) => m.farmer_id === id),
      invoices: db.invoices.filter((i) => i.farmer.id === id),
    };
  },

  async createFarmer(input: { name: string; phone: string; village_id: string; language?: string; group_note?: string }): Promise<FarmerOut> {
    if (getApiMode() === 'live') return liveFetch<FarmerOut>('/farmers', { method: 'POST', body: JSON.stringify(input) });
    const db = loadDb();
    const village = db.villages.find((v) => v.id === input.village_id) ?? db.villages[0];
    const farmer: FarmerOut = {
      id: makeId('frm'),
      name: input.name,
      phone: input.phone,
      village,
      language: input.language ?? 'hi',
      group_ids: [],
      group_note: input.group_note ?? null,
      balance_paise: 0,
      total_earned_paise: 0,
      total_collected_paise: 0,
      verified_otp: false,
      created_at: nowIso(),
    };
    db.farmers.unshift(farmer);
    persistDb(db);
    return farmer;
  },

  async addField(farmerId: string, input: { label: string; village_id: string; raw_area: string; raw_unit: LandUnit; crop: string }): Promise<FieldOut> {
    if (getApiMode() === 'live') return liveFetch<FieldOut>(`/farmers/${farmerId}/fields`, { method: 'POST', body: JSON.stringify(input) });
    const db = loadDb();
    const village = db.villages.find((v) => v.id === input.village_id) ?? db.villages[0];
    const du = db.districtUnits.find((d) => d.district === village.district && d.unit === input.raw_unit);
    const factor = du ? parseFloat(du.acres_per_unit) : input.raw_unit === 'bigha' ? 0.625 : input.raw_unit === 'hectare' ? 2.4711 : 1;
    const field: FieldOut = {
      id: makeId('fld'),
      lineage_id: makeId('lin'),
      version: 1,
      farmer_id: farmerId,
      village,
      label: input.label,
      raw_area: input.raw_area,
      raw_unit: input.raw_unit,
      district: village.district,
      district_factor: factor.toFixed(4),
      acres: ((parseFloat(input.raw_area) || 1) * factor).toFixed(3),
      lat: village.lat + 0.002,
      lng: village.lng + 0.002,
      crop_by_season: { 'Rabi 2026': input.crop },
      created_at: nowIso(),
    };
    db.fields.unshift(field);
    persistDb(db);
    return field;
  },

  // === JOBS, DISPUTES, FUEL ===
  async getJobs(): Promise<Page<JobOut>> {
    if (getApiMode() === 'live') return liveFetch<Page<JobOut>>('/jobs');
    await delay(50);
    return { items: loadDb().jobs, next_cursor: null };
  },

  async updateDowntime(jobId: string, downtimeId: string, patch: { billable: boolean; approved: boolean }): Promise<JobOut> {
    if (getApiMode() === 'live') {
      await liveFetch(`/downtime/${downtimeId}`, { method: 'PATCH', body: JSON.stringify(patch) });
      return liveFetch<JobOut>(`/jobs/${jobId}`);
    }
    const db = loadDb();
    const job = db.jobs.find((j) => j.id === jobId);
    if (!job) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Job not found' });
    const dt = job.downtime.find((d) => d.id === downtimeId);
    if (dt) Object.assign(dt, patch);
    job.timeline.push({ type: 'downtime_reviewed', label: `Downtime ${patch.billable ? 'marked billable' : 'excluded from bill'}`, at: nowIso(), actor: 'Vikram Joshi' });
    persistDb(db);
    return job;
  },

  async generateInvoiceFromJob(jobId: string, paymentTerms: PaymentTerms = 'immediate'): Promise<InvoiceOut> {
    if (getApiMode() === 'live') {
      return liveFetch<InvoiceOut>(`/jobs/${jobId}/invoice`, { method: 'POST', body: JSON.stringify({ payment_terms: paymentTerms }) });
    }
    const db = loadDb();
    const job = db.jobs.find((j) => j.id === jobId);
    if (!job) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Job not found' });
    const farmer = db.farmers.find((f) => f.id === job.farmer_id)!;
    const invNum = `INV-2026-${105 + db.invoices.length}`;
    const token = `tok-${invNum.toLowerCase()}`;
    const dueOn = paymentTerms === 'after_mandi' ? '2027-01-10' : '2026-12-26';
    const inv: InvoiceOut = {
      id: makeId('inv'),
      number: invNum,
      farmer: { id: farmer.id, name: farmer.name, name_hi: farmer.name_hi, phone: farmer.phone, village_name: farmer.village.name },
      booking_ref: job.booking_ref,
      state: 'posted',
      payment_terms: paymentTerms,
      issued_at: nowIso(),
      due_on: dueOn,
      total_paise: job.estimated_amount_paise,
      paid_paise: 0,
      balance_paise: job.estimated_amount_paise,
      tax_note: 'No GST applicable (agricultural machine hire)',
      lines: [
        {
          id: makeId('ln'),
          kind: 'service',
          description: `${job.service_code.replace('_', ' ')} · ${job.acres_done ?? job.acres_planned} ac`,
          qty: job.acres_done ?? job.acres_planned,
          unit_price_paise: Math.round(job.estimated_amount_paise / (parseFloat(job.acres_done ?? job.acres_planned) || 1)),
          amount_paise: job.estimated_amount_paise,
          resource_id: job.machine.id,
        },
      ],
      bill_url: `https://dharti.app/p/bill/${token}`,
      bill_token: token,
    };
    db.invoices.unshift(inv);
    job.invoice_id = inv.id;
    job.booking_state = 'invoiced';
    farmer.balance_paise += inv.total_paise;
    farmer.total_earned_paise += inv.total_paise;
    db.ledger.unshift({
      id: makeId('ldg'),
      account: 'revenue',
      farmer_id: farmer.id,
      farmer_name: farmer.name,
      amount_paise: inv.total_paise,
      ref_type: 'invoice',
      ref_id: inv.number,
      reason: `Posted invoice ${inv.number} (No GST)`,
      reverses_id: null,
      created_at: nowIso(),
    });
    db.feed.unshift({ id: makeId('fd'), actor: 'Vikram Joshi', message: `Generated invoice ${inv.number} for ${farmer.name}`, category: 'payment', at: nowIso() });
    persistDb(db);
    return inv;
  },

  async getDisputes(): Promise<Page<DisputeOut>> {
    if (getApiMode() === 'live') return liveFetch<Page<DisputeOut>>('/disputes');
    return { items: loadDb().disputes, next_cursor: null };
  },

  async resolveDispute(id: string, resolution: string): Promise<DisputeOut> {
    if (getApiMode() === 'live') {
      return liveFetch<DisputeOut>(`/disputes/${id}`, { method: 'PATCH', body: JSON.stringify({ state: 'resolved', resolution }) });
    }
    const db = loadDb();
    const d = db.disputes.find((x) => x.id === id);
    if (!d) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Dispute not found' });
    d.state = 'resolved';
    d.resolution = resolution;
    d.resolved_at = nowIso();
    const job = d.job_id ? db.jobs.find((j) => j.id === d.job_id) : null;
    if (job) {
      job.state = 'verified';
      job.booking_state = 'verified';
    }
    persistDb(db);
    return d;
  },

  async getFuel(): Promise<Page<FuelRecord>> {
    if (getApiMode() === 'live') return liveFetch<Page<FuelRecord>>('/fuel');
    return { items: loadDb().fuel, next_cursor: null };
  },

  async logFuel(input: { resource_id: string; litres: string; price_per_litre_rupees: string; meter: string }): Promise<FuelRecord> {
    if (getApiMode() === 'live') {
      return liveFetch<FuelRecord>('/op/fuel', { method: 'POST', body: JSON.stringify(input) });
    }
    const db = loadDb();
    const res = db.resources.find((r) => r.id === input.resource_id) ?? db.resources[0];
    const l = parseFloat(input.litres) || 0;
    const ppl = Math.round((parseFloat(input.price_per_litre_rupees) || 93) * 100);
    const rec: FuelRecord = {
      id: makeId('fl'),
      resource: { id: res.id, code: res.code, kind: res.kind, name: res.name, status: res.status },
      litres: l.toFixed(1),
      price_per_litre_paise: ppl,
      total_paise: Math.round(l * ppl),
      meter: input.meter,
      filled_at: nowIso(),
      unusual: l > 55,
      litres_per_hour: l > 55 ? '6.4' : '4.3',
      rolling_avg_lph: '4.4',
      allocations: [],
      receipt_url: null,
    };
    db.fuel.unshift(rec);
    persistDb(db);
    return rec;
  },

  // === TOOLS ===
  async getTools(): Promise<{ tools: ToolOut[]; summary: ToolSummaryOut }> {
    if (getApiMode() === 'live') {
      const [t, s] = await Promise.all([liveFetch<Page<ToolOut>>('/tools'), liveFetch<ToolSummaryOut>('/tools/summary')]);
      return { tools: t.items, summary: s };
    }
    await delay(50);
    const db = loadDb();
    const depositsHeld = db.tools.reduce((sum, t) => sum + (t.current_checkout?.deposit_paise ?? 0), 0);
    return {
      tools: db.tools,
      summary: {
        out: db.tools.filter((t) => t.status === 'out').length,
        due_today: db.tools.filter((t) => t.current_checkout?.due_on === HUB_DATE).length,
        overdue: db.tools.filter((t) => t.status === 'overdue').length,
        damage_disputes_open: db.tools.filter((t) => t.status === 'damaged').length,
        available: db.tools.filter((t) => t.status === 'available').length,
        deposits_held_paise: depositsHeld,
      },
    };
  },

  async checkoutTool(toolId: string, input: { farmer_id: string; due_on: string; deposit_paise: number; condition_out: ToolCondition }): Promise<ToolOut> {
    if (getApiMode() === 'live') return liveFetch<ToolOut>(`/tools/${toolId}/checkout`, { method: 'POST', body: JSON.stringify(input) });
    const db = loadDb();
    const tool = db.tools.find((t) => t.id === toolId);
    const farmer = db.farmers.find((f) => f.id === input.farmer_id);
    if (!tool || !farmer) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Tool or farmer not found' });
    tool.status = 'out';
    tool.current_checkout = {
      id: makeId('co'),
      farmer_id: farmer.id,
      farmer_name: farmer.name,
      village_name: farmer.village.name,
      phone: farmer.phone,
      checked_out_at: nowIso(),
      due_on: input.due_on,
      condition_out: input.condition_out,
      deposit_paise: input.deposit_paise,
      daily_rent_paise: tool.daily_rent_paise,
      late_days: 0,
    };
    db.ledger.unshift({
      id: makeId('ldg'),
      account: 'deposit',
      farmer_id: farmer.id,
      farmer_name: farmer.name,
      amount_paise: input.deposit_paise,
      ref_type: 'deposit',
      ref_id: tool.current_checkout.id,
      reason: `Escrow deposit held · ${tool.name} (${tool.code})`,
      reverses_id: null,
      created_at: nowIso(),
    });
    persistDb(db);
    return tool;
  },

  async checkinTool(toolId: string, input: { condition_in: ToolCondition; damage_deduction_paise: number; agreed: boolean }): Promise<ToolOut> {
    if (getApiMode() === 'live') return liveFetch<ToolOut>(`/tools/${toolId}/checkin`, { method: 'POST', body: JSON.stringify(input) });
    const db = loadDb();
    const tool = db.tools.find((t) => t.id === toolId);
    if (!tool || !tool.current_checkout) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Active checkout not found' });
    const co = tool.current_checkout;
    const refund = Math.max(0, co.deposit_paise - input.damage_deduction_paise);
    db.ledger.unshift({
      id: makeId('ldg'),
      account: 'refund',
      farmer_id: co.farmer_id,
      farmer_name: co.farmer_name,
      amount_paise: -refund,
      ref_type: 'refund',
      ref_id: co.id,
      reason: `Deposit refunded on ${tool.code} return${input.damage_deduction_paise ? ` (damage deduction ₹${(input.damage_deduction_paise / 100).toFixed(0)})` : ''}`,
      reverses_id: null,
      created_at: nowIso(),
    });
    tool.status = input.condition_in === 'damaged' ? 'damaged' : 'available';
    tool.current_checkout = null;
    persistDb(db);
    return tool;
  },

  // === FLEET, TICKETS, PARTS ===
  async getFleetData(): Promise<{ fleet: FleetItemOut[]; tickets: TicketOut[]; parts: PartOut[]; fuel: FuelRecord[] }> {
    if (getApiMode() === 'live') {
      const [fl, tk, pt, fu] = await Promise.all([
        liveFetch<Page<FleetItemOut>>('/fleet'),
        liveFetch<Page<TicketOut>>('/tickets'),
        liveFetch<Page<PartOut>>('/parts'),
        liveFetch<Page<FuelRecord>>('/fuel'),
      ]);
      return { fleet: fl.items, tickets: tk.items, parts: pt.items, fuel: fu.items };
    }
    await delay(50);
    const db = loadDb();
    return { fleet: db.fleet, tickets: db.tickets, parts: db.parts, fuel: db.fuel };
  },

  async createTicket(input: { resource_id: string; kind: TicketKind; reason: string; location: string }): Promise<TicketOut> {
    if (getApiMode() === 'live') return liveFetch<TicketOut>('/tickets', { method: 'POST', body: JSON.stringify(input) });
    const db = loadDb();
    const res = db.resources.find((r) => r.id === input.resource_id);
    if (!res) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Machine not found' });
    const tkt: TicketOut = {
      id: makeId('tkt'),
      ref: `TKT-${110 + db.tickets.length}`,
      resource: { id: res.id, code: res.code, kind: res.kind, name: res.name, status: input.kind === 'breakdown' ? 'down' : res.status },
      kind: input.kind,
      state: 'open',
      reason: input.reason,
      photo_url: null,
      location: input.location,
      labour_paise: 0,
      parts: [],
      notes: '',
      opened_at: nowIso(),
      resolved_at: null,
      released_at: null,
      impact: { affected_bookings: 0, booking_refs: [], farmers_notified: false },
    };
    if (input.kind === 'breakdown') {
      res.status = 'down';
      const fi = db.fleet.find((f) => f.resource.id === res.id);
      if (fi) {
        fi.blocked = true;
        fi.open_ticket_id = tkt.id;
        fi.resource.status = 'down';
      }
    }
    db.tickets.unshift(tkt);
    persistDb(db);
    return tkt;
  },

  async releaseTicket(ticketId: string): Promise<TicketOut> {
    if (getApiMode() === 'live') return liveFetch<TicketOut>(`/tickets/${ticketId}/release`, { method: 'POST', body: JSON.stringify({}) });
    const db = loadDb();
    const t = db.tickets.find((x) => x.id === ticketId);
    if (!t) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Ticket not found' });
    t.state = 'released';
    t.resolved_at = nowIso();
    t.released_at = nowIso();
    const res = db.resources.find((r) => r.id === t.resource.id);
    if (res) res.status = 'active';
    const fi = db.fleet.find((f) => f.resource.id === t.resource.id);
    if (fi) {
      fi.blocked = false;
      fi.open_ticket_id = null;
      fi.service_status = 'ok';
      fi.hours_overdue = 0;
      fi.days_overdue = 0;
      fi.resource.status = 'active';
    }
    db.feed.unshift({ id: makeId('fd'), actor: 'Suresh Mistri', message: `Released ${t.resource.code} back to active fleet (${t.ref})`, category: 'fleet', at: nowIso() });
    persistDb(db);
    return t;
  },

  async notifyTicketFarmers(ticketId: string): Promise<TicketOut> {
    if (getApiMode() === 'live') return liveFetch<TicketOut>(`/tickets/${ticketId}/notify-farmers`, { method: 'POST', body: JSON.stringify({}) });
    const db = loadDb();
    const t = db.tickets.find((x) => x.id === ticketId);
    if (!t) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Ticket not found' });
    t.impact.farmers_notified = true;
    db.feed.unshift({ id: makeId('fd'), actor: 'Vikram Joshi', message: `Sent Hindi delay notices to farmers affected by ${t.ref}`, category: 'whatsapp', at: nowIso() });
    persistDb(db);
    return t;
  },

  async movePartStock(partId: string, delta: number): Promise<PartOut> {
    if (getApiMode() === 'live') return liveFetch<PartOut>(`/parts/${partId}/movements`, { method: 'POST', body: JSON.stringify({ delta }) });
    const db = loadDb();
    const p = db.parts.find((x) => x.id === partId);
    if (!p) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Part not found' });
    p.qty_in_stock = Math.max(0, p.qty_in_stock + delta);
    p.below_reorder = p.qty_in_stock <= p.reorder_level;
    persistDb(db);
    return p;
  },

  // === KHATA, PAYMENTS, LEDGER ===
  async getKhataData(): Promise<{ rows: KhataRowOut[]; invoices: InvoiceOut[]; payments: PaymentOut[]; ledger: LedgerEntryOut[]; deposits_held_paise: number }> {
    if (getApiMode() === 'live') {
      const [kh, inv, pay, ldg] = await Promise.all([
        liveFetch<Page<KhataRowOut>>('/khata'),
        liveFetch<Page<InvoiceOut>>('/invoices'),
        liveFetch<Page<PaymentOut>>('/payments'),
        liveFetch<Page<LedgerEntryOut>>('/ledger'),
      ]);
      return { rows: kh.items, invoices: inv.items, payments: pay.items, ledger: ldg.items, deposits_held_paise: 0 };
    }
    await delay(50);
    const db = loadDb();
    const deposits = db.tools.reduce((s, t) => s + (t.current_checkout?.deposit_paise ?? 0), 0);
    return { rows: buildKhataRows(db), invoices: db.invoices, payments: db.payments, ledger: db.ledger, deposits_held_paise: deposits };
  },

  async recordPayment(input: { farmer_id: string; method: PaymentMethod; amount_paise: number; upi_ref?: string; note?: string }): Promise<PaymentOut> {
    if (getApiMode() === 'live') {
      return liveFetch<PaymentOut>('/payments', { method: 'POST', body: JSON.stringify(input) });
    }
    const db = loadDb();
    const farmer = db.farmers.find((f) => f.id === input.farmer_id);
    if (!farmer) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Farmer not found' });
    let rem = input.amount_paise;
    const allocations: { invoice_number: string; amount_paise: number }[] = [];
    for (const inv of db.invoices.filter((i) => i.farmer.id === farmer.id && i.state === 'posted' && i.balance_paise > 0)) {
      if (rem <= 0) break;
      const take = Math.min(rem, inv.balance_paise);
      inv.paid_paise += take;
      inv.balance_paise -= take;
      rem -= take;
      allocations.push({ invoice_number: inv.number, amount_paise: take });
    }
    farmer.balance_paise = Math.max(0, farmer.balance_paise - input.amount_paise);
    farmer.total_collected_paise += input.amount_paise;
    const pay: PaymentOut = {
      id: makeId('pay'),
      farmer: { id: farmer.id, name: farmer.name, name_hi: farmer.name_hi, phone: farmer.phone, village_name: farmer.village.name },
      method: input.method,
      amount_paise: input.amount_paise,
      upi_ref: input.method === 'upi' ? (input.upi_ref || `UTR${Date.now().toString().slice(-10)}`) : null,
      verified: true,
      received_at: nowIso(),
      allocations,
      unallocated_paise: rem,
      balance_after_paise: farmer.balance_paise,
      note: input.note,
    };
    db.payments.unshift(pay);
    db.ledger.unshift({
      id: makeId('ldg'),
      account: input.method,
      farmer_id: farmer.id,
      farmer_name: farmer.name,
      amount_paise: input.amount_paise,
      ref_type: 'payment',
      ref_id: pay.id,
      reason: `${input.method.toUpperCase()} payment${pay.upi_ref ? ` · ${pay.upi_ref}` : ''}${input.note ? ` · ${input.note}` : ''}`,
      reverses_id: null,
      created_at: nowIso(),
    });
    db.feed.unshift({ id: makeId('fd'), actor: 'Vikram Joshi', message: `Recorded ${input.method.toUpperCase()} payment ₹${(input.amount_paise / 100).toLocaleString('en-IN')} from ${farmer.name}`, category: 'payment', at: nowIso() });
    persistDb(db);
    return pay;
  },

  async reverseLedgerEntry(entryId: string, reason: string): Promise<LedgerEntryOut> {
    if (getApiMode() === 'live') return liveFetch<LedgerEntryOut>('/ledger/reversal', { method: 'POST', body: JSON.stringify({ entry_id: entryId, reason }) });
    if (!reason.trim()) throw new ApiError(422, { code: 'REASON_REQUIRED', message: 'Reversal reason is required.' });
    const db = loadDb();
    const orig = db.ledger.find((e) => e.id === entryId);
    if (!orig) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Ledger entry not found' });
    const rev: LedgerEntryOut = {
      id: makeId('ldg'),
      account: orig.account,
      farmer_id: orig.farmer_id,
      farmer_name: orig.farmer_name,
      amount_paise: -orig.amount_paise,
      ref_type: 'reversal',
      ref_id: orig.ref_id,
      reason: `REVERSAL: ${reason}`,
      reverses_id: orig.id,
      created_at: nowIso(),
    };
    db.ledger.unshift(rev);
    persistDb(db);
    return rev;
  },

  async sendReminder(farmerId: string): Promise<void> {
    const db = loadDb();
    const f = db.farmers.find((x) => x.id === farmerId);
    if (!f) return;
    db.messages.unshift({
      id: makeId('msg'),
      farmer_id: farmerId,
      direction: 'out',
      channel: 'whatsapp_text',
      template_key: 'due_reminder',
      body: `नमस्ते ${f.name_hi ?? f.name}, आपका बकाया खाता ₹${(f.balance_paise / 100).toLocaleString('en-IN')} है। कृपया UPI या नकद भुगतान करें।`,
      at: nowIso(),
      status: 'sent',
    });
    persistDb(db);
  },

  // === ANALYTICS, PAYROLL, LOANS, SUBSIDIES ===
  async getAnalyticsData(): Promise<{
    fleet: FleetItemOut[];
    khata: KhataRowOut[];
    payroll: PayrollRowOut[];
    loans: LoanOut[];
    subsidies: SubsidyClaimOut[];
    ledger: LedgerEntryOut[];
  }> {
    await delay(50);
    const db = loadDb();
    return {
      fleet: db.fleet,
      khata: buildKhataRows(db),
      payroll: db.payroll,
      loans: db.loans,
      subsidies: db.subsidies,
      ledger: db.ledger,
    };
  },

  // === SETTINGS ===
  async getSettingsBundle(): Promise<{
    settings: SettingsOut;
    services: ServiceOut[];
    tariffs: TariffOut[];
    districtUnits: DistrictUnitOut[];
    users: UserOut[];
    templates: TemplateOut[];
    integrations: IntegrationStatusItem[];
    villages: VillageOut[];
  }> {
    if (getApiMode() === 'live') {
      const [settings, services, tariffs, districtUnits, users, templates, integrations, villages] = await Promise.all([
        liveFetch<SettingsOut>('/settings'),
        liveFetch<Page<ServiceOut>>('/services'),
        liveFetch<Page<TariffOut>>('/tariffs'),
        liveFetch<Page<DistrictUnitOut>>('/district-units'),
        liveFetch<Page<UserOut>>('/users'),
        liveFetch<Page<TemplateOut>>('/templates'),
        liveFetch<{ items: IntegrationStatusItem[] }>('/integrations/status'),
        liveFetch<Page<VillageOut>>('/villages'),
      ]);
      return { settings, services: services.items, tariffs: tariffs.items, districtUnits: districtUnits.items, users: users.items, templates: templates.items, integrations: integrations.items, villages: villages.items };
    }
    const db = loadDb();
    return { settings: db.settings, services: db.services, tariffs: db.tariffs, districtUnits: db.districtUnits, users: db.users, templates: db.templates, integrations: db.integrations, villages: db.villages };
  },

  async patchSettings(patch: Partial<SettingsOut>): Promise<SettingsOut> {
    if (getApiMode() === 'live') return liveFetch<SettingsOut>('/settings', { method: 'PATCH', body: JSON.stringify(patch) });
    const db = loadDb();
    db.settings = { ...db.settings, ...patch };
    persistDb(db);
    return db.settings;
  },

  async patchServiceRate(code: ServiceCode, ratePaise: number, setupMinutes: number): Promise<ServiceOut> {
    if (getApiMode() === 'live') return liveFetch<ServiceOut>(`/services/${code}`, { method: 'PATCH', body: JSON.stringify({ rate_paise: ratePaise, setup_minutes: setupMinutes }) });
    const db = loadDb();
    const s = db.services.find((x) => x.code === code)!;
    s.rate_paise = ratePaise;
    s.setup_minutes = setupMinutes;
    persistDb(db);
    return s;
  },

  async upsertDistrictUnit(input: { district: string; unit: LandUnit; acres_per_unit: string }): Promise<DistrictUnitOut> {
    if (getApiMode() === 'live') return liveFetch<DistrictUnitOut>('/district-units', { method: 'PUT', body: JSON.stringify(input) });
    const db = loadDb();
    const existing = db.districtUnits.find((d) => d.district.toLowerCase() === input.district.toLowerCase() && d.unit === input.unit);
    if (existing) {
      existing.acres_per_unit = input.acres_per_unit;
      persistDb(db);
      return existing;
    }
    const created: DistrictUnitOut = { id: makeId('du'), ...input };
    db.districtUnits.push(created);
    persistDb(db);
    return created;
  },

  async addUser(input: { name: string; phone: string; email: string; role: Role }): Promise<UserOut> {
    if (getApiMode() === 'live') return liveFetch<UserOut>('/users', { method: 'POST', body: JSON.stringify(input) });
    const db = loadDb();
    const u: UserOut = { id: makeId('usr'), name: input.name, phone: input.phone, email: input.email || null, role: input.role, resource_id: null, language: input.role === 'operator' ? 'hi' : 'en', active: true };
    db.users.push(u);
    persistDb(db);
    return u;
  },

  // === OPERATOR PWA ===
  async operatorAction(jobId: string, step: 'start_travel' | 'arrive' | 'start_work' | 'end_work', meta?: { meter?: string; acres?: string }): Promise<JobOut> {
    const db = loadDb();
    const job = db.jobs.find((j) => j.id === jobId);
    if (!job) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Job not found' });
    if (step === 'start_travel') {
      job.state = 'travelling';
      job.booking_state = 'dispatched';
      job.travel_started_at = nowIso();
    } else if (step === 'arrive') {
      job.state = 'arrived';
      job.arrived_at = nowIso();
    } else if (step === 'start_work') {
      job.state = 'working';
      job.booking_state = 'in_progress';
      job.started_at = nowIso();
      if (meta?.meter) job.meter_start = meta.meter;
    } else if (step === 'end_work') {
      job.state = 'work_ended';
      job.ended_at = nowIso();
      if (meta?.meter) job.meter_end = meta.meter;
      if (meta?.acres) job.acres_done = meta.acres;
    }
    job.timeline.push({ type: step, label: `Operator marked: ${step.replace('_', ' ')}${meta?.meter ? ` (${meta.meter} hrs)` : ''}`, at: nowIso(), actor: job.operator.name });
    persistDb(db);
    return job;
  },

  async operatorConfirm(jobId: string, method: 'otp' | 'tap_photo' | 'refused', note?: string): Promise<JobOut> {
    const db = loadDb();
    const job = db.jobs.find((j) => j.id === jobId);
    if (!job) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Job not found' });
    job.confirm_method = method;
    if (method === 'refused') {
      job.state = 'disputed';
      job.booking_state = 'disputed';
      db.disputes.unshift({
        id: makeId('dsp'),
        farmer_id: job.farmer_id,
        farmer_name: job.farmer_name,
        job_id: job.id,
        booking_ref: job.booking_ref,
        checkout_id: null,
        invoice_id: null,
        reason: note || 'Farmer refused sign-off on site',
        state: 'open',
        resolution: null,
        created_at: nowIso(),
        resolved_at: null,
      });
    } else {
      job.state = 'verified';
      job.booking_state = 'verified';
      job.farmer_confirmed_at = nowIso();
      job.otp_status = method === 'otp' ? 'verified' : 'fallback_photo';
    }
    job.timeline.push({ type: 'confirm', label: `Farmer sign-off: ${method}`, at: nowIso(), actor: job.farmer_name });
    persistDb(db);
    return job;
  },

  async syncOperatorDrafts(drafts: OperatorSyncDraft[]): Promise<OperatorSyncDraft[]> {
    if (getApiMode() === 'live') {
      await liveFetch('/op/sync', { method: 'POST', body: JSON.stringify({ drafts }) });
    }
    await delay(250);
    return drafts.map((d) => ({ ...d, status: 'applied' }));
  },

  // === PUBLIC PAGES ===
  async getPublicBill(token: string): Promise<PublicBillOut> {
    if (getApiMode() === 'live') return liveFetch<PublicBillOut>(`/p/bill/${token}`);
    const db = loadDb();
    const inv = db.invoices.find((i) => i.bill_token === token) ?? db.invoices[0];
    const pays = db.payments
      .filter((p) => p.farmer.id === inv.farmer.id)
      .slice(0, 3)
      .map((p) => ({ method: p.method, amount_paise: p.amount_paise, received_at: p.received_at, upi_ref: p.upi_ref }));
    const masked = inv.farmer.phone.replace(/(\+91\d{2})\d{5}(\d{3})/, '$1•••••$2');
    const rupees = (inv.balance_paise / 100).toFixed(2);
    return {
      token,
      farmer_name: inv.farmer.name_hi ? `${inv.farmer.name} (${inv.farmer.name_hi})` : inv.farmer.name,
      village: inv.farmer.village_name,
      phone_masked: masked,
      invoice_number: inv.number,
      issued_at: inv.issued_at,
      lines: inv.lines,
      payments: pays,
      total_paise: inv.total_paise,
      paid_paise: inv.paid_paise,
      balance_paise: inv.balance_paise,
      tax_note_hi: 'कृषि मशीन किराए पर कोई GST लागू नहीं (No GST applicable)',
      upi_id: db.settings.upi_id,
      upi_qr_payload: `upi://pay?pa=${db.settings.upi_id}&pn=Dharti+Agri+Rentals&am=${rupees}&cu=INR&tn=${inv.number}`,
      generated_at: nowIso(),
    };
  },

  async getPublicQueue(service: ServiceCode = 'seed_drill'): Promise<PublicQueueOut> {
    if (getApiMode() === 'live') return liveFetch<PublicQueueOut>(`/p/queue/rabi-sd-2026`);
    const db = loadDb();
    const q = buildQueue(db, service);
    return {
      token: 'rabi-sd-2026',
      service_code: service,
      service_hi: service === 'seed_drill' ? 'सीड ड्रिल (बुवाई)' : service === 'rotavator' ? 'ट्रैक्टर + रोटावेटर' : 'कंबाइन हार्वेस्टर',
      surge_note: db.settings.surge.trigger_note,
      items: q.items.map((it) => ({
        position: it.position,
        farmer_masked: `${it.farmer_name.split(' ')[0]} ${it.farmer_name.split(' ')[1]?.[0] ?? ''}.`,
        village_hi: it.village_name_hi || it.village_name,
        acres: it.acres,
        eta_label: it.position <= 2 ? 'Today evening' : 'Tomorrow morning',
      })),
      updated_at: nowIso(),
    };
  },

  async getResources(): Promise<ResourceOut[]> {
    if (getApiMode() === 'live') return (await liveFetch<Page<ResourceOut>>('/resources')).items;
    return loadDb().resources;
  },

  async getVillages(): Promise<VillageOut[]> {
    if (getApiMode() === 'live') return (await liveFetch<Page<VillageOut>>('/villages')).items;
    return loadDb().villages;
  },
};
