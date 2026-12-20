import { useState } from 'react';
import type { S } from '../../api/client';
import { api } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { ServiceName, villageName } from '../../api/shared';
import { Field, Tabs, rupeesToPaise, useVillages } from '../../components/data';
import { Input, QueryState, Select, useToast } from '../../components/kit';
import { Button, EmptyState, KpiCard, Modal, PageHeader, Panel } from '../../components/ui';
import { TableOrEmpty as DataTable, PagedList, safePct } from '../../components/L5Parts';
import { BarChart3, Banknote, Landmark, MapPin, Receipt, Tractor, Users, Wallet } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n';
import { addDays, localDate, useFmt } from '../../lib/format';

type Tab = 'fleet' | 'collections' | 'season';
type View = S<'ExportView'>;

export function AnalyticsScreen() {
  const { t, pick, e } = useI18n();
  const toast = useToast();
  const villages = useVillages();
  const [tab, setTab] = useState<Tab>('fleet');
  const [range, setRange] = useState<S<'AnalyticsRange'>>('season');
  const [from, setFrom] = useState(addDays(localDate(), -30));
  const [to, setTo] = useState(localDate());
  const [village, setVillage] = useState('');
  const share = useApiMutation('post', '/api/v1/share');
  const fmt = useFmt();
  const query = { range, village_id: village, ...(range === 'custom' ? { from, to } : {}) };
  const view: View | null = tab;
  const kpi = useApi('/api/v1/analytics/collections', { query: query as never }).data;
  const download = async () => {
    if (!view) return;
    try {
      const b = await api.blob(`/api/v1/exports/${view}.csv`, query);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `${view}.csv`;
      a.click();
    } catch (err) { toast.error(err); }
  };
  return (
    <div>
    <PageHeader title={t('nav.analytics')} subtitle={t('analytics.sub')} actions={view && (
      <>
        <Button size="sm" onClick={download}>{t('analytics.csv')}</Button>
        <Button size="sm" disabled={share.isPending} onClick={() => share.mutate({ body: { view, range, ...(range === 'custom' ? { date_from: from, date_to: to } : {}) } }, { onError: toast.error, onSuccess: (r) => toast.push(r.url) })}>{t('analytics.share')}</Button>
      </>)} />
      {kpi && (kpi.earned_paise + kpi.collected_paise + kpi.outstanding_paise + kpi.deposits_held_paise) === 0 && (
        <div className="mb-4 bg-white border border-[#E5E7EB] rounded-lg"><EmptyState compact icon={BarChart3} title={t('analytics.empty.kpi')} description={t('analytics.empty.kpiHint')} /></div>
      )}
      {kpi && (kpi.earned_paise + kpi.collected_paise + kpi.outstanding_paise + kpi.deposits_held_paise) > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <KpiCard label={t('analytics.earned')} value={fmt.money(kpi.earned_paise)} />
          <KpiCard label={t('analytics.collected')} value={fmt.money(kpi.collected_paise)} tone="emerald" sub={kpi.earned_paise > 0 ? `${fmt.num(safePct(kpi.collected_paise, kpi.earned_paise))}% ${t('analytics.collectionRate')}` : ''} />
          <KpiCard label={t('analytics.outstanding')} value={fmt.money(kpi.outstanding_paise)} tone="amber" />
          <KpiCard label={t('analytics.deposits')} value={fmt.money(kpi.deposits_held_paise)} tone="blue" />
        </div>
      )}
      <Panel>
      <div className="flex flex-wrap gap-2 mb-3">
        <Select className="max-w-[10rem]" value={range} onChange={(ev) => setRange(ev.target.value as S<'AnalyticsRange'>)}>
          {(['today', 'week', 'season', 'custom'] as const).map((r) => <option key={r} value={r}>{e('analytics_range', r)}</option>)}
        </Select>
        {range === 'custom' && <><Input type="date" className="max-w-[10rem]" value={from} onChange={(ev) => setFrom(ev.target.value)} /><Input type="date" className="max-w-[10rem]" value={to} onChange={(ev) => setTo(ev.target.value)} /></>}
        <Select className="max-w-[12rem]" value={village} onChange={(ev) => setVillage(ev.target.value)}>
          <option value="">{t('b.all')}</option>
          {villages.map((v) => <option key={v.id} value={v.id}>{pick(v.name, v.name_hi)}</option>)}
        </Select>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'fleet', label: t('nav.fleet') }, { key: 'collections', label: t('analytics.collections') }, { key: 'season', label: t('analytics.season') }]} />
      {tab === 'fleet' && <FleetTab query={query} />}
      {tab === 'collections' && <Collections query={query} />}
      {tab === 'season' && <Season query={query} />}
      </Panel>
    </div>
  );
}

