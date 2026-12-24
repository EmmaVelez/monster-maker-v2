import { useStore } from '../store';
import { Icon } from './Icon';
import { cn } from './gameLogic';

/** Global toast stack (errors, info). Auto-dismisses via the store. */
export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="toasts" aria-live="polite" aria-atomic="false">
      {toasts.map((t) => (
        <div key={t.id} className={cn('toast', `toast-${t.kind}`)} role={t.kind === 'error' ? 'alert' : 'status'}>
          <span className="toast__mark toast-icon" aria-hidden="true">
            <Icon name={t.kind === 'error' ? 'alert' : t.kind === 'success' ? 'check' : 'info'} size={14} />
          </span>
          <span className="toast__text toast-text">{t.text}</span>
          <button type="button" className="toast__close toast-x" aria-label="Dismiss notification" onClick={() => dismiss(t.id)}>
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
