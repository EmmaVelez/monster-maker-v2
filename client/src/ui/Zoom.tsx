import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { artUrl } from './art';
import { cardInfo } from './gameLogic';
import { cn } from './gameLogic';

/**
 * Hover card zoom: hovering any card for ~140ms pops a large, readable copy
 * with an English caption (name · category · stats · rules text). Rendered in
 * a portal and positioned next to the hovered element, clamped to the viewport.
 * Hides on mouse leave, click, scroll and resize.
 */

interface ZoomTarget {
  defId: string;
  rect: { left: number; top: number; right: number; bottom: number; width: number; height: number };
}

interface ZoomApi {
  enter(defId: string, el: HTMLElement): void;
  leave(): void;
}

const ZoomContext = createContext<ZoomApi>({ enter() {}, leave() {} });

const ZOOM_WIDTH = 336;

export function ZoomProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<ZoomTarget | null>(null);
  const timer = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const enter = useCallback(
    (defId: string, el: HTMLElement) => {
      if (cardInfo(defId) === null) return;
      // Hover zoom is for mouse/trackpad only — on touch screens a tap should
      // act on the card (or open the reference) without a zoom popup in the way.
      if (typeof window.matchMedia === 'function' && !window.matchMedia('(hover: hover)').matches) return;
      clearTimer();
      const rect = el.getBoundingClientRect();
      timer.current = window.setTimeout(() => {
        timer.current = null;
        setTarget({ defId, rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height } });
      }, 150);
    },
    [clearTimer],
  );

  const leave = useCallback(() => {
    clearTimer();
    setTarget(null);
  }, [clearTimer]);

  useEffect(() => {
    if (target === null) return;
    const hide = (): void => setTarget(null);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    window.addEventListener('click', hide, true);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      window.removeEventListener('click', hide, true);
    };
  }, [target]);

  useEffect(() => clearTimer, [clearTimer]);

  const api = useMemo<ZoomApi>(() => ({ enter, leave }), [enter, leave]);

  let overlay: ReactNode = null;
  if (target !== null) {
    const info = cardInfo(target.defId);
    const url = artUrl(target.defId);
    if (info !== null) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const landscape = info.power !== null;
      const estHeight = landscape ? 400 : 640;
      const r = target.rect;
      let x: number;
      if (r.right + 16 + ZOOM_WIDTH <= vw - 12) x = r.right + 16;
      else if (r.left - 16 - ZOOM_WIDTH >= 12) x = r.left - 16 - ZOOM_WIDTH;
      else x = Math.max(12, Math.min(vw - ZOOM_WIDTH - 12, r.left + r.width / 2 - ZOOM_WIDTH / 2));
      const y = Math.max(12, Math.min(vh - estHeight - 12, r.top - 24));
      overlay = (
        <div className="zoom-card" style={{ left: x, top: y, width: ZOOM_WIDTH }} role="tooltip">
          <div className={cn('zoom-card-frame', landscape && 'is-landscape', info.kind === 'treasure' && 'is-treasure')}>
            {url !== undefined && <img src={url} alt={info.name} draggable={false} />}
          </div>
          <div className="zoom-caption">
            <div className="zoom-caption-head">
              <span className="zoom-name">{info.name}</span>
              <span className="zoom-category">{info.category}</span>
            </div>
            <div className="zoom-stat">
              {info.stat}
              {info.copies > 1 && <span className="zoom-copies">×{info.copies} in deck</span>}
            </div>
            <p className="zoom-text">{info.text}</p>
          </div>
        </div>
      );
    }
  }

  return (
    <ZoomContext.Provider value={api}>
      {children}
      {overlay !== null && typeof document !== 'undefined' ? createPortal(overlay, document.body) : null}
    </ZoomContext.Provider>
  );
}

/** Spread onto any element to make it a zoom trigger. */
export function useZoomHandlers(defId: string, enabled = true): {
  onMouseEnter: (e: MouseEvent<HTMLElement>) => void;
  onMouseLeave: () => void;
} {
  const { enter, leave } = useContext(ZoomContext);
  return useMemo(
    () => ({
      onMouseEnter: (e: MouseEvent<HTMLElement>) => {
        if (enabled) enter(defId, e.currentTarget);
      },
      onMouseLeave: () => {
        leave();
      },
    }),
    [defId, enabled, enter, leave],
  );
}
