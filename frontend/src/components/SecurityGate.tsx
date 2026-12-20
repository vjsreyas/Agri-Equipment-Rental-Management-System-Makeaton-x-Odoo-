import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n';
import { Input, Label, useToast } from './kit';
import { Button, Modal } from './ui';

const IDLE_MS = 30 * 60 * 1000;

/** Signs staff out after 30 idle minutes and forces a new password while the account still uses a weak/default one. */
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
  return <>{children}{me?.must_change_password && <ChangePassword forced />}</>;
}

export function ChangePassword({ forced = false, onClose }: { forced?: boolean; onClose?: () => void }) {
  const { t } = useI18n();
  const { changePassword } = useAuth();
  const toast = useToast();
  const [cur, setCur] = useState('');
  const [nw, setNw] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (nw !== again) { toast.push(t('sec.change.mismatch'), 'error'); return; }
    setBusy(true);
    try { await changePassword(cur, nw); toast.push(t('common.saved'), 'success'); onClose?.(); } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  return (
    <Modal open title={t('sec.change.title')} subtitle={forced ? t('sec.change.why') : undefined} onClose={forced ? () => undefined : (onClose ?? (() => undefined))}>
      <form className="space-y-3" onSubmit={(ev) => { ev.preventDefault(); void submit(); }} autoComplete="off">
        <div><Label>{t('sec.change.current')}</Label><Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></div>
        <div><Label>{t('sec.change.new')}</Label><Input type="password" autoComplete="new-password" value={nw} onChange={(e) => setNw(e.target.value)} /></div>
        <div><Label>{t('sec.change.confirm')}</Label><Input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></div>
        <Button variant="primary" className="w-full" disabled={busy || !cur || nw.length < 10 || !again}>{t('sec.change.save')}</Button>
      </form>
    </Modal>
  );
}
