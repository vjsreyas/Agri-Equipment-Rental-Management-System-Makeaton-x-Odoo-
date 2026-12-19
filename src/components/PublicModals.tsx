import { useState } from 'react';
import { CheckCircle2, Download, MessageCircle, Tractor, Wheat, X } from 'lucide-react';
import { QrCodeSvg } from './ui';

/** Compact inline visual thumbnails for hour meter & field sowing evidence (no generated images needed) */
export function MeterEvidenceThumb() {
  return (
    <div className="w-16 h-16 rounded-lg bg-[#1C2420] border border-[#CBD4CA] flex items-center justify-center shrink-0">
      <svg viewBox="0 0 64 64" className="w-12 h-12">
        <circle cx="32" cy="32" r="24" fill="#111614" stroke="#6B7280" strokeWidth="2.5" />
        <path d="M16 44 A20 20 0 1 1 48 44" fill="none" stroke="#E5E7EB" strokeWidth="2" strokeDasharray="2 4" />
        <line x1="32" y1="32" x2="43" y2="20" stroke="#F97316" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="32" cy="32" r="3" fill="#E5E7EB" />
        <rect x="20" y="40" width="24" height="9" rx="1.5" fill="#27322D" />
        <text x="32" y="47" textAnchor="middle" fontSize="6" fill="#A7F3D0" fontFamily="monospace">1209.0</text>
      </svg>
    </div>
  );
}

export function FieldEvidenceThumb() {
  return (
    <div className="w-16 h-16 rounded-lg bg-gradient-to-b from-[#93C5FD] via-[#D9EBF8] to-[#8D6E4A] border border-[#CBD4CA] overflow-hidden relative shrink-0 flex items-end justify-center">
      <svg viewBox="0 0 64 36" className="w-full h-9">
        <polygon points="0,36 28,0 36,0 64,36" fill="#6F5132" opacity="0.55" />
        <line x1="12" y1="36" x2="30" y2="0" stroke="#4F3822" strokeWidth="1.5" />
        <line x1="24" y1="36" x2="31" y2="0" stroke="#4F3822" strokeWidth="1.5" />
        <line x1="40" y1="36" x2="33" y2="0" stroke="#4F3822" strokeWidth="1.5" />
        <line x1="52" y1="36" x2="34" y2="0" stroke="#4F3822" strokeWidth="1.5" />
      </svg>
      <Tractor className="w-5 h-5 text-[#B91C1C] absolute bottom-2.5 drop-shadow-xs" />
    </div>
  );
}

