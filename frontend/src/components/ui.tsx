import { useEffect, type ReactNode } from 'react';
import { CheckCircle2, Info, X, AlertTriangle, PanelRightClose, PanelRightOpen, PanelLeftClose, PanelLeftOpen, Inbox as InboxIcon } from 'lucide-react';

export type Tone = 'emerald' | 'amber' | 'red' | 'blue' | 'slate';

const TONE_CLASSES: Record<Tone, string> = {
  emerald: 'text-[#166534] bg-[#ECFDF3] border-[#BBF7D0]',
  amber: 'text-[#92400E] bg-[#FFFBEB] border-[#FDE68A]',
  red: 'text-[#991B1B] bg-[#FEF2F2] border-[#FECACA]',
  blue: 'text-[#1E40AF] bg-[#EFF6FF] border-[#BFDBFE]',
  slate: 'text-[#4B5563] bg-[#F3F4F6] border-[#E5E7EB]',
};

const TONE_TEXT: Record<Tone, string> = {
  emerald: 'text-[#166534]',
  amber: 'text-[#B45309]',
  red: 'text-[#B91C1C]',
  blue: 'text-[#1D4ED8]',
  slate: 'text-[#4B5563]',
};

export function StatusTag({ label, tone = 'slate', className = '', wrap = false }: { label: string; tone?: Tone; className?: string; wrap?: boolean }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border rounded ${wrap ? 'max-w-full whitespace-normal break-words text-left' : 'whitespace-nowrap shrink-0'} ${TONE_CLASSES[tone]} ${className}`}>
      {label}
    </span>
  );
}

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
    tone === 'red' ? 'text-[#B91C1C]' : tone === 'amber' ? 'text-[#B45309]' : tone === 'emerald' ? 'text-[#166534]' : tone === 'blue' ? 'text-[#1D4ED8]' : 'text-[#111827]';

  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`w-full text-left bg-white border border-[#E5E7EB] rounded-lg p-4 transition-colors ${onClick ? 'hover:border-[#9EB0A3] cursor-pointer' : ''}`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[12px] font-medium text-[#4B5563] truncate">{label}</span>
        {icon && <span className="text-[#6B7280] shrink-0">{icon}</span>}
      </div>
      <div className={`text-[24px] leading-tight font-semibold tracking-tight tabular-nums ${accentText}`}>{value}</div>
      {sub && <div className="text-[12px] text-[#6B7280] mt-1 truncate">{sub}</div>}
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
    <section className={`bg-white border border-[#E5E7EB] rounded-lg overflow-hidden ${className}`}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#E5E7EB]">
          <div className="min-w-0">
            {title && <h2 className="text-[14px] font-semibold text-[#111827] truncate">{title}</h2>}
            {subtitle && <p className="text-[12px] text-[#6B7280] truncate mt-0.5">{subtitle}</p>}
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
    primary: 'bg-[#17452C] text-white border border-[#17452C] hover:bg-[#1F5A38] disabled:opacity-50',
    secondary: 'bg-white text-[#111827] border border-[#D1D5DB] hover:bg-[#F9FAFB] disabled:opacity-50',
    danger: 'bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA] hover:bg-[#FEE2E2] disabled:opacity-50',
    amber: 'bg-[#FFFBEB] text-[#92400E] border border-[#FCD34D] hover:bg-[#FEF3C7] disabled:opacity-50',
    ghost: 'bg-transparent text-[#4B5563] border border-transparent hover:bg-[#F3F4F6] hover:text-[#111827] disabled:opacity-50',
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111827]/40 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className={`w-full ${width} max-h-[90vh] bg-white border border-[#E5E7EB] rounded-lg shadow-xl flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#E5E7EB]">
          <div className="min-w-0">
            <h3 className="text-[16px] font-semibold text-[#111827]">{title}</h3>
            {subtitle && <p className="text-[12px] text-[#6B7280] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#6B7280] hover:text-[#111827] rounded-lg hover:bg-[#F3F4F6] cursor-pointer"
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
  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#111827]/35" onClick={onClose}>
      <aside className="w-full max-w-xl h-full bg-white border-l border-[#E5E7EB] shadow-xl flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#E5E7EB]">
          <div className="min-w-0">
            <h3 className="text-[16px] font-semibold text-[#111827]">{title}</h3>
            {subtitle && <p className="text-[12px] text-[#6B7280] mt-0.5">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="p-1 text-[#6B7280] hover:text-[#111827] rounded-lg hover:bg-[#F3F4F6] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 scrollbar-thin">{children}</div>
      </aside>
    </div>
  );
}

export function EmptyState({ title, description, action, icon: Icon = InboxIcon, compact = false }: {
  title: string; description?: string; action?: ReactNode; icon?: React.ComponentType<{ className?: string }>; compact?: boolean;
}) {
  return (
    <div className={`flex flex-col items-center justify-center text-center px-4 ${compact ? 'py-6' : 'py-12'}`}>
      <span className="w-10 h-10 rounded-full bg-[#F3F4F6] text-[#6B7280] flex items-center justify-center mb-3"><Icon className="w-5 h-5" /></span>
      <p className="text-[14px] font-semibold text-[#111827]">{title}</p>
      {description && <p className="text-[12.5px] text-[#6B7280] mt-1 max-w-sm leading-relaxed">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
      <div className="min-w-0">
        <h1 className="text-[20px] leading-7 font-semibold tracking-tight text-[#111827]">{title}</h1>
        {subtitle && <p className="text-[13px] text-[#6B7280] mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/**
 * A side column that can be closed. Closing shrinks it to a slim rail with a working re-open button,
 * so wide screens never get congested and nothing is lost.
 */
export function SidePane({ open, onToggle, title, side = 'right', width = 'w-[360px]', rail, children, closeLabel, openLabel }: {
  open: boolean; onToggle: () => void; title: string; side?: 'left' | 'right'; width?: string; rail?: ReactNode;
  children: ReactNode; closeLabel: string; openLabel: string;
}) {
  const Close = side === 'right' ? PanelRightClose : PanelLeftClose;
  const Open = side === 'right' ? PanelRightOpen : PanelLeftOpen;
  if (!open) {
    return (
      <div className="shrink-0 w-11 bg-white border border-[#E5E7EB] rounded-lg flex flex-col items-center py-2 gap-3 self-start">
        <button type="button" onClick={onToggle} aria-label={`${openLabel}: ${title}`} title={`${openLabel}: ${title}`}
          className="p-1.5 rounded-md text-[#4B5563] hover:bg-[#F3F4F6] cursor-pointer"><Open className="w-4 h-4" /></button>
        <span className="text-[11px] font-medium text-[#6B7280] [writing-mode:vertical-rl] rotate-180 select-none">{title}</span>
        {rail}
      </div>
    );
  }
  return (
    <section className={`shrink-0 ${width} max-w-full bg-white border border-[#E5E7EB] rounded-lg overflow-hidden flex flex-col`}>
      <header className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[#E5E7EB]">
        <h2 className="text-[13px] font-semibold text-[#111827] truncate">{title}</h2>
        <button type="button" onClick={onToggle} aria-label={`${closeLabel}: ${title}`} title={closeLabel}
          className="p-1.5 rounded-md text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827] cursor-pointer"><Close className="w-4 h-4" /></button>
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin">{children}</div>
    </section>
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
              ? 'bg-[#17452C] text-white border-[#17452C]'
              : t.tone === 'error'
                ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                : 'bg-white text-[#111827] border-[#D1D5DB]'
          }`}
        >
          {t.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#86EFAC]" />
          ) : t.tone === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
          ) : (
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#17452C]" />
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

