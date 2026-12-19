import { makeIdempotencyKey } from './format.ts';
import type {
  AnalyticsResponse,
  ApiError,
  AuthUser,
  BoardResponse,
  DecisionItem,
  Farmer,
  FleetAsset,
  FuelLog,
  HubSettings,
  InboxRequest,
  JobRecord,
  JobState,
  KhataResponse,
  MaintenanceTicket,
  PartItem,
  PaymentMethod,
  QueueItem,
  QueueOverrideReason,
  ServiceType,
  SmallTool,
  SSEEventPayload,
  TodayResponse,
} from '../types/api.ts';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '');

const TOKEN_KEY = 'dharti_access_token';
const REFRESH_KEY = 'dharti_refresh_token';

export class DhartiApiError extends Error {
  code: string;
  status: number;
  details?: Record<string, unknown>;

  constructor(status: number, body: ApiError) {
    super(body.message || `Request failed (${status})`);
    this.status = status;
    this.code = body.code || 'INTERNAL';
    this.details = body.details;
  }
}

export function getAccessToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setTokens(access: string, refresh: string) {
  try {
    localStorage.setItem(TOKEN_KEY, access);
    localStorage.setItem(REFRESH_KEY, refresh);
  } catch {
    // ignore storage errors
  }
}

export function clearTokens() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
  } catch {
    // ignore
  }
}

