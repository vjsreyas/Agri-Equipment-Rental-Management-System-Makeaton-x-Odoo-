import { AlertTriangle, Calendar, CheckCircle2, Download, Plus } from 'lucide-react';
import { Button } from '../components/ui';

export function JobsScreen({
  onToast,
  onOpenOperator,
}: {
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  onOpenOperator: () => void;
}) {
  return (
    <div className="space-y-5">
      {/* Header matching Jobs screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-bold text-[#141E19] tracking-tight">Job Execution &amp; Tracking • Live Operations</h1>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => onToast('Job log exported as CSV.', 'success')}>
            <Download className="w-3.5 h-3.5" /> Export Job Log
          </Button>
          <Button variant="primary" size="sm" onClick={() => onToast('Create manual job form opened.', 'info')}>
            <Plus className="w-3.5 h-3.5" /> Create Manual Job
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 text-[12.5px]">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-white border border-[#D5DDD7] rounded-lg font-medium text-[#141E19]">
          <Calendar className="w-3.5 h-3.5 text-[#4E5D55]" /> Today, 19 Dec 2026
        </div>
        <select className="px-3 py-1.5 bg-white border border-[#D5DDD7] rounded-lg"><option>Service: All Services</option></select>
        <select className="px-3 py-1.5 bg-white border border-[#D5DDD7] rounded-lg"><option>Village: All Villages</option></select>
        <select className="px-3 py-1.5 bg-white border border-[#D5DDD7] rounded-lg"><option>Operator: All Operators</option></select>
      </div>

      {/* 5 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[12.5px] font-semibold text-[#141E19]">Total Jobs Today</div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#141E19] mt-1">8</div>
          <div className="text-[11px] text-[#718077]">2 in progress • 4 scheduled • 2 verified</div>
        </div>
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[12.5px] font-semibold text-[#141E19]">Dispatched / En Route</div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#141E19] mt-1">2</div>
          <div className="text-[11px] text-[#718077]">T-01 &amp; T-05 en route to fields</div>
        </div>
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[12.5px] font-semibold text-[#141E19]">Active Working</div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#141E19] mt-1">1</div>
          <div className="text-[11px] text-[#718077]">JB-1042 • Ramu Kumar • Rampur</div>
        </div>
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[12.5px] font-semibold text-[#141E19]">Completed &amp; Verified</div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#141E19] mt-1">2</div>
          <div className="text-[11px] text-[#718077]">OTP confirmed • Invoices generated</div>
        </div>
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[12.5px] font-semibold text-[#141E19] inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-[#DC2626]" /> Interrupted / Alerts
          </div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#DC2626] mt-1">1</div>
          <div className="text-[11px] text-[#718077]">CH-01: Machine breakdown mid-field</div>
        </div>
      </div>

      {/* 5-Column Kanban */}
      <div className="overflow-x-auto pb-2 scrollbar-thin">
        <div className="grid grid-cols-5 gap-3.5 min-w-[1140px] items-start">
          {/* Col 1 */}
          <div className="space-y-3">
            <div className="text-[11.5px] font-bold tracking-wider text-[#4E5D55]">CONFIRMED / SCHEDULED (2)</div>
            <div className="bg-white border border-[#E2E7E1] rounded-xl p-3.5 space-y-1.5 text-[12px]">
              <div className="text-[14px] font-bold text-[#141E19]">JB-1045 • Devi Prasad</div>
              <div className="text-[#718077]">Sanwer Village</div>
              <div className="text-[#334155]">Seed Drill Sowing • 10.0 acres • Est. 4.5h</div>
              <div className="text-[#334155]">Resource: Tractor T-04 + Seed Drill SD-04</div>
              <div className="text-[#334155]">Operator: Rajesh Lal (OP-06)</div>
              <div className="text-[#334155]">Scheduled: 01:30 PM • Est: ₹9,000</div>
              <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] text-[11px] font-semibold">Ready for Dispatch</span>
            </div>
            <div className="bg-white border border-[#E2E7E1] rounded-xl p-3.5 space-y-1.5 text-[12px]">
              <div className="text-[14px] font-bold text-[#141E19]">JB-1046 • Dilip Patel</div>
              <div className="text-[#718077]">Bicholi Village</div>
              <div className="text-[#334155]">Tractor Rotavator • 6.0 acres • Est. 3h</div>
              <div className="text-[#334155]">Resource: Tractor T-02 + Rotavator RV-01</div>
              <div className="text-[#334155]">Operator: Vijay Kumar (OP-02)</div>
              <div className="text-[#334155]">Scheduled: 02:30 PM • Est: ₹3,600</div>
            </div>
          </div>

          {/* Col 2 */}
          <div className="space-y-3">
            <div className="text-[11.5px] font-bold tracking-wider text-[#4E5D55]">DISPATCHED / EN ROUTE (2)</div>
            <div className="bg-white border border-[#E2E7E1] rounded-xl p-3.5 space-y-1.5 text-[12px]">
              <div className="text-[14px] font-bold text-[#141E19]">JB-1044 • Mohan Lal</div>
              <div className="text-[#718077]">Rampur Village</div>
              <div className="text-[#334155]">Seed Drill Sowing • 8.0 acres</div>
              <div className="text-[#334155]">Tractor T-01 + SD-01</div>
              <div className="text-[#334155]">Operator: Suresh Yadav (OP-04)</div>
              <div className="text-[#334155]">Dispatched: 11:30 AM (20m travel)</div>
              <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full bg-[#EFF3EE] text-[#4E5D55] text-[11px] font-medium">On Travel • ETA 11:55 AM</span>
            </div>
            <div className="bg-white border border-[#E2E7E1] rounded-xl p-3.5 space-y-1.5 text-[12px]">
              <div className="text-[14px] font-bold text-[#141E19]">JB-1043 • Karan Singh</div>
              <div className="text-[#718077]">Bicholi Village</div>
              <div className="text-[#334155]">Seed Drill Sowing • 12.0 acres</div>
              <div className="text-[#334155]">Tractor T-05 + SD-03</div>
              <div className="text-[#334155]">Operator: Vijay Kumar (OP-02)</div>
              <div className="text-[#334155]">Dispatched: 11:45 AM • Arriving at field</div>
            </div>
          </div>

          {/* Col 3 - Blue Active */}
          <div className="space-y-3">
            <div className="text-[11.5px] font-bold tracking-wider text-[#4E5D55]">IN PROGRESS (1)</div>
            <button
              type="button"
              onClick={onOpenOperator}
              className="w-full text-left bg-[#F4F8FF] border-2 border-[#3B82F6] rounded-xl p-3.5 space-y-1.5 text-[12px] cursor-pointer hover:bg-[#ECF4FF]"
            >
              <div className="text-[14px] font-bold text-[#141E19]">JB-1042 • Ramu Kumar</div>
              <div className="text-[#4E5D55]">Rampur Main Field</div>
              <div className="text-[#334155]">Seed Drill Sowing • 7.5 acres (12 bigha)</div>
              <div className="text-[#334155]">Tractor T-03 (Mahindra 575) + Seed Drill SD-02</div>
              <div className="text-[#334155]">Operator: Suresh Yadav (OP-04)</div>
              <div className="text-[#334155]">Started: 08:12 AM • 4.1 hrs running</div>
              <div className="text-[#334155] font-mono">Meter: 1,204.0 → working</div>
              <div className="text-[#334155]">Progress: 70% completed • GPS Active</div>
              <span className="inline-flex items-center gap-1.5 mt-1 px-2.5 py-0.5 rounded-full bg-[#DBEAFE] text-[#1D4ED8] text-[11px] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]" /> IN PROGRESS • 1,207.5 hrs
              </span>
            </button>
          </div>

          {/* Col 4 */}
          <div className="space-y-3">
            <div className="text-[11.5px] font-bold tracking-wider text-[#4E5D55]">VERIFIED / COMPLETED (2)</div>
            <div className="bg-white border border-[#E2E7E1] rounded-xl p-3.5 space-y-1.5 text-[12px]">
              <div className="text-[14px] font-bold text-[#141E19]">JB-1039 • Hariram Patel</div>
              <div className="text-[#718077]">Bicholi Village</div>
              <div className="text-[#334155]">Tractor Rotavator • 5.0 acres</div>
              <div className="text-[#334155] font-mono">Meter: 842.5 → 847.5 (5.0 hrs)</div>
              <div className="text-[#334155]">Operator: Vijay Kumar (OP-02)</div>
              <div className="text-[#334155] font-medium">Done 11:12 AM • ₹4,500</div>
              <span className="inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] text-[11px] font-semibold">
                <CheckCircle2 className="w-3 h-3" /> OTP Verified
              </span>
            </div>
            <div className="bg-white border border-[#E2E7E1] rounded-xl p-3.5 space-y-1.5 text-[12px]">
              <div className="text-[14px] font-bold text-[#141E19]">JB-1038 • Radheshyam</div>
              <div className="text-[#718077]">Rampur Village</div>
              <div className="text-[#334155]">Tractor Rotavator • 4.0 acres</div>
              <div className="text-[#334155] font-mono">Meter: 1,012.0 → 1,016.0 (4.0 hrs)</div>
              <div className="text-[#334155]">Operator: Manoj Kumar</div>
              <div className="text-[#334155] font-medium">Done 10:30 AM • ₹3,600</div>
              <span className="inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] text-[11px] font-semibold">
                <CheckCircle2 className="w-3 h-3" /> OTP Verified
              </span>
            </div>
          </div>

          {/* Col 5 - Red Alert */}
          <div className="space-y-3">
            <div className="text-[11.5px] font-bold tracking-wider text-[#4E5D55]">INTERRUPTED / DISPUTED (1)</div>
            <div className="bg-[#FFF5F5] border border-[#FCA5A5] rounded-xl p-3.5 space-y-1.5 text-[12px]">
              <div className="text-[14px] font-bold text-[#141E19]">JB-1041 • Shivraj Singh</div>
              <div className="text-[#718077]">Sanwer Village</div>
              <div className="text-[#334155]">Combine Harvesting • Combine CH-01</div>
              <div className="text-[#334155]">Operator: Vijay Kumar (OP-02)</div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#991B1B] text-[10.5px] font-bold">
                <AlertTriangle className="w-3 h-3" /> INTERRUPTED • 10:45 AM
              </span>
              <div className="text-[#334155] pt-0.5">Reason: Broken drive belt mid-field. 3 bookings affected.</div>
              <div className="text-[#334155]">Status: Mechanic Ashok Sharma on-site repairing</div>
              <span className="inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 rounded-full bg-[#FEE2E2] text-[#991B1B] text-[11px] font-semibold">
                Breakdown Alert
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
