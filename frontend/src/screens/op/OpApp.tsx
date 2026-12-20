import { AlertTriangle, ArrowLeft, Camera, Check, ChevronRight, ClipboardList, Eye, EyeOff, MapPin, MoreVertical, Phone, RefreshCw, Tractor, Wifi, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router';
import { api, ApiError, newKey, setRealm, type S } from '../../api/client';
import { useApi } from '../../api/hooks';
import { ServiceName } from '../../api/shared';
import { useAuth, RequireAuth } from '../../auth/AuthContext';
import { LangToggle, Select, Textarea, useToast } from '../../components/kit';
import { EmptyState } from '../../components/ui';
import { useI18n } from '../../i18n';
import type { DictKey } from '../../i18n/dict';
import { useFmt } from '../../lib/format';
import { cacheGet, cachePut, delDraft, listDrafts, putDraft, syncNow, type StoredDraft } from '../../lib/offline';

type Job = S<'OpJobOut'>;
type Ev = S<'JobEventIn'>;

const buzz = () => { try { navigator.vibrate?.(10); } catch { /* unsupported */ } };
const BIG = 'w-full min-h-[56px] rounded-2xl text-[17px] font-semibold flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed';
const PRIMARY = `${BIG} bg-[#17452C] text-white active:bg-[#2E7D4F]`;
const SECONDARY = `${BIG} bg-white text-[#17452C] border border-[#E5E7EB]`;
const DANGER = `${BIG} bg-[#B91C1C] text-white`;
const INPUT = 'w-full min-h-[56px] rounded-xl border border-[#E5E7EB] bg-white px-4 text-[18px] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#2E7D4F]';
const CARD = 'bg-white border border-[#E5E7EB] rounded-3xl p-5 shadow-sm';

export function OpApp() {
  useEffect(() => setRealm('operator'), []);
  return (
    <Routes>
      <Route path="login" element={<OpLogin />} />
      <Route path="*" element={<RequireAuth login="/op/login" roles={['operator']}><OpShell /></RequireAuth>} />
    </Routes>
  );
}

const PHONE_KEY = 'dharti.op.phone';
function OpLogin() {
  const { t } = useI18n();
  const { me, operatorLogin } = useAuth();
  const nav = useNavigate();
  const [phone, setPhone] = useState(() => localStorage.getItem(PHONE_KEY) ?? '');
  const [pin, setPin] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (me?.role === 'operator') return <Navigate to="/op" replace />;
  return (
    <div className="min-h-[100dvh] flex items-center justify-center p-5 bg-[#F9FAFB]">
      <form className={`w-full max-w-sm ${CARD} space-y-5 op-in`} onSubmit={async (ev) => {
        ev.preventDefault();
        setBusy(true); setErr('');
        try { await operatorLogin(phone, pin); localStorage.setItem(PHONE_KEY, phone); nav('/op'); } catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); } finally { setBusy(false); }
      }}>
        <div className="flex justify-between items-center"><div className="flex items-center gap-2 text-[#17452C]"><Tractor className="w-8 h-8" /><h1 className="text-[22px] font-semibold">{t('op.login')}</h1></div><LangToggle /></div>
        <label className="block space-y-1.5"><span className="text-[15px] font-medium text-[#111827]">{t('b.phone')}</span>
          <input type="tel" inputMode="tel" autoComplete="tel" className={INPUT} value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <label className="block space-y-1.5"><span className="text-[15px] font-medium text-[#111827]">PIN</span>
          <div className="relative">
            <input type={show ? 'text' : 'password'} inputMode="numeric" pattern="[0-9]*" autoComplete="current-password" className={`${INPUT} pr-14 tracking-[0.3em]`} value={pin} onChange={(e) => setPin(e.target.value)} />
            <button type="button" aria-label={t(show ? 'op.v2.hidePin' : 'op.v2.showPin')} className="absolute right-1 top-1 w-12 h-12 flex items-center justify-center text-[#6B7280] cursor-pointer" onClick={() => setShow(!show)}>{show ? <EyeOff className="w-6 h-6" /> : <Eye className="w-6 h-6" />}</button>
          </div></label>
        {err && <p role="alert" className="text-[15px] text-[#991B1B] bg-[#FEF2F2] rounded-xl p-3">{err}</p>}
        <button className={PRIMARY} disabled={!phone || !pin || busy} onClick={buzz}>{t('login.submit')}</button>
      </form>
    </div>
  );
}

