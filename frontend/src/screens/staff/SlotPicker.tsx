import { useEffect, useState } from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { useApiMutation } from '../../api/hooks';
import { ApiError, newKey, type S } from '../../api/client';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';
import { useSurge } from '../../api/shared';
import { Button } from '../../components/ui';
import { useToast } from '../../components/kit';

type Slot = S<'SlotOption'>;

export function SlotPicker({ request, onDone }: { request: S<'RequestOut'>; onDone: () => void }) {
  const { t, e } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const { surge } = useSurge();
  const find = useApiMutation('post', '/api/v1/requests/{request_id}/slots');
  const book = useApiMutation('post', '/api/v1/bookings', ['/api/v1/inbox', '/api/v1/requests', '/api/v1/today', '/api/v1/board', '/api/v1/queue', '/api/v1/bookings']);
  const [options, setOptions] = useState<Slot[]>([]);
  const [quote, setQuote] = useState<S<'SlotSuggestionOut'>['quote'] | null>(null);
  const [picked, setPicked] = useState(0);
  const [conflict, setConflict] = useState(false);
  const [attemptKey, setAttemptKey] = useState(newKey);
  const [all, setAll] = useState(false);

  const canBook = request.state === 'ready' || request.state === 'needs_review' || request.state === 'clarification_requested';

  const load = () =>
    find.mutate(
      { path: { request_id: request.id } },
      {
        onSuccess: (r) => { setOptions(r.options); setQuote(r.quote ?? null); setPicked(0); setConflict(false); },
        onError: toast.error,
      },
    );

  useEffect(() => { setOptions([]); setQuote(null); setConflict(false); if (canBook) load(); }, [request.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const confirm = (waitlist: boolean) => {
    const slot = options[picked];
    book.mutate(
      {
        key: attemptKey,
        body: {
          request_id: request.id,
          on_conflict: waitlist ? 'waitlist' : 'fail',
          slot: waitlist || !slot ? null : { start: slot.start, resource_ids: slot.resources.map((r) => r.id) },
        },
      },
      {
        onSuccess: (b) => {
          toast.push(t(b.state === 'waitlisted' ? 'slots.waitlisted' : 'slots.booked', { v: b.ref }), 'success');
          setAttemptKey(newKey());
          onDone();
        },
        onError: (err) => {
          if (!(err instanceof ApiError && err.code === 'NETWORK')) setAttemptKey(newKey());
          if (err instanceof ApiError && err.code === 'SLOT_CONFLICT') {
            setOptions(err.details?.next_slots ?? []);
            setPicked(0);
            setConflict(true);
          } else toast.error(err);
        },
      },
    );
  };

  return (
    <section className="bg-white border border-[#E2E7E1] rounded-xl p-5 flex flex-col justify-between gap-4" data-testid="slot-picker">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-semibold text-[#141E19]">{t('slots.title')}</h2>
          {canBook && <Button size="sm" onClick={load} disabled={find.isPending}>{t('slots.find')}</Button>}
        </div>
        {surge?.enabled && (
          <div className="flex items-center gap-2 bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] rounded-lg px-3 py-2 text-[12px] font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {t('surge.label')}: {t('surge.on')}{surge.trigger_note ? ` · ${surge.trigger_note}` : ''}
          </div>
        )}
        {conflict && (
          <div role="alert" className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-lg px-3 py-2 text-[12px] font-medium">{t('slots.conflict')}</div>
        )}
        {find.isPending && <div className="text-[12.5px] text-[#718077]">{t('common.loading')}</div>}
        {!find.isPending && canBook && options.length === 0 && find.isSuccess && <div className="text-[12.5px] text-[#718077]">{t('slots.none')}</div>}
        <div className="space-y-2.5">
          {options.slice(0, all ? undefined : 3).map((sl, i) => {
            const on = picked === i;
            const byKind = (k: string) => sl.resources.filter((r) => r.kind === k);
            const kinds = [...new Set(sl.resources.map((r) => r.kind))];
            return (
              <button
                key={`${sl.start}-${i}`}
                type="button"
                onClick={() => setPicked(i)}
                data-testid="slot-option"
                className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${on ? 'bg-[#F0F8F2] border-[#166534]/70' : 'bg-white border-[#E2E7E1] hover:border-[#CBD4CA]'}`}
              >
                <div className="flex items-center justify-between text-[11.5px] font-medium text-[#166534] mb-1">
                  <span>{t('slots.option', { v: i + 1 })}</span>
                  {on && <Check className="w-3.5 h-3.5" />}
                </div>
                <div className="text-[13.5px] font-semibold text-[#141E19]">
                  {fmt.short(sl.start)} · {fmt.time(sl.start)}–{fmt.time(sl.end)}
                </div>
                <div className="grid grid-cols-3 gap-2 mt-2 text-[11.5px]">
                  {kinds.map((k) => (
                    <div key={k}>
                      <div className="text-[#718077]">{e('resource_kind', k)}</div>
                      {byKind(k).map((r) => (
                        <div key={r.id} className="font-medium text-[#141E19] leading-snug">{r.code} · {r.name}</div>
                      ))}
                    </div>
                  ))}
                </div>
                <div className="text-[11.5px] text-[#4E5D55] mt-2">
                  {t('slots.travel', { a: sl.travel_before_minutes, b: sl.travel_after_minutes })} · {t('slots.distance')} {t('common.km', { v: fmt.num(sl.distance_km) })}
                </div>
                <div className="text-[12px] font-semibold text-[#141E19] mt-1 font-mono tabular-nums">
                  {t('slots.price')}: {fmt.money(sl.estimated_price_paise)}
                </div>
                {sl.warnings.map((w) => (
                  <div key={w} className="text-[11.5px] text-[#B45309] mt-1">{t('slots.warning')}: {w}</div>
                ))}
              </button>
            );
          })}
        </div>
        {options.length > 3 && !all && <Button size="sm" className="w-full" onClick={() => setAll(true)}>{t('common.more')} ({options.length - 3})</Button>}
        {quote && (
          <dl className="grid grid-cols-2 gap-2 text-[11.5px] text-[#4E5D55] border-t border-[#EEF2ED] pt-2">
            <dt>{t('slots.rate')}</dt>
            <dd className="text-right font-mono">{fmt.money(quote.rate_paise)} / {quote.billing_unit}</dd>
            {quote.discount_paise > 0 && (<><dt>{t('slots.discount')}</dt><dd className="text-right font-mono">−{fmt.money(quote.discount_paise)}</dd></>)}
            {quote.deposit_paise > 0 && (<><dt>{t('slots.deposit')}</dt><dd className="text-right font-mono">{fmt.money(quote.deposit_paise)}</dd></>)}
            {quote.tax_note && <dd className="col-span-2">{quote.tax_note}</dd>}
          </dl>
        )}
      </div>
      {canBook && (
        <div className="space-y-2 pt-3 border-t border-[#E2E7E1]">
          <Button variant="primary" className="w-full py-2.5" disabled={!options.length || book.isPending} onClick={() => confirm(false)}>
            {t('slots.confirm')}
          </Button>
          <Button className="w-full" disabled={book.isPending} onClick={() => confirm(true)}>{t('slots.waitlist')}</Button>
        </div>
      )}
    </section>
  );
}
