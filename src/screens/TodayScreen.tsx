import { useState } from 'react';
import { AlertTriangle, FileText, Inbox, PhoneCall, Tractor, Wrench } from 'lucide-react';
import type { ScreenId } from '../components/Layout';
import { Button, Modal } from '../components/ui';

type FilterKey = 'all' | 'critical' | 'callbacks' | 'drafts' | 'tools';

interface ActionCard {
  id: string;
  category: Exclude<FilterKey, 'all'>;
  tagLabel: string;
  tagClass: string;
  borderClass: string;
  title: string;
  subtitle: string;
  primaryCta: string;
  primaryVariant: 'primary' | 'secondary';
  primaryTarget?: ScreenId;
  secondaryCta: string;
  secondaryTarget?: ScreenId;
}

const ACTION_CARDS: ActionCard[] = [
  {
    id: 'act-1',
    category: 'critical',
    tagLabel: 'CRITICAL • MACHINE BREAKDOWN',
    tagClass: 'bg-[#FEE2E2] text-[#991B1B]',
    borderClass: 'border-[#FCA5A5] bg-[#FFFDFD]',
    title: 'Breakdown: Combine Harvester CH-01 • 10:45 AM • Field: Sanwer Road',
    subtitle: 'Belt failure mid-field. 3 waitlisted farmers affected: Devi Prasad, Dilip P., Shyam S.',
    primaryCta: 'Reassign Slots & Notify Farmers',
    primaryVariant: 'primary',
    primaryTarget: 'board',
    secondaryCta: 'View Mechanic Ticket',
    secondaryTarget: 'fleet',
  },
  {
    id: 'act-2',
    category: 'callbacks',
    tagLabel: 'CALLBACK TASK',
    tagClass: 'bg-[#FEF3C7] text-[#92400E]',
    borderClass: 'border-[#FCD34D] bg-[#FFFDF9]',
    title: 'Missed Call Callback • +91 94250 88712 • Received 11:42 AM (18 min ago)',
    subtitle: 'Caller from Sanwer. Auto-reply sent: "We saw your call; we\'ll call back shortly."',
    primaryCta: 'Call Back Now',
    primaryVariant: 'secondary',
    primaryTarget: 'inbox',
    secondaryCta: 'Mark Handled',
  },
  {
    id: 'act-3',
    category: 'drafts',
    tagLabel: 'PENDING DRAFT REVIEW',
    tagClass: 'bg-[#ECFDF3] text-[#166534]',
    borderClass: 'border-[#BBF7D0] bg-white',
    title: 'WhatsApp Voice Draft • Ramu Kumar • Rampur • Received 12:04 PM',
    subtitle: '12 bigha soybean, kal seed drill chahiye • 7.5 ac • AI Confidence: 94%',
    primaryCta: 'Review & Confirm Slot',
    primaryVariant: 'primary',
    primaryTarget: 'inbox',
    secondaryCta: 'Merge / Reject',
    secondaryTarget: 'inbox',
  },
  {
    id: 'act-4',
    category: 'tools',
    tagLabel: 'TOOL OVERDUE • 3 DAYS',
    tagClass: 'bg-[#F1F5F3] text-[#334155]',
    borderClass: 'border-[#D5DDD7] bg-white',
    title: 'Tool Overdue: Power Sprayer PT-04 • Ramesh Lal (Bicholi) • 3 days overdue',
    subtitle: 'Deposit ₹1,000 held. Due 16 Dec. 2 late reminders sent.',
    primaryCta: 'Send WhatsApp Reminder',
    primaryVariant: 'secondary',
    secondaryCta: 'Record Return',
  },
];

const OPERATORS = [
  { name: 'Suresh Yadav', machine: 'T-03', farmer: 'Ramu Kumar', status: 'Working', dot: 'bg-[#22A06B]', pill: 'bg-[#ECFDF3] text-[#166534]' },
  { name: 'Vijay Kumar', machine: 'T-05', farmer: 'Karan Singh', status: 'Dispatching', dot: 'bg-[#F59E0B]', pill: 'bg-[#FFFBEB] text-[#92400E]' },
  { name: 'Rajesh Lal', machine: 'T-04', farmer: 'Devi Prasad', status: 'Working', dot: 'bg-[#22A06B]', pill: 'bg-[#ECFDF3] text-[#166534]' },
  { name: 'Ram Singh', machine: 'OP-01', farmer: 'On Leave', status: 'Away to sow', dot: 'bg-[#94A3B8]', pill: 'bg-[#F1F5F3] text-[#64748B]' },
];

const FEED = [
  { time: '12:04 PM', text: 'Ramu Kumar voice note received (Drafted)', icon: 'note' },
  { time: '11:58 AM', text: 'T-07 service due (10 engine hours remaining)', icon: 'warn' },
  { time: '11:12 AM', text: 'Job Verified: Karan Singh • JB-1039 • 5.0 acres • ₹4,500', icon: 'check' },
  { time: '10:45 AM', text: 'Breakdown: CH-01 belt failure (Mechanic dispatched)', icon: 'alert' },
];

