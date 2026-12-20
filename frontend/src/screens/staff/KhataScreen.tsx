import { useState } from 'react';
import type { S } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { villageName } from '../../api/shared';
import { Field, FarmerPicker, Tabs, rupeesToPaise, usePaged, useVillages } from '../../components/data';
import { Input, Select, useToast } from '../../components/kit';
import { Button, EmptyState, KpiCard, Modal, PageHeader, Panel, SidePane, StatusTag } from '../../components/ui';
import { PagedList, usePane } from '../../components/L5Parts';
import { QueryState } from '../../components/kit';
import { Banknote, FileText, BookOpen, Bell, Users, ReceiptText } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';

type Tab = 'khata' | 'payments' | 'invoices' | 'ledger' | 'reminders';

export function KhataScreen() {
  const { t } = useI18n();
  const { can } = useAuth();
  const [tab, setTab] = useState<Tab>('khata');
  const [pay, setPay] = useState<{ farmer?: string } | null>(null);
  const q = useApi('/api/v1/analytics/collections', { query: { range: 'season' } as never });
  const fmt = useFmt();
  const c = q.data;
  const pct = (n: number) => (c && c.earned_paise > 0 ? `${fmt.num((n * 100) / c.earned_paise)}% ` : '');
  return (
    <div>
      <PageHeader title={t('nav.khata')} subtitle={t('khata.sub')} actions={can('payments.record') ? <Button variant="primary" size="sm" onClick={() => setPay({})}>{t('khata.record')}</Button> : undefined} />
      {c && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <KpiCard label={t('analytics.earned')} value={fmt.money(c.earned_paise)} />
          <KpiCard label={t('analytics.collected')} value={fmt.money(c.collected_paise)} tone="emerald" sub={`${pct(c.collected_paise)}${t('khata.collectedPct')}`} />
          <KpiCard label={t('analytics.outstanding')} value={fmt.money(c.outstanding_paise)} tone="amber" sub={`${pct(c.outstanding_paise)}${t('khata.creditPct')}`} />
          <KpiCard label={t('khata.depositsHeld')} value={fmt.money(c.deposits_held_paise)} tone="blue" />
        </div>
      )}
      <Panel noPadding>
        <div className="p-4">
          <Tabs value={tab} onChange={setTab} tabs={[
            { key: 'khata', label: t('nav.khata') }, { key: 'payments', label: t('khata.payments') }, { key: 'invoices', label: t('khata.invoices') },
            { key: 'ledger', label: t('khata.ledger') }, { key: 'reminders', label: t('khata.reminders') }]} />
          {tab === 'khata' && <Dues onPay={(farmer) => setPay({ farmer })} />}
          {tab === 'payments' && <Payments />}
          {tab === 'invoices' && <Invoices />}
          {tab === 'ledger' && <Ledger />}
          {tab === 'reminders' && <Reminders />}
        </div>
      </Panel>
      {pay && <PaymentForm farmer={pay.farmer} onClose={() => setPay(null)} />}
    </div>
  );
}

function Dues({ onPay }: { onPay: (farmer: string) => void }) {
  const { t, pick } = useI18n();
  const fmt = useFmt();
  const { can } = useAuth();
  const villages = useVillages();
  const [village, setVillage] = useState('');
  const [wo, setWo] = useState<S<'KhataRow'> | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [open, toggle] = usePane('khata', 'statement', true);
  return (
    <div className="flex flex-col xl:flex-row gap-4 items-start">
      <div className="min-w-0 flex-1 w-full">
      <div className="mb-3">
        <Select className="max-w-xs" value={village} onChange={(ev) => setVillage(ev.target.value)}>
          <option value="">{t('b.all')}</option>
          {villages.map((v) => <option key={v.id} value={v.id}>{pick(v.name, v.name_hi)}</option>)}
        </Select>
      </div>
      <PagedList icon={Users} title={t('khata.empty.dues')} hint={t('khata.empty.duesHint')} path="/api/v1/khata" query={{ village_id: village }} rowKey={(r) => r.farmer.id} cols={[
        { head: t('b.farmer'), cell: (r) => <>{r.farmer.name}<div className="text-[11px] text-[#6B7280]">{r.farmer.phone}</div></> },
        { head: t('b.village'), cell: (r) => villageName(r.village, pick) },
        { head: t('khata.balance'), cell: (r) => <b className="tabular-nums">{fmt.money(r.balance_paise)}</b>, className: 'text-right' },
        { head: '0–30', cell: (r) => fmt.money(r.ageing.d0_30_paise), className: 'text-right' },
        { head: '31–60', cell: (r) => fmt.money(r.ageing.d31_60_paise), className: 'text-right' },
        { head: '60+', cell: (r) => fmt.money(r.ageing.d60_plus_paise), className: 'text-right' },
        { head: t('khata.lastPayment'), cell: (r) => fmt.date(r.last_payment_at) },
        { head: t('khata.remindersSent'), cell: (r) => r.reminders_sent },
        { head: '', cell: (r) => (
          <div className="flex gap-1">
            <Button size="sm" onClick={() => setSel(r.farmer.id)}>{t('khata.openStatement')}</Button>
            {can('payments.record') && <Button size="sm" onClick={() => onPay(r.farmer.id)}>{t('khata.record')}</Button>}
            {can('ledger.void') && r.balance_paise > 0 && <Button size="sm" variant="danger" onClick={() => setWo(r)}>{t('khata.writeOff')}</Button>}
          </div>) },
      ]} />
      {wo && <WriteOff row={wo} onClose={() => setWo(null)} />}
      </div>
      <SidePane open={open} onToggle={toggle} title={t('khata.statement')} width="xl:w-[340px] w-full" closeLabel={t('common.close')} openLabel={t('common.open')}>
        {sel ? <Statement id={sel} onClear={() => setSel(null)} /> : <EmptyState compact icon={ReceiptText} title={t('khata.statementPick')} description={t('khata.statementPickHint')} />}
      </SidePane>
    </div>
  );
}

