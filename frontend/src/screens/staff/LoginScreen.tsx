import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { Tractor, Leaf, Mic, CalendarCheck, Receipt, User, Lock, Eye, EyeOff, ShieldCheck } from 'lucide-react';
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
  const [show, setShow] = useState(false);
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
    <div className="min-h-screen grid lg:grid-cols-[1fr_1fr] bg-white">
      <aside className="hidden lg:flex relative flex-col justify-between p-10 text-white overflow-hidden bg-[linear-gradient(160deg,#2f6b3f_0%,#17452C_55%,#0e2b1b_100%)]">
        <div className="absolute inset-0 opacity-25 bg-[repeating-linear-gradient(115deg,transparent_0,transparent_28px,rgba(255,255,255,.35)_29px,transparent_31px)]" />
        <div className="relative w-11 h-11 rounded-full bg-white/15 flex items-center justify-center"><Leaf className="w-5 h-5" /></div>
        <div className="relative max-w-md">
          <h2 className="text-[38px] leading-[1.1] font-bold">Field-to-khata operations, in one place.</h2>
          <div className="w-12 h-0.5 bg-white/70 my-5" />
          <p className="text-[14px] text-white/80">Review Hindi voice-note requests, lock tractor and implement capacity without double-booking, and settle small-tool deposits cleanly.</p>
        </div>
        <div className="relative grid grid-cols-3 gap-4 rounded-xl bg-black/25 backdrop-blur p-4 text-[12px]">
          <div><Mic className="w-4 h-4 mb-1" /><b className="block">Voice-First Intake</b><span className="text-white/70">Hindi voice notes to drafts</span></div>
          <div><CalendarCheck className="w-4 h-4 mb-1" /><b className="block">Zero Double-Book</b><span className="text-white/70">Atomic fleet and staff slots</span></div>
          <div><Receipt className="w-4 h-4 mb-1" /><b className="block">Verified Khata</b><span className="text-white/70">Clear farmer ledgers</span></div>
        </div>
      </aside>
      <main className="relative flex flex-col bg-[#F9FAFB] min-h-screen">
        <div className="flex items-center justify-between px-6 py-4 text-[11px] font-medium text-[#374151]">
          <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-[#17452C]" />Indore Hub Online</span>
          <LangToggle />
        </div>
        <div className="flex-1 flex items-center justify-center p-6">
          <form onSubmit={submit} className="w-full max-w-sm space-y-4">
            <div className="flex flex-col items-center text-center mb-2">
              <div className="w-12 h-12 rounded-xl bg-[#17452C] text-white flex items-center justify-center mb-2"><Tractor className="w-6 h-6" /></div>
              <span className="text-[17px] font-semibold text-[#111827]">{t('app.name')}</span>
              <h1 className="text-[24px] font-bold text-[#111827] mt-6">Welcome Back!</h1>
              <p className="text-[12.5px] text-[#6B7280]">{t('login.title')} to continue to your hub workspace.</p>
            </div>
            <div>
              <Label>{t('login.username')}</Label>
              <div className="relative">
                <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280]" />
                <Input className="pl-9" name="username" autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} required />
              </div>
            </div>
            <div>
              <Label>{t('login.password')}</Label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280]" />
                <Input className="pl-9 pr-10" name="password" type={show ? 'text' : 'password'} autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} required />
                <button type="button" aria-label="Toggle password" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B7280]">
                  {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            {err && <div role="alert" className="text-[12.5px] text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">{err}</div>}
            <Button type="submit" variant="primary" className="w-full py-2.5" disabled={busy}>{t('login.submit')} &rarr;</Button>
            <Link to="/op/login" className="block text-center text-[12.5px] text-[#17452C] underline">{t('login.operatorLink')}</Link>
            <div className="flex items-start gap-3 rounded-xl border border-[#E5E7EB] bg-white p-3 text-[12px] text-[#6B7280]">
              <ShieldCheck className="w-4 h-4 mt-0.5 text-[#17452C] shrink-0" />
              <span><b className="text-[#111827]">Role-based hub access</b><br />Owner, Manager, Mechanic and Operator PWA. Farmers use WhatsApp + OTP and never log in.</span>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
