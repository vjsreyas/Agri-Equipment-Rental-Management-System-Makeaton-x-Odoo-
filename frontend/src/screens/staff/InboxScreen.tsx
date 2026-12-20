import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Copy, MessageSquare, Search, Mic, Pencil, PhoneCall, PhoneMissed, Check, X } from 'lucide-react';
import { api, ApiError, type S } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { ServiceName, useEnums, useServices } from '../../api/shared';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';
import { Button, Modal, StatusTag } from '../../components/ui';
import { Input, Label, QueryState, Select, Textarea, useToast } from '../../components/kit';
import { SlotPicker } from './SlotPicker';

type Item = S<'InboxItem'>;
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
  const [simOpen, setSimOpen] = useState(false);
  const [qRaw, setQRaw] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => { const h = window.setTimeout(() => setQ(qRaw.trim()), 300); return () => window.clearTimeout(h); }, [qRaw]);

  const query = useMemo(() => {
    const base = { order: 'newest', ...(q ? { q } : {}) };
    if (tab === 'needs_review' || tab === 'ready') return { ...base, state: tab };
    if (tab === 'urgent') return { ...base, urgent: true };
    return base;
  }, [tab, q]);

  const list = useInfiniteQuery({
    queryKey: ['/api/v1/inbox', null, query],
    queryFn: ({ pageParam, signal }) => api.get('/api/v1/inbox', { query: { ...query, cursor: pageParam ?? undefined, limit: 50 } as never, signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (p) => p.next_cursor ?? null,
    enabled: tab !== 'callbacks',
  });
  const callbacks = useApi('/api/v1/callbacks', { query: { open_only: true, limit: 100 } }, { enabled: tab === 'callbacks' || !!selCallback });

  const items: Item[] = list.data?.pages.flatMap((p) => p.items) ?? [];
  const select = (it: { kind: string; id: string }) => {
    const n = new URLSearchParams(sp);
    n.delete('request'); n.delete('callback'); n.delete('event');
    n.set(it.kind === 'callback' ? 'callback' : it.kind === 'unhandled' ? 'event' : 'request', it.id);
    setSp(n, { replace: true });
  };
  const setTab = (k: Tab) => setSp(k === 'all' ? {} : { tab: k }, { replace: true });

  useEffect(() => {
    if (!selRequest && !selCallback && !selEvent && tab !== 'callbacks') {
      const first = items.find((i) => i.kind === 'request');
      if (first) select(first);
    }
  }, [items.length, tab, q]); // eslint-disable-line react-hooks/exhaustive-deps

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
          <input value={qRaw} onChange={(ev) => setQRaw(ev.target.value)} placeholder={t('inbox.search')} aria-label={t('inbox.search')} className="flex-1 min-w-0 bg-transparent outline-none text-[13px]" />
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
              {items.map((it) => (
                <ListButton
                  key={`${it.kind}-${it.id}`}
                  active={(it.kind === 'callback' ? selCallback : it.kind === 'unhandled' ? selEvent : selRequest) === it.id}
                  onClick={() => select(it)}
                  icon={SOURCE_ICON[it.source] ?? DEFAULT_ICON}
                  title={[it.farmer_name ?? it.phone, it.village_name].filter(Boolean).join(' · ')}
                  line2={[it.ref, e('source', it.source), it.kind === 'request' ? e('request_state', it.state) : null].filter(Boolean).join(' · ')}
                  line3={[fmt.age(it.age_seconds), it.service_code ? <ServiceName key="s" code={it.service_code} /> : null]}
                  chatPhone={it.phone}
                  badges={
                    <>
                      {it.urgent && <StatusTag label={t('inbox.tab.urgent')} tone="red" />}
                      {it.duplicate && <StatusTag label={t('inbox.duplicate')} tone="amber" />}
                      {it.missing_fields.length > 0 && <StatusTag wrap label={`${t('inbox.missing')}: ${it.missing_fields.map((f) => e('field', f)).join(', ')}`} tone="amber" />}
                    </>
                  }
                />
              ))}
              {list.data && items.length === 0 && <div className="py-6 text-center text-[12.5px] text-[#718077]">{t('common.none')}</div>}
              {list.hasNextPage && (
                <Button size="sm" className="w-full" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{t('common.more')}</Button>
              )}
            </div>
          </QueryState>
        )}
      </section>

      {selCallback ? (
        <CallbackPanel cb={callbacks.data?.items.find((c) => c.id === selCallback)} />
      ) : selEvent ? (
        <UnhandledPanel item={items.find((i) => i.id === selEvent)} />
      ) : selRequest ? (
        <RequestPanels id={selRequest} />
      ) : (
        <section className="xl:col-span-9 bg-white border border-[#E2E7E1] rounded-xl p-10 text-center text-[13px] text-[#718077]">{t('inbox.select')}</section>
      )}

      <SimulateMissedCall open={simOpen} onClose={() => setSimOpen(false)} />
    </div>
  );
}

