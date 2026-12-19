import { useEffect } from 'react';
import type { ReactNode } from 'react';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidthClass?: string;
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
}: ModalProps) {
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="fixed inset-0" onClick={onClose} />
      <div
        className={`relative z-10 w-full ${maxWidthClass} bg-light-surface border border-card-border rounded-xl shadow-xl overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 px-gutter-xl py-gutter-lg border-b border-card-border">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">{title}</h2>
            {subtitle ? (
              <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                {subtitle}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-light-on-surface-variant hover:text-light-on-surface p-1 rounded hover:bg-light-surface-container"
          >
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
              close
            </span>
          </button>
        </div>
        <div className="p-gutter-xl max-h-[80vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
