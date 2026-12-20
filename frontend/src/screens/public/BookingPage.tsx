import { useParams } from 'react-router';
import { useApi } from '../../api/hooks';
import { QueryState } from '../../components/kit';
import { Panel, StatusTag } from '../../components/ui';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';
import { PublicShell } from './PublicShell';

export function BookingPage() {
  const { token = '' } = useParams();
  const { t, e, pick } = useI18n();
  const fmt = useFmt();
  const booking = useApi('/api/v1/p/booking/{token}', { path: { token } }, { retry: false });
  const b = booking.data;

  return (
    <PublicShell>
      <QueryState q={booking}>
        {b && <Panel title={b.ref} action={<StatusTag label={e('booking_state', b.state)} />}>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div><dt className="text-[#4E5D55]">{t('inbox.machine')}</dt><dd className="font-semibold">{e('service_code', b.service_code)}</dd></div>
            <div><dt className="text-[#4E5D55]">{t('inbox.location')}</dt><dd className="font-semibold">{b.village ? pick(b.village.name, b.village.name_hi) : '—'}</dd></div>
            <div><dt className="text-[#4E5D55]">{t('b.date')}</dt><dd className="font-semibold">{fmt.date(b.job_start)}</dd></div>
            <div><dt className="text-[#4E5D55]">{t('inbox.time')}</dt><dd className="font-semibold">{fmt.time(b.job_start)}{b.job_end && ` – ${fmt.time(b.job_end)}`}</dd></div>
            {b.estimated_paise != null && <div><dt className="text-[#4E5D55]">{t('slots.price')}</dt><dd className="font-semibold">{fmt.money(b.estimated_paise)}</dd></div>}
          </dl>
        </Panel>}
      </QueryState>
    </PublicShell>
  );
}
