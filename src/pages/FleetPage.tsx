import { useState, useEffect } from 'react';
import { api } from '../lib/api.ts';
import { formatINR } from '../lib/format.ts';
import { TopHeader } from '../components/TopHeader.tsx';
import { Modal } from '../components/Modal.tsx';
import type {
  AuthUser,
  FleetAsset,
  FuelLog,
  MaintenanceTicket,
  PartItem,
  SmallTool,
  UserRole,
} from '../types/api.ts';

interface FleetPageProps {
  user: AuthUser;
  onSwitchRole: (role: UserRole) => void;
  onToggleSidebar: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning' | 'danger') => void;
  onRefreshGlobal: () => void;
}

type FleetTab = 'health' | 'tickets' | 'parts' | 'diesel';

export function FleetPage({
  user,
  onSwitchRole,
  onToggleSidebar,
  onToast,
  onRefreshGlobal,
}: FleetPageProps) {
  const [tab, setTab] = useState<FleetTab>('health');
  const [assets, setAssets] = useState<FleetAsset[]>([]);
  const [tickets, setTickets] = useState<MaintenanceTicket[]>([]);
  const [parts, setParts] = useState<PartItem[]>([]);
  const [tools, setTools] = useState<SmallTool[]>([]);
  const [fuel, setFuel] = useState<FuelLog[]>([]);
  const [totalAssets, setTotalAssets] = useState(17);

  const [ticketModalOpen, setTicketModalOpen] = useState(false);
  const [ticketForm, setTicketForm] = useState({
    machine_code: 'T-07',
    issue: '',
    mechanic: 'Ashok Sharma',
    cost_rupees: '2400',
  });

  const [fuelModalOpen, setFuelModalOpen] = useState(false);
  const [fuelForm, setFuelForm] = useState({
    machine_code: 'T-01',
    operator_name: 'Suresh Yadav',
    liters: '40',
    meter_reading: '1,425.0 hrs',
  });

  const loadFleet = async () => {
    try {
      const res = await api.getFleet();
      setAssets(res.assets);
      setTickets(res.tickets);
      setParts(res.parts);
      setTools(res.tools);
      setFuel(res.fuel);
      setTotalAssets(res.total_assets);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load fleet data.', 'danger');
    }
  };

  useEffect(() => {
    loadFleet();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const needsWork = assets.filter((a) => a.status !== 'ok');
  const okAssets = assets.filter((a) => a.status === 'ok');
  const openTickets = tickets.filter((t) => t.status !== 'released');
  const activeTicket = openTickets[0];
  const lowStockParts = parts.filter((p) => p.qty_on_hand <= p.reorder_level);
  const breakdownCount = assets.filter((a) => a.status === 'breakdown').length;
  const overdueCount = assets.filter((a) => a.status === 'service_overdue').length;

  const handleRelease = async (ticket: MaintenanceTicket) => {
    try {
      await api.releaseTicket(ticket.id);
      onToast(`${ticket.machine_code} released back to fleet schedule!`, 'success');
      await loadFleet();
      onRefreshGlobal();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to release machine.', 'danger');
    }
  };

  const handleCreateTicket = async () => {
    if (!ticketForm.issue.trim()) {
      onToast('Describe the issue before logging ticket.', 'warning');
      return;
    }
    try {
      await api.createTicket({
        machine_code: ticketForm.machine_code,
        issue: ticketForm.issue,
        mechanic: ticketForm.mechanic,
        cost_estimate_paise: Math.round(Number(ticketForm.cost_rupees || 0) * 100),
      });
      setTicketModalOpen(false);
      setTicketForm((f) => ({ ...f, issue: '' }));
      await loadFleet();
      onRefreshGlobal();
      onToast(`Breakdown ticket logged for ${ticketForm.machine_code}.`, 'warning');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to log ticket.', 'danger');
    }
  };

  const handleLogFuel = async () => {
    try {
      const liters = Number(fuelForm.liters || 0);
      await api.logFuel({
        machine_code: fuelForm.machine_code,
        operator_name: fuelForm.operator_name,
        liters,
        cost_paise: Math.round(liters * 9400),
        meter_reading: fuelForm.meter_reading,
      });
      setFuelModalOpen(false);
      await loadFleet();
      onToast(`Logged ${liters}L diesel fill for ${fuelForm.machine_code}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not log fuel.', 'danger');
    }
  };

  const handleRestock = async (part: PartItem) => {
    try {
      await api.adjustPartStock(part.id, 5, 'Manual reorder received');
      await loadFleet();
      onToast(`Restocked +5 × ${part.name}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Restock failed.', 'danger');
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-light-surface-container-low">
      <TopHeader
        title="Fleet — Health, Maintenance & Parts"
        user={user}
        onSwitchRole={onSwitchRole}
        onToggleSidebar={onToggleSidebar}
      />

      <main className="p-page-margin flex flex-col gap-gutter-xl">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-gutter-lg">
          <div>
            <h1 className="font-headline text-headline-md text-light-on-surface">
              Fleet Health, Maintenance &amp; Parts
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Indore Hub • 19 Dec 2026 • {totalAssets} Active Assets
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
            <button
              type="button"
              onClick={() => setFuelModalOpen(true)}
              className="px-gutter-md py-gutter-sm rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md hover:bg-light-surface-container"
            >
              Log Diesel Fill
            </button>
            <button
              type="button"
              onClick={async () => {
                await api.downloadCsv('pre-season');
                onToast('Downloaded Pre-Season Parts Report CSV.', 'success');
              }}
              className="px-gutter-md py-gutter-sm rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md hover:bg-light-surface-container"
            >
              Pre-Season Parts Report
            </button>
            <button
              type="button"
              onClick={() => setTicketModalOpen(true)}
              className="px-gutter-md py-gutter-sm rounded bg-brand-green text-on-brand-green font-label text-label-md hover:bg-action-green"
            >
              + Log Breakdown Ticket
            </button>
          </div>
        </header>

        {/* Tabs */}
        <div className="flex items-center gap-gutter-xl border-b border-card-border overflow-x-auto">
          {(
            [
              { id: 'health', label: `Machine Health (${totalAssets} Assets)` },
              { id: 'tickets', label: `Breakdown Tickets (${openTickets.length})` },
              { id: 'parts', label: 'Parts Stock' },
              { id: 'diesel', label: 'Diesel & Running Costs' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={
                tab === t.id
                  ? 'pb-gutter-sm border-b-2 border-brand-green font-label text-label-lg text-brand-green whitespace-nowrap'
                  : 'pb-gutter-sm font-label text-label-lg text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap'
              }
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* 4 KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg shadow-sm">
            <div className="font-label text-label-md text-light-on-surface-variant">
              Active Machines
            </div>
            <div className="font-headline text-headline-lg text-brand-green tabular-nums my-1">
              {totalAssets - needsWork.length} / {totalAssets}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant">
              {overdueCount} in maintenance • {breakdownCount} breakdown
            </div>
          </article>
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg shadow-sm">
            <div className="font-label text-label-md text-light-on-surface-variant">Breakdowns</div>
            <div className="font-headline text-headline-lg text-danger tabular-nums my-1">
              {breakdownCount}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant">
              {breakdownCount > 0
                ? 'CH-01 (Combine) • Mechanic dispatched'
                : 'No active field breakdowns'}
            </div>
          </article>
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg shadow-sm">
            <div className="font-label text-label-md text-light-on-surface-variant">
              Service Overdue
            </div>
            <div className="font-headline text-headline-lg text-warning tabular-nums my-1">
              {overdueCount}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant">
              {overdueCount > 0
                ? 'T-07 (Mahindra) • 80 hrs past 250h interval'
                : 'All services on schedule'}
            </div>
          </article>
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg shadow-sm">
            <div className="font-label text-label-md text-light-on-surface-variant">
              Low Stock Parts
            </div>
            <div className="font-headline text-headline-lg text-warning tabular-nums my-1">
              {lowStockParts.length}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant">
              {lowStockParts.length > 0
                ? lowStockParts.map((p) => p.name).join(' & ')
                : 'All spares healthy'}
            </div>
          </article>
        </section>

        {/* Tab Content */}
        {tab === 'health' ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-xl items-start">
            <section className="xl:col-span-8 bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col gap-gutter-xl">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Machine Health &amp; Fleet Status
                </h2>
                <span className="px-gutter-md py-1 rounded border border-card-border font-label text-label-md">
                  All Assets ▾
                </span>
              </div>

              {/* Needs Work */}
              <div className="flex flex-col gap-gutter-md">
                <div className="flex items-center justify-between">
                  <h3 className="font-title text-title-md text-light-on-surface">
                    Needs Work ({needsWork.length})
                  </h3>
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    What&apos;s blocking each vehicle
                  </span>
                </div>

                {needsWork.length === 0 ? (
                  <div className="border border-card-border rounded-lg p-gutter-lg bg-success-container text-on-success-container font-body text-body-sm">
                    All fleet vehicles are operational and cleared for dispatch.
                  </div>
                ) : (
                  needsWork.map((a) => {
                    const isBreak = a.status === 'breakdown';
                    return (
                      <article
                        key={a.id}
                        className={`rounded-lg p-gutter-lg flex items-center justify-between gap-gutter-lg border ${
                          isBreak
                            ? 'bg-danger-container border-danger'
                            : 'bg-warning-container border-warning'
                        }`}
                      >
                        <div className="flex flex-col gap-gutter-xs">
                          <div className="flex flex-wrap items-center gap-gutter-sm">
                            <h4 className="font-title text-title-md text-light-on-surface">
                              {a.name}
                            </h4>
                            <span
                              className={`px-gutter-sm py-0.5 rounded-full bg-light-surface-container-lowest font-label text-label-sm shrink-0 ${
                                isBreak ? 'text-danger' : 'text-on-warning-container'
                              }`}
                            >
                              {isBreak ? 'BREAKDOWN' : '▲ SERVICE OVERDUE'}
                            </span>
                          </div>
                          <p className="font-body text-body-md text-light-on-surface">
                            <strong>Pain:</strong> {a.pain_title}
                          </p>
                          <p
                            className={`font-body text-body-sm ${
                              isBreak ? 'text-on-danger-container' : 'text-on-warning-container'
                            }`}
                          >
                            {a.pain_status}
                          </p>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>

              {/* OK Vehicles */}
              <div className="flex flex-col gap-gutter-md">
                <h3 className="font-title text-title-md text-light-on-surface">
                  Vehicles That Are OK ({Math.min(2, okAssets.length)})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
                  {okAssets.slice(0, 2).map((a) => (
                    <article
                      key={a.id}
                      className="border border-card-border rounded-lg p-gutter-lg flex flex-col gap-gutter-sm"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <h4 className="font-title text-title-md text-light-on-surface">
                            {a.name}
                          </h4>
                          <p className="font-body text-body-sm text-light-on-surface-variant">
                            {a.model}
                          </p>
                        </div>
                        <span className="px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                          ● OK
                        </span>
                      </div>
                      <p className="font-body text-body-sm text-light-on-surface">
                        Engine: {a.engine_hours.toLocaleString('en-IN')} hrs • Next service in{' '}
                        {a.next_service_in} hrs • {a.location_note}
                      </p>
                      <div>
                        <div className="flex justify-between font-label text-label-sm text-light-on-surface-variant mb-1">
                          <span>Service</span>
                          <span className="text-brand-green tabular-nums">{a.service_pct}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-light-surface-container overflow-hidden">
                          <div
                            className="h-full bg-action-green rounded-full"
                            style={{ width: `${a.service_pct}%` }}
                          />
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>

            <div className="xl:col-span-4 flex flex-col gap-gutter-lg">
              {activeTicket ? (
                <section className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col gap-gutter-sm">
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    Active Breakdown Ticket {activeTicket.ref} ({activeTicket.machine_code})
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface">
                    <strong>Machine:</strong> {activeTicket.machine_label}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface">
                    <strong>Reported:</strong> {activeTicket.reported_label}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface">
                    <strong>Issue:</strong> {activeTicket.issue}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface">
                    <strong>Assigned Mechanic:</strong> {activeTicket.mechanic}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface">
                    <strong>Allocated Parts:</strong> {activeTicket.allocated_parts}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface tabular-nums">
                    <strong>Cost Estimate:</strong> {formatINR(activeTicket.cost_estimate_paise)}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleRelease(activeTicket)}
                    className="w-full mt-gutter-sm py-gutter-sm rounded bg-action-green text-on-action-green font-label text-label-md hover:bg-brand-green"
                  >
                    ✓ Complete &amp; Release Machine
                  </button>
                </section>
              ) : (
                <section className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl text-center">
                  <span className="material-symbols-outlined text-headline-md text-brand-primary" aria-hidden="true">
                    verified
                  </span>
                  <h2 className="font-headline text-headline-sm text-light-on-surface mt-1">
                    No Active Breakdowns
                  </h2>
                </section>
              )}

              <section className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col gap-gutter-md">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    Parts Stock &amp; Reorder Alerts
                  </h2>
                  <span className="px-gutter-sm py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
                    {lowStockParts.length} items below safety stock
                  </span>
                </div>
                <ul className="flex flex-col gap-gutter-sm text-body-sm">
                  {parts.map((p) => {
                    const isLow = p.qty_on_hand <= p.reorder_level;
                    return (
                      <li key={p.id} className="flex items-center justify-between gap-2">
                        <span className="truncate">{p.name}</span>
                        <span className="text-light-on-surface-variant shrink-0 tabular-nums">
                          {p.qty_on_hand} left{isLow ? ` (Reorder: ${p.reorder_level})` : ''}
                        </span>
                        {isLow ? (
                          <button
                            type="button"
                            onClick={() => handleRestock(p)}
                            className="px-gutter-sm py-0.5 rounded bg-warning-container text-on-warning-container font-label text-label-sm shrink-0 hover:opacity-85"
                          >
                            ▲ Reorder Now
                          </button>
                        ) : (
                          <span className="px-gutter-sm py-0.5 rounded bg-success-container text-on-success-container font-label text-label-sm shrink-0">
                            OK
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <button
                  type="button"
                  onClick={() => setTab('parts')}
                  className="self-start font-label text-label-md text-action-green hover:underline"
                >
                  View Full Parts Inventory →
                </button>
              </section>
            </div>
          </div>
        ) : null}

        {tab === 'tickets' ? (
          <section className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col gap-gutter-md">
            <h2 className="font-headline text-headline-sm">All Maintenance Tickets</h2>
            <div className="divide-y divide-card-border">
              {tickets.map((t) => (
                <div key={t.id} className="py-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="font-title text-title-md">
                      {t.ref} • {t.machine_label}
                    </div>
                    <div className="font-body text-body-sm text-light-on-surface-variant">
                      {t.issue} — {t.mechanic}
                    </div>
                  </div>
                  {t.status !== 'released' ? (
                    <button
                      type="button"
                      onClick={() => handleRelease(t)}
                      className="px-4 py-1.5 rounded bg-action-green text-white font-label text-label-md"
                    >
                      Release Machine
                    </button>
                  ) : (
                    <span className="px-3 py-1 rounded bg-success-container text-on-success-container font-label text-label-sm">
                      Released
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {tab === 'parts' ? (
          <section className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col gap-gutter-lg">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-xl">
              <div>
                <h2 className="font-headline text-headline-sm mb-3">Spare Parts Inventory</h2>
                <table className="w-full text-left border-collapse text-body-sm tabular-nums">
                  <thead className="border-b border-card-border font-label text-label-sm text-light-on-surface-variant">
                    <tr>
                      <th className="py-2">Part</th>
                      <th className="py-2 text-right">On Hand</th>
                      <th className="py-2 text-right">Unit Cost</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-card-border">
                    {parts.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 font-label">{p.name}</td>
                        <td className="py-2.5 text-right">{p.qty_on_hand}</td>
                        <td className="py-2.5 text-right">{formatINR(p.unit_cost_paise)}</td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleRestock(p)}
                            className="px-2 py-1 rounded border border-card-border font-label text-label-sm"
                          >
                            +5 Stock
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div>
                <h2 className="font-headline text-headline-sm mb-3">Small Tools Custody</h2>
                <div className="flex flex-col gap-gutter-sm">
                  {tools.map((tl) => (
                    <div
                      key={tl.id}
                      className="border border-card-border rounded-lg p-gutter-md flex items-center justify-between"
                    >
                      <div>
                        <div className="font-label text-label-md">{tl.name}</div>
                        <div className="font-body text-body-sm text-light-on-surface-variant">
                          {tl.holder_name
                            ? `${tl.holder_name} (${tl.village}) • Due ${tl.due_date}`
                            : 'Available at Indore Depot'}
                        </div>
                      </div>
                      {tl.status !== 'available' ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.returnTool(tl.id);
                            await loadFleet();
                            onToast(`${tl.code} checked back in.`, 'success');
                          }}
                          className="px-3 py-1 rounded border border-card-border font-label text-label-sm"
                        >
                          Check In
                        </button>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-success-container text-on-success-container font-label text-label-sm">
                          Depot
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {tab === 'diesel' ? (
          <section className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl">
            <h2 className="font-headline text-headline-sm mb-3">Diesel Fill Logs</h2>
            <table className="w-full text-left border-collapse text-body-sm tabular-nums">
              <thead className="border-b border-card-border font-label text-label-sm text-light-on-surface-variant">
                <tr>
                  <th className="py-2">Date</th>
                  <th className="py-2">Machine</th>
                  <th className="py-2">Operator</th>
                  <th className="py-2 text-right">Liters</th>
                  <th className="py-2 text-right">Cost</th>
                  <th className="py-2">Meter</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-card-border">
                {fuel.map((f) => (
                  <tr key={f.id}>
                    <td className="py-2.5">{f.date_label}</td>
                    <td className="py-2.5 font-label">{f.machine_code}</td>
                    <td className="py-2.5">{f.operator_name}</td>
                    <td className="py-2.5 text-right">{f.liters} L</td>
                    <td className="py-2.5 text-right">{formatINR(f.cost_paise)}</td>
                    <td className="py-2.5 text-light-on-surface-variant">{f.meter_reading}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}
      </main>

      {/* Log Breakdown Modal */}
      <Modal
        open={ticketModalOpen}
        title="Log Breakdown Ticket"
        onClose={() => setTicketModalOpen(false)}
      >
        <div className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Machine</span>
              <select
                value={ticketForm.machine_code}
                onChange={(e) => setTicketForm((f) => ({ ...f, machine_code: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md bg-white"
              >
                {assets.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.model}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Est. Cost (₹)</span>
              <input
                type="number"
                value={ticketForm.cost_rupees}
                onChange={(e) => setTicketForm((f) => ({ ...f, cost_rupees: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md tabular-nums"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Issue Description</span>
            <textarea
              rows={2}
              value={ticketForm.issue}
              onChange={(e) => setTicketForm((f) => ({ ...f, issue: e.target.value }))}
              placeholder="Describe breakdown or maintenance item..."
              className="px-3 py-2 rounded border border-card-border text-body-md"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTicketModalOpen(false)}
              className="px-4 py-2 rounded border border-card-border font-label text-label-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleCreateTicket}
              className="px-4 py-2 rounded bg-brand-green text-on-brand-green font-label text-label-md"
            >
              Log Ticket
            </button>
          </div>
        </div>
      </Modal>

      {/* Log Diesel Fill Modal */}
      <Modal
        open={fuelModalOpen}
        title="Log Diesel Fill"
        onClose={() => setFuelModalOpen(false)}
      >
        <div className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Machine</span>
              <input
                type="text"
                value={fuelForm.machine_code}
                onChange={(e) => setFuelForm((f) => ({ ...f, machine_code: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Liters</span>
              <input
                type="number"
                value={fuelForm.liters}
                onChange={(e) => setFuelForm((f) => ({ ...f, liters: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md tabular-nums"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Operator</span>
              <input
                type="text"
                value={fuelForm.operator_name}
                onChange={(e) => setFuelForm((f) => ({ ...f, operator_name: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Meter Reading</span>
              <input
                type="text"
                value={fuelForm.meter_reading}
                onChange={(e) => setFuelForm((f) => ({ ...f, meter_reading: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md tabular-nums"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFuelModalOpen(false)}
              className="px-4 py-2 rounded border border-card-border font-label text-label-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleLogFuel}
              className="px-4 py-2 rounded bg-brand-green text-on-brand-green font-label text-label-md"
            >
              Save Fuel Log
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
