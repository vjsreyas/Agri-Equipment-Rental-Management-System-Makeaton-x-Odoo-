import { Tractor } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router';
import { api, ApiError, newKey, setRealm, type S } from '../../api/client';
import { useApi } from '../../api/hooks';
import { ServiceName } from '../../api/shared';
import { useAuth, RequireAuth } from '../../auth/AuthContext';
import { Field } from '../../components/data';
import { Input, LangToggle, Select, Textarea, useToast } from '../../components/kit';
import { ClipboardList } from 'lucide-react';
import { Button, EmptyState, StatusTag } from '../../components/ui';
import { useI18n } from '../../i18n';
import type { DictKey } from '../../i18n/dict';
import { useFmt } from '../../lib/format';
import { cacheGet, cachePut, delDraft, listDrafts, putDraft, syncNow, type StoredDraft } from '../../lib/offline';

type Job = S<'OpJobOut'>;
type Ev = S<'JobEventIn'>;

export function OpApp() {
  useEffect(() => setRealm('operator'), []);
  return (
    <Routes>
      <Route path="login" element={<OpLogin />} />
      <Route path="*" element={<RequireAuth login="/op/login" roles={['operator']}><OpShell /></RequireAuth>} />
    </Routes>
  );
}

function OpLogin() {
  const { t } = useI18n();
  const { me, operatorLogin } = useAuth();
  const nav = useNavigate();
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  if (me?.role === 'operator') return <Navigate to="/op" replace />;
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#F9FAFB]">
      <form className="w-full max-w-sm bg-white border border-[#E5E7EB] rounded-xl shadow-sm p-5 space-y-4" onSubmit={async (ev) => {
        ev.preventDefault();
        try { await operatorLogin(phone, pin); nav('/op'); } catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); }
      }}>
        <div className="flex justify-between items-center"><div className="flex items-center gap-2 text-[#17452C]"><Tractor className="w-6 h-6" /><h1 className="text-[18px] font-semibold">{t('op.login')}</h1></div><LangToggle /></div>
        <Field label={t('b.phone')}><Input inputMode="tel" autoComplete="tel" className="py-3 text-[15px]" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        <Field label="PIN"><Input type="password" inputMode="numeric" className="py-3 text-[15px] tracking-widest" value={pin} onChange={(e) => setPin(e.target.value)} /></Field>
        {err && <p className="text-[13px] text-[#991B1B]">{err}</p>}
        <Button variant="primary" className="w-full py-3 text-[15px]" disabled={!phone || !pin}>{t('login.submit')}</Button>
      </form>
    </div>
  );
}

function useDrafts() {
  const [d, setD] = useState<StoredDraft[]>([]);
  const load = useCallback(() => { listDrafts().then(setD); }, []);
  useEffect(() => { load(); window.addEventListener('dharti-drafts', load); return () => window.removeEventListener('dharti-drafts', load); }, [load]);
  return d;
}

function useOpJobs() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [offline, setOffline] = useState(false);
  const load = useCallback(async () => {
    try {
      const r = await api.get('/api/v1/op/jobs', { query: { limit: 100 } as never });
      setJobs(r.items); setOffline(false); cachePut('jobs', r.items);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'NETWORK') { setOffline(true); setJobs((await cacheGet<Job[]>('jobs')) ?? []); }
    }
  }, []);
  useEffect(() => { load(); const i = setInterval(load, 30_000); return () => clearInterval(i); }, [load]);
  return { jobs, offline, reload: load };
}

