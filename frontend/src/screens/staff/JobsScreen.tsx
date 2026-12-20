import { useState } from 'react';
import type { S } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { ServiceName, useServices } from '../../api/shared';
import { Field, DataTable, Tabs, usePaged } from '../../components/data';
import { Input, QueryState, Select, Textarea, useToast } from '../../components/kit';
import { Button, EmptyState, KpiCard, PageHeader, SidePane, StatusTag } from '../../components/ui';
import { ListBody, useEscClose, usePanePref } from '../../components/L3Parts';
import { Briefcase, Clock, History, ImageOff, Search, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';

export function JobsScreen() {
  const { t, pick, e } = useI18n();
  const fmt = useFmt();
  const services = useServices();
  const enums = useApi('/api/v1/meta/enums', {}, { staleTime: Infinity });
  const [tab, setTab] = useState<'jobs' | 'disputes'>('jobs');
  const [state, setState] = useState('');
  const [service, setService] = useState('');
  const [day, setDay] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [pane, setPane] = usePanePref('jobs', 'detail', true);
  const list = usePaged('/api/v1/jobs', { state, service_code: service, day });
  const cnt = (...st: string[]) => list.items.filter((r) => st.includes(r.state)).length;
  const hrs = list.items.reduce((n, r) => n + Number(r.billable_hours ?? r.hours ?? 0), 0);
  const filtered = !!(state || service || day);
  useEscClose(tab === 'jobs' && pane && !!open, () => setPane(false));
  const hasData = list.items.length > 0;
  return (
    <>
      <PageHeader title={t('nav.jobs')} subtitle={t('l3.jobs.sub')} />
      {hasData && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <KpiCard label={t('nav.jobs')} value={fmt.num(list.items.length)} sub={list.hasNextPage ? t('common.more') : undefined} />
          <KpiCard label={t('jobs.active')} value={fmt.num(list.items.length - cnt('verified', 'invoiced', 'closed', 'cancelled'))} tone="blue" />
          <KpiCard label={t('jobs.verified')} value={fmt.num(cnt('verified'))} tone="emerald" />
          <KpiCard label={t('jobs.hours')} value={fmt.num(Math.round(hrs * 10) / 10)} />
        </div>
      )}
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'jobs', label: t('nav.jobs') }, { key: 'disputes', label: t('jobs.disputes') }]} />
      {tab === 'jobs' ? (
        <div className="flex flex-col xl:flex-row gap-4 items-stretch xl:items-start">
          <div className="flex-1 min-w-0 bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
            <div className="flex flex-wrap gap-2 p-3 border-b border-[#E5E7EB]">
              <Select className="max-w-[12rem]" value={state} onChange={(ev) => setState(ev.target.value)}>
                <option value="">{t('b.status')}: {t('b.all')}</option>
                {(enums.data?.job_states ?? []).map((s) => <option key={s} value={s}>{e('job_state', s)}</option>)}
              </Select>
              <Select className="max-w-[12rem]" value={service} onChange={(ev) => setService(ev.target.value)}>
                <option value="">{t('b.service')}: {t('b.all')}</option>
                {services.items.map((s) => <option key={s.code} value={s.code}>{pick(s.name, s.name_hi)}</option>)}
              </Select>
              <Input type="date" className="max-w-[12rem]" value={day} onChange={(ev) => setDay(ev.target.value)} />
            </div>
            <ListBody q={list} empty={filtered
              ? { icon: Search, title: t('l3.jobs.noMatch'), description: t('l3.jobs.noMatchHint'), action: <Button size="sm" onClick={() => { setState(''); setService(''); setDay(''); }}>{t('l3.clearFilters')}</Button> }
              : { icon: Briefcase, title: t('l3.jobs.empty'), description: t('l3.jobs.emptyHint') }}>
              <ul className="divide-y divide-[#F3F4F6]">
                {list.items.map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => { setOpen(r.id); setPane(true); }}
                      className={`w-full text-left px-4 py-3 flex items-start gap-3 cursor-pointer hover:bg-[#F9FAFB] ${open === r.id ? 'bg-[#F0F7F2]' : ''}`}>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="text-[13px] font-medium text-[#111827] truncate">{r.farmer_name}</span>
                          <span className="text-[11px] text-[#6B7280] shrink-0">{r.booking_ref}</span>
                        </span>
                        <span className="block text-[12px] text-[#6B7280] truncate"><ServiceName code={r.service_code} />{r.village_name ? ` · ${r.village_name}` : ''}</span>
                        <span className="block text-[12px] text-[#6B7280] truncate">{[r.operator?.name, fmt.dateTime(r.window_start)].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span className="shrink-0 flex flex-col items-end gap-1">
                        <StatusTag label={e('job_state', r.state)} />
                        <span className="text-[12px] tabular-nums text-[#4B5563]">{fmt.num(r.billable_hours ?? r.hours)} {t('jobs.hours')}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </ListBody>
          </div>
          <SidePane open={pane} onToggle={() => setPane(!pane)} title={t('l3.jobs.pane')} width="xl:w-[440px] w-full" closeLabel={t('common.close')} openLabel={t('l3.open')}>
            {open ? <JobDetail key={open} id={open} /> : <EmptyState compact icon={Briefcase} title={t('l3.jobs.pick')} description={t('l3.jobs.pickHint')} />}
          </SidePane>
        </div>
      ) : <Disputes />}
    </>
  );
}

