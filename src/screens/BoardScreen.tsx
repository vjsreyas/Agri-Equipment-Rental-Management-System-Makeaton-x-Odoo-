import { useState } from 'react';
import { GripVertical, Plus, RefreshCw, Tractor, Users, Database } from 'lucide-react';
import { Button } from '../components/ui';

const HOURS = ['07:00', '08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00'];

const QUEUE_PREVIEW = [
  { pos: '#1', name: 'Mohan Lal • Rampur', tag: 'Seed Drill • 8.0 acres', sub: 'Received: 10:14 AM (2 hrs ago)', note: 'Village: Rampur • Est. Slot: 20 Dec 07:30 AM', tone: 'bg-[#FEF3C7] text-[#92400E]' },
  { pos: '#2', name: 'Shivraj Singh • Kampel', tag: 'Seed Drill • 12.0 acres', sub: 'Received: 10:22 AM', note: '', tone: 'bg-[#FEF3C7] text-[#92400E]' },
  { pos: '#3', name: 'Jagdish Patel • Sanwer', tag: 'Seed Drill • 6.5 acres', sub: 'Received: 10:30 AM', note: '', tone: 'bg-[#FEF3C7] text-[#92400E]' },
  { pos: '#4', name: 'Radheshyam • Rampur', tag: 'Seed Drill • 7.0 acres', sub: 'Received: 10:20 AM', note: '', tone: 'bg-[#FEF3C7] text-[#92400E]' },
];

interface GanttBar {
  left: number;
  width: number;
  label: string;
  tone: 'blue' | 'green' | 'amber' | 'red' | 'grey';
}

const GANTT_GROUPS: { title: string; rows: { name: string; bars: GanttBar[] }[] }[] = [
  {
    title: 'TRACTORS',
    rows: [
      {
        name: 'T-01 (John Deere 5050)',
        bars: [
          { left: 8, width: 32, label: 'Ramu Kumar • Rampur • SD-02 (Sowing) • IN...', tone: 'blue' },
          { left: 40, width: 7, label: '', tone: 'amber' },
          { left: 47, width: 39, label: 'Mohan Lal • Rampur • SD-01 • CONFIRMED', tone: 'green' },
        ],
      },
      {
        name: 'T-02 (Mahindra 575)',
        bars: [
          { left: 13, width: 38, label: 'Karan Singh • Bicholi • SD-03 • IN PROGRESS', tone: 'blue' },
          { left: 59, width: 34, label: 'Dilip Patel • Bicholi • SD-03 • CONFIRMED', tone: 'green' },
        ],
      },
      {
        name: 'T-03 (Eicher 551)',
        bars: [{ left: 18, width: 34, label: 'Suresh Yadav (Operator) • SOWING • IN PROGRESS', tone: 'blue' }],
      },
      {
        name: 'T-04 (New Holland)',
        bars: [{ left: 37, width: 38, label: 'Devi Prasad • Sanwer • SD-04 • CONFIRMED', tone: 'green' }],
      },
      {
        name: 'T-07 (Mahindra 575)',
        bars: [{ left: 12, width: 88, label: 'MAINTENANCE / BREAKDOWN (Broken Belt • Overdue Service 60 hrs)', tone: 'red' }],
      },
    ],
  },
  {
    title: 'IMPLEMENTS',
    rows: [
      {
        name: 'Seed Drill SD-01',
        bars: [
          { left: 8, width: 37, label: 'Allocated T-01 • Ramu Kumar', tone: 'blue' },
          { left: 47, width: 38, label: 'Allocated T-01 • Mohan Lal', tone: 'blue' },
        ],
      },
      {
        name: 'Seed Drill SD-03',
        bars: [{ left: 13, width: 39, label: 'Allocated T-02 • Karan Singh', tone: 'blue' }],
      },
      {
        name: 'Combine Harvester CH-01',
        bars: [{ left: 32, width: 30, label: 'Breakdown mid-field • Mechanic on route', tone: 'red' }],
      },
    ],
  },
  {
    title: 'OPERATORS',
    rows: [
      {
        name: 'Suresh Yadav (OP-04)',
        bars: [
          { left: 8, width: 33, label: 'T-01 • Ramu Kumar', tone: 'blue' },
          { left: 47, width: 37, label: 'T-01 • Mohan Lal', tone: 'blue' },
        ],
      },
      {
        name: 'Vijay Kumar (OP-02)',
        bars: [{ left: 13, width: 37, label: 'T-02 • Karan Singh', tone: 'blue' }],
      },
      {
        name: 'Ram Singh (OP-01)',
        bars: [{ left: 2, width: 97, label: 'ON LEAVE: Gone home to sow', tone: 'grey' }],
      },
      {
        name: 'Rajesh Lal (OP-06)',
        bars: [{ left: 39, width: 36, label: 'T-04 • Devi Prasad', tone: 'green' }],
      },
    ],
  },
];

