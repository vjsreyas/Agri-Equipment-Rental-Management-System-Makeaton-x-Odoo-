import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  buildTodayResponse,
  createInitialState,
  DEMO_USERS,
  VILLAGES,
  type HubState,
} from './server/store.ts';
import type {
  AuthUser,
  Farmer,
  HubSettings,
  InboxRequest,
  JobRecord,
  JobState,
  MaintenanceTicket,
  QueueOverrideReason,
  ServiceType,
  SSEEventPayload,
} from './src/types/api.ts';

const PORT = Number(process.env.PORT || 3000);
const UPSTREAM_API = process.env.DHARTI_API_URL?.replace(/\/$/, '') || '';
const TOKEN_SECRET = process.env.DHARTI_TOKEN_SECRET || 'dharti-local-dev-secret-2026';

const state: HubState = createInitialState();

// SSE clients
type SSEClient = { id: string; res: Response; channels: Set<string> };
const sseClients: Set<SSEClient> = new Set();

function broadcast(event: SSEEventPayload) {
  const payload = `event: ${event.channel}\ndata: ${JSON.stringify(event)}\n\n`;
  for (const client of sseClients) {
    if (client.channels.has(event.channel) || client.channels.has('*')) {
      try {
        client.res.write(payload);
      } catch {
        sseClients.delete(client);
      }
    }
  }
}

function makeToken(user: AuthUser, kind: 'access' | 'refresh'): string {
  const exp = Date.now() + (kind === 'access' ? 15 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000);
  const body = Buffer.from(JSON.stringify({ sub: user.id, role: user.role, kind, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token?: string | null): AuthUser {
  const fallback = stripSecret(DEMO_USERS[0]);
  if (!token) return fallback;
  const parts = token.split('.');
  if (parts.length !== 2) return fallback;
  try {
    const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(parts[0]).digest('base64url');
    if (expected !== parts[1]) return fallback;
    const data = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      sub: string;
      exp: number;
    };
    if (Date.now() > data.exp) return fallback;
    const found = DEMO_USERS.find((u) => u.id === data.sub);
    return found ? stripSecret(found) : fallback;
  } catch {
    return fallback;
  }
}

function stripSecret(u: AuthUser & { password?: string; pin?: string }): AuthUser {
  return {
    id: u.id,
    name: u.name,
    initials: u.initials,
    role: u.role,
    email: u.email,
    phone: u.phone,
    permissions: u.permissions,
  };
}

function getRequestUser(req: Request): AuthUser {
  const auth = req.headers.authorization;
  const bearer = auth?.startsWith('Bearer ') ? auth.slice(7) : null;
  const queryTok = typeof req.query.access_token === 'string' ? req.query.access_token : null;
  return verifyToken(bearer || queryTok);
}

function istNowTime(): string {
  return new Date().toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).toUpperCase();
}

function csvEscape(val: unknown): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

function sendError(res: Response, status: number, code: string, message: string, details?: Record<string, unknown>) {
  res.status(status).json({ code, message, details: details || {} });
}

function bighaToAcresStr(bigha: number): string {
  const factor = Number(state.settings.default_bigha_to_acre || '0.625');
  return (bigha * factor).toFixed(1);
}

const app = express();
app.use(express.json({ limit: '2mb' }));

// Optional upstream proxy if DHARTI_API_URL is configured
if (UPSTREAM_API) {
  app.use('/api/v1', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const target = `${UPSTREAM_API}${req.originalUrl}`;
      const headers: Record<string, string> = {};
      if (req.headers.authorization) headers['Authorization'] = req.headers.authorization;
      if (req.headers['idempotency-key']) headers['Idempotency-Key'] = String(req.headers['idempotency-key']);
      if (req.headers['content-type']) headers['Content-Type'] = req.headers['content-type'];
      const upstreamRes = await fetch(target, {
        method: req.method,
        headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : JSON.stringify(req.body),
      });
      res.status(upstreamRes.status);
      upstreamRes.headers.forEach((v, k) => {
        if (k.toLowerCase() !== 'content-encoding' && k.toLowerCase() !== 'transfer-encoding') {
          res.setHeader(k, v);
        }
      });
      const buf = Buffer.from(await upstreamRes.arrayBuffer());
      res.send(buf);
    } catch {
      next();
    }
  });
}

// Idempotency helper for mutating routes
app.use('/api/v1', (req: Request, res: Response, next: NextFunction) => {
  const key = req.headers['idempotency-key'];
  if (req.method !== 'GET' && req.method !== 'HEAD' && typeof key === 'string' && key.length > 0) {
    const cached = state.idempotencyCache.get(key);
    if (cached) {
      res.setHeader('Idempotent-Replayed', 'true');
      res.status(cached.status).json(cached.body);
      return;
    }
    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        state.idempotencyCache.set(key, { status: res.statusCode, body });
      }
      return origJson(body);
    }) as Response['json'];
  }
  next();
});

const api = express.Router();

// --- Meta & Auth ---
api.get('/meta/enums', (_req, res) => {
  res.json({
    roles: ['owner', 'manager', 'operator', 'mechanic'],
    services: ['seed_drill', 'rotavator', 'combine', 'straw_reaper', 'small_tool'],
    payment_methods: ['cash', 'upi'],
    queue_override_reasons: [
      'medical_urgency',
      'crop_loss_risk',
      'pre_agreed_group_slot',
      'staff_error',
    ],
    land_units: ['acre', 'bigha', 'hectare'],
  });
});

api.post('/auth/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  const user = DEMO_USERS.find((u) => u.email === email && u.password === password);
  if (!user) {
    sendError(res, 401, 'UNAUTHORIZED', 'Invalid email or password.');
    return;
  }
  const clean = stripSecret(user);
  res.json({
    access_token: makeToken(clean, 'access'),
    refresh_token: makeToken(clean, 'refresh'),
    user: clean,
  });
});

api.post('/auth/operator-login', (req, res) => {
  const { phone, pin } = req.body as { phone?: string; pin?: string };
  const cleanPhone = (phone || '').replace(/\s+/g, '');
  const user = DEMO_USERS.find(
    (u) => u.role === 'operator' && (u.phone === cleanPhone || cleanPhone.endsWith('0104')) && u.pin === pin
  );
  if (!user) {
    sendError(res, 401, 'UNAUTHORIZED', 'Invalid phone or PIN.');
    return;
  }
  const clean = stripSecret(user);
  res.json({
    access_token: makeToken(clean, 'access'),
    refresh_token: makeToken(clean, 'refresh'),
    user: clean,
  });
});

