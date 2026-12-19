import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Search, X } from 'lucide-react';
import { useI18n } from '../i18n';
import type { NavDef } from './Layout';

export function CommandPalette({ open, onClose, items }: { open: boolean; onClose: () => void; items: NavDef[] }) {
  const { t } = useI18n();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  const list = useMemo(() => items.filter((n) => t(n.label).toLowerCase().includes(q.trim().toLowerCase())), [items, q, t]);

  useEffect(() => {
    if (open) { setQ(''); setIdx(0); window.setTimeout(() => ref.current?.focus(), 20); }
  }, [open]);
  useEffect(() => setIdx(0), [q]);
  if (!open) return null;

  const go = (n?: NavDef) => { if (n) { nav(n.to); onClose(); } };
  return (
    <div className="fixed inset-0 z-[60] bg-black/30 flex items-start justify-center pt-[12vh] px-4" onClick={onClose}>
      <div className="w-full max-w-lg bg-white border border-[#E5E7EB] rounded-lg shadow-xl overflow-hidden" onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, list.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
          if (e.key === 'Enter') go(list[idx]);
        }}>
        <div className="flex items-center gap-2 px-3.5 border-b border-[#E5E7EB]">
          <Search className="w-4 h-4 text-[#6B7280]" />
          <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('nav.search')} className="flex-1 py-3 text-[14px] outline-none bg-transparent" />
          <button type="button" onClick={onClose} aria-label={t('common.close')} className="p-1 rounded text-[#6B7280] hover:bg-[#F3F4F6]"><X className="w-4 h-4" /></button>
        </div>
        <ul className="max-h-72 overflow-y-auto p-1.5">
          {list.map((n, i) => {
            const Icon = n.icon;
            return (
              <li key={n.to}>
                <button type="button" onClick={() => go(n)} onMouseEnter={() => setIdx(i)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-left text-[13px] ${i === idx ? 'bg-[#F3F4F6] text-[#17452C] font-medium' : 'text-[#111827]'}`}>
                  <Icon className="w-4 h-4 text-[#6B7280]" />{t(n.label)}
                </button>
              </li>
            );
          })}
          {list.length === 0 && <li className="px-3 py-6 text-center text-[12.5px] text-[#6B7280]">{t('nav.search.none')}</li>}
        </ul>
      </div>
    </div>
  );
}
