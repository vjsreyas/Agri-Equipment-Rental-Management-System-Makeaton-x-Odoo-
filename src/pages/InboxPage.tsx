import { useState, useEffect } from 'react';
import { api } from '../lib/api.ts';
import { TopHeader } from '../components/TopHeader.tsx';
import { Modal } from '../components/Modal.tsx';
import type { AuthUser, InboxRequest, ServiceType, UserRole } from '../types/api.ts';

interface InboxPageProps {
  user: AuthUser;
  onSwitchRole: (role: UserRole) => void;
  onToggleSidebar: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning' | 'danger') => void;
  onRefreshGlobal: () => void;
}

export function InboxPage({
  user,
  onSwitchRole,
  onToggleSidebar,
  onToast,
  onRefreshGlobal,
}: InboxPageProps) {
  const [items, setItems] = useState<InboxRequest[]>([]);
  const [newCount, setNewCount] = useState(7);
  const [voiceCount, setVoiceCount] = useState(3);
  const [filter, setFilter] = useState<'all' | 'voice' | 'missed'>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>('req-2481');
  const [selectedSlotId, setSelectedSlotId] = useState<string>('slot-2481-1');
  const [chatOpen, setChatOpen] = useState(false);
  const [playingVoice, setPlayingVoice] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [showSlotPanel, setShowSlotPanel] = useState(true);
  const [editModal, setEditModal] = useState(false);
  const [askModal, setAskModal] = useState(false);
  const [askText, setAskText] = useState('कृपया अपना खेत नंबर और पसंदीदा समय बताएं।');
  const [editForm, setEditForm] = useState({
    field_name: '',
    area_bigha: '',
    crop: '',
    service: 'seed_drill' as ServiceType,
    preferred_date_label: '',
    note: '',
  });
  const [loading, setLoading] = useState(true);

  const loadInbox = async (activeFilter = filter, q = search) => {
    try {
      const res = await api.getInbox(activeFilter, q);
      setItems(res.items);
      setNewCount(res.new_count);
      setVoiceCount(res.voice_count);
      if (res.items.length > 0 && !res.items.some((r) => r.id === selectedId)) {
        setSelectedId(res.items[0].id);
        setSelectedSlotId(res.items[0].slots[0]?.id || '');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load inbox.', 'danger');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInbox(filter, search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, search]);

  const selected = items.find((i) => i.id === selectedId) || items[0];

  useEffect(() => {
    if (selected?.slots?.length && !selected.slots.some((s) => s.id === selectedSlotId)) {
      setSelectedSlotId(selected.slots[0].id);
    }
  }, [selected, selectedSlotId]);

  const handleBookNow = async () => {
    if (!selected) return;
    const slot = selected.slots.find((s) => s.id === selectedSlotId) || selected.slots[0];
    try {
      const res = await api.createBooking({
        request_id: selected.id,
        slot: slot ? { id: slot.id, start: slot.start_iso, resource_ids: slot.resource_ids } : undefined,
      });
      onToast(`Booked ${res.ref} for ${selected.farmer_name}! Hindi slip sent.`, 'success');
      await loadInbox();
      onRefreshGlobal();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Booking failed.', 'danger');
    }
  };

  const handleWaitlist = async () => {
    if (!selected) return;
    try {
      const res = await api.createBooking({ request_id: selected.id, on_conflict: 'waitlist' });
      onToast(`Added ${selected.farmer_name} to Waiting List (#${res.queue_position}).`, 'info');
      await loadInbox();
      onRefreshGlobal();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not waitlist request.', 'danger');
    }
  };

  const handleReject = async () => {
    if (!selected) return;
    try {
      await api.rejectRequest(selected.id, 'Capacity full');
      onToast(`Declined ${selected.ref}. Hindi message queued.`, 'warning');
      await loadInbox();
      onRefreshGlobal();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not reject request.', 'danger');
    }
  };

  const handleSendReply = async () => {
    if (!selected || !replyText.trim()) return;
    try {
      const updated = await api.askFarmer(selected.id, replyText.trim());
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      setReplyText('');
      onToast('WhatsApp reply sent.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to send reply.', 'danger');
    }
  };

  const handleDuplicate = async () => {
    if (!selected) return;
    try {
      const copy = await api.duplicateRequest(selected.id);
      onToast(`Duplicated as ${copy.ref}.`, 'info');
      await loadInbox();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to duplicate.', 'danger');
    }
  };

  const openEdit = () => {
    if (!selected) return;
    setEditForm({
      field_name: selected.field_name,
      area_bigha: selected.area_bigha || '',
      crop: selected.crop,
      service: selected.service,
      preferred_date_label: selected.preferred_date_label,
      note: selected.note,
    });
    setEditModal(true);
  };

  const saveEdit = async () => {
    if (!selected) return;
    try {
      const updated = await api.patchRequest(selected.id, editForm);
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      setEditModal(false);
      onToast('Request details updated.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'danger');
    }
  };

  const iconForSource = (src: InboxRequest['source']) => {
    if (src === 'whatsapp_voice') return { icon: 'mic', cls: 'bg-success-container text-action-green' };
    if (src === 'missed_call') return { icon: 'phone_missed', cls: 'bg-danger-container text-danger' };
    if (src === 'walk_in') return { icon: 'person', cls: 'bg-info-container text-on-info-container' };
    return { icon: 'chat', cls: 'bg-success-container text-action-green' };
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-light-surface-container-low">
      <TopHeader
        title="Inbox — Unified Intake & Slot Picker"
        searchPlaceholder="Search inbox requests..."
        searchValue={search}
        onSearchChange={setSearch}
        user={user}
        onSwitchRole={onSwitchRole}
        onToggleSidebar={onToggleSidebar}
      />

      <main className="flex-1 flex flex-col lg:flex-row gap-gutter-lg p-gutter-xl items-stretch">
        {/* Left Column: Unified Intake Inbox */}
        <section className="w-full lg:w-[296px] shrink-0 bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h1 className="font-headline text-headline-sm text-light-on-surface">Inbox</h1>
            <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm shrink-0 tabular-nums">
              {newCount} New
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-md border-b border-card-border pb-gutter-sm text-label-md">
            {(
              [
                { id: 'all', label: `All (${newCount})` },
                { id: 'voice', label: `Voice (${voiceCount})` },
                { id: 'missed', label: 'Missed Calls' },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={
                    active
                      ? 'font-label text-label-md text-brand-green border-b-2 border-brand-green pb-1'
                      : 'font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface pb-1'
                  }
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <p className="font-body text-body-sm text-light-on-surface-variant">Newest first</p>

          <div className="flex flex-col gap-gutter-sm overflow-y-auto max-h-[65vh]">
            {loading ? (
              <div className="text-body-sm text-light-on-surface-variant py-4">Loading intake queue...</div>
            ) : items.length === 0 ? (
              <div className="text-body-sm text-light-on-surface-variant py-4">No requests match this filter.</div>
            ) : (
              items.map((req) => {
                const isSelected = req.id === selected?.id;
                const badge = iconForSource(req.source);
                return (
                  <article
                    key={req.id}
                    onClick={() => {
                      setSelectedId(req.id);
                      setShowSlotPanel(true);
                    }}
                    className={`rounded-lg p-gutter-md flex items-start gap-gutter-sm cursor-pointer border transition-colors ${
                      isSelected
                        ? 'bg-light-primary-container border-action-green'
                        : 'bg-light-surface-container-lowest border-card-border hover:border-action-green'
                    }`}
                  >
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${badge.cls}`}>
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        {badge.icon}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-title text-title-md text-light-on-surface truncate">
                        {req.farmer_name} • {req.village}
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {req.source_label}
                      </p>
                      {req.source === 'whatsapp_voice' && req.id === 'req-2481' ? (
                        <p className="font-body text-body-sm text-light-on-surface mt-0.5 truncate">
                          {req.preview}
                        </p>
                      ) : null}
                      <p className="font-label text-label-sm text-light-on-surface-variant mt-1">
                        {req.meta_label}
                      </p>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>

        {/* Middle Column: Inbound Event Detail & Extraction */}
        {selected ? (
          <section className="flex-1 min-w-0 lg:min-w-[340px] bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col justify-between gap-gutter-lg">
            <div className="flex flex-col gap-gutter-lg">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Request {selected.ref} • {selected.farmer_name} ({selected.village})
                </h2>
                {selected.state === 'booked' ? (
                  <span className="px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0">
                    BOOKED
                  </span>
                ) : selected.state === 'waitlisted' ? (
                  <span className="px-gutter-sm py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm shrink-0">
                    WAITLISTED
                  </span>
                ) : selected.state === 'rejected' ? (
                  <span className="px-gutter-sm py-0.5 rounded-full bg-danger-container text-on-danger-container font-label text-label-sm shrink-0">
                    REJECTED
                  </span>
                ) : null}
              </div>

              {/* Staff Assistance Indicator */}
              {selected.needs_staff ? (
                <div className="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded-lg bg-warning-container border border-warning/30 text-on-warning-container">
                  <div className="flex items-center gap-gutter-sm min-w-0">
                    <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
                      support_agent
                    </span>
                    <div className="min-w-0">
                      <div className="font-label text-label-md">Staff Help Needed</div>
                      <div className="font-body text-body-sm">{selected.staff_note}</div>
                    </div>
                  </div>
                  <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container-lowest text-on-warning-container font-label text-label-sm shrink-0">
                    NEEDS STAFF
                  </span>
                </div>
              ) : null}

              {/* Compact WhatsApp Bar with Show Chat Toggle */}
              <div className="border border-card-border rounded-lg p-gutter-md bg-light-surface-container-lowest flex flex-col gap-gutter-sm">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm min-w-0">
                    <span className="material-symbols-outlined text-title-md text-action-green shrink-0" aria-hidden="true">
                      chat
                    </span>
                    <div className="min-w-0">
                      <div className="font-label text-label-md text-light-on-surface truncate">
                        {selected.service_label} {selected.service_subtitle}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setChatOpen((v) => !v)}
                    className="shrink-0 inline-flex items-center gap-1 px-gutter-md py-1 rounded border border-card-border bg-light-surface-container-low font-label text-label-sm text-light-on-surface hover:bg-light-surface-container transition-colors duration-state-change"
                  >
                    <span>{chatOpen ? 'Hide Chat' : 'Show Chat'}</span>
                  </button>
                </div>

                {chatOpen ? (
                  <div className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-card-border">
                    <div className="bg-light-surface-container-low border border-card-border rounded p-gutter-sm flex flex-col gap-gutter-sm">
                      {selected.messages.length === 0 ? (
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          No WhatsApp messages logged yet.
                        </p>
                      ) : (
                        selected.messages.map((m) => (
                          <div
                            key={m.id}
                            className={
                              m.direction === 'out'
                                ? 'self-end max-w-[88%] bg-light-primary-container border border-action-green/30 rounded-lg px-gutter-sm py-1.5 flex items-end gap-gutter-sm'
                                : m.kind === 'voice'
                                  ? 'self-start max-w-[92%] bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-sm flex flex-col gap-1'
                                  : 'self-start max-w-[88%] bg-light-surface-container-lowest border border-card-border rounded-lg px-gutter-sm py-1.5 flex items-end gap-gutter-sm'
                            }
                          >
                            {m.kind === 'voice' ? (
                              <>
                                <div className="flex items-center gap-gutter-sm">
                                  <button
                                    type="button"
                                    aria-label="Play voice note"
                                    onClick={() =>
                                      setPlayingVoice((cur) => (cur === m.id ? null : m.id))
                                    }
                                    className="w-7 h-7 rounded-full bg-brand-green text-on-brand-green flex items-center justify-center shrink-0 hover:bg-action-green"
                                  >
                                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                                      {playingVoice === m.id ? 'pause' : 'play_arrow'}
                                    </span>
                                  </button>
                                  <div className="flex items-center gap-0.5 h-4">
                                    {[8, 14, 10, 16, 8, 14, 10, 16].map((h, i) => (
                                      <span
                                        key={i}
                                        className={`w-0.5 rounded-full ${
                                          playingVoice === m.id || (i >= 1 && i <= 4)
                                            ? 'bg-action-green'
                                            : 'bg-light-outline-variant'
                                        }`}
                                        style={{ height: `${h}px` }}
                                      />
                                    ))}
                                  </div>
                                  <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                                    {m.duration || '0:24'}
                                  </span>
                                </div>
                                <p className="font-hindi text-body-sm text-light-on-surface">
                                  {m.text}
                                </p>
                                <span className="font-label text-label-sm text-light-on-surface-variant self-end">
                                  {m.time_ist}
                                </span>
                              </>
                            ) : (
                              <>
                                <p
                                  className={
                                    m.hindi_text
                                      ? 'font-hindi text-body-sm text-light-on-primary-container'
                                      : 'font-body text-body-sm text-light-on-surface'
                                  }
                                >
                                  {m.text}
                                </p>
                                <span
                                  className={`font-label text-label-sm shrink-0 ${
                                    m.direction === 'out'
                                      ? 'text-light-on-primary-container'
                                      : 'text-light-on-surface-variant'
                                  }`}
                                >
                                  {m.time_ist}
                                  {m.read ? ' ✓✓' : ''}
                                </span>
                              </>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    {/* Quick WhatsApp Reply */}
                    <div className="flex items-center gap-gutter-xs">
                      <input
                        type="text"
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSendReply();
                        }}
                        placeholder={`Reply to ${selected.farmer_name.split(' ')[0]}...`}
                        className="flex-1 px-gutter-sm py-1.5 rounded bg-light-surface-container-low border border-card-border font-body text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-action-green focus-visible:ring-2 focus-visible:ring-light-primary"
                      />
                      <button
                        type="button"
                        aria-label="Send WhatsApp reply"
                        onClick={handleSendReply}
                        className="px-gutter-md py-1.5 rounded bg-brand-green text-on-brand-green hover:bg-action-green transition-colors duration-state-change flex items-center justify-center"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          send
                        </span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Structured Extraction */}
              <div className="border border-card-border rounded-lg p-gutter-lg bg-light-surface-container-lowest flex flex-col gap-gutter-md">
                <h3 className="font-title text-title-md text-light-on-surface">Job Details</h3>
                <dl className="grid grid-cols-12 gap-y-gutter-md text-body-md">
                  <dt className="col-span-4 font-label text-label-md text-light-on-surface-variant">
                    Farmer
                  </dt>
                  <dd className="col-span-8">
                    <div className="font-label text-label-lg text-light-on-surface">
                      {selected.farmer_name}
                    </div>
                    <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {selected.phone} • {selected.village}
                    </div>
                  </dd>

                  <dt className="col-span-4 font-label text-label-md text-light-on-surface-variant">
                    Field
                  </dt>
                  <dd className="col-span-8">
                    <div className="font-label text-label-lg text-light-on-surface">
                      {selected.field_name}
                    </div>
                    <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {selected.area_bigha ? `${selected.area_bigha} bigha (${selected.area_acres} acres)` : `${selected.area_acres} acres`}
                    </div>
                  </dd>

                  <dt className="col-span-4 font-label text-label-md text-light-on-surface-variant">
                    Crop
                  </dt>
                  <dd className="col-span-8 font-label text-label-lg text-light-on-surface">
                    {selected.crop}
                  </dd>

                  <dt className="col-span-4 font-label text-label-md text-light-on-surface-variant">
                    Work
                  </dt>
                  <dd className="col-span-8">
                    <div className="font-label text-label-lg text-light-on-surface">
                      {selected.service_label}
                    </div>
                    <div className="font-body text-body-sm text-light-on-surface-variant">
                      {selected.service_subtitle}
                    </div>
                  </dd>

                  <dt className="col-span-4 font-label text-label-md text-light-on-surface-variant">
                    Date
                  </dt>
                  <dd className="col-span-8 font-label text-label-lg text-light-on-surface">
                    {selected.preferred_date_label}
                  </dd>

                  <dt className="col-span-4 font-label text-label-md text-light-on-surface-variant">
                    Note
                  </dt>
                  <dd className="col-span-8 font-body text-body-md text-light-on-surface">
                    {selected.note}
                  </dd>
                </dl>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="flex flex-wrap items-center gap-gutter-sm pt-gutter-sm border-t border-card-border">
              <button
                type="button"
                onClick={openEdit}
                className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  edit
                </span>
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => setAskModal(true)}
                className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  chat_bubble
                </span>
                <span>Ask Farmer</span>
              </button>
              <button
                type="button"
                onClick={handleDuplicate}
                className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  content_copy
                </span>
                <span>Duplicate</span>
              </button>
              {!showSlotPanel ? (
                <button
                  type="button"
                  onClick={() => setShowSlotPanel(true)}
                  className="ml-auto px-gutter-md py-gutter-sm rounded bg-light-primary-container text-action-green font-label text-label-md"
                >
                  Open Best Times
                </button>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* Right Column: Slot Picker Suggestion */}
        {selected && showSlotPanel ? (
          <section className="w-full lg:w-[310px] shrink-0 bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col justify-between gap-gutter-lg">
            <div className="flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-headline-md text-light-on-surface">Best Times</h2>
                <button
                  type="button"
                  aria-label="Close panel"
                  onClick={() => setShowSlotPanel(false)}
                  className="text-light-on-surface-variant hover:text-light-on-surface"
                >
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-warning-container text-on-warning-container font-label text-label-md">
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  warning
                </span>
                <span>Busy Season: All 8 tractors in use.</span>
              </div>

              {selected.slots.length === 0 ? (
                <div className="border border-card-border rounded-lg p-gutter-lg bg-light-surface-container-low text-body-sm text-light-on-surface-variant">
                  No open slot calculated yet. Add this farmer to the fair waiting list or confirm by phone.
                </div>
              ) : (
                selected.slots.map((slot) => {
                  const isActive = slot.id === selectedSlotId;
                  return (
                    <article
                      key={slot.id}
                      onClick={() => setSelectedSlotId(slot.id)}
                      className={`rounded-lg p-gutter-lg flex flex-col gap-gutter-sm cursor-pointer border transition-colors ${
                        isActive
                          ? 'bg-light-primary-container border-action-green'
                          : 'bg-light-surface-container-lowest border-card-border hover:border-action-green'
                      }`}
                    >
                      {slot.recommended ? (
                        <div className="flex items-center justify-between">
                          <span className="font-label text-label-md text-light-on-surface">
                            {slot.label}
                          </span>
                          <span className="inline-flex items-center gap-1 font-label text-label-md text-action-green">
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              check_circle
                            </span>
                            <span>Best fit</span>
                          </span>
                        </div>
                      ) : null}
                      <div className="font-title text-title-md text-light-on-surface tabular-nums">
                        {slot.window_label}
                      </div>
                      <div className="grid grid-cols-3 gap-gutter-sm text-body-sm">
                        <div>
                          <div className="text-light-on-surface-variant">Tractor</div>
                          <div className="font-label text-label-md text-light-on-surface">
                            {slot.tractor_label}
                          </div>
                        </div>
                        <div>
                          <div className="text-light-on-surface-variant">Tool</div>
                          <div className="font-label text-label-md text-light-on-surface">
                            {slot.tool_label}
                          </div>
                        </div>
                        <div>
                          <div className="text-light-on-surface-variant">Driver</div>
                          <div className="font-label text-label-md text-light-on-surface">
                            {slot.driver_label}
                          </div>
                        </div>
                      </div>
                      {slot.travel_label ? (
                        <div className="font-body text-body-sm text-light-on-surface">
                          {slot.travel_label}
                        </div>
                      ) : null}
                      {slot.cost_label ? (
                        <div className="font-label text-label-md text-light-on-surface tabular-nums">
                          {slot.cost_label}
                        </div>
                      ) : null}
                    </article>
                  );
                })
              )}
            </div>

            {/* Footer Buttons */}
            <div className="flex flex-col gap-gutter-sm pt-gutter-md border-t border-card-border">
              <button
                type="button"
                onClick={handleBookNow}
                className="w-full py-gutter-md rounded bg-brand-green text-on-brand-green font-label text-label-lg hover:bg-action-green transition-colors duration-state-change"
              >
                Book Now
              </button>
              <div className="grid grid-cols-2 gap-gutter-sm">
                <button
                  type="button"
                  onClick={handleWaitlist}
                  className="py-gutter-sm rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low"
                >
                  Add to Waitlist
                </button>
                <button
                  type="button"
                  onClick={handleReject}
                  className="py-gutter-sm rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low"
                >
                  Reject
                </button>
              </div>
              <p className="font-hindi text-body-sm text-light-on-surface-variant text-center">
                {selected.status_footer_hindi}
              </p>
            </div>
          </section>
        ) : null}
      </main>

      {/* Edit Request Modal */}
      <Modal
        open={editModal}
        title="Edit Request Details"
        subtitle={selected ? `${selected.ref} • ${selected.farmer_name}` : ''}
        onClose={() => setEditModal(false)}
      >
        <div className="flex flex-col gap-gutter-md">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface">Field Name</span>
            <input
              type="text"
              value={editForm.field_name}
              onChange={(e) => setEditForm((f) => ({ ...f, field_name: e.target.value }))}
              className="px-3 py-2 rounded border border-card-border text-body-md"
            />
          </label>
          <div className="grid grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface">Area (Bigha)</span>
              <input
                type="number"
                step="0.5"
                value={editForm.area_bigha}
                onChange={(e) => setEditForm((f) => ({ ...f, area_bigha: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface">Crop</span>
              <input
                type="text"
                value={editForm.crop}
                onChange={(e) => setEditForm((f) => ({ ...f, crop: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface">Preferred Date</span>
            <input
              type="text"
              value={editForm.preferred_date_label}
              onChange={(e) => setEditForm((f) => ({ ...f, preferred_date_label: e.target.value }))}
              className="px-3 py-2 rounded border border-card-border text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface">Note</span>
            <textarea
              rows={2}
              value={editForm.note}
              onChange={(e) => setEditForm((f) => ({ ...f, note: e.target.value }))}
              className="px-3 py-2 rounded border border-card-border text-body-md"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditModal(false)}
              className="px-4 py-2 rounded border border-card-border font-label text-label-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveEdit}
              className="px-4 py-2 rounded bg-brand-green text-on-brand-green font-label text-label-md hover:bg-action-green"
            >
              Save Changes
            </button>
          </div>
        </div>
      </Modal>

      {/* Ask Farmer Modal */}
      <Modal
        open={askModal}
        title="Send Hindi Clarification on WhatsApp"
        subtitle={selected ? `${selected.farmer_name} • ${selected.phone}` : ''}
        onClose={() => setAskModal(false)}
      >
        <div className="flex flex-col gap-gutter-md">
          <textarea
            rows={3}
            value={askText}
            onChange={(e) => setAskText(e.target.value)}
            className="px-3 py-2 rounded border border-card-border font-hindi text-body-md"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAskModal(false)}
              className="px-4 py-2 rounded border border-card-border font-label text-label-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!selected) return;
                const updated = await api.askFarmer(selected.id, askText);
                setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
                setAskModal(false);
                setChatOpen(true);
                onToast('Hindi message sent via WhatsApp.', 'success');
              }}
              className="px-4 py-2 rounded bg-brand-green text-on-brand-green font-label text-label-md hover:bg-action-green"
            >
              Send Message
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
