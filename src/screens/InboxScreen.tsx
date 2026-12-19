import { useState } from 'react';
import { AlertTriangle, Check, Copy, MessageSquare, Mic, Pencil, PhoneMissed, X } from 'lucide-react';
import { AudioWaveformPlayer, Button } from '../components/ui';

interface InboundCard {
  id: string;
  eventNo: string;
  farmer: string;
  village: string;
  source: 'voice' | 'missed' | 'text';
  sourceLabel: string;
  snippet: string;
  time: string;
  phone: string;
  field: string;
  conversion: string;
  crop: string;
  service: string;
  serviceBundle: string;
  preferredDate: string;
  notes: string;
  transcript: string;
  durationSec: number;
}

const INBOUND_EVENTS: InboundCard[] = [
  {
    id: 'in-2481',
    eventNo: '#IN-2481',
    farmer: 'Ramu Kumar',
    village: 'Rampur',
    source: 'voice',
    sourceLabel: 'WhatsApp Voice Note (0:24s)',
    snippet: '12 bigha soybean, kal seed drill chahiye • 7.5 acres...',
    time: '12:04 PM',
    phone: '+91 98260 12345',
    field: 'Rampur Main',
    conversion: '12 bigha → 7.5 acres converted via Indore factor 0.625',
    crop: 'Soybean (Kharif)',
    service: 'Seed Drill',
    serviceBundle: '(Tractor + Seed Drill + Operator)',
    preferredDate: 'Tomorrow, 20 Dec 2026',
    notes: 'Needs morning slot if possible',
    transcript: 'रामपुर से बोल रहा हूँ, 12 बीघा सोयाबीन, कल सीड ड्रिल चाहिए।',
    durationSec: 24,
  },
  {
    id: 'in-2480',
    eventNo: '#IN-2480',
    farmer: 'Karan Singh',
    village: 'Bicholi',
    source: 'missed',
    sourceLabel: 'Missed Call',
    snippet: 'Callback Task Created',
    time: '11:55 AM',
    phone: '+91 98260 55432',
    field: 'Bicholi East',
    conversion: 'Pending call confirmation',
    crop: 'Wheat (Rabi)',
    service: 'Seed Drill',
    serviceBundle: '(Tractor + Seed Drill + Operator)',
    preferredDate: 'Tomorrow, 20 Dec 2026',
    notes: 'Auto WhatsApp acknowledgment sent',
    transcript: '',
    durationSec: 0,
  },
  {
    id: 'in-2479',
    eventNo: '#IN-2479',
    farmer: 'Devi Prasad',
    village: 'Sanwer',
    source: 'text',
    sourceLabel: 'WhatsApp Text',
    snippet: 'Combine Harvester booking for wheat',
    time: '11:45 AM',
    phone: '+91 94250 88712',
    field: 'Sanwer Road Plot',
    conversion: '10 acres canonical',
    crop: 'Wheat (Rabi)',
    service: 'Combine Harvester',
    serviceBundle: '(Combine CH-01 + Operator)',
    preferredDate: '21 Dec 2026',
    notes: 'Dry road access confirmed',
    transcript: 'सांवेर रोड वाले 10 एकड़ खेत में कंबाइन हार्वेस्टर चाहिए।',
    durationSec: 0,
  },
  {
    id: 'in-2478',
    eventNo: '#IN-2478',
    farmer: 'Rajesh Patel',
    village: 'Kampel',
    source: 'voice',
    sourceLabel: 'WhatsApp Voice Note (0:18s)',
    snippet: '6 bigha • Seed Drill',
    time: '11:32 AM',
    phone: '+91 98261 90412',
    field: 'Kampel South',
    conversion: '6 bigha → 3.75 acres converted via Indore factor 0.625',
    crop: 'Soybean (Kharif)',
    service: 'Seed Drill',
    serviceBundle: '(Tractor + Seed Drill + Operator)',
    preferredDate: '21 Dec 2026',
    notes: 'Afternoon preferred',
    transcript: 'कंपेल से राजेश बोल रहा हूँ, 6 बीघा में सीड ड्रिल भेजना है।',
    durationSec: 18,
  },
];

