import { useState } from 'react';
import { AlertTriangle, ArrowUpDown, ExternalLink, MapPin, Zap } from 'lucide-react';
import { Button, Modal } from '../components/ui';

const CLUSTERS = [
  {
    village: 'Rampur Village Cluster',
    meta: '3 waitlisted • 2.4 km cluster distance',
    items: [
      { pos: '#1', name: 'Mohan Lal', phone: '+91 98261 44556', detail: 'Seed Drill • 8.0 acres • Received 10:14 AM (3.8h ago) • Next Eligible', canOffer: true },
      { pos: '#2', name: 'Radheshyam', phone: '+91 94255 77889', detail: 'Seed Drill • 7.0 acres • Received 10:20 AM (3.7h ago) • In Cluster Queue', canOffer: true },
      { pos: '#5', name: 'Ramesh Patel', phone: '+91 98260 44321', detail: 'Seed Drill • 6.0 acres • Received 10:52 AM', canOffer: false },
    ],
  },
  {
    village: 'Kampel Village Cluster',
    meta: '2 waitlisted',
    items: [
      { pos: '#3', name: 'Shivraj Singh', phone: '+91 98260 11223', detail: 'Seed Drill • 12.0 acres • Received 10:22 AM', override: 'Moved up — Crop-loss risk • By VJ', canOffer: true },
      { pos: '#6', name: 'Gopal Yadav', phone: '+91 98260 88711', detail: 'Seed Drill • 8.5 acres • Received 11:15 AM', canOffer: false },
    ],
  },
  {
    village: 'Sanwer Village Cluster',
    meta: '4 waitlisted',
    items: [
      { pos: '#4', name: 'Jagdish Patel', phone: '+91 94250 88712', detail: 'Seed Drill • 6.5 acres • Received 10:30 AM', groupTag: 'Group Booking (20 families)', canOffer: false },
    ],
  },
];

const AUDIT_LOG = [
  { time: '11:02 AM', text: 'Rank #7 → #3: Shivraj Singh moved up. Reason: Crop-loss risk (waterlogging warning). Authorized by VJ (Manager).' },
  { time: '10:35 AM', text: 'Rank #4: Jagdish Patel added (Group Booking sequence).' },
  { time: '09:48 AM', text: 'Rank #1: Mohan Lal added (Direct intake confirmed).' },
  { time: '09:15 AM', text: 'Surge Mode enabled by VJ (100mm rain trigger reached).' },
];

