import { useState, useEffect } from 'react';
import { api } from '../lib/api.ts';
import { formatINR } from '../lib/format.ts';
import { TopHeader } from '../components/TopHeader.tsx';
import { Modal } from '../components/Modal.tsx';
import type {
  AuthUser,
  KhataFarmerBalance,
  KhataResponse,
  PaymentMethod,
  UserRole,
} from '../types/api.ts';

interface KhataPageProps {
  user: AuthUser;
  onSwitchRole: (role: UserRole) => void;
  onToggleSidebar: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning' | 'danger') => void;
}

export function KhataPage({
  user,
  onSwitchRole,
  onToggleSidebar,
  onToast,
}: KhataPageProps) {
  const [khata, setKhata] = useState<KhataResponse | null>(null);
  const [village, setVillage] = useState('All 40 Villages');
  const [ageing, setAgeing] = useState('All Dues');
  const [tableSearch, setTableSearch] = useState('');
  const [payModal, setPayModal] = useState(false);
  const [payFarmerId, setPayFarmerId] = useState('f-ramu');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('upi');
  const [payRef, setPayRef] = useState('');
  const [historyTarget, setHistoryTarget] = useState<KhataFarmerBalance | null>(null);

  const loadKhata = async () => {
    try {
      const res = await api.getKhata({
        village,
        ageing,
        q: tableSearch,
      });
      setKhata(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load khata ledger.', 'danger');
    }
  };

  useEffect(() => {
    loadKhata();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [village, ageing, tableSearch]);

  const openPaymentFor = (row?: KhataFarmerBalance) => {
    if (row) {
      setPayFarmerId(row.farmer_id);
      setPayAmount(
        row.outstanding_paise > 0 ? String(Math.round(row.outstanding_paise / 100)) : ''
      );
    } else {
      setPayFarmerId(khata?.balances[0]?.farmer_id || 'f-ramu');
      setPayAmount('');
    }
    setPayModal(true);
  };

  const handleRecordPayment = async () => {
    const rupees = Number(payAmount);
    if (!rupees || rupees <= 0) {
      onToast('Enter a valid amount.', 'warning');
      return;
    }
    try {
      const res = await api.recordPayment({
        farmer_id: payFarmerId,
        amount_paise: Math.round(rupees * 100),
        method: payMethod,
        reference: payRef || undefined,
      });
      setKhata(res.khata);
      setPayModal(false);
      setPayAmount('');
      setPayRef('');
      onToast(`Recorded ${formatINR(Math.round(rupees * 100))} (${res.receipt_ref}).`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to post payment.', 'danger');
    }
  };

  const totalAgeing = Math.max(
    1,
    (khata?.ageing.d0_30_paise || 0) +
      (khata?.ageing.d31_60_paise || 0) +
      (khata?.ageing.d60_plus_paise || 0)
  );
  const p0 = Math.round(((khata?.ageing.d0_30_paise || 0) / totalAgeing) * 100);
  const p31 = Math.round(((khata?.ageing.d31_60_paise || 0) / totalAgeing) * 100);
  const p60 = Math.max(0, 100 - p0 - p31);

  const collectionPct = khata
    ? ((khata.total_collected_paise / Math.max(1, khata.total_invoiced_paise)) * 100).toFixed(1)
    : '72.7';
  const creditPct = khata
    ? ((khata.outstanding_paise / Math.max(1, khata.total_invoiced_paise)) * 100).toFixed(1)
    : '27.3';

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-light-surface-container-low">
      <TopHeader
        title="Khata — Payments, Dues & Ledger"
        user={user}
        onSwitchRole={onSwitchRole}
        onToggleSidebar={onToggleSidebar}
      />

      <main className="p-page-margin flex flex-col gap-gutter-lg">
        <header className="flex flex-wrap items-center justify-between gap-gutter-lg">
          <h1 className="font-headline text-headline-md text-light-on-surface">
            Khata • Payments, Dues &amp; Ledger
          </h1>
          <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
            <select
              value={village}
              onChange={(e) => setVillage(e.target.value)}
              aria-label="Filter village"
              className="px-gutter-md py-gutter-xs rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md"
            >
              <option value="All 40 Villages">All 40 Villages</option>
              <option value="Rampur">Rampur</option>
              <option value="Sanwer">Sanwer</option>
              <option value="Kampel">Kampel</option>
              <option value="Bicholi">Bicholi</option>
            </select>
            <select
              value={ageing}
              onChange={(e) => setAgeing(e.target.value)}
              aria-label="Filter ageing"
              className="px-gutter-md py-gutter-xs rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md"
            >
              <option value="All Dues">Ageing: All Dues</option>
              <option value="Overdue">Overdue</option>
              <option value="Unsettled">Unsettled</option>
              <option value="Settled">Settled</option>
            </select>
            <button
              type="button"
              onClick={async () => {
                const res = await api.sendBulkReminders(village);
                onToast(res.message, 'success');
                await loadKhata();
              }}
              className="px-gutter-md py-gutter-xs rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md hover:bg-light-surface-container"
            >
              Send Bulk WhatsApp Reminders
            </button>
            <button
              type="button"
              onClick={() => openPaymentFor()}
              className="px-gutter-md py-gutter-sm rounded bg-brand-green text-on-brand-green font-label text-label-md hover:bg-action-green"
            >
              + Record Payment (Cash/UPI)
            </button>
          </div>
        </header>

        {/* 4 Financial KPIs */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg shadow-sm">
            <div className="font-label text-label-md text-light-on-surface-variant">
              Total Invoiced (Earned)
            </div>
            <div className="font-headline text-headline-lg text-light-on-surface tabular-nums my-1">
              {formatINR(khata?.total_invoiced_paise ?? 127040000)}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant">
              Posted Invoices • Excl. deposits • +18% vs last kharif
            </div>
          </article>
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg shadow-sm">
            <div className="font-label text-label-md text-light-on-surface-variant">
              Total Collected
            </div>
            <div className="font-headline text-headline-lg text-light-on-surface tabular-nums my-1">
              {formatINR(khata?.total_collected_paise ?? 92400000)}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {collectionPct}% Collected • Cash &amp; UPI Verified
            </div>
          </article>
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg shadow-sm">
            <div className="font-label text-label-md text-light-on-surface-variant">
              Outstanding Khata Dues
            </div>
            <div className="font-headline text-headline-lg text-warning tabular-nums my-1">
              {formatINR(khata?.outstanding_paise ?? 34640000)}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {creditPct}% Credit • Expected after Mandi sale
            </div>
          </article>
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg shadow-sm">
            <div className="font-label text-label-md text-light-on-surface-variant">
              Tool Deposits Held (Escrow)
            </div>
            <div className="font-headline text-headline-lg text-light-on-surface tabular-nums my-1">
              {formatINR(khata?.deposits_held_paise ?? 1400000)}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant">
              Held in separate escrow • Excl. Revenue
            </div>
          </article>
        </section>

        {/* Dues Ageing Buckets Bar */}
        <section className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-sm">
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Dues Ageing Buckets
          </h2>
          <div className="w-full h-3 rounded-full overflow-hidden flex">
            <div className="bg-action-green h-full" style={{ width: `${p0}%` }} />
            <div className="bg-warning h-full" style={{ width: `${p31}%` }} />
            <div className="bg-danger h-full" style={{ width: `${p60}%` }} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 font-body text-body-sm tabular-nums">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-action-green" /> 0-30 days:{' '}
              {formatINR(khata?.ageing.d0_30_paise ?? 24240000)} ({p0}%)
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-warning" /> 31-60 days:{' '}
              {formatINR(khata?.ageing.d31_60_paise ?? 8400000)} ({p31}%)
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-danger" /> 60+ days overdue:{' '}
              {formatINR(khata?.ageing.d60_plus_paise ?? 2000000)} ({p60}%)
            </span>
          </div>
        </section>

        {/* Main Split: Farmer Khata Table + Append-Only Ledger */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-xl items-start">
          {/* Table */}
          <section className="xl:col-span-8 bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col gap-gutter-md overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Farmer Khata Balances
              </h2>
              <div className="flex items-center gap-gutter-sm">
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Search farmer, village..."
                  className="px-gutter-md py-1 rounded border border-card-border bg-light-surface-container-low font-body text-body-sm"
                />
                <button
                  type="button"
                  onClick={() => {
                    setAgeing('All Dues');
                    setVillage('All 40 Villages');
                    setTableSearch('');
                  }}
                  className="px-gutter-md py-1 rounded border border-card-border font-label text-label-md"
                >
                  Show All ▾
                </button>
              </div>
            </div>

            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead className="border-b border-card-border font-label text-label-sm text-light-on-surface-variant">
                <tr>
                  <th className="py-gutter-sm">Farmer &amp; Village</th>
                  <th className="py-gutter-sm text-right">Total Billed</th>
                  <th className="py-gutter-sm text-right">Paid</th>
                  <th className="py-gutter-sm text-right">Outstanding Balance</th>
                  <th className="py-gutter-sm">Due Date</th>
                  <th className="py-gutter-sm">Last Reminder</th>
                  <th className="py-gutter-sm text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-card-border font-body text-body-sm tabular-nums">
                {(khata?.balances || []).map((row) => (
                  <tr key={row.farmer_id}>
                    <td className="py-gutter-md">
                      <div className="font-label text-light-on-surface">{row.farmer_name}</div>
                      <div className="text-light-on-surface-variant">{row.village}</div>
                    </td>
                    <td className="py-gutter-md text-right">{formatINR(row.total_billed_paise)}</td>
                    <td className="py-gutter-md text-right">{formatINR(row.paid_paise)}</td>
                    <td
                      className={`py-gutter-md text-right font-label ${
                        row.outstanding_paise === 0
                          ? 'text-action-green'
                          : row.overdue
                            ? 'text-danger'
                            : row.farmer_name === 'Ramu Kumar'
                              ? 'text-warning'
                              : ''
                      }`}
                    >
                      {formatINR(row.outstanding_paise)}{' '}
                      {row.outstanding_paise === 0 ? (
                        <span className="px-1.5 py-0.5 rounded bg-success-container text-on-success-container">
                          Settled
                        </span>
                      ) : null}
                    </td>
                    <td className={`py-gutter-md ${row.overdue ? 'text-danger' : ''}`}>
                      {row.due_primary}
                      {row.due_secondary ? (
                        <div className="text-light-on-surface-variant">{row.due_secondary}</div>
                      ) : null}
                    </td>
                    <td className="py-gutter-md">{row.last_reminder}</td>
                    <td className="py-gutter-md text-right">
                      {row.outstanding_paise === 0 ? (
                        <button
                          type="button"
                          onClick={() => setHistoryTarget(row)}
                          className="px-2 py-1 rounded border border-card-border font-label text-label-sm hover:bg-light-surface-container-low"
                        >
                          View History
                        </button>
                      ) : (
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            onClick={() => openPaymentFor(row)}
                            className="px-2 py-1 rounded border border-card-border font-label text-label-sm hover:bg-light-surface-container-low"
                          >
                            Record Payment
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await api.shareFarmerStatement(row.farmer_id);
                              onToast(res.message, 'success');
                            }}
                            className="px-2 py-1 rounded border border-card-border font-label text-label-sm hover:bg-light-surface-container-low"
                          >
                            Bill Link
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Append-Only Ledger */}
          <section className="xl:col-span-4 bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col gap-gutter-md">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Append-Only Ledger &amp; Recent Payments
              </h2>
              <span className="inline-block mt-1 px-gutter-sm py-0.5 rounded bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">
                Immutable Ledger • Corrections via Reversals Only
              </span>
            </div>
            <ul className="divide-y divide-card-border text-body-sm tabular-nums">
              {(khata?.ledger || []).map((entry) => (
                <li key={entry.id} className="py-gutter-sm flex justify-between items-start gap-2">
                  <div>
                    <span className="font-label">{entry.date_label}</span> • {entry.farmer_name} (
                    {entry.village})
                    <div className="text-light-on-surface-variant">{entry.method_label}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`font-label ${
                        entry.is_reversal ? 'text-danger' : 'text-action-green'
                      }`}
                    >
                      {formatINR(entry.amount_paise)}
                    </div>
                    <div className="text-light-on-surface-variant">{entry.alloc_label}</div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>

      {/* Record Payment Modal */}
      <Modal
        open={payModal}
        title="Record Payment (Cash / UPI)"
        subtitle="Creates an immutable append-only ledger entry"
        onClose={() => setPayModal(false)}
      >
        <div className="flex flex-col gap-gutter-md">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Farmer</span>
            <select
              value={payFarmerId}
              onChange={(e) => setPayFarmerId(e.target.value)}
              className="px-3 py-2 rounded border border-card-border text-body-md bg-white"
            >
              {(khata?.balances || []).map((b) => (
                <option key={b.farmer_id} value={b.farmer_id}>
                  {b.farmer_name} ({b.village}) — Due {formatINR(b.outstanding_paise)}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Amount (₹)</span>
              <input
                type="number"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="px-3 py-2 rounded border border-card-border text-body-md tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Method</span>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className="px-3 py-2 rounded border border-card-border text-body-md bg-white"
              >
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Reference / UTR (Optional)</span>
            <input
              type="text"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="e.g. 6354129087"
              className="px-3 py-2 rounded border border-card-border text-body-md tabular-nums"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPayModal(false)}
              className="px-4 py-2 rounded border border-card-border font-label text-label-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleRecordPayment}
              className="px-4 py-2 rounded bg-brand-green text-on-brand-green font-label text-label-md"
            >
              Post Payment
            </button>
          </div>
        </div>
      </Modal>

      {/* Settled History Modal */}
      <Modal
        open={Boolean(historyTarget)}
        title={historyTarget ? `${historyTarget.farmer_name} — Payment History` : ''}
        onClose={() => setHistoryTarget(null)}
      >
        {historyTarget ? (
          <div className="text-body-sm flex flex-col gap-3">
            <p>
              Total billed: <strong>{formatINR(historyTarget.total_billed_paise)}</strong> • Paid:{' '}
              <strong>{formatINR(historyTarget.paid_paise)}</strong> • Balance:{' '}
              <strong className="text-action-green">₹0 (Settled)</strong>
            </p>
            <div className="divide-y divide-card-border border border-card-border rounded-lg">
              {(khata?.ledger || [])
                .filter((l) => l.farmer_name === historyTarget.farmer_name)
                .map((l) => (
                  <div key={l.id} className="px-3 py-2 flex justify-between">
                    <span>
                      {l.date_label} • {l.method_label}
                    </span>
                    <span className="font-label text-action-green">{formatINR(l.amount_paise)}</span>
                  </div>
                ))}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
