import { useMemo, useState, type DragEvent } from 'react';
import { useSearchParams } from 'react-router';
import { CalendarX, ChevronLeft, ChevronRight, Plus, RefreshCw } from 'lucide-react';
import { useApi, useApiMutation } from '../../api/hooks';
import { ServiceName, useEnums, useSurge } from '../../api/shared';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n';
import { addDays, displayTimezone as displayTz, localDate, localToInstant, useFmt } from '../../lib/format';
import { Button, Drawer, EmptyState, Modal, PageHeader, SidePane, StatusTag } from '../../components/ui';
import { Input, Label, QueryState, Select, Textarea, Toggle, useToast } from '../../components/kit';
import type { S } from '../../api/client';

type Block = S<'BoardBlock'>;
const INV = ['/api/v1/board', '/api/v1/bookings', '/api/v1/today', '/api/v1/queue', '/api/v1/operators'];

function blockClass(b: Block): string {
  if (b.needs_attention) return 'bg-[#FEEAEA] border border-[#F87171] text-[#991B1B]';
  if (b.kind === 'travel') return 'hatch-amber border border-[#F59E0B] text-[#92400E]';
  if (b.kind === 'leave' || b.kind === 'away') return 'hatch-slate border border-[#CBD5E1] text-[#475569]';
  if (b.kind === 'maintenance') return 'bg-[#FEEAEA] border border-[#F87171] text-[#991B1B]';
  if (b.booking_state === 'in_progress' || b.booking_state === 'dispatched') return 'bg-[#E6F0FD] border border-[#60A5FA] text-[#1E3A8A]';
  if (b.booking_state === 'interrupted' || b.booking_state === 'disputed') return 'bg-[#FEEAEA] border border-[#F87171] text-[#991B1B]';
  return 'bg-[#E4F7EB] border border-[#4ADE80] text-[#14532D]';
}

const hm = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

function usePane(name: string, def = true): [boolean, () => void] {
  const key = `dharti.pane.board.${name}`;
  const [open, setOpen] = useState(() => { try { const v = localStorage.getItem(key); return v == null ? def : v === '1'; } catch { return def; } });
  return [open, () => setOpen((o) => { try { localStorage.setItem(key, o ? '0' : '1'); } catch {} return !o; })];
}