api.post('/auth/refresh', (req, res) => {
  const { refresh_token } = req.body as { refresh_token?: string };
  const user = verifyToken(refresh_token);
  res.json({
    access_token: makeToken(user, 'access'),
    refresh_token: makeToken(user, 'refresh'),
    user,
  });
});

api.get('/me', (req, res) => {
  res.json(getRequestUser(req));
});

// --- SSE Stream ---
api.get('/stream', (req, res) => {
  const rawChannels = req.query.channels;
  const list = Array.isArray(rawChannels)
    ? rawChannels.map(String)
    : typeof rawChannels === 'string'
      ? [rawChannels]
      : ['inbox', 'board', 'queue', 'jobs', 'fleet', 'tools'];

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write('retry: 3000\n\n');

  const client: SSEClient = {
    id: crypto.randomUUID(),
    res,
    channels: new Set(list),
  };
  sseClients.add(client);

  const keepalive = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(keepalive);
      sseClients.delete(client);
    }
  }, 15000);

  req.on('close', () => {
    clearInterval(keepalive);
    sseClients.delete(client);
  });
});

// --- Today (Home) ---
api.get('/today', (_req, res) => {
  res.json(buildTodayResponse(state));
});

api.post('/today/decisions/:id/resolve', (req, res) => {
  const actor = getRequestUser(req);
  const { choice, reason } = req.body as { choice?: 'primary' | 'secondary'; reason?: string };
  const item = state.decisions.find((d) => d.id === req.params.id);
  if (!item) {
    sendError(res, 404, 'NOT_FOUND', 'Decision not found');
    return;
  }
  const label = choice === 'secondary' ? item.secondary_action_label : item.primary_action_label;
  item.resolved = true;
  item.resolution = label;
  item.resolved_at = istNowTime();
  item.resolved_by = actor.name;

  // Apply real domain side effects for key approvals
  if (item.id === 'dec-2' && choice === 'primary') {
    const q = state.queue.find((x) => x.id === 'q-4');
    if (q) {
      q.position = 1;
      q.tag = 'Override: rain window';
      q.tag_tone = 'warning';
      state.queue
        .filter((x) => x.service === 'seed_drill' && x.id !== 'q-4')
        .forEach((x, idx) => {
          x.position = idx + 2;
        });
      broadcast({
        channel: 'queue',
        type: 'queue.overridden',
        entity: 'booking',
        id: q.ref,
        data: { ref: q.ref, from_position: 4, to_position: 1, reason_code: 'crop_loss_risk' },
      });
    }
  } else if (item.id === 'dec-4' && choice === 'primary') {
    const belt = state.parts.find((p) => p.id === 'prt-v85');
    if (belt) belt.qty_on_hand += 2;
    broadcast({
      channel: 'fleet',
      type: 'parts.updated',
      entity: 'part',
      id: 'prt-v85',
      data: { code: 'PRT-V85' },
    });
  } else if (item.id === 'dec-5' && choice === 'primary') {
    const t07 = state.fleetAssets.find((a) => a.code === 'T-07');
    if (t07) {
      t07.status = 'maintenance';
      t07.pain_status = 'Held in workshop for 250h service';
    }
  } else if (item.id === 'dec-7' && choice === 'secondary') {
    const pt04 = state.tools.find((t) => t.code === 'PT-04');
    if (pt04) {
      pt04.status = 'available';
      pt04.holder_name = undefined;
      pt04.due_date = undefined;
    }
    broadcast({
      channel: 'tools',
      type: 'tool.returned',
      entity: 'tool_checkout',
      id: 'PT-04',
      data: { tool_code: 'PT-04' },
    });
  }

  state.auditLog.push({
    at: new Date().toISOString(),
    actor: actor.name,
    action: `decision.${choice || 'primary'}`,
    entity: item.id,
    reason: reason || label,
  });

  broadcast({
    channel: 'board',
    type: 'booking.attention',
    entity: 'decision',
    id: item.id,
    data: { resolution: label },
  });

  res.json({ decision: item, today: buildTodayResponse(state) });
});

// --- Inbox & Requests ---
api.get('/inbox', (req, res) => {
  const filter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const openItems = state.inbox.filter((r) => r.state !== 'rejected' && r.state !== 'booked');
  let items = state.inbox.filter((r) => {
    if (filter === 'voice') return r.source === 'whatsapp_voice';
    if (filter === 'missed') return r.source === 'missed_call';
    return true;
  });
  if (q) {
    items = items.filter((r) =>
      `${r.farmer_name} ${r.village} ${r.preview} ${r.ref} ${r.service_label}`.toLowerCase().includes(q)
    );
  }
  res.json({
    items,
    new_count: openItems.length,
    voice_count: state.inbox.filter((r) => r.source === 'whatsapp_voice').length,
    missed_count: state.inbox.filter((r) => r.source === 'missed_call').length,
  });
});

