import { useCallback, useState } from 'react';
import { Layout, type ScreenId } from './components/Layout';
import { PublicBillModal } from './components/PublicModals';
import { Button, Modal, ToastStack, type ToastMessage } from './components/ui';
import { AnalyticsScreen } from './screens/AnalyticsScreen';
import { BoardScreen } from './screens/BoardScreen';
import { FarmersScreen } from './screens/FarmersScreen';
import { FleetScreen } from './screens/FleetScreen';
import { InboxScreen } from './screens/InboxScreen';
import { JobsScreen } from './screens/JobsScreen';
import { KhataScreen } from './screens/KhataScreen';
import { OperatorPwaScreen } from './screens/OperatorPwaScreen';
import { QueueScreen } from './screens/QueueScreen';
import { TodayScreen } from './screens/TodayScreen';

const FARMER_OPTIONS = [
  { id: 'ramu', label: 'Ramu Kumar (Rampur) — Due ₹9,700' },
  { id: 'devi', label: 'Devi Prasad (Sanwer) — Due ₹12,400' },
  { id: 'shivraj', label: 'Shivraj Singh (Kampel) — Due ₹6,300' },
  { id: 'jagdish', label: 'Jagdish Patel (Sanwer) — Due ₹5,000' },
];

export default function App() {
  const [screen, setScreen] = useState<ScreenId>('today');
  const [surgeEnabled, setSurgeEnabled] = useState(true);
  const [billOpen, setBillOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Lightweight Record Payment modal for buttons on Farmers, Khata & Analytics
  const [payOpen, setPayOpen] = useState(false);
  const [payFarmer, setPayFarmer] = useState('ramu');
  const [payAmount, setPayAmount] = useState('3000');
  const [payMethod, setPayMethod] = useState<'upi' | 'cash'>('upi');
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');

  const addToast = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const handleToggleSurge = () => {
    setSurgeEnabled((prev) => {
      const next = !prev;
      addToast(`Sowing Surge turned ${next ? 'ON' : 'OFF'}.`, next ? 'info' : 'success');
      return next;
    });
  };

  const handleNavigate = (next: ScreenId) => {
    setScreen(next);
  };

  const handleRecordPayment = () => {
    const amount = Number(payAmount) || 0;
    if (amount <= 0) return;
    const farmerLabel = FARMER_OPTIONS.find((f) => f.id === payFarmer)?.label.split(' —')[0] ?? 'Farmer';
    setPayOpen(false);
    setPayRef('');
    setPayNote('');
    addToast(`Recorded ₹${amount.toLocaleString('en-IN')} ${payMethod.toUpperCase()} payment for ${farmerLabel}.`, 'success');
  };

  return (
    <Layout
      active={screen}
      onNavigate={handleNavigate}
      surgeEnabled={surgeEnabled}
      onToggleSurge={handleToggleSurge}
      onOpenBillPreview={() => setBillOpen(true)}
      onUnprovidedNotice={(label) => addToast(`${label} screen was not provided in your designs.`, 'info')}
    >
      {screen === 'today' && <TodayScreen onNavigate={handleNavigate} onToast={addToast} />}
      {screen === 'inbox' && <InboxScreen surgeEnabled={surgeEnabled} onToast={addToast} />}
      {screen === 'board' && (
        <BoardScreen
          surgeEnabled={surgeEnabled}
          onToggleSurge={handleToggleSurge}
          onToast={addToast}
        />
      )}
      {screen === 'queue' && (
        <QueueScreen
          surgeEnabled={surgeEnabled}
          onToggleSurge={handleToggleSurge}
          onToast={addToast}
        />
      )}
      {screen === 'farmers' && (
        <FarmersScreen
          onOpenPayment={() => setPayOpen(true)}
          onOpenBill={() => setBillOpen(true)}
          onToast={addToast}
        />
      )}
      {screen === 'jobs' && (
        <JobsScreen
          onToast={addToast}
          onOpenOperator={() => setScreen('operator')}
        />
      )}
      {screen === 'fleet' && <FleetScreen onToast={addToast} />}
      {screen === 'khata' && (
        <KhataScreen
          onOpenPayment={() => setPayOpen(true)}
          onOpenBill={() => setBillOpen(true)}
          onToast={addToast}
        />
      )}
      {screen === 'analytics' && (
        <AnalyticsScreen
          onOpenPayment={() => setPayOpen(true)}
          onToast={addToast}
        />
      )}
      {screen === 'operator' && <OperatorPwaScreen onToast={addToast} />}

      <Modal
        open={payOpen}
        title="Record Payment (Cash / UPI)"
        subtitle="Posts immediately to farmer khata & append-only ledger"
        onClose={() => setPayOpen(false)}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-[12px] font-medium text-[#526158] mb-1">Farmer</label>
            <select
              value={payFarmer}
              onChange={(e) => setPayFarmer(e.target.value)}
              className="w-full px-3 py-2 text-[13px] border border-[#CFD8CE] rounded-lg bg-white"
            >
              {FARMER_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>{f.label}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[#526158] mb-1">Amount (₹)</label>
              <input
                type="number"
                min="1"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3 py-2 text-[13px] font-mono border border-[#CFD8CE] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#526158] mb-1">Method</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as 'upi' | 'cash')}
                className="w-full px-3 py-2 text-[13px] border border-[#CFD8CE] rounded-lg bg-white"
              >
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
              </select>
            </div>
          </div>
          {payMethod === 'upi' && (
            <div>
              <label className="block text-[12px] font-medium text-[#526158] mb-1">UPI Reference / UTR</label>
              <input
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="Optional UTR number"
                className="w-full px-3 py-2 text-[13px] font-mono border border-[#CFD8CE] rounded-lg"
              />
            </div>
          )}
          <div>
            <label className="block text-[12px] font-medium text-[#526158] mb-1">Note</label>
            <input
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
              placeholder="e.g. Paid at hub desk"
              className="w-full px-3 py-2 text-[13px] border border-[#CFD8CE] rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleRecordPayment}>Record Payment</Button>
          </div>
        </div>
      </Modal>

      <PublicBillModal open={billOpen} onClose={() => setBillOpen(false)} />
      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </Layout>
  );
}