function useDrafts() {
  const [d, setD] = useState<StoredDraft[]>([]);
  const last = useRef('');
  const load = useCallback(() => {
    listDrafts().then((n) => { const j = JSON.stringify(n.map((x) => [x.draft.client_key, x.error, !!x.blob])); if (j !== last.current) { last.current = j; setD(n); } }).catch(() => {});
  }, []);
  useEffect(() => { load(); window.addEventListener('dharti-drafts', load); return () => window.removeEventListener('dharti-drafts', load); }, [load]);
  return d;
}

function useOpJobs() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [offline, setOffline] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const last = useRef('');
  const apply = (items: Job[]) => { const j = JSON.stringify(items); if (j !== last.current) { last.current = j; setJobs(items); } };
  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const r = await api.get('/api/v1/op/jobs', { query: { limit: 100 } as never });
      apply(r.items); setOffline(false); cachePut('jobs', r.items).catch(() => {});
    } catch (e) {
      if (e instanceof ApiError && e.code === 'NETWORK') { setOffline(true); apply((await cacheGet<Job[]>('jobs')) ?? []); }
    } finally { setLoaded(true); setRefreshing(false); }
  }, []);
  useEffect(() => {
    load();
    const i = setInterval(() => { if (!document.hidden) load(); }, 30_000);
    const vis = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', vis); };
  }, [load]);
  return { jobs, offline, loaded, refreshing, reload: load };
}

function localStep(job: Job, drafts: StoredDraft[]): string | null {
  let st = job.state as string, ms = job.meter_start != null, me = job.meter_end != null, ac = job.acres_done != null, done = false;
  for (const { draft, error } of drafts) {
    if (draft.job_id !== job.id || error) continue;
    if (draft.kind === 'confirm') { done = true; continue; }
    const ty = draft.event?.type;
    if (ty === 'start_travel') st = 'travelling';
    else if (ty === 'arrive') st = 'arrived';
    else if (ty === 'meter_start') ms = true;
    else if (ty === 'start_work') st = 'working';
    else if (ty === 'meter_end') me = true;
    else if (ty === 'area') ac = true;
    else if (ty === 'end_work') st = 'work_ended';
  }
  if (done) return null;
  if (st === 'assigned') return 'start_travel';
  if (st === 'travelling') return 'arrive';
  if (st === 'arrived') return ms ? 'start_work' : 'meter_start';
  if (st === 'working') return !me ? 'meter_end' : !ac ? 'area' : 'end_work';
  if (st === 'work_ended') return job.otp_sent ? 'confirm' : 'send_otp';
  return null;
}