/** Mirrors the server's one-step flow so the next step shows while offline. */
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
  const { jobs, offline, reload } = useOpJobs();
  const drafts = useDrafts();
  const toast = useToast();
  const push = useCallback(async () => {
    const r = await syncNow();
    if (r.rejected) toast.push(t('op.rejected'), 'error');
    reload();
  }, [reload, t, toast]);
  useEffect(() => {
    push();
    window.addEventListener('online', push);
    const i = setInterval(push, 20_000);
    return () => { window.removeEventListener('online', push); clearInterval(i); };
  }, [push]);
  const pending = drafts.filter((d) => !d.error).length;
  return (
    <div className="min-h-screen bg-[#F9FAFB] max-w-lg mx-auto">
      <header className="sticky top-0 bg-[#17452C] text-white px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] flex items-center gap-2 z-10">
        <b className="flex-1 truncate">{me?.name}</b>
        {(offline || !navigator.onLine) && <StatusTag tone="amber" label={t('op.offline')} />}
        {pending > 0 && <StatusTag tone="blue" label={t('op.pending', { v: pending })} />}
        <LangToggle />
        <button type="button" className="text-[12px] underline cursor-pointer min-h-8 px-1" onClick={logout}>{t('common.signout')}</button>
      </header>
      <main className="p-3">
        <Routes>
          <Route index element={<JobList jobs={jobs} drafts={drafts} />} />
          <Route path="job/:id" element={<JobFlow jobs={jobs} drafts={drafts} after={push} />} />
        </Routes>
      </main>
    </div>
  );
}

