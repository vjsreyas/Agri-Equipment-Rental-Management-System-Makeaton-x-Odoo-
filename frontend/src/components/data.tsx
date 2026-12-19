import { useInfiniteQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { api, ApiError, type CallOpts, type PathsFor, type QueryOf, type ResponseOf } from '../api/client';
import { useI18n } from '../i18n';
import { Input, QueryState, Select } from './kit';
import { Button } from './ui';

type ListPath = { [P in PathsFor<'get'>]: ResponseOf<P, 'get'> extends { items: unknown[]; next_cursor?: unknown } ? P : never }[PathsFor<'get'>];
type ItemOf<P extends ListPath> = ResponseOf<P, 'get'> extends { items: (infer I)[] } ? I : never;

/** Cursor-paginated list: flattens pages, exposes load-more. */
export function usePaged<P extends ListPath>(p: P, query: QueryOf<P, 'get'> | Record<string, unknown> = {}, limit = 50) {
  const q = useInfiniteQuery<{ items: ItemOf<P>[]; next_cursor?: string | null }, ApiError>({
    queryKey: [p, null, { ...query, limit }],
    initialPageParam: '',
    queryFn: ({ pageParam, signal }) =>
      api.get(p, { query: { ...query, limit, cursor: pageParam || undefined }, signal } as unknown as CallOpts<P, 'get'>) as never,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const items = (q.data?.pages ?? []).flatMap((pg) => pg.items);
  return { ...q, items };
}

export interface Col<T> { head: string; cell: (r: T) => ReactNode; className?: string }

export function DataTable<T>({ cols, rows, rowKey, onRow, more }: {
  cols: Col<T>[]; rows: T[]; rowKey: (r: T) => string; onRow?: (r: T) => void;
  more?: { has: boolean; loading: boolean; load: () => void };
}) {
  const { t } = useI18n();
  if (!rows.length) return <p className="py-6 text-center text-[13px] text-[#718077]">{t('common.none')}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-[#738279] border-b border-[#E0E6DF]">
            {cols.map((c, i) => <th key={i} className={`px-3 py-2 font-medium ${c.className ?? ''}`}>{c.head}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#EEF2ED]">
          {rows.map((r) => (
            <tr key={rowKey(r)} onClick={onRow ? () => onRow(r) : undefined} className={onRow ? 'cursor-pointer hover:bg-[#F7F9F6]' : ''}>
              {cols.map((c, i) => <td key={i} className={`px-3 py-2 align-top ${c.className ?? ''}`}>{c.cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {more?.has && (
        <div className="p-3 text-center"><Button size="sm" disabled={more.loading} onClick={more.load}>{t('common.more')}</Button></div>
      )}
    </div>
  );
}

/** Paged list wrapped in loading/error state + table. */
export function PagedTable<P extends ListPath>({ path, query, cols, rowKey, onRow }: {
  path: P; query?: Record<string, unknown>; cols: Col<ItemOf<P>>[]; rowKey: (r: ItemOf<P>) => string; onRow?: (r: ItemOf<P>) => void;
}) {
  const q = usePaged(path, query);
  return (
    <QueryState q={q}>
      <DataTable cols={cols} rows={q.items} rowKey={rowKey} onRow={onRow} more={{ has: !!q.hasNextPage, loading: q.isFetchingNextPage, load: () => q.fetchNextPage() }} />
    </QueryState>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block"><span className="block text-[12px] font-medium text-[#526158] mb-1">{label}</span>{children}</label>;
}

export function Tabs<K extends string>({ tabs, value, onChange }: { tabs: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="flex gap-1 border-b border-[#E0E6DF] mb-3 overflow-x-auto">
      {tabs.map((x) => (
        <button key={x.key} type="button" onClick={() => onChange(x.key)}
          className={`px-3 py-2 text-[13px] font-medium cursor-pointer whitespace-nowrap border-b-2 ${value === x.key ? 'border-[#163F2E] text-[#163F2E]' : 'border-transparent text-[#718077]'}`}>{x.label}</button>
      ))}
    </div>
  );
}

export function useVillages() {
  const q = usePaged('/api/v1/villages', {}, 200);
  return q.items;
}

export function FarmerPicker({ value, onChange }: { value: string; onChange: (id: string, f?: { name: string; phone: string }) => void }) {
  const { t } = useI18n();
  const [q, setQ] = useState('');
  const list = usePaged('/api/v1/farmers', { q }, 10);
  return (
    <div className="space-y-1">
      <Input placeholder={t('b.search')} value={q} onChange={(e) => setQ(e.target.value)} />
      <Select value={value} onChange={(e) => { const f = list.items.find((x) => x.id === e.target.value); onChange(e.target.value, f); }}>
        <option value="" />
        {list.items.map((f) => <option key={f.id} value={f.id}>{f.name} · {f.phone}</option>)}
      </Select>
    </div>
  );
}

export const rupeesToPaise = (v: string) => Math.round(Number(v) * 100);