function Statement({ id, onClear }: { id: string; onClear: () => void }) {
  const { t } = useI18n();
  const fmt = useFmt();
  const q = useApi('/api/v1/farmers/{farmer_id}/statement', { path: { farmer_id: id } } as never);
  const d = q.data as S<'StatementOut'> | undefined;
  return (
    <QueryState q={q}>
      {d && (
        <div className="p-4 space-y-3 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0"><div className="font-semibold text-[13px] truncate">{d.farmer.name}</div><div className="text-[11px] text-[#6B7280] break-words">{d.farmer.phone}</div></div>
            <Button size="sm" onClick={onClear}>{t('common.close')}</Button>
          </div>
          <div className="grid grid-cols-3 gap-2 text-[12px]">
            <div><div className="text-[#6B7280]">{t('khata.billed')}</div><b className="tabular-nums">{fmt.money(d.total_billed_paise)}</b></div>
            <div><div className="text-[#6B7280]">{t('khata.paid')}</div><b className="tabular-nums">{fmt.money(d.total_paid_paise)}</b></div>
            <div><div className="text-[#6B7280]">{t('khata.balance')}</div><b className="tabular-nums">{fmt.money(d.balance_paise)}</b></div>
          </div>
          {d.lines.length === 0 ? <EmptyState compact icon={ReceiptText} title={t('khata.statementEmpty')} description={t('khata.statementEmptyHint')} /> : (
            <ul className="divide-y divide-[#F3F4F6] text-[12px]">
              {d.lines.map((l, i) => (
                <li key={i} className="py-2 flex justify-between gap-2">
                  <div className="min-w-0"><div className="break-words">{l.description}</div><div className="text-[11px] text-[#6B7280]">{fmt.date(l.date)}</div></div>
                  <div className="text-right tabular-nums shrink-0">{l.debit_paise > 0 ? <div>{t('khata.debit')} {fmt.money(l.debit_paise)}</div> : null}{l.credit_paise > 0 ? <div className="text-[#166534]">{t('khata.credit')} {fmt.money(l.credit_paise)}</div> : null}</div>
                </li>))}
            </ul>)}
        </div>
      )}
    </QueryState>
  );
}

