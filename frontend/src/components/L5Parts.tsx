import { useState, type ReactNode } from 'react';
import { usePaged, DataTable, type Col } from './data';
import { QueryState } from './kit';
import { Button, EmptyState } from './ui';
import { useI18n } from '../i18n';
import type { ComponentType } from 'react';

/** Open/closed state for a SidePane, persisted per screen and pane. */
export function usePane(screen: string, name: string, initial = true) {
  const key = `dharti.pane.${screen}.${name}`;
  const [open, setOpen] = useState<boolean>(() => {
    try { const v = localStorage.getItem(key); return v === null ? initial : v === '1'; } catch { return initial; }
  });
  const toggle = () => setOpen((o) => {
    try { localStorage.setItem(key, o ? '0' : '1'); } catch { /* ignore */ }
    return !o;
  });
  return [open, toggle] as const;
}

/** DataTable that shows an EmptyState instead of a bare line when there are no rows. */
export function TableOrEmpty<T>({ rows, cols, rowKey, title, hint, icon, action }: {
  rows: T[]; cols: Col<T>[]; rowKey: (r: T) => string; title: string; hint?: string;
  icon?: ComponentType<{ className?: string }>; action?: ReactNode;
}) {
  if (!rows.length) return <EmptyState compact {...(icon ? { icon } : {})} title={title} {...(hint ? { description: hint } : {})} {...(action ? { action } : {})} />;
  return <DataTable rows={rows} cols={cols} rowKey={rowKey} />;
}

/** Percentage that never divides by zero. */
export const safePct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);

type PagedPath = Parameters<typeof usePaged>[0];
type ItemOfPath<P extends PagedPath> = ReturnType<typeof usePaged<P>>['items'][number];

/** Paged list with loading/error state, EmptyState and load-more. */
export function PagedList<P extends PagedPath>({ path, query, cols, rowKey, title, hint, icon, action }: {
  path: P; query?: Record<string, unknown>; cols: Col<ItemOfPath<P>>[]; rowKey: (r: ItemOfPath<P>) => string;
  title: string; hint?: string; icon?: ComponentType<{ className?: string }>; action?: ReactNode;
}) {
  const { t } = useI18n();
  const q = usePaged(path, query);
  return (
    <QueryState q={q}>
      <TableOrEmpty rows={q.items as ItemOfPath<P>[]} cols={cols} rowKey={rowKey} title={title} {...(hint ? { hint } : {})} {...(icon ? { icon } : {})} {...(action ? { action } : {})} />
      {q.hasNextPage && <div className="p-3 text-center"><Button size="sm" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{t('common.more')}</Button></div>}
    </QueryState>
  );
}
