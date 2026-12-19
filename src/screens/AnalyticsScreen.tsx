import { Download, MessageCircle } from 'lucide-react';
import { Button } from '../components/ui';

const FLEET_ECON = [
  { code: 'T-01', name: 'JD 5050', hrs: '218 / 295h', rev: '₹1,82,000', cost: '₹54,600', net: '₹1,27,400' },
  { code: 'T-02', name: 'Mahindra 575', hrs: '204 / 200h', rev: '₹1,56,000', cost: '₹48,200', net: '₹1,07,800' },
  { code: 'CH-01', name: 'Combine Harvester', hrs: '155 / 155h', rev: '₹3,12,000', cost: '₹54,000', net: '₹2,18,800' },
  { code: 'CH-02', name: 'Combine Harvester', hrs: '144 / 255h', rev: '₹2,88,000', cost: '₹86,500', net: '₹2,01,500' },
  { code: 'Seed Drills', name: 'SD 01-005', hrs: '520 / 735h', rev: '₹2,64,400', cost: '₹62,000', net: '₹2,02,400' },
  { code: 'Small Tools', name: 'Custody', hrs: '32 days', rev: '₹68,000', cost: '₹36,800 deposit refund', net: '₹31,200' },
];

const VILLAGE_BREAKDOWN = [
  { village: 'Rampur', earned: '₹1,92,000', collected: '₹1,44,000', dues: '₹48,000 (100% verified)' },
  { village: 'Kampel', earned: '₹1,68,000', collected: '₹1,12,000', dues: '₹56,000' },
  { village: 'Bicholi', earned: '₹1,42,000', collected: '₹1,15,000', dues: '₹27,000' },
  { village: 'Sanwer', earned: '₹1,36,000', collected: '₹58,000', dues: '₹38,000' },
];

const RECENT_LEDGER = [
  { dt: '19 Dec', farmer: 'Ramu Kumar (Rampur)', amt: '₹3,000', method: 'UPI (Ref: 6354129987)', status: 'Verified • Alloc: Inv-1042 (Bal: ₹9,700)' },
  { dt: '19 Dec', farmer: 'Karan Singh (Bicholi)', amt: '₹4,500', method: 'Cash', status: 'Verified • Alloc: Inv-1021 (Settled)' },
  { dt: '18 Dec', farmer: 'Mohan Lal (Rampur)', amt: '₹6,750', method: 'UPI (Ref: 6353982144)', status: 'Verified • Settled' },
  { dt: '17 Dec', farmer: 'Devi Prasad (Kampel)', amt: '₹10,000', method: 'UPI (Ref: 6353112001)', status: 'Verified • Alloc: Inv-1022' },
  { dt: '17 Dec', farmer: 'Rajesh Patel (Kampel)', amt: '₹2,500', method: 'Cash', status: 'Reversal Entry (Correction • Actor: VJ)' },
];

