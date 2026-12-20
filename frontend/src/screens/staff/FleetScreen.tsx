import { useState } from 'react';
import type { S } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { Tractor, Users, Wrench, Package, CalendarClock } from 'lucide-react';
import { ListOrEmpty } from '../../components/L4Parts';
import { Field, DataTable, Tabs, usePaged, rupeesToPaise, type Col } from '../../components/data';
import { Input, QueryState, Select, Textarea, useToast } from '../../components/kit';
import { Button, Drawer, EmptyState, KpiCard, PageHeader, Panel, StatusTag, type Tone } from '../../components/ui';
import { usePersisted } from '../../components/L4Persist';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';

type Tab = 'fleet' | 'tickets' | 'parts' | 'pre';
const SVC: Record<string, Tone> = { ok: 'emerald', due_soon: 'amber', overdue: 'red' };

const SHOW_PRE_SEASON = false;

export function FleetScreen() {
  const { t } = useI18n();
  const [tabRaw, setTab] = usePersisted('fleet.tab', 'fleet');
  const tab = (['fleet', 'tickets', 'parts', 'pre'].includes(tabRaw) ? tabRaw : 'fleet') as Tab;
  return (
    <div>
      <PageHeader title={t('fleet.title')} subtitle={t('fleet.sub')} />
      <Panel>
        <Tabs value={tab} onChange={setTab} tabs={[
          { key: 'fleet', label: t('nav.fleet') }, { key: 'tickets', label: t('fleet.tickets') },
          { key: 'parts', label: t('fleet.parts') }, ...(SHOW_PRE_SEASON ? [{ key: 'pre', label: t('fleet.preSeason') }] : [])]} />
        {tab === 'fleet' && <FleetList />}
        {tab === 'tickets' && <Tickets />}
        {tab === 'parts' && <Parts />}
        {SHOW_PRE_SEASON && tab === 'pre' && <PreSeason />}
      </Panel>
    </div>
  );
}

function FleetList() {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const q = usePaged('/api/v1/fleet', {}, 200);
  const isOp = (r: S<'FleetItem'>) => r.resource.kind === 'operator';
  const machines = q.items.filter((r) => !isOp(r) && r.resource.kind !== 'tool');
  const operators = q.items.filter(isOp);
  const due = machines.filter((r) => r.service_status !== 'ok').length;
  const mcols: Col<S<'FleetItem'>>[] = [
    { head: t('b.machine'), cell: (r) => <>{r.resource.name}<div className="text-[11px] text-[#6B7280]">{r.resource.code} · {e('resource_kind', r.resource.kind)}</div></> },
    { head: t('b.status'), cell: (r) => <div className="flex flex-wrap gap-1">{r.blocked && <StatusTag wrap tone="red" label={t('fleet.blocked')} />}{r.resource.status !== 'active' && <StatusTag wrap tone="amber" label={e('resource_status', r.resource.status)} />}</div> },
    { head: t('fleet.service'), cell: (r) => <StatusTag wrap tone={SVC[r.service_status]} label={e('service_status', r.service_status)} /> },
    { head: t('fleet.engineHours'), cell: (r) => fmt.num(r.resource.engine_hours), className: 'text-right' },
    { head: t('fleet.nextService'), cell: (r) => [r.next_service_hours && t('common.hours', { v: fmt.num(r.next_service_hours) }), r.next_service_on && fmt.date(r.next_service_on)].filter(Boolean).join(' / ') },
    { head: t('fleet.seasonHours'), cell: (r) => fmt.num(r.hours_this_season), className: 'text-right' },
    { head: t('fleet.utilisation'), cell: (r) => (r.utilisation_pct == null ? '' : `${fmt.num(r.utilisation_pct)}%`), className: 'text-right' },
  ];
  const ocols: Col<S<'FleetItem'>>[] = [
    { head: t('b.name'), cell: (r) => <>{r.resource.name}<div className="text-[11px] text-[#6B7280]">{r.resource.code}</div></> },
    { head: t('b.status'), cell: (r) => <StatusTag wrap tone={r.resource.status === 'active' ? 'emerald' : 'amber'} label={e('resource_status', r.resource.status)} /> },
    { head: t('fleet.seasonHours'), cell: (r) => fmt.num(r.hours_this_season), className: 'text-right' },
    { head: t('fleet.utilisation'), cell: (r) => (r.utilisation_pct == null ? '' : `${fmt.num(r.utilisation_pct)}%`), className: 'text-right' },
  ];
  return (
    <div className="space-y-4">
      <QueryState q={q}>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          <KpiCard label={t('fleet.machines')} value={machines.length} />
          <KpiCard label={t('fleet.operators')} value={operators.length} />
          <KpiCard label={t('fleet.serviceDue')} value={due} />
          <KpiCard label={t('fleet.blocked')} value={machines.filter((r) => r.blocked).length} />
        </div>
        <section>
          <h3 className="text-[13px] font-semibold mb-1">{t('fleet.machines')}</h3>
          <ListOrEmpty q={q} rows={machines} rowKey={(r) => r.resource.id} cols={mcols} icon={Tractor} title={t('fleet.noMachines')} hint={t('fleet.noMachinesHint')} />
        </section>
        <section>
          <h3 className="text-[13px] font-semibold mb-1">{t('fleet.operators')}</h3>
          <ListOrEmpty q={q} rows={operators} rowKey={(r) => r.resource.id} cols={ocols} icon={Users} title={t('fleet.noOperators')} hint={t('fleet.noOperatorsHint')} />
        </section>
      </QueryState>
    </div>
  );
}

