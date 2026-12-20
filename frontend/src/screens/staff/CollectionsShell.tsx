import { NavLink, Outlet } from 'react-router';
import { useI18n } from '../../i18n';

/** "Collections" = the Fleet and the Tools, under one menu entry. */
export function CollectionsShell() {
  const { t } = useI18n();
  const cls = ({ isActive }: { isActive: boolean }) =>
    `px-4 py-2 text-[13px] font-semibold rounded-full border whitespace-nowrap ${isActive ? 'bg-[#17452C] text-white border-[#17452C]' : 'bg-white text-[#4B5563] border-[#D1D5DB] hover:bg-[#F3F4F6]'}`;
  return (
    <div>
      <nav className="flex gap-2 mb-4" aria-label={t('nav.collections')}>
        <NavLink to="/collections/fleet" className={cls}>{t('col.fleet')}</NavLink>
        <NavLink to="/collections/tools" className={cls}>{t('col.tools')}</NavLink>
      </nav>
      <Outlet />
    </div>
  );
}
