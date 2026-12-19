import { useState } from 'react';
import type { S } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { villageName } from '../../api/shared';
import { Field, FarmerPicker, PagedTable, Tabs, rupeesToPaise, useVillages } from '../../components/data';
import { Input, Select, useToast } from '../../components/kit';
import { Button, Modal, Panel, StatusTag } from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';

type Tab = 'khata' | 'payments' | 'invoices' | 'ledger' | 'reminders';

export function KhataScreen() {
  const { t } = useI18n();
  const { can } = useAuth();
  const [tab, setTab] = useState<Tab>('khata');
  const [pay, setPay] = useState<{ farmer?: string } | null>(null);
  return (
    <Panel title={t('nav.khata')} action={can('payments.record') ? <Button variant="primary" size="sm" onClick={() => setPay({})}>{t('khata.record')}</Button> : undefined}>
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'khata', label: t('nav.khata') }, { key: 'payments', label: t('khata.payments') }, { key: 'invoices', label: t('khata.invoices') },
        { key: 'ledger', label: t('khata.ledger') }, { key: 'reminders', label: t('khata.reminders') }]} />
      {tab === 'khata' && <Dues onPay={(farmer) => setPay({ farmer })} />}
      {tab === 'payments' && <Payments />}
      {tab === 'invoices' && <Invoices />}
      {tab === 'ledger' && <Ledger />}
      {tab === 'reminders' && <Reminders />}
      {pay && <PaymentForm farmer={pay.farmer} onClose={() => setPay(null)} />}
    </Panel>
  );
}

function Dues({ onPay }: { onPay: (farmer: string) => void }) {
  const { t, pick } = useI18n();
  const fmt = useFmt();
  const { can } = useAuth();
  const villages = useVillages();
  const [village, setVillage] = useState('');
  const [wo, setWo] = useState<S<'KhataRow'> | null>(null);
  return (
    <>
      <div className="mb-3">
        <Select className="max-w-xs" value={village} onChange={(ev) => setVillage(ev.target.value)}>
          <option value="">{t('b.all')}</option>
          {villages.map((v) => <option key={v.id} value={v.id}>{pick(v.name, v.name_hi)}</option>)}
        </Select>
      </div>
      <PagedTable path="/api/v1/khata" query={{ village_id: village }} rowKey={(r) => r.farmer.id} cols={[
        { head: t('b.farmer'), cell: (r) => <>{r.farmer.name}<div className="text-[11px] text-[#738279]">{r.farmer.phone}</div></> },
        { head: t('b.village'), cell: (r) => villageName(r.village, pick) },
        { head: t('khata.balance'), cell: (r) => <b className="tabular-nums">{fmt.money(r.balance_paise)}</b>, className: 'text-right' },
        { head: '0–30', cell: (r) => fmt.money(r.ageing.d0_30_paise), className: 'text-right' },
        { head: '31–60', cell: (r) => fmt.money(r.ageing.d31_60_paise), className: 'text-right' },
        { head: '60+', cell: (r) => fmt.money(r.ageing.d60_plus_paise), className: 'text-right' },
        { head: t('khata.lastPayment'), cell: (r) => fmt.date(r.last_payment_at) },
        { head: t('khata.remindersSent'), cell: (r) => r.reminders_sent },
        { head: '', cell: (r) => (
          <div className="flex gap-1">
            {can('payments.record') && <Button size="sm" onClick={() => onPay(r.farmer.id)}>{t('khata.record')}</Button>}
            {can('ledger.void') && r.balance_paise > 0 && <Button size="sm" variant="danger" onClick={() => setWo(r)}>{t('khata.writeOff')}</Button>}
          </div>) },
      ]} />
      {wo && <WriteOff row={wo} onClose={() => setWo(null)} />}
    </>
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
  const [method, setMethod] = useState<S<'PaymentMethod'> | ''>('');
  const [amt, setAmt] = useState('');
  const [ref, setRef] = useState('');
  const [done, setDone] = useState<S<'PaymentOut'> | null>(null);
  const m = useApiMutation('post', '/api/v1/payments', ['/api/v1/khata', '/api/v1/payments', '/api/v1/invoices', '/api/v1/farmers']);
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
          {!f0 && <Field label={t('b.farmer')}><FarmerPicker value={farmer} onChange={setFarmer} /></Field>}
          <Field label={t('khata.method')}>
            <Select value={method} onChange={(ev) => setMethod(ev.target.value as S<'PaymentMethod'>)}>
              <option value="" />
              {(enums.data?.payment_methods ?? []).map((x) => <option key={x} value={x}>{e('payment_method', x)}</option>)}
            </Select>
          </Field>
          <Field label={t('b.amount')}><Input inputMode="decimal" value={amt} onChange={(ev) => setAmt(ev.target.value)} /></Field>
          {method === 'upi' && <Field label={t('khata.upiRef')}><Input value={ref} onChange={(ev) => setRef(ev.target.value)} /></Field>}
          <Button variant="primary" disabled={!farmer || !method || !amt || m.isPending} onClick={() => m.mutate({ body: { farmer_id: farmer, method: method as S<'PaymentMethod'>, amount_paise: rupeesToPaise(amt), ...(ref ? { upi_ref: ref } : {}) } }, { onSuccess: setDone, onError: toast.error })}>{t('b.save')}</Button>
        </div>
      )}
    </Modal>
  );
}

function Payments() {
  const { t, e } = useI18n();
  const fmt = useFmt();
  return (
    <PagedTable path="/api/v1/payments" rowKey={(r) => r.id} cols={[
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
      <PagedTable path="/api/v1/invoices" query={{ state }} rowKey={(r) => r.id} cols={[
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
    <PagedTable path="/api/v1/ledger" rowKey={(r) => r.id} cols={[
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
    <PagedTable path="/api/v1/reminders" rowKey={(r) => r.id} cols={[
      { head: t('b.date'), cell: (r) => fmt.dateTime(r.created_at) },
      { head: t('b.farmer'), cell: (r) => r.farmer.name },
      { head: t('khata.template'), cell: (r) => e('template_key', r.template) },
      { head: t('b.status'), cell: (r) => e('outbox_state', r.state) },
    ]} />
  );
}