export function TodayScreen({
  onNavigate,
  onToast,
}: {
  onNavigate: (screen: ScreenId, entityId?: string) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [handledIds, setHandledIds] = useState<string[]>([]);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastText, setBroadcastText] = useState('आज दोपहर बाद बारिश की संभावना है। कृपया सुबह के स्लॉट में बुवाई व कटाई प्राथमिकता से पूरा करें।');

  const visible = ACTION_CARDS.filter((c) => {
    if (handledIds.includes(c.id)) return false;
    return filter === 'all' ? true : c.category === filter;
  });

  const ringR = 34;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - 0.75);

  return (
    <div className="space-y-5">
      {/* 5 KPI Cards matching Today screenshot */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <button type="button" onClick={() => onNavigate('inbox')} className="text-left bg-white border border-[#E2E7E1] rounded-xl p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)] hover:border-[#A8B8AC] cursor-pointer">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#141E19]">Unhandled Events</span>
            <span className="w-7 h-7 rounded-lg bg-[#EFF3EE] flex items-center justify-center text-[#4E5D55]"><Inbox className="w-3.5 h-3.5" /></span>
          </div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#141E19] mt-1">3</div>
          <div className="text-[11px] text-[#718077] mt-0.5 truncate">Awaiting triage • 1 missed call • 2 WhatsApp</div>
        </button>

        <button type="button" onClick={() => onNavigate('inbox')} className="text-left bg-white border border-[#E2E7E1] rounded-xl p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)] hover:border-[#A8B8AC] cursor-pointer">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#141E19]">Drafts to Review</span>
            <span className="w-7 h-7 rounded-lg bg-[#EFF3EE] flex items-center justify-center text-[#4E5D55]"><FileText className="w-3.5 h-3.5" /></span>
          </div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#141E19] mt-1">4</div>
          <div className="text-[11px] text-[#718077] mt-0.5 truncate">AI extracted • Needs confirmation</div>
        </button>

        <button type="button" onClick={() => onNavigate('jobs')} className="text-left bg-white border border-[#E2E7E1] rounded-xl p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)] hover:border-[#A8B8AC] cursor-pointer">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#141E19]">Jobs Today</span>
            <span className="w-7 h-7 rounded-lg bg-[#EFF3EE] flex items-center justify-center text-[#163F2E]"><Tractor className="w-3.5 h-3.5" /></span>
          </div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#141E19] mt-1">8</div>
          <div className="text-[11px] text-[#718077] mt-0.5 truncate">2 in progress • 4 confirmed • 2 completed</div>
        </button>

        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#141E19]">Overdue Tools</span>
            <span className="w-7 h-7 rounded-lg bg-[#EFF3EE] flex items-center justify-center text-[#4E5D55]"><Wrench className="w-3.5 h-3.5" /></span>
          </div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#141E19] mt-1">2</div>
          <div className="text-[11px] text-[#718077] mt-0.5 truncate">Power sprayers overdue • Bicholi & Sanwer</div>
        </div>

        <button type="button" onClick={() => onNavigate('fleet')} className="text-left bg-white border border-[#E2E7E1] rounded-xl p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)] hover:border-[#FCA5A5] cursor-pointer">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#141E19]">Fleet Alert</span>
            <span className="w-7 h-7 rounded-lg bg-[#FEE2E2] flex items-center justify-center text-[#DC2626]"><AlertTriangle className="w-3.5 h-3.5" /></span>
          </div>
          <div className="text-[21px] font-bold text-[#DC2626] mt-2 leading-tight">1 Machine Down</div>
          <div className="text-[11px] text-[#718077] mt-1 truncate">Combine CH-01: Broken belt mid-field</div>
        </button>
      </div>

      {/* Main 2-column layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Urgent Action Queue */}
        <section className="xl:col-span-8 bg-white border border-[#E2E7E1] rounded-xl p-5 shadow-[0_1px_2px_rgba(16,42,30,0.03)]">
          <h2 className="text-[17px] font-semibold text-[#141E19]">Urgent Action Queue</h2>
          <p className="text-[12.5px] text-[#718077] mt-0.5">Sorted by Priority • What Needs Doing Now</p>

          <div className="flex items-center gap-2 mt-4 flex-wrap">
            {(
              [
                ['all', 'All (8)'],
                ['critical', 'Critical (1)'],
                ['callbacks', 'Callbacks (1)'],
                ['drafts', 'Drafts (4)'],
                ['tools', 'Tool Returns (2)'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`px-3 py-1 rounded-full text-[12px] font-medium border cursor-pointer transition-colors ${
                  filter === k
                    ? 'bg-[#163F2E] text-white border-[#163F2E]'
                    : 'bg-white text-[#4E5D55] border-[#D5DDD7] hover:bg-[#F7F9F6]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="space-y-3 mt-4">
            {visible.map((card) => (
              <div key={card.id} className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${card.borderClass}`}>
                <div className="min-w-0 space-y-1.5">
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold tracking-wide ${card.tagClass}`}>
                    {card.category === 'callbacks' && <PhoneCall className="w-3 h-3" />}
                    {card.tagLabel}
                  </span>
                  <div className="text-[14px] font-semibold text-[#141E19]">{card.title}</div>
                  <div className="text-[12.5px] text-[#5B6B62]">{card.subtitle}</div>
                </div>
                <div className="flex sm:flex-col items-stretch gap-2 shrink-0 sm:min-w-[196px]">
                  <Button
                    variant={card.primaryVariant}
                    size="sm"
                    onClick={() => {
                      if (card.primaryTarget) onNavigate(card.primaryTarget);
                      else onToast(`${card.primaryCta} sent.`, 'success');
                    }}
                  >
                    {card.primaryCta}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      if (card.secondaryTarget) onNavigate(card.secondaryTarget);
                      else {
                        setHandledIds((prev) => [...prev, card.id]);
                        onToast(`Marked "${card.title.split('•')[0].trim()}" handled.`, 'info');
                      }
                    }}
                  >
                    {card.secondaryCta}
                  </Button>
                </div>
              </div>
            ))}
            {visible.length === 0 && (
              <div className="py-10 text-center text-[13px] text-[#718077]">All actions in this filter have been handled.</div>
            )}
          </div>
        </section>

        {/* Right rail */}
        <div className="xl:col-span-4 space-y-5">
          <section className="bg-white border border-[#E2E7E1] rounded-xl p-5 shadow-[0_1px_2px_rgba(16,42,30,0.03)]">
            <h2 className="text-[15px] font-semibold text-[#141E19]">Today&apos;s Dispatch &amp; Resource Status (19 Dec)</h2>
            <div className="flex items-center gap-4 mt-4">
              <div className="relative w-20 h-20 shrink-0">
                <svg viewBox="0 0 88 88" className="w-20 h-20 -rotate-90">
                  <circle cx="44" cy="44" r={ringR} fill="none" stroke="#E5EBE6" strokeWidth="9" />
                  <circle
                    cx="44"
                    cy="44"
                    r={ringR}
                    fill="none"
                    stroke="#1E6B47"
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={ringC}
                    strokeDashoffset={ringOffset}
                  />
                </svg>
              </div>
              <div>
                <div className="text-[16px] font-bold text-[#141E19]">75% Capacity Utilised</div>
                <div className="text-[12.5px] text-[#718077] mt-0.5">6/8 Tractors active</div>
              </div>
            </div>
            <div className="text-[12px] text-[#4E5D55] mt-3 font-medium">Tractors: 6 Active • 1 Maintenance • 1 Standby</div>

            <div className="mt-3 divide-y divide-[#EEF2ED]">
              {OPERATORS.map((op) => (
                <div key={op.name} className="py-2.5 flex items-center justify-between gap-2 text-[12.5px]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-7 h-7 rounded-full bg-[#E6ECE7] text-[#163F2E] text-[10.5px] font-semibold flex items-center justify-center shrink-0">
                      {op.name.split(' ').map((w) => w[0]).join('')}
                    </span>
                    <span className="text-[#141E19] truncate">
                      <span className="font-medium">{op.name}</span> • {op.machine} • {op.farmer}
                    </span>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 ${op.pill}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${op.dot}`} />
                    {op.status}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white border border-[#E2E7E1] rounded-xl p-5 shadow-[0_1px_2px_rgba(16,42,30,0.03)]">
            <h2 className="text-[15px] font-semibold text-[#141E19]">Live Activity &amp; Broadcast Feed</h2>
            <div className="mt-3 space-y-3 text-[12.5px]">
              {FEED.map((item, i) => (
                <div key={i} className="flex items-start gap-2.5">
                  <span className="text-[11px] font-mono tabular-nums text-[#718077] w-16 shrink-0 pt-0.5">{item.time}</span>
                  <span className="text-[#141E19] leading-snug">{item.text}</span>
                </div>
              ))}
            </div>
            <Button variant="secondary" className="w-full mt-4" onClick={() => setBroadcastOpen(true)}>
              Broadcast Weather Alert to All Operators
            </Button>
          </section>
        </div>
      </div>

      <Modal open={broadcastOpen} title="Broadcast Weather Alert to All Operators" onClose={() => setBroadcastOpen(false)}>
        <div className="space-y-4">
          <textarea rows={4} value={broadcastText} onChange={(e) => setBroadcastText(e.target.value)} className="w-full px-3 py-2 text-[13px] border border-[#CBD4CA] rounded-lg outline-none focus:border-[#163F2E]" />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setBroadcastOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => { setBroadcastOpen(false); onToast('Weather alert broadcast to all 10 operators.', 'success'); }}>
              Send Broadcast
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
