import type { components, paths } from './schema';

export type Schemas = components['schemas'];
export type S<K extends keyof Schemas> = Schemas[K];

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type Op<P extends keyof paths, M extends Method> = paths[P][M & keyof paths[P]];

export type PathsFor<M extends Method> = {
  [P in keyof paths]: paths[P][M & keyof paths[P]] extends { responses: unknown } ? P : never;
}[keyof paths];

type JsonOf<R> = R extends { content: { 'application/json': infer J } } ? J : never;
type Resp<O> = O extends { responses: infer R }
  ? R extends { 200: infer A } ? JsonOf<A> : R extends { 201: infer B } ? JsonOf<B> : unknown
  : never;
type Body<O> = O extends { requestBody: { content: { 'application/json': infer B } } }
  ? B
  : O extends { requestBody?: { content: { 'application/json': infer B } } } ? B : never;
type Params<O, K extends 'query' | 'path'> = O extends { parameters: infer Pr }
  ? Pr extends { [P in K]?: infer Q } ? Exclude<Q, undefined> : never
  : never;

export type ResponseOf<P extends keyof paths, M extends Method = 'get'> = Resp<Op<P, M>>;
export type BodyOf<P extends keyof paths, M extends Method> = Body<Op<P, M>>;
export type QueryOf<P extends keyof paths, M extends Method = 'get'> = Params<Op<P, M>, 'query'>;
export type PathParamsOf<P extends keyof paths, M extends Method = 'get'> = Params<Op<P, M>, 'path'>;