const SLOTS = [
  {
    id: 's1',
    title: 'Suggested Slot 1 (Recommended)',
    fit: '94% fit',
    window: 'Tomorrow, 20 Dec • 07:30 AM - 11:15 AM (3h 45m)',
    tractor: 'T-05 (Mahindra 575)',
    implement: 'Seed Drill SD-02',
    operator: 'Suresh Yadav',
    travel: 'Rampur (7 km from depot, 25m buffer included)',
    cost: '₹6,750 (7.5 ac @ ₹900/ac)',
  },
  {
    id: 's2',
    title: '',
    fit: '',
    window: 'Tomorrow, 20 Dec • 12:30 PM - 04:15 PM',
    tractor: 'T-05 (Mahindra 575)',
    implement: 'Seed Drill SD-04',
    operator: 'Vijay Kumar',
    travel: 'Rampur (7 km from depot, 25m buffer included)',
    cost: '₹6,750 (7.5 ac @ ₹900/ac)',
  },
  {
    id: 's3',
    title: '',
    fit: '',
    window: '21 Dec • 08:00 AM - 11:45 AM',
    tractor: 'T-01 (Mahindra 575)',
    implement: 'SD-01',
    operator: 'Rajesh Lal',
    travel: 'Rampur (7 km from depot, 25m buffer included)',
    cost: '₹6,750 (7.5 ac @ ₹900/ac)',
  },
];