type Q = Record<string, string | undefined>;

export function MachineTable({ items }: { items: S<'MachineEconomics'>[] }) {
  const { t } = useI18n();
  const fmt = useFmt();
  return (
    <DataTable icon={Tractor} title={t('analytics.empty.fleet')} hint={t('analytics.empty.fleetHint')} rows={items} rowKey={(r) => r.resource.id} cols={[
      { head: t('b.machine'), cell: (r) => r.resource.name },
      { head: t('analytics.revenue'), cell: (r) => fmt.money(r.revenue_paise), className: 'text-right' },
      { head: t('analytics.wages'), cell: (r) => fmt.money(r.cost_breakdown.wages_paise), className: 'text-right' },
      { head: t('analytics.maintenance'), cell: (r) => fmt.money(r.cost_breakdown.maintenance_paise), className: 'text-right' },
      { head: t('analytics.diesel'), cell: (r) => fmt.money(r.cost_breakdown.diesel_paise), className: 'text-right' },
      { head: t('analytics.other'), cell: (r) => fmt.money(r.cost_breakdown.other_paise), className: 'text-right' },
      { head: t('analytics.contribution'), cell: (r) => <b>{fmt.money(r.contribution_paise)}</b>, className: 'text-right' },
      { head: t('analytics.emi'), cell: (r) => fmt.money(r.emi_paise), className: 'text-right' },
      { head: t('fleet.utilisation'), cell: (r) => <span title={r.utilisation_denominator}>{fmt.num(r.utilisation_pct)}%</span>, className: 'text-right' },
      { head: t('analytics.idle'), cell: (r) => r.idle_days, className: 'text-right' },
    ]} />
  );
}

function FleetTab({ query }: { query: Q }) {
  const q = useApi('/api/v1/analytics/fleet', { query: query as never });
  return <QueryState q={q}>{q.data && <MachineTable items={q.data.items} />}</QueryState>;
}

function Collections({ query }: { query: Q }) {
  const { t, pick } = useI18n();
  const fmt = useFmt();
  const q = useApi('/api/v1/analytics/collections', { query: query as never });
  const c = q.data;
  return (
    <QueryState q={q}>
      {c && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <KpiCard label={t('analytics.earned')} value={fmt.money(c.earned_paise)} />
            <KpiCard label={t('analytics.collected')} value={fmt.money(c.collected_paise)} />
            <KpiCard label={t('analytics.outstanding')} value={fmt.money(c.outstanding_paise)} />
            <KpiCard label={t('analytics.deposits')} value={fmt.money(c.deposits_held_paise)} />
          </div>
          <DataTable icon={MapPin} title={t('analytics.empty.villages')} hint={t('analytics.empty.villagesHint')} rows={c.by_village} rowKey={(r) => r.village.id} cols={[
            { head: t('b.village'), cell: (r) => villageName(r.village, pick) },
            { head: t('analytics.farmersDue'), cell: (r) => r.farmers_with_dues, className: 'text-right' },
            { head: t('khata.balance'), cell: (r) => fmt.money(r.outstanding_paise), className: 'text-right' },
          ]} />
        </div>
      )}
    </QueryState>
  );
}

