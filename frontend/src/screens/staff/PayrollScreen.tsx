import { useState } from 'react';
import { Input } from '../../components/kit';
import { PageHeader, Panel } from '../../components/ui';
import { useI18n } from '../../i18n';
import { addDays, localDate } from '../../lib/format';
import { Payroll } from './AnalyticsScreen';

export function PayrollScreen() {
  const { t } = useI18n();
  const [from, setFrom] = useState(addDays(localDate(), -30));
  const [to, setTo] = useState(localDate());
  return (
    <div>
      <PageHeader title={t('nav.payroll')} subtitle={t('pay.sub')} actions={<><Input type="date" className="max-w-[10rem]" value={from} onChange={(e) => setFrom(e.target.value)} /><Input type="date" className="max-w-[10rem]" value={to} onChange={(e) => setTo(e.target.value)} /></>} />
      <Panel><Payroll from={from} to={to} /></Panel>
    </div>
  );
}