function ListButton({ active, onClick, icon, title, line2, line3, badges, chatPhone }: {
  chatPhone?: string | null;
  active: boolean; onClick: () => void; icon: { icon: React.ComponentType<{ className?: string }>; cls: string };
  title: React.ReactNode; line2: React.ReactNode; line3: React.ReactNode; badges?: React.ReactNode;
}) {
  const Icon = icon.icon;
  return (
    <div className="relative">
    {chatPhone && (
      <a href={`/chats?phone=${encodeURIComponent(chatPhone)}`} title="WhatsApp"
        className="absolute top-2.5 right-2.5 z-10 p-1.5 rounded-md text-[#166534] hover:bg-[#DCFCE7]"><MessageSquare className="w-4 h-4" /></a>
    )}
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${active ? 'bg-[#F0F7F2] border-[#163F2E]/50' : 'bg-white border-[#E2E7E1] hover:border-[#CBD4CA]'}`}
    >
      <div className="flex items-start gap-2.5">
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${icon.cls}`}><Icon className="w-4 h-4" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold text-[#141E19] truncate pr-7">{title}</div>
          <div className="text-[11.5px] text-[#4E5D55] mt-0.5 truncate">{line2}</div>
          <div className="text-[11.5px] text-[#718077] mt-0.5 truncate flex gap-1">{Array.isArray(line3) ? line3.filter(Boolean).map((x, i) => <span key={i}>{i > 0 && '· '}{x}</span>) : line3}</div>
          {badges && <div className="flex flex-wrap gap-1 mt-1.5">{badges}</div>}

        </div>
      </div>
    </button>
    </div>
  );
}

function RequestPanels({ id }: { id: string }) {
  const req = useApi('/api/v1/requests/{request_id}', { path: { request_id: id } });
  return (
    <>
      <section className="xl:col-span-5 min-w-0 bg-white border border-[#E2E7E1] rounded-xl p-5 flex flex-col gap-4">
        <QueryState q={req}>{req.data && <RequestDetail r={req.data} />}</QueryState>
      </section>
      <div className="xl:col-span-4 min-w-0 xl:sticky xl:top-[68px]">{req.data && <SlotPicker request={req.data} onDone={() => req.refetch()} />}</div>
    </>
  );
}

function Conf({ v }: { v: number | undefined }) {
  const { t } = useI18n();
  const fmt = useFmt();
  const settings = useApi('/api/v1/settings', {}, { staleTime: 300_000 });
  if (v == null) return null;
  const th = settings.data?.confidence_threshold;
  const low = th != null && v < th;
  return <span className={`ml-2 text-[11px] font-mono ${low ? 'text-[#B45309]' : 'text-[#166534]'}`} title={t('inbox.confidence')}>{fmt.pct(v)}</span>;
}