function Tickets() {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const [selRaw, setSel] = usePersisted('fleet.ticket');
  const sel = selRaw || null;
  const [adding, setAdding] = useState(false);
  const { can } = useAuth();
  const tq = usePaged('/api/v1/tickets', {});
  return (
    <>
      {can('maintenance.manage') && <div className="mb-2"><Button size="sm" variant="primary" onClick={() => setAdding(true)}>{t('fleet.newTicket')}</Button></div>}
      <ListOrEmpty q={tq} rows={tq.items} icon={Wrench} title={t('fleet.noTickets')} hint={t('fleet.noTicketsHint')} rowKey={(r) => r.id} onRow={(r) => setSel(r.id)} cols={[
        { head: t('farmers.ref'), cell: (r) => r.ref },
        { head: t('b.machine'), cell: (r) => r.resource.name },
        { head: t('fleet.kind'), cell: (r) => e('ticket_kind', r.kind) },
        { head: t('b.status'), cell: (r) => <StatusTag label={e('ticket_state', r.state)} /> },
        { head: t('b.reason'), cell: (r) => r.reason },
        { head: t('fleet.impact'), cell: (r) => r.impact.length || '' },
        { head: t('b.date'), cell: (r) => fmt.date(r.opened_at) },
      ]} />
      {adding && <NewTicket onClose={() => setAdding(false)} />}
      {sel && <TicketDetail id={sel} onClose={() => setSel('')} />}
    </>
  );
}

function NewTicket({ onClose }: { onClose: () => void }) {
  const { t, e } = useI18n();
  const toast = useToast();
  const fleet = usePaged('/api/v1/fleet', {}, 200);
  const [res, setRes] = useState('');
  const [kind, setKind] = useState<S<'TicketKind'> | ''>('');
  const [reason, setReason] = useState('');
  const m = useApiMutation('post', '/api/v1/tickets', ['/api/v1/tickets', '/api/v1/fleet']);
  return (
    <Drawer open title={t('fleet.newTicket')} onClose={onClose}>
      <div className="space-y-3">
        <Field label={t('b.machine')}>
          <Select value={res} onChange={(ev) => setRes(ev.target.value)}><option value="" />{fleet.items.map((f) => <option key={f.resource.id} value={f.resource.id}>{f.resource.name}</option>)}</Select>
        </Field>
        <Field label={t('fleet.kind')}>
          <Select value={kind} onChange={(ev) => setKind(ev.target.value as S<'TicketKind'>)}><option value="" />{(['preventive', 'breakdown'] as const).map((k) => <option key={k} value={k}>{e('ticket_kind', k)}</option>)}</Select>
        </Field>
        <Field label={t('b.reason')}><Textarea value={reason} onChange={(ev) => setReason(ev.target.value)} /></Field>
        <Button variant="primary" disabled={!res || !kind || !reason || m.isPending} onClick={() => m.mutate({ body: { resource_id: res, kind: kind as S<'TicketKind'>, reason } }, { onSuccess: onClose, onError: toast.error })}>{t('b.save')}</Button>
      </div>
    </Drawer>
  );
}

function TicketDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const { can } = useAuth();
  const list = usePaged('/api/v1/tickets', {});
  const enums = useApi('/api/v1/meta/enums', {}, { staleTime: Infinity });
  const tk = list.items.find((x) => x.id === id);
  const [labour, setLabour] = useState('');
  const patch = useApiMutation('patch', '/api/v1/tickets/{ticket_id}', ['/api/v1/tickets', '/api/v1/fleet']);
  const release = useApiMutation('post', '/api/v1/tickets/{ticket_id}/release', ['/api/v1/tickets', '/api/v1/fleet']);
  const notify = useApiMutation('post', '/api/v1/tickets/{ticket_id}/notify-farmers', ['/api/v1/tickets']);
  const manage = can('maintenance.manage');
  return (
    <Drawer open title={tk ? `${tk.ref} · ${tk.resource.name}` : t('fleet.tickets')} onClose={onClose}>
      <QueryState q={list}>
        {tk && (
          <div className="space-y-4 text-[13px]">
            <p>{tk.reason}</p>
            <div className="flex flex-wrap items-end gap-2">
              <StatusTag label={e('ticket_state', tk.state)} />
              {manage && (
                <Select className="max-w-[12rem]" value={tk.state} onChange={(ev) => patch.mutate({ path: { ticket_id: tk.id }, body: { state: ev.target.value as S<'TicketState'> } }, { onError: toast.error, onSuccess: () => list.refetch() })}>
                  {(enums.data?.ticket_states ?? []).filter((s) => s !== 'released').map((s) => <option key={s} value={s}>{e('ticket_state', s)}</option>)}
                </Select>
              )}
              {manage && tk.state === 'resolved' && <Button variant="primary" size="sm" onClick={() => release.mutate({ path: { ticket_id: tk.id } }, { onError: toast.error, onSuccess: () => list.refetch() })}>{t('fleet.release')}</Button>}
            </div>
            {manage && (
              <div className="flex items-end gap-2">
                <Field label={t('fleet.labour')}><Input inputMode="decimal" placeholder={fmt.money(tk.labour_paise)} value={labour} onChange={(ev) => setLabour(ev.target.value)} /></Field>
                <Button size="sm" disabled={!labour} onClick={() => patch.mutate({ path: { ticket_id: tk.id }, body: { labour_paise: rupeesToPaise(labour) } }, { onError: toast.error, onSuccess: () => { setLabour(''); list.refetch(); } })}>{t('b.save')}</Button>
              </div>
            )}
            {tk.parts.length > 0 && <DataTable rows={tk.parts} rowKey={(r) => r.part_id} cols={[
              { head: t('fleet.part'), cell: (r) => r.name }, { head: t('fleet.qty'), cell: (r) => r.qty }, { head: t('fleet.unitCost'), cell: (r) => fmt.money(r.unit_cost_paise) }]} />}
            {tk.impact.length > 0 && (
              <section>
                <h3 className="font-semibold mb-1">{t('fleet.impact')}</h3>
                <DataTable rows={tk.impact} rowKey={(r) => r.booking_id} cols={[
                  { head: t('farmers.ref'), cell: (r) => r.ref },
                  { head: t('b.farmer'), cell: (r) => `${r.farmer_name} · ${r.farmer_phone}` },
                  { head: t('b.date'), cell: (r) => fmt.dateTime(r.job_start) },
                  { head: t('fleet.alternatives'), cell: (r) => r.alternatives.map((a) => fmt.dateTime(a.start)).join(', ') },
                  { head: '', cell: (r) => r.notified ? <StatusTag tone="emerald" label={t('fleet.notified')} /> : manage ? (
                    <Button size="sm" onClick={() => notify.mutate({ path: { ticket_id: tk.id }, body: { booking_ids: [r.booking_id] } }, { onError: toast.error, onSuccess: () => list.refetch() })}>{t('fleet.notify')}</Button>) : null },
                ]} />
              </section>
            )}
          </div>
        )}
        {!tk && !list.isLoading && <EmptyState compact icon={Wrench} title={t('fleet.noTickets')} description={t('fleet.noTicketsHint')} />}
      </QueryState>
    </Drawer>
  );
}

