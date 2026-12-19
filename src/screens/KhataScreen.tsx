import { useState } from 'react';
import { MessageCircle, Plus, Search } from 'lucide-react';
import { Button } from '../components/ui';

const KHATA_ROWS = [
  { name: 'Ramu Kumar', village: 'Rampur', billed: '₹12,700', paid: '₹3,000', bal: '₹9,700', balTone: 'amber', due: 'Post-Mandi', dueSub: '(15 Jan 2027)', dueRed: false, lastRem: 'Sent 19 Dec', settled: false },
  { name: 'Devi Prasad', village: 'Sanwer', billed: '₹22,400', paid: '₹10,000', bal: '₹12,400', balTone: 'red', due: 'Overdue 35d', dueSub: '(14 Nov)', dueRed: true, lastRem: 'Sent 18 Dec', settled: false },
  { name: 'Shivraj Singh', village: 'Kampel', billed: '₹15,300', paid: '₹9,000', bal: '₹6,300', balTone: 'dark', due: '25 Dec 2026', dueSub: '', dueRed: false, lastRem: 'Sent 17 Dec', settled: false },
  { name: 'Mohan Lal', village: 'Rampur', billed: '₹8,500', paid: '₹8,500', bal: '₹0', balTone: 'green', due: 'Settled', dueSub: '', dueRed: false, lastRem: '-', settled: true },
  { name: 'Jagdish Patel', village: 'Sanwer', billed: '₹16,200', paid: '₹11,200', bal: '₹5,000', balTone: 'dark', due: '10 Jan 2027', dueSub: '', dueRed: false, lastRem: 'Sent 16 Dec', settled: false },
  { name: 'Karan Singh', village: 'Bicholi', billed: '₹4,500', paid: '₹4,500', bal: '₹0', balTone: 'green', due: 'Settled', dueSub: '', dueRed: false, lastRem: '-', settled: true },
];

const LEDGER = [
  { day: '19', mon: 'Dec', name: 'Ramu Kumar (Rampur)', sub: 'UPI (Ref: 6354129087)', amt: '₹3,000', ref: '(Alloc: Inv-1042)', dot: 'bg-[#22A06B]', amtClass: 'text-[#166534]' },
  { day: '19', mon: 'Dec', name: 'Karan Singh (Bicholi)', sub: 'Cash', amt: '₹4,500', ref: '(Alloc: Inv-1031)', dot: 'bg-[#22A06B]', amtClass: 'text-[#166534]' },
  { day: '18', mon: 'Dec', name: 'Mohan Lal (Rampur)', sub: 'UPI (Ref: 6353982144)', amt: '₹6,750', ref: '(Settled)', dot: 'bg-[#22A06B]', amtClass: 'text-[#166534]' },
  { day: '18', mon: 'Dec', name: 'Devi Prasad (Sanwer)', sub: 'UPI (Ref: 6353112001)', amt: '₹10,000', ref: '(Alloc: Inv-1022)', dot: 'bg-[#22A06B]', amtClass: 'text-[#166534]' },
  { day: '17', mon: 'Dec', name: 'Rajesh Patel (Kampel)', sub: 'Reversal Entry', amt: '-₹2,500', ref: '(Correction • Actor: VJ)', dot: 'bg-[#DC2626]', amtClass: 'text-[#B91C1C]' },
  { day: '16', mon: 'Dec', name: 'Hariram Patel (Bicholi)', sub: 'Cash', amt: '₹4,500', ref: '(Alloc: Inv-1015)', dot: 'bg-[#22A06B]', amtClass: 'text-[#166534]' },
];

