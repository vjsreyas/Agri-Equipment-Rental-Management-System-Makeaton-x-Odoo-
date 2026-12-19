import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query';
import { api, type BodyOf, type CallOpts, type PathsFor, type ResponseOf, type PathParamsOf, type QueryOf, ApiError } from './client';

export function useApi<P extends PathsFor<'get'>>(
  p: P,
  opts: { path?: PathParamsOf<P, 'get'>; query?: QueryOf<P, 'get'> } = {},
  q: Omit<UseQueryOptions<ResponseOf<P, 'get'>, ApiError>, 'queryKey' | 'queryFn'> = {},
) {
  return useQuery<ResponseOf<P, 'get'>, ApiError>({
    queryKey: [p, opts.path ?? null, opts.query ?? null],
    queryFn: ({ signal }) => api.get(p, { ...opts, signal } as CallOpts<P, 'get'>),
    ...q,
  });
}

type WriteMethod = 'post' | 'put' | 'patch' | 'delete';

export function useApiMutation<M extends WriteMethod, P extends PathsFor<M>>(
  method: M,
  p: P,
  invalidate: string[] = [],
) {
  const qc = useQueryClient();
  return useMutation<
    ResponseOf<P, M>,
    ApiError,
    { path?: PathParamsOf<P, M>; query?: QueryOf<P, M>; body?: BodyOf<P, M>; key?: string }
  >({
    mutationFn: (v) =>
      (api[method] as (p: P, o: CallOpts<P, M>) => Promise<ResponseOf<P, M>>)(p, {
        path: v.path,
        query: v.query,
        body: v.body,
        idempotencyKey: v.key,
      } as CallOpts<P, M>),
    onSuccess: () => invalidateByPrefix(qc, invalidate),
  });
}

export function invalidateByPrefix(qc: ReturnType<typeof useQueryClient>, prefixes: string[]) {
  if (!prefixes.length) return;
  qc.invalidateQueries({
    predicate: (q) => typeof q.queryKey[0] === 'string' && prefixes.some((pre) => (q.queryKey[0] as string).startsWith(pre)),
  });
}
