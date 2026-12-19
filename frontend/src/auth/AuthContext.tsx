import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { api, getTokens, onTokensChange, setTokens, type S } from '../api/client';
import { useApi } from '../api/hooks';
import { useI18n } from '../i18n';
import { setDisplayTimezone } from '../lib/format';

type Me = S<'MeOut'>;
type Perm = S<'MeOut'>['permissions'][number];

interface AuthCtx {
  me: Me | undefined;
  loading: boolean;
  can: (p?: Perm) => boolean;
  login: (username: string, password: string) => Promise<void>;
  operatorLogin: (phone: string, pin: string) => Promise<void>;
  logout: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [hasToken, setHasToken] = useState(() => !!getTokens());
  useEffect(() => onTokensChange(() => setHasToken(!!getTokens())), []);
  const me = useApi('/api/v1/me', {}, { enabled: hasToken, staleTime: 60_000, retry: false });
  const settings = useApi('/api/v1/settings', {}, { enabled: hasToken && !!me.data && me.data.role !== 'operator', staleTime: 300_000 });
  useEffect(() => setDisplayTimezone(settings.data?.timezone), [settings.data?.timezone]);

  const store = (t: S<'TokenOut'>) => {
    setTokens({ access: t.access_token, refresh: t.refresh_token });
    qc.setQueryData(['/api/v1/me', null, null], t.user);
  };
  const value: AuthCtx = {
    me: hasToken ? me.data : undefined,
    loading: hasToken && me.isLoading,
    can: (p) => !p || !!me.data?.permissions.includes(p),
    login: async (username, password) => store(await api.post('/api/v1/auth/login', { body: { username, password } })),
    operatorLogin: async (phone, pin) => store(await api.post('/api/v1/auth/operator-login', { body: { phone, pin } })),
    logout: () => { setTokens(null); qc.clear(); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('AuthProvider missing');
  return c;
}

export function RequireAuth({ perm, roles, login, children }: { perm?: Perm; roles?: Me['role'][]; login: string; children: ReactNode }) {
  const { me, loading, can } = useAuth();
  const { t } = useI18n();
  const loc = useLocation();
  if (loading) return <div className="p-8 text-[13px] text-[#6B7280]">{t('common.loading')}</div>;
  if (!me) return <Navigate to={login} replace state={{ from: loc.pathname }} />;
  if ((roles && !roles.includes(me.role)) || !can(perm)) {
    return <div className="p-8 text-[14px] text-[#991B1B]">{t('common.forbidden')}</div>;
  }
  return <>{children}</>;
}