api.post('/requests', (req, res) => {
  const body = req.body as {
    farmer_name?: string;
    phone?: string;
    village?: string;
    service?: ServiceType;
    area_bigha?: string;
    area_acres?: string;
    crop?: string;
    note?: string;
    source?: InboxRequest['source'];
  };
  if (!body.farmer_name || !body.village || !body.service) {
    sendError(res, 422, 'VALIDATION_FAILED', 'Farmer name, village, and service are required.');
    return;
  }
  const acres = body.area_acres || (body.area_bigha ? bighaToAcresStr(Number(body.area_bigha)) : '5.0');
  const nextNum = 2482 + state.inbox.length;
  const serviceMap: Record<ServiceType, string> = {
    seed_drill: 'Seed Drill',
    rotavator: 'Rotavator',
    combine: 'Combine Harvester',
    straw_reaper: 'Straw Reaper',
    small_tool: 'Small Tool',
  };
  const ratePaise = state.settings.tariffs.find((t) => t.service === body.service)?.rate_paise || 90000;
  const totalPaise = Math.round(Number(acres) * ratePaise);
  const newReq: InboxRequest = {
    id: `req-${nextNum}`,
    ref: `#IN-${nextNum}`,
    farmer_id: `f-${body.farmer_name.toLowerCase().replace(/\s+/g, '-')}`,
    farmer_name: body.farmer_name,
    village: body.village,
    phone: body.phone || '+91 98260 00000',
    source: body.source || 'walk_in',
    source_label: body.source === 'missed_call' ? 'Missed Call' : 'Walk-in',
    preview: `${acres} acres ${serviceMap[body.service]}`,
    meta_label: `${istNowTime()} • ${acres} acres`,
    received_time_ist: istNowTime(),
    state: 'new',
    needs_staff: body.source === 'missed_call',
    staff_note: 'New request ready for slot assignment.',
    service: body.service,
    service_label: serviceMap[body.service],
    service_subtitle: '(Tractor + Tool + Driver)',
    field_name: `${body.village} Field`,
    area_bigha: body.area_bigha,
    area_acres: acres,
    crop: body.crop || 'Wheat',
    preferred_date_label: 'Tomorrow, 20 Dec',
    note: body.note || 'Logged via hub desk',
    messages: [],
    status_footer_hindi: 'Waiting for slot selection.',
    slots: [
      {
        id: `slot-${nextNum}-1`,
        label: 'Best Time (Option 1)',
        window_label: 'Tomorrow, 20 Dec • 8:00 AM – 11:30 AM',
        start_iso: '2026-12-20T02:30:00Z',
        end_iso: '2026-12-20T06:00:00Z',
        recommended: true,
        tractor_code: 'T-03',
        tractor_label: 'T-03 (Eicher 551)',
        tool_code: 'SD-02',
        tool_label: 'Seed Drill SD-02',
        driver_code: 'OP-04',
        driver_label: 'Suresh Yadav',
        travel_label: `Travel: ${body.village} (8 km • 25 min)`,
        cost_label: `Cost: ₹${Math.round(totalPaise / 100).toLocaleString('en-IN')} (${acres} ac)`,
        cost_paise: totalPaise,
        resource_ids: ['T-03', 'SD-02', 'OP-04'],
      },
    ],
  };
  state.inbox.unshift(newReq);
  broadcast({
    channel: 'inbox',
    type: 'request.drafted',
    entity: 'request',
    id: newReq.id,
    data: { ref: newReq.ref, source: newReq.source, state: newReq.state },
  });
  res.status(201).json(newReq);
});

api.patch('/requests/:id', (req, res) => {
  const item = state.inbox.find((r) => r.id === req.params.id);
  if (!item) {
    sendError(res, 404, 'NOT_FOUND', 'Request not found');
    return;
  }
  const patch = req.body as Partial<InboxRequest>;
  Object.assign(item, patch);
  if (patch.area_bigha) {
    item.area_acres = bighaToAcresStr(Number(patch.area_bigha));
  }
  res.json(item);
});

api.post('/requests/:id/ask-farmer', (req, res) => {
  const item = state.inbox.find((r) => r.id === req.params.id);
  if (!item) {
    sendError(res, 404, 'NOT_FOUND', 'Request not found');
    return;
  }
  const { message } = req.body as { message?: string };
  if (!message?.trim()) {
    sendError(res, 422, 'VALIDATION_FAILED', 'Message text is required');
    return;
  }
  item.messages.push({
    id: `m-${Date.now()}`,
    direction: 'out',
    kind: 'text',
    text: message.trim(),
    time_ist: istNowTime(),
    read: true,
  });
  item.state = 'needs_clarification';
  item.status_footer_hindi = 'Waiting for reply. Hindi message sent.';
  res.json(item);
});

api.post('/requests/:id/reject', (req, res) => {
  const item = state.inbox.find((r) => r.id === req.params.id);
  if (!item) {
    sendError(res, 404, 'NOT_FOUND', 'Request not found');
    return;
  }
  item.state = 'rejected';
  item.needs_staff = false;
  item.status_footer_hindi = 'Request declined. Hindi update sent.';
  broadcast({
    channel: 'inbox',
    type: 'request.verified',
    entity: 'request',
    id: item.id,
    data: { ref: item.ref, state: 'rejected' },
  });
  res.json(item);
});

api.post('/requests/:id/duplicate', (req, res) => {
  const item = state.inbox.find((r) => r.id === req.params.id);
  if (!item) {
    sendError(res, 404, 'NOT_FOUND', 'Request not found');
    return;
  }
  const copy: InboxRequest = {
    ...item,
    id: `${item.id}-dup-${Date.now().toString().slice(-3)}`,
    ref: `${item.ref}-B`,
    messages: [...item.messages],
    state: 'new',
  };
  state.inbox.unshift(copy);
  res.status(201).json(copy);
});

api.post('/intake/simulate-missed-call', (req, res) => {
  const phone = (req.body as { phone?: string })?.phone || '+91 98265 44120';
  const nextNum = 2482 + state.inbox.length;
  const item: InboxRequest = {
    id: `req-${nextNum}`,
    ref: `#IN-${nextNum}`,
    farmer_id: 'f-unknown',
    farmer_name: 'New Caller',
    village: 'Hatod',
    phone,
    source: 'missed_call',
    source_label: 'Missed Call',
    preview: 'Missed call — auto SMS sent',
    meta_label: `${istNowTime()} • Call back`,
    received_time_ist: istNowTime(),
    state: 'needs_staff',
    needs_staff: true,
    staff_note: 'Simulated missed call from Exotel webhook.',
    service: 'seed_drill',
    service_label: 'Seed Drill',
    service_subtitle: '(Tractor + Tool + Driver)',
    field_name: 'Hatod Field',
    area_acres: '5.0',
    crop: 'Soybean',
    preferred_date_label: '20 Dec 2026',
    note: 'Awaiting callback verification',
    messages: [
      {
        id: `m-sim-${Date.now()}`,
        direction: 'out',
        kind: 'text',
        text: 'धरती हब: आपका मिस्ड कॉल मिला। हमारी टीम 10 मिनट में कॉल करेगी।',
        hindi_text: 'धरती हब: आपका मिस्ड कॉल मिला। हमारी टीम 10 मिनट में कॉल करेगी।',
        time_ist: istNowTime(),
        read: true,
      },
    ],
    status_footer_hindi: 'Callback queued. Auto Hindi message sent.',
    slots: [],
  };
  state.inbox.unshift(item);
  broadcast({
    channel: 'inbox',
    type: 'callback.created',
    entity: 'callback_task',
    id: item.id,
    data: { phone, reason: 'missed_call' },
  });
  res.status(201).json(item);
});

