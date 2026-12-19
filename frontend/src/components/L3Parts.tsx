import { useEffect, useState, type ReactNode } from 'react';
import { Inbox } from 'lucide-react';
import { useI18n } from '../i18n';
import { Button, EmptyState } from './ui';
import { QueryState } from './kit';

/** Open/closed state of a side pane, persisted in localStorage as dharti.pane.<screen>.<name>. */
export function usePanePref(screen: string, name: string, initial = true): [boolean, (v: boolean) => void] {
  const key = `dharti.pane.${screen}.${name}`;
  const [open, setOpen] = useState<boolean>(() => {
    try { const v = localStorage.getItem(key); return v === null ? initial : v === '1'; } catch { return initial; }
  });
  useEffect(() => { try { localStorage.setItem(key, open ? '1' : '0'); } catch { /* ignore */ } }, [key, open]);
  return [open, setOpen];
}

/** Paged list state wrapper: loading/error, tidy empty state, and load-more. */
export function ListBody({ q, empty, children }: {
  q: { isLoading: boolean; error: unknown; refetch: () => unknown; items: unknown[]; hasNextPage?: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown };
  empty: { title: string; description?: string; action?: ReactNode; icon?: React.ComponentType<{ className?: string }> };
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <QueryState q={q}>
      {q.items.length === 0 ? <EmptyState icon={empty.icon ?? Inbox} title={empty.title} description={empty.description} action={empty.action} /> : (
        <>
          {children}
          {q.hasNextPage && (
            <div className="p-3 text-center border-t border-[#F3F4F6]">
              <Button size="sm" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{t('common.more')}</Button>
            </div>
          )}
        </>
      )}
    </QueryState>
  );
}

/** Esc closes an inline pane, unless a modal dialog is currently open on top of it. */
export function useEscClose(active: boolean, close: () => void) {
  useEffect(() => {
    if (!active) return;
    const h = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !document.querySelector('[role="dialog"]')) close();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [active, close]);
}
