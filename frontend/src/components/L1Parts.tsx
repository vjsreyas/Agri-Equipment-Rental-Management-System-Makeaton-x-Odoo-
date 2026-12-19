import { useCallback, useState } from 'react';

/** Open/closed state of a closable pane, persisted in localStorage as dharti.pane.<screen>.<name>. */
export function usePane(screen: string, name: string, initial = true): [boolean, () => void] {
  const key = `dharti.pane.${screen}.${name}`;
  const [open, setOpen] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem(key);
      return v == null ? initial : v === '1';
    } catch {
      return initial;
    }
  });
  const toggle = useCallback(() => {
    setOpen((o) => {
      const n = !o;
      try { localStorage.setItem(key, n ? '1' : '0'); } catch { /* ignore */ }
      return n;
    });
  }, [key]);
  return [open, toggle];
}
