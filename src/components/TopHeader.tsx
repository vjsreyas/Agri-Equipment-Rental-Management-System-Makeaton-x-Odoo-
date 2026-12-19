import { useState, useRef, useEffect } from 'react';
import type { ReactNode } from 'react';
import type { AuthUser, UserRole } from '../types/api.ts';

interface TopHeaderProps {
  title: string;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchWidthClass?: string;
  rightControls?: ReactNode;
  user: AuthUser;
  onSwitchRole: (role: UserRole) => void;
  onToggleSidebar: () => void;
  hideProfilePill?: boolean;
  isHeading?: boolean;
}

const ROLE_OPTIONS: { role: UserRole; label: string; sub: string }[] = [
  { role: 'manager', label: 'VJ (Manager)', sub: 'manager@dharti.local' },
  { role: 'owner', label: 'Arvind Patel (Owner)', sub: 'owner@dharti.local' },
  { role: 'mechanic', label: 'Ashok Sharma (Mechanic)', sub: 'mechanic@dharti.local' },
  { role: 'operator', label: 'Suresh Yadav (OP-04)', sub: '+919000000104 • PIN 1234' },
];

export function TopHeader({
  title,
  searchPlaceholder,
  searchValue = '',
  onSearchChange,
  searchWidthClass = 'w-64',
  rightControls,
  user,
  onSwitchRole,
  onToggleSidebar,
  hideProfilePill = false,
  isHeading = false,
}: TopHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const displayName = user.role === 'manager' ? 'VJ (Manager)' : user.name;

  return (
    <header className="bg-light-surface border-b border-card-border px-page-margin py-gutter-md flex items-center justify-between gap-gutter-lg flex-wrap lg:flex-nowrap shrink-0">
      <div className="flex items-center gap-gutter-md min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle sidebar"
          className="inline-flex items-center justify-center rounded p-1 text-sidebar-muted hover:text-light-on-surface hover:bg-light-surface-container transition-colors duration-state-change"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            dock_to_left
          </span>
        </button>
        <span className="h-4 w-px bg-card-border shrink-0" aria-hidden="true" />
        {isHeading ? (
          <h1 className="font-title text-title-md text-light-on-surface truncate">{title}</h1>
        ) : (
          <span className="font-title text-title-md text-light-on-surface truncate">{title}</span>
        )}
      </div>

      <div className="flex items-center gap-gutter-sm flex-wrap">
        {searchPlaceholder && onSearchChange ? (
          <div className={`relative ${searchWidthClass}`}>
            <span
              className="material-symbols-outlined text-title-md text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="text"
              value={searchValue}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full pl-9 pr-3 py-1 rounded bg-light-surface-container-low border border-card-border font-body text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-brand-primary focus-visible:ring-2 focus-visible:ring-light-primary"
            />
          </div>
        ) : null}

        {rightControls}

        {!hideProfilePill ? (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-1 rounded-full bg-light-surface-container-low border border-card-border font-label text-label-md text-light-on-surface hover:bg-light-surface-container transition-colors duration-state-change"
            >
              <span
                className="material-symbols-outlined text-title-md text-brand-primary"
                aria-hidden="true"
              >
                account_circle
              </span>
              <span>{displayName}</span>
            </button>

            {menuOpen ? (
              <div className="absolute right-0 mt-1.5 w-64 rounded-lg bg-light-surface border border-card-border shadow-lg z-40 py-1">
                <div className="px-3 py-2 border-b border-card-border">
                  <div className="font-label text-label-sm text-light-on-surface-variant">
                    Switch Demo Role (JWT Auth)
                  </div>
                </div>
                {ROLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.role}
                    type="button"
                    onClick={() => {
                      onSwitchRole(opt.role);
                      setMenuOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between hover:bg-light-surface-container-low ${
                      user.role === opt.role ? 'bg-light-primary-container' : ''
                    }`}
                  >
                    <div>
                      <div className="font-label text-label-md text-light-on-surface">
                        {opt.label}
                      </div>
                      <div className="font-body text-body-sm text-light-on-surface-variant">
                        {opt.sub}
                      </div>
                    </div>
                    {user.role === opt.role ? (
                      <span
                        className="material-symbols-outlined text-title-md text-brand-primary"
                        aria-hidden="true"
                      >
                        check
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </header>
  );
}
