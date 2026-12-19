import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { API_ORIGIN, getTokens, onTokensChange, refreshTokens, type S } from './client';
import { invalidateByPrefix } from './hooks';

type Channel = S<'SseEvent'>['channel'];

const P = '/api/v1';
const INVALIDATES: Record<string, string[]> = {
  inbox: [`${P}/inbox`, `${P}/requests`, `${P}/callbacks`, `${P}/today`],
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

  useEffect(() => onTokensChange(() => setTokenVer((v) => v + 1)), []);

  useEffect(() => {
    const tok = getTokens();
    if (!tok || !key) { setState('off'); return; }
    const qs = new URLSearchParams();
    key.split(',').forEach((c) => qs.append('channels', c));
    qs.append('access_token', tok.access);
    const es = new EventSource(`${API_ORIGIN}${P}/stream?${qs}`);
    setState('connecting');
    es.onopen = () => setState('live');
    const handler = (ev: MessageEvent) => {
      let ch = ev.type;
      try { ch = (JSON.parse(ev.data) as S<'SseEvent'>).channel ?? ch; } catch { }
      invalidateByPrefix(qc, INVALIDATES[ch] ?? []);
    };
    key.split(',').forEach((c) => es.addEventListener(c, handler));
    es.onmessage = handler;
    es.onerror = () => {
      setState('connecting');
      es.close();
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(async () => {
        if (!(await refreshTokens())) {
          if (getTokens()) setTokenVer((v) => v + 1);
          else setState('off');
        }
      }, 3000);
    };
    return () => { es.close(); window.clearTimeout(timer.current); };
  }, [key, tokenVer, qc]);

  return state;
}
