import { useState } from 'react';
import type { S } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { useServices } from '../../api/shared';
import { CalendarCheck, CheckCircle2, Wrench } from 'lucide-react';
import { ListOrEmpty, ToolsSubTabs } from '../../components/L4Parts';
import { Field, FarmerPicker, usePaged, rupeesToPaise, type Col } from '../../components/data';
import { Input, Select, useToast } from '../../components/kit';
import { Button, Modal, PageHeader, Panel, StatusTag, type Tone } from '../../components/ui';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';

const TONE: Record<string, Tone> = { available: 'emerald', out: 'blue', overdue: 'red', damaged: 'amber' };

export function ToolsCustodyScreen() {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const [sel, setSel] = useState<S<'ToolOut'> | null>(null);
  const list = usePaged('/api/v1/tools', {}, 200);
  const held = list.items.filter((x) => x.current_checkout);
  const now = new Date();
  const sameDay = (iso: string) => { const d = new Date(iso); return d.toDateString() === now.toDateString(); };
  const overdue = held.filter((x) => (x.current_checkout?.days_overdue ?? 0) > 0 || x.status === 'overdue');
  const dueToday = held.filter((x) => !overdue.includes(x) && x.current_checkout && sameDay(x.current_checkout.due_at));
  const cols = (action: boolean): Col<S<'ToolOut'>>[] => [
    { head: t('b.name'), cell: (r) => <>{r.name}<div className="text-[11px] text-[#6B7280]">{r.code}</div></> },
    { head: t('tools.heldBy'), cell: (r) => <span className="break-words">{r.current_checkout?.farmer.name}</span> },
    { head: t('tools.due'), cell: (r) => fmt.date(r.current_checkout?.due_at) },
    { head: t('b.status'), cell: (r) => <StatusTag wrap tone={TONE[r.status]} label={e('tool_status', r.status)} /> },
    ...(action ? [{ head: '', cell: (r: S<'ToolOut'>) => <Button size="sm" variant="primary" onClick={() => setSel(r)}>{t('tools.checkin')}</Button> }] : []),
  ];
  return (
    <div>
      <PageHeader title={t('tools.custodyTitle')} subtitle={t('tools.custodySub')} />
      <ToolsSubTabs />
      <div className="space-y-4">
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <Panel title={t('tools.overdueList')}>
            <ListOrEmpty q={list} rows={overdue} rowKey={(r) => r.id} icon={CheckCircle2} cols={cols(true)}
              title={t('tools.overdueEmpty')} />
          </Panel>
          <Panel title={t('tools.dueTodayList')}>
            <ListOrEmpty q={list} rows={dueToday} rowKey={(r) => r.id} icon={CalendarCheck} cols={cols(true)}
              title={t('tools.dueTodayEmpty')} />
          </Panel>
        </div>
        <Panel title={t('tools.holding')}>
          <ListOrEmpty q={list} rows={held} rowKey={(r) => r.id} icon={Wrench} cols={cols(true)}
            title={t('tools.holdingEmpty')} hint={t('tools.holdingEmptyHint')} />
        </Panel>
      </div>
      {sel && (sel.current_checkout ? <Checkin tool={sel} onClose={() => setSel(null)} /> : <Checkout tool={sel} onClose={() => setSel(null)} />)}
    </div>
  );
}

export function Checkout({ tool, onClose }: { tool: S<'ToolOut'>; onClose: () => void }) {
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

export function Checkin({ tool, onClose }: { tool: S<'ToolOut'>; onClose: () => void }) {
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
          <p className="text-[12px] text-[#6B7280]">{t('tools.deposit')}: {fmt.money(co.deposit_paise)}</p>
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
