import type { RouteId } from '../types/api.ts';

interface SidebarProps {
  activeRoute: RouteId;
  onNavigate: (route: RouteId) => void;
  inboxCount: number;
  fleetAlertCount: number;
  onOpenCommandPalette: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed: boolean;
}

interface NavItem {
  id: RouteId;
  label: string;
  icon: string;
  badge?: number;
  badgeTone?: 'warning' | 'danger';
  showDownChevronOnActive?: boolean;
}

export function Sidebar({
  activeRoute,
  onNavigate,
  inboxCount,
  fleetAlertCount,
  onOpenCommandPalette,
  mobileOpen,
  onCloseMobile,
  collapsed,
}: SidebarProps) {
  const groups: { title: string; items: NavItem[] }[] = [
    {
      title: 'Operations',
      items: [
        { id: 'today', label: 'Today (Home)', icon: 'home', showDownChevronOnActive: true },
        { id: 'inbox', label: 'Inbox', icon: 'mail', badge: inboxCount, badgeTone: 'warning' },
        { id: 'schedule', label: 'Schedule', icon: 'calendar_month' },
        { id: 'queue', label: 'Waiting List', icon: 'format_list_numbered' },
      ],
    },
    {
      title: 'Fleet & Farmers',
      items: [
        { id: 'farmers', label: 'Farmers', icon: 'group' },
        { id: 'jobs', label: 'Jobs', icon: 'work' },
        {
          id: 'fleet',
          label: 'Vehicles',
          icon: 'local_shipping',
          badge: fleetAlertCount,
          badgeTone: 'danger',
        },
      ],
    },
    {
      title: 'Finance',
      items: [
        { id: 'khata', label: 'Payments', icon: 'receipt_long' },
        { id: 'analytics', label: 'Reports', icon: 'bar_chart' },
      ],
    },
  ];

  const handleNav = (id: RouteId) => {
    onNavigate(id);
    onCloseMobile();
  };

  if (collapsed) {
    return null;
  }

  const content = (
    <aside className="w-[244px] shrink-0 bg-sidebar-bg border-r border-card-border text-sidebar-text flex flex-col justify-between min-h-screen select-none">
      <div className="flex flex-col">
        {/* Brand Switcher */}
        <div className="flex items-center justify-between px-gutter-lg py-gutter-lg">
          <button
            type="button"
            onClick={() => handleNav('today')}
            className="flex items-center gap-gutter-sm text-left"
          >
            <div className="w-8 h-8 rounded bg-brand-primary flex items-center justify-center text-on-brand-primary shadow-sm shrink-0">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                agriculture
              </span>
            </div>
            <div>
              <div className="font-headline text-title-md text-light-on-surface leading-tight">
                Dharti Hub
              </div>
              <div className="font-body text-body-sm text-sidebar-muted">
                Indore • Agri Rentals
              </div>
            </div>
          </button>
          <span
            className="material-symbols-outlined text-title-md text-sidebar-muted"
            aria-hidden="true"
          >
            unfold_more
          </span>
        </div>

        {/* Sidebar Search */}
        <div className="px-gutter-md pb-gutter-md">
          <div className="relative flex items-center">
            <span
              className="material-symbols-outlined text-title-md text-sidebar-muted absolute left-2.5 pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="text"
              readOnly
              onClick={onOpenCommandPalette}
              placeholder="Search apps & jobs..."
              className="w-full pl-8 pr-10 py-1.5 rounded bg-light-surface-container-lowest border border-card-border font-body text-body-sm text-light-on-surface placeholder:text-sidebar-muted focus:outline-none focus:border-brand-primary focus-visible:ring-2 focus-visible:ring-light-primary cursor-pointer"
            />
            <span className="absolute right-2 px-1.5 py-0.5 rounded bg-light-surface-container border border-card-border font-label text-label-sm text-light-on-surface-variant pointer-events-none">
              ⌘K
            </span>
          </div>
        </div>

        {/* Grouped Primary Navigation */}
        <nav className="flex flex-col gap-gutter-lg px-gutter-md" aria-label="Main Navigation">
          {groups.map((group) => (
            <div key={group.title} className="flex flex-col gap-gutter-xs">
              <div className="px-gutter-sm font-label text-label-sm text-light-on-surface">
                {group.title}
              </div>
              {group.items.map((item) => {
                const isActive = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full flex items-center justify-between px-gutter-sm py-gutter-sm rounded transition-colors duration-state-change text-left ${
                      isActive
                        ? 'bg-sidebar-active text-brand-primary font-label text-label-lg'
                        : 'text-sidebar-text hover:bg-sidebar-active'
                    }`}
                  >
                    <span className="flex items-center gap-gutter-sm">
                      <span
                        className={`material-symbols-outlined text-title-md ${
                          isActive ? 'text-brand-primary' : 'text-sidebar-muted'
                        }`}
                        aria-hidden="true"
                      >
                        {item.icon}
                      </span>
                      <span className="font-label text-label-lg">{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 ? (
                      <span
                        className={`px-1.5 py-0.5 rounded font-label text-label-sm tabular-nums ${
                          item.badgeTone === 'danger'
                            ? 'bg-danger-container text-on-danger-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {item.badge}
                      </span>
                    ) : isActive && item.showDownChevronOnActive ? (
                      <span
                        className="material-symbols-outlined text-body-md text-brand-primary"
                        aria-hidden="true"
                      >
                        keyboard_arrow_down
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </div>

      {/* Footer Links */}
      <div className="flex flex-col gap-gutter-xs p-gutter-md border-t border-card-border">
        <button
          type="button"
          onClick={() => handleNav('settings')}
          className={`w-full flex items-center justify-between px-gutter-sm py-gutter-sm rounded transition-colors duration-state-change text-left ${
            activeRoute === 'settings'
              ? 'bg-sidebar-active text-brand-primary'
              : 'text-sidebar-text hover:bg-sidebar-active'
          }`}
        >
          <span className="flex items-center gap-gutter-sm">
            <span
              className={`material-symbols-outlined text-title-md ${
                activeRoute === 'settings' ? 'text-brand-primary' : 'text-sidebar-muted'
              }`}
              aria-hidden="true"
            >
              settings
            </span>
            <span className="font-label text-label-lg">Settings</span>
          </span>
          <span
            className="material-symbols-outlined text-body-md text-sidebar-muted"
            aria-hidden="true"
          >
            chevron_right
          </span>
        </button>
        <button
          type="button"
          onClick={() => handleNav('help')}
          className={`w-full flex items-center justify-between px-gutter-sm py-gutter-sm rounded transition-colors duration-state-change text-left ${
            activeRoute === 'help'
              ? 'bg-sidebar-active text-brand-primary'
              : 'text-sidebar-text hover:bg-sidebar-active'
          }`}
        >
          <span className="flex items-center gap-gutter-sm">
            <span
              className={`material-symbols-outlined text-title-md ${
                activeRoute === 'help' ? 'text-brand-primary' : 'text-sidebar-muted'
              }`}
              aria-hidden="true"
            >
              help
            </span>
            <span className="font-label text-label-lg">Help</span>
          </span>
          <span
            className="material-symbols-outlined text-body-md text-sidebar-muted"
            aria-hidden="true"
          >
            chevron_right
          </span>
        </button>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:flex shrink-0">{content}</div>
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/30" onClick={onCloseMobile} />
          <div className="relative z-10 h-full overflow-y-auto bg-sidebar-bg shadow-xl">
            {content}
          </div>
        </div>
      ) : null}
    </>
  );
}
