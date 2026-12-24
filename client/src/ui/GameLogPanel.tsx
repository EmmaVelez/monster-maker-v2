import { Fragment, useEffect, useRef } from 'react';
import type { GameView, LogEntry } from '@mm/game-core';
import { Icon, type IconName } from './Icon';
import { cn } from './gameLogic';

const KIND_ICON: Record<LogEntry['kind'], IconName> = {
  system: 'info',
  move: 'compass',
  battle: 'swords',
  monster: 'skull',
  treasure: 'chest',
  trap: 'trap',
  heal: 'heal',
  discard: 'trash',
  end: 'flag',
  score: 'trophy',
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
          <Fragment key={entry.seq}>
            {showTurn && (
              <div className="log-turn-sep">
                <span>Turn {entry.turn}</span>
              </div>
            )}
            <div className={cn('log-entry', `log-${entry.kind}`)}>
              <span className="log-icon" aria-hidden="true">
                <Icon name={KIND_ICON[entry.kind] ?? 'info'} size={11} />
              </span>
              <span className="log-text">{entry.text}</span>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}
