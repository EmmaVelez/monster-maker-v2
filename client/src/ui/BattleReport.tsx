import { useEffect } from 'react';
import { DEFS, TREASURE } from '@mm/game-core';
import type { GameEvent } from '@mm/game-core';
import { CardArt, Die, Pill } from './CardArt';
import { Icon } from './Icon';
import { cn } from './gameLogic';
import { useEscape } from './useEscape';

export type BattleEvent = Extract<GameEvent, { kind: 'battle' }>;

export interface BattleReportProps {
  event: BattleEvent;
  actorName: string;
  /** True when the viewer is the player who rolled — the report then waits for Continue. */
  actorMe: boolean;
  onClose: () => void;
}

/** Result overlay for a battle: every die, bonus, total, and the outcome. */
export function BattleReport({ event, actorName, actorMe, onClose }: BattleReportProps) {
  const monsterName = DEFS[event.monsterDefId]?.name ?? 'Monster';
  useEscape(onClose);

  // Rival battles auto-dismiss so they never hold up the next player.
  useEffect(() => {
    if (actorMe) return;
    const t = window.setTimeout(onClose, 4800);
    return () => window.clearTimeout(t);
  }, [actorMe, onClose]);

  const viaCardId =
    event.via === 'treasure' ? event.undeadKillTreasureDefId ?? undefined : event.via === 'cleric' ? 'cleric' : undefined;

  return (
    <div
      className="overlay battle-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Battle result"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={cn('battle-report', event.won ? 'is-win' : 'is-loss')}>
        <header className="battle-head">
          <span className="battle-kicker">
            <Icon name="swords" size={14} /> Battle
          </span>
          <h2 className="battle-title">
            {actorName} <span className="battle-vs-word">vs</span> {monsterName}
          </h2>
        </header>

        {event.via === 'dice' && (
          <>
            <div className="battle-lines">
              {event.characters.map((line) => {
                const d = DEFS[line.defId];
                return (
                  <div key={line.uid} className="battle-line">
                    <CardArt defId={line.defId} size="sm" zoom={false} />
                    <div className="battle-line-body">
                      <div className="battle-line-name">
                        {d?.name ?? 'Character'}
                        <span className="battle-line-str">
                          {line.dice}D{line.bonus > 0 ? `+${line.bonus}` : ''}
                        </span>
                        {line.treasureBonus > 0 && <span className="battle-treasure-chip">+{line.treasureBonus} treasure</span>}
                      </div>
                      <div className="battle-dice" aria-label={`Rolled ${line.rolls.join(', ')}`}>
                        {line.rolls.map((r, i) => (
                          <Die key={i} value={r} size="md" />
                        ))}
                      </div>
                    </div>
                    <div className="battle-line-total">
                      <span className="battle-line-formula">
                        {line.rolls.join('+')}
                        {line.bonus > 0 ? `+${line.bonus}` : ''}
                        {line.treasureBonus > 0 ? `+${line.treasureBonus}` : ''}
                      </span>
                      <span className="battle-sum">= {line.total}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {event.treasureBonuses.length > 0 && (
              <div className="battle-treasures" aria-label="Treasure bonuses used">
                {event.treasureBonuses.map((tb) => (
                  <Pill key={tb.uid} tone="gold">
                    {TREASURE[tb.defId]?.name ?? 'Treasure'} +{tb.amount}
                  </Pill>
                ))}
                <span className="battle-treasures-note">revealed face up and kept</span>
              </div>
            )}

            <div className="battle-compare">
              <div className="battle-total">
                <span className="battle-compare-label">Battle value</span>
                <b className="battle-compare-num">{event.total}</b>
              </div>
              <span className="battle-compare-vs">vs</span>
              <div className="battle-power">
                <span className="battle-compare-label">{monsterName}'s strength</span>
                <b className="battle-compare-num">{event.effectivePower}</b>
                {event.monsterPenalty > 0 && (
                  <small className="battle-compare-note">
                    {event.monsterPower} − {event.monsterPenalty} Princess
                  </small>
                )}
              </div>
            </div>
          </>
        )}

        {event.via !== 'dice' && viaCardId !== undefined && (
          <div className="battle-special">
            <CardArt defId={viaCardId} size="md" zoom={false} />
            <p>
              {event.via === 'cleric' ? (
                <>
                  A <b>Cleric</b> banishes the Undead <b>{monsterName}</b> without a fight.
                </>
              ) : (
                <>
                  <b>{TREASURE[viaCardId]?.name ?? 'Treasure'}</b> eliminates the Undead <b>{monsterName}</b> without a
                  fight. The treasure is revealed face up and kept.
                </>
              )}{' '}
              <span className="muted">Strength {event.effectivePower}.</span>
            </p>
          </div>
        )}

        <div className={cn('battle-result', event.won ? 'is-win' : 'is-loss')} role="status">
          {event.won ? (
            <>
              <Icon name="trophy" size={19} /> Victory — {monsterName} is defeated!
            </>
          ) : (
            <>
              <Icon name="bolt" size={19} /> Defeat — {monsterName} stays in the labyrinth.
            </>
          )}
        </div>

        <footer className="battle-foot">
          <span className="battle-foot-note">
            {event.via === 'dice'
              ? 'All Character Cards that fought are discarded, win or lose.'
              : event.via === 'cleric'
                ? 'The Cleric is discarded.'
                : 'No Character Cards were spent.'}
          </span>
          <button type="button" className="btn btn--primary" onClick={onClose}>
            {actorMe ? 'Continue' : 'Close'}
          </button>
        </footer>
      </div>
    </div>
  );
}
