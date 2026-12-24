import { DEFS } from '@mm/game-core';
import { useStore } from '../store';
import type { LocalState } from '../store';
import { Icon } from './Icon';
import { cn } from './gameLogic';

/**
 * Pass & Play privacy screen: shown before every hand is revealed, so the
 * board and hand of the previous player never linger on screen.
 */
export function HotseatGate({ local, onOpenRules }: { local: LocalState; onOpenRules: () => void }) {
  const reveal = useStore((s) => s.hotseatReveal);
  const exit = useStore((s) => s.hotseatExit);
  const game = local.game;
  if (game === null) return null;
  const viewer = game.players.find((p) => p.id === local.viewerId) ?? game.players[game.current]!;
  const firstTurn = game.turn === 1 && game.actionSeq === 0;

  return (
    <div className="pass-screen gate">
      <div className="pass-screen__backdrop" aria-hidden="true" />
      <div className="pass-screen__card gate-card panel">
        <span className="pass-screen__sigil" aria-hidden="true">
          <Icon name="labyrinth" size={34} />
        </span>
        <span className="eyebrow">
          <Icon name="cards" size={13} /> Pass &amp; Play · {firstTurn ? 'The expedition begins' : `Turn ${game.turn}`}
        </span>
        <h1>
          Pass the device to <span className="gate-name">{viewer.name}</span>
        </h1>
        <p>
          Hand the table to <strong>{viewer.name}</strong>. Hands and face-down treasures stay hidden until
          you are ready — make sure nobody else can see the screen.
        </p>

        <ul className="gate-progress" aria-label="Public progress of every adventurer">
          {game.players.map((p) => {
            const isViewer = p.id === viewer.id;
            const active = game.players[game.current]?.id === p.id && game.phase === 'playing';
            const monster = p.monster ? DEFS[p.monster.defId]?.name : null;
            return (
              <li key={p.id} className={cn('gate-player', isViewer && 'is-viewer', active && 'is-active')}>
                <span className="gate-player-name">
                  {isViewer && <Icon name="arrow" size={13} />}
                  {p.name}
                  {active && <span className="tag tag--active">Acting</span>}
                </span>
                <span className="gate-player-state">
                  {p.exited ? (
                    <>
                      <Icon name="flag" size={12} /> Returned safely
                    </>
                  ) : p.exiting ? (
                    <>
                      <Icon name="refresh" size={12} /> Returning · exit {p.exitDist}/{p.entryDist}
                    </>
                  ) : (
                    <>
                      <Icon name="labyrinth" size={12} /> Entering · {p.entryDist}/{game.threshold}
                    </>
                  )}
                  {monster !== null && !p.exited && (
                    <>
                      {' '}· <Icon name="skull" size={12} /> {monster}
                    </>
                  )}
                  {p.treasures.length > 0 && (
                    <>
                      {' '}· <Icon name="chest" size={12} /> {p.treasures.length}
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>

        <button type="button" className="btn btn--primary btn--large btn--wide gate-reveal" onClick={reveal} autoFocus>
          I'm {viewer.name} — show my hand <Icon name="arrow" size={17} />
        </button>
        <span className="pass-screen__note">Other players: no peeking.</span>
        <div className="gate-links">
          <button type="button" className="btn btn--ghost btn--small" onClick={onOpenRules}>
            <Icon name="book" size={14} /> How to Play
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={() => {
              if (window.confirm('Exit pass & play and return to the menu? The current game will be lost.')) exit();
            }}
          >
            <Icon name="door" size={14} /> Exit to menu
          </button>
        </div>
      </div>
    </div>
  );
}
