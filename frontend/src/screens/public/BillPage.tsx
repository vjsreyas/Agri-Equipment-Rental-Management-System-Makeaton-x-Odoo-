import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import QRCode from 'qrcode';
import { API_ORIGIN } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { TableOrEmpty } from '../../components/L5Parts';
import { QueryState } from '../../components/kit';
import { Button, Panel } from '../../components/ui';
import { PublicShell } from './PublicShell';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';

export function BillPage() {
  const { token = '' } = useParams();
  const { t, lang } = useI18n();
  const fmt = useFmt();
  const q = useApi('/api/v1/p/bill/{token}', { path: { token } }, { retry: false });
  const b = q.data;
  const [qr, setQr] = useState('');
  const cash = useApiMutation('post', '/api/v1/p/bill/{token}/cash', []);
  useEffect(() => {
    if (b && b.balance_paise > 0 && b.upi_qr_payload) QRCode.toDataURL(b.upi_qr_payload, { margin: 1, width: 220 }).then(setQr);
    else setQr('');
  }, [b]);
  const share = () => {
    if (!b) return;
    const text = `${t('bill.shareText', { name: b.farmer_name, v: fmt.money(b.balance_paise) })} ${location.href}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };
  return (
    <PublicShell>
      <QueryState q={q}>
        {b && (
          <Panel title={b.farmer_name} subtitle={[b.village, b.phone_masked].filter(Boolean).join(' · ')}>
            <TableOrEmpty title={t('public.emptyBill')} rows={b.lines} rowKey={(r) => r.date + r.service_en + r.amount_paise} cols={[
              { head: t('b.date'), cell: (r) => fmt.date(r.date) },
              { head: t('b.service'), cell: (r) => (lang === 'hi' ? r.service_hi : r.service_en) },
              { head: t('bill.qty'), cell: (r) => `${fmt.num(r.qty)} ${r.unit_hi}` },
              { head: t('b.amount'), cell: (r) => fmt.money(r.amount_paise), className: 'text-right' },
            ]} />
            {b.payments.length > 0 && (
              <ul className="mt-3 text-[13px] space-y-1">
                {b.payments.map((p, i) => <li key={i} className="flex justify-between"><span>{fmt.date(p.date)} · {p.method}</span><span>− {fmt.money(p.amount_paise)}</span></li>)}
              </ul>
            )}
            <div className="mt-3 border-t pt-2 text-[14px] space-y-1">
              <div className="flex justify-between"><span>{t('b.total')}</span><b>{fmt.money(b.total_paise)}</b></div>
              <div className="flex justify-between"><span>{t('bill.paid')}</span><b>{fmt.money(b.paid_paise)}</b></div>
              <div className="flex justify-between text-[16px]"><span>{t('bill.due')}</span><b>{fmt.money(b.balance_paise)}</b></div>
            </div>
            {b.tax_note_hi && <p className="mt-2 text-[12px] text-[#6B7280]">{b.tax_note_hi}</p>}
            {qr && (
              <div className="mt-4 text-center">
                <img src={qr} alt="UPI" className="mx-auto" width={220} height={220} />
                <p className="text-[13px] mt-1">{t('bill.payUpi')}: {b.upi_id}</p>
              </div>
            )}
            {b.balance_paise > 0 && (
              cash.isSuccess
                ? <p className="mt-3 text-center text-[13.5px] font-medium text-[#166534]">{t('bill.cashNoted')}</p>
                : <Button className="w-full mt-3" disabled={cash.isPending} onClick={() => cash.mutate({ path: { token } })}>{t('bill.payCash')}</Button>
            )}
            <div className="mt-4 flex gap-2">
              <a href={`${API_ORIGIN}/api/v1/p/bill/${encodeURIComponent(token)}/pdf`} target="_blank" rel="noreferrer" className="flex-1"><Button className="w-full">{t('bill.pdf')}</Button></a>
              <Button variant="primary" className="flex-1" onClick={share}>{t('bill.whatsapp')}</Button>
            </div>
          </Panel>
        )}
      </QueryState>
    </PublicShell>
  );
}