function Parts() {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const { can } = useAuth();
  const [below, setBelow] = useState(false);
  const [sel, setSel] = useState<S<'PartOut'> | null>(null);
  const [qty, setQty] = useState('');
  const pq = usePaged('/api/v1/parts', { below_reorder: below || undefined });
  const mv = useApiMutation('post', '/api/v1/parts/{part_id}/movements', ['/api/v1/parts']);
  return (
    <>
      <label className="flex items-center gap-2 text-[13px] mb-2"><input type="checkbox" checked={below} onChange={(ev) => setBelow(ev.target.checked)} />{t('fleet.belowReorder')}</label>
      <ListOrEmpty q={pq} rows={pq.items} icon={Package} title={t('fleet.noParts')} hint={t('fleet.noPartsHint')} rowKey={(r) => r.id} onRow={can('maintenance.manage') ? setSel : undefined} cols={[
        { head: t('fleet.part'), cell: (r) => r.name },
        { head: t('fleet.stock'), cell: (r) => <span className={r.below_reorder ? 'text-[#B91C1C] font-semibold' : ''}>{r.qty_in_stock} {r.unit}</span> },
        { head: t('fleet.reorder'), cell: (r) => r.reorder_level },
        { head: t('fleet.unitCost'), cell: (r) => fmt.money(r.unit_cost_paise) },
        { head: t('fleet.fits'), cell: (r) => r.fits_kinds.map((k) => e('resource_kind', k)).join(', ') },
      ]} />
      {sel && (
        <Drawer open title={sel.name} onClose={() => setSel(null)}>
          <Field label={t('fleet.movement')}><Input type="number" value={qty} onChange={(ev) => setQty(ev.target.value)} /></Field>
          <div className="mt-3"><Button variant="primary" disabled={!qty || Number(qty) === 0} onClick={() => mv.mutate({ path: { part_id: sel.id }, body: { qty: Number(qty) } }, { onError: toast.error, onSuccess: () => { setSel(null); setQty(''); } })}>{t('b.save')}</Button></div>
        </Drawer>
      )}
    </>
  );
}

function PreSeason() {
  const { t } = useI18n();
  const r = useApi('/api/v1/reports/pre-season');
  return (
    <QueryState q={r}>
      {r.data && (
        <>
          <p className="text-[12px] text-[#6B7280] mb-2">{r.data.season} · {r.data.forecast_basis}</p>
          {r.data.items.length === 0 ? <EmptyState compact icon={CalendarClock} title={t('fleet.noPre')} description={t('fleet.noPreHint')} /> : <DataTable rows={r.data.items} rowKey={(x) => x.part.id} cols={[
            { head: t('fleet.part'), cell: (x) => x.part.name },
            { head: t('fleet.needed'), cell: (x) => x.needed_qty },
            { head: t('fleet.stock'), cell: (x) => x.in_stock },
            { head: t('fleet.shortfall'), cell: (x) => <span className={x.shortfall > 0 ? 'text-[#B91C1C] font-semibold' : ''}>{x.shortfall}</span> },
          ]} />}
        </>
      )}
    </QueryState>
  );
}
