import { useMemo } from 'react';
import type { GameView, ScoreRow } from '@mm/game-core';
import { ART } from './art';
import { Pill } from './CardArt';
import { cn, playerById, rankScores, rewardLabel } from './gameLogic';

export interface VictoryJudgmentProps {
  view: GameView;
  mode: 'online' | 'local';
  isHost: boolean;
  connected: boolean;
  onRematch: () => void;
  onLeave: () => void;
  onDismiss: () => void;
}

function ordinal(rank: number): string {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  return `#${rank}`;
}

function ScoreCard({
  row,
  view,
  rank,
  isWinner,
}: {
  row: ScoreRow;
  view: GameView;
  rank: number;
  isWinner: boolean;
}) {
  const player = playerById(view, row.playerId);
  const name = player?.name ?? 'Player';
  const isMe = player?.isMe === true;
  const penaltyTitle =
    row.penaltyKind === 'excess'
      ? `Overshoot: (exit ${row.exitDist} − target ${row.returnTarget}) × 2g`
      : row.penaltyKind === 'shortage'
        ? `Shortfall: (target ${row.returnTarget} − exit ${row.exitDist}) × 10g`
        : 'No distance penalty';
  return (
    <article className={cn('score-card', isWinner && 'is-winner', isMe && 'is-me')} aria-label={`${name}: ${row.total} gold`}>
      <header className="score-card-head">
        <span className={cn('score-rank', rank === 1 && 'is-first')}>{ordinal(rank)}</span>
        <span className="score-avatar" aria-hidden="true">
          {player?.isBot === true ? '🤖' : '🧙'}
        </span>
        <h3 className="score-name">
          {name}
          {isMe && <span className="score-you"> (you)</span>}
        </h3>
        {player?.isBot === true && <Pill tone="violet">Bot</Pill>}
        {isWinner && <Pill tone="gold">Winner</Pill>}
        {row.reachedChest ? (
          row.exitedSafe ? (
            <Pill tone="green">Returned safely</Pill>
          ) : (
            <Pill tone="red">Did not make it out</Pill>
          )
        ) : (
          <Pill tone="neutral">Never reached the chest</Pill>
        )}
        <span className="score-total">{row.total}g</span>
      </header>

      <div className="score-breakdown">
        <div className="score-block score-treasures">
          <span className="score-block-label">Treasures</span>
          {row.treasureLines.length === 0 && <span className="muted small">No treasures scored</span>}
          {row.treasureLines.map((t) => (
            <div key={t.uid} className="score-line">
              <span className="score-line-name">{t.name}</span>
              <span className="score-line-detail">{t.rollText}</span>
              <span className="score-line-value">+{t.value}g</span>
            </div>
          ))}
          {row.exitBonus > 0 && (
            <div className="score-line score-line-bonus">
              <span className="score-line-name">
                {ART.exitBonus !== undefined && <img className="score-token" src={ART.exitBonus} alt="" />}
                Exit Bonus — first out
              </span>
              <span className="score-line-value">+{row.exitBonus}g</span>
            </div>
          )}
        </div>

        <div className="score-block score-distance">
          <span className="score-block-label">Distance</span>
          {row.reachedChest ? (
            <>
              <div className="score-distance-route">
                <span>
                  Entered <b>{row.entryDist}</b>
                </span>
                <span aria-hidden="true">→</span>
                <span>
                  Return target <b>{row.returnTarget}</b>
                </span>
                <span aria-hidden="true">→</span>
                <span>
                  Exit walked <b>{row.exitDist}</b>
                </span>
              </div>
              {row.returnMod > 0 && (
                <div className="score-line score-line-heavy">
                  <span className="score-line-name">Heavy treasures</span>
                  <span className="score-line-detail">return distance +{row.returnMod} ({row.entryDist} + {row.returnMod} = {row.returnTarget})</span>
                </div>
              )}
              <div className={cn('score-line', row.penalty > 0 && 'is-penalty')}>
                <span className="score-line-name">{row.penaltyKind === 'excess' ? 'Overshoot penalty' : row.penaltyKind === 'shortage' ? 'Shortfall penalty' : 'No distance penalty'}</span>
                <span className="score-line-detail">{penaltyTitle}</span>
                <span className="score-line-value">{row.penalty > 0 ? `−${row.penalty}g` : '0g'}</span>
              </div>
            </>
          ) : (
            <p className="score-none-note">
              A player who never reaches the treasure chest scores 0g from treasures, bonuses and distance — regardless of
              any Treasure Cards they hold.
            </p>
          )}
        </div>

        {row.rewards.length > 0 && (
          <div className="score-block score-rewards">
            <span className="score-block-label">Rewards</span>
            {row.rewards.map((r) => (
              <div key={r.key} className="score-line">
                <span className="score-line-name">{r.label ?? rewardLabel(r.key)}</span>
                <span className="score-line-value">+{r.amount}g</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <footer className="score-card-foot">
        <div className="score-stats">
          <span>⚔ Defeated <b>{row.stats.monstersDefeated}</b></span>
          <span>👹 Placed <b>{row.stats.monstersPlaced}</b></span>
          <span>🧱 Labyrinth <b>{row.stats.labyrinthCards}</b></span>
          <span>🪤 Traps <b>{row.stats.trapsDrawn}</b></span>
          <span>🗑 Treasures discarded <b>{row.stats.treasuresDiscarded}</b></span>
        </div>
        {row.reachedChest && row.base === 0 && row.penalty > 0 && (
          <span className="score-floor-note">Penalty exceeded the treasure total — score floored at 0g before rewards.</span>
        )}
      </footer>
    </article>
  );
}

/** Full-screen Victory Judgment with every player's scoring breakdown. */
export function VictoryJudgment({ view, mode, isHost, connected, onRematch, onLeave, onDismiss }: VictoryJudgmentProps) {
  const scores = view.scores ?? [];
  const ranked = useMemo(() => rankScores(scores), [scores]);
  const winners = ranked.filter((r) => r.rank === 1);
  const winnerNames = winners.map((r) => playerById(view, r.playerId)?.name ?? 'Player');
  const top = ranked[0]?.total ?? 0;

  const headline =
    winnerNames.length > 1 ? `${winnerNames.join(' & ')} tie as winners!` : `${winnerNames[0] ?? 'Nobody'} wins!`;

  return (
    <div className="overlay victory-overlay" role="dialog" aria-modal="true" aria-label="Victory Judgment">
      <div className="victory-panel">
        <header className="victory-head">
          <span className="victory-kicker">🏆 Victory Judgment</span>
          <h2 className="victory-headline">{headline}</h2>
          <p className="victory-sub">
            {winnerNames.length > 1 ? `${winnerNames.length}-way tie at ` : 'Winning score: '}
            <b>{top}g</b>
            {view.firstExiter !== null && (
              <>
                {' '}
                · Exit Bonus went to <b>{playerById(view, view.firstExiter)?.name ?? 'the first exiter'}</b>
              </>
            )}
          </p>
        </header>

        <div className="victory-list">
          {ranked.map((row) => (
            <ScoreCard key={row.playerId} row={row} view={view} rank={row.rank} isWinner={row.rank === 1} />
          ))}
        </div>

        <footer className="victory-foot">
          <button type="button" className="btn" onClick={onDismiss}>
            🔍 Review the table
          </button>
          {mode === 'local' ? (
            <>
              <button type="button" className="btn" onClick={onLeave}>
                Change setup
              </button>
              <button type="button" className="btn btn-primary btn-big" onClick={onRematch}>
                🔁 Play again
              </button>
            </>
          ) : isHost ? (
            <button type="button" className="btn btn-primary btn-big" onClick={onRematch} disabled={!connected}>
              🔁 Rematch — same table
            </button>
          ) : (
            <>
              <span className="victory-wait muted small">Waiting for the host to start a rematch…</span>
              <button type="button" className="btn" onClick={onLeave}>
                Leave room
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