function JobDetail({ id }: { id: string }) {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const { can } = useAuth();
  const q = useApi('/api/v1/jobs/{job_id}', { path: { job_id: id } });
  const approve = useApiMutation('patch', '/api/v1/downtime/{downtime_id}', ['/api/v1/jobs']);
  const invoice = useApiMutation('post', '/api/v1/jobs/{job_id}/invoice', ['/api/v1/jobs', '/api/v1/invoices']);
  const feedback = useApiMutation('post', '/api/v1/feedback/request', ['/api/v1/feedback']);
  const j = q.data;
  return (
    <div className="p-4 min-w-0">
      <QueryState q={q}>
        {j && (
          <div className="space-y-4 text-[13px] min-w-0 break-words">
            <div className="text-[15px] font-semibold text-[#111827] break-words">{j.booking_ref} · {j.farmer_name}</div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-1">
              {([
                [t('b.status'), e('job_state', j.state)],
                [t('jobs.operator'), j.operator?.name],
                [t('jobs.machine'), j.machine?.name],
                [t('jobs.implement'), j.implement?.name],
                [t('jobs.meterStart'), j.meter_start],
                [t('jobs.meterEnd'), j.meter_end],
                [t('jobs.hours'), fmt.num(j.hours)],
                [t('jobs.billable'), fmt.num(j.billable_hours)],
                [t('jobs.acresDone'), fmt.acres(j.acres_done)],
                [t('jobs.confirm'), j.confirm_method ? e('confirm_method', j.confirm_method) : undefined],
                [t('jobs.otp'), j.otp_status],
              ] as [string, string | null | undefined][]).map(([k, v]) => v ? <div key={k} className="flex justify-between gap-2 border-b border-[#F3F4F6] py-1"><dt className="text-[#6B7280]">{k}</dt><dd className="text-right min-w-0 break-words">{v}</dd></div> : null)}
            </dl>
            <section>
              <h3 className="font-semibold mb-1">{t('jobs.downtime')}</h3>
              {j.downtime.length === 0 ? <EmptyState compact icon={Clock} title={t('l3.jobs.noDowntime')} /> : <DataTable rows={j.downtime} rowKey={(r) => r.id} cols={[
                { head: t('b.reason'), cell: (r) => e('downtime_reason', r.reason) },
                { head: t('jobs.minutes'), cell: (r) => r.minutes },
                { head: t('jobs.billableFlag'), cell: (r) => <StatusTag tone={r.billable ? 'amber' : 'emerald'} label={r.billable ? t('b.yes') : t('b.no')} /> },
                { head: '', cell: (r) => !r.approved_at && can('settings.write') ? (
                  <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate({ path: { downtime_id: r.id }, body: { approve: true, billable: false } }, { onError: toast.error, onSuccess: () => q.refetch() })}>{t('jobs.approveNonBillable')}</Button>
                ) : null },
              ]} />}
            </section>
            <section>
              <h3 className="font-semibold mb-1">{t('jobs.evidence')}</h3>
              {j.evidence.length === 0 ? <EmptyState compact icon={ImageOff} title={t('l3.jobs.noEvidence')} /> : <div className="flex flex-wrap gap-2">
                {j.evidence.map((ev) => (
                  <div key={ev.id} className="border border-[#E5E7EB] rounded-lg p-2 text-[12px]">
                    <div className="font-medium">{e('evidence_kind', ev.kind)}</div>
                    {ev.ocr_value && <div>{ev.ocr_value}</div>}
                    {ev.value && <div>{ev.value}</div>}
                    {ev.media_url && <a className="text-[#1E40AF] underline" href={ev.media_url} target="_blank" rel="noreferrer">{t('jobs.photo')}</a>}
                  </div>
                ))}
              </div>}
            </section>
            <section>
              <h3 className="font-semibold mb-1">{t('jobs.timeline')}</h3>
              {j.timeline.length === 0 ? <EmptyState compact icon={History} title={t('l3.jobs.noTimeline')} /> : <ul className="space-y-1">
                {j.timeline.map((x, i) => <li key={i}><span className="text-[#6B7280]">{fmt.dateTime(x.at)}</span> {x.action} {x.actor_name ? `· ${x.actor_name}` : ''} {x.detail ?? ''}</li>)}
              </ul>}
            </section>
            {j.state === 'verified' && !j.invoice_id && can('invoices.manage') && (
              <Button variant="primary" disabled={invoice.isPending} onClick={() => invoice.mutate({ path: { job_id: j.id }, body: { payment_terms: 'immediate' } }, { onError: toast.error, onSuccess: () => { toast.push(t('common.saved')); q.refetch(); } })}>{t('jobs.createInvoice')}</Button>
            )}
            {(j.state === 'verified' || j.invoice_id) && can('feedback.manage') && (
              <Button disabled={feedback.isPending} onClick={() => feedback.mutate({ body: { booking_id: j.booking_id } }, {
                onError: toast.error,
                onSuccess: ({ queued }) => toast.push(t(queued ? 'fb.resent' : 'fb.alreadyQueued')),
              })}>{t('fb.request')}</Button>
            )}
          </div>
        )}
      </QueryState>
    </div>
  );
}