function Season({ query }: { query: Q }) {
  const { t, pick, e } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const { can } = useAuth();
  const q = useApi('/api/v1/analytics/season', { query: query as never });
  const loan = useApiMutation('patch', '/api/v1/loans/{loan_id}', ['/api/v1/analytics']);
  const sub = useApiMutation('patch', '/api/v1/subsidy-claims/{claim_id}', ['/api/v1/analytics']);
  const s = q.data;
  return (
    <QueryState q={q}>
      {s && (
        <div className="space-y-5">
          <section>
            <h3 className="font-semibold mb-1">{t('analytics.revenueMonth')}</h3>
            <DataTable icon={Receipt} title={t('analytics.empty.revenue')} hint={t('analytics.empty.revenueHint')} rows={s.revenue_by_service_month} rowKey={(r) => r.service_code + r.month} cols={[
              { head: t('b.service'), cell: (r) => <ServiceName code={r.service_code} /> },
              { head: t('analytics.month'), cell: (r) => r.month },
              { head: t('analytics.revenue'), cell: (r) => fmt.money(r.revenue_paise), className: 'text-right' }]} />
          </section>
          <section><h3 className="font-semibold mb-1">{t('analytics.topVillages')}</h3>
            <DataTable icon={MapPin} title={t('analytics.empty.villages')} hint={t('analytics.empty.villagesHint')} rows={s.top_villages} rowKey={(r) => r.village.id} cols={[
              { head: t('b.village'), cell: (r) => villageName(r.village, pick) },
              { head: t('khata.balance'), cell: (r) => fmt.money(r.outstanding_paise), className: 'text-right' }]} />
          </section>
          <section><h3 className="font-semibold mb-1">{t('nav.fleet')}</h3><MachineTable items={s.machines} /></section>
          <section><h3 className="font-semibold mb-1">{t('analytics.emis')}</h3>
            <DataTable icon={Landmark} title={t('analytics.empty.emis')} hint={t('analytics.empty.emisHint')} rows={s.emis} rowKey={(r) => r.id} cols={[
              { head: t('b.machine'), cell: (r) => r.resource.name }, { head: t('analytics.lender'), cell: (r) => r.lender },
              { head: t('analytics.emi'), cell: (r) => fmt.money(r.emi_paise), className: 'text-right' },
              { head: t('analytics.nextDue'), cell: (r) => <span className={r.overdue ? 'text-[#B91C1C] font-semibold' : ''}>{fmt.date(r.next_due_on)}</span> },
              { head: '', cell: (r) => can('settings.write') && r.next_due_on ? <Button size="sm" onClick={() => loan.mutate({ path: { loan_id: r.id }, body: { paid_through: r.next_due_on as string } }, { onError: toast.error })}>{t('analytics.markPaid')}</Button> : null }]} />
          </section>
          <section><h3 className="font-semibold mb-1">{t('analytics.subsidies')}</h3>
            <DataTable icon={Wallet} title={t('analytics.empty.subsidies')} hint={t('analytics.empty.subsidiesHint')} rows={s.subsidies} rowKey={(r) => r.id} cols={[
              { head: t('b.machine'), cell: (r) => r.resource.name }, { head: t('analytics.scheme'), cell: (r) => r.scheme },
              { head: t('b.amount'), cell: (r) => fmt.money(r.amount_paise), className: 'text-right' },
              { head: t('b.status'), cell: (r) => can('settings.write') && r.allowed_transitions.length ? (
                <Select value={r.state} onChange={(ev) => sub.mutate({ path: { claim_id: r.id }, body: { to_state: ev.target.value as S<'SubsidyState'> } }, { onError: toast.error })}>
                  {[r.state, ...r.allowed_transitions].map((x) => <option key={x} value={x}>{e('subsidy_state', x)}</option>)}
                </Select>) : e('subsidy_state', r.state) }]} />
          </section>
        </div>
      )}
    </QueryState>
  );
}

export function Payroll({ from, to }: { from: string; to: string }) {
  const { t } = useI18n();
  const fmt = useFmt();
  const q = useApi('/api/v1/payroll', { query: { period_start: from, period_end: to } });
  return (
    <QueryState q={q}>
      {q.data && (
        <DataTable icon={Users} title={t('analytics.empty.payroll')} hint={t('analytics.empty.payrollHint')} rows={q.data.lines} rowKey={(r) => r.operator.id} cols={[
          { head: t('jobs.operator'), cell: (r) => r.operator.name },
          { head: t('jobs.hours'), cell: (r) => fmt.num(r.hours), className: 'text-right' },
          { head: t('analytics.overtime'), cell: (r) => fmt.num(r.overtime_hours), className: 'text-right' },
          { head: t('b.amount'), cell: (r) => fmt.money(r.amount_paise), className: 'text-right' }]} />
      )}
      {q.data && <p className="mt-2 text-right font-semibold">{t('b.total')}: {fmt.money(q.data.total_paise)}</p>}
    </QueryState>
  );
}

