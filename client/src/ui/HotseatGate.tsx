import { DEFS } from '@mm/game-core';
import { useStore } from '../store';
import type { LocalState } from '../store';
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
    <div className="gate">
      <div className="gate-card panel">
        <div className="gate-brand">
          <span className="brand-mark" aria-hidden="true">
            ⚔
          </span>
          <span className="brand-name">
            Monster Maker <span className="brand-v2">v2</span>
          </span>
          <span className="brand-sub">Pass &amp; Play</span>
        </div>
        <p className="gate-kicker">{firstTurn ? 'The expedition is about to begin' : `Turn ${game.turn}`}</p>
        <h1 className="gate-title">
          Pass the device to <span className="gate-name">{viewer.name}</span>
        </h1>
        <p className="gate-text">
          Hands and face-down treasures are hidden until you are ready. Make sure nobody else can see the screen, then
          reveal your hand.
        </p>

        <ul className="gate-progress" aria-label="Public progress of every adventurer">
          {game.players.map((p) => {
            const isViewer = p.id === viewer.id;
            const active = game.players[game.current]?.id === p.id && game.phase === 'playing';
            const monster = p.monster ? DEFS[p.monster.defId]?.name : null;
            return (
              <li key={p.id} className={cn('gate-player', isViewer && 'is-viewer', active && 'is-active')}>
                <span className="gate-player-name">
                  {isViewer ? '👉 ' : ''}
                  {p.name}
                </span>
                <span className="gate-player-state">
                  {p.exited
                    ? '🏁 Returned safely'
                    : p.exiting
                      ? `↩ Returning · exit ${p.exitDist}/${p.entryDist}`
                      : `→ Entering · ${p.entryDist}/${game.threshold}`}
                  {monster !== null && !p.exited ? ` · 👹 ${monster}` : ''}
                  {p.treasures.length > 0 ? ` · 💰 ${p.treasures.length}` : ''}
                </span>
              </li>
            );
          })}
        </ul>

        <button type="button" className="btn btn-primary btn-big gate-reveal" onClick={reveal} autoFocus>
          I'm {viewer.name} — show my hand ▸
        </button>
        <div className="gate-links">
          <button type="button" className="btn btn-ghost btn-small" onClick={onOpenRules}>
            📜 How to Play
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => {
              if (window.confirm('Exit pass & play and return to the menu? The current game will be lost.')) exit();
            }}
          >
            🚪 Exit to menu
          </button>
        </div>
      </div>
    </div>
  );
}
