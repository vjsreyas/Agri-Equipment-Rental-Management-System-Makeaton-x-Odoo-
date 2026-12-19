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
const KEY = (r: Realm) => `dharti.auth.${r}`;
interface Stored { access: string; refresh: string }

let realm: Realm = location.pathname.startsWith('/op') ? 'operator' : 'staff';
const listeners = new Set<() => void>();

export function setRealm(r: Realm) { realm = r; }
export function getTokens(r: Realm = realm): Stored | null {
  try { return JSON.parse(localStorage.getItem(KEY(r)) ?? 'null'); } catch { return null; }
}
export function setTokens(t: Stored | null, r: Realm = realm) {
  if (t) localStorage.setItem(KEY(r), JSON.stringify(t));
  else localStorage.removeItem(KEY(r));
  listeners.forEach((l) => l());
}
export function onTokensChange(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

export const API_ORIGIN: string = import.meta.env.VITE_API_ORIGIN ?? '';

let refreshing: Promise<boolean> | null = null;
export function refreshTokens(): Promise<boolean> {
  const cur = getTokens();
  if (!cur) return Promise.resolve(false);
  refreshing ??= fetch(`${API_ORIGIN}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: cur.refresh }),
  })
    .then(async (r) => {
      if (!r.ok) { setTokens(null); return false; }
      const t = (await r.json()) as S<'TokenOut'>;
      setTokens({ access: t.access_token, refresh: t.refresh_token });
      return true;
    })
    .catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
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
  const tok = getTokens();
  if (tok) headers.Authorization = `Bearer ${tok.access}`;
  if (o.body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'get' && method !== 'delete') headers['Idempotency-Key'] = o.idempotencyKey ?? newKey();
  let res: Response;
  try {
    res = await fetch(buildUrl(template, o.path, o.query), {
      method: method.toUpperCase(),
      headers,
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
      signal: o.signal,
    });
  } catch (e) {
    throw new ApiError(0, 'NETWORK', (e as Error).message, null);
  }
  if (res.status === 401 && tok && !retried && !template.includes('/auth/')) {
    if (await refreshTokens()) return raw(method, template, { ...o, idempotencyKey: headers['Idempotency-Key'] }, true);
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