function OpShell() {
  const { t } = useI18n();
  const { me, logout } = useAuth();
  const { jobs, offline, loaded, refreshing, reload } = useOpJobs();
  const drafts = useDrafts();
  const toast = useToast();
  const [net, setNet] = useState(navigator.onLine);
  const [menu, setMenu] = useState(false);
  const pending = drafts.filter((d) => !d.error).length;
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const push = useCallback(async () => {
    const r = await syncNow();
    if (r.rejected) toast.push(t('op.rejected'), 'error');
    if (r.applied || r.rejected) reload();
  }, [reload, t, toast]);
  useEffect(() => {
    push();
    const on = () => { setNet(true); push(); };
    const off = () => setNet(false);
    const vis = () => { if (!document.hidden) push(); };
    window.addEventListener('online', on); window.addEventListener('offline', off); document.addEventListener('visibilitychange', vis);
    const i = setInterval(() => { if (pendingRef.current > 0 && !document.hidden) push(); }, 20_000);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); document.removeEventListener('visibilitychange', vis); clearInterval(i); };
  }, [push]);
  useEffect(() => { if (pending > 0 && net) push(); }, [pending, net, push]);
  const isOff = offline || !net;
  return (
    <div className="min-h-[100dvh] bg-[#F9FAFB] max-w-lg mx-auto text-[#111827] text-[16px]">
      <header className="sticky top-0 bg-[#17452C] text-white px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] flex items-center gap-2 z-20">
        <div className="flex-1 min-w-0">
          <div className="text-[17px] font-semibold truncate">{t('op.v2.hello', { name: me?.name ?? '' })}</div>
          <div className={`mt-0.5 inline-flex items-center gap-1.5 text-[13px] px-2.5 py-0.5 rounded-full ${isOff ? 'bg-[#FEF3C7] text-[#92400E]' : 'bg-white/15'}`}>
            {isOff ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
            {isOff ? t('op.offline') : t('op.v2.online')}{pending > 0 ? ` · ${t('op.pending', { v: pending })}` : ''}
          </div>
        </div>
        <button type="button" aria-label={t('op.v2.refresh')} className="w-12 h-12 flex items-center justify-center rounded-full active:bg-white/15 cursor-pointer" onClick={() => { buzz(); reload(); push(); }}><RefreshCw className={`w-6 h-6 ${refreshing ? 'op-spin' : ''}`} /></button>
        <div className="relative">
          <button type="button" aria-label={t('op.v2.menu')} aria-expanded={menu} className="w-12 h-12 flex items-center justify-center rounded-full active:bg-white/15 cursor-pointer" onClick={() => setMenu(!menu)}><MoreVertical className="w-6 h-6" /></button>
          {menu && (<>
            <div className="fixed inset-0 z-30" onClick={() => setMenu(false)} />
            <div className="absolute right-0 top-14 z-40 w-56 bg-white text-[#111827] rounded-2xl shadow-lg border border-[#E5E7EB] p-2 space-y-1 op-in">
              <div className="flex items-center justify-center min-h-12"><LangToggle /></div>
              <Link to="/op/change-pin" className="flex items-center min-h-12 rounded-xl px-3 text-[16px] active:bg-[#F3F4F6]" onClick={() => setMenu(false)}>{t('op.v2.changePin')}</Link>
              <button type="button" className="w-full min-h-12 rounded-xl text-left px-3 text-[16px] text-[#991B1B] active:bg-[#F3F4F6] cursor-pointer" onClick={logout}>{t('common.signout')}</button>
            </div>
          </>)}
        </div>
      </header>
      <main className="p-4 pb-[calc(9rem+env(safe-area-inset-bottom))]">
        <Routes>
          <Route index element={<JobList jobs={jobs} drafts={drafts} loaded={loaded} />} />
          <Route path="job/:id" element={<JobFlow jobs={jobs} drafts={drafts} loaded={loaded} after={push} />} />
          <Route path="change-pin" element={<ChangePin online={net} />} />
        </Routes>
      </main>
    </div>
  );
}

