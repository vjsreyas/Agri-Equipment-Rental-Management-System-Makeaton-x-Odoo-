import { useState } from 'react';
import { Wrench } from 'lucide-react';
import type { S } from '../../api/client';
import { useApi } from '../../api/hooks';
import { usePaged } from '../../components/data';
import { ListOrEmpty, ToolsSubTabs } from '../../components/L4Parts';
import { QueryState, Select } from '../../components/kit';
import { Button, KpiCard, PageHeader, Panel, StatusTag, type Tone } from '../../components/ui';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';
import { Checkin, Checkout } from './ToolsCustodyScreen';

const TONE: Record<string, Tone> = { available: 'emerald', out: 'blue', overdue: 'red', damaged: 'amber' };

export function ToolsScreen() {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const summary = useApi('/api/v1/tools/summary');
  const enums = useApi('/api/v1/meta/enums', {}, { staleTime: Infinity });
  const [status, setStatus] = useState('');
  const [view, setView] = useState<'cards' | 'table'>('cards');
  const [sel, setSel] = useState<S<'ToolOut'> | null>(null);
  const list = usePaged('/api/v1/tools', { status: status || undefined });
  return (
    <div>
      <PageHeader title={t('tools.invTitle')} subtitle={t('tools.invSub')} />
      <ToolsSubTabs />
      <div className="space-y-4">
        <QueryState q={summary}>
          {summary.data && (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
              <KpiCard label={e('tool_status', 'available')} value={summary.data.available} />
              <KpiCard label={e('tool_status', 'out')} value={summary.data.out} />
              <KpiCard label={t('tools.dueToday')} value={summary.data.due_today} />
              <KpiCard label={e('tool_status', 'overdue')} value={summary.data.overdue} />
              <KpiCard label={t('tools.damageDisputes')} value={summary.data.damage_disputes_open} />
            </div>
          )}
        </QueryState>
        <Panel title={t('nav.tools')} action={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={status} onChange={(ev) => setStatus(ev.target.value)}>
              <option value="">{t('b.all')}</option>
              {(enums.data?.tool_statuses ?? []).map((s) => <option key={s} value={s}>{e('tool_status', s)}</option>)}
            </Select>
            <Button size="sm" onClick={() => setView(view === 'cards' ? 'table' : 'cards')}>{view === 'cards' ? t('tools.table') : t('tools.cards')}</Button>
          </div>}>
          {view === 'table' || list.items.length === 0 ? (
            <ListOrEmpty q={list} rows={list.items} rowKey={(r) => r.id} onRow={setSel} icon={Wrench}
              title={status ? t('tools.noMatch') : t('tools.noTools')} hint={status ? t('tools.noMatchHint') : t('tools.noToolsHint')}
              cols={[
                { head: t('b.name'), cell: (r) => <>{r.name}<div className="text-[11px] text-[#6B7280]">{r.code}</div></> },
                { head: t('b.status'), cell: (r) => <StatusTag wrap tone={TONE[r.status]} label={e('tool_status', r.status)} /> },
                { head: t('b.farmer'), cell: (r) => r.current_checkout?.farmer.name ?? '' },
                { head: t('tools.due'), cell: (r) => fmt.date(r.current_checkout?.due_at) },
                { head: t('tools.daysOverdue'), cell: (r) => (r.current_checkout?.days_overdue ? r.current_checkout.days_overdue : '') },
              ]} />
          ) : (
            <QueryState q={list}>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                {list.items.map((r) => (
                  <button key={r.id} type="button" onClick={() => setSel(r)}
                    className="min-w-0 text-left bg-white border border-[#E5E7EB] rounded-lg p-3 hover:border-[#2E7D4F] cursor-pointer">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><p className="text-[13px] font-semibold truncate">{r.name}</p><p className="text-[11px] text-[#6B7280] truncate">{r.code}</p></div>
                      <StatusTag wrap tone={TONE[r.status]} label={e('tool_status', r.status)} />
                    </div>
                    {r.current_checkout && (
                      <p className="mt-2 text-[12px] text-[#4B5563] break-words">{r.current_checkout.farmer.name} · {fmt.date(r.current_checkout.due_at)}</p>
                    )}
                  </button>
                ))}
              </div>
              {list.hasNextPage && <div className="mt-3 text-center"><Button size="sm" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{t('common.more')}</Button></div>}
            </QueryState>
          )}
        </Panel>
      </div>
      {sel && (sel.current_checkout ? <Checkin tool={sel} onClose={() => setSel(null)} /> : <Checkout tool={sel} onClose={() => setSel(null)} />)}
    </div>
  );
}
