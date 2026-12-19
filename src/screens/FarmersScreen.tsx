import { useState } from 'react';
import { CheckCircle2, CreditCard, FileText, MapPin, Phone, Plus, Search, Share2, Users, Pencil, Camera } from 'lucide-react';
import { Button } from '../components/ui';

const FARMERS_LIST = [
  { id: 'rk', initials: 'RK', name: 'Ramu Kumar', nameHi: 'रामू कुमार', village: 'Rampur', phone: '+91 98260 12345', fields: '2 fields (12.5 ac total) • Rampur Co-op', dues: '₹9,700', duesTone: 'red', activeTag: 'Active Booking • Today', earned: '₹15,750', collected: '₹6,050', group: 'Rampur Farmers Co-op Member (10% group rate)', dueNote: 'Due: Post-Mandi, 15 Jan 2027' },
  { id: 'ks', initials: 'KS', name: 'Karan Singh', nameHi: 'करण सिंह', village: 'Bicholi', phone: '+91 98260 55432', fields: '1 field (6.0 ac)', dues: '₹0', duesTone: 'amber', activeTag: '', earned: '₹4,500', collected: '₹4,500', group: '', dueNote: 'Settled' },
  { id: 'dp', initials: 'DP', name: 'Devi Prasad', nameHi: 'देवी प्रसाद', village: 'Sanwer', phone: '+91 94250 88712', fields: '3 fields (18.5 ac)', dues: '₹12,400 (Overdue)', duesTone: 'red', activeTag: '', earned: '₹22,400', collected: '₹10,000', group: '', dueNote: 'Overdue 35d (14 Nov)' },
  { id: 'ml', initials: 'ML', name: 'Mohan Lal', nameHi: 'मोहन लाल', village: 'Rampur', phone: '+91 98261 44556', fields: '2 fields (10.0 ac)', dues: '₹0', duesTone: 'amber', activeTag: '', earned: '₹8,500', collected: '₹8,500', group: '', dueNote: 'Settled' },
  { id: 'ss', initials: 'SS', name: 'Shivraj Singh', nameHi: 'शिवराज सिंह', village: 'Kampel', phone: '+91 98260 11223', fields: '1 field (12.0 ac)', dues: '₹6,300', duesTone: 'amber', activeTag: '', earned: '₹15,300', collected: '₹9,000', group: '', dueNote: 'Due: 25 Dec 2026' },
];