function ChangePin({ online }: { online: boolean }) {
  const { t } = useI18n();
  const { changePassword } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = current.length >= 4 && /^[0-9]{4,6}$/.test(next) && !!confirm;
  return (
    <div className="space-y-4">
      <Link to="/op" className="inline-flex min-h-12 items-center gap-2 text-[#17452C]"><ArrowLeft className="w-5 h-5" />{t('op.v2.back')}</Link>
      <form className={`${CARD} space-y-4`} onSubmit={async (event) => {
        event.preventDefault();
        if (busy || !online || !valid) return;
        if (next !== confirm) { toast.push(t('op.v2.pinMismatch'), 'error'); return; }
        setBusy(true);
        try {
          await changePassword(current, next);
          toast.push(t('common.saved'), 'success');
          navigate('/op', { replace: true });
        } catch (error) {
          toast.error(error);
        } finally {
          setBusy(false);
        }
      }}>
        <h1 className="text-xl font-semibold">{t('op.v2.changePin')}</h1>
        <label className="block space-y-1.5"><span>{t('op.v2.currentPin')}</span>
          <input className={INPUT} type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} value={current} onChange={(event) => setCurrent(event.target.value.replace(/\D/g, ''))} />
        </label>
        <label className="block space-y-1.5"><span>{t('op.v2.newPin')}</span>
          <input className={INPUT} type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={next} onChange={(event) => setNext(event.target.value.replace(/\D/g, ''))} />
        </label>
        <label className="block space-y-1.5"><span>{t('op.v2.confirmPin')}</span>
          <input className={INPUT} type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={confirm} onChange={(event) => setConfirm(event.target.value.replace(/\D/g, ''))} />
        </label>
        {!online && <p role="status">{t('op.offline')}</p>}
        <button type="submit" className={PRIMARY} disabled={busy || !online || !valid}>{busy ? t('op.v2.saving') : t('b.save')}</button>
      </form>
    </div>
  );
}

const STEPS = ['start_travel', 'arrive', 'meter_start', 'start_work', 'meter_end', 'area', 'end_work', 'confirm'] as const;
const stepIdx = (s: string | null) => (s === 'send_otp' ? 7 : s ? STEPS.indexOf(s as (typeof STEPS)[number]) : STEPS.length);

function Skeleton() {
  return <div className="space-y-4" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="op-skel rounded-3xl h-[132px]" />)}</div>;
}

