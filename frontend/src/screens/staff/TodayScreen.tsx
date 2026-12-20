import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AlertTriangle, ClipboardCheck, FileText, PhoneCall, Wrench } from 'lucide-react';
import { useApi, useApiMutation } from '../../api/hooks';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n';
import type { DictKey } from '../../i18n/dict';
import { useFmt } from '../../lib/format';
import { Button } from '../../components/ui';
import { ServiceName, villageName } from '../../api/shared';
import { QueryState, useToast } from '../../components/kit';
import type { S } from '../../api/client';

type CounterKey = keyof S<'TodayCounters'>;
const COUNTERS: { key: CounterKey; icon: React.ComponentType<{ className?: string }>; to?: string; danger?: boolean }[] = [
  { key: 'drafts_to_review', icon: FileText, to: '/inbox' },
  { key: 'bookings_needing_attention', icon: ClipboardCheck, to: '/board' },
  { key: 'tools_overdue', icon: Wrench },
  { key: 'machines_down', icon: AlertTriangle, danger: true },
];

const KIND_STYLE: Record<string, { tag: string; border: string }> = {
  machine_down: { tag: 'bg-[#FEE2E2] text-[#991B1B]', border: 'border-[#FCA5A5] bg-[#FFFDFD]' },
  callback: { tag: 'bg-[#FEF3C7] text-[#92400E]', border: 'border-[#FCD34D] bg-[#FFFDF9]' },
  review_request: { tag: 'bg-[#ECFDF3] text-[#166534]', border: 'border-[#BBF7D0] bg-white' },
};
const DEFAULT_STYLE = { tag: 'bg-[#F1F5F3] text-[#334155]', border: 'border-[#D5DDD7] bg-white' };

function actionLink(a: S<'ActionItem'>): string | null {
  if (a.entity === 'request') return `/inbox?request=${a.id}`;
  if (a.entity === 'callback_task') return `/inbox?tab=callbacks&callback=${a.id}`;
  if (a.entity === 'inbound_event') return '/inbox';
  if (a.entity === 'booking') return `/board?booking=${a.id}`;
  return null;
}

