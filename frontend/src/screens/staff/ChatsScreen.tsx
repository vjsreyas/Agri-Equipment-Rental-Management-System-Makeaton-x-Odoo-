import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { FileText, Mic, PhoneMissed, Search, Send } from 'lucide-react';
import { useApi, useApiMutation } from '../../api/hooks';
import { QueryState, useToast } from '../../components/kit';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';


export function ChatsScreen() {
  const { t } = useI18n();
  const fmt = useFmt();
  const [sp, setSp] = useSearchParams();
  const phone = sp.get('phone');
  const [q, setQ] = useState('');
  const [showText, setShowText] = useState(() => localStorage.getItem('dharti.transcripts') !== '0');
  useEffect(() => { localStorage.setItem('dharti.transcripts', showText ? '1' : '0'); }, [showText]);
  const threads = useApi('/api/v1/chats', { query: { q: q || undefined, limit: 200 } }, { refetchInterval: 15_000 });
  useEffect(() => { const first = threads.data?.items[0]; if (!phone && first && window.matchMedia('(min-width: 1024px)').matches) setSp({ phone: first.phone }, { replace: true }); }, [phone, threads.data?.items[0]?.phone]); // eslint-disable-line react-hooks/exhaustive-deps
  const thread = useApi('/api/v1/chats/{phone}', { path: { phone: phone ?? '' } }, { enabled: !!phone, refetchInterval: 10_000 });
  const toast = useToast();
  const [draft, setDraft] = useState('');
  const send = useApiMutation('post', '/api/v1/chats/{phone}/messages', ['/api/v1/chats']);
  const submit = () => {
    const text = draft.trim();
    if (!text || !phone) return;
    send.mutate({ path: { phone }, body: { text } }, { onSuccess: () => { setDraft(''); thread.refetch(); }, onError: toast.error });
  };
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [thread.data?.items.length, phone]);
  const sel = threads.data?.items.find((x) => x.phone === phone);
  const items = thread.data?.items ?? [];
  const hasVoice = items.some((m) => m.kind === 'whatsapp_voice');
  const reqRefs = [...new Set(items.map((m) => m.request_ref).filter((x): x is string => !!x))];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:h-[calc(100vh-112px)]">
      <section className="lg:col-span-4 xl:col-span-3 bg-white border border-[#E2E7E1] rounded-xl flex flex-col min-h-0">
        <div className="p-3 border-b border-[#E2E7E1]">
          <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-[#E2E7E1] bg-[#FAFBF9]">
            <Search className="w-3.5 h-3.5 text-[#718077]" />
            <input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder={t('chats.search')} className="flex-1 bg-transparent outline-none text-[13px]" />
          </label>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          <QueryState q={threads}>
            {(threads.data?.items ?? []).map((th) => (
              <button key={th.phone} type="button" onClick={() => setSp({ phone: th.phone }, { replace: true })}
                className={`w-full text-left px-3.5 py-3 border-b border-[#F0F3EF] transition-colors ${th.phone === phone ? 'bg-[#F0F7F2]' : 'hover:bg-[#FAFBF9]'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[#141E19] truncate">{th.farmer_name ?? th.phone}</span>
                  <span className="text-[11px] text-[#718077] shrink-0">{fmt.time(th.last_at)}</span>
                </div>
                <div className="text-[12px] text-[#4E5D55] truncate mt-0.5">{th.last_direction === 'out' ? '✓ ' : ''}{th.last_text ?? ''}</div>
              </button>
            ))}
            {threads.data?.items.length === 0 && <div className="p-6 text-center text-[12.5px] text-[#718077]">{t('chats.empty')}</div>}
          </QueryState>
        </div>
      </section>

      <section className="lg:col-span-8 xl:col-span-9 bg-white border border-[#E2E7E1] rounded-xl flex flex-col min-h-[520px] lg:min-h-0">
        {!phone ? (
          <div className="flex-1 flex items-center justify-center text-[13px] text-[#718077]">{t('chats.pick')}</div>
        ) : (
          <>
            <header className="px-4 py-3 border-b border-[#E2E7E1] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[14.5px] font-semibold text-[#141E19] truncate">{sel?.farmer_name ?? phone}</div>
                <div className="text-[12px] text-[#718077]">{phone}{sel ? ` · ${t('chats.messages', { n: sel.message_count })}` : ''}</div>
              </div>
              {hasVoice && <button type="button" onClick={() => setShowText((v) => !v)} aria-pressed={showText}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[12px] font-medium transition-colors ${showText ? 'bg-[#163F2E] text-white border-[#163F2E]' : 'bg-white text-[#163F2E] border-[#CBD4CA]'}`}>
                <FileText className="w-3.5 h-3.5" />{t('chats.transcripts')}
              </button>}
            </header>
            {sel?.farmer_id ? <ChatSummary farmerId={sel.farmer_id} reqRefs={reqRefs} lastAt={sel.last_at} /> : sel && (
              <div className="px-4 py-2 border-b border-[#E2E7E1] bg-[#FAFBF9] text-[12px] text-[#718077]">{t('chats.sum.unregistered')}</div>
            )}
            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-2 bg-[#EFEAE2]">
              <QueryState q={thread}>
                {(thread.data?.items ?? []).map((m) => {
                  const out = m.direction === 'out';
                  return (
                    <div key={m.id} className={`flex ${out ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[78%] rounded-lg px-3 py-2 shadow-sm text-[13.5px] leading-relaxed ${out ? 'bg-[#D9FDD3]' : 'bg-white'}`}>
                        {m.kind === 'whatsapp_voice' ? (
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#166534]"><Mic className="w-3.5 h-3.5" />{t('chats.voice')}</div>
                            {m.media_url && <audio controls preload="none" src={m.media_url} className="w-[260px] max-w-full h-9" />}
                            {showText && m.transcript && <div className="text-[13px] text-[#141E19] border-t border-[#EEF2ED] pt-1.5 whitespace-pre-wrap">{m.transcript}</div>}
                          </div>
                        ) : m.kind === 'missed_call' ? (
                          <div className="flex items-center gap-1.5 text-[#DC2626]"><PhoneMissed className="w-3.5 h-3.5" />{t('chats.missed')}</div>
                        ) : (
                          <div className="whitespace-pre-wrap text-[#141E19]">{m.text}</div>
                        )}
                        <div className="mt-1 flex items-center justify-end gap-2 text-[10.5px] text-[#667781]">
                          {m.request_ref && <span className="font-mono">{t('chats.request', { v: m.request_ref })}</span>}
                          <span>{fmt.dateTime(m.at)}</span>
                          {out && <span>{m.state === 'sent' ? '✓✓' : m.state === 'failed' ? '!' : '✓'}</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={end} />
              </QueryState>
            </div>
            <form className="p-3 border-t border-[#E2E7E1] flex items-end gap-2" onSubmit={(ev) => { ev.preventDefault(); submit(); }}>
              <textarea value={draft} rows={1} maxLength={1000} placeholder={t('chats.type')} onChange={(ev) => setDraft(ev.target.value)}
                onKeyDown={(ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); submit(); } }}
                className="flex-1 resize-none max-h-32 px-3 py-2 rounded-lg border border-[#E2E7E1] text-[13.5px] outline-none focus:border-[#163F2E]" />
              <button type="submit" disabled={!draft.trim() || send.isPending}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#163F2E] text-white text-[13px] font-medium disabled:opacity-50"><Send className="w-3.5 h-3.5" />{t('chats.send')}</button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}

const UPCOMING = new Set(['waitlisted', 'confirmed', 'dispatched', 'in_progress', 'rescheduled']);

function ChatSummary({ farmerId, reqRefs, lastAt }: { farmerId: string; reqRefs: string[]; lastAt?: string | null }) {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const f = useApi('/api/v1/farmers/{farmer_id}', { path: { farmer_id: farmerId } }, { refetchInterval: 30_000 });
  if (!f.data) return null;
  const d = f.data;
  const now = Date.now();
  const upcoming = d.recent_bookings.filter((b) => UPCOMING.has(b.state) || (b.job_start && new Date(b.job_start).getTime() > now)).slice(0, 3);
  const Item = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="min-w-0"><div className="text-[10.5px] uppercase tracking-wide text-[#718077]">{label}</div><div className="text-[12.5px] text-[#141E19] truncate">{children}</div></div>
  );
  return (
    <div className="px-4 py-2.5 border-b border-[#E2E7E1] bg-[#FAFBF9] grid grid-cols-2 md:grid-cols-5 gap-3">
      <Item label={t('chats.sum.village')}>{d.village?.name ?? '-'}</Item>
      <Item label={t('farmers.balance')}><b className={`tabular-nums ${d.balance_paise > 0 ? 'text-[#B45309]' : ''}`}>{fmt.money(d.balance_paise)}</b></Item>
      <Item label={t('chats.sum.tools')}>{d.deposit_held_paise > 0 ? `${t('chats.sum.toolsOut')} · ${fmt.money(d.deposit_held_paise)}` : t('chats.sum.none')}</Item>
      <Item label={t('chats.sum.bookings')}>{upcoming.length ? upcoming.map((b) => `${b.ref} ${e('service_code', b.service_code)}${b.job_start ? ` ${fmt.dateTime(b.job_start)}` : ''}`).join(', ') : t('chats.sum.none')}</Item>
      <Item label={t('chats.sum.requests')}>{reqRefs.length ? reqRefs.slice(-3).join(', ') : t('chats.sum.none')}{lastAt ? ` · ${t('chats.sum.last')} ${fmt.time(lastAt)}` : ''}</Item>
    </div>
  );
}
