import { useApi, useApiMutation } from './hooks';
import type { S } from './client';
import { useI18n } from '../i18n';
import { useToast } from '../components/kit';

export function useServices() {
  const q = useApi('/api/v1/services', {}, { staleTime: 300_000 });
  const byCode = new Map<string, S<'ServiceOut'>>((q.data?.items ?? []).map((s) => [s.code, s]));
  return { ...q, items: q.data?.items ?? [], byCode };
}

export function ServiceName({ code }: { code: string | null | undefined }) {
  const { byCode } = useServices();
  const { pick } = useI18n();
  if (!code) return null;
  const s = byCode.get(code);
  return <>{s ? pick(s.name, s.name_hi) : code}</>;
}

export function useEnums() {
  return useApi('/api/v1/meta/enums', {}, { staleTime: Infinity });
}

export function useSurge() {
  const settings = useApi('/api/v1/settings', {}, { staleTime: 30_000 });
  const toast = useToast();
  const m = useApiMutation('put', '/api/v1/settings/surge', ['/api/v1/settings', '/api/v1/queue', '/api/v1/board']);
  const surge = settings.data?.surge;
  return {
    surge,
    pending: m.isPending,
    set: (enabled: boolean, trigger_note?: string | null) =>
      m.mutate({ body: { enabled, trigger_note: trigger_note ?? surge?.trigger_note ?? null } }, { onError: toast.error }),
  };
}

export function villageName(v: { name: string; name_hi?: string | null } | null | undefined, pick: (a?: string | null, b?: string | null) => string) {
  return v ? pick(v.name, v.name_hi) : '';
}
