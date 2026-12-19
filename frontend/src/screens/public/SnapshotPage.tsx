import { useParams } from 'react-router';
import { useApi } from '../../api/hooks';
import { villageName } from '../../api/shared';
import { DataTable } from '../../components/data';
import { LangToggle, QueryState } from '../../components/kit';
import { KpiCard, Panel } from '../../components/ui';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';
import { MachineTable } from '../staff/AnalyticsScreen';

export function SnapshotPage() {
  const { token = '' } = useParams();
  const { t, e, pick } = useI18n();
  const fmt = useFmt();
  const q = useApi('/api/v1/p/snapshot/{token}', { path: { token } }, { retry: false });
  const s = q.data;
  return (
    <div className="max-w-4xl mx-auto p-3 space-y-3">
      <div className="flex justify-between items-center"><h1 className="text-[16px] font-semibold">{t('app.name')}</h1><LangToggle /></div>
      <QueryState q={q}>
        {s && (
          <>
            <p className="text-[12px] text-[#738279]">{t('queue.updated')}: {fmt.dateTime(s.generated_at)}</p>
            {s.today && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <KpiCard label={t('analytics.earned')} value={fmt.money(s.today.earned_today_paise)} />
                <KpiCard label={t('analytics.collected')} value={fmt.money(s.today.collected_today_paise)} />
                <KpiCard label={t('snapshot.machines')} value={s.today.available_machines} />
                <KpiCard label={e('tool_status', 'overdue')} value={s.today.tools_overdue} />
                {s.today.jobs_by_status.map((j) => <KpiCard key={j.state} label={e('booking_state', j.state)} value={j.count} />)}
              </div>
            )}
            {s.fleet && <Panel title={t('nav.fleet')}><MachineTable items={s.fleet.items} /></Panel>}
            {s.collections && (
              <Panel title={t('analytics.collections')}>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
                  <KpiCard label={t('analytics.earned')} value={fmt.money(s.collections.earned_paise)} />
                  <KpiCard label={t('analytics.collected')} value={fmt.money(s.collections.collected_paise)} />
                  <KpiCard label={t('analytics.outstanding')} value={fmt.money(s.collections.outstanding_paise)} />
                  <KpiCard label={t('analytics.deposits')} value={fmt.money(s.collections.deposits_held_paise)} />
                </div>
                <DataTable rows={s.collections.by_village} rowKey={(r) => r.village.id} cols={[
                  { head: t('b.village'), cell: (r) => villageName(r.village, pick) },
                  { head: t('khata.balance'), cell: (r) => fmt.money(r.outstanding_paise), className: 'text-right' }]} />
              </Panel>
            )}
            {s.season && (
              <Panel title={`${t('analytics.season')}: ${s.season.season}`}>
                <DataTable rows={s.season.revenue_by_service_month} rowKey={(r) => r.service_code + r.month} cols={[
                  { head: t('b.service'), cell: (r) => r.service_code }, { head: t('analytics.month'), cell: (r) => r.month },
                  { head: t('analytics.revenue'), cell: (r) => fmt.money(r.revenue_paise), className: 'text-right' }]} />
                <div className="mt-3"><MachineTable items={s.season.machines} /></div>
              </Panel>
            )}
          </>
        )}
      </QueryState>
    </div>
  );
}
