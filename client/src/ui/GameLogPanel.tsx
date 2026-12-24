import { useEffect, useRef } from 'react';
import type { GameView, LogEntry } from '@mm/game-core';
import { cn } from './gameLogic';

const KIND_ICON: Record<LogEntry['kind'], string> = {
  system: '•',
  move: '🧭',
  battle: '⚔',
  monster: '👹',
  treasure: '💰',
  trap: '🪤',
  heal: '✨',
  discard: '🗑',
  end: '🏁',
  score: '🏆',
};

/** Scrollable, chronological game log with turn separators. */
export function GameLogPanel({ view }: { view: GameView }) {
  const ref = useRef<HTMLDivElement>(null);
  const count = view.log.length;
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count]);

  let lastTurn = -1;
  return (
    <div className="log-feed" ref={ref} aria-live="polite" aria-label="Game log">
      {view.log.length === 0 && <p className="muted small">No actions yet.</p>}
      {view.log.map((entry) => {
        const showTurn = entry.turn !== lastTurn;
        lastTurn = entry.turn;
        return (
          <div key={entry.seq} className={cn('log-entry', `log-${entry.kind}`)}>
            {showTurn && (
              <div className="log-turn-sep">
                <span>Turn {entry.turn}</span>
              </div>
            )}
            <span className="log-icon" aria-hidden="true">
              {KIND_ICON[entry.kind] ?? '•'}
            </span>
            <span className="log-text">{entry.text}</span>
          </div>
        );
      })}
    </div>
  );
}
