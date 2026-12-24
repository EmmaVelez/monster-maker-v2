import { useEffect } from 'react';

/** Calls `handler` when Escape is pressed (while `active`). */
export function useEscape(handler: (() => void) | null, active = true): void {
  useEffect(() => {
    if (!active || handler === null) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') handler();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handler, active]);
}