export function InboxScreen({
  surgeEnabled,
  onToast,
}: {
  surgeEnabled: boolean;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [tab, setTab] = useState<'all' | 'voice' | 'missed'>('all');
  const [selectedId, setSelectedId] = useState('in-2481');
  const [selectedSlot, setSelectedSlot] = useState('s1');
  const [drawerOpen, setDrawerOpen] = useState(true);

  const filtered = INBOUND_EVENTS.filter((e) => {
    if (tab === 'all') return true;
    return e.source === tab;
  });

  const active = INBOUND_EVENTS.find((e) => e.id === selectedId) ?? INBOUND_EVENTS[0];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch min-h-[680px]">
      {/* Left Pane: Unified Intake Inbox */}
      <section className="xl:col-span-3 bg-white border border-[#E2E7E1] rounded-xl p-4 flex flex-col">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold text-[#141E19]">Unified Intake Inbox</h2>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#EFF3EE] text-[#4E5D55]">7 Events</span>
        </div>

        <div className="flex items-center gap-3 mt-3 border-b border-[#E2E7E1] text-[12px] overflow-x-auto">
          {([['all', 'All (7)'], ['voice', 'WhatsApp Voice (3)'], ['missed', 'Missed Call']] as const).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`pb-2 whitespace-nowrap shrink-0 font-medium border-b-2 cursor-pointer transition-colors ${
                tab === k ? 'border-[#163F2E] text-[#163F2E]' : 'border-transparent text-[#718077] hover:text-[#141E19]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="text-[11.5px] text-[#718077] mt-3 mb-2">Ordered by Receipt time</div>

        <div className="space-y-2.5 flex-1">
          {filtered.map((ev) => {
            const isActive = active.id === ev.id;
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => { setSelectedId(ev.id); setDrawerOpen(true); }}
                className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                  isActive ? 'bg-[#F0F7F2] border-[#163F2E]/50' : 'bg-white border-[#E2E7E1] hover:border-[#CBD4CA]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                      ev.source === 'voice'
                        ? 'bg-[#DCFCE7] text-[#166534]'
                        : ev.source === 'missed'
                          ? 'bg-[#FEE2E2] text-[#DC2626]'
                          : 'bg-[#ECFDF3] text-[#15803D]'
                    }`}
                  >
                    {ev.source === 'voice' ? <Mic className="w-4 h-4" /> : ev.source === 'missed' ? <PhoneMissed className="w-4 h-4" /> : <MessageSquare className="w-4 h-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-[#141E19] truncate">
                      {ev.farmer} • {ev.village}
                    </div>
                    <div className="text-[11.5px] text-[#4E5D55] mt-0.5 truncate">{ev.sourceLabel}</div>
                    <div className="text-[11.5px] text-[#718077] mt-0.5 truncate">
                      {ev.time} • {ev.snippet}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Center Pane: Inbound Event + Extraction */}
      <section className={`${drawerOpen ? 'xl:col-span-5' : 'xl:col-span-9'} bg-white border border-[#E2E7E1] rounded-xl p-5 flex flex-col gap-4`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[17px] font-semibold text-[#141E19]">
            Inbound Event {active.eventNo} • {active.farmer} ({active.village})
          </h2>
          {!drawerOpen && (
            <Button variant="secondary" size="sm" onClick={() => setDrawerOpen(true)}>Open Slot Picker</Button>
          )}
        </div>

        {/* Voice Note Box */}
        {active.source === 'voice' && (
          <div className="border border-[#E2E7E1] rounded-xl p-4 space-y-3 bg-[#FAFBF9]">
            <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#141E19]">
              <Mic className="w-4 h-4 text-[#166534]" />
              WhatsApp Voice Note
            </div>
            <AudioWaveformPlayer durationSec={active.durationSec} />
            <div className="bg-white border border-[#E2E7E1] rounded-lg px-3.5 py-2.5">
              <div className="text-[14px] text-[#141E19] leading-relaxed">{active.transcript}</div>
              <div className="text-[11px] text-[#718077] mt-1">Speech-to-Text: Sarvam AI, Confidence 94%</div>
            </div>
          </div>
        )}

        {/* Structured Extraction */}
        <div className="border border-[#E2E7E1] rounded-xl p-4 space-y-3 flex-1">
          <h3 className="text-[14px] font-semibold text-[#141E19]">Structured Extraction (AI Draft)</h3>
          <dl className="divide-y divide-[#EEF2ED] text-[13px]">
            <div className="py-2 grid grid-cols-3 gap-2">
              <dt className="text-[#718077]">Farmer Name</dt>
              <dd className="col-span-2">
                <div className="font-semibold text-[#141E19]">{active.farmer}</div>
                <div className="text-[11.5px] text-[#718077]">Verified ID: {active.phone}, {active.village} Village</div>
              </dd>
            </div>
            <div className="py-2 grid grid-cols-3 gap-2">
              <dt className="text-[#718077]">Field</dt>
              <dd className="col-span-2">
                <div className="font-semibold text-[#141E19]">{active.field}</div>
                <div className="text-[11.5px] text-[#718077]">{active.conversion}</div>
              </dd>
            </div>
            <div className="py-2 grid grid-cols-3 gap-2">
              <dt className="text-[#718077]">Crop</dt>
              <dd className="col-span-2 font-medium text-[#141E19]">{active.crop}</dd>
            </div>
            <div className="py-2 grid grid-cols-3 gap-2">
              <dt className="text-[#718077]">Requested Service</dt>
              <dd className="col-span-2">
                <div className="font-semibold text-[#141E19]">{active.service}</div>
                <div className="text-[11.5px] text-[#718077]">{active.serviceBundle}</div>
              </dd>
            </div>
            <div className="py-2 grid grid-cols-3 gap-2">
              <dt className="text-[#718077]">Preferred Date</dt>
              <dd className="col-span-2 font-medium text-[#141E19]">{active.preferredDate}</dd>
            </div>
            <div className="py-2 grid grid-cols-3 gap-2">
              <dt className="text-[#718077]">Notes</dt>
              <dd className="col-span-2 text-[#4E5D55]">{active.notes}</dd>
            </div>
          </dl>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ECFDF3] text-[#166534] text-[11px] font-medium">
            <Check className="w-3 h-3" /> AI Drafted • Verified against catalogue
          </span>
        </div>

        {/* Bottom action buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => onToast('Edit mode ready for extraction draft.', 'info')}>
            <Pencil className="w-3.5 h-3.5" /> Edit Details
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onToast(`WhatsApp clarification sent to ${active.farmer}.`, 'info')}>
            <MessageSquare className="w-3.5 h-3.5" /> Ask Farmer (Clarification)
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onToast(`${active.eventNo} marked as duplicate.`, 'info')}>
            <Copy className="w-3.5 h-3.5" /> Mark Duplicate
          </Button>
        </div>
      </section>

      {/* Right Pane: Slot Picker Suggestion */}
      {drawerOpen && (
        <section className="xl:col-span-4 bg-white border border-[#E2E7E1] rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-[#141E19]">Slot Picker Suggestion</h2>
              <button type="button" onClick={() => setDrawerOpen(false)} className="p-1 text-[#718077] hover:text-[#141E19] rounded cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {surgeEnabled && (
              <div className="flex items-center gap-2 bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] rounded-lg px-3 py-2 text-[12px] font-medium">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Surge Mode: Sowing Window Open. 8/8 Tractors active.
              </div>
            )}

            <div className="space-y-2.5">
              {SLOTS.map((sl) => {
                const picked = selectedSlot === sl.id;
                return (
                  <button
                    key={sl.id}
                    type="button"
                    onClick={() => setSelectedSlot(sl.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                      picked ? 'bg-[#F0F8F2] border-[#166534]/70' : 'bg-white border-[#E2E7E1] hover:border-[#CBD4CA]'
                    }`}
                  >
                    {sl.title && (
                      <div className="flex items-center justify-between text-[11.5px] font-medium text-[#166534] mb-1">
                        <span>{sl.title}</span>
                        <span className="inline-flex items-center gap-1"><Check className="w-3 h-3" /> {sl.fit}</span>
                      </div>
                    )}
                    <div className="text-[13.5px] font-semibold text-[#141E19]">{sl.window}</div>
                    <div className="grid grid-cols-3 gap-2 mt-2 text-[11.5px]">
                      <div>
                        <div className="text-[#718077]">Tractor</div>
                        <div className="font-medium text-[#141E19] leading-snug">{sl.tractor}</div>
                      </div>
                      <div>
                        <div className="text-[#718077]">Implement</div>
                        <div className="font-medium text-[#141E19] leading-snug">{sl.implement}</div>
                      </div>
                      <div>
                        <div className="text-[#718077]">Operator</div>
                        <div className="font-medium text-[#141E19] leading-snug">{sl.operator}</div>
                      </div>
                    </div>
                    <div className="text-[11.5px] text-[#4E5D55] mt-2">
                      <span className="font-medium">Travel:</span> {sl.travel}
                    </div>
                    <div className="text-[12px] font-semibold text-[#141E19] mt-1 font-mono tabular-nums">
                      Est. Cost: {sl.cost}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-[#E2E7E1]">
            <Button
              variant="primary"
              className="w-full py-2.5"
              onClick={() => onToast(`Confirmed atomic reservation for ${active.farmer} (${active.village}).`, 'success')}
            >
              Confirm Booking (Atomic Reservation)
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => onToast(`${active.farmer} added to Fair Waitlist Queue.`, 'info')}>
                Send to Waitlist Queue
              </Button>
              <Button variant="secondary" onClick={() => onToast(`Request ${active.eventNo} rejected.`, 'error')}>
                Reject Request
              </Button>
            </div>
            <p className="text-[11px] text-[#718077] text-center pt-1">
              Awaiting Confirmation. Hindi Ack Sent: &apos;आपका अनुरोध प्राप्त हुआ (AG-1042)...&apos;
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
