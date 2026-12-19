import { useState } from 'react';
import type { S } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { ServiceName, useServices } from '../../api/shared';
import { Field, DataTable, PagedTable, Tabs } from '../../components/data';
import { Input, QueryState, Select, Textarea, useToast } from '../../components/kit';
import { Button, Modal, Panel, StatusTag } from '../../components/ui';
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
  return (
    <Panel title={t('nav.jobs')}>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'jobs', label: t('nav.jobs') }, { key: 'disputes', label: t('jobs.disputes') }]} />
      {tab === 'jobs' ? (
        <>
          <div className="flex flex-wrap gap-2 mb-3">
            <Select className="max-w-[12rem]" value={state} onChange={(ev) => setState(ev.target.value)}>
              <option value="">{t('b.all')}</option>
              {(enums.data?.job_states ?? []).map((s) => <option key={s} value={s}>{e('job_state', s)}</option>)}
            </Select>
            <Select className="max-w-[12rem]" value={service} onChange={(ev) => setService(ev.target.value)}>
              <option value="">{t('b.all')}</option>
              {services.items.map((s) => <option key={s.code} value={s.code}>{pick(s.name, s.name_hi)}</option>)}
            </Select>
            <Input type="date" className="max-w-[12rem]" value={day} onChange={(ev) => setDay(ev.target.value)} />
          </div>
          <PagedTable path="/api/v1/jobs" query={{ state, service_code: service, day }} rowKey={(r) => r.id} onRow={(r) => setOpen(r.id)} cols={[
            { head: t('farmers.ref'), cell: (r) => r.booking_ref },
            { head: t('b.farmer'), cell: (r) => <>{r.farmer_name}<div className="text-[11px] text-[#738279]">{r.village_name}</div></> },
            { head: t('b.service'), cell: (r) => <ServiceName code={r.service_code} /> },
            { head: t('jobs.operator'), cell: (r) => r.operator?.name ?? '' },
            { head: t('b.date'), cell: (r) => fmt.dateTime(r.window_start) },
            { head: t('jobs.hours'), cell: (r) => fmt.num(r.billable_hours ?? r.hours), className: 'text-right' },
            { head: t('b.status'), cell: (r) => <StatusTag label={e('job_state', r.state)} /> },
          ]} />
        </>
      ) : <Disputes />}
      {open && <JobDetail id={open} onClose={() => setOpen(null)} />}
    </Panel>
  );
}

function JobDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const { can } = useAuth();
  const q = useApi('/api/v1/jobs/{job_id}', { path: { job_id: id } });
  const approve = useApiMutation('patch', '/api/v1/downtime/{downtime_id}', ['/api/v1/jobs']);
  const invoice = useApiMutation('post', '/api/v1/jobs/{job_id}/invoice', ['/api/v1/jobs', '/api/v1/invoices']);
  const j = q.data;
  return (
    <Modal open title={j ? `${j.booking_ref} · ${j.farmer_name}` : t('nav.jobs')} onClose={onClose} width="max-w-3xl">
      <QueryState q={q}>
        {j && (
          <div className="space-y-4 text-[13px]">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-1">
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
              ] as [string, string | null | undefined][]).map(([k, v]) => v ? <div key={k} className="flex justify-between gap-2 border-b border-[#EEF2ED] py-1"><dt className="text-[#738279]">{k}</dt><dd>{v}</dd></div> : null)}
            </dl>
            <section>
              <h3 className="font-semibold mb-1">{t('jobs.downtime')}</h3>
              <DataTable rows={j.downtime} rowKey={(r) => r.id} cols={[
                { head: t('b.reason'), cell: (r) => e('downtime_reason', r.reason) },
                { head: t('jobs.minutes'), cell: (r) => r.minutes },
                { head: t('jobs.billableFlag'), cell: (r) => <StatusTag tone={r.billable ? 'amber' : 'emerald'} label={r.billable ? t('b.yes') : t('b.no')} /> },
                { head: '', cell: (r) => !r.approved_at && can('settings.write') ? (
                  <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate({ path: { downtime_id: r.id }, body: { approve: true, billable: false } }, { onError: toast.error, onSuccess: () => q.refetch() })}>{t('jobs.approveNonBillable')}</Button>
                ) : null },
              ]} />
            </section>
            <section>
              <h3 className="font-semibold mb-1">{t('jobs.evidence')}</h3>
              <div className="flex flex-wrap gap-2">
                {j.evidence.map((ev) => (
                  <div key={ev.id} className="border border-[#E0E6DF] rounded-lg p-2 text-[12px]">
                    <div className="font-medium">{e('evidence_kind', ev.kind)}</div>
                    {ev.ocr_value && <div>{ev.ocr_value}</div>}
                    {ev.value && <div>{ev.value}</div>}
                    {ev.media_url && <a className="text-[#1E40AF] underline" href={ev.media_url} target="_blank" rel="noreferrer">{t('jobs.photo')}</a>}
                  </div>
                ))}
              </div>
            </section>
            <section>
              <h3 className="font-semibold mb-1">{t('jobs.timeline')}</h3>
              <ul className="space-y-1">
                {j.timeline.map((x, i) => <li key={i}><span className="text-[#738279]">{fmt.dateTime(x.at)}</span> {x.action} {x.actor_name ? `· ${x.actor_name}` : ''} {x.detail ?? ''}</li>)}
              </ul>
            </section>
            {j.state === 'verified' && !j.invoice_id && can('invoices.manage') && (
              <Button variant="primary" disabled={invoice.isPending} onClick={() => invoice.mutate({ path: { job_id: j.id }, body: { payment_terms: 'immediate' } }, { onError: toast.error, onSuccess: () => { toast.push(t('common.saved')); q.refetch(); } })}>{t('jobs.createInvoice')}</Button>
            )}
          </div>
        )}
      </QueryState>
    </Modal>
  );
}

function Disputes() {
  const { t } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const [sel, setSel] = useState<S<'DisputeOut'> | null>(null);
  const [res, setRes] = useState('');
  const patch = useApiMutation('patch', '/api/v1/disputes/{dispute_id}', ['/api/v1/disputes']);
  return (
    <>
      <PagedTable path="/api/v1/disputes" query={{ open_only: true }} rowKey={(r) => r.id} onRow={setSel} cols={[
        { head: t('b.farmer'), cell: (r) => r.farmer_name },
        { head: t('b.reason'), cell: (r) => r.reason },
        { head: t('b.date'), cell: (r) => fmt.dateTime(r.created_at) },
      ]} />
      {sel && (
        <Modal open title={sel.farmer_name} subtitle={sel.reason} onClose={() => setSel(null)}>
          <Field label={t('jobs.resolution')}><Textarea value={res} onChange={(ev) => setRes(ev.target.value)} /></Field>
          <div className="mt-3">
            <Button variant="primary" disabled={!res || patch.isPending} onClick={() => patch.mutate({ path: { dispute_id: sel.id }, body: { resolution: res } }, { onError: toast.error, onSuccess: () => { setSel(null); setRes(''); } })}>{t('b.save')}</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