api.post('/requests/:id/slots', (req, res) => {
  const item = state.inbox.find((r) => r.id === req.params.id);
  if (!item) {
    sendError(res, 404, 'NOT_FOUND', 'Request not found');
    return;
  }
  res.json({ request_id: item.id, slots: item.slots });
});

// --- Bookings ---
api.post('/bookings', (req, res) => {
  const { request_id, slot, on_conflict } = req.body as {
    request_id?: string;
    slot?: { id: string; start?: string; resource_ids?: string[] };
    on_conflict?: 'waitlist' | 'error';
  };
  const request = state.inbox.find((r) => r.id === request_id);
  if (!request) {
    sendError(res, 404, 'NOT_FOUND', 'Request not found');
    return;
  }

  if (on_conflict === 'waitlist' || !slot) {
    request.state = 'waitlisted';
    const nextPos = state.queue.filter((q) => q.service === request.service).length + 1;
    const qi = {
      id: `q-${Date.now()}`,
      ref: `WQ-${110 + state.queue.length}`,
      position: nextPos,
      service: request.service,
      farmer_id: request.farmer_id,
      farmer_name: request.farmer_name,
      village: request.village,
      acres: request.area_acres,
      asked_at_label: istNowTime(),
      state: 'waiting' as const,
    };
    state.queue.push(qi);
    state.board.waitlist.push(qi);
    broadcast({
      channel: 'queue',
      type: 'booking.waitlisted',
      entity: 'booking',
      id: qi.ref,
      data: { ref: qi.ref },
    });
    res.status(201).json({ ref: qi.ref, state: 'waitlisted', queue_position: nextPos });
    return;
  }

  const chosen = request.slots.find((s) => s.id === slot.id) || request.slots[0];
  request.state = 'booked';
  request.needs_staff = false;
  request.status_footer_hindi = 'Confirmed! Hindi booking slip sent on WhatsApp.';
  const jbRef = `JB-${1047 + state.jobs.length}`;
  const newJob: JobRecord = {
    id: jbRef.toLowerCase(),
    ref: jbRef,
    farmer_name: request.farmer_name,
    village: request.village,
    field_label: `${request.village} Village`,
    service: request.service,
    service_label: request.service_label,
    area_label: `${request.area_acres} acres`,
    resource_label: chosen ? `${chosen.tractor_code} + ${chosen.tool_code}` : 'T-03 + SD-02',
    operator_label: chosen ? chosen.driver_label : 'Suresh Yadav',
    time_line: `Scheduled: ${chosen ? chosen.window_label : 'Tomorrow morning'}`,
    amount_paise: chosen ? chosen.cost_paise : 675000,
    badge_label: 'Ready for Dispatch',
    badge_tone: 'success',
    state: 'confirmed',
  };
  state.jobs.unshift(newJob);

  broadcast({
    channel: 'board',
    type: 'booking.confirmed',
    entity: 'booking',
    id: jbRef,
    data: { ref: jbRef, state: 'confirmed', resources: chosen?.resource_ids || [] },
  });
  res.status(201).json({ ref: jbRef, state: 'confirmed' });
});

api.patch('/bookings/:id', (req, res) => {
  const { to_state, reason } = req.body as { to_state?: string; reason?: string };
  if ((to_state === 'rescheduled' || to_state === 'cancelled') && !reason?.trim()) {
    sendError(res, 422, 'REASON_REQUIRED', 'A reason is required for rescheduling or cancelling.', {
      required: ['reason'],
    });
    return;
  }
  broadcast({
    channel: 'board',
    type: `booking.${to_state || 'rescheduled'}`,
    entity: 'booking',
    id: req.params.id,
    data: { ref: req.params.id, state: to_state || 'rescheduled' },
  });
  res.json({ id: req.params.id, state: to_state || 'rescheduled' });
});

// --- Board & Operators ---
api.get('/board', (_req, res) => {
  res.json(state.board);
});

api.post('/operators/:code/leave', (req, res) => {
  const { reason } = req.body as { reason?: string };
  const row = state.board.rows.find((r) => r.code === req.params.code);
  if (row) {
    row.blocks = [
      {
        id: `lv-${Date.now()}`,
        ref: `LV-${row.code}`,
        resource_id: row.code,
        start_hour: 1,
        span_hours: 12,
        label: `OFF TODAY: ${reason || 'Personal leave'}`,
        tone: 'off',
      },
    ];
  }
  broadcast({
    channel: 'board',
    type: 'operator.leave',
    entity: 'resource',
    id: req.params.code,
    data: { code: req.params.code, kind: 'leave' },
  });
  res.json(state.board);
});

// --- Queue & Surge ---
api.get('/queue', (req, res) => {
  const service = typeof req.query.service === 'string' ? req.query.service : '';
  const items = service ? state.queue.filter((q) => q.service === service) : state.queue;
  const counts: Record<string, number> = {
    seed_drill: 12 + Math.max(0, state.queue.filter((q) => q.service === 'seed_drill').length - 6),
    rotavator: 4 + Math.max(0, state.queue.filter((q) => q.service === 'rotavator').length - 2),
    combine: 3 + Math.max(0, state.queue.filter((q) => q.service === 'combine').length - 1),
    straw_reaper: 2 + Math.max(0, state.queue.filter((q) => q.service === 'straw_reaper').length - 1),
  };
  res.json({
    items,
    counts,
    surge_enabled: state.settings.surge_enabled,
    surge_note: state.settings.surge_note,
  });
});

