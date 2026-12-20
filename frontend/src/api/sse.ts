import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { API_ORIGIN, api, ensureAccess, getRealm, hasSession, onSessionChange, refreshSession, type S } from './client';
import { invalidateByPrefix } from './hooks';

type Channel = S<'SseEvent'>['channel'];

const P = '/api/v1';
const INVALIDATES: Record<string, string[]> = {
  inbox: [`${P}/inbox`, `${P}/requests`, `${P}/callbacks`, `${P}/today`, `${P}/chats`],
  board: [`${P}/board`, `${P}/bookings`, `${P}/operators`, `${P}/today`, `${P}/settings`],
  queue: [`${P}/queue`, `${P}/bookings`, `${P}/settings`],
  jobs: [`${P}/jobs`, `${P}/op/jobs`, `${P}/today`, `${P}/khata`, `${P}/invoices`, `${P}/payments`, `${P}/ledger`, `${P}/disputes`],
  tools: [`${P}/tools`, `${P}/today`],
  fleet: [`${P}/fleet`, `${P}/tickets`, `${P}/today`, `${P}/board`],
};

export function useLiveUpdates(channels: Channel[]): 'live' | 'connecting' | 'off' {
  const qc = useQueryClient();
  const [state, setState] = useState<'live' | 'connecting' | 'off'>('connecting');
  const [tokenVer, setTokenVer] = useState(0);
  const key = channels.join(',');
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => onSessionChange(() => setTokenVer((v) => v + 1)), []);

  useEffect(() => {
    if (!hasSession(getRealm()) || !key) { setState('off'); return; }
    let es: EventSource | null = null;
    let dead = false;
    const retry = (ms: number) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(connect, ms); };
    async function connect() {
      if (dead) return;
      setState('connecting');
      try {
        const access = await ensureAccess();
        if (dead) return;
        if (!access) {
          if (hasSession(getRealm())) retry(5000);
          else setState('off');
          return;
        }
        // A 60-second one-time ticket goes in the URL, never the access token.
        const { ticket } = await api.post('/api/v1/auth/stream-ticket');
        if (dead) return;
        const qs = new URLSearchParams();
        key.split(',').forEach((c) => qs.append('channels', c));
        qs.append('ticket', ticket);
        const src = new EventSource(`${API_ORIGIN}${P}/stream?${qs}`);
        es = src;
        src.onopen = () => {
          setState('live');
          invalidateByPrefix(qc, key.split(',').flatMap((channel) => INVALIDATES[channel] ?? []));
        };
        const handler = (ev: MessageEvent) => {
          let ch = ev.type;
          try { ch = (JSON.parse(ev.data) as S<'SseEvent'>).channel ?? ch; } catch { /* keep the event name */ }
          invalidateByPrefix(qc, INVALIDATES[ch] ?? []);
        };
        key.split(',').forEach((c) => src.addEventListener(c, handler));
        src.onmessage = handler;
        src.onerror = () => { src.close(); setState('connecting'); retry(3000); };
      } catch {
        if ((await refreshSession()) === 'gone') setState('off'); else retry(5000);
      }
    }
    void connect();
    return () => { dead = true; es?.close(); window.clearTimeout(timer.current); };
  }, [key, tokenVer, qc]);

  return state;
}