export function KhataScreen({
  onOpenPayment,
  onOpenBill,
  onToast,
}: {
  onOpenPayment: () => void;
  onOpenBill: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [search, setSearch] = useState('');

  const filtered = KHATA_ROWS.filter((r) => {
    const q = search.trim().toLowerCase();
    return !q || r.name.toLowerCase().includes(q) || r.village.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      {/* Header matching Khata screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-bold text-[#141E19] tracking-tight">Khata • Payments, Dues &amp; Ledger</h1>
        <div className="flex flex-wrap items-center gap-2">
          <select className="px-3 py-1.5 text-[12.5px] bg-white border border-[#D5DDD7] rounded-lg"><option>All 40 Villages</option></select>
          <select className="px-3 py-1.5 text-[12.5px] bg-white border border-[#D5DDD7] rounded-lg"><option>Ageing: All Dues</option></select>
          <Button variant="secondary" size="sm" onClick={() => onToast('Bulk WhatsApp payment reminders queued.', 'info')}>
            <MessageCircle className="w-3.5 h-3.5 text-[#166534]" /> Send Bulk WhatsApp Reminders
          </Button>
          <Button variant="primary" size="sm" onClick={onOpenPayment}>
            <Plus className="w-3.5 h-3.5" /> Record Payment (Cash/UPI)
          </Button>
        </div>
      </div>

      {/* 4 KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[12.5px] font-semibold text-[#141E19]">Total Invoiced (Earned)</div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#141E19] mt-1">₹12,70,400</div>
          <div className="text-[11px] text-[#718077]">Posted Invoices • Excl. deposits • +18% vs last kharif</div>
        </div>
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[12.5px] font-semibold text-[#141E19]">Total Collected</div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#163F2E] mt-1">₹9,24,000</div>
          <div className="text-[11px] text-[#718077]">72.7% Collected • Cash &amp; UPI Verified</div>
        </div>
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[12.5px] font-semibold text-[#141E19]">Outstanding Khata Dues</div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#D97706] mt-1">₹3,46,400</div>
          <div className="text-[11px] text-[#718077]">27.3% Credit • Expected after Mandi sale</div>
        </div>
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[12.5px] font-semibold text-[#141E19]">Tool Deposits Held (Escrow)</div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#141E19] mt-1">₹14,000</div>
          <div className="text-[11px] text-[#718077]">Held in separate escrow • Excl. Revenue</div>
        </div>
      </div>

      {/* Dues Ageing Buckets */}
      <section className="bg-white border border-[#E2E7E1] rounded-xl p-5 space-y-3">
        <h2 className="text-[15px] font-semibold text-[#141E19]">Dues Ageing Buckets</h2>
        <div className="h-3.5 w-full rounded-full overflow-hidden flex gap-0.5 bg-[#F1F5F3]">
          <div className="bg-[#1F6E4A] h-full w-[70%]" />
          <div className="bg-[#E5A00D] h-full w-[24%]" />
          <div className="bg-[#DC2626] h-full w-[6%]" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-[12.5px] font-medium">
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#1F6E4A]" /> 0-30 days: ₹2,42,400 (70%)</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#E5A00D]" /> 31-60 days: ₹84,000 (24%)</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" /> 60+ days overdue: ₹20,000 (6%)</span>
        </div>
      </section>

      {/* Bottom 2-column grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Farmer Khata Balances */}
        <section className="xl:col-span-8 bg-white border border-[#E2E7E1] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#E2E7E1] flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[15px] font-semibold text-[#141E19]">Farmer Khata Balances</h2>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#718077] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search farmer, village..." className="pl-8 pr-3 py-1.5 text-[12px] border border-[#D5DDD7] rounded-lg outline-none focus:border-[#163F2E]" />
              </div>
              <select className="px-2.5 py-1.5 text-[12px] bg-white border border-[#D5DDD7] rounded-lg"><option>Show All</option></select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead className="bg-[#FAFBF9] text-[#718077] border-b border-[#E2E7E1]">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5">Farmer &amp; Village</th>
                  <th className="text-right font-medium px-3 py-2.5">Total Billed</th>
                  <th className="text-right font-medium px-3 py-2.5">Paid</th>
                  <th className="text-right font-medium px-3 py-2.5">Outstanding Balance</th>
                  <th className="text-left font-medium px-3 py-2.5">Due Date</th>
                  <th className="text-left font-medium px-3 py-2.5">Last Reminder</th>
                  <th className="text-right font-medium px-4 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2ED]">
                {filtered.map((r) => (
                  <tr key={r.name} className="hover:bg-[#FAFBF9]">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#141E19]">{r.name}</div>
                      <div className="text-[11px] text-[#718077]">{r.village}</div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">{r.billed}</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">{r.paid}</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold">
                      <span className={r.balTone === 'red' ? 'text-[#B91C1C]' : r.balTone === 'amber' ? 'text-[#D97706]' : r.balTone === 'green' ? 'text-[#166534]' : 'text-[#141E19]'}>
                        {r.bal}
                      </span>
                      {r.settled && <span className="ml-1.5 px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] text-[10px] font-semibold">Settled</span>}
                    </td>
                    <td className="px-3 py-3">
                      <div className={r.dueRed ? 'text-[#B91C1C] font-medium' : 'text-[#334155]'}>{r.due}</div>
                      {r.dueSub && <div className="text-[10.5px] text-[#718077]">{r.dueSub}</div>}
                    </td>
                    <td className="px-3 py-3 text-[#4E5D55]">{r.lastRem}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {r.settled ? (
                          <Button variant="secondary" size="sm" onClick={onOpenBill}>View History</Button>
                        ) : (
                          <>
                            <Button variant="secondary" size="sm" onClick={onOpenPayment}>Record Payment</Button>
                            <Button variant="secondary" size="sm" onClick={onOpenBill}>Bill Link</Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right rail: Append-Only Ledger */}
        <section className="xl:col-span-4 bg-white border border-[#E2E7E1] rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-[15px] font-semibold text-[#141E19]">Append-Only Ledger &amp; Recent Payments</h2>
            <span className="inline-block mt-1.5 px-2.5 py-0.5 rounded bg-[#F1F5F3] text-[#4E5D55] text-[11px] font-medium">
              Immutable Ledger • Corrections via Reversals Only
            </span>
          </div>

          <div className="space-y-4">
            {LEDGER.map((l, idx) => (
              <div key={idx} className="flex items-start justify-between gap-3 text-[12.5px]">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="text-center w-8 shrink-0">
                    <div className="font-semibold text-[#141E19] leading-none">{l.day}</div>
                    <div className="text-[10.5px] text-[#718077] mt-0.5">{l.mon}</div>
                  </div>
                  <div className="flex items-start gap-2 min-w-0">
                    <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${l.dot}`} />
                    <div className="min-w-0">
                      <div className="font-semibold text-[#141E19] truncate">{l.name}</div>
                      <div className="text-[11px] text-[#718077]">{l.sub}</div>
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className={`font-mono font-semibold tabular-nums ${l.amtClass}`}>{l.amt}</div>
                  <div className="text-[10.5px] text-[#718077]">{l.ref}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