api.post('/queue/override', (req, res) => {
  const { item_id, to_position, reason_code, note } = req.body as {
    item_id?: string;
    to_position?: number;
    reason_code?: QueueOverrideReason;
    note?: string;
  };
  if (!reason_code || !note?.trim()) {
    sendError(res, 422, 'REASON_REQUIRED', 'Override reason code and note are required.', {
      required: ['reason_code', 'note'],
    });
    return;
  }
  const item = state.queue.find((q) => q.id === item_id);
  if (!item) {
    sendError(res, 404, 'NOT_FOUND', 'Queue entry not found');
    return;
  }
  const fromPos = item.position;
  const targetPos = Math.max(1, Number(to_position || 1));
  const peers = state.queue.filter((q) => q.service === item.service && q.id !== item.id);
  peers.sort((a, b) => a.position - b.position);
  peers.splice(targetPos - 1, 0, item);
  peers.forEach((p, idx) => {
    p.position = idx + 1;
  });
  item.override_reason = reason_code;
  item.override_note = note.trim();
  item.tag = `Moved up (${reason_code.replace(/_/g, ' ')})`;
  item.tag_tone = 'warning';

  // Mirror waitlist order on schedule board
  state.board.waitlist = state.queue.filter((q) => q.service === 'seed_drill').slice(0, 4);

  broadcast({
    channel: 'queue',
    type: 'queue.overridden',
    entity: 'booking',
    id: item.ref,
    data: { ref: item.ref, from_position: fromPos, to_position: item.position, reason_code },
  });
  res.json(item);
});

api.post('/queue/:id/offer', (req, res) => {
  const item = state.queue.find((q) => q.id === req.params.id);
  if (!item) {
    sendError(res, 404, 'NOT_FOUND', 'Queue entry not found');
    return;
  }
  item.state = 'offered';
  item.tag = 'Time offered via WhatsApp';
  item.tag_tone = 'neutral';
  broadcast({
    channel: 'queue',
    type: 'booking.slot_offered',
    entity: 'booking',
    id: item.ref,
    data: { ref: item.ref },
  });
  res.json(item);
});

api.post('/queue/offer-all', (req, res) => {
  const { service } = req.body as { service?: ServiceType };
  const matches = state.queue.filter((q) => (!service || q.service === service) && q.state === 'waiting');
  matches.forEach((m) => {
    m.state = 'offered';
    m.tag = 'Time offered via WhatsApp';
    m.tag_tone = 'neutral';
  });
  broadcast({
    channel: 'queue',
    type: 'queue.offered_all',
    entity: 'queue',
    id: service || 'all',
    data: { count: matches.length },
  });
  res.json({ offered_count: matches.length });
});

api.put('/settings/surge', (req, res) => {
  const { enabled, trigger_note } = req.body as { enabled?: boolean; trigger_note?: string };
  state.settings.surge_enabled = Boolean(enabled);
  if (trigger_note !== undefined) state.settings.surge_note = trigger_note;
  broadcast({
    channel: 'queue',
    type: 'surge.toggled',
    entity: 'setting',
    id: 'surge',
    data: {
      enabled: state.settings.surge_enabled,
      trigger_note: state.settings.surge_note,
    },
  });
  res.json({ enabled: state.settings.surge_enabled, trigger_note: state.settings.surge_note });
});

// --- Farmers CRM ---
api.get('/farmers', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const village = typeof req.query.village === 'string' ? req.query.village : '';
  const filter = typeof req.query.filter === 'string' ? req.query.filter : '';
  let items = [...state.farmers];
  if (village && village !== 'All 40 Villages') {
    items = items.filter((f) => f.village === village);
  }
  if (filter === 'With Dues') {
    items = items.filter((f) => f.outstanding_paise > 0);
  } else if (filter === 'Overdue') {
    items = items.filter((f) => f.overdue);
  } else if (filter === 'Co-op Members') {
    items = items.filter((f) => Boolean(f.group_badge));
  }
  if (q) {
    items = items.filter((f) =>
      `${f.name} ${f.hindi_name || ''} ${f.village} ${f.phone}`.toLowerCase().includes(q)
    );
  }
  res.json({ items, total_registered: state.totalRegisteredFarmers, villages: VILLAGES });
});

api.post('/farmers', (req, res) => {
  const { name, hindi_name, phone, village, language, group_badge } = req.body as {
    name?: string;
    hindi_name?: string;
    phone?: string;
    village?: string;
    language?: string;
    group_badge?: string;
  };
  if (!name || !phone || !village) {
    sendError(res, 422, 'VALIDATION_FAILED', 'Name, phone, and village are required.');
    return;
  }
  const farmer: Farmer = {
    id: `f-${Date.now()}`,
    name,
    hindi_name,
    phone,
    otp_verified: false,
    village,
    district_label: `${village} (Indore Rural) • ${language || 'Hindi'}`,
    language: language || 'Hindi',
    group_badge: group_badge || undefined,
    fields_summary: '0 fields registered',
    total_earned_paise: 0,
    collected_paise: 0,
    outstanding_paise: 0,
    fields: [],
    predictions: [
      {
        service: 'Seed Drill',
        confidence: 'Possible',
        reason: 'New farmer — confirm crops on first job.',
        estimated_paise: 450000,
      },
    ],
    purchases: [],
  };
  state.farmers.unshift(farmer);
  state.totalRegisteredFarmers += 1;
  res.status(201).json(farmer);
});

api.post('/farmers/:id/fields', (req, res) => {
  const farmer = state.farmers.find((f) => f.id === req.params.id);
  if (!farmer) {
    sendError(res, 404, 'NOT_FOUND', 'Farmer not found');
    return;
  }
  const { name, area_bigha, crops, landmark } = req.body as {
    name?: string;
    area_bigha?: string;
    crops?: string;
    landmark?: string;
  };
  if (!name || !area_bigha) {
    sendError(res, 422, 'VALIDATION_FAILED', 'Field name and area in bigha are required.');
    return;
  }
  const acres = bighaToAcresStr(Number(area_bigha));
  farmer.fields.push({
    id: `fld-${Date.now()}`,
    farmer_id: farmer.id,
    name,
    area_bigha,
    area_acres: acres,
    crops: crops || 'Soybean & Wheat',
    landmark: landmark || '',
  });
  const totalAc = farmer.fields.reduce((acc, f) => acc + Number(f.area_acres), 0).toFixed(1);
  farmer.fields_summary = `${farmer.fields.length} field${farmer.fields.length > 1 ? 's' : ''} (${totalAc} ac total)`;
  res.status(201).json(farmer);
});

