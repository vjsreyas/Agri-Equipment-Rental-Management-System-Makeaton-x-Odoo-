export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'info' | 'warning' | 'danger';
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm no-print">
      {toasts.map((t) => {
        const cls =
          t.tone === 'success'
            ? 'bg-success-container border-brand-primary/30 text-on-success-container'
            : t.tone === 'danger'
              ? 'bg-danger-container border-danger/40 text-on-danger-container'
              : t.tone === 'warning'
                ? 'bg-warning-container border-warning/40 text-on-warning-container'
                : 'bg-light-surface border-card-border text-light-on-surface';
        const icon =
          t.tone === 'success'
            ? 'check_circle'
            : t.tone === 'danger'
              ? 'error'
              : t.tone === 'warning'
                ? 'warning'
                : 'info';
        return (
          <div
            key={t.id}
            className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border shadow-md font-label text-label-md ${cls}`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
                {icon}
              </span>
              <span className="leading-snug">{t.message}</span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="opacity-70 hover:opacity-100 shrink-0"
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
