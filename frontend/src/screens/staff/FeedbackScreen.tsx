import { useState } from 'react';
import { Link } from 'react-router';
import { MessageCircle, Mic, PhoneCall, Star } from 'lucide-react';
import type { S } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { Field, FarmerPicker, Tabs, usePaged, useVillages } from '../../components/data';
import { Input, QueryState, Select, Textarea, useToast } from '../../components/kit';
import { Button, Drawer, EmptyState, KpiCard, PageHeader, Panel, StatusTag, type Tone } from '../../components/ui';
import { useI18n } from '../../i18n';
import type { DictKey } from '../../i18n/dict';
import { useFmt } from '../../lib/format';

type Tab = 'responses' | 'insights' | 'add';
type Range = 'today' | 'week' | 'season' | 'custom';
type Item = S<'FeedbackOut'>;
const TAGS = ['price', 'quality', 'delay', 'operator', 'availability', 'payment', 'communication', 'other'] as const;
const SENTIMENTS = ['positive', 'neutral', 'negative'] as const;
const CHANNELS = ['whatsapp_text', 'whatsapp_voice', 'call', 'walk_in'] as const;
const SENT_TONE: Record<string, Tone> = { positive: 'emerald', neutral: 'slate', negative: 'red' };
const SEV_TONE: Record<string, Tone> = { high: 'red', medium: 'amber', low: 'blue' };
const key = (p: string, v: string) => `fb.${p}.${v}` as DictKey;

export function FeedbackScreen() {
  const { t } = useI18n();
  const fmt = useFmt();
  const [tab, setTab] = useState<Tab>('responses');
  const [range, setRange] = useState<Range>('season');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [adding, setAdding] = useState(false);
  const custom = range === 'custom' && from && to;
  const ins = useApi('/api/v1/feedback/insights', { query: { range: custom ? 'custom' : range === 'custom' ? 'season' : range, from: custom ? from : undefined, to: custom ? to : undefined } });
  const tot = ins.data?.totals;
  const negShare = tot && tot.received > 0 ? tot.negative / tot.received : null;
  return (
    <div>
      <PageHeader title={t('fb.title')} subtitle={t('fb.sub')}
        actions={<Button variant="primary" size="sm" onClick={() => setAdding(true)}><PhoneCall className="w-3.5 h-3.5" />{t('fb.add')}</Button>} />
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {(['today', 'week', 'season', 'custom'] as const).map((r) => (
          <Button key={r} size="sm" variant={range === r ? 'primary' : 'secondary'} onClick={() => setRange(r)}>{t(key('range', r))}</Button>
        ))}
        {range === 'custom' && (
          <>
            <Input type="date" aria-label={t('fb.from')} value={from} onChange={(e) => setFrom(e.target.value)} className="!w-auto" />
            <Input type="date" aria-label={t('fb.to')} value={to} onChange={(e) => setTo(e.target.value)} className="!w-auto" />
          </>
        )}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <KpiCard label={t('fb.kpi.received')} value={tot ? fmt.num(tot.received) : '–'} />
        <KpiCard label={t('fb.kpi.rate')} value={tot ? fmt.pct(tot.response_rate) : '–'} sub={tot ? t('fb.kpi.requested', { n: tot.requested }) : undefined}
          tone={tot?.response_rate != null && tot.requested >= 3 && tot.response_rate < 0.4 ? 'amber' : 'slate'} />
        <KpiCard label={t('fb.kpi.avg')} value={tot?.avg_rating != null ? `${fmt.num(tot.avg_rating)} / 5` : '–'}
          tone={tot?.avg_rating != null && tot.avg_rating < 3 ? 'red' : 'emerald'} />
        <KpiCard label={t('fb.kpi.neg')} value={fmt.pct(negShare)} tone={negShare != null && negShare >= 0.3 ? 'red' : 'slate'} />
      </div>
      <Panel noPadding>
        <div className="p-4">
          <Tabs value={tab} onChange={setTab} tabs={[
            { key: 'responses', label: t('fb.tab.responses') }, { key: 'insights', label: t('fb.tab.insights') }, { key: 'add', label: t('fb.tab.add') }]} />
          {tab === 'responses' && <Responses />}
          {tab === 'insights' && <QueryState q={ins}>{ins.data && <Insights d={ins.data} />}</QueryState>}
          {tab === 'add' && <AddForm onDone={() => setTab('responses')} />}
        </div>
      </Panel>
      <Drawer open={adding} title={t('fb.add')} onClose={() => setAdding(false)}>
        <AddForm onDone={() => setAdding(false)} />
      </Drawer>
    </div>
  );
}

