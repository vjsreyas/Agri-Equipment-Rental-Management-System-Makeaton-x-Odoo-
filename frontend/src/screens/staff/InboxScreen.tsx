import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ChevronDown, Copy, MessageSquare, Search, Mic, Pencil, PhoneCall, PhoneMissed, Check, X } from 'lucide-react';
import { api, ApiError, type S } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { ServiceName, useEnums, useServices } from '../../api/shared';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';
import { Button, Modal, StatusTag } from '../../components/ui';
import { Input, Label, QueryState, Select, Textarea, useToast } from '../../components/kit';
import { SlotPicker } from './SlotPicker';

type Item = S<'InboxItem'>;
type PhoneGroup = { phone: string | null; items: Item[] };
type Tab = 'all' | 'needs_review' | 'ready' | 'urgent' | 'callbacks';
const INV = ['/api/v1/inbox', '/api/v1/requests', '/api/v1/today', '/api/v1/callbacks'];

const SOURCE_ICON: Record<string, { icon: React.ComponentType<{ className?: string }>; cls: string }> = {
  whatsapp_voice: { icon: Mic, cls: 'bg-[#DCFCE7] text-[#166534]' },
  missed_call: { icon: PhoneMissed, cls: 'bg-[#FEE2E2] text-[#DC2626]' },
  voice_call: { icon: PhoneCall, cls: 'bg-[#FEF3C7] text-[#92400E]' },
};
const DEFAULT_ICON = { icon: MessageSquare, cls: 'bg-[#ECFDF3] text-[#15803D]' };