export function Expenses() {
  const { t } = useI18n();
  const fmt = useFmt();
  const [adding, setAdding] = useState(false);
  const [diesel, setDiesel] = useState(false);
  return (
    <>
      <div className="mb-2 flex gap-2">
        <Button size="sm" variant="primary" onClick={() => setDiesel(true)}>{t('analytics.addDiesel')}</Button>
        <Button size="sm" onClick={() => setAdding(true)}>{t('b.add')}</Button>
      </div>
      <PagedList icon={Banknote} title={t('analytics.empty.expenses')} hint={t('analytics.empty.expensesHint')} path="/api/v1/expenses" rowKey={(r) => r.id} cols={[
        { head: t('b.date'), cell: (r) => fmt.date(r.spent_on) }, { head: t('b.machine'), cell: (r) => r.resource?.name ?? '' },
        { head: t('analytics.category'), cell: (r) => r.category }, { head: t('analytics.litres'), cell: (r) => (r.litres ? fmt.num(Number(r.litres)) : ''), className: 'text-right' },
        { head: t('b.amount'), cell: (r) => fmt.money(r.amount_paise), className: 'text-right' },
        { head: t('b.status'), cell: (r) => (r.approved ? t('analytics.approved') : t('analytics.pending')) }]} />
      {adding && <ExpenseForm onClose={() => setAdding(false)} />}
      {diesel && <DieselForm onClose={() => setDiesel(false)} />}
    </>
  );
}

function DieselForm({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const tractors = useApi('/api/v1/resources', { query: { kind: 'tractor' } });
  const combines = useApi('/api/v1/resources', { query: { kind: 'combine' } });
  const machines = [...(tractors.data?.items ?? []), ...(combines.data?.items ?? [])];
  const [machine, setMachine] = useState('');
  const [litres, setLitres] = useState('');
  const [amt, setAmt] = useState('');
  const [day, setDay] = useState(localDate());
  const m = useApiMutation('post', '/api/v1/expenses', ['/api/v1/expenses', '/api/v1/analytics']);
  return (
    <Modal open title={t('analytics.addDiesel')} onClose={onClose}>
      <div className="space-y-3">
        <Field label={t('b.machine')}>
          <Select value={machine} onChange={(ev) => setMachine(ev.target.value)}><option value="" />{machines.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
        </Field>
        <Field label={t('analytics.litres')}><Input inputMode="decimal" value={litres} onChange={(ev) => setLitres(ev.target.value)} /></Field>
        <Field label={t('b.amount')}><Input inputMode="decimal" value={amt} onChange={(ev) => setAmt(ev.target.value)} /></Field>
        <Field label={t('b.date')}><Input type="date" value={day} onChange={(ev) => setDay(ev.target.value)} /></Field>
        <Button variant="primary" disabled={!machine || !litres || !amt || m.isPending}
          onClick={() => m.mutate({ body: { resource_id: machine, category: 'diesel', litres, amount_paise: rupeesToPaise(amt), spent_on: day } }, { onSuccess: onClose, onError: toast.error })}>{t('b.save')}</Button>
      </div>
    </Modal>
  );
}

function ExpenseForm({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [cat, setCat] = useState('');
  const [amt, setAmt] = useState('');
  const [day, setDay] = useState(localDate());
  const m = useApiMutation('post', '/api/v1/expenses', ['/api/v1/expenses', '/api/v1/analytics']);
  return (
    <Modal open title={t('analytics.expenses')} onClose={onClose}>
      <div className="space-y-3">
        <Field label={t('analytics.category')}><Input value={cat} onChange={(ev) => setCat(ev.target.value)} /></Field>
        <Field label={t('b.amount')}><Input inputMode="decimal" value={amt} onChange={(ev) => setAmt(ev.target.value)} /></Field>
        <Field label={t('b.date')}><Input type="date" value={day} onChange={(ev) => setDay(ev.target.value)} /></Field>
        <Button variant="primary" disabled={!cat || !amt || m.isPending} onClick={() => m.mutate({ body: { category: cat, amount_paise: rupeesToPaise(amt), spent_on: day } }, { onSuccess: onClose, onError: toast.error })}>{t('b.save')}</Button>
      </div>
    </Modal>
  );
}