export function QueueScreen({
  surgeEnabled,
  onToggleSurge,
  onToast,
}: {
  surgeEnabled: boolean;
  onToggleSurge: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [tab, setTab] = useState('sd');
  const [reorderOpen, setReorderOpen] = useState(false);
  const [reason, setReason] = useState('');

  return (
    <div className="space-y-4">
      <h1 className="text-[22px] font-bold text-[#141E19] tracking-tight">Queue • Fair Waitlist &amp; Surge Mode</h1>

      {/* Surge Mode Banner */}
      <div className="bg-white border border-[#E2E7E1] rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[14px] font-semibold text-[#141E19]">
            <AlertTriangle className="w-4 h-4 text-[#D97706]" />
            Surge Mode: Sowing Window Open (100mm Rain Advisory)
          </div>
          <div className="flex items-center gap-3 text-[12px] text-[#4E5D55]">
            <button
              type="button"
              onClick={onToggleSurge}
              className={`w-10 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${surgeEnabled ? 'bg-[#1F6E4A]' : 'bg-[#CBD4CA]'}`}
            >
              <span className={`block w-4 h-4 rounded-full bg-white transition-transform ${surgeEnabled ? 'translate-x-5' : ''}`} />
            </button>
            <span>
              {surgeEnabled ? 'Surge Mode Active' : 'Surge Mode Off'} • Clustering waitlist by village to minimize transit time • 12 farmers notified of positions via WhatsApp
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button variant="secondary" size="sm" onClick={() => onToast('Public queue link copied to clipboard.', 'info')}>
            <ExternalLink className="w-3.5 h-3.5" /> Public Queue Link
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setReorderOpen(true)}>
            <ArrowUpDown className="w-3.5 h-3.5" /> Manual Reorder (Reason Required)
          </Button>
          <Button variant="primary" size="sm" onClick={() => onToast('Promoted Mohan Lal (#1) to confirmed slot.', 'success')}>
            <Zap className="w-3.5 h-3.5" /> Promote Next Waitlisted
          </Button>
        </div>
      </div>

      {/* Service Tabs */}
      <div className="flex items-center gap-5 border-b border-[#E2E7E1] overflow-x-auto text-[13px]">
        {[
          ['sd', 'Seed Drill (12 waitlisted)'],
          ['rot', 'Tractor + Rotavator (4)'],
          ['ch', 'Combine Harvester (3)'],
          ['sr', 'Straw Reaper (2)'],
        ].map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`pb-2.5 whitespace-nowrap shrink-0 font-medium border-b-2 cursor-pointer ${
              tab === k ? 'border-[#163F2E] text-[#141E19] font-semibold' : 'border-transparent text-[#718077] hover:text-[#141E19]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Ranked Waitlist */}
        <section className="xl:col-span-8 bg-white border border-[#E2E7E1] rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-[#141E19]">Ranked Waitlist • Seed Drill Sowing</h2>
              <p className="text-[12px] text-[#718077]">Ordered by Receipt Time • Clustered by Village</p>
            </div>
            <div className="flex items-center gap-3 text-[12px] text-[#4E5D55]">
              <button type="button" onClick={() => onToast('Bulk slot offer queued for Rampur cluster.', 'info')} className="hover:text-[#163F2E] cursor-pointer">Bulk Offer</button>
              <button type="button" onClick={() => onToast('Sorted by distance from Indore hub.', 'info')} className="hover:text-[#163F2E] cursor-pointer">Filter by Distance</button>
            </div>
          </div>

          {CLUSTERS.map((cl) => (
            <div key={cl.village} className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#141E19]">
                <MapPin className="w-3.5 h-3.5 text-[#163F2E]" />
                {cl.village}
                <span className="font-normal text-[#718077] text-[12px]">({cl.meta})</span>
              </div>
              <div className="space-y-2">
                {cl.items.map((it) => (
                  <div key={it.pos} className="border border-[#E2E7E1] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-[#163F2E] text-white font-mono text-[12.5px] font-semibold flex items-center justify-center shrink-0">
                        {it.pos}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-[#141E19] truncate">
                          {it.name} <span className="font-normal text-[#4E5D55]">• {it.phone}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-[#718077] mt-0.5">
                          <span>{it.detail}</span>
                          {'override' in it && it.override && (
                            <span className="px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] font-medium text-[10.5px]">{it.override}</span>
                          )}
                          {'groupTag' in it && it.groupTag && (
                            <span className="px-2 py-0.5 rounded bg-[#ECFDF3] text-[#166534] font-medium text-[10.5px]">{it.groupTag}</span>
                          )}
                        </div>
                      </div>
                    </div>
                    {it.canOffer && (
                      <div className="flex items-center gap-2 shrink-0">
                        <Button variant="primary" size="sm" onClick={() => onToast(`Slot offered to ${it.name} (${it.pos}).`, 'success')}>
                          Offer Slot
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => onToast(`Viewing details for ${it.name}.`, 'info')}>
                          Details
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>

        {/* Right rail: Impact & Audit Log */}
        <div className="xl:col-span-4 space-y-5">
          <section className="bg-white border border-[#E2E7E1] rounded-xl p-5 space-y-4">
            <h2 className="text-[15px] font-semibold text-[#141E19]">Surge Mode Impact &amp; Metrics</h2>
            <div>
              <div className="text-[24px] font-bold text-[#163F2E] font-mono tabular-nums">42 km</div>
              <div className="text-[12px] text-[#718077]">Travel Distance Saved (via village clustering vs. sequential)</div>
            </div>
            <div>
              <div className="text-[24px] font-bold text-[#141E19] font-mono tabular-nums">12</div>
              <div className="text-[12px] text-[#718077]">Hindi SMS/WhatsApp position alerts sent</div>
            </div>
            <div className="pt-2 border-t border-[#EEF2ED]">
              <div className="text-[12px] font-medium text-[#141E19] mb-2">Public Queue Page: Active (Signed Link)</div>
              <Button variant="secondary" size="sm" onClick={() => onToast('Copied signed public queue URL.', 'success')}>
                Copy Public Queue Link
              </Button>
            </div>
            <div className="pt-2">
              <div className="flex justify-between text-[12px] font-medium text-[#141E19] mb-1.5">
                <span>Clustering Efficiency</span>
                <span className="font-mono">92%</span>
              </div>
              <div className="h-2 rounded-full bg-[#E5EBE6] overflow-hidden">
                <div className="h-full rounded-full bg-[#1F6E4A] w-[92%]" />
              </div>
            </div>
          </section>

          <section className="bg-white border border-[#E2E7E1] rounded-xl p-5 space-y-3">
            <h2 className="text-[15px] font-semibold text-[#141E19]">Queue Override Audit Log</h2>
            <div className="space-y-3 text-[12px]">
              {AUDIT_LOG.map((entry, idx) => (
                <div key={idx} className="flex items-start gap-3">
                  <span className="font-mono text-[11px] text-[#718077] w-16 shrink-0 pt-0.5">{entry.time}</span>
                  <span className="text-[#334155] leading-snug">{entry.text}</span>
                </div>
              ))}
            </div>
            <div className="pt-2 text-center">
              <button type="button" onClick={() => onToast('Showing full append-only override log.', 'info')} className="text-[12px] font-medium text-[#163F2E] hover:underline cursor-pointer">
                View Full Audit Log (Append-only)
              </button>
            </div>
          </section>
        </div>
      </div>

      <Modal open={reorderOpen} title="Manual Reorder (Reason Required)" onClose={() => setReorderOpen(false)}>
        <div className="space-y-4">
          <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="State mandatory reason (e.g. crop-loss risk, medical urgency)..." className="w-full px-3 py-2 text-[13px] border border-[#CBD4CA] rounded-lg" />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setReorderOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!reason.trim()) return onToast('A written reason is required.', 'error');
                setReorderOpen(false);
                setReason('');
                onToast('Override logged to append-only audit log.', 'success');
              }}
            >
              Confirm Override
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
