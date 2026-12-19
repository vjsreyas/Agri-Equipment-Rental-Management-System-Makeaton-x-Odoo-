import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { Tractor } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n';
import { Button } from '../../components/ui';
import { Input, Label, LangToggle } from '../../components/kit';
import { ApiError } from '../../api/client';

export function LoginScreen() {
  const { login, me } = useAuth();
  const { t } = useI18n();
  const nav = useNavigate();
  const loc = useLocation();
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const from = (loc.state as { from?: string } | null)?.from ?? '/';

  if (me) return <Navigate to={from} replace />;

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await login(u, p);
      nav(from, { replace: true });
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB]">
      <div className="min-h-screen flex items-center justify-center p-4">
        <form onSubmit={submit} className="w-full max-w-sm bg-white border border-[#E5E7EB] rounded-xl shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[#17452C]">
              <Tractor className="w-7 h-7" />
              <span className="text-[16px] font-semibold">{t('app.name')}</span>
            </div>
            <LangToggle />
          </div>
          <h1 className="text-[20px] font-semibold text-[#111827]">{t('login.title')}</h1>
          <div>
            <Label>{t('login.username')}</Label>
            <Input name="username" autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} required />
          </div>
          <div>
            <Label>{t('login.password')}</Label>
            <Input name="password" type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} required />
          </div>
          {err && <div role="alert" className="text-[12.5px] text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">{err}</div>}
          <Button type="submit" variant="primary" className="w-full py-2.5" disabled={busy}>{t('login.submit')}</Button>
          <Link to="/op/login" className="block text-center text-[12.5px] text-[#17452C] underline">{t('login.operatorLink')}</Link>
        </form>
      </div>
    </div>
  );
}
