import { createContext, useContext, useState, type ReactNode } from 'react';
import { api, clearTokens, getApiMode, getStoredTokens, saveTokens, setApiMode, type ApiMode } from '../api/client';
import { DEMO_USERS } from '../api/fixtures';
import type { MeOut, Permission, Role } from '../api/types';

interface AuthContextValue {
  user: MeOut | null;
  accessToken: string | null;
  mode: ApiMode;
  switchMode: (mode: ApiMode) => void;
  login: (email: string, password: string) => Promise<void>;
  operatorLogin: (phone: string, pin: string) => Promise<void>;
  quickSwitchRole: (role: Role) => void;
  logout: () => void;
  hasPermission: (perm: Permission) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const DEFAULT_USER: MeOut = DEMO_USERS['owner@dharti.local'].me;

export function AuthProvider({ children }: { children: ReactNode }) {
  const stored = getStoredTokens();
  const [user, setUser] = useState<MeOut | null>(stored?.user ?? DEFAULT_USER);
  const [accessToken, setAccessToken] = useState<string | null>(stored?.access ?? `mock-access-${DEFAULT_USER.id}`);
  const [mode, setMode] = useState<ApiMode>(getApiMode());

  const login = async (email: string, password: string) => {
    const res = await api.login(email, password);
    saveTokens(res.access_token, res.refresh_token, res.user);
    setAccessToken(res.access_token);
    setUser(res.user);
  };

  const operatorLogin = async (phone: string, pin: string) => {
    const res = await api.operatorLogin(phone, pin);
    saveTokens(res.access_token, res.refresh_token, res.user);
    setAccessToken(res.access_token);
    setUser(res.user);
  };

  const quickSwitchRole = (role: Role) => {
    let next: MeOut;
    if (role === 'owner') next = DEMO_USERS['owner@dharti.local'].me;
    else if (role === 'manager') next = DEMO_USERS['manager@dharti.local'].me;
    else if (role === 'mechanic') next = DEMO_USERS['mechanic@dharti.local'].me;
    else {
      next = {
        id: 'usr-res-op01',
        name: 'Ramesh Verma',
        phone: '+919000000101',
        email: null,
        role: 'operator',
        permissions: ['op.jobs'],
        resource_id: 'res-op01',
        language: 'hi',
      };
    }
    const token = `mock-access-${next.id}`;
    saveTokens(token, `mock-refresh-${next.id}`, next);
    setAccessToken(token);
    setUser(next);
  };

  const switchMode = (nextMode: ApiMode) => {
    setApiMode(nextMode);
    setMode(nextMode);
  };

  const logout = () => {
    clearTokens();
    setAccessToken(null);
    setUser(null);
  };

  const hasPermission = (perm: Permission) => {
    if (!user) return false;
    return user.permissions.includes(perm);
  };

  return (
    <AuthContext.Provider value={{ user, accessToken, mode, switchMode, login, operatorLogin, quickSwitchRole, logout, hasPermission }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
