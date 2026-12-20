import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { CheckCircle2, ChevronDown, FileText, MapPin, QrCode, Share2, Smartphone, Tractor } from 'lucide-react';
import { API_ORIGIN, type S } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { QueryState } from '../../components/kit';
import { Button } from '../../components/ui';
import { PublicShell } from './PublicShell';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';

type Bill = S<'PublicBillOut'>;
type Card = S<'PublicInvoiceCard'>;

function Qr({ payload }: { payload: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => { let on = true; import('qrcode').then((m) => m.default.toDataURL(payload, { margin: 1, width: 200 })).then((u) => on && setSrc(u)); return () => { on = false; }; }, [payload]);
  return src ? <img src={src} alt="UPI QR" width={200} height={200} className="mx-auto rounded-lg border border-[#E5E7EB]" /> : <div className="h-[200px]" />;
}

function BillCard({ c, lines }: { c: Card; lines: Bill['lines'] }) {
  const { t, lang } = useI18n();
  const fmt = useFmt();
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState(false);
  const due = c.balance_paise > 0;
  const names = (lang === 'hi' ? c.services_hi : c.services_en).join(', ');
  return (
    <article className={`rounded-2xl bg-white border shadow-sm overflow-hidden ${due ? 'border-[#FCD34D]' : 'border-[#BBF7D0]'}`}>
      <div className="p-4 flex items-start gap-3">
        <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${due ? 'bg-[#FFFBEB] text-[#B45309]' : 'bg-[#ECFDF3] text-[#166534]'}`}>{due ? <Tractor className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <b className="text-[14px]">{t('bill.no', { v: c.number })}</b>
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${due ? 'bg-[#FEF3C7] text-[#92400E]' : 'bg-[#DCFCE7] text-[#166534]'}`}>{due ? t('bill.unpaid') : t('bill.settled')}</span>
          </div>
          <div className="text-[13px] text-[#111827] mt-0.5 break-words">{names}</div>
          <div className="text-[12px] text-[#6B7280]">{t('bill.day', { v: fmt.date(c.date) })}</div>
        </div>
      </div>
      <div className="px-4 pb-3 flex items-end justify-between">
        <div className="text-[12px] text-[#6B7280]">{c.paid_paise > 0 && <>{t('bill.paid')}: {fmt.money(c.paid_paise)}</>}</div>
        <div className="text-right"><div className="text-[11px] text-[#6B7280]">{due ? t('bill.due') : t('b.total')}</div><b className="text-[24px] tabular-nums leading-none">{fmt.money(due ? c.balance_paise : c.total_paise)}</b></div>
      </div>
      {due && (
        <div className="px-4 pb-4 space-y-2">
          <a href={c.upi_qr_payload} className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-[#17452C] text-white font-semibold text-[15px] active:scale-[.99]"><Smartphone className="w-4 h-4" />{t('bill.payThis', { v: fmt.money(c.balance_paise) })}</a>
          <button type="button" onClick={() => setQr((v) => !v)} className="w-full flex items-center justify-center gap-1.5 text-[12.5px] text-[#17452C] py-1.5"><QrCode className="w-4 h-4" />{t('bill.showQr')}</button>
          {qr && <Qr payload={c.upi_qr_payload} />}
        </div>
      )}
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center justify-between px-4 py-2.5 border-t border-[#F3F4F6] text-[12.5px] font-medium text-[#4B5563]">
        {t('bill.details')}<ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-2 text-[12.5px]">
          {lines.map((l, i) => (
            <div key={i} className="rounded-lg bg-[#F9FAFB] p-2.5">
              <div className="flex justify-between gap-2"><span>{lang === 'hi' ? l.service_hi : l.service_en} · {fmt.num(l.qty)} {l.unit_hi}</span><b className="tabular-nums">{fmt.money(l.amount_paise)}</b></div>
              {l.work && (
                <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11.5px] text-[#6B7280]">
                  {l.work.machine && <><dt>{t('bill.machine')}</dt><dd className="text-[#111827]">{l.work.machine}</dd></>}
                  {l.work.operator && <><dt>{t('bill.operator')}</dt><dd className="text-[#111827]">{l.work.operator}</dd></>}
                  {l.work.meter_hours != null && <><dt>{t('bill.hours')}</dt><dd className="text-[#111827]">{fmt.num(l.work.meter_hours)}</dd></>}
                  {l.work.acres_done != null && <><dt>{t('bill.area')}</dt><dd className="text-[#111827]">{fmt.acres(l.work.acres_done)}</dd></>}
                </dl>
              )}
              {l.work?.field_photo_url && <img src={l.work.field_photo_url} alt="" loading="lazy" className="mt-2 rounded-lg max-h-40 w-full object-cover" />}
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

export function BillPage() {
  const { token = '' } = useParams();
  const { t } = useI18n();
  const fmt = useFmt();
  const q = useApi('/api/v1/p/bill/{token}', { path: { token } }, { retry: false });
  const b = q.data;
  const cash = useApiMutation('post', '/api/v1/p/bill/{token}/cash', []);
  const share = () => {
    if (!b) return;
    const text = `${t('bill.shareText', { name: b.farmer_name, v: fmt.money(b.balance_paise) })} ${location.href}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };
  return (
    <PublicShell>
      <QueryState q={q}>
        {b && (
          <div className="space-y-4 pb-6">
            <section className="rounded-2xl p-5 text-white bg-[linear-gradient(150deg,#2f6b3f,#17452C)] shadow-md">
              <div className="text-[13px] opacity-80">{b.farmer_name}{b.village ? ` · ${b.village}` : ''}</div>
              <div className="text-[12px] opacity-70 flex items-center gap-1"><MapPin className="w-3 h-3" />{b.phone_masked}</div>
              <div className="mt-4 text-[12px] opacity-80">{b.balance_paise > 0 ? t('bill.allDue') : t('bill.paidFull')}</div>
              <div className="text-[34px] font-bold tabular-nums leading-tight">{fmt.money(Math.max(b.balance_paise, 0))}</div>
              {b.balance_paise > 0 && (cash.isSuccess
                ? <p className="mt-3 text-[13px] font-medium">{t('bill.cashNoted')}</p>
                : <button type="button" disabled={cash.isPending} onClick={() => cash.mutate({ path: { token } })} className="mt-3 px-4 py-2 rounded-lg bg-white/15 border border-white/30 text-[13px] font-medium">{t('bill.payCash')}</button>)}
            </section>
            {(b.invoices ?? []).length === 0 && <p className="text-center text-[13px] text-[#6B7280] py-6">{t('public.emptyBill')}</p>}
            {(b.invoices ?? []).map((c) => <BillCard key={c.number} c={c} lines={b.lines.filter((l) => l.invoice_number === c.number)} />)}
            {b.payments.length > 0 && (
              <section className="rounded-2xl bg-white border border-[#E5E7EB] p-4">
                <h2 className="text-[13px] font-semibold mb-2">{t('bill.history')}</h2>
                <ul className="text-[13px] space-y-1">{b.payments.map((p, i) => <li key={i} className="flex justify-between"><span>{fmt.date(p.date)} · {p.method}</span><b>{fmt.money(p.amount_paise)}</b></li>)}</ul>
              </section>
            )}
            {b.tax_note_hi && <p className="text-center text-[11.5px] text-[#6B7280]">{b.tax_note_hi}</p>}
            <div className="flex gap-2">
              <a href={`${API_ORIGIN}/api/v1/p/bill/${encodeURIComponent(token)}/pdf`} target="_blank" rel="noreferrer" className="flex-1"><Button className="w-full py-2.5"><FileText className="w-4 h-4" />{t('bill.pdf')}</Button></a>
              <Button className="flex-1 py-2.5" onClick={share}><Share2 className="w-4 h-4" />{t('bill.whatsapp')}</Button>
            </div>
          </div>
        )}
      </QueryState>
    </PublicShell>
  );
}
