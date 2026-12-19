import { useState } from 'react';
import { ListOrdered } from 'lucide-react';
import type { S } from '../../api/client';
import { useApi } from '../../api/hooks';
import { useServices, villageName } from '../../api/shared';
import { QueryState } from '../../components/kit';
import { EmptyState, PageHeader, SidePane } from '../../components/ui';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';

function usePane(name: string): [boolean, () => void] {
  const key = `dharti.pane.queue.${name}`;
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(key) !== '0'; } catch { return true; } });
  return [open, () => setOpen((o) => { try { localStorage.setItem(key, o ? '0' : '1'); } catch { /* ignore */ } return !o; })];
}

export function QueueScreen() {
  const { t, pick } = useI18n();
  const fmt = useFmt();
  const services = useServices();
  const [picked, setService] = useState<S<'ServiceCode'> | null>(null);
  const [paneOpen, togglePane] = usePane('services');
  const service = picked ?? services.items[0]?.code;
  const queue = useApi('/api/v1/queue', { query: { service: service as S<'ServiceCode'> } }, { enabled: !!service });
  const items = queue.data?.items ?? [];

  return (
    <div>
      <PageHeader title={t('queue.title')} />
      <QueryState q={services}>
        {services.items.length === 0 ? (
          <div className="bg-white border border-[#E5E7EB] rounded-lg">
            <EmptyState icon={ListOrdered} title={t('l2.queue.noServices.title')} description={t('l2.queue.noServices.hint')} />
          </div>
        ) : (
          <div className="flex flex-col xl:flex-row gap-4 items-start">
            <SidePane open={paneOpen} onToggle={togglePane} side="left" title={t('l2.queue.services')} width="xl:w-[260px] w-full" closeLabel={t('common.close')} openLabel={t('common.open')}>
              <ul className="p-2 space-y-1">
                {services.items.map((item) => {
                  const on = item.code === service;
                  return (
                    <li key={item.code}>
                      <button type="button" onClick={() => setService(item.code)}
                        className={`w-full text-left px-3 py-2 rounded-lg text-[13px] font-medium break-words cursor-pointer ${on ? 'bg-[#17452C] text-white' : 'text-[#374151] hover:bg-[#F3F4F6]'}`}>
                        {pick(item.name, item.name_hi)}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {queue.data && (
                <div className={`m-2 border rounded-lg px-3 py-2.5 ${queue.data.surge ? 'bg-[#FFF7E6] border-[#FCD34D]' : 'bg-[#F9FAFB] border-[#E5E7EB]'}`}>
                  <div className="text-[13px] font-semibold text-[#111827]">{t('surge.label')}: {queue.data.surge ? t('surge.on') : t('surge.off')}</div>
                  <div className="text-[11.5px] text-[#4B5563]">{t('l2.queue.surge.hint')}</div>
                </div>
              )}
            </SidePane>
            <section className="min-w-0 w-full xl:flex-1 bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#E5E7EB] text-[13px] font-semibold text-[#111827] flex flex-wrap items-center justify-between gap-2">
                <span className="truncate">{pick(services.byCode.get(service ?? '')?.name, services.byCode.get(service ?? '')?.name_hi)}</span>
                {queue.data && <span className="text-[12px] font-normal text-[#6B7280]">{t('l2.queue.waiting', { v: items.length })}</span>}
              </div>
              <QueryState q={queue}>
                {items.length === 0 ? (
                  <EmptyState icon={ListOrdered} title={t('queue.empty')} description={t('l2.queue.empty.hint')} />
                ) : (
                  <ol className="divide-y divide-[#E5E7EB]">
                    {items.map((item) => (
                      <li key={item.booking_id} className="flex items-start gap-3 px-4 py-3 text-sm min-w-0">
                        <span className="font-mono text-[12px] px-2 py-0.5 rounded-md bg-[#F3F4F6] text-[#111827] shrink-0">{t('queue.position', { v: item.position })}</span>
                        <div className="min-w-0">
                          <div className="font-medium break-words">{item.farmer.name}</div>
                          <div className="text-[#4B5563] text-[12.5px] break-words">
                            {[item.ref, villageName(item.village, pick), fmt.dateTime(item.received_at)].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </QueryState>
            </section>
          </div>
        )}
      </QueryState>
    </div>
  );
}
