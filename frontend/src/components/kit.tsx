import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { ApiError } from '../api/client';
import { useI18n } from '../i18n';
import { Button, ToastStack, type ToastMessage } from './ui';

type Push = (text: string, tone?: ToastMessage['tone']) => void;
const ToastCtx = createContext<{ push: Push; error: (e: unknown) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const push = useCallback<Push>((text, tone = 'info') => {
    const id = crypto.randomUUID();
    setToasts((p) => [...p.slice(-3), { id, tone, text }]);
    window.setTimeout(() => setToasts((p) => p.filter((x) => x.id !== id)), 4500);
  }, []);
  const error = useCallback((e: unknown) => push(e instanceof ApiError ? e.message : String(e), 'error'), [push]);
  return (
    <ToastCtx.Provider value={{ push, error }}>
      {children}
      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((x) => x.id !== id))} />
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const c = useContext(ToastCtx);
  if (!c) throw new Error('ToastProvider missing');
  return c;
}

export function QueryState({ q, children }: { q: { isLoading: boolean; error: unknown; refetch: () => unknown }; children: ReactNode }) {
  const { t } = useI18n();
  if (q.isLoading) return <div className="py-8 text-center text-[13px] text-[#718077]">{t('common.loading')}</div>;
  if (q.error) {
    return (
      <div className="py-6 text-center text-[13px] text-[#991B1B] space-y-2">
        <div>{q.error instanceof ApiError ? q.error.message : t('common.error')}</div>
        <Button size="sm" onClick={() => q.refetch()}>{t('common.retry')}</Button>
      </div>
    );
  }
  return <>{children}</>;
}

export function Label({ children }: { children: ReactNode }) {
  return <label className="block text-[12px] font-medium text-[#526158] mb-1">{children}</label>;
}

const inputCls = 'w-full px-3 py-2 text-[13px] border border-[#CFD8CE] rounded-lg bg-white outline-none focus:border-[#163F2E]';

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputCls} ${props.className ?? ''}`} />;
}
export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${inputCls} ${props.className ?? ''}`} />;
}
export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${inputCls} ${props.className ?? ''}`} />;
}

export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: () => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 disabled:opacity-50 ${on ? 'bg-[#1F6E4A]' : 'bg-[#CBD4CA]'}`}
    >
      <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : ''}`} />
    </button>
  );
}

export function LangToggle({ className = '' }: { className?: string }) {
  const { t, toggle } = useI18n();
  return (
    <button type="button" onClick={toggle} className={`px-2.5 py-1 rounded-full border border-[#E2E7E1] bg-white text-[12px] font-medium text-[#163F2E] hover:border-[#CBD4CA] cursor-pointer ${className}`}>
      {t('lang.toggle')}
    </button>
  );
}