function Stars({ n }: { n?: number | null }) {
  const { t } = useI18n();
  if (!n) return <span className="text-[12px] text-[#9CA3AF]">{t('fb.noRating')}</span>;
  return (
    <span className="inline-flex" aria-label={t('fb.star', { n })}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} className={`w-3.5 h-3.5 ${i <= n ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-[#D1D5DB]'}`} />)}
    </span>
  );
}

function Responses() {
  const { t, pick } = useI18n();
  const villages = useVillages();
  const [f, setF] = useState({ q: '', sentiment: '', channel: '', service_code: '', village_id: '', rating: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const query = Object.fromEntries(Object.entries(f).filter(([, v]) => v).map(([k, v]) => [k, k === 'rating' ? Number(v) : v]));
  const list = usePaged('/api/v1/feedback', query, 30);
  const services = useApi('/api/v1/services');
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-2">
        <div className="col-span-2"><Input placeholder={t('fb.search')} value={f.q} onChange={set('q')} /></div>
        <Select aria-label={t('fb.f.sentiment')} value={f.sentiment} onChange={set('sentiment')}>
          <option value="">{t('fb.f.sentiment')}: {t('fb.f.all')}</option>
          {SENTIMENTS.map((s) => <option key={s} value={s}>{t(key('sentiment', s))}</option>)}
        </Select>
        <Select aria-label={t('fb.f.channel')} value={f.channel} onChange={set('channel')}>
          <option value="">{t('fb.f.channel')}: {t('fb.f.all')}</option>
          {CHANNELS.map((c) => <option key={c} value={c}>{t(key('ch', c))}</option>)}
        </Select>
        <Select aria-label={t('fb.f.service')} value={f.service_code} onChange={set('service_code')}>
          <option value="">{t('fb.f.service')}: {t('fb.f.all')}</option>
          {(services.data?.items ?? []).map((s) => <option key={s.code} value={s.code}>{pick(s.name, s.name_hi)}</option>)}
        </Select>
        <Select aria-label={t('fb.f.village')} value={f.village_id} onChange={set('village_id')}>
          <option value="">{t('fb.f.village')}: {t('fb.f.all')}</option>
          {villages.map((v) => <option key={v.id} value={v.id}>{pick(v.name, v.name_hi)}</option>)}
        </Select>
        <Select aria-label={t('fb.f.rating')} value={f.rating} onChange={set('rating')}>
          <option value="">{t('fb.f.rating')}: {t('fb.f.all')}</option>
          {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}
        </Select>
      </div>
      <QueryState q={list}>
        {list.items.length === 0 ? <EmptyState title={t('fb.empty')} description={t('fb.empty.sub')} compact /> : (
          <div className="divide-y divide-[#F3F4F6]">
            {list.items.map((r) => <Row key={r.id} r={r} />)}
          </div>
        )}
        {list.hasNextPage && <div className="p-3 text-center"><Button size="sm" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{t('common.more')}</Button></div>}
      </QueryState>
    </div>
  );
}

function Row({ r }: { r: Item }) {
  const { t } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const again = useApiMutation('post', '/api/v1/feedback/request', ['/api/v1/feedback']);
  const said = r.transcript ?? r.text;
  const ChIcon = r.channel === 'whatsapp_voice' ? Mic : r.channel === 'whatsapp_text' ? MessageCircle : PhoneCall;
  return (
    <div className="py-3 space-y-1.5">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="font-medium text-[#111827]">{r.farmer_name ?? r.phone ?? '–'}</span>
        {r.village_name && <span className="text-[#6B7280]">· {r.village_name}</span>}
        {r.service_name && <span className="text-[#6B7280]">· {r.service_name}</span>}
        {r.booking_ref && <span className="text-[#6B7280]">· {r.booking_ref}</span>}
        <span className="ml-auto text-[12px] text-[#6B7280]">{fmt.dateTime(r.received_at ?? r.requested_at ?? r.created_at)}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Stars n={r.rating} />
        {r.state === 'requested'
          ? <StatusTag label={t('fb.f.pending')} tone="amber" />
          : r.sentiment && <StatusTag label={t(key('sentiment', r.sentiment))} tone={SENT_TONE[r.sentiment]} />}
        {r.channel && <span className="inline-flex items-center gap-1 text-[12px] text-[#6B7280]"><ChIcon className="w-3.5 h-3.5" />{t(key('ch', r.channel))}</span>}
        <StatusTag label={t(key('origin', r.origin))} />
        {r.tags.map((g) => <StatusTag key={g} label={t(key('tag', g))} tone="blue" />)}
      </div>
      {r.summary && <p className="text-[13px] text-[#374151]">{r.summary}</p>}
      {r.audio_url && <audio controls preload="none" src={r.audio_url} className="h-8 w-full max-w-sm" />}
      <div className="flex flex-wrap items-center gap-3 text-[12px]">
        {said && <button type="button" className="text-[#17452C] font-medium cursor-pointer" onClick={() => setOpen(!open)}>{open ? t('fb.hideTx') : t('fb.showTx')}</button>}
        {r.phone && <Link className="text-[#17452C] font-medium" to={`/chats?phone=${encodeURIComponent(r.phone)}`}>{t('fb.chat')}</Link>}
        {r.state === 'requested' && r.booking_id && (
          <button type="button" className="text-[#17452C] font-medium cursor-pointer disabled:opacity-50" disabled={again.isPending}
            onClick={() => again.mutate({ body: { booking_id: r.booking_id! } }, { onSuccess: () => toast.push(t('fb.resent'), 'success'), onError: toast.error })}>{t('fb.resend')}</button>
        )}
      </div>
      {open && said && <p className="text-[13px] bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg p-3 whitespace-pre-wrap">{said}</p>}
    </div>
  );
}

function Bar({ label, sub, value, max, tone = '#17452C', right }: { label: string; sub?: string; value: number; max: number; tone?: string; right?: string }) {
  return (
    <div className="space-y-0.5">
      <div className="flex justify-between gap-2 text-[12px]"><span className="text-[#111827] truncate">{label}{sub && <span className="text-[#6B7280]"> · {sub}</span>}</span><span className="tabular-nums text-[#4B5563] shrink-0">{right}</span></div>
      <div className="h-2 rounded bg-[#F3F4F6]"><div className="h-2 rounded" style={{ width: `${max > 0 ? Math.max(2, (value / max) * 100) : 0}%`, background: tone }} /></div>
    </div>
  );
}

function Insights({ d }: { d: S<'InsightsOut'> }) {
  const { t } = useI18n();
  const fmt = useFmt();
  const maxRev = Math.max(0, ...d.by_service.map((s) => s.revenue_paise));
  const maxVil = Math.max(0, ...d.by_village.map((s) => s.bookings));
  const maxTag = Math.max(0, ...d.tag_counts.map((x) => x.count));
  const maxCh = Math.max(0, ...d.channels.map((x) => x.count));
  const none = <p className="text-[13px] text-[#6B7280] py-2">{t('fb.noData')}</p>;
  return (
    <div className="space-y-5">
      <section>
        <h3 className="text-[14px] font-semibold text-[#111827] mb-2">{t('fb.focus')}</h3>
        {d.focus_areas.length === 0 ? <p className="text-[13px] text-[#6B7280]">{t('fb.focus.none')}</p> : (
          <div className="grid md:grid-cols-2 gap-3">
            {d.focus_areas.map((f, i) => (
              <div key={i} className={`border rounded-lg p-3 ${f.severity === 'high' ? 'border-[#FECACA] bg-[#FEF2F2]' : 'border-[#E5E7EB] bg-white'}`}>
                <StatusTag label={t(key('sev', f.severity))} tone={SEV_TONE[f.severity] ?? 'slate'} />
                <p className="text-[14px] font-medium text-[#111827] mt-1.5">{f.title}</p>
                <p className="text-[12px] text-[#4B5563] mt-0.5">{f.detail}</p>
              </div>
            ))}
          </div>
        )}
      </section>
      <div className="grid lg:grid-cols-2 gap-5">
        <section className="space-y-2">
          <h3 className="text-[14px] font-semibold">{t('fb.chart.service')}</h3>
          {d.by_service.length === 0 ? none : d.by_service.map((s) => (
            <Bar key={s.key} label={s.name} sub={`${t('fb.bookings', { n: s.bookings })}`} value={s.revenue_paise} max={maxRev}
              tone={s.avg_rating != null && s.avg_rating < 3 ? '#B91C1C' : '#17452C'} right={`${fmt.money(s.revenue_paise)} · ${s.avg_rating != null ? `${fmt.num(s.avg_rating)} ★` : '–'}`} />
          ))}
        </section>
        <section className="space-y-2">
          <h3 className="text-[14px] font-semibold">{t('fb.chart.village')}</h3>
          {d.by_village.length === 0 ? none : d.by_village.map((v) => (
            <Bar key={v.key} label={v.name} sub={t('fb.answers', { n: v.feedback_count })} value={v.bookings} max={maxVil}
              tone={v.avg_rating != null && v.avg_rating < 3 ? '#B91C1C' : '#2563EB'} right={`${t('fb.bookings', { n: v.bookings })} · ${v.avg_rating != null ? `${fmt.num(v.avg_rating)} ★` : '–'}`} />
          ))}
        </section>
        <section className="space-y-2">
          <h3 className="text-[14px] font-semibold">{t('fb.chart.tags')}</h3>
          {d.tag_counts.length === 0 ? none : d.tag_counts.map((x) => <Bar key={x.tag} label={t(key('tag', x.tag))} value={x.count} max={maxTag} tone="#D97706" right={String(x.count)} />)}
        </section>
        <section className="space-y-2">
          <h3 className="text-[14px] font-semibold">{t('fb.chart.channels')}</h3>
          {d.channels.length === 0 ? none : d.channels.map((x) => <Bar key={x.channel} label={t(key('ch', x.channel))} value={x.count} max={maxCh} tone="#7C3AED" right={String(x.count)} />)}
        </section>
      </div>
      <section>
        <h3 className="text-[14px] font-semibold mb-2">{t('fb.chart.trend')}</h3>
        {d.weekly_trend.length === 0 ? none : (
          <div className="flex items-end gap-3 h-36 overflow-x-auto">
            {d.weekly_trend.map((w) => (
              <div key={w.week} className="flex flex-col items-center justify-end h-full min-w-[44px]">
                <span className="text-[11px] tabular-nums text-[#4B5563]">{w.avg_rating != null ? fmt.num(w.avg_rating) : '–'}</span>
                <div className="w-6 rounded-t bg-[#17452C]" style={{ height: `${((w.avg_rating ?? 0) / 5) * 100}px` }} title={t('fb.answers', { n: w.count })} />
                <span className="text-[10px] text-[#6B7280] mt-1">{w.week.slice(5)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function AddForm({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [farmer, setFarmer] = useState('');
  const [booking, setBooking] = useState('');
  const [channel, setChannel] = useState<'call' | 'walk_in'>('call');
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [when, setWhen] = useState('');
  const bookings = useApi('/api/v1/bookings', { query: { farmer_id: farmer, limit: 30 } }, { enabled: !!farmer });
  const save = useApiMutation('post', '/api/v1/feedback', ['/api/v1/feedback']);
  const submit = () => {
    if (!farmer) return toast.push(t('fb.form.pickFarmer'), 'error');
    save.mutate({ body: { farmer_id: farmer, booking_id: booking || undefined, channel, rating: rating || undefined, text: text.trim(), tags: tags.length ? tags : undefined,
      received_at: when ? new Date(when).toISOString() : undefined } }, {
      onSuccess: () => { toast.push(t('fb.form.saved'), 'success'); setFarmer(''); setBooking(''); setRating(0); setTags([]); setText(''); setWhen(''); onDone(); },
      onError: toast.error,
    });
  };
  return (
    <div className="space-y-3 max-w-lg">
      <Field label={t('fb.form.farmer')}><FarmerPicker value={farmer} onChange={(id) => { setFarmer(id); setBooking(''); }} /></Field>
      <Field label={t('fb.form.booking')}>
        <Select value={booking} onChange={(e) => setBooking(e.target.value)} disabled={!farmer}>
          <option value="">{t('fb.form.noBooking')}</option>
          {(bookings.data?.items ?? []).map((b) => <option key={b.id} value={b.id}>{b.ref} · {b.service_code}</option>)}
        </Select>
      </Field>
      <Field label={t('fb.form.channel')}>
        <Select value={channel} onChange={(e) => setChannel(e.target.value as 'call' | 'walk_in')}>
          <option value="call">{t('fb.ch.call')}</option><option value="walk_in">{t('fb.ch.walk_in')}</option>
        </Select>
      </Field>
      <div>
        <span className="block text-[12px] font-medium text-[#4B5563] mb-1">{t('fb.form.rating')}</span>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-label={t('fb.star', { n })} onClick={() => setRating(rating === n ? 0 : n)} className="cursor-pointer p-0.5">
              <Star className={`w-6 h-6 ${n <= rating ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-[#D1D5DB]'}`} />
            </button>
          ))}
        </div>
      </div>
      <div>
        <span className="block text-[12px] font-medium text-[#4B5563] mb-1">{t('fb.form.tags')}</span>
        <div className="flex flex-wrap gap-1.5">
          {TAGS.map((g) => (
            <button key={g} type="button" onClick={() => setTags(tags.includes(g) ? tags.filter((x) => x !== g) : [...tags, g])}
              className={`px-2.5 py-1 text-[12px] rounded-full border cursor-pointer ${tags.includes(g) ? 'bg-[#17452C] text-white border-[#17452C]' : 'bg-white text-[#4B5563] border-[#D1D5DB]'}`}>{t(key('tag', g))}</button>
          ))}
        </div>
      </div>
      <Field label={t('fb.form.text')}><Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      <Field label={t('fb.form.when')}><Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
      <Button variant="primary" disabled={!farmer || !text.trim() || save.isPending} onClick={submit}>{t('fb.form.save')}</Button>
    </div>
  );
}
