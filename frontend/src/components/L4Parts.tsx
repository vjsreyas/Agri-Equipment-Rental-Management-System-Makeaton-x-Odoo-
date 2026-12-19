import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { QueryState } from './kit';
import { DataTable, type Col } from './data';
import { EmptyState } from './ui';
import { useI18n } from '../i18n';

export function ToolsSubTabs() {
  const { t } = useI18n();
  const cls = ({ isActive }: { isActive: boolean }) =>
    `px-3 py-2 text-[13px] font-medium whitespace-nowrap border-b-2 ${isActive ? 'border-[#17452C] text-[#17452C]' : 'border-transparent text-[#6B7280] hover:text-[#111827]'}`;
  return (
    <nav className="flex gap-1 border-b border-[#E5E7EB] mb-4 overflow-x-auto">
      <NavLink to="/tools" end className={cls}>{t('tools.tabInventory')}</NavLink>
      <NavLink to="/tools/custody" className={cls}>{t('tools.tabCustody')}</NavLink>
    </nav>
  );
}

/** Query-state wrapper that shows a tidy EmptyState instead of a bare table when there are no rows. */
export function ListOrEmpty<T>({ q, rows, cols, rowKey, onRow, icon, title, hint, action }: {
  q: { isLoading: boolean; error: unknown; refetch: () => unknown; hasNextPage?: boolean; isFetchingNextPage?: boolean; fetchNextPage?: () => unknown };
  rows: T[]; cols: Col<T>[]; rowKey: (r: T) => string; onRow?: (r: T) => void;
  icon?: React.ComponentType<{ className?: string }>; title: string; hint?: string; action?: ReactNode;
}) {
  return (
    <QueryState q={q}>
      {rows.length === 0 ? <EmptyState compact icon={icon} title={title} description={hint} action={action} /> : (
        <DataTable cols={cols} rows={rows} rowKey={rowKey} onRow={onRow}
          more={{ has: !!q.hasNextPage, loading: !!q.isFetchingNextPage, load: () => q.fetchNextPage?.() }} />
      )}
    </QueryState>
  );
}
