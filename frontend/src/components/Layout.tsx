import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { CommandPalette } from './CommandPalette';
import { ChangePassword, SecurityGate } from './SecurityGate';
import {
  Activity, BarChart3, BookOpen, CalendarRange, ChevronDown, ClipboardCheck, Home, Inbox,
  ListOrdered, KeyRound, LogOut, MessageSquareHeart, Wallet, Receipt, Menu, MessagesSquare, PanelLeftClose, PanelLeftOpen, Search, Settings, Tractor, Users, X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n';
import type { DictKey } from '../i18n/dict';
import { useLiveUpdates } from '../api/sse';
import { useFmt, localDate } from '../lib/format';
import type { S } from '../api/client';

type Perm = S<'MeOut'>['permissions'][number];
export interface NavDef { to: string; label: DictKey; icon: React.ComponentType<{ className?: string }>; perm?: Perm; roles?: S<'Role'>[]; ready: boolean; group: 'ops' | 'fleet' | 'money' | 'admin' }

export const NAV: NavDef[] = [
  { to: '/', label: 'nav.today', icon: Home, ready: true, group: 'ops' },
  { to: '/inbox', label: 'nav.inbox', icon: Inbox, perm: 'inbox.manage', ready: true, group: 'ops' },
  { to: '/chats', label: 'nav.chats', icon: MessagesSquare, perm: 'inbox.manage', ready: true, group: 'ops' },
  { to: '/board', label: 'nav.board', icon: CalendarRange, perm: 'board.read', ready: true, group: 'ops' },
  { to: '/queue', label: 'nav.queue', icon: ListOrdered, perm: 'bookings.manage', ready: true, group: 'ops' },
  { to: '/farmers', label: 'nav.farmers', icon: Users, perm: 'farmers.manage', ready: true, group: 'fleet' },
  { to: '/jobs', label: 'nav.jobs', icon: ClipboardCheck, perm: 'jobs.read', ready: true, group: 'fleet' },
  { to: '/collections', label: 'nav.collections', icon: Tractor, perm: 'fleet.read', ready: true, group: 'fleet' },
  { to: '/feedback', label: 'nav.feedback', icon: MessageSquareHeart, perm: 'feedback.manage', ready: true, group: 'fleet' },
  { to: '/khata', label: 'nav.khata', icon: BookOpen, perm: 'khata.read', ready: true, group: 'money' },
  { to: '/payroll', label: 'nav.payroll', icon: Wallet, perm: 'payroll.read', ready: true, group: 'money' },
  { to: '/expenses', label: 'nav.expenses', icon: Receipt, perm: 'analytics.read', ready: true, group: 'money' },
  { to: '/analytics', label: 'nav.analytics', icon: BarChart3, perm: 'analytics.read', ready: true, group: 'money' },
];
const FOOT: NavDef[] = [
  { to: '/settings', label: 'nav.settings', icon: Settings, perm: 'settings.write', ready: true, group: 'admin' },
  { to: '/system', label: 'nav.system', icon: Activity, perm: 'settings.write', ready: true, group: 'admin' },
];
const GROUPS: { key: NavDef['group']; label: DictKey }[] = [
  { key: 'ops', label: 'nav.group.ops' }, { key: 'fleet', label: 'nav.group.people' }, { key: 'money', label: 'nav.group.money' },
];

export function Layout({ children }: { children: ReactNode }) {
  const { me, can, logout } = useAuth();
  const { t, lang, toggle } = useI18n();
  const fmt = useFmt();
  const nav = useNavigate();
  const loc = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('dharti.sidebar') === '1');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cmd, setCmd] = useState(false);
  const [pw, setPw] = useState(false);
  const live = useLiveUpdates(['inbox', 'board', 'queue', 'jobs', 'tools', 'fleet']);
  const menuRef = useRef<HTMLDivElement>(null);

  const visible = (n: NavDef) => n.ready && can(n.perm) && (!n.roles || (me && n.roles.includes(me.role)));
  const all = [...NAV, ...FOOT].filter(visible);
  const current = all.find((n) => (n.to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(n.to)));

  useEffect(() => { localStorage.setItem('dharti.sidebar', collapsed ? '1' : '0'); }, [collapsed]);
  useEffect(() => { setMobileOpen(false); }, [loc.pathname]);
  useEffect(() => {
    const k = (ev: KeyboardEvent) => { if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); setCmd((v) => !v); } };
    const d = (ev: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(ev.target as Node)) setMenuOpen(false); };
    window.addEventListener('keydown', k); document.addEventListener('mousedown', d);
    return () => { window.removeEventListener('keydown', k); document.removeEventListener('mousedown', d); };
  }, []);

  const item = (n: NavDef, rail: boolean) => {
    const Icon = n.icon;
    return (
      <NavLink
        key={n.to}
        to={n.to}
        end={n.to === '/'}
        title={rail ? t(n.label) : undefined}
        className={({ isActive }) =>
          `flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] transition-colors ${
            isActive ? 'bg-[#F3F4F6] text-[#2E7D4F] font-semibold' : 'text-[#111827] hover:bg-[#F3F4F6] font-medium'
          }`
        }
      >
        {({ isActive }) => (
          <>
            <Icon className={`w-[17px] h-[17px] shrink-0 ${isActive ? 'text-[#2E7D4F]' : 'text-[#6B7280]'}`} />
            <span className={`truncate fade-label ${rail ? 'opacity-0' : 'opacity-100'}`}>{t(n.label)}</span>
          </>
        )}
      </NavLink>
    );
  };

  const sidebar = (rail: boolean) => (
    <div className="h-full w-[244px] flex flex-col bg-[#FAFAFA] border-r border-[#E5E7EB] select-none">
      <div className="flex items-center justify-between gap-2 px-[14px] py-4">
        <button type="button" onClick={() => nav('/')} className="flex items-center gap-2.5 min-w-0 text-left" aria-label={t('app.name')}>
          <span className="w-8 h-8 rounded-md bg-[#2E7D4F] text-white flex items-center justify-center shrink-0"><Tractor className="w-[18px] h-[18px]" /></span>
          {(
            <span className={`min-w-0 fade-label ${rail ? 'opacity-0' : 'opacity-100'}`}>
              <span className="block text-[14px] font-semibold leading-tight text-[#111827] truncate">{t('app.name')}</span>
              <span className="block text-[11.5px] text-[#6B7280] truncate mt-0.5">{fmt.date(localDate())}</span>
            </span>
          )}
        </button>
        <button type="button" onClick={() => setMobileOpen(false)} className="lg:hidden p-1 text-[#6B7280]" aria-label={t('common.close')}><X className="w-5 h-5" /></button>
      </div>
      <div className="px-3 pb-3">
        <button type="button" onClick={() => setCmd(true)} title={t('nav.search')}
          className={`flex items-center gap-2 px-[11px] py-1.5 rounded-md bg-white border border-[#E5E7EB] text-[12px] text-[#6B7280] hover:border-[#D1D5DB] transition-[width] duration-300 ease-in-out ${rail ? 'w-[36px]' : 'w-full'}`}>
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span className={`flex-1 text-left truncate fade-label ${rail ? 'opacity-0' : 'opacity-100'}`}>{t('nav.search')}</span>
          <kbd className={`fade-label px-1.5 py-0.5 rounded bg-[#F3F4F6] border border-[#E5E7EB] text-[10.5px] font-semibold text-[#4B5563] ${rail ? 'opacity-0' : 'opacity-100'}`}>⌘K</kbd>
        </button>
      </div>
      <nav className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-thin px-3 space-y-4" aria-label="Main">
        {GROUPS.map((g) => {
          const items = NAV.filter((n) => n.group === g.key && visible(n));
          if (!items.length) return null;
          return (
            <div key={g.key} className="space-y-0.5">
              <div className="relative h-[22px]">
                <div className={`absolute inset-0 px-2.5 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280] fade-label ${rail ? 'opacity-0' : 'opacity-100'}`}>{t(g.label)}</div>
                <div className={`absolute left-1 top-[10px] w-[28px] h-px bg-[#E5E7EB] fade-label ${rail ? 'opacity-100' : 'opacity-0'}`} />
              </div>
              {items.map((n) => item(n, rail))}
            </div>
          );
        })}
      </nav>
      <div className="border-t border-[#E5E7EB] py-2.5 space-y-0.5 px-3">{FOOT.filter(visible).map((n) => item(n, rail))}</div>
      <button type="button" onClick={() => setCollapsed((v) => !v)} aria-label={t('common.collapse')} title={t('common.collapse')}
        className="hidden lg:flex items-center gap-2 border-t border-[#E5E7EB] px-[22px] py-2.5 text-[12px] text-[#6B7280] hover:bg-[#F3F4F6]">
        {rail ? <PanelLeftOpen className="w-4 h-4 shrink-0" /> : <PanelLeftClose className="w-4 h-4 shrink-0" />}
        <span className={`fade-label ${rail ? 'opacity-0' : 'opacity-100'}`}>{t('common.collapse')}</span>
      </button>
    </div>
  );

  const liveDot = live === 'live' ? 'bg-[#2E7D4F]' : live === 'connecting' ? 'bg-[#F59E0B]' : 'bg-[#9CA3AF]';
  const liveText = live === 'live' ? t('common.live') : live === 'connecting' ? t('common.connecting') : t('common.offline');
  const initials = (me?.name ?? '').split(' ').map((w) => w[0]).join('').slice(0, 2);

  return (
    <div className="min-h-screen flex bg-white">
      <aside className={`hidden lg:block shrink-0 overflow-hidden border-r border-[#E5E7EB] transition-[width] duration-300 ease-in-out will-change-[width] ${collapsed ? 'w-[60px]' : 'w-[244px]'}`}>
        <div className="sticky top-0 h-screen w-[244px]">{sidebar(collapsed)}</div>
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden bg-black/30" onClick={() => setMobileOpen(false)}>
          <div className="w-[260px] h-full shadow-xl" onClick={(ev) => ev.stopPropagation()}>{sidebar(false)}</div>
        </div>
      )}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-[#E5E7EB] px-4 lg:px-6 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => setMobileOpen(true)} className="lg:hidden p-1.5 rounded-md border border-[#E5E7EB]" aria-label={t('common.menu')}><Menu className="w-4 h-4" /></button>
            <span className="hidden lg:block h-4 w-px bg-[#E5E7EB]" aria-hidden />
            <span className="text-[15px] font-semibold text-[#111827] truncate">{current ? t(current.label) : t('app.name')}</span>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[12px] text-[#6B7280]" data-testid="live-state">
              <span className={`w-2 h-2 rounded-full ${liveDot}`} />{liveText}
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0 text-[12.5px]">
            <button type="button" onClick={toggle} className="px-2.5 py-1 rounded-full border border-[#E5E7EB] text-[12px] font-medium text-[#17452C] hover:bg-[#F3F4F6]" lang={lang === 'en' ? 'hi' : 'en'}>{t('lang.toggle')}</button>
            <div className="relative" ref={menuRef}>
              <button type="button" onClick={() => setMenuOpen((v) => !v)} className="inline-flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full bg-[#F9FAFB] border border-[#E5E7EB] hover:bg-[#F3F4F6]">
                <span className="w-6 h-6 rounded-full bg-[#2E7D4F] text-white text-[10.5px] font-semibold flex items-center justify-center">{initials}</span>
                <span className="font-medium whitespace-nowrap hidden sm:inline max-w-[140px] truncate">{me?.name}</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#6B7280]" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 mt-1.5 w-56 bg-white border border-[#E5E7EB] rounded-lg shadow-lg py-1 z-50">
                  <div className="px-3.5 py-2 text-[12px] text-[#6B7280] border-b border-[#F3F4F6] truncate">{me?.email ?? me?.phone} · {me?.role}</div>
                  <button type="button" onClick={() => { setMenuOpen(false); setPw(true); }} className="w-full px-3.5 py-2 text-left text-[12.5px] hover:bg-[#F9FAFB] flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#17452C]" /> {t('sec.change.menu')}
                  </button>
                  <button type="button" onClick={() => { logout(); nav('/login'); }} className="w-full px-3.5 py-2 text-left text-[12.5px] hover:bg-[#F9FAFB] flex items-center gap-2">
                    <LogOut className="w-4 h-4 text-[#17452C]" /> {t('common.signout')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="flex-1 min-w-0 bg-[#F9FAFB] p-4 lg:p-6 w-full"><div className="max-w-[1500px] mx-auto"><SecurityGate>{children}</SecurityGate></div></main>
      </div>
      <CommandPalette open={cmd} onClose={() => setCmd(false)} items={all} />
      {pw && <ChangePassword onClose={() => setPw(false)} />}
    </div>
  );
}
