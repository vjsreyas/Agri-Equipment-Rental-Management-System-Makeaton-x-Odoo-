import { useParams, useSearchParams } from 'react-router';
import { useApi } from '../../api/hooks';
import { TableOrEmpty } from '../../components/L5Parts';
import { QueryState } from '../../components/kit';
import { Panel } from '../../components/ui';
import { PublicShell } from './PublicShell';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';

export function QueuePage() {
  const { token = '' } = useParams();
  const [sp] = useSearchParams();
  const { t } = useI18n();
  const fmt = useFmt();
  const service = sp.get('service');
  const q = useApi('/api/v1/p/queue/{token}', { path: { token }, query: service ? ({ service } as never) : {} }, { refetchInterval: 30_000, retry: false });
  return (
    <PublicShell>
      <QueryState q={q}>
        {q.data && (
          <Panel title={`${t('nav.queue')}: ${q.data.service_hi}`} subtitle={`${t('queue.updated')}: ${fmt.dateTime(q.data.updated_at)}`}>
            <TableOrEmpty title={t('public.emptyQueue')} rows={q.data.items} rowKey={(r) => String(r.position)} cols={[
              { head: '#', cell: (r) => r.position },
              { head: t('b.name'), cell: (r) => r.name_masked },
              { head: t('b.village'), cell: (r) => r.village ?? '' },
              { head: t('queue.estimated'), cell: (r) => fmt.date(r.estimated_day) },
            ]} />
          </Panel>
        )}
      </QueryState>
    </PublicShell>
  );
}
