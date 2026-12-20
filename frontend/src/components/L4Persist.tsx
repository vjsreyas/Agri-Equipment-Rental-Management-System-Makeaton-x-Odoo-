import { useCallback, useState } from 'react';

export function usePersisted(key: string, initial = ''): [string, (v: string) => void] {
  const k = `dharti.l4.${key}`;
  const [v, setV] = useState<string>(() => { try { return localStorage.getItem(k) ?? initial; } catch { return initial; } });
  const set = useCallback((n: string) => {
    setV(n);
    try { if (n) localStorage.setItem(k, n); else localStorage.removeItem(k); } catch {}
  }, [k]);
  return [v, set];
}
