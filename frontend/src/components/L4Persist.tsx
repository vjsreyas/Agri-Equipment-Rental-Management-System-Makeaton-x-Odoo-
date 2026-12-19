import { useCallback, useState } from 'react';

/** String state persisted in localStorage as dharti.l4.<key> (selected row, tab, filter). */
export function usePersisted(key: string, initial = ''): [string, (v: string) => void] {
  const k = `dharti.l4.${key}`;
  const [v, setV] = useState<string>(() => { try { return localStorage.getItem(k) ?? initial; } catch { return initial; } });
  const set = useCallback((n: string) => {
    setV(n);
    try { if (n) localStorage.setItem(k, n); else localStorage.removeItem(k); } catch { /* ignore */ }
  }, [k]);
  return [v, set];
}