function JobCard({ j, drafts }: { j: Job; drafts: StoredDraft[] }) {
  const { t, pick } = useI18n();
  const fmt = useFmt();
  const nav = useNavigate();
  const step = localStep(j, drafts);
  return (
    <button type="button" onClick={() => { buzz(); nav(`/op/job/${j.id}`); }} className={`${CARD} w-full text-left flex gap-4 items-start active:scale-[0.99] active:bg-[#F3F4F6] transition cursor-pointer op-in`}>
      <div className="w-14 h-14 shrink-0 rounded-2xl bg-[#E8F3EC] text-[#17452C] flex items-center justify-center"><Tractor className="w-8 h-8" /></div>
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex justify-between gap-2"><b className="text-[18px] truncate">{j.farmer.name}</b><ChevronRight className="w-6 h-6 text-[#6B7280] shrink-0" /></div>
        <div className="text-[16px] text-[#374151]"><ServiceName code={j.service_code} /> · {pick(j.farmer.village, j.farmer.village_hi)}</div>
        <div className="text-[15px] text-[#6B7280]">{fmt.time(j.window_start)}–{fmt.time(j.window_end)} · {fmt.acres(j.field.acres)}</div>
        <div className="text-[14px] text-[#6B7280] truncate">{j.machine.name}{j.implement ? ` + ${j.implement.name}` : ''}</div>
        <div className="pt-1"><span className={`inline-flex items-center min-h-8 px-3 rounded-full text-[14px] font-medium ${step ? 'bg-[#E8F3EC] text-[#17452C]' : 'bg-[#F3F4F6] text-[#4B5563]'}`}>{step ? t(`op.step.${step}` as DictKey) : t('op.done')}</span></div>
      </div>
    </button>
  );
}

function JobList({ jobs, drafts, loaded }: { jobs: Job[]; drafts: StoredDraft[]; loaded: boolean }) {
  const { t } = useI18n();
  const rejected = drafts.filter((d) => d.error);
  const day = (iso: string) => { const d = new Date(iso); return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate(); };
  const n = new Date(); const today = n.getFullYear() * 10000 + n.getMonth() * 100 + n.getDate();
  const todays = jobs.filter((j) => day(j.window_start) <= today);
  const later = jobs.filter((j) => day(j.window_start) > today);
  const section = (title: string, list: Job[]) => list.length > 0 && (
    <section className="space-y-3"><h2 className="text-[20px] font-semibold text-[#17452C] px-1">{title} <span className="text-[#6B7280] text-[16px] font-normal">({list.length})</span></h2>{list.map((j) => <JobCard key={j.id} j={j} drafts={drafts} />)}</section>
  );
  return (
    <div className="space-y-6">
      {!loaded && jobs.length === 0 ? <Skeleton /> : jobs.length === 0 ? <div className={CARD}><EmptyState icon={ClipboardList} title={t('op.noJobs')} description={t('l6.op.noJobsHint')} /></div> : (<>
        {section(t('op.v2.sectionToday'), todays)}
        {section(t('op.v2.upcoming'), later)}
      </>)}
      {rejected.length > 0 && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-3xl p-5 space-y-3">
          <b className="text-[17px] text-[#991B1B] flex items-center gap-2"><AlertTriangle className="w-5 h-5" />{t('op.rejected')}</b>
          {rejected.map((d) => (
            <div key={d.draft.client_key} className="flex items-center justify-between gap-3 text-[15px]">
              <span className="min-w-0 break-words">{d.draft.event?.type ?? d.draft.kind}: {d.error}</span>
              <button type="button" className="min-h-12 px-4 rounded-xl bg-white border border-[#FECACA] text-[#991B1B] font-medium cursor-pointer shrink-0" onClick={() => delDraft(d.draft.client_key)}>{t('op.discard')}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function gps(): Promise<S<'GeoPoint'> | undefined> {
  return new Promise((res) => {
    if (!navigator.geolocation) return res(undefined);
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy_m: p.coords.accuracy }),
      () => res(undefined), { timeout: 3000, maximumAge: 60_000 });
  });
}

// Temporarily off: operators are not asked for photos. Flip to true to bring meter/field/farmer/breakdown photos back.
const PHOTOS = false;
const UPLOADABLE = new Set(['image/jpeg', 'image/png', 'image/webp']);

async function compress(f: File): Promise<File> {
  try {
    if (!f.type.startsWith('image/')) return f;
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    if (k === 1 && f.size < 600_000 && UPLOADABLE.has(f.type)) { bmp.close(); return f; }
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.8));
    if (!blob || (blob.size >= f.size && UPLOADABLE.has(f.type))) return f;
    return new File([blob], (f.name.replace(/\.[^.]+$/, '') || 'photo') + '.jpg', { type: 'image/jpeg' });
  } catch { return f; }
}

function PhotoInput({ onFile, label }: { onFile: (f: File | null) => void; label: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const [url, setUrl] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return (
    <div className="space-y-2">
      <span className="text-[15px] font-medium">{label}</span>
      <input ref={ref} type="file" accept="image/*" capture="environment" className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0] ?? null;
        e.target.value = '';
        if (!f) return;
        const c = await compress(f);
        if (!UPLOADABLE.has(c.type) || c.size > 5_000_000) { toast.error(new Error(t('op.v2.badPhoto'))); return; }
        setUrl(URL.createObjectURL(c)); onFile(c);
      }} />
      {url && <img src={url} alt="" className="w-full h-48 object-cover rounded-2xl border border-[#E5E7EB] op-in" />}
      <button type="button" className={SECONDARY} onClick={() => { buzz(); ref.current?.click(); }}><Camera className="w-6 h-6" />{t(url ? 'op.v2.retake' : 'op.v2.takePhoto')}</button>
    </div>
  );
}

