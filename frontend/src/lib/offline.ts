import { api, ApiError, newKey, type S } from '../api/client';

type Draft = S<'SyncDraft'>;
export interface StoredDraft { draft: Draft; blob?: Blob; blobPurpose?: S<'MediaPurpose'>; blobField?: 'event' | 'confirm' | 'breakdown'; error?: string }

const DB = 'dharti-op';
let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('drafts', { keyPath: 'draft.client_key' }); r.result.createObjectStore('cache'); };
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => { db.close(); dbp = null; };
      db.onclose = () => { dbp = null; };
      res(db);
    };
    r.onerror = () => { dbp = null; rej(r.error); };
  });
  return dbp;
}
async function tx<T>(store: 'drafts' | 'cache', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const r = fn(db.transaction(store, mode).objectStore(store));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export const listDrafts = () => tx<StoredDraft[]>('drafts', 'readonly', (s) => s.getAll()).then((a) => a.sort((x, y) => x.draft.created_at.localeCompare(y.draft.created_at)));
export const notifyDrafts = () => window.dispatchEvent(new Event('dharti-drafts'));
export const putDraft = (d: StoredDraft) => tx('drafts', 'readwrite', (s) => s.put(d)).then((r) => { notifyDrafts(); return r; });
export const delDraft = (key: string) => tx('drafts', 'readwrite', (s) => s.delete(key)).then((r) => { notifyDrafts(); return r; });
export const cacheGet = <T>(k: string) => tx<T | undefined>('cache', 'readonly', (s) => s.get(k));
export const cachePut = (k: string, v: unknown) => tx('cache', 'readwrite', (s) => s.put(v, k));

export function deviceId(): string {
  let d = localStorage.getItem('dharti.device');
  if (!d) { d = newKey(); localStorage.setItem('dharti.device', d); }
  return d;
}

export async function uploadMedia(blob: Blob, purpose: S<'MediaPurpose'>): Promise<string> {
  const u = await api.post('/api/v1/media/upload-url', { body: { purpose, content_type: blob.type || 'image/jpeg', size_bytes: blob.size } });
  const r = await fetch(u.upload_url, { method: u.method || 'PUT', headers: u.headers as Record<string, string>, body: blob });
  if (!r.ok) throw new ApiError(r.status, 'INTERNAL', 'upload failed', null);
  return u.media_key;
}

let running = false;
export async function syncNow(): Promise<{ applied: number; rejected: number }> {
  if (running || !navigator.onLine) return { applied: 0, rejected: 0 };
  running = true;
  let applied = 0, rejected = 0;
  try {
    const all = (await listDrafts()).filter((d) => !d.error);
    for (const d of all) {
      if (d.blob && d.blobField) {
        try {
          const key = await uploadMedia(d.blob, d.blobPurpose ?? 'meter_photo');
          const part = d.draft[d.blobField] as Record<string, unknown>;
          part[d.blobField === 'event' ? 'media_key' : 'photo_media_key'] = key;
        } catch (err) {
          // A photo the server will never accept (wrong type, too big) must not block every later step forever:
          // send the step without it. Network errors still stop here and retry on the next sync.
          if (!(err instanceof ApiError) || err.status < 400 || err.status >= 500) throw err;
        }
        delete d.blob;
        await putDraft(d);
      }
    }
    if (!all.length) return { applied, rejected };
    const out = await api.post('/api/v1/op/sync', { body: { device_id: deviceId(), drafts: all.map((d) => d.draft) } });
    for (const r of out.results) {
      if (r.status === 'rejected') {
        rejected++;
        const d = all.find((x) => x.draft.client_key === r.client_key);
        if (d) await putDraft({ ...d, error: r.error?.message ?? 'rejected' });
      } else { applied++; await delDraft(r.client_key); }
    }
  } catch {}
  finally { running = false; }
  return { applied, rejected };
}
