import { Link } from 'react-router';
import { ArrowRight, BookOpen, Lightbulb } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { NAV } from '../../components/Layout';
import { PageHeader, Panel } from '../../components/ui';
import { useI18n } from '../../i18n';
import type { DictKey } from '../../i18n/dict';

const STEPS = [1, 2, 3, 4, 5, 6] as const;
const TIPS = [1, 2, 3, 4, 5] as const;
const DESC: Record<string, DictKey> = {
  '/': 'know.pages.today', '/inbox': 'know.pages.inbox', '/board': 'know.pages.board', '/queue': 'know.pages.queue',
  '/farmers': 'know.pages.farmers', '/jobs': 'know.pages.jobs', '/fleet': 'know.pages.fleet', '/tools': 'know.pages.tools',
  '/khata': 'know.pages.khata', '/analytics': 'know.pages.analytics',
};

export function KnowMoreScreen() {
  const { t } = useI18n();
  const { can } = useAuth();
  const pages = NAV.filter((n) => n.ready && can(n.perm) && DESC[n.to]);
  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <PageHeader title={t('know.title')} subtitle={t('know.sub')} />
      <Panel title={t('know.flow.h')}>
        <ol className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {STEPS.map((n) => (
            <li key={n} className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-4">
              <div className="text-[13px] font-semibold text-[#17452C]">{t(`know.flow.${n}.t` as DictKey)}</div>
              <p className="text-[12.5px] text-[#4B5563] mt-1.5 leading-relaxed">{t(`know.flow.${n}.d` as DictKey)}</p>
            </li>
          ))}
        </ol>
      </Panel>
      <Panel title={t('know.pages.h')} noPadding>
        <ul className="divide-y divide-[#F3F4F6]">
          {pages.map((n) => {
            const Icon = n.icon;
            return (
              <li key={n.to}>
                <Link to={n.to} className="flex items-center gap-3 px-4 py-3 hover:bg-[#F9FAFB] group">
                  <span className="w-8 h-8 rounded-md bg-[#E6F4EC] text-[#17452C] flex items-center justify-center shrink-0"><Icon className="w-4 h-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-[#111827]">{t(n.label)}</span>
                    <span className="block text-[12.5px] text-[#6B7280] truncate">{t(DESC[n.to])}</span>
                  </span>
                  <span className="hidden sm:inline-flex items-center gap-1 text-[12px] text-[#6B7280] group-hover:text-[#17452C]">{t('know.open')}<ArrowRight className="w-3.5 h-3.5" /></span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Panel>
      <Panel title={t('know.tips.h')}>
        <ul className="space-y-2.5">
          {TIPS.map((n) => (
            <li key={n} className="flex gap-2.5 text-[13px] text-[#374151] leading-relaxed">
              <Lightbulb className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />{t(`know.tip.${n}` as DictKey)}
            </li>
          ))}
        </ul>
      </Panel>
      <div className="text-center text-[12px] text-[#6B7280] flex items-center justify-center gap-1.5"><BookOpen className="w-3.5 h-3.5" />{t('app.name')}</div>
    </div>
  );
}
