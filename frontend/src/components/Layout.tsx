import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router';
import {
  Activity, BarChart3, BookOpen, CalendarRange, ChevronDown, ClipboardCheck, CloudRain, Hammer, Home, Inbox,
  ListOrdered, LogOut, Menu, PanelLeft, Settings, Tractor, Users, Wrench, X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n';
import type { DictKey } from '../i18n/dict';
import { useApi } from '../api/hooks';
import { useSurge } from '../api/shared';
import { useLiveUpdates } from '../api/sse';
import { useFmt, localDate } from '../lib/format';
import type { S } from '../api/client';

type Perm = S<'MeOut'>['permissions'][number];
export interface NavDef { to: string; label: DictKey; icon: React.ComponentType<{ className?: string }>; perm?: Perm; roles?: S<'Role'>[]; ready: boolean }

export const NAV: NavDef[] = [
  { to: '/', label: 'nav.today', icon: Home, ready: true },
  { to: '/inbox', label: 'nav.inbox', icon: Inbox, perm: 'inbox.manage', ready: true },
  { to: '/board', label: 'nav.board', icon: CalendarRange, perm: 'board.read', ready: true },
  { to: '/queue', label: 'nav.queue', icon: ListOrdered, perm: 'bookings.manage', ready: true },
  { to: '/farmers', label: 'nav.farmers', icon: Users, perm: 'farmers.manage', ready: true },
  { to: '/jobs', label: 'nav.jobs', icon: ClipboardCheck, perm: 'jobs.read', ready: true },
  { to: '/tools', label: 'nav.tools', icon: Hammer, perm: 'tools.manage', ready: true },
  { to: '/fleet', label: 'nav.fleet', icon: Wrench, perm: 'fleet.read', ready: true },
  { to: '/khata', label: 'nav.khata', icon: BookOpen, perm: 'khata.read', ready: true },
  { to: '/analytics', label: 'nav.analytics', icon: BarChart3, perm: 'analytics.read', ready: true },
];
const FOOT: NavDef[] = [
  { to: '/settings', label: 'nav.settings', icon: Settings, perm: 'settings.write', ready: true },
  { to: '/system', label: 'nav.system', icon: Activity, perm: 'settings.write', ready: true },
];

export function Layout({ children }: { children: ReactNode }) {
  const { me, can, logout } = useAuth();
  const { t, e, lang, toggle } = useI18n();
  const fmt = useFmt();
  const nav = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const live = useLiveUpdates(['inbox', 'board', 'queue', 'jobs', 'tools', 'fleet']);
  const { surge, set, pending } = useSurge();
  const ops = useApi('/api/v1/operators', {}, { enabled: can('board.read') });
  const tractors = useApi('/api/v1/resources', { query: { kind: 'tractor' } }, { enabled: can('board.read') });

  const visible = (n: NavDef) => n.ready && can(n.perm) && (!n.roles || (me && n.roles.includes(me.role)));
  const opItems = ops.data?.items ?? [];
  const trItems = tractors.data?.items ?? [];

  const item = (n: NavDef) => {
    const Icon = n.icon;
    return (
      <NavLink
        key={n.to}
        to={n.to}
        end={n.to === '/'}
        onClick={() => setMobileOpen(false)}
        title={collapsed ? t(n.label) : undefined}
        className={({ isActive }) =>
          `w-full flex items-center gap-3 px-3.5 py-2.5 text-[13.5px] font-medium transition-colors ${
            isActive ? 'sidebar-active-notch font-semibold' : 'text-white/80 hover:text-white hover:bg-white/10 rounded-l-full'
          }`
        }
      >
        <Icon className="w-[17px] h-[17px] shrink-0" />
        {!collapsed && <span className="truncate">{t(n.label)}</span>}
      </NavLink>
    );
  };

  const sidebar = (
    <div className="h-full flex flex-col bg-[#163F2E] text-white select-none">
      <div className="px-4 py-4 flex items-center justify-between gap-2">
        <button type="button" onClick={() => nav('/')} className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left">
          <Tractor className="w-7 h-7 shrink-0 stroke-[1.75]" />
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-[15px] font-semibold leading-tight tracking-tight truncate">{t('app.name')}</div>
              <div className="text-[11px] text-white/65 truncate mt-0.5">{fmt.date(localDate())}</div>
            </div>
          )}
        </button>
        <button type="button" onClick={() => setCollapsed((v) => !v)} className="hidden lg:flex p-1 rounded text-white/65 hover:text-white hover:bg-white/10 cursor-pointer" aria-label="sidebar">
          <PanelLeft className="w-4 h-4" />
        </button>
        <button type="button" onClick={() => setMobileOpen(false)} className="lg:hidden p-1 text-white/70" aria-label={t('common.close')}>
          <X className="w-5 h-5" />
        </button>
      </div>
      <nav className="flex-1 py-3 pl-3 space-y-1 overflow-y-auto scrollbar-thin">{NAV.filter(visible).map(item)}</nav>
      {FOOT.some(visible) && <div className="py-3 pl-3 space-y-0.5 border-t border-white/10">{FOOT.filter(visible).map(item)}</div>}
    </div>
  );

  const liveDot = live === 'live' ? 'bg-[#22A06B]' : live === 'connecting' ? 'bg-[#F59E0B]' : 'bg-[#94A3B8]';
  const liveText = live === 'live' ? t('common.live') : live === 'connecting' ? t('common.connecting') : t('common.offline');
  const initials = (me?.name ?? '').split(' ').map((w) => w[0]).join('').slice(0, 2);

  return (
    <div className="min-h-screen flex bg-[#F7F9F6]">
      <aside className={`hidden lg:block shrink-0 transition-all duration-150 ${collapsed ? 'w-[70px]' : 'w-[228px]'}`}>
        <div className="sticky top-0 h-screen">{sidebar}</div>
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden bg-[#0E291E]/50" onClick={() => setMobileOpen(false)}>
          <div className="w-[240px] h-full" onClick={(ev) => ev.stopPropagation()}>{sidebar}</div>
        </div>
      )}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#E2E7E1] px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => setMobileOpen(true)} className="lg:hidden p-1.5 rounded-lg border border-[#E2E7E1]" aria-label="menu">
              <Menu className="w-4 h-4" />
            </button>
            <span className="inline-flex items-center gap-1.5 text-[12px] text-[#4E5D55]" data-testid="live-state">
              <span className={`w-2 h-2 rounded-full ${liveDot}`} />
              {liveText}
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0 text-[12.5px]">
            {can('board.read') && (
              <div className="hidden md:flex items-center gap-3 text-[#2F3E36] bg-[#F7F9F6] border border-[#E2E7E1] rounded-full px-3.5 py-1.5">
                {ops.data && (
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-2 h-2 rounded-full bg-[#22A06B]" />
                    <span className="font-medium">
                      {opItems.filter((o) => o.status === 'active' && !o.on_leave_now).length}/{opItems.length} {e('resource_kind', 'operator')}
                    </span>
                  </span>
                )}
                {tractors.data && (
                  <>
                    <span className="text-[#CBD4CA]">|</span>
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <Tractor className="w-3.5 h-3.5 text-[#4E5D55]" />
                      <span className="font-medium">{trItems.filter((r) => r.status === 'active').length}/{trItems.length} {e('resource_kind', 'tractor')}</span>
                    </span>
                  </>
                )}
                {surge && (
                  <>
                    <span className="text-[#CBD4CA]">|</span>
                    <button
                      type="button"
                      disabled={!can('surge.toggle') || pending}
                      onClick={() => set(!surge.enabled)}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:text-[#163F2E] disabled:cursor-default"
                      title={t('surge.toggle')}
                    >
                      <CloudRain className={`w-3.5 h-3.5 ${surge.enabled ? 'text-[#2563EB]' : 'text-[#718077]'}`} />
                      <span className="font-medium">
                        {t('surge.label')}: {surge.enabled ? t('surge.on') : t('surge.off')}
                        {surge.enabled && surge.trigger_note ? ` (${surge.trigger_note})` : ''}
                      </span>
                    </button>
                  </>
                )}
              </div>
            )}
            <button type="button" onClick={toggle} className="px-2.5 py-1 rounded-full border border-[#E2E7E1] text-[12px] font-medium text-[#163F2E] cursor-pointer" lang={lang === 'en' ? 'hi' : 'en'}>
              {t('lang.toggle')}
            </button>
            <div className="relative">
              <button type="button" onClick={() => setMenuOpen((v) => !v)} className="inline-flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full bg-[#F7F9F6] border border-[#E2E7E1] cursor-pointer">
                <span className="w-6 h-6 rounded-full bg-[#163F2E] text-white text-[10.5px] font-semibold flex items-center justify-center">{initials}</span>
                <span className="font-medium whitespace-nowrap hidden sm:inline">{me?.name}</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#718077]" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 mt-1.5 w-52 bg-white border border-[#E2E7E1] rounded-xl shadow-lg py-1.5 z-50" onMouseLeave={() => setMenuOpen(false)}>
                  <div className="px-3.5 py-2 text-[12px] text-[#718077] border-b border-[#EEF2ED]">{me?.email ?? me?.phone} · {me?.role}</div>
                  <button type="button" onClick={() => { logout(); nav('/login'); }} className="w-full px-3.5 py-2 text-left text-[12.5px] hover:bg-[#F7F9F6] flex items-center gap-2 cursor-pointer">
                    <LogOut className="w-4 h-4 text-[#163F2E]" /> {t('common.signout')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
