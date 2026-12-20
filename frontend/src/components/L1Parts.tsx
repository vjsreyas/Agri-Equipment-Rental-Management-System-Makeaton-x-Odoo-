import { useCallback, useState } from 'react';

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
      try { localStorage.setItem(key, n ? '1' : '0'); } catch {}
      return n;
    });
  }, [key]);
  return [open, toggle];
}
