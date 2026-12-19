import { useState, useEffect, useRef } from 'react';
import type { RouteId } from '../types/api.ts';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (route: RouteId) => void;
}

const ITEMS: { id: RouteId; label: string; group: string; icon: string; keywords: string }[] = [
  { id: 'today', label: 'Today (Home) — Decisions', group: 'Operations', icon: 'home', keywords: 'approvals priority emergency home' },
  { id: 'inbox', label: 'Inbox — Unified Intake & Slot Picker', group: 'Operations', icon: 'mail', keywords: 'whatsapp voice missed call slots booking' },
  { id: 'schedule', label: 'Schedule Board — Gantt & Capacity', group: 'Operations', icon: 'calendar_month', keywords: 'gantt calendar drivers tractors timeline' },
  { id: 'queue', label: 'Waiting List — Fair Queue & Surge', group: 'Operations', icon: 'format_list_numbered', keywords: 'waitlist fifo override surge' },
  { id: 'farmers', label: 'Farmers & Registered Fields CRM', group: 'Fleet & Farmers', icon: 'group', keywords: 'crm bigha acres ramu kisan fields' },
  { id: 'jobs', label: 'Jobs — Live Operations', group: 'Fleet & Farmers', icon: 'work', keywords: 'kanban dispatch meter otp breakdown' },
  { id: 'fleet', label: 'Fleet — Health, Maintenance & Parts', group: 'Fleet & Farmers', icon: 'local_shipping', keywords: 'vehicles tractors combine ch-01 parts diesel' },
  { id: 'khata', label: 'Khata — Payments, Dues & Ledger', group: 'Finance', icon: 'receipt_long', keywords: 'cash upi dues invoices ledger reversal' },
  { id: 'analytics', label: 'Reports — Financial Performance', group: 'Finance', icon: 'bar_chart', keywords: 'revenue profit kharif utilisation csv' },
  { id: 'settings', label: 'Hub Settings & Tariffs', group: 'System', icon: 'settings', keywords: 'tariffs units templates integrations' },
  { id: 'help', label: 'Help & API Reference', group: 'System', icon: 'help', keywords: 'support docs demo logins api' },
];

export function CommandPalette({ open, onClose, onNavigate }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filtered = q
    ? ITEMS.filter((it) => `${it.label} ${it.group} ${it.keywords}`.toLowerCase().includes(q))
    : ITEMS;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/35">
      <div className="fixed inset-0" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg bg-light-surface border border-card-border rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-card-border">
          <span className="material-symbols-outlined text-title-md text-sidebar-muted" aria-hidden="true">
            search
          </span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to screen, feature, or report..."
            className="flex-1 bg-transparent text-body-md text-light-on-surface placeholder:text-sidebar-muted focus:outline-none"
          />
          <span className="px-1.5 py-0.5 rounded bg-light-surface-container border border-card-border font-label text-label-sm text-light-on-surface-variant">
            ESC
          </span>
        </div>
        <div className="max-h-80 overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <div className="px-4 py-6 text-center text-body-sm text-light-on-surface-variant">
              No matching views found.
            </div>
          ) : (
            filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  onClose();
                }}
                className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-light-surface-container-low transition-colors text-left"
              >
                <span className="flex items-center gap-3">
                  <span className="material-symbols-outlined text-title-md text-brand-primary" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="font-label text-label-md text-light-on-surface">{item.label}</span>
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">{item.group}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
