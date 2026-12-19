import { useState } from 'react';
import { AlertTriangle, Check, Fuel, Plus, TrendingUp } from 'lucide-react';
import { Button } from '../components/ui';

export function FleetScreen({ onToast }: { onToast: (text: string, tone?: 'success' | 'error' | 'info') => void }) {
  const [tab, setTab] = useState<'health' | 'tickets' | 'parts' | 'fuel'>('health');
  const [released, setReleased] = useState(false);

  return (
    <div className="space-y-5">
      {/* Header matching Fleet screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold text-[#141E19] tracking-tight">Fleet Health, Maintenance &amp; Parts</h1>
          <p className="text-[12.5px] text-[#718077]">Indore Hub • 19 Dec 2026 • 17 Active Assets</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="secondary" size="sm" onClick={() => onToast('Log Diesel Fill opened.', 'info')}>
            <Fuel className="w-3.5 h-3.5" /> Log Diesel Fill
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onToast('Pre-season parts report generated.', 'info')}>
            <TrendingUp className="w-3.5 h-3.5" /> Pre-Season Parts Report
          </Button>
          <Button variant="primary" size="sm" onClick={() => onToast('Log Breakdown Ticket opened.', 'info')}>
            <Plus className="w-3.5 h-3.5" /> Log Breakdown Ticket
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-6 border-b border-[#E2E7E1] overflow-x-auto text-[13px]">
        {[
          ['health', 'Machine Health (17 Assets)'],
          ['tickets', 'Breakdown Tickets (1)'],
          ['parts', 'Parts Stock'],
          ['fuel', 'Diesel & Running Costs'],
        ].map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k as typeof tab)}
            className={`pb-2.5 whitespace-nowrap shrink-0 font-medium border-b-2 cursor-pointer ${
              tab === k ? 'border-[#163F2E] text-[#141E19] font-semibold' : 'border-transparent text-[#718077]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* 4 KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[12.5px] font-semibold text-[#141E19]">Active Machines</div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#163F2E] mt-1">{released ? '16 / 17' : '15 / 17'}</div>
          <div className="text-[11px] text-[#718077]">{released ? '1 in maintenance' : '1 in maintenance • 1 breakdown'}</div>
        </div>
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[12.5px] font-semibold text-[#141E19]">Breakdowns</div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#DC2626] mt-1">{released ? 0 : 1}</div>
          <div className="text-[11px] text-[#718077]">CH-01 (Combine) • {released ? 'Released' : 'Mechanic dispatched'}</div>
        </div>
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[12.5px] font-semibold text-[#141E19]">Service Overdue</div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#D97706] mt-1">1</div>
          <div className="text-[11px] text-[#718077]">T-07 (Mahindra) • 80 hrs past 250h interval</div>
        </div>
        <div className="bg-white border border-[#E2E7E1] rounded-xl p-4">
          <div className="text-[12.5px] font-semibold text-[#141E19]">Low Stock Parts</div>
          <div className="text-[26px] font-bold font-mono tabular-nums text-[#D97706] mt-1">2</div>
          <div className="text-[11px] text-[#718077]">V-Belt B-85 &amp; Swaraj Filter</div>
        </div>
      </div>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Machine Health Grid */}
        <section className="xl:col-span-8 bg-white border border-[#E2E7E1] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-[#141E19]">Machine Health &amp; Fleet Status</h2>
            <select className="px-3 py-1.5 text-[12px] bg-white border border-[#D5DDD7] rounded-lg">
              <option>All Assets</option>
              <option>Tractors</option>
              <option>Combines</option>
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Combine CH-01 Breakdown */}
            <div className={`rounded-xl p-4 space-y-3 border ${released ? 'border-[#E2E7E1] bg-white' : 'border-[#FCA5A5] bg-[#FFFDFD]'}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[15px] font-bold text-[#141E19]">Combine CH-01</div>
                  <div className="text-[12px] text-[#718077]">Claas Crop Tiger</div>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${released ? 'bg-[#DCFCE7] text-[#166534]' : 'bg-[#FEE2E2] text-[#991B1B]'}`}>
                  {released ? '● OK' : 'BREAKDOWN'}
                </span>
              </div>
              <p className="text-[12px] text-[#334155]">
                Engine: 1,280 hrs • {released ? 'Drive belt replaced • Released' : 'Broken V-Belt mid-field'} • Sanwer Road Field • Operator: Vijay Kumar
              </p>
              <div className="space-y-1">
                <div className="text-[11px] text-[#718077]">Service</div>
                <div className="flex items-center gap-2.5">
                  <div className="flex-1 h-2.5 rounded-full bg-[#EFF3EE] overflow-hidden">
                    <div className={`h-full rounded-full ${released ? 'bg-[#1F6E4A]' : 'bg-[#DC2626]'}`} style={{ width: released ? '70%' : '100%' }} />
                  </div>
                  <span className="text-[12px] font-mono font-semibold">{released ? '70%' : '100%'}</span>
                </div>
              </div>
            </div>

            {/* Tractor T-07 Service Overdue */}
            <div className="rounded-xl p-4 space-y-3 border border-[#E2E7E1] bg-white">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[15px] font-bold text-[#141E19]">Tractor T-07</div>
                  <div className="text-[12px] text-[#718077]">Mahindra 575</div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] text-[10.5px] font-bold">
                  <AlertTriangle className="w-3 h-3" /> SERVICE OVERDUE
                </span>
              </div>
              <p className="text-[12px] text-[#334155]">
                Engine: 1,520 hrs (80 hrs past 250h service) • Warning at booking • Workshop scheduled
              </p>
              <div className="space-y-1">
                <div className="text-[11px] text-[#718077]">Service</div>
                <div className="flex items-center gap-2.5">
                  <div className="flex-1 h-2.5 rounded-full bg-[#EFF3EE] overflow-hidden">
                    <div className="h-full rounded-full hatch-amber-bar w-full" />
                  </div>
                  <span className="text-[12px] font-mono font-semibold">100%</span>
                </div>
              </div>
            </div>

            {/* Tractor T-01 OK */}
            <div className="rounded-xl p-4 space-y-3 border border-[#E2E7E1] bg-white">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[15px] font-bold text-[#141E19]">Tractor T-01</div>
                  <div className="text-[12px] text-[#718077]">John Deere 5050</div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] text-[10.5px] font-bold">● OK</span>
              </div>
              <p className="text-[12px] text-[#334155]">Engine: 1,420 hrs • Next service in 80 hrs • Working at Rampur • Operator: Suresh Yadav</p>
              <div className="space-y-1">
                <div className="text-[11px] text-[#718077]">Service</div>
                <div className="flex items-center gap-2.5">
                  <div className="flex-1 h-2.5 rounded-full bg-[#EFF3EE] overflow-hidden">
                    <div className="h-full rounded-full bg-[#1F6E4A] w-[74%]" />
                  </div>
                  <span className="text-[12px] font-mono font-semibold">74%</span>
                </div>
              </div>
            </div>

            {/* Tractor T-02 OK */}
            <div className="rounded-xl p-4 space-y-3 border border-[#E2E7E1] bg-white">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[15px] font-bold text-[#141E19]">Tractor T-02</div>
                  <div className="text-[12px] text-[#718077]">Mahindra 575</div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] text-[10.5px] font-bold">● OK</span>
              </div>
              <p className="text-[12px] text-[#334155]">Engine: 1,190 hrs • Next service in 110 hrs • Standby at Depot</p>
              <div className="space-y-1">
                <div className="text-[11px] text-[#718077]">Service</div>
                <div className="flex items-center gap-2.5">
                  <div className="flex-1 h-2.5 rounded-full bg-[#EFF3EE] overflow-hidden">
                    <div className="h-full rounded-full bg-[#1F6E4A] w-[62%]" />
                  </div>
                  <span className="text-[12px] font-mono font-semibold">62%</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right rail: Active Breakdown Ticket + Parts Reorder */}
        <div className="xl:col-span-4 space-y-5">
          <section className="bg-white border border-[#E2E7E1] rounded-xl p-5 space-y-2.5 text-[12.5px]">
            <h2 className="text-[15px] font-semibold text-[#141E19]">Active Breakdown Ticket #MNT-041 (CH-01)</h2>
            <div><span className="text-[#718077]">Machine:</span> <span className="font-medium text-[#141E19]">Combine CH-01 (Claas Crop Tiger)</span></div>
            <div><span className="text-[#718077]">Reported:</span> Today 10:45 AM by Operator Vijay Kumar mid-field</div>
            <div><span className="text-[#718077]">Issue:</span> Broken drive belt (V-Belt B-85) mid-field wheat harvest</div>
            <div><span className="text-[#718077]">Assigned Mechanic:</span> Ashok Sharma ({released ? 'Released' : 'Status: In Progress • On-site'})</div>
            <div><span className="text-[#718077]">Allocated Parts:</span> 1x V-Belt B-85 (Code: PRT-V85), 2x Tensioner pins</div>
            <div><span className="text-[#718077]">Cost Estimate:</span> <span className="font-mono font-semibold">₹2,450</span></div>
            <Button
              variant="primary"
              className="w-full mt-2"
              disabled={released}
              onClick={() => {
                setReleased(true);
                onToast('Combine CH-01 released back to active fleet.', 'success');
              }}
            >
              <Check className="w-4 h-4" />
              {released ? 'Machine Released' : 'Complete & Release Machine'}
            </Button>
          </section>

          <section className="bg-white border border-[#E2E7E1] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-[#141E19]">Parts Stock &amp; Reorder Alerts</h2>
              <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] text-[10.5px] font-medium whitespace-nowrap">2 items below safety stock</span>
            </div>
            <div className="space-y-2.5 text-[12.5px]">
              {[
                { name: 'V-Belt B-85', stock: '1 left (Reorder: 3)', alert: true },
                { name: 'Engine Oil Filter (Swaraj)', stock: '2 left (Reorder: 5)', alert: true },
                { name: 'Seed Drill Sowing Tines', stock: '12 left', alert: false },
                { name: 'Air Filter (Mahindra)', stock: '4 left', alert: false },
              ].map((p) => (
                <div key={p.name} className="flex items-center justify-between gap-2 py-1">
                  <span className="font-medium text-[#141E19]">{p.name}</span>
                  <span className="text-[#4E5D55] text-[12px]">{p.stock}</span>
                  {p.alert ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] text-[10.5px] font-semibold whitespace-nowrap">
                      <AlertTriangle className="w-3 h-3" /> Reorder Now
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] text-[10.5px] font-semibold">OK</span>
                  )}
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setTab('parts')} className="text-[12px] font-medium text-[#163F2E] hover:underline cursor-pointer">
              View Full Parts Inventory →
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