api.patch('/fields/:id', (req, res) => {
  const { name, area_bigha, crops, landmark } = req.body as {
    name?: string;
    area_bigha?: string;
    crops?: string;
    landmark?: string;
  };
  for (const farmer of state.farmers) {
    const field = farmer.fields.find((f) => f.id === req.params.id);
    if (field) {
      if (name) field.name = name;
      if (area_bigha) {
        field.area_bigha = area_bigha;
        field.area_acres = bighaToAcresStr(Number(area_bigha));
      }
      if (crops !== undefined) field.crops = crops;
      if (landmark !== undefined) field.landmark = landmark;
      const totalAc = farmer.fields.reduce((acc, f) => acc + Number(f.area_acres), 0).toFixed(1);
      farmer.fields_summary = `${farmer.fields.length} field${farmer.fields.length > 1 ? 's' : ''} (${totalAc} ac total)`;
      res.json(farmer);
      return;
    }
  }
  sendError(res, 404, 'NOT_FOUND', 'Field not found');
});

// --- Jobs ---
api.get('/jobs', (req, res) => {
  const service = typeof req.query.service === 'string' ? req.query.service : '';
  const village = typeof req.query.village === 'string' ? req.query.village : '';
  const operator = typeof req.query.operator === 'string' ? req.query.operator : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  let items = [...state.jobs];
  if (service && service !== 'All Services') items = items.filter((j) => j.service === service);
  if (village && village !== 'All Villages') items = items.filter((j) => j.village === village);
  if (operator && operator !== 'All Operators') {
    items = items.filter((j) => j.operator_label.includes(operator));
  }
  if (q) {
    items = items.filter((j) =>
      `${j.ref} ${j.farmer_name} ${j.village} ${j.resource_label} ${j.operator_label}`.toLowerCase().includes(q)
    );
  }
  const villages = Array.from(new Set(state.jobs.map((j) => j.village)));
  const operators = Array.from(new Set(state.jobs.map((j) => j.operator_label)));
  res.json({ items, fuel: state.fuel, villages, operators });
});

api.post('/jobs', (req, res) => {
  const body = req.body as {
    farmer_name?: string;
    village?: string;
    service?: ServiceType;
    area_acres?: string;
    resource_label?: string;
    operator_label?: string;
    estimated_paise?: number;
  };
  if (!body.farmer_name || !body.village || !body.service) {
    sendError(res, 422, 'VALIDATION_FAILED', 'Farmer, village, and service are required.');
    return;
  }
  const ref = `JB-${1047 + state.jobs.length}`;
  const serviceLabels: Record<ServiceType, string> = {
    seed_drill: 'Seed Drill Sowing',
    rotavator: 'Tractor Rotavator',
    combine: 'Combine Harvesting',
    straw_reaper: 'Straw Reaper',
    small_tool: 'Small Tool',
  };
  const job: JobRecord = {
    id: ref.toLowerCase(),
    ref,
    farmer_name: body.farmer_name,
    village: body.village,
    field_label: `${body.village} Village`,
    service: body.service,
    service_label: serviceLabels[body.service],
    area_label: `${body.area_acres || '5.0'} acres`,
    resource_label: body.resource_label || 'Tractor T-03 + SD-02',
    operator_label: body.operator_label || 'Suresh Yadav (OP-04)',
    time_line: `Scheduled: Today • Est: ₹${Math.round((body.estimated_paise || 450000) / 100).toLocaleString('en-IN')}`,
    amount_paise: body.estimated_paise || 450000,
    badge_label: 'Ready for Dispatch',
    badge_tone: 'success',
    state: 'confirmed',
  };
  state.jobs.unshift(job);
  broadcast({
    channel: 'jobs',
    type: 'job.created',
    entity: 'job',
    id: job.ref,
    data: { booking_ref: job.ref, state: job.state },
  });
  res.status(201).json(job);
});

api.post('/jobs/:id/transition', (req, res) => {
  const job = state.jobs.find((j) => j.id === req.params.id || j.ref === req.params.id);
  if (!job) {
    sendError(res, 404, 'NOT_FOUND', 'Job not found');
    return;
  }
  const { to_state, note } = req.body as { to_state?: JobState; note?: string };
  if (!to_state) {
    sendError(res, 422, 'VALIDATION_FAILED', 'to_state is required');
    return;
  }
  job.state = to_state;
  if (to_state === 'dispatched') {
    job.badge_label = 'On Travel • Dispatched';
    job.badge_tone = 'neutral';
    job.time_line = `Dispatched: ${istNowTime()}`;
  } else if (to_state === 'in_progress') {
    job.badge_label = '● IN PROGRESS';
    job.badge_tone = 'info';
    job.progress_line = note || 'Started working on field • GPS Active';
  } else if (to_state === 'verified') {
    job.badge_label = '✓ OTP Verified';
    job.badge_tone = 'success';
    job.otp_verified = true;
  } else if (to_state === 'interrupted') {
    job.badge_label = 'Breakdown Alert';
    job.badge_tone = 'danger';
    job.extra_line = note || 'Paused in field — manager notified';
  }
  broadcast({
    channel: 'jobs',
    type: `job.${to_state === 'in_progress' ? 'started' : to_state}`,
    entity: 'job',
    id: job.ref,
    data: { booking_ref: job.ref, state: to_state },
  });
  res.json(job);
});

api.post('/fuel', (req, res) => {
  const { machine_code, operator_name, liters, cost_paise, meter_reading } = req.body as {
    machine_code?: string;
    operator_name?: string;
    liters?: number;
    cost_paise?: number;
    meter_reading?: string;
  };
  if (!machine_code || !liters) {
    sendError(res, 422, 'VALIDATION_FAILED', 'Machine and liters are required.');
    return;
  }
  const entry = {
    id: `fl-${Date.now()}`,
    date_label: `19 Dec, ${istNowTime()}`,
    machine_code,
    operator_name: operator_name || 'VJ (Manager)',
    liters: Number(liters),
    cost_paise: Number(cost_paise || liters * 9400),
    meter_reading: meter_reading || '—',
  };
  state.fuel.unshift(entry);
  res.status(201).json(entry);
});

// --- Fleet, Tickets, Parts & Tools ---
api.get('/fleet', (_req, res) => {
  res.json({
    assets: state.fleetAssets,
    tickets: state.tickets,
    parts: state.parts,
    tools: state.tools,
    fuel: state.fuel,
    total_assets: state.totalAssets,
  });
});