function Big({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-1.5"><span className="text-[15px] font-medium">{label}</span>{children}</label>;
}

function JobFlow({ jobs, drafts, loaded, after }: { jobs: Job[]; drafts: StoredDraft[]; loaded: boolean; after: () => void }) {
  const { id = '' } = useParams();
  const { t, e, pick } = useI18n();
  const toast = useToast();
  const nav = useNavigate();
  const enums = useApi('/api/v1/meta/enums', {}, { staleTime: Infinity });
  const job = jobs.find((j) => j.id === id);
  const step = job ? localStep(job, drafts) : null;
  const [val, setVal] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [photoKey, setPhotoKey] = useState(0);
  const [unit, setUnit] = useState('');
  const [reason, setReason] = useState('');
  const [mins, setMins] = useState('');
  const [otp, setOtp] = useState('');
  const [mode, setMode] = useState<'otp' | 'photo' | 'refuse'>('otp');
  const [otpSent, setOtpSent] = useState(false);
  const [panel, setPanel] = useState<'' | 'downtime' | 'breakdown'>('');
  const [busy, setBusy] = useState(false);
  if (!job) return loaded ? <p className="text-center py-8">{t('op.noJobs')}</p> : <Skeleton />;

  const reset = () => { setVal(''); setFile(null); setReason(''); setMins(''); setPanel(''); setPhotoKey((k) => k + 1); };
  const queue = async (draft: Omit<S<'SyncDraft'>, 'client_key' | 'created_at'>, blob?: File | null, field?: 'event' | 'confirm' | 'breakdown', purpose?: S<'MediaPurpose'>) => {
    const key = newKey();
    const part = (draft as unknown as Record<string, { client_key?: string } | undefined>)[field ?? draft.kind];
    if (part) part.client_key = key;
    await putDraft({ draft: { ...draft, client_key: key, created_at: new Date().toISOString() } as S<'SyncDraft'>, ...(blob && field ? { blob, blobField: field, ...(purpose ? { blobPurpose: purpose } : {}) } : {}) });
    reset(); after();
  };
  const event = async (type: S<'JobEventType'>, extra: Partial<Ev> = {}, photo?: File | null, purpose: S<'MediaPurpose'> = 'meter_photo') => {
    buzz(); setBusy(true);
    try {
      const g = await gps();
      await queue({ kind: 'event', job_id: job.id, event: { type, at: new Date().toISOString(), ...(g ? { gps: g } : {}), ...extra } as Ev }, photo, 'event', purpose);
    } finally { setBusy(false); }
  };
  const online = async <T,>(fn: () => Promise<T>) => {
    buzz(); setBusy(true);
    try {
      await syncNow();
      const left = (await listDrafts()).filter((d) => d.draft.job_id === job.id);
      if (left.length) { toast.error(new Error(left.find((d) => d.error)?.error ?? t('op.v2.syncFirst'))); return; }
      await fn(); after();
    } catch (err) { toast.error(err); } finally { setBusy(false); }
  };

  const act = (label: string, onClick: () => void, disabled = false, cls = PRIMARY) => (
    <button type="button" className={cls} disabled={busy || disabled} onClick={onClick}>{busy ? t('op.v2.saving') : label}</button>
  );
  const stepLabel = step ? t(`op.step.${step}` as DictKey) : t('op.done');
  let body: ReactNode = null;
  let action: ReactNode = null;
  switch (step) {
    case 'start_travel': case 'arrive': case 'start_work': case 'end_work':
      action = act(stepLabel, () => event(step)); break;
    case 'meter_start': case 'meter_end':
      body = (<div className="space-y-5">
        <Big label={t('op.meter')}><input inputMode="decimal" className={`${INPUT} text-[28px] font-semibold`} value={val} onChange={(ev) => setVal(ev.target.value)} /></Big>
        {PHOTOS && <PhotoInput key={photoKey} label={t('op.meterPhoto')} onFile={setFile} />}
      </div>);
      action = act(stepLabel, () => event(step, { meter_value: val }, file), !val || (PHOTOS && !file)); break;
    case 'area':
      body = (<div className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <Big label={t('farmers.area')}><input inputMode="decimal" className={`${INPUT} text-[28px] font-semibold`} value={val} onChange={(ev) => setVal(ev.target.value)} /></Big>
          <Big label={t('farmers.unit')}><Select className="min-h-[56px] text-[18px]" value={unit} onChange={(ev) => setUnit(ev.target.value)}><option value="" />{(enums.data?.land_units ?? []).map((u) => <option key={u} value={u}>{e('land_unit', u)}</option>)}</Select></Big>
        </div>
        {PHOTOS && <PhotoInput key={photoKey} label={t('op.fieldPhoto')} onFile={setFile} />}
      </div>);
      action = act(stepLabel, () => event('area', { area_value: val, area_unit: unit as S<'LandUnit'> }, file, 'field_photo'), !val || !unit || (PHOTOS && !file)); break;
    case 'send_otp': case 'confirm':
      body = (<div className="space-y-5">
        <div className={`grid ${PHOTOS ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
          {(PHOTOS ? ['otp', 'photo', 'refuse'] as const : ['otp', 'refuse'] as const).map((m) => <button key={m} type="button" className={`min-h-12 rounded-xl text-[15px] font-medium cursor-pointer border ${mode === m ? 'bg-[#17452C] text-white border-[#17452C]' : 'bg-white text-[#111827] border-[#E5E7EB]'}`} onClick={() => setMode(m)}>{t(`op.mode.${m}` as DictKey)}</button>)}
        </div>
        {mode === 'otp' && (<>
          <button type="button" className={SECONDARY} disabled={busy} onClick={() => online(async () => { await api.post('/api/v1/op/jobs/{job_id}/otp', { path: { job_id: job.id } }); setOtpSent(true); toast.push(t('op.otpSent')); })}>{t('op.sendOtp')}</button>
          {(otpSent || job.otp_sent) && <Big label="OTP"><input inputMode="numeric" autoComplete="one-time-code" className={`${INPUT} text-[32px] tracking-[0.5em] text-center`} maxLength={4} value={otp} onChange={(ev) => setOtp(ev.target.value)} /></Big>}
        </>)}
        {mode === 'photo' && <PhotoInput key={photoKey} label={t('op.farmerPhoto')} onFile={setFile} />}
        {mode === 'refuse' && <Big label={t('b.reason')}><Textarea className="min-h-28 text-[17px]" value={reason} onChange={(ev) => setReason(ev.target.value)} /></Big>}
      </div>);
      if (mode === 'otp') action = act(t('op.confirm'), () => online(async () => { await api.post('/api/v1/op/jobs/{job_id}/confirm', { path: { job_id: job.id }, body: { method: 'otp', otp, client_key: newKey() } }); nav('/op'); }), otp.length < 4 || !(otpSent || job.otp_sent));
      else if (mode === 'photo') action = act(t('op.confirm'), async () => { buzz(); await queue({ kind: 'confirm', job_id: job.id, confirm: { method: 'tap_photo' } as S<'JobConfirmIn'> }, file, 'confirm', 'farmer_photo'); nav('/op'); }, !file);
      else action = act(t('op.mode.refuse'), async () => { buzz(); await queue({ kind: 'confirm', job_id: job.id, confirm: { method: 'refused', refusal_reason: reason } as S<'JobConfirmIn'> }); nav('/op'); }, !reason, DANGER);
      break;
    default:
      body = <p className="text-center text-[18px] text-[#4B5563] py-6 flex items-center justify-center gap-2"><Check className="w-6 h-6 text-[#2E7D4F]" />{t('op.done')}</p>;
  }
  const idx = stepIdx(step);
  const showDown = job.state === 'working' && !!step;

  return (
    <div className="space-y-4">
      <button type="button" className="min-h-12 inline-flex items-center gap-2 text-[16px] font-medium text-[#17452C] cursor-pointer" onClick={() => nav('/op')}><ArrowLeft className="w-5 h-5" />{t('op.v2.back')}</button>
      <div className={`${CARD} space-y-2`}>
        <b className="text-[22px] block">{job.farmer.name}</b>
        <div className="text-[16px] text-[#374151]"><ServiceName code={job.service_code} /> · {pick(job.farmer.village, job.farmer.village_hi)}</div>
        <div className="text-[15px] text-[#6B7280]">{job.field.label} · {job.field.raw}</div>
        <div className="grid grid-cols-2 gap-3 pt-2">
          <a className="min-h-12 rounded-xl bg-[#E8F3EC] text-[#17452C] font-medium flex items-center justify-center gap-2" href={`tel:${job.farmer.phone}`} aria-label={t('op.v2.call')}><Phone className="w-5 h-5" />{t('op.v2.call')}</a>
          {job.field.lat != null ? <a className="min-h-12 rounded-xl bg-[#E8F3EC] text-[#17452C] font-medium flex items-center justify-center gap-2" href={`https://www.google.com/maps?q=${job.field.lat},${job.field.lng}`} target="_blank" rel="noreferrer"><MapPin className="w-5 h-5" />{t('op.map')}</a> : <span />}
        </div>
      </div>
      <div aria-label={t('op.v2.stepOf', { a: Math.min(idx + 1, STEPS.length), b: STEPS.length })}>
        <div className="flex gap-1.5">{STEPS.map((s, i) => <div key={s} className={`h-2 flex-1 rounded-full transition-colors duration-300 ${i < idx ? 'bg-[#2E7D4F]' : i === idx ? 'bg-[#17452C]' : 'bg-[#E5E7EB]'}`} />)}</div>
        <div className="mt-2 text-[14px] text-[#6B7280]">{t('op.v2.stepOf', { a: Math.min(idx + 1, STEPS.length), b: STEPS.length })}</div>
      </div>
      <div key={step ?? 'done'} className="op-in space-y-5">
        <h2 className="font-semibold text-[24px] text-[#17452C]">{stepLabel}</h2>
        {body}
      </div>
      <div className="space-y-3 pt-2">
        {showDown && <button type="button" className={SECONDARY} onClick={() => setPanel(panel === 'downtime' ? '' : 'downtime')}>{t('op.downtime')}</button>}
        {panel === 'downtime' && (
          <div className={`${CARD} space-y-4 op-in`}>
            <Select className="min-h-[56px] text-[18px]" value={reason} onChange={(ev) => setReason(ev.target.value)}><option value="" />{(enums.data?.downtime_reasons ?? []).map((r) => <option key={r} value={r}>{e('downtime_reason', r)}</option>)}</Select>
            <input inputMode="numeric" className={INPUT} placeholder={t('jobs.minutes')} value={mins} onChange={(ev) => setMins(ev.target.value)} />
            <button type="button" className={PRIMARY} disabled={busy || !reason || !mins} onClick={() => event('downtime', { downtime_reason: reason as S<'DowntimeReason'>, downtime_minutes: Number(mins) })}>{t('b.save')}</button>
          </div>
        )}
        <button type="button" className={`${BIG} bg-white text-[#B91C1C] border border-[#FECACA]`} onClick={() => setPanel(panel === 'breakdown' ? '' : 'breakdown')}><AlertTriangle className="w-5 h-5" />{t('op.breakdown')}</button>
        {panel === 'breakdown' && (
          <div className={`${CARD} space-y-4 op-in`}>
            <Textarea className="min-h-28 text-[17px]" placeholder={t('b.reason')} value={reason} onChange={(ev) => setReason(ev.target.value)} />
            {PHOTOS && <PhotoInput key={photoKey} label={t('jobs.photo')} onFile={setFile} />}
            <button type="button" className={DANGER} disabled={busy || !reason} onClick={async () => {
              buzz();
              const g = await gps();
              await queue({ kind: 'breakdown', job_id: job.id, breakdown: { resource_id: job.machine.id, job_id: job.id, reason, ...(g ? { gps: g } : {}) } as S<'BreakdownIn'> }, file, 'breakdown', 'breakdown');
              toast.push(t('op.breakdownSent'));
            }}>{t('op.breakdown')}</button>
          </div>
        )}
      </div>
      {action && (
        <div className="fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur border-t border-[#E5E7EB]">
          <div className="max-w-lg mx-auto px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{action}</div>
        </div>
      )}
    </div>
  );
}
