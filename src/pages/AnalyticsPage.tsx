import { useState, useEffect } from 'react';
import { api } from '../lib/api.ts';
import { formatINR } from '../lib/format.ts';
import { TopHeader } from '../components/TopHeader.tsx';
import type { AnalyticsResponse, AuthUser, RouteId, UserRole } from '../types/api.ts';

interface AnalyticsPageProps {
  user: AuthUser;
  onSwitchRole: (role: UserRole) => void;
  onToggleSidebar: () => void;
  onNavigate: (route: RouteId) => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning' | 'danger') => void;
}

type AnalyticsTab = 'fleet' | 'dues' | 'payments';

export function AnalyticsPage({
  user,
  onSwitchRole,
  onToggleSidebar,
  onNavigate,
  onToast,
}: AnalyticsPageProps) {
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [tab, setTab] = useState<AnalyticsTab>('fleet');
  const [season, setSeason] = useState('Kharif 2026');
  const [village, setVillage] = useState('All 40 Villages');
  const [machine, setMachine] = useState('All Machines');

  useEffect(() => {
    api
      .getAnalytics({ season, village, machine })
      .then(setData)
      .catch((err) => onToast(err instanceof Error ? err.message : 'Failed to load reports.', 'danger'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season, village, machine]);

  const fleetRows = (data?.fleet_rows || []).filter(
    (r) => machine === 'All Machines' || r.asset === machine
  );
  const villageRows = (data?.village_rows || []).filter(
    (r) => village === 'All 40 Villages' || r.village === village
  );

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-light-surface-container-low">
      <TopHeader
        title="Reports — Financial Performance"
        user={user}
        onSwitchRole={onSwitchRole}
        onToggleSidebar={onToggleSidebar}
      />

      <main className="p-page-margin flex flex-col gap-section">
        {/* Page Title, Filters & Actions */}
        <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
          <div>
            <h1 className="font-headline text-headline-md text-light-on-surface">
              Financial Performance
            </h1>
            <div className="flex flex-wrap items-center gap-gutter-sm mt-gutter-sm">
              <select
                value={season}
                onChange={(e) => setSeason(e.target.value)}
                aria-label="Select season"
                className="px-gutter-md py-1 rounded-full border border-card-border bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container transition-colors"
              >
                <option value="Kharif 2026">Kharif 2026</option>
                <option value="Rabi 2025-26">Rabi 2025-26</option>
              </select>
              <select
                value={village}
                onChange={(e) => setVillage(e.target.value)}
                aria-label="Select village"
                className="px-gutter-md py-1 rounded-full border border-card-border bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container transition-colors"
              >
                <option value="All 40 Villages">All 40 Villages</option>
                <option value="Rampur">Rampur</option>
                <option value="Kampel">Kampel</option>
                <option value="Bicholi">Bicholi</option>
                <option value="Sanwer">Sanwer</option>
              </select>
              <select
                value={machine}
                onChange={(e) => setMachine(e.target.value)}
                aria-label="Select machine"
                className="px-gutter-md py-1 rounded-full border border-card-border bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container transition-colors"
              >
                <option value="All Machines">All Machines</option>
                <option value="T-01">T-01</option>
                <option value="T-02">T-02</option>
                <option value="CH-01">CH-01</option>
                <option value="CH-02">CH-02</option>
              </select>
            </div>
          </div>
          <div className="flex items-center gap-gutter-sm shrink-0">
            <button
              type="button"
              onClick={async () => {
                await api.downloadCsv('analytics');
                onToast('Exported Financial Performance CSV.', 'success');
              }}
              className="px-gutter-md py-gutter-sm rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container transition-colors duration-state-change"
            >
              Export Report
            </button>
            <button
              type="button"
              onClick={() => onNavigate('khata')}
              className="px-gutter-md py-gutter-sm rounded bg-action-green text-on-action-green font-label text-label-md hover:bg-brand-green transition-colors duration-state-change"
            >
              Record Payment
            </button>
          </div>
        </div>

        {/* 4 Soft, Airy Summary KPIs */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg flex flex-col gap-gutter-xs">
            <div className="font-label text-label-sm text-light-on-surface-variant">
              Revenue Earned
            </div>
            <div className="font-headline text-headline-md text-light-on-surface tabular-nums">
              {formatINR(data?.revenue_earned_paise ?? 127040000)}
            </div>
            <div className="font-body text-body-sm text-brand-green">+18% vs last season</div>
          </article>
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg flex flex-col gap-gutter-xs">
            <div className="font-label text-label-sm text-light-on-surface-variant">
              Collected Payments
            </div>
            <div className="font-headline text-headline-md text-light-on-surface tabular-nums">
              {formatINR(data?.collected_paise ?? 92400000)}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {data?.collection_pct ?? 72.7}% of invoiced
            </div>
          </article>
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg flex flex-col gap-gutter-xs">
            <div className="font-label text-label-sm text-light-on-surface-variant">
              Outstanding Dues
            </div>
            <div className="font-headline text-headline-md text-light-on-surface tabular-nums">
              {formatINR(data?.outstanding_paise ?? 34640000)}
            </div>
            <div className="font-body text-body-sm text-warning tabular-nums">
              {data?.credit_pct ?? 27.3}% on Khata credit
            </div>
          </article>
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg flex flex-col gap-gutter-xs">
            <div className="font-label text-label-sm text-light-on-surface-variant">
              Net Contribution
            </div>
            <div className="font-headline text-headline-md text-action-green tabular-nums">
              {formatINR(data?.net_contribution_paise ?? 88830000)}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              After {formatINR(data?.running_cost_paise ?? 38210000)} running costs
            </div>
          </article>
        </section>

        {/* Progressive Disclosure Tabs */}
        <section className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col gap-gutter-lg">
          <div className="flex flex-wrap items-center justify-between gap-gutter-md border-b border-card-border pb-gutter-md">
            <div className="flex flex-wrap items-center gap-gutter-sm" role="tablist" aria-label="Analytics views">
              {(
                [
                  { id: 'fleet', label: 'Fleet Earnings' },
                  { id: 'dues', label: 'Dues & Villages' },
                  { id: 'payments', label: 'Recent Payments' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={
                    tab === t.id
                      ? 'px-gutter-md py-gutter-xs rounded-full bg-brand-green text-on-brand-green font-label text-label-md transition-colors duration-state-change'
                      : 'px-gutter-md py-gutter-xs rounded-full bg-light-surface border border-card-border text-light-on-surface font-label text-label-md hover:bg-light-surface-container transition-colors duration-state-change'
                  }
                >
                  {t.label}
                </button>
              ))}
            </div>
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              Fleet utilisation: {data?.fleet_utilisation_pct ?? 68.4}% (
              {data?.fleet_hours_label ?? '1,642 / 2,400 hrs'})
            </span>
          </div>

          {tab === 'fleet' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[560px]">
                <thead className="border-b border-card-border font-label text-label-sm text-light-on-surface-variant">
                  <tr>
                    <th className="py-gutter-sm">Asset</th>
                    <th className="py-gutter-sm">Machine &amp; Hours</th>
                    <th className="py-gutter-sm text-right">Revenue</th>
                    <th className="py-gutter-sm text-right">Running Cost</th>
                    <th className="py-gutter-sm text-right">Net Contribution</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-card-border font-body text-body-md tabular-nums">
                  {fleetRows.map((row) => (
                    <tr key={row.id}>
                      <td className="py-gutter-md font-label text-light-on-surface">{row.asset}</td>
                      <td className="py-gutter-md text-light-on-surface">
                        {row.machine_label}{' '}
                        <span className="text-body-sm text-light-on-surface-variant ml-1">
                          • {row.hours_label}
                        </span>
                      </td>
                      <td className="py-gutter-md text-right text-light-on-surface">
                        {formatINR(row.revenue_paise)}
                      </td>
                      <td className="py-gutter-md text-right text-light-on-surface-variant">
                        {formatINR(row.cost_paise)}
                      </td>
                      <td className="py-gutter-md text-right">
                        <span className="px-gutter-sm py-0.5 rounded-full bg-light-primary-container text-action-green font-label text-label-sm">
                          {formatINR(row.net_paise)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {tab === 'dues' ? (
            <div className="flex flex-col gap-gutter-lg">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md tabular-nums">
                <div className="bg-light-surface-container-low border border-card-border rounded-lg p-gutter-md">
                  <div className="font-body text-body-sm text-light-on-surface-variant">
                    0–30 days
                  </div>
                  <div className="font-title text-title-md text-action-green mt-1">
                    {formatINR(data?.ageing.d0_30_paise ?? 24240000)}{' '}
                    <span className="text-body-sm font-body text-light-on-surface-variant">
                      (70%)
                    </span>
                  </div>
                </div>
                <div className="bg-light-surface-container-low border border-card-border rounded-lg p-gutter-md">
                  <div className="font-body text-body-sm text-light-on-surface-variant">
                    31–60 days
                  </div>
                  <div className="font-title text-title-md text-warning mt-1">
                    {formatINR(data?.ageing.d31_60_paise ?? 8400000)}{' '}
                    <span className="text-body-sm font-body text-light-on-surface-variant">
                      (24%)
                    </span>
                  </div>
                </div>
                <div className="bg-light-surface-container-low border border-card-border rounded-lg p-gutter-md">
                  <div className="font-body text-body-sm text-light-on-surface-variant">
                    60+ days (Overdue)
                  </div>
                  <div className="font-title text-title-md text-danger mt-1">
                    {formatINR(data?.ageing.d60_plus_paise ?? 2000000)}{' '}
                    <span className="text-body-sm font-body text-light-on-surface-variant">
                      (6%)
                    </span>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[480px]">
                  <thead className="border-b border-card-border font-label text-label-sm text-light-on-surface-variant">
                    <tr>
                      <th className="py-gutter-sm">Village</th>
                      <th className="py-gutter-sm text-right">Earned</th>
                      <th className="py-gutter-sm text-right">Collected</th>
                      <th className="py-gutter-sm text-right">Dues</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-card-border font-body text-body-md tabular-nums">
                    {villageRows.map((v) => (
                      <tr key={v.village}>
                        <td className="py-gutter-md font-label text-light-on-surface">
                          {v.village}
                        </td>
                        <td className="py-gutter-md text-right">{formatINR(v.earned_paise)}</td>
                        <td className="py-gutter-md text-right">{formatINR(v.collected_paise)}</td>
                        <td className="py-gutter-md text-right text-light-on-surface-variant">
                          {formatINR(v.dues_paise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {tab === 'payments' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[540px]">
                <thead className="border-b border-card-border font-label text-label-sm text-light-on-surface-variant">
                  <tr>
                    <th className="py-gutter-sm">Date</th>
                    <th className="py-gutter-sm">Farmer</th>
                    <th className="py-gutter-sm text-right">Amount</th>
                    <th className="py-gutter-sm">Method</th>
                    <th className="py-gutter-sm">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-card-border font-body text-body-md tabular-nums">
                  {(data?.recent_payments || []).map((p) => (
                    <tr key={p.id}>
                      <td className="py-gutter-md text-light-on-surface-variant">{p.date_label}</td>
                      <td className="py-gutter-md font-label text-light-on-surface">
                        {p.farmer_label}
                      </td>
                      <td
                        className={`py-gutter-md text-right font-label ${
                          p.is_reversal ? 'text-danger' : ''
                        }`}
                      >
                        {formatINR(p.amount_paise)}
                      </td>
                      <td className="py-gutter-md text-light-on-surface-variant">{p.method}</td>
                      <td
                        className={`py-gutter-md ${
                          p.is_reversal
                            ? 'text-danger'
                            : p.status === 'Settled'
                              ? 'text-action-green'
                              : 'text-light-on-surface-variant'
                        }`}
                      >
                        {p.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      </main>
    </div>
  );
}