function ForecastPanel() {
  const { t, pick } = useI18n();
  const fmt = useFmt();
  const [shown, setShown] = useState(false);
  const q = useApi('/api/v1/forecast/bookings', {}, { enabled: shown, staleTime: 300_000, retry: false });
  const d = q.data;
  return (
    <section className="bg-white border border-[#E2E7E1] rounded-xl p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold text-[#141E19]">{t('forecast.title')}</h2>
        <div className="flex items-center gap-2">
          {d && <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#EFF3EE] text-[#4E5D55]">{d.source === 'ai' ? t('forecast.ai') : t('forecast.pattern')}</span>}
          {shown && <Button size="sm" disabled={q.isFetching} onClick={() => q.refetch()}>{q.isFetching ? t('common.loading') : t('forecast.refresh')}</Button>}
        </div>
      </div>
      {!shown && <div className="py-4 text-center"><Button size="sm" variant="primary" onClick={() => setShown(true)}>{t('forecast.refresh')}</Button></div>}
      {q.isError && <div className="py-6 text-center text-[13px] text-[#718077]">{t('forecast.unavailable')}</div>}
      {d && <p className="text-[12.5px] text-[#718077] mt-0.5">{d.summary}</p>}
      {d && d.items.length === 0 && <div className="py-6 text-center text-[13px] text-[#718077]">{t('forecast.empty')}</div>}
      {d && d.items.length > 0 && (
        <ul className="mt-3 divide-y divide-[#EEF2ED]">
          {d.items.map((i) => (
            <li key={`${i.farmer_id}-${i.service_code}`} className="py-2.5 flex items-start justify-between gap-3 text-[12.5px]">
              <div className="min-w-0">
                <div className="text-[#141E19]"><span className="font-medium">{i.farmer_name}</span> · <ServiceName code={i.service_code} />{villageName(i.village, pick) ? ` · ${villageName(i.village, pick)}` : ''}</div>
                <div className="text-[11.5px] text-[#718077]">{i.reason}</div>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-medium tabular-nums">{fmt.date(i.expected_from)}{i.expected_to !== i.expected_from ? ` – ${fmt.date(i.expected_to)}` : ''}</div>
                <div className="text-[11.5px] text-[#718077]">{t('forecast.confidence')} {Math.round(i.confidence * 100)}%{i.expected_acres ? ` · ${i.expected_acres} ac` : ''}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function TodayScreen() {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const { can } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const today = useApi('/api/v1/today');
  const board = useApi('/api/v1/board', { query: { kinds: ['operator'] } }, { enabled: can('board.read') });
  const ops = useApi('/api/v1/operators', {}, { enabled: can('board.read') });
  const doneCb = useApiMutation('patch', '/api/v1/callbacks/{callback_id}', ['/api/v1/today', '/api/v1/callbacks', '/api/v1/inbox']);
  const [filter, setFilter] = useState<string>('all');

  const actions = today.data?.actions ?? [];
  const kinds = [...new Set(actions.map((a) => a.kind))];
  const shown = filter === 'all' ? actions : actions.filter((a) => a.kind === filter);
  const onLeave = new Set((ops.data?.items ?? []).filter((o) => o.on_leave_now).map((o) => o.id));

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      <div className="xl:col-span-8 space-y-5 min-w-0">
      <QueryState q={today}>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {COUNTERS.map(({ key, icon: Icon, to, danger }) => {
            const v = today.data?.counters[key] ?? 0;
            const red = danger && v > 0;
            const body = (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-semibold text-[#141E19] leading-tight">{t(`today.counter.${key}` as DictKey)}</span>
                  <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${red ? 'bg-[#FEE2E2] text-[#DC2626]' : 'bg-[#EFF3EE] text-[#4E5D55]'}`}>
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                </div>
                <div className={`text-[26px] font-bold font-mono tabular-nums mt-1 ${red ? 'text-[#DC2626]' : 'text-[#141E19]'}`} data-testid={`counter-${key}`}>{v}</div>
              </>
            );
            const cls = 'text-left bg-white border border-[#E2E7E1] rounded-xl p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)]';
            return to ? (
              <Link key={key} to={to} className={`${cls} hover:border-[#A8B8AC]`}>{body}</Link>
            ) : (
              <div key={key} className={cls}>{body}</div>
            );
          })}
        </div>
      </QueryState>

        <section className="bg-white border border-[#E2E7E1] rounded-xl p-5">
          <h2 className="text-[17px] font-semibold text-[#141E19]">{t('today.actions')}</h2>
          <p className="text-[12.5px] text-[#718077] mt-0.5">{t('today.actionsSub')}</p>
          <div className="flex items-center gap-2 mt-4 flex-wrap">
            {['all', ...kinds].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`px-3 py-1 rounded-full text-[12px] font-medium border cursor-pointer ${
                  filter === k ? 'bg-[#163F2E] text-white border-[#163F2E]' : 'bg-white text-[#4E5D55] border-[#D5DDD7] hover:bg-[#F7F9F6]'
                }`}
              >
                {k === 'all' ? t('today.all') : e('action_kind', k)} ({k === 'all' ? actions.length : actions.filter((a) => a.kind === k).length})
              </button>
            ))}
          </div>
          <div className="space-y-3 mt-4">
            {shown.map((a) => {
              const st = KIND_STYLE[a.kind] ?? DEFAULT_STYLE;
              const link = actionLink(a);
              return (
                <div key={`${a.entity}-${a.id}`} className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${st.border}`}>
                  <div className="min-w-0 space-y-1.5">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold tracking-wide uppercase ${st.tag}`}>
                      {a.kind === 'callback' && <PhoneCall className="w-3 h-3" />}
                      {e('action_kind', a.kind)}
                    </span>
                    <div className="text-[14px] font-semibold text-[#141E19]">{a.title}</div>
                    <div className="text-[12.5px] text-[#5B6B62]">{fmt.dateTime(a.since)} · {fmt.age(fmt.ageSince(a.since))}</div>
                  </div>
                  <div className="flex sm:flex-col items-stretch gap-2 shrink-0 sm:min-w-[160px]">
                    {link && <Button variant="primary" size="sm" onClick={() => nav(link)}>{t('today.open')}</Button>}
                    {a.entity === 'callback_task' && (
                      <Button
                        size="sm"
                        disabled={doneCb.isPending}
                        onClick={() => doneCb.mutate({ path: { callback_id: a.id }, body: { done: true } }, { onError: toast.error, onSuccess: () => toast.push(t('common.saved'), 'success') })}
                      >
                        {t('today.callbackDone')}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
            {today.data && shown.length === 0 && <div className="py-10 text-center text-[13px] text-[#718077]">{t('today.empty')}</div>}
          </div>
        </section>
        {can('analytics.read') && <ForecastPanel />}
      </div>

        <div className="xl:col-span-4 space-y-5">
          {board.data && (
            <section className="bg-white border border-[#E2E7E1] rounded-xl p-5">
              <h2 className="text-[15px] font-semibold text-[#141E19]">{t('today.operators')}</h2>
              <div className="mt-3 divide-y divide-[#EEF2ED]">
                {board.data.rows.map((row) => {
                  const jobs = row.blocks.filter((b) => b.kind === 'job');
                  const away = row.blocks.find((b) => b.kind === 'leave' || b.kind === 'away');
                  const leave = onLeave.has(row.resource.id) || !!away;
                  return (
                    <div key={row.resource.id} className="py-2.5 flex items-center justify-between gap-2 text-[12.5px]">
                      <div className="min-w-0">
                        <div className="text-[#141E19] truncate"><span className="font-medium">{row.resource.name}</span> · {row.resource.code}</div>
                        {jobs.map((b) => (
                          <div key={b.reservation_id} className="text-[11.5px] text-[#718077] truncate">
                            {fmt.time(b.start)}–{fmt.time(b.end)} · {b.farmer_name} · {b.village_name}
                          </div>
                        ))}
                      </div>
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 ${
                        leave ? 'bg-[#F1F5F3] text-[#64748B]' : jobs.length ? 'bg-[#ECFDF3] text-[#166534]' : 'bg-[#FFFBEB] text-[#92400E]'
                      }`}>
                        {leave ? (away ? e('reservation_kind', away.kind) : t('today.onLeave')) : jobs.length ? `${jobs.length} × ${e('reservation_kind', 'job')}` : t('today.free')}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
    </div>
  );
}
