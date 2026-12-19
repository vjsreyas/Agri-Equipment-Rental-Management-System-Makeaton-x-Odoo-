import { useState } from 'react';
import type { S } from '../../api/client';
import { useApi } from '../../api/hooks';
import { useServices, villageName } from '../../api/shared';
import { QueryState, Select } from '../../components/kit';
import { Panel } from '../../components/ui';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';

export function QueueScreen() {
  const { t, pick } = useI18n();
  const fmt = useFmt();
  const services = useServices();
  const [picked, setService] = useState<S<'ServiceCode'> | null>(null);
  const service = picked ?? services.items[0]?.code;
  const queue = useApi('/api/v1/queue', { query: { service: service as S<'ServiceCode'> } }, { enabled: !!service });

  return (
    <Panel title={t('queue.title')}>
      <QueryState q={services}>
        <label className="block max-w-xs space-y-1.5 text-sm font-medium">
          <span>{t('queue.service')}</span>
          <Select value={service ?? ''} onChange={(event) => {
            const selected = services.byCode.get(event.currentTarget.value);
            if (selected) setService(selected.code);
          }}>
            {services.items.map((item) => (
              <option key={item.code} value={item.code}>{pick(item.name, item.name_hi)}</option>
            ))}
          </Select>
        </label>
      </QueryState>

      <div className="mt-4">
        <QueryState q={queue}>
          {queue.data?.items.length === 0 && <p className="text-sm text-[#526158]">{t('queue.empty')}</p>}
          <ol className="divide-y divide-[#E0E6DF]">
            {queue.data?.items.map((item) => (
              <li key={item.booking_id} className="flex items-baseline gap-3 py-3 text-sm">
                <span className="font-mono">{t('queue.position', { v: item.position })}</span>
                <div>
                  <div className="font-medium">{item.farmer.name}</div>
                  <div className="text-[#526158]">
                    {[item.ref, villageName(item.village, pick), fmt.dateTime(item.received_at)].filter(Boolean).join(' · ')}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </QueryState>
      </div>
    </Panel>
  );
}