export function InboxScreen() {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as Tab) || 'all';
  const selRequest = sp.get('request');
  const selCallback = sp.get('callback');
  const selEvent = sp.get('event');
  const phone = sp.get('phone');
  const [simOpen, setSimOpen] = useState(false);
  const [qRaw, setQRaw] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => { const h = window.setTimeout(() => setQ(qRaw.trim()), 300); return () => window.clearTimeout(h); }, [qRaw]);

  const query = useMemo(() => {
    const base = { order: 'newest', include_activity: tab === 'all', ...(q ? { q } : {}) };
    if (tab === 'needs_review' || tab === 'ready') return { ...base, state: tab };
    if (tab === 'urgent') return { ...base, urgent: true };
    return base;
  }, [tab, q]);

  const list = useInfiniteQuery({
    queryKey: ['/api/v1/inbox', null, query],
    queryFn: ({ pageParam, signal }) => api.get('/api/v1/inbox', { query: { ...query, cursor: pageParam ?? undefined, limit: 50 }, signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (p) => p.next_cursor ?? null,
    enabled: tab !== 'callbacks',
    refetchInterval: 12_000,
  });
  const callbacks = useApi('/api/v1/callbacks', { query: { open_only: true, limit: 100 } }, { enabled: tab === 'callbacks' || !!selCallback || !!phone });

  const items: Item[] = list.data?.pages.flatMap((p) => p.items) ?? [];
  const groups = new Map<string, PhoneGroup>();
  for (const item of items) {
    const key = item.phone?.replace(/[^0-9]/g, '') || item.id;
    const group = groups.get(key);
    if (group) group.items.push(item);
    else groups.set(key, { phone: item.phone ?? null, items: [item] });
  }
  const selectedGroup = phone ? groups.get(phone.replace(/[^0-9]/g, '')) : undefined;
  const selectedActivity = selectedGroup?.items.find((item) => item.kind === 'request') ?? selectedGroup?.items[0];
  const activeRequest = selRequest ?? (!selCallback && !selEvent && selectedActivity?.kind === 'request' ? selectedActivity.id : null);
  const activeCallback = selCallback ?? (!selRequest && !selEvent && selectedActivity?.kind === 'callback' ? selectedActivity.id : null);
  const activeEvent = selEvent ?? (!activeRequest && !activeCallback ? selectedActivity?.id : null);
  const select = (it: { kind: string; id: string }) => {
    const n = new URLSearchParams(sp);
    n.delete('request'); n.delete('callback'); n.delete('event');
    n.set(it.kind === 'request' ? 'request' : it.kind === 'callback' ? 'callback' : 'event', it.id);
    setSp(n, { replace: true });
  };
  const setTab = (k: Tab) => setSp(k === 'all' ? {} : { tab: k }, { replace: true });
  const openPhone = (number: string | null) => {
    const params = new URLSearchParams(sp);
    params.delete('request'); params.delete('callback'); params.delete('event');
    if (number) params.set('phone', number);
    else params.delete('phone');
    setSp(params, { replace: true });
  };

  useEffect(() => {
    if (selEvent) {
      const processed = items.find((item) => item.event_id === selEvent && (item.kind === 'request' || item.kind === 'callback'));
      if (processed) select(processed);
    }
  }, [list.data, selEvent]); // eslint-disable-line react-hooks/exhaustive-deps

  const tabs: [Tab, string][] = [
    ['all', t('inbox.tab.all')],
    ['needs_review', t('inbox.tab.needs_review')],
    ['ready', t('inbox.tab.ready')],
    ['urgent', t('inbox.tab.urgent')],
    ['callbacks', t('inbox.callbacks')],
  ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
      <section className="xl:col-span-3 bg-white border border-[#E2E7E1] rounded-xl p-4 flex flex-col xl:sticky xl:top-[68px] xl:max-h-[calc(100vh-92px)] min-h-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold text-[#141E19]">{t('inbox.title')}</h2>
          <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={() => setSimOpen(true)} title={t('inbox.simulateMissed')}>
            <PhoneMissed className="w-3.5 h-3.5" />
          </Button>
          </div>
        </div>
        <label className="flex items-center gap-2 mt-3 px-2.5 py-1.5 rounded-md border border-[#E2E7E1] bg-[#FAFBF9]">
          <Search className="w-3.5 h-3.5 text-[#718077]" />
          <input value={qRaw} maxLength={80} onChange={(ev) => setQRaw(ev.target.value)} placeholder={t('inbox.search')} aria-label={t('inbox.search')} className="flex-1 min-w-0 bg-transparent outline-none text-[13px]" />
        </label>
        <div className="flex flex-col gap-0.5 mt-3 pb-3 border-b border-[#E2E7E1] text-[13px]">
          {tabs.map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`text-left px-3 py-1.5 rounded-md font-medium border-l-2 cursor-pointer transition-colors ${tab === k ? 'border-[#163F2E] bg-[#F0F7F2] text-[#163F2E]' : 'border-transparent text-[#718077] hover:bg-[#FAFBF9] hover:text-[#141E19]'}`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {tab === 'callbacks' ? (
          <QueryState q={callbacks}>
            <div className="space-y-2.5 mt-3 flex-1 min-h-0 overflow-y-auto -mx-1 px-1">
              {(callbacks.data?.items ?? []).map((c) => (
                <ListButton
                  key={c.id}
                  active={selCallback === c.id}
                  onClick={() => select({ kind: 'callback', id: c.id })}
                  icon={SOURCE_ICON.missed_call}
                  title={c.farmer ? `${c.farmer.name} · ${c.farmer.village?.name ?? ''}` : c.phone}
                  line2={e('callback_reason', c.reason)}
                  line3={`${fmt.time(c.created_at)} · ${fmt.age(c.age_seconds)}`}
                />
              ))}
              {callbacks.data?.items.length === 0 && <div className="py-6 text-center text-[12.5px] text-[#718077]">{t('common.none')}</div>}
            </div>
          </QueryState>
        ) : (
          <QueryState q={list}>
            <div className="text-[11.5px] text-[#718077] mt-3 mb-2">{t('inbox.newest')}</div>
            <div className="space-y-2.5 flex-1 min-h-0 overflow-y-auto overflow-x-hidden -mx-1 px-1 pb-1" data-testid="inbox-list">
              {[...groups].map(([key, group]) => {
                const [latest] = group.items;
                const number = group.phone;
                if (!number) return <ListButton
                  key={key}
                  active={(latest.kind === 'request' ? selRequest : latest.kind === 'callback' ? selCallback : selEvent) === latest.id}
                  onClick={() => select(latest)}
                  icon={SOURCE_ICON[latest.source] ?? DEFAULT_ICON}
                  title={latest.service_code ? <ServiceName code={latest.service_code} /> : e('source', latest.source)}
                  line2={latest.village_name ?? '—'}
                  line3={fmt.dateTime(latest.received_at)}
                />;
                const active = selectedGroup === group;
                const farmerName = group.items.find((item) => item.farmer_name && item.farmer_name !== number)?.farmer_name;
                return (
                  <div key={key}>
                  <button type="button" aria-expanded={active} aria-controls={active ? 'inbox-phone-activity' : undefined}
                    onClick={() => openPhone(active ? null : number)}
                    className={`w-full flex items-center gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer ${active ? 'border-[#163F2E]/50 bg-[#F0F7F2]' : 'border-[#E2E7E1] bg-white hover:border-[#CBD4CA]'}`}>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#ECFDF3] text-[#15803D]"><MessageSquare className="w-4 h-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-[#141E19]">{number}</span>
                      {farmerName && <span className="block truncate text-[11.5px] text-[#4E5D55]">{farmerName}</span>}
                      <span className="block text-[11.5px] text-[#718077]">{fmt.dateTime(latest.received_at)}</span>
                    </span>
                    <ChevronDown className={`h-4 w-4 shrink-0 text-[#718077] transition-transform ${active ? 'rotate-180' : ''}`} />
                  </button>
                  {active && <div id="inbox-phone-activity" className="ml-4 mt-1 space-y-1 border-l border-[#D6E9DC] pl-2">
                    {group.items.map((item) => {
                      const chosen = (item.kind === 'request' ? activeRequest : item.kind === 'callback' ? activeCallback : activeEvent) === item.id;
                      return <button key={item.id} type="button" aria-pressed={chosen} onClick={() => select(item)}
                        className={`w-full rounded-md px-2 py-1.5 text-left text-[12px] cursor-pointer ${chosen ? 'bg-[#F0F7F2] text-[#163F2E]' : 'text-[#4E5D55] hover:bg-[#FAFBF9]'}`}>
                        <span className="block truncate font-medium">{item.service_code ? <ServiceName code={item.service_code} /> : e('source', item.source)}</span>
                        <time dateTime={item.received_at}>{fmt.dateTime(item.received_at)}</time>
                      </button>;
                    })}
                  </div>}
                  </div>
                );
              })}
              {list.data && items.length === 0 && <div className="py-6 text-center text-[12.5px] text-[#718077]">{t('common.none')}</div>}
              {list.hasNextPage && (
                <Button size="sm" className="w-full" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{t('common.more')}</Button>
              )}
            </div>
          </QueryState>
        )}
      </section>

      {activeCallback ? (
        <CallbackPanel cb={callbacks.data?.items.find((c) => c.id === activeCallback)} />
      ) : activeRequest ? (
        <RequestPanels id={activeRequest} />
      ) : activeEvent ? (
        <UnhandledPanel item={items.find((i) => i.id === activeEvent)} />
      ) : (
        <section className="xl:col-span-9 bg-white border border-[#E2E7E1] rounded-xl p-10 text-center text-[13px] text-[#718077]">{t('inbox.select')}</section>
      )}

      <SimulateMissedCall open={simOpen} onClose={() => setSimOpen(false)} />
    </div>
  );
}

function ListButton({ active, onClick, icon, title, line2, line3 }: {
  active: boolean; onClick: () => void; icon: { icon: React.ComponentType<{ className?: string }>; cls: string };
  title: React.ReactNode; line2: React.ReactNode; line3: React.ReactNode;
}) {
  const Icon = icon.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${active ? 'bg-[#F0F7F2] border-[#163F2E]/50' : 'bg-white border-[#E2E7E1] hover:border-[#CBD4CA]'}`}
    >
      <div className="flex items-start gap-2.5">
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${icon.cls}`}><Icon className="w-4 h-4" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold text-[#141E19] truncate">{title}</div>
          <div className="text-[11.5px] text-[#4E5D55] mt-0.5 truncate">{line2}</div>
          <div className="text-[11.5px] text-[#718077] mt-0.5 truncate">{line3}</div>

        </div>
      </div>
    </button>
  );
}

function RequestPanels({ id }: { id: string }) {
  const req = useApi('/api/v1/requests/{request_id}', { path: { request_id: id } });
  const [slotRequest, setSlotRequest] = useState<string | null>(null);
  const showSlots = slotRequest === id && !!req.data && req.data.state !== 'converted';
  return (
    <>
      <section className={`${showSlots ? 'xl:col-span-5' : 'xl:col-span-9'} min-w-0 bg-white border border-[#E2E7E1] rounded-xl p-5 flex flex-col gap-4`}>
        <QueryState q={req}>{req.data && <RequestDetail key={id} r={req.data} onShowSlots={showSlots ? undefined : () => setSlotRequest(id)} />}</QueryState>
      </section>
      {req.data && showSlots && (
        <div className="xl:col-span-4 min-w-0 xl:sticky xl:top-[68px]"><SlotPicker key={id} request={req.data} onDone={() => req.refetch()} /></div>
      )}
    </>
  );
}

function RequestDetail({ r, onShowSlots }: { r: S<'RequestOut'>; onShowSlots?: (() => void) | undefined }) {
  const { t, e, pick } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<null | 'reject' | 'merge' | 'ask'>(null);
  const patch = useApiMutation('patch', '/api/v1/requests/{request_id}', INV);
  const media = useApi('/api/v1/media/url', { query: { key: r.media_key ?? '' } }, { enabled: !!r.media_key, staleTime: 240_000 });
  const booking = useApi('/api/v1/bookings/{booking_id}', { path: { booking_id: r.booking_id ?? '' } }, { enabled: !!r.booking_id }).data;
  const machine = booking?.resources.filter((resource) => resource.kind !== 'operator').map((resource) => resource.name).join(' + ');
  const village = booking?.village ?? r.village ?? r.farmer?.village;
  const location = village ? pick(village.name, village.name_hi) : r.notes?.split(' | ').find((part) => part.startsWith('location: '))?.slice('location: '.length);
  const requestedTime = r.notes?.match(/\b(?:(?:[01]?\d|2[0-3]):[0-5]\d(?:\s*[ap]\.?m\.?)?|(?:0?[1-9]|1[0-2])\s*[ap]\.?m\.?)\b/i)?.[0];
  const date = booking?.job_start ? fmt.date(booking.job_start) : fmt.date(r.preferred_from);
  const dateRange = !booking?.job_start && r.preferred_from && r.preferred_to && r.preferred_to !== r.preferred_from
    ? `${date} – ${fmt.date(r.preferred_to)}` : date;
  const open = r.state === 'needs_review' || r.state === 'ready' || r.state === 'clarification_requested';

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold text-[#141E19]">{t('inbox.request', { v: r.ref })}</h2>
        <div className="flex flex-wrap items-center gap-3">
          {(r.farmer?.phone ?? r.phone) && <Link to={`/chats?phone=${encodeURIComponent(r.farmer?.phone ?? r.phone ?? '')}`} className="text-sm font-medium text-[#166534] hover:underline">{t('chats.open')}</Link>}
          <StatusTag label={e('request_state', r.state)} tone={r.state === 'ready' ? 'emerald' : r.state === 'needs_review' ? 'amber' : 'slate'} />
        </div>
      </div>
      <div className="text-[12px] text-[#718077]">{e('source', r.source)} · {fmt.dateTime(r.received_at)}</div>

      {editing ? (
        <EditForm r={r} onClose={() => setEditing(false)} />
      ) : (
        <dl className="grid grid-cols-2 gap-4 rounded-xl border border-[#E2E7E1] p-4 text-[14px]">
          <div><dt className="text-[#718077]">{t('inbox.machine')}</dt><dd className="font-semibold">{machine || (r.service_code ? <ServiceName code={r.service_code} /> : '—')}</dd></div>
          <div><dt className="text-[#718077]">{t('inbox.location')}</dt><dd className="font-semibold">{location || '—'}</dd></div>
          <div><dt className="text-[#718077]">{t('b.date')}</dt><dd className="font-semibold">{dateRange}</dd></div>
          <div><dt className="text-[#718077]">{t('inbox.time')}</dt><dd className="font-semibold">{booking?.job_start ? fmt.time(booking.job_start) : (requestedTime ?? '—')}</dd></div>
        </dl>
      )}

      {r.missing_fields.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <StatusTag wrap tone="amber" label={`${t('inbox.missing')}: ${r.missing_fields.map((field) => e('field', field)).join(', ')}`} />
        </div>
      )}
      {r.notes && <section className="rounded-xl border border-[#D6E9DC] bg-[#F0F7F2] p-4">
        <h3 className="text-[13px] font-semibold text-[#17452C]">{t('inbox.notes')}</h3>
        <p className="mt-1 whitespace-pre-wrap text-sm">{r.notes}</p>
      </section>}
      {(r.media_key || r.transcript) && <section className="space-y-2 rounded-xl border border-[#E2E7E1] p-4">
        <h3 className="flex items-center gap-2 text-[13px] font-semibold"><Mic className="h-4 w-4 text-[#166534]" />{t('inbox.transcript')}</h3>
        {media.data?.url && <audio controls preload="none" src={media.data.url} className="h-10 w-full max-w-md" />}
        {r.transcript && <p className="whitespace-pre-wrap text-sm leading-relaxed">{r.transcript}</p>}
      </section>}

      {open && !editing && (
        <div className="flex flex-wrap items-center gap-2">
          {onShowSlots && <Button size="sm" onClick={onShowSlots}>{t('slots.find')}</Button>}
          <Button size="sm" onClick={() => setEditing(true)}><Pencil className="w-3.5 h-3.5" /> {t('inbox.edit')}</Button>
          {r.state === 'needs_review' && (
            <Button size="sm" disabled={patch.isPending} onClick={() => patch.mutate({ path: { request_id: r.id }, body: { mark_verified: true } }, { onError: toast.error })}>
              <Check className="w-3.5 h-3.5" /> {t('inbox.verify')}
            </Button>
          )}
          <Button size="sm" onClick={() => setDialog('ask')}><MessageSquare className="w-3.5 h-3.5" /> {t('inbox.ask')}</Button>
          <Button size="sm" onClick={() => setDialog('merge')}><Copy className="w-3.5 h-3.5" /> {t('inbox.merge')}</Button>
          <Button size="sm" variant="danger" onClick={() => setDialog('reject')}><X className="w-3.5 h-3.5" /> {t('inbox.reject')}</Button>
        </div>
      )}

      <ActionDialog r={r} kind={dialog} onClose={() => setDialog(null)} />
    </>
  );
}