function Disputes() {
  const { t } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const [sel, setSel] = useState<S<'DisputeOut'> | null>(null);
  const [res, setRes] = useState('');
  const [pane, setPane] = usePanePref('jobs', 'dispute', true);
  const list = usePaged('/api/v1/disputes', { open_only: true });
  const patch = useApiMutation('patch', '/api/v1/disputes/{dispute_id}', ['/api/v1/disputes']);
  useEscClose(pane && !!sel, () => setPane(false));
  return (
    <div className="flex flex-col xl:flex-row gap-4 items-stretch xl:items-start">
      <div className="flex-1 min-w-0 bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
        <ListBody q={list} empty={{ icon: ShieldCheck, title: t('l3.disputes.empty'), description: t('l3.disputes.emptyHint') }}>
          <ul className="divide-y divide-[#F3F4F6]">
            {list.items.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => { setSel(r); setRes(''); setPane(true); }}
                  className={`w-full text-left px-4 py-3 cursor-pointer hover:bg-[#F9FAFB] ${sel?.id === r.id ? 'bg-[#F0F7F2]' : ''}`}>
                  <span className="block text-[13px] font-medium text-[#111827] truncate">{r.farmer_name}</span>
                  <span className="block text-[12px] text-[#4B5563] break-words line-clamp-2">{r.reason}</span>
                  <span className="block text-[11px] text-[#6B7280] mt-0.5">{fmt.dateTime(r.created_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        </ListBody>
      </div>
      <SidePane open={pane} onToggle={() => setPane(!pane)} title={t('l3.disputes.pane')} width="xl:w-[420px] w-full" closeLabel={t('common.close')} openLabel={t('l3.open')}>
        {sel ? (
          <div className="p-4 space-y-3 min-w-0 break-words">
            <div>
              <div className="text-[15px] font-semibold text-[#111827]">{sel.farmer_name}</div>
              <div className="text-[13px] text-[#4B5563] mt-1">{sel.reason}</div>
            </div>
            <Field label={t('jobs.resolution')}><Textarea value={res} onChange={(ev) => setRes(ev.target.value)} /></Field>
            <Button variant="primary" disabled={!res || patch.isPending} onClick={() => patch.mutate({ path: { dispute_id: sel.id }, body: { resolution: res } }, { onError: toast.error, onSuccess: () => { setSel(null); setRes(''); } })}>{t('b.save')}</Button>
          </div>
        ) : <EmptyState compact icon={ShieldCheck} title={t('l3.disputes.pick')} description={t('l3.disputes.pickHint')} />}
      </SidePane>
    </div>
  );
}
