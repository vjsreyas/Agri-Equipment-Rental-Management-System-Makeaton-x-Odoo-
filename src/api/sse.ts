import { useEffect, useState } from 'react';
import { API_BASE_URL, getApiMode } from './client';
import type { SseChannel, SseEvent } from './types';

export function useLiveStream(
  channels: SseChannel[],
  accessToken: string | null,
  onEvent: (event: SseEvent) => void,
): 'connected' | 'mock' | 'disconnected' {
  const [status, setStatus] = useState<'connected' | 'mock' | 'disconnected'>(getApiMode() === 'mock' ? 'mock' : 'disconnected');

  useEffect(() => {
    if (getApiMode() !== 'live' || !accessToken || channels.length === 0) {
      setStatus(getApiMode() === 'mock' ? 'mock' : 'disconnected');
      return;
    }

    const params = new URLSearchParams();
    channels.forEach((c) => params.append('channels', c));
    params.set('access_token', accessToken);

    const es = new EventSource(`${API_BASE_URL}/stream?${params.toString()}`);
    es.onopen = () => setStatus('connected');
    es.onerror = () => setStatus('disconnected');

    channels.forEach((ch) => {
      es.addEventListener(ch, (evt) => {
        try {
          const parsed = JSON.parse((evt as MessageEvent).data) as SseEvent;
          onEvent(parsed);
        } catch {
          // ignore malformed keepalive
        }
      });
    });

    return () => {
      es.close();
    };
  }, [accessToken, channels.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  return status;
}
