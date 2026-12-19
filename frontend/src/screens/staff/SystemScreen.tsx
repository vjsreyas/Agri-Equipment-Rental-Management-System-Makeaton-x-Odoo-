import { useState } from 'react';
import { useApi, useApiMutation } from '../../api/hooks';
import { PagedTable } from '../../components/data';
import { QueryState, Select, useToast } from '../../components/kit';
import { Button, Panel, StatusTag } from '../../components/ui';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';

export function SystemScreen() {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const [state, setState] = useState('');
  const integ = useApi('/api/v1/integrations/status', {}, { refetchInterval: 30_000 });
  const retry = useApiMutation('post', '/api/v1/system/jobs/{job_id}/retry', ['/api/v1/system']);
  return (
    <div className="space-y-4">
      <Panel title={t('system.integrations')}>
        <QueryState q={integ}>
          <ul className="divide-y divide-[#EEF2ED] text-[13px]">
            {integ.data?.items.map((i) => (
              <li key={i.name} className="py-2 flex flex-wrap items-center gap-3">
                <StatusTag tone={i.ok ? 'emerald' : 'red'} label={i.ok ? t('system.ok') : t('system.down')} />
                <b>{i.name}</b><span className="text-[#738279]">{i.mode}</span>
                <span className="text-[#738279]">{t('system.lastOk')}: {fmt.dateTime(i.last_success_at)}</span>
                {i.last_error && <span className="text-[#991B1B]">{i.last_error}</span>}
              </li>
            ))}
          </ul>
        </QueryState>
      </Panel>
      <Panel title={t('system.queue')} action={
        <Select value={state} onChange={(ev) => setState(ev.target.value)}>
          <option value="">{t('b.all')}</option>
          {(['pending', 'running', 'done', 'failed'] as const).map((s) => <option key={s} value={s}>{e('queue_job_state', s)}</option>)}
        </Select>}>
        <PagedTable path="/api/v1/system/jobs" query={{ state }} rowKey={(r) => r.id} cols={[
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