const BAR_CLASS: Record<GanttBar['tone'], string> = {
  blue: 'bg-[#E6F0FD] border border-[#60A5FA] text-[#1E3A8A]',
  green: 'bg-[#E4F7EB] border border-[#4ADE80] text-[#14532D]',
  amber: 'hatch-amber border border-[#F59E0B] text-[#92400E]',
  red: 'bg-[#FEEAEA] border border-[#F87171] text-[#991B1B]',
  grey: 'hatch-slate border border-[#CBD5E1] text-[#475569]',
};

export function BoardScreen({
  surgeEnabled,
  onToggleSurge,
  onToast,
}: {
  surgeEnabled: boolean;
  onToggleSurge: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [view, setView] = useState<'day' | 'week'>('day');

  return (
    <div className="space-y-4">
      {/* Header Title + Day/Week Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-bold text-[#141E19] tracking-tight">Resource Board • Gantt Scheduling &amp; Capacity</h1>
        <div className="inline-flex bg-white border border-[#E2E7E1] rounded-lg p-0.5 text-[12.5px]">
          <button type="button" onClick={() => setView('day')} className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${view === 'day' ? 'bg-[#F1F5F3] text-[#141E19]' : 'text-[#718077]'}`}>
            Day View (19 Dec 2026)
          </button>
          <button type="button" onClick={() => setView('week')} className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${view === 'week' ? 'bg-[#F1F5F3] text-[#141E19]' : 'text-[#718077]'}`}>
            Week View
          </button>
        </div>
      </div>

      {/* Surge Toggle + Summary Strip */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-3 bg-[#EBF7EF] border border-[#BBF7D0] rounded-xl px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <div className="text-[13px] font-semibold text-[#141E19]">Surge Mode: Sowing Window Open</div>
            <div className="text-[11.5px] text-[#4E5D55]">(100mm Rain Advisory)</div>
          </div>
          <button
            type="button"
            onClick={onToggleSurge}
            aria-label="Toggle surge mode"
            className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${surgeEnabled ? 'bg-[#1F6E4A]' : 'bg-[#CBD4CA]'}`}
          >
            <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${surgeEnabled ? 'translate-x-5' : ''}`} />
          </button>
        </div>

        <div className="xl:col-span-9 bg-white border border-[#E2E7E1] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[12px]">
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex items-center gap-2"><Tractor className="w-4 h-4 text-[#163F2E]" /><div><div className="font-semibold text-[#141E19]">8 Tractors</div><div className="text-[11px] text-[#718077]">6 Active, 1 Maintenance</div></div></div>
            <div><div className="font-semibold text-[#141E19]">5 Seed Drills</div><div className="text-[11px] text-[#718077]">4 Active</div></div>
            <div><div className="font-semibold text-[#141E19]">2 Combines</div><div className="text-[11px] text-[#718077]">1 Down</div></div>
            <div className="flex items-center gap-2"><Users className="w-4 h-4 text-[#4E5D55]" /><div><div className="font-semibold text-[#141E19]">10 Operators</div><div className="text-[11px] text-[#718077]">(1 on Leave)</div></div></div>
            <div className="flex items-center gap-2"><Database className="w-4 h-4 text-[#166534]" /><div><div className="font-semibold text-[#141E19]">Postgres Constraint:</div><div className="text-[11px] text-[#166534]">0 Conflicts</div></div></div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="primary" size="sm" onClick={() => onToast('New reservation modal opened.', 'info')}>
              <Plus className="w-3.5 h-3.5" /> New Reservation
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onToast('Schedule board refreshed.', 'success')}>
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
          </div>
        </div>
      </div>

      {/* Left Fair Queue + Right Gantt */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <aside className="xl:col-span-3 bg-white border border-[#E2E7E1] rounded-xl p-4 space-y-3">
          <div>
            <h2 className="text-[14px] font-semibold text-[#141E19]">Fair Queue • Surge Mode</h2>
            <p className="text-[11.5px] text-[#718077]">Clustered by Village • Receipt Order</p>
          </div>
          <div className="space-y-2.5">
            {QUEUE_PREVIEW.map((q) => (
              <div key={q.pos} className="border border-[#E2E7E1] rounded-xl p-3 flex items-start gap-2.5 bg-white">
                <span className="text-[14px] font-bold text-[#141E19] pt-0.5">{q.pos}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold text-[#141E19] truncate">{q.name}</div>
                  <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium ${q.tone}`}>{q.tag}</span>
                  <div className="text-[11px] text-[#718077] mt-1">{q.sub}</div>
                  {q.note && <div className="text-[11px] text-[#718077]">{q.note}</div>}
                </div>
                <GripVertical className="w-4 h-4 text-[#CBD4CA] shrink-0 mt-1" />
              </div>
            ))}
          </div>
          <div className="space-y-2 pt-1">
            <Button variant="secondary" size="sm" className="w-full" onClick={() => onToast('Promoted Mohan Lal (#1) to next open slot.', 'success')}>
              Promote Next Waitlisted
            </Button>
            <Button variant="secondary" size="sm" className="w-full" onClick={() => onToast('Open Queue tab to reorder with mandatory reason code.', 'info')}>
              Manual Reorder (Reason Code Required)
            </Button>
          </div>
        </aside>

        <section className="xl:col-span-9 bg-white border border-[#E2E7E1] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E7E1] flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-[#141E19]">Today: Saturday, 19 Dec 2026 (07:00 IST - 19:00 IST)</h2>
          </div>

          <div className="overflow-x-auto scrollbar-thin">
            <div className="min-w-[860px]">
              {/* Hours Header */}
              <div className="flex border-b border-[#E2E7E1] relative">
                <div className="w-[185px] shrink-0 px-3 py-3 border-r border-[#E2E7E1]" />
                <div className="flex-1 grid grid-cols-12 relative pt-5 pb-2">
                  {HOURS.slice(0, 12).map((h) => (
                    <div key={h} className="text-[11px] font-mono text-[#718077] pl-1">{h}</div>
                  ))}
                  <div className="absolute top-0.5 left-[44%] -translate-x-1/2 bg-[#163F2E] text-white text-[10px] font-semibold px-2 py-0.5 rounded shadow-xs whitespace-nowrap">
                    Current Time 12:15 PM
                  </div>
                </div>
              </div>

              {GANTT_GROUPS.map((grp) => (
                <div key={grp.title}>
                  <div className="px-3 py-1.5 bg-[#F7F9F6] border-b border-[#E2E7E1] text-[11px] font-bold tracking-wider text-[#4E5D55]">
                    {grp.title}
                  </div>
                  {grp.rows.map((row) => (
                    <div key={row.name} className="flex border-b border-[#E2E7E1] min-h-[44px]">
                      <div className="w-[185px] shrink-0 px-3 py-2 border-r border-[#E2E7E1] text-[12px] font-medium text-[#141E19] flex items-center">
                        {row.name}
                      </div>
                      <div className="flex-1 relative">
                        <div className="absolute inset-0 grid grid-cols-12 pointer-events-none">
                          {Array.from({ length: 12 }).map((_, i) => (
                            <div key={i} className="border-r border-[#F1F4F0]" />
                          ))}
                        </div>
                        <div className="absolute top-0 bottom-0 left-[44%] w-px border-l border-dashed border-[#163F2E] z-10 pointer-events-none" />
                        {row.bars.map((b, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => b.label && onToast(b.label, 'info')}
                            style={{ left: `${b.left}%`, width: `${b.width}%` }}
                            className={`absolute top-1.5 bottom-1.5 rounded-md px-2 text-left text-[11px] font-medium truncate flex items-center z-20 cursor-pointer hover:opacity-95 ${BAR_CLASS[b.tone]}`}
                          >
                            {b.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>

          <div className="px-4 py-2.5 bg-[#FAFBF9] border-t border-[#E2E7E1] flex flex-wrap items-center justify-center gap-5 text-[11.5px] text-[#4E5D55]">
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#3B82F6]" /> In Progress</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#22A06B]" /> Confirmed</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" /> Travel Buffer</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" /> Breakdown / Blocked</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#CBD5E1]" /> Maintenance / Leave</span>
          </div>
        </section>
      </div>
    </div>
  );
}
