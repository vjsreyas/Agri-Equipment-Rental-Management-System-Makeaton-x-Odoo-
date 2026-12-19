import { useState } from 'react';
import { useApi, useApiMutation } from '../../api/hooks';
import { PagedList } from '../../components/L6Parts';
import { QueryState, Select, useToast } from '../../components/kit';
import { Activity } from 'lucide-react';
import { Button, EmptyState, PageHeader, Panel, StatusTag } from '../../components/ui';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';

export function SystemScreen() {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const [state, setState] = useState('');
  const integ = useApi('/api/v1/integrations/status', {}, { refetchInterval: 30_000 });
  const retry = useApiMutation('post', '/api/v1/system/jobs/{job_id}/retry', ['/api/v1/system']);
  const down = integ.data?.items.filter((i) => !i.ok).length ?? 0;
  return (
    <div className="space-y-4">
      <PageHeader title={t('nav.system')} subtitle={t('l6.system.subtitle')} />
      <Panel title={t('system.integrations')}>
        <QueryState q={integ}>
          {integ.data && (
            <div className={`mb-3 rounded-lg px-3 py-2 text-[13px] font-medium ${down ? 'bg-[#FEF2F2] text-[#991B1B]' : 'bg-[#ECFDF5] text-[#065F46]'}`}>
              {down ? t('system.degraded', { v: down }) : t('system.allHealthy')}
            </div>
          )}
          {integ.data && integ.data.items.length === 0 && <EmptyState compact icon={Activity} title={t('l6.system.noIntegrations')} description={t('l6.system.noIntegrationsHint')} />}
          {integ.data && integ.data.items.length === 0 && <EmptyState compact title={t('system.noIntegrations')} />}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 text-[13px]">
            {integ.data?.items.map((i) => (
              <div key={i.name} className="border border-[#E5E7EB] rounded-lg p-3 space-y-1">
                <div className="flex items-center justify-between gap-2"><b>{i.name}</b><StatusTag tone={i.ok ? 'emerald' : 'red'} label={i.ok ? t('system.ok') : t('system.down')} /></div>
                <div className="text-[#6B7280]">{i.mode}</div>
                <div className="text-[#6B7280]">{t('system.lastOk')}: {fmt.dateTime(i.last_success_at)}</div>
                {i.last_error && <div className="text-[#991B1B] break-words">{i.last_error}</div>}
              </div>
            ))}
          </div>
        </QueryState>
      </Panel>
      <Panel title={t('system.queue')} action={
        <Select value={state} onChange={(ev) => setState(ev.target.value)}>
          <option value="">{t('b.all')}</option>
          {(['pending', 'running', 'done', 'failed'] as const).map((s) => <option key={s} value={s}>{e('queue_job_state', s)}</option>)}
        </Select>}>
        <PagedList path="/api/v1/system/jobs" query={{ state }} title={t('l6.system.noJobs')} hint={t('l6.system.noJobsHint')} rowKey={(r) => r.id} cols={[
          { head: t('system.kind'), cell: (r) => r.kind },
          { head: t('b.status'), cell: (r) => <StatusTag tone={r.state === 'failed' ? 'red' : 'slate'} label={e('queue_job_state', r.state)} /> },
          { head: t('system.attempts'), cell: (r) => `${r.attempts}/${r.max_attempts}` },
          { head: t('b.date'), cell: (r) => fmt.dateTime(r.run_at) },
          { head: t('system.error'), cell: (r) => r.last_error ?? '' },
          { head: '', cell: (r) => r.state === 'failed' ? <Button size="sm" disabled={retry.isPending} onClick={() => retry.mutate({ path: { job_id: r.id } }, { onError: toast.error })}>{t('common.retry')}</Button> : null }]} />
      </Panel>
    </div>
  );
}