export function FarmersScreen({
  onOpenPayment,
  onOpenBill,
  onToast,
}: {
  onOpenPayment: () => void;
  onOpenBill: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [selectedId, setSelectedId] = useState('rk');
  const [search, setSearch] = useState('Ramu Kumar');
  const farmer = FARMERS_LIST.find((f) => f.id === selectedId) ?? FARMERS_LIST[0];

  return (
    <div className="space-y-4">
      {/* Header matching Farmers screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-bold text-[#141E19] tracking-tight">Farmers &amp; Registered Fields • CRM Directory</h1>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#718077] absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 pr-3 py-1.5 text-[12.5px] bg-white border border-[#D5DDD7] rounded-lg w-48 outline-none focus:border-[#163F2E]" />
          </div>
          <select className="px-3 py-1.5 text-[12.5px] bg-white border border-[#D5DDD7] rounded-lg">
            <option>All 40 Villages</option>
            <option>Rampur</option>
            <option>Bicholi</option>
            <option>Sanwer</option>
          </select>
          <select className="px-3 py-1.5 text-[12.5px] bg-white border border-[#D5DDD7] rounded-lg">
            <option>All Farmers</option>
            <option>With Dues</option>
          </select>
          <Button variant="primary" size="sm" onClick={() => onToast('Register New Farmer dialog opened.', 'info')}>
            <Plus className="w-3.5 h-3.5" /> Register New Farmer
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left List */}
        <section className="xl:col-span-4 bg-white border border-[#E2E7E1] rounded-xl p-4 space-y-3">
          <h2 className="text-[15px] font-semibold text-[#141E19]">Farmers (1,204 registered)</h2>
          <div className="space-y-2.5">
            {FARMERS_LIST.map((f) => {
              const active = f.id === selectedId;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSelectedId(f.id)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                    active ? 'bg-[#ECF6EE] border-[#166534]/50' : 'bg-white border-[#E2E7E1] hover:border-[#CBD4CA]'
                  }`}
                >
                  <div className="text-[13.5px] font-semibold text-[#141E19]">{f.name} • {f.village}</div>
                  <div className="text-[11.5px] text-[#4E5D55] mt-0.5">{f.phone}</div>
                  <div className="text-[11.5px] text-[#718077] mt-0.5">{f.fields}</div>
                  <div className="mt-2">
                    <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${f.duesTone === 'red' ? 'bg-[#FEE2E2] text-[#991B1B]' : 'bg-[#FEF3C7] text-[#92400E]'}`}>
                      Dues: {f.dues}
                    </span>
                  </div>
                  {f.activeTag && <div className="text-[11px] font-medium text-[#166534] mt-1.5">{f.activeTag}</div>}
                </button>
              );
            })}
          </div>
        </section>

        {/* Right Farmer Profile */}
        <section className="xl:col-span-8 bg-white border border-[#E2E7E1] rounded-xl p-5 space-y-5">
          <h2 className="text-[16px] font-semibold text-[#141E19]">Farmer Profile: {farmer.name} ({farmer.nameHi})</h2>

          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-5 border-b border-[#E2E7E1]">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-full bg-[#E5EDE7] text-[#163F2E] font-bold text-[16px] flex items-center justify-center shrink-0">
                {farmer.initials}
              </div>
              <div className="space-y-1">
                <div className="text-[17px] font-bold text-[#141E19]">{farmer.name} ({farmer.nameHi})</div>
                <div className="flex items-center gap-2 text-[12px] text-[#4E5D55] flex-wrap">
                  <span className="inline-flex items-center gap-1"><Phone className="w-3.5 h-3.5 text-[#718077]" /> {farmer.phone}</span>
                  <span className="inline-flex items-center gap-1 text-[#166534] font-medium"><CheckCircle2 className="w-3.5 h-3.5" /> OTP Verified</span>
                </div>
                <div className="text-[12px] text-[#4E5D55] inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#718077]" /> {farmer.village} (Indore Rural) • Hindi
                </div>
                {farmer.group && (
                  <div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#ECFDF3] border border-[#BBF7D0] text-[#166534] text-[11px] font-medium mt-1">
                      <Users className="w-3 h-3" /> {farmer.group}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap lg:flex-nowrap items-stretch gap-3">
              <div className="border border-[#E2E7E1] rounded-xl px-4 py-2.5 min-w-[104px]">
                <div className="text-[11px] text-[#718077]">Total Earned</div>
                <div className="text-[18px] font-bold font-mono tabular-nums text-[#141E19] mt-0.5">{farmer.earned}</div>
              </div>
              <div className="border border-[#E2E7E1] rounded-xl px-4 py-2.5 min-w-[104px]">
                <div className="text-[11px] text-[#718077]">Collected</div>
                <div className="text-[18px] font-bold font-mono tabular-nums text-[#166534] mt-0.5">{farmer.collected}</div>
              </div>
              <div className="border border-[#FCA5A5] bg-[#FEF2F2] rounded-xl px-4 py-2.5 min-w-[126px]">
                <div className="text-[11px] text-[#991B1B] font-medium">Outstanding Khata</div>
                <div className="text-[18px] font-bold font-mono tabular-nums text-[#B91C1C] mt-0.5">{farmer.dues.split(' ')[0]}</div>
                <div className="text-[10.5px] text-[#991B1B]/80">{farmer.dueNote}</div>
              </div>
              <div className="flex flex-col gap-1.5 min-w-[168px]">
                <Button variant="primary" size="sm" onClick={onOpenPayment}>
                  <CreditCard className="w-3.5 h-3.5" /> Record Payment
                </Button>
                <Button variant="secondary" size="sm" onClick={() => onToast(`WhatsApp statement shared with ${farmer.name}.`, 'success')}>
                  <Share2 className="w-3.5 h-3.5" /> Share Statement (WhatsApp)
                </Button>
                <Button variant="secondary" size="sm" onClick={onOpenBill}>
                  <FileText className="w-3.5 h-3.5" /> PDF Statement
                </Button>
              </div>
            </div>
          </div>

          {/* Registered Fields */}
          <div className="space-y-3">
            <h3 className="text-[14px] font-semibold text-[#141E19]">Registered Fields &amp; Land Conversion (Indore District: 1 bigha = 0.625 acres)</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="border border-[#E2E7E1] rounded-xl p-4 space-y-1.5">
                <div className="text-[13.5px] font-semibold text-[#141E19]">Rampur Main Field</div>
                <div className="text-[12px] text-[#334155]">12.0 bigha → <span className="font-semibold">7.500 acres</span> canonical (Indore factor 0.625) • Crop: Soybean (Kharif) / Wheat (Rabi)</div>
                <div className="text-[11.5px] text-[#718077]">GPS: 22.7541, 75.9123 near Rampur School • Soil: Black cotton</div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-[11px] text-[#718077]">Last Job: 19 Dec 2026 (Seed Drill Sowing)</span>
                  <button type="button" onClick={() => onToast('Edit field versioning ready.', 'info')} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-[#D5DDD7] rounded-md text-[#334155] hover:bg-[#F7F9F6] cursor-pointer">
                    <Pencil className="w-3 h-3" /> Edit Field
                  </button>
                </div>
              </div>
              <div className="border border-[#E2E7E1] rounded-xl p-4 space-y-1.5">
                <div className="text-[13.5px] font-semibold text-[#141E19]">Canal Side Field</div>
                <div className="text-[12px] text-[#334155]">8.0 bigha → <span className="font-semibold">5.000 acres</span> canonical (Indore factor 0.625) • Crop: Soybean (Kharif)</div>
                <div className="text-[11.5px] text-[#718077]">GPS: 22.7562, 75.9145 near Canal Branch 2</div>
                <div className="flex justify-end pt-2">
                  <button type="button" onClick={() => onToast('Edit field versioning ready.', 'info')} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-[#D5DDD7] rounded-md text-[#334155] hover:bg-[#F7F9F6] cursor-pointer">
                    <Pencil className="w-3 h-3" /> Edit Field
                  </button>
                </div>
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => onToast('Add New Field form opened.', 'info')}>
              <Plus className="w-3.5 h-3.5" /> Add New Field
            </Button>
          </div>

          {/* Job History & Bookings */}
          <div className="space-y-2.5">
            <h3 className="text-[14px] font-semibold text-[#141E19]">Job History &amp; Bookings</h3>
            <div className="border border-[#E2E7E1] rounded-xl overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead className="bg-[#F7F9F6] text-[#4E5D55] border-b border-[#E2E7E1]">
                  <tr>
                    <th className="text-left font-medium px-3 py-2">Job ID</th>
                    <th className="text-left font-medium px-3 py-2">Date</th>
                    <th className="text-left font-medium px-3 py-2">Service</th>
                    <th className="text-left font-medium px-3 py-2">Field</th>
                    <th className="text-left font-medium px-3 py-2">Area/Hours</th>
                    <th className="text-left font-medium px-3 py-2">Rate</th>
                    <th className="text-right font-medium px-3 py-2">Total Amount</th>
                    <th className="text-center font-medium px-3 py-2">Status</th>
                    <th className="text-left font-medium px-3 py-2">Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2ED]">
                  <tr>
                    <td className="px-3 py-2.5 font-mono font-medium">JB-1042</td>
                    <td className="px-3 py-2.5 text-[#4E5D55]">19 Dec 2026</td>
                    <td className="px-3 py-2.5">Seed Drill (Sowing)</td>
                    <td className="px-3 py-2.5 text-[#4E5D55]">Rampur Main</td>
                    <td className="px-3 py-2.5 font-mono">7.5 acres (5.0 hrs)</td>
                    <td className="px-3 py-2.5 font-mono">₹900/ac</td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold">₹6,750</td>
                    <td className="px-3 py-2.5 text-center"><span className="px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] text-[10.5px] font-semibold">VERIFIED</span></td>
                    <td className="px-3 py-2.5 text-[#4E5D55]"><span className="inline-flex items-center gap-1"><Camera className="w-3 h-3" /> Meter &amp; Field</span></td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2.5 font-mono font-medium">JB-0891</td>
                    <td className="px-3 py-2.5 text-[#4E5D55]">15 Oct 2026</td>
                    <td className="px-3 py-2.5">Rotavator Tillage</td>
                    <td className="px-3 py-2.5 text-[#4E5D55]">Rampur Main</td>
                    <td className="px-3 py-2.5 font-mono">7.5 acres (4.5 hrs)</td>
                    <td className="px-3 py-2.5 font-mono">₹1,000/hr</td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold">₹4,500</td>
                    <td className="px-3 py-2.5 text-center"><span className="px-2 py-0.5 rounded-full bg-[#ECFDF3] text-[#166534] text-[10.5px] font-semibold">COMPLETED</span></td>
                    <td className="px-3 py-2.5 text-[#4E5D55]"><span className="inline-flex items-center gap-1"><Camera className="w-3 h-3" /> Meter photo</span></td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2.5 font-mono font-medium">JB-0612</td>
                    <td className="px-3 py-2.5 text-[#4E5D55]">22 Jun 2026</td>
                    <td className="px-3 py-2.5">Tractor Sowing</td>
                    <td className="px-3 py-2.5 text-[#4E5D55]">Canal Side</td>
                    <td className="px-3 py-2.5 font-mono">5.0 acres</td>
                    <td className="px-3 py-2.5 font-mono">₹900/ac</td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold">₹4,500</td>
                    <td className="px-3 py-2.5 text-center"><span className="px-2 py-0.5 rounded-full bg-[#ECFDF3] text-[#166534] text-[10.5px] font-semibold">COMPLETED</span></td>
                    <td className="px-3 py-2.5 text-[#4E5D55]"><span className="inline-flex items-center gap-1"><Camera className="w-3 h-3" /> Meter photo</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* WhatsApp Log */}
          <div className="space-y-2">
            <h3 className="text-[14px] font-semibold text-[#141E19]">WhatsApp Communication Log</h3>
            <ul className="space-y-1.5 text-[12px] text-[#4E5D55]">
              <li><span className="font-mono text-[#718077]">19 Dec 12:10 PM</span> • Sent: Payment Receipt for ₹3,000 (UPI Ref: 6354129087). Remaining Khata balance: ₹9,700.</li>
              <li><span className="font-mono text-[#718077]">19 Dec 12:05 PM</span> • Sent: Work Confirmation Bill (JB-1042, 7.5 ac). OTP Confirmed.</li>
              <li><span className="font-mono text-[#718077]">18 Dec 12:12 PM</span> • Sent: Booking Confirmation for Seed Drill (20 Dec, Slot 1).</li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
