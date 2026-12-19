import { useState } from 'react';
import { api } from '../lib/api.ts';
import { TopHeader } from '../components/TopHeader.tsx';
import type { AuthUser, DecisionItem, TodayResponse, UserRole } from '../types/api.ts';

interface TodayPageProps {
  data: TodayResponse;
  onDataChange: (next: TodayResponse) => void;
  user: AuthUser;
  onSwitchRole: (role: UserRole) => void;
  onToggleSidebar: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning' | 'danger') => void;
}

type CategoryFilter = 'all' | 'emergency' | 'vehicles' | 'employee';

export function TodayPage({
  data,
  onDataChange,
  user,
  onSwitchRole,
  onToggleSidebar,
  onToast,
}: TodayPageProps) {
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const pendingDecisions = data.decisions.filter((d) => !d.resolved);
  const emergencyCount = pendingDecisions.filter((d) => d.category === 'emergency').length;
  const vehiclesCount = pendingDecisions.filter((d) => d.category === 'vehicles').length;
  const employeeCount = pendingDecisions.filter((d) => d.category === 'employee').length;

  const q = search.trim().toLowerCase();

  const matches = (d: DecisionItem) => {
    const catOk = filter === 'all' || d.category === filter;
    const textOk =
      !q ||
      `${d.title} ${d.summary} ${d.detail_lines.map((l) => l.text).join(' ')}`
        .toLowerCase()
        .includes(q);
    return catOk && textOk;
  };

  const groups: {
    priority: 3 | 2 | 1;
    title: string;
    badgeCls: string;
    borderCls: string;
    pillLabel: string;
  }[] = [
    {
      priority: 3,
      title: 'Priority 3 — Highest',
      badgeCls: 'bg-danger-container text-on-danger-container',
      borderCls: 'border-l-danger',
      pillLabel: 'Priority 3 • Highest',
    },
    {
      priority: 2,
      title: 'Priority 2 — Medium',
      badgeCls: 'bg-warning-container text-on-warning-container',
      borderCls: 'border-l-warning',
      pillLabel: 'Priority 2 • Medium',
    },
    {
      priority: 1,
      title: 'Priority 1 — Lowest',
      badgeCls: 'bg-light-primary-container text-light-on-primary-container',
      borderCls: 'border-l-brand-primary',
      pillLabel: 'Priority 1 • Lowest',
    },
  ];

  const handleResolve = async (item: DecisionItem, choice: 'primary' | 'secondary') => {
    setBusyId(item.id);
    try {
      const res = await api.resolveDecision(item.id, choice);
      onDataChange(res.today);
      onToast(
        `${choice === 'primary' ? item.primary_action_label : item.secondary_action_label} completed.`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update decision.', 'danger');
    } finally {
      setBusyId(null);
    }
  };

  const toggleExpand = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-light-surface-container-low">
      <TopHeader
        title="Today (Home) — Hub Operations"
        searchPlaceholder="Search decisions..."
        searchValue={search}
        onSearchChange={setSearch}
        user={user}
        onSwitchRole={onSwitchRole}
        onToggleSidebar={onToggleSidebar}
      />

      <main className="p-page-margin flex flex-col gap-gutter-xl">
        {/* Page Header & Priority Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h1 className="font-headline text-headline-md text-light-on-surface">
              Decisions Needing Approval
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm" role="tablist" aria-label="Filter decisions">
            {(
              [
                { id: 'all', label: `All (${pendingDecisions.length})` },
                { id: 'emergency', label: `Emergency (${emergencyCount})` },
                { id: 'vehicles', label: `Vehicles Attention (${vehiclesCount})` },
                { id: 'employee', label: `Employee (${employeeCount})` },
              ] as const
            ).map((btn) => {
              const active = filter === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setFilter(btn.id)}
                  className={
                    active
                      ? 'px-gutter-md py-gutter-xs rounded-full bg-brand-primary text-on-brand-primary font-label text-label-md transition-colors duration-state-change'
                      : 'px-gutter-md py-gutter-xs rounded-full bg-light-surface border border-card-border text-light-on-surface font-label text-label-md hover:bg-light-surface-container transition-colors duration-state-change'
                  }
                >
                  {btn.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Unified Priority-Based Approval Queue */}
        <div className="flex flex-col gap-gutter-xl">
          {groups.map((g) => {
            const visibleCards = pendingDecisions.filter(
              (d) => d.priority === g.priority && matches(d)
            );
            if (visibleCards.length === 0) return null;

            return (
              <section
                key={g.priority}
                className="bg-light-surface border border-card-border rounded-lg p-gutter-xl flex flex-col gap-gutter-md"
              >
                <div className="flex items-center justify-between gap-gutter-md">
                  <div className="flex items-center gap-gutter-sm">
                    <div
                      className={`w-8 h-8 rounded font-headline text-headline-sm flex items-center justify-center shrink-0 tabular-nums ${g.badgeCls}`}
                    >
                      {g.priority}
                    </div>
                    <div>
                      <h2 className="font-headline text-headline-sm text-light-on-surface">
                        {g.title}
                      </h2>
                    </div>
                  </div>
                  <span
                    className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm tabular-nums ${g.badgeCls}`}
                  >
                    {visibleCards.length} pending
                  </span>
                </div>

                <div className="flex flex-col gap-gutter-md">
                  {visibleCards.map((card) => {
                    const isOpen = Boolean(expanded[card.id]);
                    const isBusy = busyId === card.id;
                    return (
                      <article
                        key={card.id}
                        className={`bg-light-surface border border-card-border border-l-4 ${g.borderCls} rounded-lg p-gutter-lg flex flex-col gap-gutter-md`}
                      >
                        <div className="flex flex-col gap-gutter-xs">
                          <span
                            className={`inline-flex items-center gap-gutter-xs self-start px-gutter-sm py-0.5 rounded font-label text-label-sm tabular-nums ${g.badgeCls}`}
                          >
                            {g.pillLabel}
                          </span>
                          <h3 className="font-title text-title-md text-light-on-surface">
                            {card.title}
                          </h3>
                          <p className="font-body text-body-sm text-light-on-surface-variant">
                            {card.summary}
                          </p>
                        </div>

                        <footer className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-xs">
                          <div className="flex flex-wrap items-center gap-gutter-sm">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleResolve(card, 'primary')}
                              className="px-gutter-md py-gutter-xs rounded bg-brand-primary text-on-brand-primary font-label text-label-md hover:bg-action-primary transition-colors duration-state-change disabled:opacity-60"
                            >
                              {isBusy ? 'Saving...' : card.primary_action_label}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleResolve(card, 'secondary')}
                              className="px-gutter-md py-gutter-xs rounded bg-light-surface border border-card-border text-light-on-surface font-label text-label-md hover:bg-light-surface-container transition-colors duration-state-change disabled:opacity-60"
                            >
                              {card.secondary_action_label}
                            </button>
                          </div>
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            onClick={() => toggleExpand(card.id)}
                            className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded text-light-on-surface-variant hover:text-brand-primary hover:bg-light-surface-container font-label text-label-md transition-colors duration-state-change"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              info
                            </span>
                            <span>{isOpen ? 'Hide Details' : 'Know More'}</span>
                          </button>
                        </footer>

                        {isOpen ? (
                          <div className="pt-gutter-sm border-t border-card-border font-body text-body-sm text-light-on-surface-variant flex flex-col gap-gutter-xs">
                            {card.detail_lines.map((line) => (
                              <div key={line.label}>
                                <span className="font-label text-light-on-surface">
                                  {line.label}
                                </span>{' '}
                                {line.text}
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}

          {pendingDecisions.length === 0 ? (
            <div className="bg-light-surface border border-card-border rounded-lg p-10 text-center">
              <span
                className="material-symbols-outlined text-headline-lg text-brand-primary mb-2"
                aria-hidden="true"
              >
                task_alt
              </span>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                All decisions approved for today
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                New breakdown alerts, rain overrides, and operator requests will appear here live.
              </p>
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}
