import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { endSession, getRealm, hasSession, onSessionChange, startLogin, type S } from '../api/client';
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
  changePassword: (current: string, next: string) => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [hasToken, setHasToken] = useState(() => hasSession());
  useEffect(() => onSessionChange(() => setHasToken(hasSession(getRealm()))), []);
  const meKey = `dharti.me.${location.pathname.startsWith('/op') ? 'operator' : 'staff'}`;
  const cachedMe = (() => { try { return JSON.parse(localStorage.getItem(meKey) ?? 'null') as S<'MeOut'> | null; } catch { return null; } })();
  const me = useApi('/api/v1/me', {}, { enabled: hasToken, staleTime: 60_000, retry: false, ...(hasToken && cachedMe ? { initialData: cachedMe, initialDataUpdatedAt: 0 } : {}) });
  useEffect(() => { if (me.data && !me.isError) localStorage.setItem(meKey, JSON.stringify(me.data)); }, [me.data, me.isError, meKey]);
  const settings = useApi('/api/v1/settings', {}, { enabled: hasToken && !!me.data && me.data.role !== 'operator', staleTime: 300_000 });
  useEffect(() => setDisplayTimezone(settings.data?.timezone), [settings.data?.timezone]);

  const store = (t: S<'TokenOut'>): void => { qc.setQueryData(['/api/v1/me', null, null], t.user); };
  const value: AuthCtx = {
    me: hasToken ? me.data : undefined,
    loading: hasToken && me.isLoading,
    can: (p) => !p || !!me.data?.permissions.includes(p),
    login: async (username, password) => store(await startLogin('/api/v1/auth/login', { username, password })),
    operatorLogin: async (phone, pin) => store(await startLogin('/api/v1/auth/operator-login', { phone, pin })),
    changePassword: async (current_password, new_password) => store(await startLogin('/api/v1/auth/change-password', { current_password, new_password }, true)),
    logout: () => { void endSession(); localStorage.removeItem(meKey); qc.clear(); },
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