function EditForm({ r, onClose }: { r: S<'RequestOut'>; onClose: () => void }) {
  const { t, e, pick } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const services = useServices();
  const enums = useEnums();
  const villages = useApi('/api/v1/villages');
  const patch = useApiMutation('patch', '/api/v1/requests/{request_id}', INV);
  const [f, setF] = useState({
    field_id: r.field_id ?? '',
    service_code: r.service_code ?? '',
    village_id: r.village?.id ?? '',
    crop: r.crop ?? '',
    area_value: r.area_value ?? '',
    area_unit: r.area_unit ?? '',
    preferred_from: r.preferred_from ?? '',
    preferred_to: r.preferred_to ?? '',
    notes: r.notes ?? '',
  });
  const set = (k: keyof typeof f) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: ev.target.value });
  const save = () =>
    patch.mutate(
      {
        path: { request_id: r.id },
        body: {
          field_id: f.field_id || null,
          service_code: (f.service_code || null) as S<'ServiceCode'> | null,
          village_id: f.village_id || null,
          crop: f.crop || null,
          area_value: f.area_value || null,
          area_unit: (f.area_unit || null) as S<'LandUnit'> | null,
          preferred_from: f.preferred_from || null,
          preferred_to: f.preferred_to || null,
          notes: f.notes || null,
        },
      },
      { onSuccess: () => { toast.push(t('common.saved'), 'success'); onClose(); }, onError: toast.error },
    );
  return (
    <div className="border border-[#E2E7E1] rounded-xl p-4 grid grid-cols-2 gap-3 text-[13px]">
      {r.suggested_fields.length > 0 && (
        <div className="col-span-2">
          <Label>{t('inbox.field.field')}</Label>
          <Select value={f.field_id} onChange={set('field_id')}>
            <option value="">—</option>
            {r.suggested_fields.map((s) => (
              <option key={s.id} value={s.id}>{s.label} · {fmt.num(s.raw_area)} {e('land_unit', s.raw_unit)} · {fmt.acres(s.acres)}</option>
            ))}
          </Select>
        </div>
      )}
      <div>
        <Label>{t('inbox.field.service')}</Label>
        <Select value={f.service_code} onChange={set('service_code')}>
          <option value="">—</option>
          {services.items.map((s) => <option key={s.code} value={s.code}>{pick(s.name, s.name_hi)}</option>)}
        </Select>
      </div>
      <div>
        <Label>{t('inbox.field.village')}</Label>
        <Select value={f.village_id} onChange={set('village_id')}>
          <option value="">—</option>
          {(villages.data?.items ?? []).map((v) => <option key={v.id} value={v.id}>{pick(v.name, v.name_hi)}</option>)}
        </Select>
      </div>
      <div className="col-span-2"><Label>{t('inbox.field.crop')}</Label><Input value={f.crop} onChange={set('crop')} /></div>
      <div><Label>{t('inbox.field.area')}</Label><Input type="number" min="0" step="any" value={f.area_value} onChange={set('area_value')} /></div>
      <div>
        <Label>&nbsp;</Label>
        <Select value={f.area_unit} onChange={set('area_unit')}>
          <option value="">—</option>
          {(enums.data?.land_units ?? []).map((u) => <option key={u} value={u}>{e('land_unit', u)}</option>)}
        </Select>
      </div>
      <div><Label>{t('inbox.field.preferred')}</Label><Input type="date" value={f.preferred_from} onChange={set('preferred_from')} /></div>
      <div><Label>&nbsp;</Label><Input type="date" value={f.preferred_to} onChange={set('preferred_to')} /></div>
      <div className="col-span-2"><Label>{t('inbox.field.notes')}</Label><Textarea rows={2} value={f.notes} onChange={set('notes')} /></div>
      <div className="col-span-2 flex justify-end gap-2">
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="primary" disabled={patch.isPending} onClick={save}>{t('common.save')}</Button>
      </div>
    </div>
  );
}