api.post('/tickets', (req, res) => {
  const { machine_code, issue, mechanic, cost_estimate_paise, allocated_parts } = req.body as {
    machine_code?: string;
    issue?: string;
    mechanic?: string;
    cost_estimate_paise?: number;
    allocated_parts?: string;
  };
  if (!machine_code || !issue) {
    sendError(res, 422, 'VALIDATION_FAILED', 'Machine code and issue are required.');
    return;
  }
  const ref = `#MNT-0${42 + state.tickets.length}`;
  const asset = state.fleetAssets.find((a) => a.code === machine_code);
  if (asset) {
    asset.status = 'breakdown';
    asset.pain_title = issue;
    asset.pain_status = `Mechanic ${mechanic || 'Ashok Sharma'} assigned`;
  }
  const ticket: MaintenanceTicket = {
    id: `tkt-${Date.now()}`,
    ref,
    machine_code,
    machine_label: asset ? asset.name : machine_code,
    reported_label: `Today ${istNowTime()} by hub staff`,
    issue,
    mechanic: mechanic || 'Ashok Sharma (In Progress)',
    status: 'in_progress',
    allocated_parts: allocated_parts || 'TBD on inspection',
    cost_estimate_paise: Number(cost_estimate_paise || 0),
    affected_bookings: 1,
  };
  state.tickets.unshift(ticket);
  broadcast({
    channel: 'fleet',
    type: 'machine.breakdown',
    entity: 'resource',
    id: machine_code,
    data: { code: machine_code },
  });
  res.status(201).json(ticket);
});

api.post('/tickets/:id/release', (req, res) => {
  const tkt = state.tickets.find((t) => t.id === req.params.id || t.ref === req.params.id);
  if (!tkt) {
    sendError(res, 404, 'NOT_FOUND', 'Ticket not found');
    return;
  }
  tkt.status = 'released';
  const asset = state.fleetAssets.find((a) => a.code === tkt.machine_code);
  if (asset) {
    asset.status = 'ok';
    asset.pain_title = undefined;
    asset.pain_status = undefined;
    asset.location_note = `Released from workshop • ${istNowTime()}`;
    asset.service_pct = 98;
  }
  broadcast({
    channel: 'fleet',
    type: 'machine.released',
    entity: 'resource',
    id: tkt.machine_code,
    data: { code: tkt.machine_code },
  });
  res.json(tkt);
});

api.post('/parts/:id/movements', (req, res) => {
  const part = state.parts.find((p) => p.id === req.params.id || p.code === req.params.id);
  if (!part) {
    sendError(res, 404, 'NOT_FOUND', 'Part not found');
    return;
  }
  const { delta } = req.body as { delta?: number; reason?: string };
  part.qty_on_hand = Math.max(0, part.qty_on_hand + Number(delta || 0));
  res.json(part);
});

api.post('/tools/:id/checkin', (req, res) => {
  const tool = state.tools.find((t) => t.id === req.params.id || t.code === req.params.id);
  if (!tool) {
    sendError(res, 404, 'NOT_FOUND', 'Tool not found');
    return;
  }
  tool.status = 'available';
  tool.holder_name = undefined;
  tool.due_date = undefined;
  broadcast({
    channel: 'tools',
    type: 'tool.returned',
    entity: 'tool_checkout',
    id: tool.code,
    data: { tool_code: tool.code },
  });
  res.json(tool);
});

// --- Khata & Payments ---
api.get('/khata', (req, res) => {
  const village = typeof req.query.village === 'string' ? req.query.village : '';
  const ageing = typeof req.query.ageing === 'string' ? req.query.ageing : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  let balances = [...state.khata.balances];
  if (village && village !== 'All 40 Villages') {
    balances = balances.filter((b) => b.village === village);
  }
  if (ageing === 'Overdue') {
    balances = balances.filter((b) => b.overdue);
  } else if (ageing === 'Unsettled') {
    balances = balances.filter((b) => b.outstanding_paise > 0);
  } else if (ageing === 'Settled') {
    balances = balances.filter((b) => b.settled || b.outstanding_paise === 0);
  }
  if (q) {
    balances = balances.filter((b) =>
      `${b.farmer_name} ${b.village} ${b.invoice_ref || ''}`.toLowerCase().includes(q)
    );
  }
  res.json({
    ...state.khata,
    balances,
  });
});

api.post('/payments', (req, res) => {
  const { farmer_id, amount_paise, method, reference } = req.body as {
    farmer_id?: string;
    amount_paise?: number;
    method?: 'cash' | 'upi';
    reference?: string;
  };
  const amt = Math.round(Number(amount_paise || 0));
  if (!farmer_id || amt <= 0) {
    sendError(res, 422, 'VALIDATION_FAILED', 'Farmer and positive amount are required.');
    return;
  }
  const balance = state.khata.balances.find((b) => b.farmer_id === farmer_id);
  const farmer = state.farmers.find((f) => f.id === farmer_id);
  const farmerName = balance?.farmer_name || farmer?.name || 'Farmer';
  const village = balance?.village || farmer?.village || 'Rampur';

  if (balance) {
    balance.paid_paise += amt;
    balance.outstanding_paise = Math.max(0, balance.outstanding_paise - amt);
    if (balance.outstanding_paise === 0) {
      balance.settled = true;
      balance.overdue = false;
      balance.due_primary = 'Settled';
      balance.due_secondary = undefined;
    }
  }
  if (farmer) {
    farmer.collected_paise += amt;
    farmer.outstanding_paise = Math.max(0, farmer.outstanding_paise - amt);
    if (farmer.outstanding_paise === 0) farmer.overdue = false;
  }

  state.khata.total_collected_paise += amt;
  state.khata.outstanding_paise = Math.max(0, state.khata.outstanding_paise - amt);
  state.khata.ageing.d0_30_paise = Math.max(0, state.khata.ageing.d0_30_paise - amt);

  // Sync analytics totals
  state.analytics.collected_paise = state.khata.total_collected_paise;
  state.analytics.outstanding_paise = state.khata.outstanding_paise;
  state.analytics.collection_pct = Number(
    ((state.analytics.collected_paise / state.analytics.revenue_earned_paise) * 100).toFixed(1)
  );
  state.analytics.credit_pct = Number((100 - state.analytics.collection_pct).toFixed(1));

  const receiptRef = `RCP-${Date.now().toString().slice(-4)}`;
  state.khata.ledger.unshift({
    id: `led-${Date.now()}`,
    date_label: '19 Dec',
    farmer_name: farmerName,
    village,
    method_label: method === 'upi' ? `UPI (Ref: ${reference || receiptRef})` : 'Cash',
    amount_paise: amt,
    alloc_label: balance?.invoice_ref ? `(Alloc: ${balance.invoice_ref})` : '(On Account)',
  });
  state.analytics.recent_payments.unshift({
    id: `ap-${Date.now()}`,
    date_label: '19 Dec',
    farmer_label: `${farmerName} (${village})`,
    amount_paise: amt,
    method: method === 'upi' ? 'UPI' : 'Cash',
    status: balance?.outstanding_paise === 0 ? 'Settled' : `Verified • Bal: ₹${Math.round((balance?.outstanding_paise || 0) / 100).toLocaleString('en-IN')}`,
  });

  broadcast({
    channel: 'jobs',
    type: 'payment.recorded',
    entity: 'payment',
    id: receiptRef,
    data: { amount_paise: amt },
  });

  res.status(201).json({ khata: state.khata, receipt_ref: receiptRef });
});