export function BoardScreen() {
  const [paneOpen, togglePane] = usePane('filters');
  const { t, e } = useI18n();
  const fmt = useFmt();
  const { can } = useAuth();
  const [sp, setSp] = useSearchParams();
  const day = sp.get('day') ?? localDate();
  const bookingId = sp.get('booking');
  const enums = useEnums();
  const [kinds, setKinds] = useState<string[]>([]);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [drop, setDrop] = useState<{ bookingId: string; start: string; resourceIds?: string[] } | null>(null);
  const { surge, set: setSurge, pending } = useSurge();
  const settings = useApi('/api/v1/settings', {}, { staleTime: 300_000 });

  const from = localToInstant(day).toISOString();
  const to = localToInstant(addDays(day, 1)).toISOString();
  const board = useApi('/api/v1/board', { query: { from, to, kinds: kinds.length ? (kinds as S<'ResourceKind'>[]) : undefined } });

  const ws = settings.data ? hm(settings.data.working_hours_start) : null;
  const we = settings.data ? hm(settings.data.working_hours_end) : null;
  const span = ws != null && we != null ? we - ws : null;
  const minuteOfDay = (iso: string) => (new Date(iso).getTime() - new Date(from).getTime()) / 60000;
  const pos = (b: Block) => {
    if (ws == null || span == null) return null;
    const a = Math.max(minuteOfDay(b.start), ws);
    const z = Math.min(minuteOfDay(b.end), we!);
    if (z <= a) return null;
    return { left: ((a - ws) / span) * 100, width: ((z - a) / span) * 100 };
  };
  const hours = ws != null && we != null ? Array.from({ length: Math.floor((we - ws) / 60) }, (_, i) => ws + i * 60) : [];
  const nowMin = day === localDate() ? minuteOfDay(new Date().toISOString()) : null;
  const nowPct = nowMin != null && ws != null && span != null && nowMin >= ws && nowMin <= we! ? ((nowMin - ws) / span) * 100 : null;

  const groups = useMemo(() => {
    const g = new Map<string, S<'BoardRow'>[]>();
    for (const r of board.data?.rows ?? []) {
      const k = r.resource.kind;
      g.set(k, [...(g.get(k) ?? []), r]);
    }
    return [...g.entries()];
  }, [board.data]);

  const setParam = (k: string, v: string | null) => {
    const n = new URLSearchParams(sp);
    if (v) n.set(k, v); else n.delete(k);
    setSp(n, { replace: true });
  };

  const onDrop = (ev: DragEvent<HTMLDivElement>, row: S<'BoardRow'>) => {
    ev.preventDefault();
    const data = ev.dataTransfer.getData('application/json');
    if (!data || ws == null || span == null || !settings.data) return;
    const { bookingId: bid, fromResource, offsetPct } = JSON.parse(data) as { bookingId: string; fromResource: string; offsetPct: number };
    const rect = ev.currentTarget.getBoundingClientRect();
    const pct = (ev.clientX - rect.left) / rect.width - offsetPct;
    const step = settings.data.slot_step_minutes;
    const minute = Math.round((ws + pct * span) / step) * step;
    const start = new Date(new Date(from).getTime() + minute * 60000).toISOString();
    setDrop({ bookingId: bid, start, resourceIds: fromResource !== row.resource.id ? [fromResource, row.resource.id] : undefined });
  };

  const allKinds = enums.data?.resource_kinds ?? [];

  const rows = board.data?.rows ?? [];
  const legend = (
    <div className="p-4 space-y-2 text-[12px] text-[#4B5563]">
      <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">{t('board.legend.attention')}</div>
      {[
        ['bg-[#3B82F6]', e('booking_state', 'in_progress')],
        ['bg-[#2E7D4F]', e('booking_state', 'confirmed')],
        ['bg-[#F59E0B]', t('board.legend.travel')],
        ['bg-[#DC2626]', `${t('board.legend.maintenance')} / ${t('board.legend.attention')}`],
        ['bg-[#CBD5E1]', `${t('board.legend.leave')} / ${t('board.legend.away')}`],
      ].map(([c, l]) => (
        <div key={l} className="flex items-center gap-2 min-w-0"><span className={`w-2.5 h-2.5 rounded-full shrink-0 ${c}`} /><span className="break-words min-w-0">{l}</span></div>
      ))}
    </div>
  );
  const usedPct = (row: S<'BoardRow'>) => {
    if (span == null || span <= 0) return null;
    let m = 0;
    for (const b of row.blocks) { const q = pos(b); if (q && b.kind === 'job') m += (q.width / 100) * span; }
    return Math.min(100, Math.round((m / span) * 100));
  };
  const hasBlocks = rows.some((r) => r.blocks.some((b) => pos(b)));
  const gridMin = 200 + Math.max(hours.length, 1) * 90;

  return (
    <div>
      <PageHeader
        title={t('board.title')}
        actions={
          <>
            <div className="inline-flex items-center bg-white border border-[#E5E7EB] rounded-lg p-0.5 text-[12.5px]">
              <button type="button" aria-label={t('board.prev')} onClick={() => setParam('day', addDays(day, -1))} className="px-2 py-1.5 cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
              <span className="px-3 py-1.5 font-medium">{fmt.dayTitle(day)}</span>
              <button type="button" aria-label={t('board.next')} onClick={() => setParam('day', addDays(day, 1))} className="px-2 py-1.5 cursor-pointer"><ChevronRight className="w-4 h-4" /></button>
              <button type="button" onClick={() => setParam('day', null)} className="px-3 py-1.5 rounded-md bg-[#F3F4F6] font-medium cursor-pointer">{t('board.today')}</button>
            </div>
            {can('bookings.manage') && <Button variant="primary" size="sm" onClick={() => setLeaveOpen(true)}><Plus className="w-3.5 h-3.5" /> {t('board.leave')}</Button>}
            <Button size="sm" onClick={() => board.refetch()}><RefreshCw className="w-3.5 h-3.5" /> {t('common.refresh')}</Button>
          </>
        }
      />

      <div className="flex flex-col xl:flex-row gap-4 items-start">
      <section className="min-w-0 w-full xl:flex-1 bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
        <QueryState q={board}>
          {rows.length === 0 ? (
            kinds.length > 0 ? (
              <EmptyState icon={CalendarX} title={t('l2.board.noMatch.title')} description={t('l2.board.noMatch.hint')}
                action={<Button size="sm" onClick={() => setKinds([])}>{t('l2.board.clear')}</Button>} />
            ) : (
              <EmptyState icon={CalendarX} title={t('l2.board.empty.title')} description={t('l2.board.empty.hint')} />
            )
          ) : (
          <>
          {!hasBlocks && <EmptyState compact icon={CalendarX} title={t('l2.board.noBookings.title')} description={t('l2.board.noBookings.hint')} />}
          <div className="overflow-x-auto scrollbar-thin">
            <div style={{ minWidth: gridMin }} data-testid="board-grid">
              <div className="flex border-b border-[#E5E7EB]">
                <div className="w-[200px] shrink-0 border-r border-[#E5E7EB]" />
                <div className="flex-1 relative flex pt-5 pb-2">
                  {hours.map((h) => (
                    <div key={h} className="flex-1 text-[11px] font-mono text-[#6B7280] pl-1">{String(Math.floor(h / 60)).padStart(2, '0')}:{String(h % 60).padStart(2, '0')}</div>
                  ))}
                  {nowPct != null && (
                    <div className="absolute top-0.5 -translate-x-1/2 bg-[#17452C] text-white text-[10px] font-semibold px-2 py-0.5 rounded whitespace-nowrap" style={{ left: `${nowPct}%` }}>
                      {t('board.now')} {fmt.time(new Date().toISOString())}
                    </div>
                  )}
                </div>
              </div>
              {groups.map(([kind, krows]) => {
                const busy = krows.filter((r) => r.blocks.some((b) => pos(b))).length;
                const isOpen = toggled[kind] ?? (busy > 0 || kinds.length > 0);
                return (
                <div key={kind}>
                  <button type="button" onClick={() => setToggled((m) => ({ ...m, [kind]: !isOpen }))} aria-expanded={isOpen}
                    className="w-full flex items-center justify-between px-3 py-1.5 bg-[#F9FAFB] border-b border-[#E5E7EB] text-[11px] font-bold tracking-wider text-[#4B5563] uppercase cursor-pointer">
                    <span>{e('resource_kind', kind)} <span className="font-medium normal-case tracking-normal text-[#6B7280]">· {busy}/{krows.length}</span></span>
                    <ChevronRight className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                  </button>
                  {isOpen && krows.map((row) => (
                    <div key={row.resource.id} className="flex border-b border-[#E5E7EB] min-h-[44px]">
                      <div className="w-[200px] shrink-0 px-3 py-2 border-r border-[#E5E7EB] text-[12px] font-medium text-[#111827] flex items-center justify-between gap-2">
                        <span className="min-w-0">
                          <span className="block truncate">{row.resource.code} · {row.resource.name}</span>
                          {usedPct(row) != null && (
                            <span className="mt-1 flex items-center gap-1.5" title={t('l2.board.capacity', { v: usedPct(row)! })}>
                              <span className="h-1 flex-1 rounded-full bg-[#E5E7EB] overflow-hidden"><span className="block h-full bg-[#2E7D4F]" style={{ width: `${usedPct(row)}%` }} /></span>
                              <span className="text-[10.5px] font-mono text-[#6B7280]">{usedPct(row)}%</span>
                            </span>
                          )}
                        </span>
                        {row.status !== 'active' && <StatusTag label={e('resource_status', row.status)} tone="red" />}
                      </div>
                      <div className="flex-1 relative" onDragOver={(ev) => can('bookings.manage') && ev.preventDefault()} onDrop={(ev) => onDrop(ev, row)}>
                        <div className="absolute inset-0 flex pointer-events-none">
                          {hours.map((h) => <div key={h} className="flex-1 border-r border-[#F3F4F6]" />)}
                        </div>
                        {nowPct != null && <div className="absolute top-0 bottom-0 w-px border-l border-dashed border-[#17452C] z-10 pointer-events-none" style={{ left: `${nowPct}%` }} />}
                        {row.blocks.map((b) => {
                          const p = pos(b);
                          if (!p) return null;
                          const label = b.kind === 'job'
                            ? [b.booking_ref, b.farmer_name, b.village_name, e('booking_state', b.booking_state)].filter(Boolean).join(' · ')
                            : [e('reservation_kind', b.kind), b.note].filter(Boolean).join(' · ');
                          const draggable = b.kind === 'job' && !!b.booking_id && can('bookings.manage');
                          return (
                            <button
                              key={b.reservation_id}
                              type="button"
                              draggable={draggable}
                              onDragStart={(ev) => {
                                const r = ev.currentTarget.parentElement!.getBoundingClientRect();
                                const offsetPct = (ev.clientX - ev.currentTarget.getBoundingClientRect().left) / r.width;
                                ev.dataTransfer.setData('application/json', JSON.stringify({ bookingId: b.booking_id, fromResource: row.resource.id, offsetPct }));
                              }}
                              onClick={() => b.booking_id && setParam('booking', b.booking_id)}
                              title={`${label} · ${fmt.time(b.start)}–${fmt.time(b.end)}`}
                              style={{ left: `${p.left}%`, width: `${p.width}%` }}
                              className={`absolute top-1.5 bottom-1.5 rounded-md px-2 text-left text-[11px] font-medium truncate flex items-center z-20 ${b.booking_id ? 'cursor-pointer' : 'cursor-default'} ${blockClass(b)}`}
                            >
                              {b.kind === 'job' || b.kind === 'leave' || b.kind === 'away' || b.kind === 'maintenance' ? label : ''}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
                );
              })}
            </div>
          </div>
          </>
          )}
        </QueryState>
      </section>

      <SidePane open={paneOpen} onToggle={togglePane} title={t('l2.board.panel')} width="xl:w-[280px] w-full" closeLabel={t('common.close')} openLabel={t('common.open')}>
        <div className="p-4 space-y-4 border-b border-[#E5E7EB]">
          {surge && (
            <div className={`border rounded-lg px-3 py-2.5 flex items-center justify-between gap-3 ${surge.enabled ? 'bg-[#EBF7EF] border-[#BBF7D0]' : 'bg-white border-[#E5E7EB]'}`}>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-[#111827]">{t('surge.label')}: {surge.enabled ? t('surge.on') : t('surge.off')}</div>
                {surge.trigger_note && <div className="text-[11.5px] text-[#4B5563] break-words">{surge.trigger_note}</div>}
              </div>
              <Toggle on={surge.enabled} disabled={!can('surge.toggle') || pending} onChange={() => setSurge(!surge.enabled)} label={t('surge.toggle')} />
            </div>
          )}
          {allKinds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="text-[#6B7280] w-full">{t('board.kinds')}</span>
              {allKinds.map((k) => {
                const on = kinds.includes(k);
                return (
                  <button key={k} type="button" onClick={() => setKinds(on ? kinds.filter((x) => x !== k) : [...kinds, k])}
                    className={`px-2.5 py-1 rounded-full border text-[11.5px] font-medium cursor-pointer ${on ? 'bg-[#17452C] text-white border-[#17452C]' : 'bg-white text-[#4B5563] border-[#D1D5DB]'}`}>
                    {e('resource_kind', k)}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        {legend}
      </SidePane>
      </div>

      {bookingId && <BookingDrawer id={bookingId} onClose={() => setParam('booking', null)} />}
      {drop && <RescheduleDialog {...drop} onClose={() => setDrop(null)} />}
      <LeaveDialog open={leaveOpen} onClose={() => setLeaveOpen(false)} day={day} />
    </div>
  );
}

function BookingDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, e, pick } = useI18n();
  const fmt = useFmt();
  const { can } = useAuth();
  const q = useApi('/api/v1/bookings/{booking_id}', { path: { booking_id: id } });
  const [to, setTo] = useState<S<'BookingState'> | null>(null);
  const [resched, setResched] = useState(false);
  const b = q.data;
  return (
    <Drawer open title={b ? t('board.booking', { v: b.ref }) : t('common.loading')} subtitle={b ? `${b.farmer.name} · ${pick(b.village?.name, b.village?.name_hi)}` : undefined} onClose={onClose}>
      <QueryState q={q}>
        {b && (
          <div className="space-y-4 text-[13px]">
            <div className="flex flex-wrap gap-1.5">
              <StatusTag label={e('booking_state', b.state)} tone={b.state === 'confirmed' ? 'emerald' : b.state === 'waitlisted' ? 'amber' : 'slate'} />
              {b.needs_attention && <StatusTag label={b.attention_reason ?? t('board.legend.attention')} tone="red" />}
            </div>
            <dl className="grid grid-cols-3 gap-2">
              <dt className="text-[#6B7280]">{t('inbox.field.service')}</dt><dd className="col-span-2"><ServiceName code={b.service_code} /> · {fmt.acres(b.acres)}</dd>
              <dt className="text-[#6B7280]">{t('board.window')}</dt><dd className="col-span-2">{fmt.dateTime(b.job_start)} – {fmt.time(b.job_end)}</dd>
              <dt className="text-[#6B7280]">{t('board.reserved')}</dt><dd className="col-span-2">{fmt.dateTime(b.reserved_from)} – {fmt.time(b.reserved_to)}</dd>
              <dt className="text-[#6B7280]">{t('board.resources')}</dt>
              <dd className="col-span-2">{b.resources.map((r) => <div key={r.id}>{e('resource_kind', r.kind)}: {r.code} · {r.name}</div>)}</dd>
              {b.quote && (<><dt className="text-[#6B7280]">{t('slots.price')}</dt><dd className="col-span-2 font-mono">{fmt.money(b.quote.estimated_paise)}</dd></>)}
              {b.queue_position != null && (<><dt className="text-[#6B7280]">{t('nav.queue')}</dt><dd className="col-span-2">{t('queue.position', { v: b.queue_position })}</dd></>)}
            </dl>
            {can('bookings.manage') && (
              <div className="flex flex-wrap gap-2">
                {b.allowed_transitions.includes('rescheduled') && <Button size="sm" variant="primary" onClick={() => setResched(true)}>{t('board.reschedule')}</Button>}
                {b.allowed_transitions.filter((s) => s !== 'rescheduled').map((s) => (
                  <Button key={s} size="sm" onClick={() => setTo(s)}>{e('booking_state', s)}</Button>
                ))}
              </div>
            )}
          </div>
        )}
      </QueryState>
      {to && b && <TransitionDialog booking={b} to={to} onClose={() => setTo(null)} />}
      {resched && b && <RescheduleDialog bookingId={b.id} start={b.job_start ?? new Date().toISOString()} onClose={() => setResched(false)} />}
    </Drawer>
  );
}

function TransitionDialog({ booking, to, onClose }: { booking: S<'BookingOut'>; to: S<'BookingState'>; onClose: () => void }) {
  const { t, e } = useI18n();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const m = useApiMutation('patch', '/api/v1/bookings/{booking_id}', INV);
  return (
    <Modal open title={`${booking.ref} → ${e('booking_state', to)}`} onClose={onClose}>
      <div className="space-y-4">
        <div><Label>{t('common.reason')}</Label><Textarea rows={2} value={reason} onChange={(ev) => setReason(ev.target.value)} /></div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" disabled={m.isPending} onClick={() => m.mutate({ path: { booking_id: booking.id }, body: { to_state: to, reason: reason || null } }, { onSuccess: () => { toast.push(t('common.saved'), 'success'); onClose(); }, onError: toast.error })}>
            {e('booking_state', to)}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

const toLocalInput = (iso: string, fmtDate: (d: Date) => string) => {
  const d = new Date(iso);
  const date = fmtDate(d);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: displayTz(), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
  return `${date}T${time}`;
};

function RescheduleDialog({ bookingId, start, resourceIds, onClose }: { bookingId: string; start: string; resourceIds?: string[]; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const booking = useApi('/api/v1/bookings/{booking_id}', { path: { booking_id: bookingId } });
  const [when, setWhen] = useState(() => toLocalInput(start, localDate));
  const [reason, setReason] = useState('');
  const [agreement, setAgreement] = useState('');
  const m = useApiMutation('patch', '/api/v1/bookings/{booking_id}', INV);
  const submit = () => {
    const [d, tm] = when.split('T');
    const ids = resourceIds && booking.data ? booking.data.resources.map((r) => (r.id === resourceIds[0] ? resourceIds[1] : r.id)) : null;
    m.mutate(
      { path: { booking_id: bookingId }, body: { to_state: 'rescheduled', reason, farmer_agreement: agreement || null, slot: { start: localToInstant(d, tm).toISOString(), resource_ids: ids } } },
      { onSuccess: () => { toast.push(t('common.saved'), 'success'); onClose(); }, onError: toast.error },
    );
  };
  return (
    <Modal open title={`${t('board.reschedule')}${booking.data ? ` · ${booking.data.ref}` : ''}`} onClose={onClose}>
      <div className="space-y-4">
        <div><Label>{t('board.newStart')}</Label><Input type="datetime-local" value={when} onChange={(ev) => setWhen(ev.target.value)} /></div>
        <div><Label>{t('common.reason')}</Label><Input value={reason} onChange={(ev) => setReason(ev.target.value)} required /></div>
        <div><Label>{t('board.agreement')}</Label><Input value={agreement} onChange={(ev) => setAgreement(ev.target.value)} /></div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" disabled={!reason || m.isPending} onClick={submit}>{t('board.reschedule')}</Button>
        </div>
      </div>
    </Modal>
  );
}

function LeaveDialog({ open, onClose, day }: { open: boolean; onClose: () => void; day: string }) {
  const { t, e } = useI18n();
  const toast = useToast();
  const ops = useApi('/api/v1/operators', {}, { enabled: open });
  const enums = useEnums();
  const settings = useApi('/api/v1/settings', {}, { staleTime: 300_000 });
  const [op, setOp] = useState('');
  const [kind, setKind] = useState('leave');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [note, setNote] = useState('');
  const m = useApiMutation('post', '/api/v1/operators/{operator_id}/leave', INV);
  const ws = settings.data?.working_hours_start ?? '';
  const we = settings.data?.working_hours_end ?? '';
  const s = start || (ws ? `${day}T${ws}` : '');
  const en = end || (we ? `${day}T${we}` : '');
  const toIso = (v: string) => { const [d, tm] = v.split('T'); return localToInstant(d, tm).toISOString(); };
  const kinds = (enums.data?.reservation_kinds ?? []).filter((k) => k !== 'job' && k !== 'travel');
  return (
    <Modal open={open} title={t('board.leave')} onClose={onClose}>
      <div className="space-y-4">
        <div>
          <Label>{t('board.operator')}</Label>
          <Select value={op} onChange={(ev) => setOp(ev.target.value)}>
            <option value="">—</option>
            {(ops.data?.items ?? []).map((o) => <option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}
          </Select>
        </div>
        <div>
          <Label>{t('board.kind')}</Label>
          <Select value={kind} onChange={(ev) => setKind(ev.target.value)}>
            {kinds.map((k) => <option key={k} value={k}>{e('reservation_kind', k)}</option>)}
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>{t('board.start')}</Label><Input type="datetime-local" value={s} onChange={(ev) => setStart(ev.target.value)} /></div>
          <div><Label>{t('board.end')}</Label><Input type="datetime-local" value={en} onChange={(ev) => setEnd(ev.target.value)} /></div>
        </div>
        <div><Label>{t('common.note')}</Label><Input value={note} onChange={(ev) => setNote(ev.target.value)} /></div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            variant="primary"
            disabled={!op || !s || !en || m.isPending}
            onClick={() => m.mutate({ path: { operator_id: op }, body: { start: toIso(s), end: toIso(en), kind: kind as S<'ReservationKind'>, note: note || null } }, { onSuccess: () => { toast.push(t('common.saved'), 'success'); onClose(); }, onError: toast.error })}
          >
            {t('common.save')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
