import type { ComponentProps, ReactNode } from 'react';
import { Inbox } from 'lucide-react';
import { PagedTable, usePaged } from './data';
import { QueryState } from './kit';
import { EmptyState } from './ui';
import { useI18n } from '../i18n';

type TableProps<P extends Parameters<typeof usePaged>[0]> = ComponentProps<typeof PagedTable<P>>;

/** PagedTable that renders a tidy EmptyState when the list is empty. */
export function PagedList<P extends Parameters<typeof usePaged>[0]>({ title, hint, action, ...rest }: TableProps<P> & { title?: string; hint?: string; action?: ReactNode }) {
  const { t } = useI18n();
  const q = usePaged(rest.path, rest.query);
  return (
    <QueryState q={q}>
      {q.items.length === 0
        ? <EmptyState compact icon={Inbox} title={title ?? t('l6.empty.title')} description={hint ?? t('l6.empty.hint')} action={action} />
        : <PagedTable {...(rest as TableProps<P>)} />}
    </QueryState>
  );
}
