import { useEffect, useRef } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n';
import { useToast } from './kit';

const IDLE_MS = 30 * 60 * 1000;

/** Signs staff out after 30 idle minutes. */
export function SecurityGate({ children }: { children: React.ReactNode }) {
  const { me, logout } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const last = useRef(Date.now());
  useEffect(() => {
    if (!me) return;
    const bump = () => { last.current = Date.now(); };
    const evs = ['pointerdown', 'keydown', 'scroll', 'visibilitychange'] as const;
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const i = window.setInterval(() => {
      if (Date.now() - last.current > IDLE_MS) { toast.push(t('sec.idle'), 'info'); logout(); }
    }, 30_000);
    return () => { evs.forEach((e) => window.removeEventListener(e, bump)); window.clearInterval(i); };
  }, [me, logout, toast, t]);
  return <>{children}</>;
}