async function rawRequest<T>(
  path: string,
  options: RequestInit & { idempotent?: boolean; _retried?: boolean } = {}
): Promise<T> {
  const token = getAccessToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const method = (options.method || 'GET').toUpperCase();
  if (options.idempotent || (method !== 'GET' && method !== 'HEAD')) {
    if (!headers['Idempotency-Key']) {
      headers['Idempotency-Key'] = makeIdempotencyKey();
    }
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && !options._retried && path !== '/auth/login' && path !== '/auth/refresh') {
    const refresh = localStorage.getItem(REFRESH_KEY);
    if (refresh) {
      const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refresh }),
      });
      if (refreshRes.ok) {
        const data = (await refreshRes.json()) as { access_token: string; refresh_token?: string };
        setTokens(data.access_token, data.refresh_token || refresh);
        return rawRequest<T>(path, { ...options, _retried: true });
      }
    }
  }

  if (!res.ok) {
    let errBody: ApiError = { code: 'INTERNAL', message: res.statusText || 'Request failed' };
    try {
      const parsed = (await res.json()) as Partial<ApiError>;
      errBody = {
        code: parsed.code || 'INTERNAL',
        message: parsed.message || res.statusText || 'Request failed',
        details: parsed.details,
      };
    } catch {
      // keep default
    }
    throw new DhartiApiError(res.status, errBody);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  // Auth
  async login(email: string, password: string): Promise<{ access_token: string; refresh_token: string; user: AuthUser }> {
    const res = await rawRequest<{ access_token: string; refresh_token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setTokens(res.access_token, res.refresh_token);
    return res;
  },

  async operatorLogin(phone: string, pin: string): Promise<{ access_token: string; refresh_token: string; user: AuthUser }> {
    const res = await rawRequest<{ access_token: string; refresh_token: string; user: AuthUser }>('/auth/operator-login', {
      method: 'POST',
      body: JSON.stringify({ phone, pin }),
    });
    setTokens(res.access_token, res.refresh_token);
    return res;
  },

  me(): Promise<AuthUser> {
    return rawRequest<AuthUser>('/me');
  },

  // Today (home)
  getToday(): Promise<TodayResponse> {
    return rawRequest<TodayResponse>('/today');
  },

  resolveDecision(
    id: string,
    choice: 'primary' | 'secondary',
    reason?: string
  ): Promise<{ decision: DecisionItem; today: TodayResponse }> {
    return rawRequest(`/today/decisions/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ choice, reason }),
    });
  },

  // Inbox & requests
  getInbox(filter?: string, q?: string): Promise<{ items: InboxRequest[]; new_count: number; voice_count: number; missed_count: number }> {
    const params = new URLSearchParams();
    if (filter) params.set('filter', filter);
    if (q) params.set('q', q);
    const qs = params.toString();
    return rawRequest(`/inbox${qs ? `?${qs}` : ''}`);
  },

  createRequest(payload: {
    farmer_name: string;
    phone: string;
    village: string;
    service: ServiceType;
    area_bigha?: string;
    area_acres?: string;
    crop?: string;
    note?: string;
    source?: 'walk_in' | 'whatsapp_text' | 'whatsapp_voice' | 'missed_call';
  }): Promise<InboxRequest> {
    return rawRequest('/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  patchRequest(
    id: string,
    patch: Partial<Pick<InboxRequest, 'field_name' | 'area_acres' | 'area_bigha' | 'crop' | 'service' | 'preferred_date_label' | 'note'>>
  ): Promise<InboxRequest> {
    return rawRequest(`/requests/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  askFarmer(id: string, message: string): Promise<InboxRequest> {
    return rawRequest(`/requests/${id}/ask-farmer`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  },

  rejectRequest(id: string, reason: string): Promise<InboxRequest> {
    return rawRequest(`/requests/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  duplicateRequest(id: string): Promise<InboxRequest> {
    return rawRequest(`/requests/${id}/duplicate`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  simulateMissedCall(phone?: string): Promise<InboxRequest> {
    return rawRequest('/intake/simulate-missed-call', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  },

  // Slot picker & Bookings
  getSlots(requestId: string): Promise<{ request_id: string; slots: InboxRequest['slots'] }> {
    return rawRequest(`/requests/${requestId}/slots`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  createBooking(payload: {
    request_id?: string;
    farmer_id?: string;
    slot?: { id: string; start?: string; resource_ids?: string[] };
    on_conflict?: 'waitlist' | 'error';
  }): Promise<{ ref: string; state: string; queue_position?: number }> {
    return rawRequest('/bookings', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  patchBooking(
    id: string,
    payload: { to_state: string; reason?: string; start_hour?: number; resource_id?: string }
  ): Promise<{ id: string; state: string }> {
    return rawRequest(`/bookings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  // Schedule Board
  getBoard(): Promise<BoardResponse> {
    return rawRequest<BoardResponse>('/board');
  },

  addOperatorLeave(operatorCode: string, reason: string): Promise<BoardResponse> {
    return rawRequest(`/operators/${operatorCode}/leave`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  // Queue & Surge
  getQueue(service?: ServiceType): Promise<{
    items: QueueItem[];
    counts: Record<string, number>;
    surge_enabled: boolean;
    surge_note: string;
  }> {
    return rawRequest(`/queue${service ? `?service=${service}` : ''}`);
  },

  overrideQueue(payload: {
    item_id: string;
    to_position: number;
    reason_code: QueueOverrideReason;
    note: string;
  }): Promise<QueueItem> {
    return rawRequest('/queue/override', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  offerQueueItem(id: string): Promise<QueueItem> {
    return rawRequest(`/queue/${id}/offer`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  offerAllQueue(service: ServiceType): Promise<{ offered_count: number }> {
    return rawRequest('/queue/offer-all', {
      method: 'POST',
      body: JSON.stringify({ service }),
    });
  },

  toggleSurge(enabled: boolean, trigger_note: string): Promise<{ enabled: boolean; trigger_note: string }> {
    return rawRequest('/settings/surge', {
      method: 'PUT',
      body: JSON.stringify({ enabled, trigger_note }),
    });
  },

  // Farmers CRM
  getFarmers(q?: string, village?: string, filter?: string): Promise<{ items: Farmer[]; total_registered: number; villages: string[] }> {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (village && village !== 'All 40 Villages') params.set('village', village);
    if (filter && filter !== 'All Farmers') params.set('filter', filter);
    const qs = params.toString();
    return rawRequest(`/farmers${qs ? `?${qs}` : ''}`);
  },

  createFarmer(payload: {
    name: string;
    hindi_name?: string;
    phone: string;
    village: string;
    language?: string;
    group_badge?: string;
  }): Promise<Farmer> {
    return rawRequest('/farmers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  addField(
    farmerId: string,
    payload: { name: string; area_bigha: string; crops: string; landmark: string }
  ): Promise<Farmer> {
    return rawRequest(`/farmers/${farmerId}/fields`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateField(
    fieldId: string,
    payload: { name: string; area_bigha: string; crops: string; landmark: string }
  ): Promise<Farmer> {
    return rawRequest(`/fields/${fieldId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  shareFarmerStatement(farmerId: string): Promise<{ ok: boolean; channel: string; message: string }> {
    return rawRequest(`/share`, {
      method: 'POST',
      body: JSON.stringify({ kind: 'farmer_statement', entity_id: farmerId, channel: 'whatsapp' }),
    });
  },

  // Jobs
  getJobs(filters?: { service?: string; village?: string; operator?: string; q?: string }): Promise<{
    items: JobRecord[];
    fuel: FuelLog[];
    villages: string[];
    operators: string[];
  }> {
    const params = new URLSearchParams();
    if (filters?.service) params.set('service', filters.service);
    if (filters?.village) params.set('village', filters.village);
    if (filters?.operator) params.set('operator', filters.operator);
    if (filters?.q) params.set('q', filters.q);
    const qs = params.toString();
    return rawRequest(`/jobs${qs ? `?${qs}` : ''}`);
  },

  createJob(payload: {
    farmer_name: string;
    village: string;
    service: ServiceType;
    area_acres: string;
    resource_label: string;
    operator_label: string;
    estimated_paise: number;
  }): Promise<JobRecord> {
    return rawRequest('/jobs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  transitionJob(id: string, to_state: JobState, note?: string): Promise<JobRecord> {
    return rawRequest(`/jobs/${id}/transition`, {
      method: 'POST',
      body: JSON.stringify({ to_state, note }),
    });
  },

  logFuel(payload: {
    machine_code: string;
    operator_name: string;
    liters: number;
    cost_paise: number;
    meter_reading: string;
  }): Promise<FuelLog> {
    return rawRequest('/fuel', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Fleet, Maintenance, Parts & Tools
  getFleet(): Promise<{
    assets: FleetAsset[];
    tickets: MaintenanceTicket[];
    parts: PartItem[];
    tools: SmallTool[];
    fuel: FuelLog[];
    total_assets: number;
  }> {
    return rawRequest('/fleet');
  },

  createTicket(payload: {
    machine_code: string;
    issue: string;
    mechanic: string;
    cost_estimate_paise: number;
    allocated_parts?: string;
  }): Promise<MaintenanceTicket> {
    return rawRequest('/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  releaseTicket(id: string): Promise<MaintenanceTicket> {
    return rawRequest(`/tickets/${id}/release`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  adjustPartStock(id: string, delta: number, reason: string): Promise<PartItem> {
    return rawRequest(`/parts/${id}/movements`, {
      method: 'POST',
      body: JSON.stringify({ delta, reason }),
    });
  },

  returnTool(id: string): Promise<SmallTool> {
    return rawRequest(`/tools/${id}/checkin`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  // Khata & Payments
  getKhata(filters?: { village?: string; ageing?: string; q?: string }): Promise<KhataResponse> {
    const params = new URLSearchParams();
    if (filters?.village) params.set('village', filters.village);
    if (filters?.ageing) params.set('ageing', filters.ageing);
    if (filters?.q) params.set('q', filters.q);
    const qs = params.toString();
    return rawRequest(`/khata${qs ? `?${qs}` : ''}`);
  },

  recordPayment(payload: {
    farmer_id: string;
    amount_paise: number;
    method: PaymentMethod;
    reference?: string;
    note?: string;
  }): Promise<{ khata: KhataResponse; receipt_ref: string }> {
    return rawRequest('/payments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  reverseLedgerEntry(entryId: string, reason: string): Promise<KhataResponse> {
    return rawRequest('/ledger/reversal', {
      method: 'POST',
      body: JSON.stringify({ entry_id: entryId, reason }),
    });
  },

  sendBulkReminders(village?: string): Promise<{ sent_count: number; message: string }> {
    return rawRequest('/reminders/bulk', {
      method: 'POST',
      body: JSON.stringify({ village }),
    });
  },

  // Analytics
  getAnalytics(filters?: { season?: string; village?: string; machine?: string }): Promise<AnalyticsResponse> {
    const params = new URLSearchParams();
    if (filters?.season) params.set('season', filters.season);
    if (filters?.village) params.set('village', filters.village);
    if (filters?.machine) params.set('machine', filters.machine);
    const qs = params.toString();
    return rawRequest(`/analytics/summary${qs ? `?${qs}` : ''}`);
  },

  // Settings
  getSettings(): Promise<HubSettings> {
    return rawRequest<HubSettings>('/settings');
  },

  updateSettings(patch: Partial<HubSettings>): Promise<HubSettings> {
    return rawRequest<HubSettings>('/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  // CSV export helper (blob download without window.open)
  async downloadCsv(view: 'jobs' | 'analytics' | 'khata' | 'pre-season'): Promise<void> {
    const token = getAccessToken();
    const res = await fetch(`${API_BASE}/exports/${view}.csv`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('Export failed');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dharti-${view}-2026-12-19.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  // SSE subscription
  subscribeStream(
    channels: string[],
    onEvent: (event: SSEEventPayload) => void
  ): () => void {
    const token = getAccessToken() || '';
    const params = new URLSearchParams();
    channels.forEach((c) => params.append('channels', c));
    if (token) params.set('access_token', token);

    const es = new EventSource(`${API_BASE}/stream?${params.toString()}`);
    channels.forEach((ch) => {
      es.addEventListener(ch, (evt: MessageEvent) => {
        try {
          const parsed = JSON.parse(evt.data) as SSEEventPayload;
          onEvent(parsed);
        } catch {
          // ignore malformed event
        }
      });
    });

    es.onerror = () => {
      // Browser auto-retries SSE every retry ms
    };

    return () => {
      es.close();
    };
  },
};
