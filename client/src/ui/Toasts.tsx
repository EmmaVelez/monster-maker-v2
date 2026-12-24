import { useStore } from '../store';
import { cn } from './gameLogic';

/** Global toast stack (errors, info). Auto-dismisses via the store. */
export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="toasts" aria-live="polite" aria-atomic="false">
      {toasts.map((t) => (
        <div key={t.id} className={cn('toast', `toast-${t.kind}`)} role={t.kind === 'error' ? 'alert' : 'status'}>
          <span className="toast-icon" aria-hidden="true">
            {t.kind === 'error' ? '⚠' : t.kind === 'success' ? '✦' : 'ℹ'}
          </span>
          <span className="toast-text">{t.text}</span>
          <button type="button" className="toast-x" aria-label="Dismiss notification" onClick={() => dismiss(t.id)}>
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