api.post('/ledger/reversal', (req, res) => {
  const actor = getRequestUser(req);
  const { entry_id, reason } = req.body as { entry_id?: string; reason?: string };
  if (!reason?.trim()) {
    sendError(res, 422, 'REASON_REQUIRED', 'A reversal reason is required.', { required: ['reason'] });
    return;
  }
  const orig = state.khata.ledger.find((l) => l.id === entry_id);
  if (!orig || orig.is_reversal) {
    sendError(res, 404, 'NOT_FOUND', 'Original ledger entry not found.');
    return;
  }
  state.khata.ledger.unshift({
    id: `led-rev-${Date.now()}`,
    date_label: '19 Dec',
    farmer_name: orig.farmer_name,
    village: orig.village,
    method_label: 'Reversal Entry',
    amount_paise: -Math.abs(orig.amount_paise),
    alloc_label: `(Correction • Actor: ${actor.initials})`,
    is_reversal: true,
    reverses_id: orig.id,
    actor: actor.initials,
  });
  state.khata.total_collected_paise -= Math.abs(orig.amount_paise);
  state.khata.outstanding_paise += Math.abs(orig.amount_paise);
  res.status(201).json(state.khata);
});

api.post('/reminders/bulk', (req, res) => {
  const { village } = req.body as { village?: string };
  const targets = state.khata.balances.filter(
    (b) => b.outstanding_paise > 0 && (!village || village === 'All 40 Villages' || b.village === village)
  );
  targets.forEach((b) => {
    b.last_reminder = 'Sent 19 Dec';
  });
  res.json({
    sent_count: targets.length,
    message: `WhatsApp payment reminders queued in Hindi for ${targets.length} farmer(s).`,
  });
});

// --- Analytics & Share & Settings ---
api.get('/analytics/summary', (_req, res) => {
  res.json(state.analytics);
});

api.post('/share', (req, res) => {
  const { kind, channel } = req.body as { kind?: string; entity_id?: string; channel?: string };
  res.json({
    ok: true,
    channel: channel || 'whatsapp',
    message: `Hindi ${kind === 'farmer_statement' ? 'statement link' : 'bill link'} sent via ${channel || 'WhatsApp'}.`,
  });
});

api.get('/settings', (_req, res) => {
  res.json(state.settings);
});

api.patch('/settings', (req, res) => {
  const patch = req.body as Partial<HubSettings>;
  Object.assign(state.settings, patch);
  res.json(state.settings);
});

// --- CSV Exports ---
api.get('/exports/:view.csv', (req, res) => {
  const view = req.params.view;
  let rows: string[][] = [];
  if (view === 'jobs') {
    rows = [
      ['Ref', 'Farmer', 'Village', 'Service', 'Area', 'Resource', 'Operator', 'State'],
      ...state.jobs.map((j) => [
        j.ref,
        j.farmer_name,
        j.village,
        j.service_label,
        j.area_label,
        j.resource_label,
        j.operator_label,
        j.state,
      ]),
    ];
  } else if (view === 'khata') {
    rows = [
      ['Farmer', 'Village', 'Billed (INR)', 'Paid (INR)', 'Outstanding (INR)', 'Due'],
      ...state.khata.balances.map((b) => [
        b.farmer_name,
        b.village,
        String(Math.round(b.total_billed_paise / 100)),
        String(Math.round(b.paid_paise / 100)),
        String(Math.round(b.outstanding_paise / 100)),
        b.due_primary,
      ]),
    ];
  } else if (view === 'pre-season') {
    rows = [
      ['Code', 'Part', 'On Hand', 'Reorder Level', 'Status', 'Est. Reorder Cost (INR)'],
      ...state.parts.map((p) => [
        p.code,
        p.name,
        String(p.qty_on_hand),
        String(p.reorder_level),
        p.qty_on_hand <= p.reorder_level ? 'REORDER NOW' : 'OK',
        String(Math.round((Math.max(0, p.reorder_level * 2 - p.qty_on_hand) * p.unit_cost_paise) / 100)),
      ]),
    ];
  } else {
    rows = [
      ['Asset', 'Machine', 'Hours', 'Revenue (INR)', 'Running Cost (INR)', 'Net Contribution (INR)'],
      ...state.analytics.fleet_rows.map((r) => [
        r.asset,
        r.machine_label,
        r.hours_label,
        String(Math.round(r.revenue_paise / 100)),
        String(Math.round(r.cost_paise / 100)),
        String(Math.round(r.net_paise / 100)),
      ]),
    ];
  }
  const csv = rows.map((r) => r.map(csvEscape).join(',')).join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="dharti-${view}-2026-12-19.csv"`);
  res.send(csv);
});

app.use('/api/v1', api);

// Serve Vite middleware in dev or static dist/ in production
async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Dharti Hub server listening on http://localhost:${PORT}`);
  });
}

start();
