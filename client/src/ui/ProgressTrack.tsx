import type { PlayerView } from '@mm/game-core';
import { Icon } from './Icon';
import { cn, progressPercent } from './gameLogic';

/**
 * Visual expedition progress for one player:
 *  - entering:  entry distance / threshold → 🎁 chest at the end
 *  - returning: exit distance / return target (entry + heavy modifiers) → 🏁 surface
 *  - returned:  complete bar
 */
export function ProgressTrack({
  player,
  threshold,
  compact = false,
}: {
  player: PlayerView;
  threshold: number;
  compact?: boolean;
}) {
  const { entryDist, exitDist, returnMod, returnTarget, exiting, exited } = player;

  if (!exiting) {
    const pct = progressPercent(entryDist, Math.max(1, threshold));
    const remaining = Math.max(0, threshold - entryDist);
    return (
      <div className={cn('track', compact && 'is-compact')}>
        <div className="track-head">
          <span className="track-phase track-enter">Entering</span>
          <span className="track-nums">
            <b>{entryDist}</b>
            <span className="track-slash">/</span>
            {threshold} <span className="track-unit">to chest</span>
          </span>
        </div>
        <div
          className="track-bar"
          role="progressbar"
          aria-label={`Entering: ${entryDist} of ${threshold} to the treasure chest`}
          aria-valuemin={0}
          aria-valuemax={threshold}
          aria-valuenow={Math.min(entryDist, threshold)}
        >
          <span className="track-fill track-fill-enter" style={{ width: `${pct}%` }} />
          {entryDist > 0 && <span className="track-marker" style={{ left: `${pct}%` }} />}
          <span className="track-end track-end-chest" title={`Treasure chest at ${threshold}`} aria-hidden="true">
            <Icon name="chest" size={15} />
          </span>
        </div>
        <div className="track-foot">
          <span>{remaining > 0 ? `${remaining} to the treasure chest` : 'Chest reached'}</span>
          {returnMod > 0 && <span className="track-mod">+{returnMod} heavy return</span>}
        </div>
      </div>
    );
  }

  if (exited) {
    return (
      <div className={cn('track', compact && 'is-compact', 'track-done')}>
        <div className="track-head">
          <span className="track-phase track-exited">Returned</span>
          <span className="track-nums">
            <b>{exitDist}</b>
            <span className="track-slash">/</span>
            {returnTarget} <span className="track-unit">exit</span>
          </span>
        </div>
        <div
          className="track-bar"
          role="progressbar"
          aria-label={`Returned safely: exit ${exitDist} of ${returnTarget}`}
          aria-valuemin={0}
          aria-valuemax={Math.max(1, returnTarget)}
          aria-valuenow={Math.min(exitDist, returnTarget)}
        >
          <span className="track-fill track-fill-exit" style={{ width: '100%' }} />
          <span className="track-end track-end-surface" aria-hidden="true">
            <Icon name="flag" size={15} />
          </span>
        </div>
        <div className="track-foot">
          <span>{player.exitBonus ? 'First out — Exit Bonus +100g' : 'Safely back on the surface'}</span>
        </div>
      </div>
    );
  }

  const pct = progressPercent(exitDist, Math.max(1, returnTarget));
  const remaining = Math.max(0, returnTarget - exitDist);
  return (
    <div className={cn('track', compact && 'is-compact', 'track-exiting')}>
      <div className="track-head">
        <span className="track-phase track-exit">Returning</span>
        <span className="track-nums">
          <b>{exitDist}</b>
          <span className="track-slash">/</span>
          {returnTarget} <span className="track-unit">exit</span>
        </span>
      </div>
      <div
        className="track-bar"
        role="progressbar"
        aria-label={`Returning: exit ${exitDist} of ${returnTarget}`}
        aria-valuemin={0}
        aria-valuemax={Math.max(1, returnTarget)}
        aria-valuenow={Math.min(exitDist, returnTarget)}
      >
        <span className="track-fill track-fill-exit" style={{ width: `${pct}%` }} />
        {exitDist > 0 && <span className="track-marker track-marker-exit" style={{ left: `${pct}%` }} />}
        <span className="track-end track-end-surface" title="Surface" aria-hidden="true">
          <Icon name="flag" size={15} />
        </span>
      </div>
      <div className="track-foot">
        <span>{remaining} to the surface</span>
        {returnMod > 0 && (
          <span className="track-mod">
            +{returnMod} heavy treasure{returnMod > 1 ? 's' : ''}
          </span>
        )}
      </div>
    </div>
  );
}
