import { useState } from 'react';
import type { S } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { useServices } from '../../api/shared';
import { Field, FarmerPicker, PagedTable, rupeesToPaise } from '../../components/data';
import { Input, QueryState, Select, useToast } from '../../components/kit';
import { Button, KpiCard, Modal, Panel, StatusTag, type Tone } from '../../components/ui';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';

const TONE: Record<string, Tone> = { available: 'emerald', out: 'blue', overdue: 'red', damaged: 'amber' };

export function ToolsScreen() {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const summary = useApi('/api/v1/tools/summary');
  const enums = useApi('/api/v1/meta/enums', {}, { staleTime: Infinity });
  const [status, setStatus] = useState('');
  const [sel, setSel] = useState<S<'ToolOut'> | null>(null);
  return (
    <div className="space-y-4">
      <QueryState q={summary}>
        {summary.data && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <KpiCard label={e('tool_status', 'available')} value={summary.data.available} />
            <KpiCard label={e('tool_status', 'out')} value={summary.data.out} />
            <KpiCard label={t('tools.dueToday')} value={summary.data.due_today} />
            <KpiCard label={e('tool_status', 'overdue')} value={summary.data.overdue} />
            <KpiCard label={t('tools.damageDisputes')} value={summary.data.damage_disputes_open} />
          </div>
        )}
      </QueryState>
      <Panel title={t('nav.tools')} action={
        <Select value={status} onChange={(ev) => setStatus(ev.target.value)}>
          <option value="">{t('b.all')}</option>
          {(enums.data?.tool_statuses ?? []).map((s) => <option key={s} value={s}>{e('tool_status', s)}</option>)}
        </Select>}>
        <PagedTable path="/api/v1/tools" query={{ status }} rowKey={(r) => r.id} onRow={setSel} cols={[
          { head: t('b.name'), cell: (r) => <>{r.name}<div className="text-[11px] text-[#738279]">{r.code}</div></> },
          { head: t('b.status'), cell: (r) => <StatusTag tone={TONE[r.status]} label={e('tool_status', r.status)} /> },
          { head: t('b.farmer'), cell: (r) => r.current_checkout?.farmer.name ?? '' },
          { head: t('tools.due'), cell: (r) => fmt.date(r.current_checkout?.due_at) },
          { head: t('tools.daysOverdue'), cell: (r) => (r.current_checkout?.days_overdue ? r.current_checkout.days_overdue : '') },
        ]} />
      </Panel>
      {sel && (sel.current_checkout ? <Checkin tool={sel} onClose={() => setSel(null)} /> : <Checkout tool={sel} onClose={() => setSel(null)} />)}
    </div>
  );
}

function Checkout({ tool, onClose }: { tool: S<'ToolOut'>; onClose: () => void }) {
  const { t, e } = useI18n();
  const toast = useToast();
  const enums = useApi('/api/v1/meta/enums', {}, { staleTime: Infinity });
  const [farmer, setFarmer] = useState('');
  const [due, setDue] = useState('');
  const [cond, setCond] = useState<S<'ToolCondition'> | ''>('');
  const [dep, setDep] = useState('');
  const svc = useServices();
  const depVal = dep !== '' ? dep : String((svc.byCode.get('small_tool')?.deposit_paise ?? 0) / 100);
  const [method, setMethod] = useState<S<'PaymentMethod'> | ''>('');
  const m = useApiMutation('post', '/api/v1/tools/{tool_id}/checkout', ['/api/v1/tools']);
  return (
    <Modal open title={`${t('tools.checkout')}: ${tool.name}`} onClose={onClose}>
      <div className="space-y-3">
        <Field label={t('b.farmer')}><FarmerPicker value={farmer} onChange={setFarmer} /></Field>
        <Field label={t('tools.due')}><Input type="datetime-local" value={due} onChange={(ev) => setDue(ev.target.value)} /></Field>
        <Field label={t('tools.condition')}>
          <Select value={cond} onChange={(ev) => setCond(ev.target.value as S<'ToolCondition'>)}>
            <option value="" />
            {(enums.data?.tool_conditions ?? []).map((c) => <option key={c} value={c}>{e('tool_condition', c)}</option>)}
          </Select>
        </Field>
        <Field label={t('tools.deposit')}><Input inputMode="decimal" value={depVal} onChange={(ev) => setDep(ev.target.value)} /></Field>
        {(
          <Field label={t('khata.method')}>
            <Select value={method} onChange={(ev) => setMethod(ev.target.value as S<'PaymentMethod'>)}>
              <option value="" />
              {(enums.data?.payment_methods ?? []).map((x) => <option key={x} value={x}>{e('payment_method', x)}</option>)}
            </Select>
          </Field>
        )}
        <Button variant="primary" disabled={!farmer || !due || !method || !cond || m.isPending} onClick={() => m.mutate({
          path: { tool_id: tool.id },
          body: { farmer_id: farmer, due_at: new Date(due).toISOString(), condition: cond as S<'ToolCondition'>, deposit_paise: rupeesToPaise(depVal), deposit_method: method as S<'PaymentMethod'> },
        }, { onSuccess: onClose, onError: toast.error })}>{t('tools.checkout')}</Button>
      </div>
    </Modal>
  );
}

function Checkin({ tool, onClose }: { tool: S<'ToolOut'>; onClose: () => void }) {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const co = tool.current_checkout!;
  const enums = useApi('/api/v1/meta/enums', {}, { staleTime: Infinity });
  const [cond, setCond] = useState<S<'ToolCondition'> | ''>('');
  const [dmg, setDmg] = useState('');
  const [agreed, setAgreed] = useState(true);
  const [done, setDone] = useState<S<'CheckoutOut'> | null>(null);
  const m = useApiMutation('post', '/api/v1/tools/{tool_id}/checkin', ['/api/v1/tools']);
  return (
    <Modal open title={`${t('tools.checkin')}: ${tool.name}`} subtitle={co.farmer.name} onClose={onClose}>
      {done ? (
        <div className="space-y-1 text-[13px]">
          {([[t('tools.rent'), done.rent_paise], [t('tools.late'), done.late_paise], [t('tools.damage'), done.damage_paise], [t('tools.refund'), done.refund_paise]] as [string, number | null | undefined][])
            .map(([k, v]) => <div key={k} className="flex justify-between"><span>{k}</span><b>{fmt.money(v)}</b></div>)}
          <Button onClick={onClose}>{t('common.close')}</Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-[12px] text-[#738279]">{t('tools.deposit')}: {fmt.money(co.deposit_paise)}</p>
          <Field label={t('tools.condition')}>
            <Select value={cond} onChange={(ev) => setCond(ev.target.value as S<'ToolCondition'>)}>
              <option value="" />
              {(enums.data?.tool_conditions ?? []).map((c) => <option key={c} value={c}>{e('tool_condition', c)}</option>)}
            </Select>
          </Field>
          {cond && cond !== 'good' && (
            <>
              <Field label={t('tools.damage')}><Input inputMode="decimal" value={dmg} onChange={(ev) => setDmg(ev.target.value)} /></Field>
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={agreed} onChange={(ev) => setAgreed(ev.target.checked)} />{t('tools.agreed')}</label>
            </>
          )}
          <Button variant="primary" disabled={!cond || m.isPending} onClick={() => m.mutate({
            path: { tool_id: tool.id },
            body: { condition: cond as S<'ToolCondition'>, damage_paise: dmg ? rupeesToPaise(dmg) : 0, damage_agreed: !!dmg && agreed },
          }, { onSuccess: setDone, onError: toast.error })}>{t('tools.checkin')}</Button>
        </div>
      )}
    </Modal>
  );
}
