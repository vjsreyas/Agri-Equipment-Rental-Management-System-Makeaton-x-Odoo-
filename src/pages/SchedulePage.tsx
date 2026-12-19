import { useState, useEffect } from 'react';
import { api } from '../lib/api.ts';
import { TopHeader } from '../components/TopHeader.tsx';
import { Modal } from '../components/Modal.tsx';
import type { AuthUser, BoardBlock, BoardResponse, QueueOverrideReason, UserRole } from '../types/api.ts';

interface SchedulePageProps {
  user: AuthUser;
  onSwitchRole: (role: UserRole) => void;
  onToggleSidebar: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning' | 'danger') => void;
}

const HOURS = [
  '07:00',
  '08:00',
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
];

export function SchedulePage({
  user,
  onSwitchRole,
  onToggleSidebar,
  onToast,
}: SchedulePageProps) {
  const [board, setBoard] = useState<BoardResponse | null>(null);
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [search, setSearch] = useState('');
  const [selectedBlock, setSelectedBlock] = useState<BoardBlock | null>(null);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideItem, setOverrideItem] = useState('');
  const [overrideReason, setOverrideReason] = useState<QueueOverrideReason>('crop_loss_risk');
  const [overrideNote, setOverrideNote] = useState('');

  const loadBoard = async () => {
    try {
      const data = await api.getBoard();
      setBoard(data);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load schedule.', 'danger');
    }
  };

  useEffect(() => {
    loadBoard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const q = search.trim().toLowerCase();

  const blockClass = (tone: BoardBlock['tone']) => {
    if (tone === 'working')
      return 'bg-info-container border border-info text-on-info-container';
    if (tone === 'booked')
      return 'bg-success-container border border-action-green text-on-success-container';
    if (tone === 'travel') return 'h-6 bg-warning-container border border-warning';
    if (tone === 'broken')
      return 'bg-danger-container border border-danger text-on-danger-container';
    return 'bg-light-surface-container border border-card-border text-light-on-surface-variant';
  };

  const posColor = (pos: number) => {
    if (pos === 1) return 'text-action-green';
    if (pos === 3) return 'text-warning';
    return 'text-light-on-surface-variant';
  };

  const groups: Array<'TRACTORS' | 'TOOLS' | 'DRIVERS'> = ['TRACTORS', 'TOOLS', 'DRIVERS'];

  const handleAddNext = async () => {
    const first = board?.waitlist[0];
    if (!first) return;
    try {
      await api.offerQueueItem(first.id);
      onToast(`Offered next open slot to ${first.farmer_name} (${first.village}).`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to assign farmer.', 'danger');
    }
  };

  const submitOverride = async () => {
    if (!overrideItem || !overrideNote.trim()) {
      onToast('Reason code and note are required.', 'warning');
      return;
    }
    try {
      await api.overrideQueue({
        item_id: overrideItem,
        to_position: 1,
        reason_code: overrideReason,
        note: overrideNote,
      });
      setOverrideOpen(false);
      setOverrideNote('');
      await loadBoard();
      onToast('Waitlist order updated & audited.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Override failed.', 'danger');
    }
  };

  const weekDays = ['Sat 19', 'Sun 20', 'Mon 21', 'Tue 22', 'Wed 23', 'Thu 24', 'Fri 25'];

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-light-surface-container-low">
      <TopHeader
        title="Schedule Board — Gantt & Capacity"
        searchPlaceholder="Search farmer, machine, operator..."
        searchValue={search}
        onSearchChange={setSearch}
        user={user}
        onSwitchRole={onSwitchRole}
        onToggleSidebar={onToggleSidebar}
      />

      <main className="p-page-margin flex flex-col gap-gutter-lg">
        {/* Title & Day/Week Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
          <h1 className="font-headline text-headline-md text-light-on-surface">
            Daily Schedule • Who Is Working When
          </h1>
          <div className="inline-flex rounded bg-light-surface-container-lowest border border-card-border p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('day')}
              className={`px-gutter-md py-1 rounded font-label text-label-md ${
                viewMode === 'day'
                  ? 'bg-light-surface-container-low text-light-on-surface'
                  : 'text-light-on-surface-variant'
              }`}
            >
              Today (19 Dec 2026)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('week')}
              className={`px-gutter-md py-1 rounded font-label text-label-md ${
                viewMode === 'week'
                  ? 'bg-light-surface-container-low text-light-on-surface'
                  : 'text-light-on-surface-variant'
              }`}
            >
              This Week
            </button>
          </div>
        </div>

        {/* Fair Queue + Gantt Timeline */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-start">
          {/* Left Waiting List */}
          <aside className="xl:col-span-3 bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">Waiting List</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                By Village • First Come, First Served
              </p>
            </div>

            <div className="flex flex-col gap-gutter-sm">
              {(board?.waitlist || [])
                .filter(
                  (w) =>
                    !q || `${w.farmer_name} ${w.village} ${w.acres}`.toLowerCase().includes(q)
                )
                .map((item, idx) => (
                  <div
                    key={item.id}
                    className="border border-card-border rounded-lg p-gutter-md flex items-start gap-gutter-sm"
                  >
                    <span
                      className={`font-headline text-headline-sm tabular-nums ${posColor(idx + 1)}`}
                    >
                      #{idx + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="font-title text-title-md text-light-on-surface">
                        {item.farmer_name} • {item.village}
                      </div>
                      <span className="inline-block px-gutter-sm py-0.5 rounded bg-warning-container text-on-warning-container font-label text-label-sm my-1">
                        Seed Drill • {item.acres} acres
                      </span>
                      <div className="font-body text-body-sm text-light-on-surface-variant">
                        Asked at {item.asked_at_label}
                        {item.age_label ? ` (${item.age_label})` : ''}
                      </div>
                    </div>
                  </div>
                ))}
            </div>

            <div className="flex flex-col gap-gutter-sm pt-gutter-sm">
              <button
                type="button"
                onClick={handleAddNext}
                className="w-full py-gutter-sm rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low"
              >
                Add Next Farmer
              </button>
              <button
                type="button"
                onClick={() => {
                  setOverrideItem(board?.waitlist[1]?.id || board?.waitlist[0]?.id || '');
                  setOverrideOpen(true);
                }}
                className="w-full py-gutter-sm rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low"
              >
                Change Order (Add Reason)
              </button>
            </div>
          </aside>

          {/* Right Schedule Timeline */}
          <section className="xl:col-span-9 bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-gutter-md">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                {viewMode === 'day'
                  ? board?.date_label || 'Today: Saturday, 19 Dec 2026 (7 AM – 7 PM)'
                  : 'Week Capacity: 19 Dec – 25 Dec 2026'}
              </h2>
              <span className="px-gutter-sm py-1 rounded bg-brand-green text-on-brand-green font-label text-label-sm tabular-nums">
                {board?.now_label || 'Now: 12:15 PM'}
              </span>
            </div>

            {viewMode === 'day' ? (
              <div className="min-w-[720px]">
                {/* Timeline Header */}
                <div className="grid grid-cols-12 border-b border-card-border pb-gutter-xs text-label-sm text-light-on-surface-variant tabular-nums">
                  <div className="col-span-3 font-label">Machine / Driver</div>
                  <div className="col-span-9 grid grid-cols-12 text-center">
                    {HOURS.map((h) => (
                      <span
                        key={h}
                        className={h === '12:00' ? 'text-brand-green font-bold' : ''}
                      >
                        {h}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Schedule Rows */}
                <div className="divide-y divide-card-border text-body-sm">
                  {groups.map((grp) => {
                    const rows = (board?.rows || []).filter(
                      (r) =>
                        r.group === grp &&
                        (!q ||
                          `${r.label} ${r.blocks.map((b) => b.label).join(' ')}`
                            .toLowerCase()
                            .includes(q))
                    );
                    if (rows.length === 0) return null;
                    return (
                      <div key={grp}>
                        <div className="py-1.5 font-label text-label-sm text-light-on-surface-variant bg-light-surface-container-low px-2">
                          {grp}
                        </div>
                        {rows.map((row) => (
                          <div
                            key={row.id}
                            className="grid grid-cols-12 items-center py-2 border-t border-card-border/60"
                          >
                            <div className="col-span-3 font-label text-label-md pr-2 text-light-on-surface">
                              {row.label}
                            </div>
                            <div className="col-span-9 grid grid-cols-12 gap-1 items-center">
                              {row.blocks.map((blk) => (
                                <button
                                  key={blk.id}
                                  type="button"
                                  onClick={() => setSelectedBlock(blk)}
                                  title={blk.label}
                                  style={{
                                    gridColumn: `${blk.start_hour} / span ${blk.span_hours}`,
                                  }}
                                  className={`px-2 py-1 rounded font-label text-label-sm truncate text-left transition-opacity hover:opacity-85 ${blockClass(blk.tone)}`}
                                >
                                  {blk.tone === 'travel' ? '' : blk.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="min-w-[640px]">
                <div className="grid grid-cols-8 border-b border-card-border pb-2 text-label-sm text-light-on-surface-variant">
                  <div className="font-label">Asset</div>
                  {weekDays.map((d) => (
                    <div key={d} className="text-center font-label tabular-nums">
                      {d}
                    </div>
                  ))}
                </div>
                <div className="divide-y divide-card-border text-body-sm tabular-nums">
                  {(board?.rows || []).map((row) => (
                    <div key={row.id} className="grid grid-cols-8 items-center py-2.5">
                      <div className="font-label text-label-md text-light-on-surface pr-2 truncate">
                        {row.code}
                      </div>
                      {weekDays.map((d, idx) => {
                        const pct = row.code === 'T-07' || row.code === 'CH-01' ? (idx < 2 ? 0 : 65) : row.code === 'OP-01' && idx === 0 ? 0 : 60 + ((idx * 13) % 35);
                        return (
                          <div key={d} className="px-1">
                            <div
                              className={`rounded py-1.5 text-center font-label text-label-sm ${
                                pct === 0
                                  ? 'bg-danger-container text-on-danger-container'
                                  : pct > 80
                                    ? 'bg-warning-container text-on-warning-container'
                                    : 'bg-success-container text-on-success-container'
                              }`}
                            >
                              {pct === 0 ? 'Off' : `${pct}%`}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Legend */}
            <div className="flex flex-wrap items-center justify-center gap-gutter-xl pt-gutter-md mt-gutter-md border-t border-card-border font-label text-label-sm text-light-on-surface-variant">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-info" /> Working Now
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-action-green" /> Booked
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-warning" /> Travel Time
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-danger" /> Broken / Stopped
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-light-outline" /> Repair / Off Today
              </span>
            </div>
          </section>
        </div>
      </main>

      {/* Block Detail Modal */}
      <Modal
        open={Boolean(selectedBlock)}
        title={selectedBlock?.label || 'Schedule Entry'}
        subtitle={selectedBlock ? `Ref: ${selectedBlock.ref} • Resource: ${selectedBlock.resource_id}` : ''}
        onClose={() => setSelectedBlock(null)}
      >
        {selectedBlock ? (
          <div className="flex flex-col gap-gutter-md text-body-md">
            <div className="grid grid-cols-2 gap-gutter-md bg-light-surface-container-low border border-card-border rounded-lg p-gutter-md">
              <div>
                <div className="font-label text-label-sm text-light-on-surface-variant">Status</div>
                <div className="font-label text-label-md capitalize text-light-on-surface mt-0.5">
                  {selectedBlock.tone}
                </div>
              </div>
              <div>
                <div className="font-label text-label-sm text-light-on-surface-variant">Window</div>
                <div className="font-label text-label-md text-light-on-surface tabular-nums mt-0.5">
                  {HOURS[Math.max(0, selectedBlock.start_hour - 1)] || '07:00'} (+{selectedBlock.span_hours}h)
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  await api.patchBooking(selectedBlock.ref, {
                    to_state: 'rescheduled',
                    reason: 'Farmer requested afternoon shift',
                  });
                  onToast(`Reschedule request logged for ${selectedBlock.ref}.`, 'info');
                  setSelectedBlock(null);
                }}
                className="px-4 py-2 rounded border border-card-border font-label text-label-md"
              >
                Reschedule
              </button>
              <button
                type="button"
                onClick={() => setSelectedBlock(null)}
                className="px-4 py-2 rounded bg-brand-green text-on-brand-green font-label text-label-md"
              >
                Close
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Queue Override Modal */}
      <Modal
        open={overrideOpen}
        title="Change Waiting List Order"
        subtitle="Audit reason is mandatory (POST /api/v1/queue/override)"
        onClose={() => setOverrideOpen(false)}
      >
        <div className="flex flex-col gap-gutter-md">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Farmer to Move to #1</span>
            <select
              value={overrideItem}
              onChange={(e) => setOverrideItem(e.target.value)}
              className="px-3 py-2 rounded border border-card-border text-body-md bg-white"
            >
              {(board?.waitlist || []).map((w, idx) => (
                <option key={w.id} value={w.id}>
                  #{idx + 1} {w.farmer_name} ({w.village} • {w.acres} ac)
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Reason Code</span>
            <select
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value as QueueOverrideReason)}
              className="px-3 py-2 rounded border border-card-border text-body-md bg-white"
            >
              <option value="crop_loss_risk">Crop loss risk</option>
              <option value="medical_urgency">Medical urgency</option>
              <option value="pre_agreed_group_slot">Pre-agreed group slot</option>
              <option value="staff_error">Staff error correction</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Note (Required)</span>
            <textarea
              rows={2}
              value={overrideNote}
              onChange={(e) => setOverrideNote(e.target.value)}
              placeholder="Explain why this booking is moving ahead..."
              className="px-3 py-2 rounded border border-card-border text-body-md"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOverrideOpen(false)}
              className="px-4 py-2 rounded border border-card-border font-label text-label-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={submitOverride}
              className="px-4 py-2 rounded bg-brand-green text-on-brand-green font-label text-label-md hover:bg-action-green"
            >
              Confirm Override
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