function ActionDialog({ r, kind, onClose }: { r: S<'RequestOut'>; kind: null | 'reject' | 'merge' | 'ask'; onClose: () => void }) {
  const { t, e } = useI18n();
  const toast = useToast();
  const [text, setText] = useState('');
  const [allowed, setAllowed] = useState<string[] | null>(null);
  const reject = useApiMutation('post', '/api/v1/requests/{request_id}/reject', INV);
  const merge = useApiMutation('post', '/api/v1/requests/{request_id}/merge', INV);
  const ask = useApiMutation('post', '/api/v1/requests/{request_id}/ask-farmer', INV);
  useEffect(() => { setText(kind === 'merge' ? r.duplicate_of_id ?? '' : ''); setAllowed(null); }, [kind, r.id, r.duplicate_of_id]);
  if (!kind) return null;

  const askOptions = allowed ?? [...new Set([...r.missing_fields, ...Object.keys(r.confidence ?? {})])];
  const done = { onSuccess: () => { toast.push(t('common.saved'), 'success'); onClose(); } };
  const submit = () => {
    const path = { request_id: r.id };
    if (kind === 'reject') reject.mutate({ path, body: { reason: text } }, { ...done, onError: toast.error });
    if (kind === 'merge') merge.mutate({ path, body: { into_request_id: text } }, { ...done, onError: toast.error });
    if (kind === 'ask') {
      ask.mutate({ path, body: { field: text } }, {
        ...done,
        onError: (err) => {
          const a = err instanceof ApiError ? (err.details as { allowed?: string[] } | null)?.allowed : null;
          if (a?.length) { setAllowed(a); setText(''); }
          toast.error(err);
        },
      });
    }
  };
  const title = kind === 'reject' ? t('inbox.reject') : kind === 'merge' ? t('inbox.merge') : t('inbox.ask');
  return (
    <Modal open title={`${title} · ${r.ref}`} onClose={onClose}>
      <div className="space-y-4">
        {kind === 'ask' ? (
          <div>
            <Label>{t('inbox.askWhich')}</Label>
            <Select value={text} onChange={(ev) => setText(ev.target.value)}>
              <option value="">—</option>
              {askOptions.map((k) => <option key={k} value={k}>{e('field', k)}</option>)}
            </Select>
          </div>
        ) : (
          <div>
            <Label>{kind === 'reject' ? t('inbox.rejectReason') : t('inbox.mergeInto')}</Label>
            <Input value={text} onChange={(ev) => setText(ev.target.value)} />
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant={kind === 'reject' ? 'danger' : 'primary'} disabled={!text} onClick={submit}>{title}</Button>
        </div>
      </div>
    </Modal>
  );
}

function UnhandledPanel({ item }: { item: Item | undefined }) {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const phone = item?.phone ?? '';
  const thread = useApi('/api/v1/chats/{phone}', { path: { phone } }, { enabled: !!phone });
  const message = thread.data?.items.find((entry) => entry.id === item?.event_id);
  if (!item) return <section className="xl:col-span-9 bg-white border border-[#E2E7E1] rounded-xl p-10 text-center text-[13px] text-[#718077]">{t('inbox.select')}</section>;
  return (
    <section className="xl:col-span-9 bg-white border border-[#E2E7E1] rounded-xl p-5 space-y-4 max-w-2xl">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[17px] font-semibold text-[#141E19]">{e('source', item.source)}</h2>
        {item.phone && <a href={`/chats?phone=${encodeURIComponent(item.phone)}`} className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#D6E9DC] text-[12.5px] font-medium text-[#166534] hover:bg-[#F0F7F2]"><MessageSquare className="w-3.5 h-3.5" />{t('chats.open')}</a>}
      </div>
      <dl className="grid grid-cols-3 gap-2 text-[13px]">
        <dt className="text-[#718077]">{t('inbox.location')}</dt><dd className="col-span-2">{item.village_name ?? '—'}</dd>
        <dt className="text-[#718077]">{t('queue.received')}</dt><dd className="col-span-2">{fmt.date(item.received_at)} · {fmt.time(item.received_at)}</dd>
      </dl>
      {message?.media_url && <audio controls preload="none" src={message.media_url} className="h-10 w-full max-w-md" />}
      {(message?.transcript || message?.text) && <p className="whitespace-pre-wrap text-sm">{message.transcript || message.text}</p>}
    </section>
  );
}

function CallbackPanel({ cb }: { cb: S<'CallbackOut'> | undefined }) {
  const { t, e, pick } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const [outcome, setOutcome] = useState('');
  const m = useApiMutation('patch', '/api/v1/callbacks/{callback_id}', INV);
  if (!cb) return <section className="xl:col-span-9 bg-white border border-[#E2E7E1] rounded-xl p-10 text-center text-[13px] text-[#718077]">{t('common.loading')}</section>;
  return (
    <section className="xl:col-span-9 bg-white border border-[#E2E7E1] rounded-xl p-5 space-y-4 max-w-2xl">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[17px] font-semibold text-[#141E19]">{e('callback_reason', cb.reason)} · {cb.farmer?.name ?? cb.phone}</h2>
        <a href={`/chats?phone=${encodeURIComponent(cb.phone)}`} className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#D6E9DC] text-[12.5px] font-medium text-[#166534] hover:bg-[#F0F7F2]"><MessageSquare className="w-3.5 h-3.5" />{t('chats.open')}</a>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-[13px]">
        <dt className="text-[#718077]">{t('inbox.phone')}</dt><dd className="col-span-2 font-mono"><a href={`tel:${cb.phone}`} className="text-[#163F2E] underline">{cb.phone}</a></dd>
        {cb.farmer?.village && (<><dt className="text-[#718077]">{t('inbox.field.village')}</dt><dd className="col-span-2">{pick(cb.farmer.village.name, cb.farmer.village.name_hi)}</dd></>)}
        <dt className="text-[#718077]">{t('queue.received')}</dt><dd className="col-span-2">{fmt.dateTime(cb.created_at)} · {fmt.age(cb.age_seconds)}</dd>
        {cb.outcome && (<><dt className="text-[#718077]">{t('inbox.outcome')}</dt><dd className="col-span-2">{cb.outcome}</dd></>)}
      </dl>
      {!cb.done_at && (
        <div className="space-y-2">
          <Label>{t('inbox.outcome')}</Label>
          <Textarea rows={2} value={outcome} onChange={(ev) => setOutcome(ev.target.value)} />
          <Button variant="primary" disabled={m.isPending} onClick={() => m.mutate({ path: { callback_id: cb.id }, body: { done: true, outcome: outcome || null } }, { onError: toast.error, onSuccess: () => toast.push(t('common.saved'), 'success') })}>
            <PhoneCall className="w-3.5 h-3.5" /> {t('inbox.callbackDone')}
          </Button>
        </div>
      )}
    </section>
  );
}

function SimulateMissedCall({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [phone, setPhone] = useState('');
  const m = useApiMutation('post', '/api/v1/intake/simulate-missed-call', INV);
  return (
    <Modal open={open} title={t('inbox.simulateMissed')} onClose={onClose}>
      <div className="space-y-4">
        <div><Label>{t('inbox.phone')}</Label><Input value={phone} onChange={(ev) => setPhone(ev.target.value)} inputMode="tel" /></div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" disabled={!phone || m.isPending} onClick={() => m.mutate({ body: { phone } }, { onSuccess: () => { toast.push(t('common.saved'), 'success'); onClose(); }, onError: toast.error })}>
            {t('inbox.simulateMissed')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
