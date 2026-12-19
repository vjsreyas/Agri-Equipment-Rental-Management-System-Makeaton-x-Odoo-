import { useState } from 'react';
import { AlertTriangle, Check, Fuel, MapPin, Navigation, Phone, Tractor, Wheat, Calendar } from 'lucide-react';
import { FieldEvidenceThumb, MeterEvidenceThumb } from '../components/PublicModals';

export function OperatorPwaScreen({ onToast }: { onToast: (text: string, tone?: 'success' | 'error' | 'info') => void }) {
  const [lang, setLang] = useState<'hi' | 'en'>('hi');
  const [completed, setCompleted] = useState(false);

  return (
    <div className="flex justify-center py-2">
      <div className="w-full max-w-[400px] bg-white rounded-[32px] border-[8px] border-[#1F2923] shadow-xl overflow-hidden flex flex-col">
        {/* Mobile Header */}
        <div className="px-4 py-3 border-b border-[#E2E7E1] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-full bg-[#ECF6EE] text-[#163F2E] flex items-center justify-center shrink-0">
              <Tractor className="w-5 h-5" />
            </span>
            <div>
              <div className="text-[13.5px] font-bold text-[#141E19] leading-tight">Dharti Agri Operators • धरती एग्री</div>
              <div className="text-[11.5px] text-[#718077]">Suresh Yadav • OP-04</div>
              <span className="inline-flex items-center gap-1 mt-0.5 px-2 py-0.5 rounded-full bg-[#E7F6EC] text-[#166534] text-[10px] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#22A06B]" /> Online | Sync Queue: 0 Pending
              </span>
            </div>
          </div>
          <div className="inline-flex border border-[#D5DDD7] rounded-lg overflow-hidden text-[11px] shrink-0">
            <button type="button" onClick={() => setLang('hi')} className={`px-2 py-1 cursor-pointer ${lang === 'hi' ? 'bg-white font-semibold text-[#141E19]' : 'bg-[#F1F5F3] text-[#718077]'}`}>हिन्दी</button>
            <button type="button" onClick={() => setLang('en')} className={`px-2 py-1 cursor-pointer ${lang === 'en' ? 'bg-white font-semibold text-[#141E19]' : 'bg-[#F1F5F3] text-[#718077]'}`}>EN</button>
          </div>
        </div>

        <div className="p-4 space-y-4 bg-[#FAFBF9] flex-1">
          {/* Active Job header */}
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[15px] font-bold text-[#141E19]">Active Job • आज का कार्य</div>
              <div className="text-[12px] text-[#4E5D55]">JB-1042 • Sowing (सीड ड्रिल - बुआई)</div>
            </div>
            <span className={`px-2.5 py-1 rounded-lg text-[10.5px] font-semibold text-center leading-tight ${completed ? 'bg-[#DCFCE7] text-[#166534]' : 'bg-[#E6F0FD] text-[#1D4ED8]'}`}>
              {completed ? '● VERIFIED\n(पूर्ण हुआ)' : '● IN PROGRESS\n(कार्य चालू है)'}
            </span>
          </div>

          {/* Farmer Info Card */}
          <div className="bg-white border border-[#E2E7E1] rounded-xl p-3.5 space-y-2 text-[12.5px]">
            <div className="text-[15px] font-bold text-[#141E19]">रामू कुमार • Ramu Kumar</div>
            <div className="flex items-center gap-2 text-[#334155]"><MapPin className="w-3.5 h-3.5 text-[#166534]" /> रामपुर (Rampur) • Field #1 (Near School)</div>
            <div className="flex items-center gap-2 text-[#334155]"><Wheat className="w-3.5 h-3.5 text-[#166534]" /> 12 bigha = 7.5 acres • Soybean (Kharif)</div>
            <div className="flex items-center gap-2 text-[#334155]"><Tractor className="w-3.5 h-3.5 text-[#166534]" /> Tractor T-03 (Mahindra 575) + Seed Drill SD-02</div>
            <div className="flex items-center gap-2 text-[#334155]"><Calendar className="w-3.5 h-3.5 text-[#166534]" /> 07:30 AM - 11:15 AM (3.5 hrs est.)</div>
            <div className="grid grid-cols-2 gap-2 pt-1.5">
              <button type="button" onClick={() => onToast('Calling Ramu Kumar (+91 98260 12345).', 'info')} className="py-2 rounded-lg border border-[#D5DDD7] bg-white text-[11.5px] font-semibold text-[#141E19] inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <Phone className="w-3.5 h-3.5 text-[#166534]" /> Call (+91 98260 12345)
              </button>
              <button type="button" onClick={() => onToast('Opening navigation to Rampur Field #1.', 'info')} className="py-2 rounded-lg border border-[#D5DDD7] bg-white text-[11.5px] font-semibold text-[#141E19] inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <Navigation className="w-3.5 h-3.5 text-[#166534]" /> Navigate to Field
              </button>
            </div>
          </div>

          {/* 5-step progress tracker */}
          <div className="grid grid-cols-5 gap-1 text-center pt-1">
            {[
              { label: 'Start Travel', sub: '07:30 AM', done: true },
              { label: 'Arrived', sub: '07:55 AM', done: true },
              { label: 'Start Meter', sub: '1,204.0 hrs', done: true },
              { label: 'End Work & Verify', sub: '(कार्य पूरा करें)', active: !completed, done: completed },
              { label: 'Finished', sub: '', done: completed },
            ].map((st) => (
              <div key={st.label} className="flex flex-col items-center">
                {st.active ? (
                  <span className="px-1.5 py-0.5 rounded bg-[#163F2E] text-white text-[9.5px] font-bold">▶ ACTIVE</span>
                ) : (
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center ${st.done ? 'bg-[#166534] text-white' : 'border-2 border-[#CBD4CA] bg-white'}`}>
                    {st.done && <Check className="w-3.5 h-3.5" />}
                  </span>
                )}
                <span className="text-[10px] font-semibold text-[#141E19] mt-1 leading-tight">{st.label}</span>
                {st.sub && <span className="text-[9px] text-[#718077] leading-tight">{st.sub}</span>}
              </div>
            ))}
          </div>

          {/* Verification Panel */}
          <div className="bg-white border border-[#E2E7E1] rounded-xl p-3.5 space-y-3 text-[12px]">
            <div className="flex items-center justify-between pb-2 border-b border-[#EEF2ED]">
              <span className="font-bold text-[#141E19]">Verification Panel</span>
              <span className="text-[#718077] text-[11px]">{completed ? 'Step 5 of 5' : 'Step 4 of 5'}</span>
            </div>

            <div className="flex items-start gap-3">
              <MeterEvidenceThumb />
              <div className="text-[11.5px] leading-snug">
                <div className="font-bold text-[#141E19]">Hour Meter Photo • घंटा मीटर फोटो</div>
                <div className="font-mono text-[#334155]">Start: 1,204.0 → End: 1,209.0</div>
                <div>Total: 5.0 hrs worked</div>
                <div className="text-[#4E5D55]">(1 hr non-billable approved: stuck in black soil • 4.0 hrs billable)</div>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <FieldEvidenceThumb />
              <div className="text-[11.5px] leading-snug">
                <div className="font-bold text-[#141E19]">Field Photo &amp; Area • खेत का फोटो</div>
                <div className="text-[#334155]">7.5 acres (12 bigha) completed</div>
              </div>
            </div>

            <div className="pt-1">
              <div className="font-bold text-[#141E19] mb-2">Farmer OTP Verification • किसान ओटीपी पुष्टि</div>
              <div className="flex items-center gap-2 mb-1.5">
                {['4', '8', '2', '1'].map((d, i) => (
                  <span key={i} className="w-9 h-9 rounded-lg border border-[#CBD4CA] bg-[#FAFBF9] flex items-center justify-center font-mono font-bold text-[15px] text-[#141E19]">
                    {d}
                  </span>
                ))}
              </div>
              <p className="text-[10.5px] text-[#718077]">
                4-digit OTP sent to Ramu Kumar via WhatsApp. Valid for 10 min. Farmer has no phone? Tap for photo &amp; signature fallback.
              </p>
            </div>
          </div>

          {/* Primary Actions */}
          <button
            type="button"
            disabled={completed}
            onClick={() => {
              setCompleted(true);
              onToast('Job JB-1042 completed & OTP verified.', 'success');
            }}
            className="w-full py-3 rounded-xl bg-[#163F2E] text-white font-bold text-[13px] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
          >
            <Check className="w-4 h-4" />
            {completed ? 'JOB VERIFIED (पूर्ण हुआ)' : 'COMPLETE JOB & VERIFY OTP (कार्य पूरा करें)'}
          </button>

          <button type="button" onClick={() => onToast('Downtime log (1 hr stuck in black soil) already recorded.', 'info')} className="w-full py-2.5 rounded-xl bg-white border border-[#D5DDD7] text-[#334155] font-medium text-[12px] inline-flex items-center justify-center gap-1.5 cursor-pointer">
            <AlertTriangle className="w-3.5 h-3.5 text-[#D97706]" /> Log Downtime (1 hr logged: stuck in black soil)
          </button>
        </div>

        {/* Bottom bar */}
        <div className="bg-white border-t border-[#E2E7E1] grid grid-cols-3 divide-x divide-[#EEF2ED] text-[11px] font-medium">
          <button type="button" onClick={() => onToast('Breakdown report ready.', 'error')} className="py-3 flex flex-col items-center gap-1 text-[#991B1B] cursor-pointer">
            <AlertTriangle className="w-4 h-4 text-[#DC2626]" /> Report Breakdown (खराबी)
          </button>
          <button type="button" onClick={() => onToast('Fuel entry ready.', 'info')} className="py-3 flex flex-col items-center gap-1 text-[#141E19] cursor-pointer">
            <Fuel className="w-4 h-4 text-[#163F2E]" /> Log Diesel (डीजल)
          </button>
          <button type="button" onClick={() => onToast('Calling Hub Manager (VJ).', 'info')} className="py-3 flex flex-col items-center gap-1 text-[#141E19] cursor-pointer">
            <Phone className="w-4 h-4 text-[#163F2E]" /> Call Manager (मैनेजर)
          </button>
        </div>
      </div>
    </div>
  );
}