function WriteOff({ row, onClose }: { row: S<'KhataRow'>; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [amt, setAmt] = useState('');
  const [reason, setReason] = useState('');
  const m = useApiMutation('post', '/api/v1/ledger/write-off', ['/api/v1/khata', '/api/v1/ledger', '/api/v1/farmers']);
  return (
    <Modal open title={`${t('khata.writeOff')}: ${row.farmer.name}`} onClose={onClose}>
      <div className="space-y-3">
        <Field label={t('b.amount')}><Input inputMode="decimal" value={amt} onChange={(ev) => setAmt(ev.target.value)} /></Field>
        <Field label={t('b.reason')}><Input value={reason} onChange={(ev) => setReason(ev.target.value)} /></Field>
        <Button variant="danger" disabled={!amt || !reason || m.isPending} onClick={() => m.mutate({ body: { farmer_id: row.farmer.id, amount_paise: rupeesToPaise(amt), reason } }, { onSuccess: onClose, onError: toast.error })}>{t('khata.writeOff')}</Button>
      </div>
    </Modal>
  );
}

function PaymentForm({ farmer: f0, onClose }: { farmer?: string | undefined; onClose: () => void }) {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const enums = useApi('/api/v1/meta/enums', {}, { staleTime: Infinity });
  const [farmer, setFarmer] = useState(f0 ?? '');
  const [invoiceId, setInvoiceId] = useState('');
  const [method, setMethod] = useState<S<'PaymentMethod'> | ''>('');
  const [amt, setAmt] = useState('');
  const [ref, setRef] = useState('');
  const [done, setDone] = useState<S<'PaymentOut'> | null>(null);
  const invoices = usePaged('/api/v1/invoices', { farmer_id: farmer, state: 'posted' }, 50, !!farmer && !done);
  const openInvoices = invoices.items.filter((invoice) => invoice.balance_paise > 0);
  const selectedInvoice = openInvoices.find((invoice) => invoice.id === invoiceId);
  const amount = rupeesToPaise(amt);
  const exceedsBalance = !!selectedInvoice && amount > selectedInvoice.balance_paise;
  const m = useApiMutation('post', '/api/v1/payments', ['/api/v1/khata', '/api/v1/payments', '/api/v1/invoices', '/api/v1/farmers']);
  const canSubmit = !!(farmer && method && Number.isSafeInteger(amount) && amount > 0 && !exceedsBalance &&
    (!invoiceId || selectedInvoice) && (method !== 'upi' || ref.trim()) && !m.isPending);
  const submit = () => {
    if (!canSubmit || !method) return;
    m.mutate({ body: {
      farmer_id: farmer,
      method,
      amount_paise: amount,
      ...(method === 'upi' ? { upi_ref: ref.trim() } : {}),
      ...(selectedInvoice ? { allocations: [{ invoice_id: selectedInvoice.id, amount_paise: amount }] } : {}),
    } }, {
      onSuccess: setDone,
      onError: (error) => { toast.error(error); if (selectedInvoice) void invoices.refetch(); },
    });
  };
  return (
    <Modal open title={t('khata.record')} onClose={onClose}>
      {done ? (
        <div className="space-y-1 text-[13px]">
          {done.allocations.map((a) => <div key={a.invoice_id} className="flex justify-between"><span>{a.invoice_number}</span><b>{fmt.money(a.amount_paise)}</b></div>)}
          {done.unallocated_paise > 0 && <div className="flex justify-between"><span>{t('khata.advance')}</span><b>{fmt.money(done.unallocated_paise)}</b></div>}
          <div className="flex justify-between"><span>{t('khata.balance')}</span><b>{fmt.money(done.balance_after_paise)}</b></div>
          <Button onClick={onClose}>{t('common.close')}</Button>
        </div>
      ) : (
        <div className="space-y-3">
          {!f0 && <Field label={t('b.farmer')}><FarmerPicker value={farmer} onChange={(id) => { setFarmer(id); setInvoiceId(''); }} /></Field>}
          {farmer && <QueryState q={invoices}>
            <Field label={t('khata.allocated')}>
              <Select value={invoiceId} onChange={(event) => setInvoiceId(event.target.value)}>
                <option value="">{t('khata.oldestFirst')}</option>
                {invoiceId && !selectedInvoice && <option value={invoiceId} disabled>{t('khata.billUnavailable')}</option>}
                {openInvoices.map((invoice) => (
                  <option key={invoice.id} value={invoice.id}>
                    {invoice.number} · {fmt.date(invoice.issued_at)} · {fmt.money(invoice.balance_paise)}
                  </option>
                ))}
              </Select>
            </Field>
            {invoices.hasNextPage && <Button size="sm" disabled={invoices.isFetchingNextPage} onClick={() => void invoices.fetchNextPage()}>{t('common.more')}</Button>}
          </QueryState>}
          <Field label={t('khata.method')}>
            <Select value={method} onChange={(ev) => setMethod(ev.target.value as S<'PaymentMethod'>)}>
              <option value="" />
              {(enums.data?.payment_methods ?? []).map((x) => <option key={x} value={x}>{e('payment_method', x)}</option>)}
            </Select>
          </Field>
          <Field label={t('b.amount')}><Input inputMode="decimal" value={amt} onChange={(ev) => setAmt(ev.target.value)} /></Field>
          {exceedsBalance && <p role="alert" className="text-sm text-red-700">{t('khata.exceedsBill')}</p>}
          {method === 'upi' && <Field label={t('khata.upiRef')}><Input value={ref} onChange={(ev) => setRef(ev.target.value)} /></Field>}
          <Button variant="primary" disabled={!canSubmit} onClick={submit}>{t('b.save')}</Button>
        </div>
      )}
    </Modal>
  );
}

function Payments() {
  const { t, e } = useI18n();
  const fmt = useFmt();
  return (
    <PagedList icon={Banknote} title={t('khata.empty.payments')} hint={t('khata.empty.paymentsHint')} path="/api/v1/payments" rowKey={(r) => r.id} cols={[
      { head: t('b.date'), cell: (r) => fmt.dateTime(r.received_at) },
      { head: t('b.farmer'), cell: (r) => r.farmer.name },
      { head: t('khata.method'), cell: (r) => e('payment_method', r.method) },
      { head: t('b.amount'), cell: (r) => fmt.money(r.amount_paise), className: 'text-right' },
      { head: t('khata.allocated'), cell: (r) => r.allocations.map((a) => a.invoice_number).join(', ') },
      { head: t('khata.advance'), cell: (r) => (r.unallocated_paise ? fmt.money(r.unallocated_paise) : '') },
    ]} />
  );
}

function Invoices() {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const { can } = useAuth();
  const [state, setState] = useState('');
  const [voiding, setVoiding] = useState<S<'InvoiceOut'> | null>(null);
  const [reason, setReason] = useState('');
  const enums = useApi('/api/v1/meta/enums', {}, { staleTime: Infinity });
  const m = useApiMutation('post', '/api/v1/invoices/{invoice_id}/void', ['/api/v1/invoices', '/api/v1/khata']);
  return (
    <>
      <div className="mb-3">
        <Select className="max-w-xs" value={state} onChange={(ev) => setState(ev.target.value)}>
          <option value="">{t('b.all')}</option>
          {(enums.data?.invoice_states ?? []).map((s) => <option key={s} value={s}>{e('invoice_state', s)}</option>)}
        </Select>
      </div>
      <PagedList icon={FileText} title={t('khata.empty.invoices')} hint={t('khata.empty.invoicesHint')} path="/api/v1/invoices" query={{ state }} rowKey={(r) => r.id} cols={[
        { head: '#', cell: (r) => r.number },
        { head: t('b.farmer'), cell: (r) => r.farmer.name },
        { head: t('b.date'), cell: (r) => fmt.date(r.issued_at) },
        { head: t('b.status'), cell: (r) => <StatusTag label={e('invoice_state', r.state)} /> },
        { head: t('b.total'), cell: (r) => fmt.money(r.total_paise), className: 'text-right' },
        { head: t('khata.balance'), cell: (r) => fmt.money(r.balance_paise), className: 'text-right' },
        { head: '', cell: (r) => (
          <div className="flex gap-1">
            <a className="text-[12px] text-[#1E40AF] underline self-center" href={r.bill_url} target="_blank" rel="noreferrer">{t('khata.bill')}</a>
            {can('ledger.void') && r.state === 'posted' && <Button size="sm" variant="danger" onClick={() => setVoiding(r)}>{t('khata.void')}</Button>}
          </div>) },
      ]} />
      {voiding && (
        <Modal open title={`${t('khata.void')} ${voiding.number}`} onClose={() => setVoiding(null)}>
          <Field label={t('b.reason')}><Input value={reason} onChange={(ev) => setReason(ev.target.value)} /></Field>
          <div className="mt-3"><Button variant="danger" disabled={!reason || m.isPending} onClick={() => m.mutate({ path: { invoice_id: voiding.id }, body: { reason } }, { onError: toast.error, onSuccess: () => { setVoiding(null); setReason(''); } })}>{t('khata.void')}</Button></div>
        </Modal>
      )}
    </>
  );
}

function Ledger() {
  const { t, e } = useI18n();
  const fmt = useFmt();
  return (
    <PagedList icon={BookOpen} title={t('khata.empty.ledger')} hint={t('khata.empty.ledgerHint')} path="/api/v1/ledger" rowKey={(r) => r.id} cols={[
      { head: t('b.date'), cell: (r) => fmt.dateTime(r.created_at) },
      { head: t('khata.account'), cell: (r) => e('ledger_account', r.account) },
      { head: t('b.amount'), cell: (r) => fmt.money(r.amount_paise), className: 'text-right' },
      { head: t('khata.ref'), cell: (r) => r.ref_type },
      { head: t('b.reason'), cell: (r) => r.reason ?? '' },
    ]} />
  );
}

function Reminders() {
  const { t, e } = useI18n();
  const fmt = useFmt();
  return (
    <PagedList icon={Bell} title={t('khata.empty.reminders')} hint={t('khata.empty.remindersHint')} path="/api/v1/reminders" rowKey={(r) => r.id} cols={[
      { head: t('b.date'), cell: (r) => fmt.dateTime(r.created_at) },
      { head: t('b.farmer'), cell: (r) => r.farmer.name },
      { head: t('khata.template'), cell: (r) => e('template_key', r.template) },
      { head: t('b.status'), cell: (r) => e('outbox_state', r.state) },
    ]} />
  );
}