function JobList({ jobs, drafts }: { jobs: Job[]; drafts: StoredDraft[] }) {
  const { t, pick } = useI18n();
  const fmt = useFmt();
  const nav = useNavigate();
  const rejected = drafts.filter((d) => d.error);
  return (
    <div className="space-y-3">
      {jobs.length === 0 && <div className="bg-white border border-[#E5E7EB] rounded-lg"><EmptyState icon={ClipboardList} title={t('op.noJobs')} description={t('l6.op.noJobsHint')} /></div>}
      {jobs.map((j) => (
        <button key={j.id} type="button" onClick={() => nav(`/op/job/${j.id}`)} className="w-full text-left bg-white border border-[#E5E7EB] rounded-xl p-4 shadow-sm active:bg-[#F3F4F6] cursor-pointer">
          <div className="flex justify-between"><b>{j.farmer.name}</b><span className="text-[12px] text-[#6B7280]">{fmt.time(j.window_start)}–{fmt.time(j.window_end)}</span></div>
          <div className="text-[13px] text-[#4B5563]"><ServiceName code={j.service_code} /> · {pick(j.farmer.village, j.farmer.village_hi)} · {fmt.acres(j.field.acres)}</div>
          <div className="text-[12px] text-[#6B7280] mt-1">{j.machine.name}{j.implement ? ` + ${j.implement.name}` : ''}</div>
          {localStep(j, drafts) && <div className="mt-2"><StatusTag tone="emerald" label={t(`op.step.${localStep(j, drafts)}` as DictKey)} /></div>}
        </button>
      ))}
      {rejected.length > 0 && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-3 space-y-2">
          <b className="text-[13px] text-[#991B1B]">{t('op.rejected')}</b>
          {rejected.map((d) => (
            <div key={d.draft.client_key} className="flex items-center justify-between gap-2 text-[12px]">
              <span>{d.draft.event?.type ?? d.draft.kind}: {d.error}</span>
              <Button size="sm" onClick={() => delDraft(d.draft.client_key)}>{t('op.discard')}</Button>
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

function PhotoInput({ onFile, label }: { onFile: (f: File | null) => void; label: string }) {
  return (
    <Field label={label}>
      <input type="file" accept="image/*" capture="environment" onChange={(e) => onFile(e.target.files?.[0] ?? null)} className="block w-full text-[13px]" />
    </Field>
  );
}

function JobFlow({ jobs, drafts, after }: { jobs: Job[]; drafts: StoredDraft[]; after: () => void }) {
  const { id = '' } = useParams();
  const { t, e, pick } = useI18n();
  const toast = useToast();
  const nav = useNavigate();
  const enums = useApi('/api/v1/meta/enums', {}, { staleTime: Infinity });
  const job = jobs.find((j) => j.id === id);
  const step = job ? localStep(job, drafts) : null;
  const [val, setVal] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [unit, setUnit] = useState('');
  const [reason, setReason] = useState('');
  const [mins, setMins] = useState('');
  const [otp, setOtp] = useState('');
  const [mode, setMode] = useState<'otp' | 'photo' | 'refuse'>('otp');
  const [otpSent, setOtpSent] = useState(false);
  const [panel, setPanel] = useState<'' | 'downtime' | 'breakdown'>('');
  const [busy, setBusy] = useState(false);
  if (!job) return <p className="text-center py-8">{t('common.loading')}</p>;

  const reset = () => { setVal(''); setFile(null); setReason(''); setMins(''); setPanel(''); };
  const queue = async (draft: Omit<S<'SyncDraft'>, 'client_key' | 'created_at'>, blob?: File | null, field?: 'event' | 'confirm' | 'breakdown', purpose?: S<'MediaPurpose'>) => {
    const key = newKey();
    const part = (draft as unknown as Record<string, { client_key?: string } | undefined>)[field ?? draft.kind];
    if (part) part.client_key = key;
    await putDraft({ draft: { ...draft, client_key: key, created_at: new Date().toISOString() } as S<'SyncDraft'>, ...(blob && field ? { blob, blobField: field, ...(purpose ? { blobPurpose: purpose } : {}) } : {}) });
    reset(); after();
  };
  const event = async (type: S<'JobEventType'>, extra: Partial<Ev> = {}, photo?: File | null) => {
    setBusy(true);
    const g = await gps();
    await queue({ kind: 'event', job_id: job.id, event: { type, at: new Date().toISOString(), ...(g ? { gps: g } : {}), ...extra } as Ev }, photo, 'event', 'meter_photo');
    setBusy(false);
  };
  const online = async <T,>(fn: () => Promise<T>) => { setBusy(true); try { await fn(); after(); } catch (err) { toast.error(err); } finally { setBusy(false); } };

  const stepUi = () => {
    switch (step) {
      case 'start_travel': case 'arrive': case 'start_work': case 'end_work':
        return <Button variant="primary" size="md" className="w-full py-4 text-[16px]" disabled={busy} onClick={() => event(step)}>{t(`op.step.${step}` as DictKey)}</Button>;
      case 'meter_start': case 'meter_end':
        return (<div className="space-y-3">
          <Field label={t('op.meter')}><Input inputMode="decimal" value={val} onChange={(ev) => setVal(ev.target.value)} /></Field>
          <PhotoInput label={t('op.meterPhoto')} onFile={setFile} />
          <Button variant="primary" className="w-full py-4" disabled={busy || !val || !file} onClick={() => event(step, { meter_value: val }, file)}>{t(`op.step.${step}` as DictKey)}</Button>
        </div>);
      case 'area':
        return (<div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('farmers.area')}><Input inputMode="decimal" value={val} onChange={(ev) => setVal(ev.target.value)} /></Field>
            <Field label={t('farmers.unit')}>
              <Select value={unit} onChange={(ev) => setUnit(ev.target.value)}><option value="" />{(enums.data?.land_units ?? []).map((u) => <option key={u} value={u}>{e('land_unit', u)}</option>)}</Select>
            </Field>
          </div>
          <Button variant="primary" className="w-full py-4" disabled={busy || !val || !unit} onClick={() => event('area', { area_value: val, area_unit: unit as S<'LandUnit'> })}>{t('op.step.area')}</Button>
        </div>);
      case 'send_otp': case 'confirm':
        return (<div className="space-y-3">
          <div className="flex gap-1">
            {(['otp', 'photo', 'refuse'] as const).map((m) => <Button key={m} size="sm" variant={mode === m ? 'primary' : 'secondary'} onClick={() => setMode(m)}>{t(`op.mode.${m}` as DictKey)}</Button>)}
          </div>
          {mode === 'otp' && (<>
            <Button className="w-full" disabled={busy} onClick={() => online(async () => { await api.post('/api/v1/op/jobs/{job_id}/otp', { path: { job_id: job.id } }); setOtpSent(true); toast.push(t('op.otpSent')); })}>{t('op.sendOtp')}</Button>
            {(otpSent || job.otp_sent) && (<>
              <Field label="OTP"><Input inputMode="numeric" maxLength={4} value={otp} onChange={(ev) => setOtp(ev.target.value)} /></Field>
              <Button variant="primary" className="w-full py-4" disabled={busy || otp.length < 4} onClick={() => online(async () => { await api.post('/api/v1/op/jobs/{job_id}/confirm', { path: { job_id: job.id }, body: { method: 'otp', otp, client_key: newKey() } }); nav('/op'); })}>{t('op.confirm')}</Button>
            </>)}
          </>)}
          {mode === 'photo' && (<>
            <PhotoInput label={t('op.farmerPhoto')} onFile={setFile} />
            <Button variant="primary" className="w-full py-4" disabled={busy || !file} onClick={async () => { await queue({ kind: 'confirm', job_id: job.id, confirm: { method: 'tap_photo' } as S<'JobConfirmIn'> }, file, 'confirm', 'field_photo'); nav('/op'); }}>{t('op.confirm')}</Button>
          </>)}
          {mode === 'refuse' && (<>
            <Field label={t('b.reason')}><Textarea value={reason} onChange={(ev) => setReason(ev.target.value)} /></Field>
            <Button variant="danger" className="w-full py-4" disabled={busy || !reason} onClick={async () => { await queue({ kind: 'confirm', job_id: job.id, confirm: { method: 'refused', refusal_reason: reason } as S<'JobConfirmIn'> }); nav('/op'); }}>{t('op.mode.refuse')}</Button>
          </>)}
        </div>);
      default:
        return <p className="text-center text-[#4B5563]">{t('op.done')}</p>;
    }
  };

  return (
    <div className="space-y-3">
      <Button size="sm" variant="ghost" onClick={() => nav('/op')}>← {t('b.back')}</Button>
      <div className="bg-white border border-[#E5E7EB] rounded-lg p-3 text-[13px] space-y-0.5">
        <b className="text-[15px]">{job.farmer.name}</b>
        <div><a className="text-[#1E40AF] underline" href={`tel:${job.farmer.phone}`}>{job.farmer.phone}</a> · {pick(job.farmer.village, job.farmer.village_hi)}</div>
        <div><ServiceName code={job.service_code} /> · {job.field.label} · {job.field.raw}</div>
        {job.field.lat != null && <a className="text-[#1E40AF] underline" href={`https://www.google.com/maps?q=${job.field.lat},${job.field.lng}`} target="_blank" rel="noreferrer">{t('op.map')}</a>}
      </div>
      {step && <h2 className="font-semibold text-[16px]">{t(`op.step.${step}` as DictKey)}</h2>}
      {stepUi()}
      {step === 'end_work' || (job.state === 'working' && step) ? (
        <Button size="sm" onClick={() => setPanel(panel === 'downtime' ? '' : 'downtime')}>{t('op.downtime')}</Button>
      ) : null}
      {panel === 'downtime' && (
        <div className="space-y-2 bg-white border rounded-lg p-3">
          <Select value={reason} onChange={(ev) => setReason(ev.target.value)}><option value="" />{(enums.data?.downtime_reasons ?? []).map((r) => <option key={r} value={r}>{e('downtime_reason', r)}</option>)}</Select>
          <Input inputMode="numeric" placeholder={t('jobs.minutes')} value={mins} onChange={(ev) => setMins(ev.target.value)} />
          <Button variant="primary" disabled={!reason || !mins} onClick={() => event('downtime', { downtime_reason: reason as S<'DowntimeReason'>, downtime_minutes: Number(mins) })}>{t('b.save')}</Button>
        </div>
      )}
      <Button variant="danger" size="sm" onClick={() => setPanel(panel === 'breakdown' ? '' : 'breakdown')}>{t('op.breakdown')}</Button>
      {panel === 'breakdown' && (
        <div className="space-y-2 bg-white border rounded-lg p-3">
          <Textarea placeholder={t('b.reason')} value={reason} onChange={(ev) => setReason(ev.target.value)} />
          <PhotoInput label={t('jobs.photo')} onFile={setFile} />
          <Button variant="danger" disabled={!reason} onClick={async () => {
            const g = await gps();
            await queue({ kind: 'breakdown', job_id: job.id, breakdown: { resource_id: job.machine.id, job_id: job.id, reason, ...(g ? { gps: g } : {}) } as S<'BreakdownIn'> }, file, 'breakdown', 'breakdown');
            toast.push(t('op.breakdownSent'));
          }}>{t('op.breakdown')}</Button>
        </div>
      )}
    </div>
  );
}
