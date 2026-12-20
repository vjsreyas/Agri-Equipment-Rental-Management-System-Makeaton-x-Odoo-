import { PageHeader, Panel } from '../../components/ui';
import { useI18n } from '../../i18n';
import { Expenses } from './AnalyticsScreen';

export function ExpensesScreen() {
  const { t } = useI18n();
  return (
    <div>
      <PageHeader title={t('nav.expenses')} subtitle={t('exp.sub')} />
      <Panel><Expenses /></Panel>
    </div>
  );
}