export function PublicBillModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [lang, setLang] = useState<'hi' | 'en'>('hi');

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0E291E]/55 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className="w-full max-w-[390px] max-h-[92vh] bg-[#F7F9F6] rounded-3xl border-[6px] border-[#1F2923] shadow-2xl overflow-y-auto scrollbar-thin relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="bg-white px-4 py-3 flex items-center justify-between border-b border-[#E2E7E1]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[#ECF6EE] text-[#163F2E] flex items-center justify-center shrink-0">
              <Tractor className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="text-[12.5px] font-bold text-[#141E19] truncate">Dharti Agri Rentals • धरती एग्री रेंटल्स</div>
              <div className="text-[10.5px] text-[#718077]">Indore Hub • 98260 11100</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex border border-[#D5DDD7] rounded-md overflow-hidden text-[10.5px]">
              <button type="button" onClick={() => setLang('hi')} className={`px-2 py-0.5 cursor-pointer ${lang === 'hi' ? 'bg-[#163F2E] text-white' : 'bg-white text-[#4E5D55]'}`}>हिन्दी</button>
              <button type="button" onClick={() => setLang('en')} className={`px-2 py-0.5 cursor-pointer ${lang === 'en' ? 'bg-[#163F2E] text-white' : 'bg-white text-[#4E5D55]'}`}>EN</button>
            </div>
            <button type="button" onClick={onClose} className="p-1 text-[#718077] hover:text-[#141E19] cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
        </div>

        {/* Green Invoice Banner */}
        <div className="bg-[#163F2E] text-white px-4 py-3">
          <div className="text-[14px] font-bold tracking-wide">डिजिटल बिल • DIGITAL INVOICE</div>
          <div className="text-[11.5px] text-white/75 font-mono">#INV-1042 • 19 Dec 2026</div>
        </div>

        <div className="p-3.5 space-y-3 text-[12px]">
          {/* Farmer Card */}
          <div className="bg-white border border-[#E2E7E1] rounded-xl p-3 space-y-0.5">
            <div className="text-[14px] font-bold text-[#141E19]">रामू कुमार • Ramu Kumar</div>
            <div><span className="text-[#718077]">Village:</span> रामपुर • Rampur Village (Indore)</div>
            <div><span className="text-[#718077]">Mobile:</span> +91 98260 ***** (Verified via WhatsApp OTP)</div>
            <div><span className="text-[#718077]">Group:</span> Rampur Farmers Co-op</div>
          </div>

          {/* Evidence Card */}
          <div className="bg-white border border-[#E2E7E1] rounded-xl p-3 space-y-2.5">
            <div className="text-[12.5px] font-bold text-[#141E19]">कार्य प्रमाण • Verified Field Evidence</div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex items-start gap-2">
                <MeterEvidenceThumb />
                <div className="text-[10.5px] leading-snug">
                  <div className="font-semibold text-[#141E19]">Hour Meter Photo</div>
                  <div className="font-mono text-[#4E5D55]">1,204.0 → 1,209.0</div>
                  <div>Billable: 4.0 hrs</div>
                  <div className="text-[#718077]">1 hr stuck approved</div>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <FieldEvidenceThumb />
                <div className="text-[10.5px] leading-snug">
                  <div className="font-semibold text-[#141E19]">Field Photo</div>
                  <div className="text-[#4E5D55]">7.5 acres (12 bigha) completed</div>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#166534]">
              <CheckCircle2 className="w-3.5 h-3.5" /> Confirmed by Farmer via OTP at 12:05 PM, 19 Dec 2026
            </div>
          </div>

          {/* Bill Breakdown */}
          <div className="bg-white border border-[#E2E7E1] rounded-xl p-3 space-y-1.5">
            <div className="text-[12.5px] font-bold text-[#141E19] mb-1">बिल विवरण • Bill Breakdown</div>
            <div className="flex justify-between"><span>1. Seed Drill Sowing: 7.5 ac @ ₹900/ac</span><span className="font-mono">₹6,750</span></div>
            <div className="flex justify-between"><span>2. Travel &amp; Setup Buffer</span><span className="font-mono">₹0</span></div>
            <div className="flex justify-between text-[#166534]"><span>3. Rampur Co-op Discount (5%)</span><span className="font-mono">-₹338</span></div>
            <div className="flex justify-between"><span>4. Previous Outstanding Khata</span><span className="font-mono">₹3,288</span></div>
            <div className="border-t border-[#EEF2ED] pt-1.5 flex justify-between font-medium"><span>Total Current Invoice</span><span className="font-mono">₹6,412</span></div>
            <div className="flex justify-between font-medium"><span>Total Outstanding Balance</span><span className="font-mono">₹9,700</span></div>
            <div className="flex justify-between text-[#166534]"><span>Paid Today (UPI Ref 6354129087)</span><span className="font-mono">₹3,000</span></div>
            <div className="border-t border-[#E2E7E1] pt-1.5 flex justify-between text-[13.5px] font-bold text-[#141E19]">
              <span>Net Khata Dues (बाकी राशि)</span>
              <span className="font-mono">₹6,700</span>
            </div>
            <p className="text-[10.5px] text-[#718077] pt-1">
              Nil-rated machine hire under GST. No GST applicable. Due Date: Post Mandi Sale (15 Jan 2027)
            </p>
          </div>

          {/* UPI QR */}
          <div className="bg-[#EDF5EF] border border-[#CBE0D1] rounded-xl p-3 flex items-center gap-3">
            <QrCodeSvg payload="upi://pay?pa=dhartiagri@sbi&pn=Dharti+Agri+Rentals&am=6700&cu=INR&tn=INV-1042" size={78} />
            <div className="space-y-0.5 text-[11px]">
              <div className="text-[12.5px] font-bold text-[#141E19]">Pay via UPI • यूपीआई भुगतान</div>
              <div className="text-[#4E5D55]">Scan QR code to pay via UPI</div>
              <div className="font-mono font-semibold text-[#163F2E]">UPI ID: dhartiagri@sbi</div>
              <div className="text-[10.5px] text-[#718077]">Accepted on PhonePe, Google Pay, Paytm</div>
            </div>
          </div>

          {/* Buttons */}
          <button type="button" className="w-full py-2.5 rounded-xl bg-[#163F2E] text-white font-semibold text-[12.5px] inline-flex items-center justify-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Download PDF Bill • पीडीएफ डाउनलोड
          </button>
          <button type="button" className="w-full py-2 rounded-xl bg-white border border-[#D5DDD7] text-[#141E19] font-medium text-[12px] inline-flex items-center justify-center gap-1.5 cursor-pointer">
            <MessageCircle className="w-3.5 h-3.5 text-[#166534]" /> Share via WhatsApp • व्हाट्सएप पर शेयर करें
          </button>

          <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-3 py-2 text-[11px] text-[#92400E] flex items-center gap-2">
            <Wheat className="w-4 h-4 shrink-0" />
            <span><strong>Sowing Surge Queue:</strong> You are #7 in waitlist for tomorrow (Rampur cluster).</span>
          </div>
        </div>
      </div>
    </div>
  );
}