function RequestDetail({ r }: { r: S<'RequestOut'> }) {
  const { t, e, pick } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<null | 'reject' | 'merge' | 'ask'>(null);
  const patch = useApiMutation('patch', '/api/v1/requests/{request_id}', INV);
  const media = useApi('/api/v1/media/url', { query: { key: r.media_key ?? '' } }, { enabled: !!r.media_key, staleTime: 240_000 });
  const conf = r.confidence ?? {};
  const field = r.suggested_fields.find((f) => f.id === r.field_id);
  const open = r.state === 'needs_review' || r.state === 'ready' || r.state === 'clarification_requested';

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold text-[#141E19]">{t('inbox.request', { v: r.ref })}</h2>
        <StatusTag label={e('request_state', r.state)} tone={r.state === 'ready' ? 'emerald' : r.state === 'needs_review' ? 'amber' : 'slate'} />
      </div>
      <div className="text-[12px] text-[#718077] -mt-2">{e('source', r.source)} · {fmt.dateTime(r.received_at)}</div>

      {(r.media_key || r.transcript) && (
        <div className="border border-[#E2E7E1] rounded-xl p-4 space-y-3 bg-[#FAFBF9]">
          <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#141E19]"><Mic className="w-4 h-4 text-[#166534]" />{t('inbox.voice')}</div>
          {media.data?.url && <audio controls src={media.data.url} className="w-full" />}
          {r.transcript && (
            <div className="bg-white border border-[#E2E7E1] rounded-lg px-3.5 py-2.5">
              <div className="text-[11px] text-[#718077] mb-1">{t('inbox.transcript')}</div>
              <div className="text-[14px] text-[#141E19] leading-relaxed">{r.transcript}</div>
            </div>
          )}
        </div>
      )}

      {editing ? (
        <EditForm r={r} onClose={() => setEditing(false)} />
      ) : (
        <div className="border border-[#E2E7E1] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
            <span className="text-[#718077]">{t('inbox.from')}: <b className="text-[#141E19]">{r.farmer?.name ?? r.phone}</b>
              {[r.farmer?.phone ?? r.phone, pick(r.village?.name ?? r.farmer?.village?.name, r.village?.name_hi ?? r.farmer?.village?.name_hi)].filter(Boolean).map((x) => ` · ${x}`)}</span>
            <a href={`/chats?phone=${encodeURIComponent(r.farmer?.phone ?? r.phone ?? "")}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#D6E9DC] text-[#166534] font-medium hover:bg-[#F0F7F2]"><MessageSquare className="w-3.5 h-3.5" />{t('chats.open')}</a>
          </div>
          <div className="bg-[#F0F7F2] border border-[#D6E9DC] rounded-lg px-3.5 py-3">
            <div className="text-[11px] text-[#4E5D55] mb-1">{t('inbox.notes')}</div>
            <div className="text-[14px] text-[#141E19] leading-relaxed">{r.notes || '—'}</div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
            <span><span className="text-[#718077]">{t('inbox.product')}: </span><b><ServiceName code={r.service_code} /></b><Conf v={conf.service} /></span>
            {r.preferred_from && <span><span className="text-[#718077]">{t('inbox.field.preferred')}: </span><b>{fmt.date(r.preferred_from)}{r.preferred_to && r.preferred_to !== r.preferred_from ? ` – ${fmt.date(r.preferred_to)}` : ''}</b></span>}
            {r.acres && <span><span className="text-[#718077]">{t('inbox.field.area')}: </span><b>{r.area_value ? `${fmt.num(r.area_value)} ${e('land_unit', r.area_unit)} · ` : field ? `${field.label} · ` : ''}{fmt.acres(r.acres)}</b></span>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {r.missing_fields.length > 0 && <StatusTag wrap tone="amber" label={`${t('inbox.missing')}: ${r.missing_fields.map((f) => e('field', f)).join(', ')}`} />}
            {r.duplicate_of_id && <StatusTag tone="amber" label={t('inbox.duplicate')} />}
            {r.reject_reason && <StatusTag tone="red" label={r.reject_reason} />}
          </div>
        </div>
      )}

      {open && !editing && (
        <div className="flex flex-wrap items-center gap-2">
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
  if (!item) return <section className="xl:col-span-9 bg-white border border-[#E2E7E1] rounded-xl p-10 text-center text-[13px] text-[#718077]">{t('inbox.select')}</section>;
  return (
    <section className="xl:col-span-9 bg-white border border-[#E2E7E1] rounded-xl p-5 space-y-4 max-w-2xl">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[17px] font-semibold text-[#141E19]">{e('source', item.source)} · {item.farmer_name ?? item.phone}</h2>
        {item.phone && <a href={`/chats?phone=${encodeURIComponent(item.phone)}`} className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#D6E9DC] text-[12.5px] font-medium text-[#166534] hover:bg-[#F0F7F2]"><MessageSquare className="w-3.5 h-3.5" />{t('chats.open')}</a>}
      </div>
      <dl className="grid grid-cols-3 gap-2 text-[13px]">
        <dt className="text-[#718077]">{t('inbox.phone')}</dt><dd className="col-span-2 font-mono">{item.phone}</dd>
        <dt className="text-[#718077]">{t('queue.received')}</dt><dd className="col-span-2">{fmt.dateTime(item.received_at)} · {fmt.age(item.age_seconds)}</dd>
      </dl>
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