export interface CallOpts<P extends keyof paths, M extends Method> {
  path?: PathParamsOf<P, M>;
  query?: QueryOf<P, M>;
  body?: BodyOf<P, M>;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export class ApiError extends Error {
  status: number;
  code: S<'ErrorCode'> | 'NETWORK';
  details: S<'ErrorDetails'> | null;
  constructor(status: number, code: ApiError['code'], message: string, details: S<'ErrorDetails'> | null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export type Realm = 'staff' | 'operator';
// Security model: the refresh token lives ONLY in an HttpOnly cookie the page cannot read. The short-lived access
// token is held in memory (never localStorage). localStorage keeps just a non-secret "signed in" marker.
const MARK = (r: Realm) => `dharti.session.${r}`;

let realm: Realm = location.pathname.startsWith('/op') ? 'operator' : 'staff';
let access: string | null = null;
let accessExp = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function setRealm(r: Realm) { realm = r; }
export function getRealm(): Realm { return realm; }
export function hasSession(r: Realm = realm): boolean { try { return localStorage.getItem(MARK(r)) === '1'; } catch { return false; } }
export function setSession(t: { access_token: string; expires_in: number } | null, r: Realm = realm) {
  const was = hasSession(r);
  try { localStorage.removeItem(`dharti.auth.${r}`); } catch { /* legacy token storage from older builds */ }
  if (t) {
    access = t.access_token;
    accessExp = Date.now() + t.expires_in * 1000;
    try { localStorage.setItem(MARK(r), '1'); } catch { /* private mode */ }
  } else {
    access = null;
    accessExp = 0;
    try { localStorage.removeItem(MARK(r)); } catch { /* private mode */ }
  }
  if (was !== !!t) emit();
}
export function onSessionChange(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

export const API_ORIGIN: string = import.meta.env.VITE_API_ORIGIN ?? '';
const CRED: RequestCredentials = API_ORIGIN ? 'include' : 'same-origin';
const authHeaders = () => ({ 'Content-Type': 'application/json', 'X-Auth-Mode': 'cookie', 'X-Auth-Realm': realm });

// 'ok' = new access token, 'gone' = server says the session is over, 'offline' = could not reach the server (keep the session)
let refreshing: Promise<'ok' | 'gone' | 'offline'> | null = null;
export function refreshSession(): Promise<'ok' | 'gone' | 'offline'> {
  refreshing ??= fetch(`${API_ORIGIN}/api/v1/auth/refresh`, { method: 'POST', headers: authHeaders(), credentials: CRED, body: '{}' })
    .then(async (r) => {
      if (r.status === 401 || r.status === 403) { setSession(null); return 'gone' as const; }
      if (!r.ok) return 'offline' as const;
      setSession((await r.json()) as S<'TokenOut'>);
      return 'ok' as const;
    })
    .catch(() => 'offline' as const)
    .finally(() => { refreshing = null; });
  return refreshing;
}

/** Access token valid for at least 10 more seconds, refreshing through the cookie when needed. */
export async function ensureAccess(): Promise<string | null> {
  if (access && Date.now() < accessExp - 10_000) return access;
  if (!hasSession()) return null;
  await refreshSession();
  return access;
}

export async function startLogin(path: '/api/v1/auth/login' | '/api/v1/auth/operator-login' | '/api/v1/auth/change-password', body: object, bearer = false): Promise<S<'TokenOut'>> {
  const headers: Record<string, string> = authHeaders();
  if (bearer) { const a = await ensureAccess(); if (a) headers.Authorization = `Bearer ${a}`; }
  let res: Response;
  try { res = await fetch(`${API_ORIGIN}${path}`, { method: 'POST', headers, credentials: CRED, body: JSON.stringify(body) }); }
  catch (e) { throw new ApiError(0, 'NETWORK', (e as Error).message, null); }
  const out = await parse<S<'TokenOut'>>(res);
  setSession(out);
  return out;
}

export async function endSession(): Promise<void> {
  const a = access;
  setSession(null);
  try {
    await fetch(`${API_ORIGIN}/api/v1/auth/logout`, { method: 'POST', credentials: CRED, headers: { ...authHeaders(), ...(a ? { Authorization: `Bearer ${a}` } : {}) }, body: '{}' });
  } catch { /* offline sign-out still clears this device */ }
}

export function newKey(): string {
  return crypto.randomUUID();
}

function buildUrl(template: string, path?: object, query?: object): string {
  let url = template.replace(/\{(\w+)\}/g, (_, k) => encodeURIComponent(String((path as Record<string, unknown>)?.[k] ?? '')));
  if (query) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === '') continue;
      if (Array.isArray(v)) v.forEach((x) => qs.append(k, String(x)));
      else qs.append(k, String(v));
    }
    const s = qs.toString();
    if (s) url += `?${s}`;
  }
  return `${API_ORIGIN}${url}`;
}

async function raw(method: Method, template: string, o: CallOpts<never, never> & { path?: object; query?: object; body?: unknown }, retried = false): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const authenticated = !template.includes('/p/') && (!template.includes('/auth/') || template === '/api/v1/auth/stream-ticket');
  const tok = authenticated ? await ensureAccess() : null;
  if (tok) headers.Authorization = `Bearer ${tok}`;
  if (o.body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'get' && method !== 'delete' && !template.includes('/auth/')) headers['Idempotency-Key'] = o.idempotencyKey ?? newKey();
  let res: Response;
  try {
    res = await fetch(buildUrl(template, o.path, o.query), {
      method: method.toUpperCase(),
      headers,
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
      signal: o.signal,
      credentials: CRED,
    });
  } catch (e) {
    throw new ApiError(0, 'NETWORK', (e as Error).message, null);
  }
  if (res.status === 401 && tok && !retried) {
    if ((await refreshSession()) === 'ok') return raw(method, template, { ...o, idempotencyKey: headers['Idempotency-Key'] }, true);
  }
  return res;
}

async function parse<T>(res: Response): Promise<T> {
  if (res.ok) {
    if (res.status === 204) return undefined as T;
    const ct = res.headers.get('content-type') ?? '';
    return (ct.includes('json') ? res.json() : res.text()) as Promise<T>;
  }
  let err: Partial<S<'ErrorOut'>> = {};
  try { err = await res.json(); } catch { }
  throw new ApiError(res.status, (err.code ?? 'INTERNAL') as ApiError['code'], err.message ?? res.statusText, err.details ?? null);
}

function call<M extends Method>(method: M) {
  return async <P extends PathsFor<M>>(p: P, opts: CallOpts<P, M> = {}): Promise<ResponseOf<P, M>> =>
    parse<ResponseOf<P, M>>(await raw(method, p as string, opts as never));
}

export const api = {
  get: call('get'),
  post: call('post'),
  put: call('put'),
  patch: call('patch'),
  delete: call('delete'),
  async blob(p: string, query?: object): Promise<Blob> {
    const res = await raw('get', p, { query } as never);
    if (!res.ok) await parse(res);
    return res.blob();
  },
};
