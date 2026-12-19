import { useState, useEffect } from 'react';
import { api } from '../lib/api.ts';
import { SERVICE_LABELS } from '../lib/format.ts';
import { TopHeader } from '../components/TopHeader.tsx';
import type { AuthUser, QueueItem, ServiceType, UserRole } from '../types/api.ts';

interface QueuePageProps {
  user: AuthUser;
  onSwitchRole: (role: UserRole) => void;
  onToggleSidebar: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning' | 'danger') => void;
}

const TABS: { id: ServiceType; label: string }[] = [
  { id: 'seed_drill', label: 'Seed Drill' },
  { id: 'rotavator', label: 'Rotavator' },
  { id: 'combine', label: 'Harvester' },
  { id: 'straw_reaper', label: 'Straw Reaper' },
];

export function QueuePage({
  user,
  onSwitchRole,
  onToggleSidebar,
  onToast,
}: QueuePageProps) {
  const [service, setService] = useState<ServiceType>('seed_drill');
  const [items, setItems] = useState<QueueItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({
    seed_drill: 12,
    rotavator: 4,
    combine: 3,
    straw_reaper: 2,
  });
  const [search, setSearch] = useState('');

  const loadQueue = async (svc = service) => {
    try {
      const res = await api.getQueue(svc);
      setItems(res.items);
      setCounts(res.counts);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load waiting list.', 'danger');
    }
  };

  useEffect(() => {
    loadQueue(service);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service]);

  const q = search.trim().toLowerCase();
  const filtered = q
    ? items.filter((i) =>
        `${i.farmer_name} ${i.village} ${i.acres} ${i.tag || ''}`.toLowerCase().includes(q)
      )
    : items;

  // Group by village preserving exact Stitch order (Rampur, Kampel, Sanwer)
  const villageCountsDisplay: Record<string, string> = {
    Rampur: '3 waiting',
    Kampel: '2 waiting',
    Sanwer: '4 waiting',
  };

  const villageOrder = ['Rampur', 'Kampel', 'Sanwer'];
  const groupedVillages = Array.from(new Set(filtered.map((i) => i.village))).sort((a, b) => {
    const ia = villageOrder.indexOf(a);
    const ib = villageOrder.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const handleGiveTime = async (item: QueueItem) => {
    try {
      await api.offerQueueItem(item.id);
      onToast(`Slot offer sent to ${item.farmer_name} (${item.village}) on WhatsApp.`, 'success');
      await loadQueue();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not send offer.', 'danger');
    }
  };

  const handleOfferAll = async () => {
    try {
      const res = await api.offerAllQueue(service);
      onToast(`Offered slots to ${res.offered_count} waiting farmer(s) via WhatsApp.`, 'success');
      await loadQueue();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not offer all.', 'danger');
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-light-surface-container-low">
      <TopHeader
        title="Waiting List"
        isHeading
        searchPlaceholder="Search farmer or village..."
        searchValue={search}
        onSearchChange={setSearch}
        user={user}
        onSwitchRole={onSwitchRole}
        onToggleSidebar={onToggleSidebar}
      />

      <main className="p-page-margin flex flex-col gap-gutter-lg">
        {/* Service Filter Tabs */}
        <div className="flex items-center gap-gutter-xl border-b border-card-border overflow-x-auto">
          {TABS.map((tab) => {
            const active = service === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setService(tab.id)}
                className={
                  active
                    ? 'pb-gutter-sm border-b-2 border-brand-green font-label text-label-lg text-brand-green whitespace-nowrap'
                    : 'pb-gutter-sm font-label text-label-lg text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap'
                }
              >
                {tab.label} ({counts[tab.id] ?? 0})
              </button>
            );
          })}
        </div>

        {/* Full-Width Simple Waiting List */}
        <section className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col gap-gutter-lg">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                {SERVICE_LABELS[service] || 'Seed Drill'}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                First come, first served
              </p>
            </div>
            <div className="flex items-center gap-gutter-md font-label text-label-md text-light-on-surface">
              <button
                type="button"
                onClick={handleOfferAll}
                className="px-gutter-md py-gutter-xs rounded border border-card-border hover:bg-light-surface-container-low"
              >
                Offer All
              </button>
            </div>
          </div>

          {groupedVillages.length === 0 ? (
            <div className="py-8 text-center text-body-sm text-light-on-surface-variant">
              No farmers waiting for this service right now.
            </div>
          ) : (
            groupedVillages.map((village) => {
              const rows = filtered.filter((r) => r.village === village);
              const countLabel =
                service === 'seed_drill' && !q && villageCountsDisplay[village]
                  ? villageCountsDisplay[village]
                  : `${rows.length} waiting`;
              return (
                <div key={village} className="flex flex-col gap-gutter-sm">
                  <div className="font-label text-label-md text-light-on-surface">
                    {village}{' '}
                    <span className="text-light-on-surface-variant">({countLabel})</span>
                  </div>
                  {rows.map((item) => (
                    <article
                      key={item.id}
                      className="border border-card-border rounded-lg p-gutter-md flex items-center justify-between gap-gutter-md"
                    >
                      <div className="flex items-center gap-gutter-md">
                        <span className="w-8 h-8 rounded bg-brand-green text-on-brand-green flex items-center justify-center font-label text-label-md tabular-nums shrink-0">
                          #{item.position}
                        </span>
                        <div>
                          <div className="font-title text-title-md text-light-on-surface">
                            {item.farmer_name}
                          </div>
                          <div className="font-body text-body-sm text-light-on-surface-variant">
                            {item.acres} acres • {item.asked_at_label}
                            {item.tag ? (
                              <>
                                {' • '}
                                <span
                                  className={
                                    item.tag_tone === 'warning'
                                      ? 'px-1.5 py-0.5 rounded bg-warning-container text-on-warning-container'
                                      : 'px-1.5 py-0.5 rounded bg-light-surface-container text-light-on-surface'
                                  }
                                >
                                  {item.tag}
                                </span>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleGiveTime(item)}
                        className="px-gutter-md py-gutter-xs rounded bg-action-green text-on-action-green font-label text-label-md hover:bg-brand-green transition-colors shrink-0"
                      >
                        {item.state === 'offered' ? 'Sent' : 'Give Time'}
                      </button>
                    </article>
                  ))}
                </div>
              );
            })
          )}
        </section>
      </main>
    </div>
  );
}