export function AnalyticsScreen({
  onOpenPayment,
  onToast,
}: {
  onOpenPayment: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  return (
    <div className="space-y-5">
      {/* Header matching Owner Dashboard screenshot */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2.5">
          <h1 className="text-[22px] font-bold text-[#141E19] tracking-tight">Owner Dashboard • Financial Performance &amp; Khata Ledger</h1>
          <div className="flex flex-wrap items-center gap-3 text-[12.5px]">
            <label className="inline-flex items-center gap-1.5 text-[#4E5D55]">
              Range:
              <select className="px-2.5 py-1 bg-white border border-[#D5DDD7] rounded-lg text-[#141E19]"><option>This Season (Kharif 2026)</option></select>
            </label>
            <label className="inline-flex items-center gap-1.5 text-[#4E5D55]">
              Village:
              <select className="px-2.5 py-1 bg-white border border-[#D5DDD7] rounded-lg text-[#141E19]"><option>All (40 Villages)</option></select>
            </label>
            <label className="inline-flex items-center gap-1.5 text-[#4E5D55]">
              Machine:
              <select className="px-2.5 py-1 bg-white border border-[#D5DDD7] rounded-lg text-[#141E19]"><option>All Assets</option></select>
            </label>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => onToast('Exported Owner Dashboard report (CSV).', 'success')}>
            <Download className="w-3.5 h-3.5" /> Export CSV/PDF
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onToast('Snapshot shared to Owner\'s WhatsApp.', 'success')}>
            <MessageCircle className="w-3.5 h-3.5 text-[#166534]" /> Share to Owner&apos;s WhatsApp
          </Button>
          <Button variant="primary" size="sm" onClick={onOpenPayment}>
            Record Payment (Cash/UPI)
          </Button>
        </div>
      </div>

      {/* 6 KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[11.5px] font-medium text-[#4E5D55]">Revenue Earned (Invoiced)</div>
          <div className="text-[22px] font-bold font-mono tabular-nums text-[#163F2E] mt-1">₹12,70,400</div>
          <div className="text-[10.5px] text-[#718077] mt-1">Posted Invoices • Excl. deposits • +18% vs last kharif</div>
        </div>
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[11.5px] font-medium text-[#4E5D55]">Collected Payments</div>
          <div className="text-[22px] font-bold font-mono tabular-nums text-[#166534] mt-1">₹9,24,000</div>
          <div className="text-[10.5px] text-[#718077] mt-1">72.7% Collected • Cash &amp; UPI Verified</div>
        </div>
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[11.5px] font-medium text-[#4E5D55]">Outstanding Dues (Khata)</div>
          <div className="text-[22px] font-bold font-mono tabular-nums text-[#D97706] mt-1">₹3,46,400</div>
          <div className="text-[10.5px] text-[#718077] mt-1">27.3% Credit • Expected after Mandi sale</div>
        </div>
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[11.5px] font-medium text-[#4E5D55]">Running Costs</div>
          <div className="text-[22px] font-bold font-mono tabular-nums text-[#B45309] mt-1">₹3,82,100</div>
          <div className="text-[10.5px] text-[#718077] mt-1">Diesel: ₹2,14,000 | Wages: ₹1,12,100 | Maint: ₹56,000</div>
        </div>
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[11.5px] font-medium text-[#4E5D55]">Net Fleet Contribution</div>
          <div className="text-[22px] font-bold font-mono tabular-nums text-[#166534] mt-1">₹8,88,300</div>
          <div className="text-[10.5px] text-[#718077] mt-1">69.9% margin • EMIs separate (₹1,20,000)</div>
        </div>
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[11.5px] font-medium text-[#4E5D55]">Machine Utilisation</div>
          <div className="text-[22px] font-bold font-mono tabular-nums text-[#141E19] mt-1">68.4%</div>
          <div className="text-[10.5px] text-[#718077] mt-1">1,642 working hrs / 2,400 available hrs</div>
        </div>
      </div>

      {/* Main 2-column content */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Fleet Economics */}
        <section className="xl:col-span-5 bg-white border border-[#E2E7E1] rounded-xl p-5 space-y-3">
          <h2 className="text-[16px] font-semibold text-[#141E19]">Fleet Economics &amp; Asset Contribution</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead className="border-b border-[#E2E7E1] text-[#4E5D55]">
                <tr>
                  <th className="text-left font-medium py-2">Asset Code</th>
                  <th className="text-left font-medium py-2">Machine Name</th>
                  <th className="text-right font-medium py-2">Revenue</th>
                  <th className="text-right font-medium py-2">Running Cost</th>
                  <th className="text-right font-medium py-2">Net Contribution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2ED]">
                {FLEET_ECON.map((f) => (
                  <tr key={f.code}>
                    <td className="py-3 font-medium text-[#141E19]">{f.code}</td>
                    <td className="py-3">
                      <div className="font-medium text-[#141E19]">{f.name}</div>
                      <div className="text-[11px] font-mono text-[#718077]">{f.hrs}</div>
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums">{f.rev}</td>
                    <td className="py-3 text-right font-mono tabular-nums text-[#4E5D55]">{f.cost}</td>
                    <td className="py-3 text-right">
                      <span className="inline-block px-2 py-0.5 rounded bg-[#E7F6EC] text-[#166534] font-mono font-semibold tabular-nums">
                        {f.net}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11.5px] text-[#718077] pt-2">
            View detailed machine P&amp;L • Subsidy Claim: Harvester CH-02 (40% Submitted)
          </p>
        </section>

        {/* Right: Collections, Ageing & Recent Khata */}
        <section className="xl:col-span-7 bg-white border border-[#E2E7E1] rounded-xl p-5 space-y-5">
          <h2 className="text-[16px] font-semibold text-[#141E19]">Collections, Ageing &amp; Recent Khata</h2>

          {/* Ageing stats */}
          <div>
            <div className="text-[13px] font-semibold text-[#141E19] mb-2.5">Dues &amp; Ageing by Village</div>
            <div className="grid grid-cols-3 gap-4 mb-4">
              <div className="border-l-[3px] border-[#1F6E4A] pl-3">
                <div className="text-[11px] text-[#718077]">0-30 days</div>
                <div className="text-[15px] font-bold font-mono text-[#166534]">₹2,42,400 (70%)</div>
              </div>
              <div className="border-l-[3px] border-[#E5A00D] pl-3">
                <div className="text-[11px] text-[#718077]">31-60 days</div>
                <div className="text-[15px] font-bold font-mono text-[#D97706]">₹84,000 (24%)</div>
              </div>
              <div className="border-l-[3px] border-[#DC2626] pl-3">
                <div className="text-[11px] text-[#718077]">60+ days (Overdue)</div>
                <div className="text-[15px] font-bold font-mono text-[#B91C1C]">₹20,000 (6%)</div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead className="bg-[#FAFBF9] border-y border-[#E2E7E1] text-[#4E5D55]">
                  <tr>
                    <th className="text-left font-medium px-3 py-2">Village Breakdown</th>
                    <th className="text-right font-medium px-3 py-2">Earned</th>
                    <th className="text-right font-medium px-3 py-2">Collected</th>
                    <th className="text-left font-medium px-3 py-2">Dues</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2ED]">
                  {VILLAGE_BREAKDOWN.map((v) => (
                    <tr key={v.village}>
                      <td className="px-3 py-2 font-medium text-[#141E19]">{v.village}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{v.earned}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{v.collected}</td>
                      <td className="px-3 py-2 font-mono tabular-nums text-[#334155]">{v.dues}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Recent Ledger Entries */}
          <div>
            <div className="text-[13px] font-semibold text-[#141E19] mb-2">Recent Ledger Entries &amp; Payments</div>
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead className="bg-[#FAFBF9] border-y border-[#E2E7E1] text-[#4E5D55]">
                  <tr>
                    <th className="text-left font-medium px-2.5 py-2">Date/Time</th>
                    <th className="text-left font-medium px-2.5 py-2">Farmer &amp; Village</th>
                    <th className="text-right font-medium px-2.5 py-2">Amount</th>
                    <th className="text-left font-medium px-2.5 py-2">Method</th>
                    <th className="text-left font-medium px-2.5 py-2">Status / Allocation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2ED]">
                  {RECENT_LEDGER.map((r, i) => (
                    <tr key={i}>
                      <td className="px-2.5 py-2 font-mono text-[#718077] whitespace-nowrap">{r.dt}</td>
                      <td className="px-2.5 py-2 font-medium text-[#141E19] whitespace-nowrap">{r.farmer}</td>
                      <td className="px-2.5 py-2 text-right font-mono tabular-nums font-semibold">{r.amt}</td>
                      <td className="px-2.5 py-2 text-[#4E5D55] whitespace-nowrap">{r.method}</td>
                      <td className="px-2.5 py-2 text-[#4E5D55]">{r.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
