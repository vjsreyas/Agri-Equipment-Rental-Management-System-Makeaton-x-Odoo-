import { useState, useEffect, useCallback } from 'react';
import { api, getAccessToken } from './lib/api.ts';
import { Sidebar } from './components/Sidebar.tsx';
import { CommandPalette } from './components/CommandPalette.tsx';
import { ToastContainer, type ToastItem } from './components/Toast.tsx';
import { TodayPage } from './pages/TodayPage.tsx';
import { InboxPage } from './pages/InboxPage.tsx';
import { SchedulePage } from './pages/SchedulePage.tsx';
import { QueuePage } from './pages/QueuePage.tsx';
import { FarmersPage } from './pages/FarmersPage.tsx';
import { JobsPage } from './pages/JobsPage.tsx';
import { FleetPage } from './pages/FleetPage.tsx';
import { KhataPage } from './pages/KhataPage.tsx';
import { AnalyticsPage } from './pages/AnalyticsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import type { AuthUser, RouteId, TodayResponse, UserRole } from './types/api.ts';

const DEFAULT_USER: AuthUser = {
  id: 'usr-manager',
  name: 'VJ (Manager)',
  initials: 'VJ',
  role: 'manager',
  email: 'manager@dharti.local',
  permissions: ['today:read', 'inbox:write', 'board:write', 'queue:override', 'farmers:write', 'jobs:write', 'fleet:write', 'khata:write', 'analytics:read', 'settings:write'],
};

const EMPTY_TODAY: TodayResponse = {
  date_ist: 'Saturday, 19 Dec 2026',
  decisions: [],
  counts: { inbox_new: 7, fleet_attention: 2, emergency: 2, vehicles: 2, employee: 3 },
  surge_enabled: false,
  surge_note: null,
};

const ROLE_CREDENTIALS: Record<UserRole, { email?: string; password?: string; phone?: string; pin?: string }> = {
  manager: { email: 'manager@dharti.local', password: 'manager123' },
  owner: { email: 'owner@dharti.local', password: 'owner123' },
  mechanic: { email: 'mechanic@dharti.local', password: 'mechanic123' },
  operator: { phone: '+919000000104', pin: '1234' },
};

export default function App() {
  const [route, setRoute] = useState<RouteId>('today');
  const [user, setUser] = useState<AuthUser>(DEFAULT_USER);
  const [today, setToday] = useState<TodayResponse>(EMPTY_TODAY);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const addToast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'info') => {
      const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshToday = useCallback(async () => {
    try {
      const data = await api.getToday();
      setToday(data);
    } catch {
      // keep existing state silently on transient boot error
    }
  }, []);

  // Auto-authenticate demo Manager session on initial load if no token stored
  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        if (!getAccessToken()) {
          const auth = await api.login('manager@dharti.local', 'manager123');
          if (active) setUser(auth.user);
        } else {
          const me = await api.me();
          if (active) setUser(me);
        }
      } catch {
        // Fallback keeps default manager display
      }
      if (active) await refreshToday();
    };
    init();
    return () => {
      active = false;
    };
  }, [refreshToday]);

  // Subscribe to OpenAPI SSE live stream to keep counts & badges synced
  useEffect(() => {
    const unsubscribe = api.subscribeStream(
      ['inbox', 'board', 'queue', 'jobs', 'fleet', 'tools'],
      () => {
        refreshToday();
      }
    );
    return unsubscribe;
  }, [refreshToday]);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleToggleSidebar = () => {
    if (window.innerWidth < 1024) {
      setMobileMenuOpen((v) => !v);
    } else {
      setSidebarCollapsed((v) => !v);
    }
  };

  const handleSwitchRole = async (nextRole: UserRole) => {
    try {
      const creds = ROLE_CREDENTIALS[nextRole];
      const auth =
        nextRole === 'operator'
          ? await api.operatorLogin(creds.phone!, creds.pin!)
          : await api.login(creds.email!, creds.password!);
      setUser(auth.user);
      addToast(`Switched account to ${auth.user.name}.`, 'info');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Role switch failed.', 'danger');
    }
  };

  const commonProps = {
    user,
    onSwitchRole: handleSwitchRole,
    onToggleSidebar: handleToggleSidebar,
    onToast: addToast,
  };

  return (
    <div className="flex min-h-screen w-full bg-light-surface text-light-on-surface font-body antialiased">
      <Sidebar
        activeRoute={route}
        onNavigate={setRoute}
        inboxCount={today.counts.inbox_new}
        fleetAlertCount={today.counts.fleet_attention}
        onOpenCommandPalette={() => setCmdOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        collapsed={sidebarCollapsed}
      />

      {route === 'today' ? (
        <TodayPage data={today} onDataChange={setToday} {...commonProps} />
      ) : route === 'inbox' ? (
        <InboxPage {...commonProps} onRefreshGlobal={refreshToday} />
      ) : route === 'schedule' ? (
        <SchedulePage {...commonProps} />
      ) : route === 'queue' ? (
        <QueuePage {...commonProps} />
      ) : route === 'farmers' ? (
        <FarmersPage {...commonProps} />
      ) : route === 'jobs' ? (
        <JobsPage {...commonProps} />
      ) : route === 'fleet' ? (
        <FleetPage {...commonProps} onRefreshGlobal={refreshToday} />
      ) : route === 'khata' ? (
        <KhataPage {...commonProps} />
      ) : route === 'analytics' ? (
        <AnalyticsPage {...commonProps} onNavigate={setRoute} />
      ) : (
        <SettingsPage mode={route === 'help' ? 'help' : 'settings'} {...commonProps} />
      )}

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onNavigate={setRoute}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
