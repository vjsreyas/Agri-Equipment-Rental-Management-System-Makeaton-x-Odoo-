import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarRange,
  ChevronDown,
  ClipboardCheck,
  CloudRain,
  HelpCircle,
  Home,
  Inbox,
  ListOrdered,
  Menu,
  PanelLeft,
  Search,
  Settings,
  Smartphone,
  FileText,
  Tractor,
  Users,
  Wrench,
  X,
  Hammer,
} from 'lucide-react';

export type ScreenId =
  | 'today'
  | 'inbox'
  | 'board'
  | 'queue'
  | 'farmers'
  | 'jobs'
  | 'fleet'
  | 'khata'
  | 'analytics'
  | 'operator';

interface NavItem {
  id: ScreenId | 'tools' | 'settings' | 'support';
  label: string;
  sub?: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  implemented: boolean;
}

export function Layout({
  active,
  onNavigate,
  surgeEnabled,
  onToggleSurge,
  onOpenBillPreview,
  onUnprovidedNotice,
  children,
}: {
  active: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  surgeEnabled: boolean;
  onToggleSurge: () => void;
  onOpenBillPreview: () => void;
  onUnprovidedNotice: (label: string) => void;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const navItems: NavItem[] = [
    { id: 'today', label: 'Today (Home)', icon: Home, implemented: true },
    {
      id: 'inbox',
      label: 'Inbox',
      sub: active === 'jobs' || active === 'queue' || active === 'board' || active === 'analytics' ? '2 unhandled, 5 drafts' : undefined,
      icon: Inbox,
      implemented: true,
    },
    { id: 'board', label: 'Schedule Board', icon: CalendarRange, implemented: true },
    { id: 'queue', label: 'Queue (Surge)', icon: ListOrdered, implemented: true },
    { id: 'farmers', label: 'Farmers', icon: Users, implemented: true },
    { id: 'jobs', label: 'Jobs', badge: active === 'farmers' ? '8' : undefined, icon: ClipboardCheck, implemented: true },
    { id: 'tools', label: 'Tools', badge: active === 'farmers' ? '14' : undefined, icon: Hammer, implemented: false },
    { id: 'fleet', label: 'Fleet', icon: Wrench, implemented: true },
    { id: 'khata', label: 'Khata', icon: BookOpen, implemented: true },
    { id: 'analytics', label: 'Owner Analytics', icon: BarChart3, implemented: true },
  ];

  const handleSelect = (item: NavItem) => {
    if (!item.implemented) {
      onUnprovidedNotice(item.label);
      return;
    }
    onNavigate(item.id as ScreenId);
    setMobileOpen(false);
  };

  const showSearchInHeader = active === 'today' || active === 'queue';

  const sidebarContent = (
    <div className="h-full flex flex-col bg-[#163F2E] text-white select-none">
      {/* Brand header matching screenshots */}
      <div className="px-4 py-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => { onNavigate('today'); setMobileOpen(false); }}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left"
        >
          <Tractor className="w-7 h-7 text-white shrink-0 stroke-[1.75]" />
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-[15px] font-semibold leading-tight tracking-tight truncate">Dharti Agri Rentals</div>
              <div className="text-[11px] text-white/65 truncate mt-0.5">Indore Hub • 19 Dec 2026</div>
            </div>
          )}
        </button>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="hidden lg:flex p-1 rounded text-white/65 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          aria-label="Toggle sidebar"
        >
          <PanelLeft className="w-4 h-4" />
        </button>
        <button type="button" onClick={() => setMobileOpen(false)} className="lg:hidden p-1 text-white/70 hover:text-white">
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Navigation */}
      <nav className="flex-1 py-3 pl-3 pr-0 space-y-1 overflow-y-auto scrollbar-thin">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item)}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-[13.5px] font-medium transition-colors cursor-pointer ${
                isActive
                  ? 'sidebar-active-notch font-semibold'
                  : item.implemented
                    ? 'text-white/80 hover:text-white hover:bg-white/8 rounded-l-full'
                    : 'text-white/45 hover:text-white/70 rounded-l-full'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-[17px] h-[17px] shrink-0" />
                {!collapsed && (
                  <span className="min-w-0 text-left">
                    <span className="block truncate leading-snug">
                      {item.label}
                      {item.badge ? <span className="ml-1.5 opacity-80 font-mono text-[12px]">[{item.badge}]</span> : null}
                    </span>
                    {item.sub && !isActive && (
                      <span className="block text-[10.5px] text-white/60 font-normal truncate mt-0.5">{item.sub}</span>
                    )}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Settings & Support matching screenshots (no unprovided screens created) */}
      <div className="py-3 pl-3 pr-0 space-y-0.5 border-t border-white/10">
        <button
          type="button"
          onClick={() => onUnprovidedNotice('Settings')}
          className="w-full flex items-center gap-3 px-3.5 py-2 text-[13px] font-medium text-white/60 hover:text-white/85 rounded-l-full cursor-pointer"
        >
          <Settings className="w-[16px] h-[16px] shrink-0" />
          {!collapsed && <span>Settings</span>}
        </button>
        <button
          type="button"
          onClick={() => onUnprovidedNotice('Support')}
          className="w-full flex items-center gap-3 px-3.5 py-2 text-[13px] font-medium text-white/60 hover:text-white/85 rounded-l-full cursor-pointer"
        >
          <HelpCircle className="w-[16px] h-[16px] shrink-0" />
          {!collapsed && <span>Support</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F9F6]">
      <aside className={`hidden lg:block shrink-0 transition-all duration-150 ${collapsed ? 'w-[70px]' : 'w-[228px]'}`}>
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden bg-[#0E291E]/50" onClick={() => setMobileOpen(false)}>
          <div className="w-[240px] h-full" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Global Top Header Bar matching screenshots */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#E2E7E1] px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button type="button" onClick={() => setMobileOpen(true)} className="lg:hidden p-1.5 rounded-lg border border-[#E2E7E1] text-[#141E19]">
              <Menu className="w-4 h-4" />
            </button>
            {showSearchInHeader ? (
              <div className="relative max-w-sm w-full hidden sm:block">
                <Search className="w-4 h-4 text-[#718077] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  placeholder={active === 'queue' ? 'Search waitlist, farmer, village...' : 'Search jobs, farmers, villages...'}
                  className="w-full pl-9 pr-3 py-1.5 text-[13px] bg-[#F7F9F6] border border-[#E2E7E1] rounded-lg outline-none focus:border-[#163F2E] focus:bg-white"
                />
              </div>
            ) : (
              <div className="hidden sm:block text-[13px] text-[#718077]">
                Indore Hub • Saturday, 19 Dec 2026
              </div>
            )}
          </div>

          {/* Right status metrics strip matching screenshots */}
          <div className="flex items-center gap-3 shrink-0 text-[12.5px]">
            <div className="hidden md:flex items-center gap-3 text-[#2F3E36] bg-[#F7F9F6] border border-[#E2E7E1] rounded-full px-3.5 py-1.5">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-[#22A06B]" />
                <span className="font-medium">10 Operators</span>
              </span>
              <span className="text-[#CBD4CA]">|</span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <Tractor className="w-3.5 h-3.5 text-[#4E5D55]" />
                <span className="font-medium">8/8 Tractors</span>
              </span>
              <span className="text-[#CBD4CA]">|</span>
              <button
                type="button"
                onClick={onToggleSurge}
                className="inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:text-[#163F2E]"
              >
                <CloudRain className={`w-3.5 h-3.5 ${surgeEnabled ? 'text-[#2563EB]' : 'text-[#718077]'}`} />
                <span className="font-medium">Sowing Surge: {surgeEnabled ? 'ON (100mm rain)' : 'OFF'}</span>
              </button>
            </div>

            {/* User / Mobile Screen switcher menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="inline-flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full bg-[#F7F9F6] border border-[#E2E7E1] hover:border-[#CBD4CA] cursor-pointer"
              >
                <span className="w-6 h-6 rounded-full bg-[#163F2E] text-white text-[10.5px] font-semibold flex items-center justify-center">
                  VJ
                </span>
                <span className="font-medium text-[#141E19] whitespace-nowrap">VJ (Manager)</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#718077]" />
              </button>

              {menuOpen && (
                <div
                  className="absolute right-0 mt-1.5 w-52 bg-white border border-[#E2E7E1] rounded-xl shadow-lg py-1.5 z-50"
                  onMouseLeave={() => setMenuOpen(false)}
                >
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); onNavigate('operator'); }}
                    className="w-full px-3.5 py-2 text-left text-[12.5px] text-[#141E19] hover:bg-[#F7F9F6] flex items-center gap-2 cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4 text-[#163F2E]" />
                    Operator Mobile App
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); onOpenBillPreview(); }}
                    className="w-full px-3.5 py-2 text-left text-[12.5px] text-[#141E19] hover:bg-[#F7F9F6] flex items-center gap-2 cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-[#163F2E]" />
                    Public Digital Bill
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
