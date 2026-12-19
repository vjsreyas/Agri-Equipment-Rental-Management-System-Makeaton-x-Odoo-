import { useEffect, useState, type ReactNode } from 'react';
import { CheckCircle2, Info, Pause, Play, X, AlertTriangle } from 'lucide-react';
import { formatDuration } from '../lib/format';

export type Tone = 'emerald' | 'amber' | 'red' | 'blue' | 'slate';

const TONE_CLASSES: Record<Tone, string> = {
  emerald: 'text-[#166534] bg-[#ECFDF3] border-[#BBF7D0]',
  amber: 'text-[#92400E] bg-[#FFFBEB] border-[#FDE68A]',
  red: 'text-[#991B1B] bg-[#FEF2F2] border-[#FECACA]',
  blue: 'text-[#1E40AF] bg-[#EFF6FF] border-[#BFDBFE]',
  slate: 'text-[#425249] bg-[#F1F4F1] border-[#DCE2DC]',
};

const TONE_TEXT: Record<Tone, string> = {
  emerald: 'text-[#166534]',
  amber: 'text-[#B45309]',
  red: 'text-[#B91C1C]',
  blue: 'text-[#1D4ED8]',
  slate: 'text-[#526158]',
};

/** Restrained status label with subtle hairline border (for table status / state only) */
export function StatusTag({ label, tone = 'slate', className = '' }: { label: string; tone?: Tone; className?: string }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border rounded whitespace-nowrap shrink-0 ${TONE_CLASSES[tone]} ${className}`}>
      {label}
    </span>
  );
}

/** Unboxed inline colored status text for high-density views */
export function StatusText({ label, tone = 'slate' }: { label: string; tone?: Tone }) {
  return <span className={`text-xs font-medium whitespace-nowrap ${TONE_TEXT[tone]}`}>{label}</span>;
}

export function KpiCard({
  label,
  value,
  sub,
  tone = 'slate',
  onClick,
  icon,
}: {
  label: string;
  value: string | number;
  sub?: string;
  tone?: Tone;
  onClick?: () => void;
  icon?: ReactNode;
}) {
  const accentText =
    tone === 'red' ? 'text-[#B91C1C]' : tone === 'amber' ? 'text-[#B45309]' : tone === 'emerald' ? 'text-[#166534]' : tone === 'blue' ? 'text-[#1D4ED8]' : 'text-[#17211C]';

  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`w-full text-left bg-white border border-[#E0E6DF] rounded-xl p-4 transition-colors ${onClick ? 'hover:border-[#9EB0A3] cursor-pointer' : ''}`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[12px] font-medium text-[#526158] truncate">{label}</span>
        {icon && <span className="text-[#738279] shrink-0">{icon}</span>}
      </div>
      <div className={`text-[24px] leading-tight font-semibold tracking-tight tabular-nums ${accentText}`}>{value}</div>
      {sub && <div className="text-[12px] text-[#738279] mt-1 truncate">{sub}</div>}
    </Tag>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
  noPadding = false,
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  noPadding?: boolean;
}) {
  return (
    <section className={`bg-white border border-[#E0E6DF] rounded-xl overflow-hidden ${className}`}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#E0E6DF]">
          <div className="min-w-0">
            {title && <h2 className="text-[14px] font-semibold text-[#17211C] truncate">{title}</h2>}
            {subtitle && <p className="text-[12px] text-[#738279] truncate mt-0.5">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
        </header>
      )}
      <div className={noPadding ? '' : 'p-4'}>{children}</div>
    </section>
  );
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'amber';
  size?: 'sm' | 'md';
}) {
  const styles = {
    primary: 'bg-[#163F2E] text-white border border-[#163F2E] hover:bg-[#1D4F3A] disabled:opacity-50',
    secondary: 'bg-white text-[#17211C] border border-[#CFD8CE] hover:bg-[#F5F7F4] disabled:opacity-50',
    danger: 'bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA] hover:bg-[#FEE2E2] disabled:opacity-50',
    amber: 'bg-[#FFFBEB] text-[#92400E] border border-[#FCD34D] hover:bg-[#FEF3C7] disabled:opacity-50',
    ghost: 'bg-transparent text-[#526158] border border-transparent hover:bg-[#EFF3EE] hover:text-[#17211C] disabled:opacity-50',
  };
  const sizes = {
    sm: 'px-2.5 py-1.5 text-[12px] rounded-lg',
    md: 'px-3.5 py-2 text-[13px] rounded-lg',
  };
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed ${styles[variant]} ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  width = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0E291E]/40 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className={`w-full ${width} max-h-[90vh] bg-white border border-[#E0E6DF] rounded-xl shadow-xl flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#E0E6DF]">
          <div className="min-w-0">
            <h3 className="text-[16px] font-semibold text-[#17211C]">{title}</h3>
            {subtitle && <p className="text-[12px] text-[#738279] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#738279] hover:text-[#17211C] rounded-lg hover:bg-[#EFF3EE] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto scrollbar-thin">{children}</div>
      </div>
    </div>
  );
}

export function Drawer({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0E291E]/35" onClick={onClose}>
      <aside className="w-full max-w-xl h-full bg-white border-l border-[#E0E6DF] shadow-xl flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#E0E6DF]">
          <div className="min-w-0">
            <h3 className="text-[16px] font-semibold text-[#17211C]">{title}</h3>
            {subtitle && <p className="text-[12px] text-[#738279] mt-0.5">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="p-1 text-[#738279] hover:text-[#17211C] rounded-lg hover:bg-[#EFF3EE] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 scrollbar-thin">{children}</div>
      </aside>
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="py-10 px-4 text-center">
      <p className="text-[14px] font-medium text-[#17211C]">{title}</p>
      <p className="text-[12px] text-[#738279] mt-1 max-w-sm mx-auto">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

export function ToastStack({ toasts, onDismiss }: { toasts: ToastMessage[]; onDismiss: (id: string) => void }) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg border shadow-md text-[13px] ${
            t.tone === 'success'
              ? 'bg-[#163F2E] text-white border-[#163F2E]'
              : t.tone === 'error'
                ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                : 'bg-white text-[#17211C] border-[#CBD4CA]'
          }`}
        >
          {t.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#86EFAC]" />
          ) : t.tone === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
          ) : (
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#163F2E]" />
          )}
          <span className="flex-1 leading-snug">{t.text}</span>
          <button type="button" onClick={() => onDismiss(t.id)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

const WAVE_BARS = [24, 42, 68, 52, 85, 76, 40, 62, 92, 74, 50, 38, 66, 88, 56, 44, 72, 60, 35, 58, 82, 48, 30, 54, 68, 42, 28, 38];

export function AudioWaveformPlayer({ durationSec = 14 }: { durationSec?: number }) {
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setProgress((p) => {
        if (p >= 100) {
          setPlaying(false);
          return 0;
        }
        return p + 100 / Math.max(durationSec * 4, 1);
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [playing, durationSec]);

  return (
    <div className="flex items-center gap-3 bg-[#EFF3EE] border border-[#DCE4DB] rounded-lg px-3 py-2.5">
      <button
        type="button"
        onClick={() => setPlaying((v) => !v)}
        className="w-8 h-8 rounded-full bg-[#163F2E] text-white flex items-center justify-center shrink-0 hover:bg-[#1D4F3A] cursor-pointer"
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
      >
        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
      </button>
      <div className="flex-1 flex items-center gap-[3px] h-7">
        {WAVE_BARS.map((h, i) => {
          const pct = (i / WAVE_BARS.length) * 100;
          const active = pct <= progress;
          return (
            <span
              key={i}
              style={{ height: `${h}%` }}
              className={`w-[3px] rounded-full transition-colors ${active ? 'bg-[#163F2E]' : 'bg-[#B9C7BB]'}`}
            />
          );
        })}
      </div>
      <span className="text-[12px] font-mono tabular-nums text-[#526158] shrink-0">
        {formatDuration(Math.round((progress / 100) * durationSec))} / {formatDuration(durationSec)}
      </span>
    </div>
  );
}

/** Deterministic crisp SVG QR-like matrix for displaying UPI / Tool QR payloads */
export function QrCodeSvg({ payload, size = 148 }: { payload: string; size?: number }) {
  const n = 21;
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const isFinder = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);

  const cells: ReactNode[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      let dark = false;
      if (isFinder(r, c)) {
        const lr = r >= n - 7 ? r - (n - 7) : r;
        const lc = c >= n - 7 ? c - (n - 7) : c;
        dark = lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
      } else if (r === 6 || c === 6) {
        dark = (r + c) % 2 === 0;
      } else {
        const seed = Math.imul(hash ^ (r * 31 + c * 17), 2654435761) >>> 0;
        dark = (seed & 3) !== 0 && (seed & 1) === 1;
      }
      if (dark) cells.push(<rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#17211C" />);
    }
  }

  return (
    <svg width={size} height={size} viewBox={`-1 -1 ${n + 2} ${n + 2}`} className="bg-white border border-[#E0E6DF] rounded-lg p-1.5" role="img" aria-label={`QR code for ${payload}`}>
      {cells}
    </svg>
  );
}
