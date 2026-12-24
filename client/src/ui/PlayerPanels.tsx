import { DEFS, TREASURE } from '@mm/game-core';
import type { GameView, PlayerView } from '@mm/game-core';
import { CardArt, CardBack, Pill } from './CardArt';
import { Icon } from './Icon';
import { ProgressTrack } from './ProgressTrack';
import { cn } from './gameLogic';

function labyrinthSum(player: PlayerView): number {
  return player.labyrinth.reduce((n, c) => n + (DEFS[c.defId]?.distance ?? 0), 0);
}

/** The Labyrinth / Diversion / Small Treasure Room cards played in front of a player. */
export function LabyrinthStrip({ player, variant }: { player: PlayerView; variant: 'rival' | 'own' }) {
  if (player.labyrinth.length === 0) {
    return <div className="lab-empty">No Labyrinth Cards played yet</div>;
  }
  const sum = labyrinthSum(player);
  return (
    <div className={cn('lab-strip', `lab-strip-${variant}`)}>
      {player.labyrinth.map((c) => {
        const d = DEFS[c.defId];
        const special = d !== undefined && d.kind !== 'labyrinth';
        return (
          <CardArt
            key={c.uid}
            defId={c.defId}
            size={variant === 'own' ? 'sm' : 'xs'}
            className={cn('lab-card', special && 'lab-card-special')}
            badge={
              d?.kind === 'diversion' ? (
                <Icon name="refresh" size={10} />
              ) : d?.kind === 'treasureRoom' ? (
                <Icon name="chest" size={10} />
              ) : undefined
            }
          />
        );
      })}
      <span className="lab-sum" title="Total Labyrinth distance in front of this player">
        Σ&nbsp;{sum}
      </span>
    </div>
  );
}

/** The monster currently blocking a player, with strength / Undead / who placed it. */
export function MonsterSlot({
  player,
  variant,
  onClick,
}: {
  player: PlayerView;
  variant: 'rival' | 'own';
  onClick?: () => void;
}) {
  const m = player.monster;
  if (m === null) return null;
  const md = DEFS[m.defId];
  if (!md) return null;
  return (
    <div className={cn('monster-slot', `monster-slot-${variant}`)}>
      <CardArt
        defId={m.defId}
        size={variant === 'own' ? 'ownMonster' : 'rivalMonster'}
        className="monster-card"
        onClick={onClick}
        glow={variant === 'own' ? 'red' : null}
        title={`${md.name} (${md.power})${onClick ? ' — click to battle' : ''}`}
      />
      <div className="monster-info">
        <span className="monster-name">{md.name}</span>
        <span className="monster-meta">
          <Pill tone="red">
            <Icon name="swords" size={11} /> {md.power}
          </Pill>
          {md.undead && (
            <Pill tone="violet">
              <Icon name="skull" size={11} /> Undead
            </Pill>
          )}
        </span>
        {player.placedByName !== undefined && <span className="monster-by">placed by {player.placedByName}</span>}
        {variant === 'own' && <span className="monster-block">Blocks your labyrinth</span>}
      </div>
    </div>
  );
}

/** Rival view of treasures: face-up cards or treasure backs. */
export function TreasuresRival({ player }: { player: PlayerView }) {
  if (player.treasures.length === 0) return <span className="muted small">No treasures yet</span>;
  return (
    <div className="treasure-row treasure-row-rival">
      {player.treasures.map((t) => (
        <div key={t.uid} className="treasure-mini">
          {t.defId !== null ? (
            <CardArt defId={t.defId} size="treasureRival" />
          ) : (
            <CardBack kind="treasure" size="treasureRival" />
          )}
          <span className="treasure-mini-name">
            {t.defId !== null ? TREASURE[t.defId]?.name ?? 'Treasure' : 'Face down'}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Owner view of treasures: always visible, with OPEN / revealed status and rules text. */
export function TreasuresOwn({ player }: { player: PlayerView }) {
  return (
    <div className="treasure-row treasure-row-own">
      {Array.from({ length: 2 }, (_, i) => {
        const t = player.treasures[i];
        if (t === undefined) {
          return (
            <div key={`slot-${i}`} className="treasure-slot treasure-slot-empty">
              <span>Empty slot</span>
            </div>
          );
        }
        const def = t.defId !== null ? TREASURE[t.defId] : undefined;
        return (
          <div key={t.uid} className={cn('treasure-slot', 'owned-treasure', def?.open && 'is-open', t.revealed && 'is-revealed')}>
            {def !== undefined ? (
              <CardArt defId={def.id} size="treasureOwn" />
            ) : (
              <CardBack kind="treasure" size="treasureOwn" />
            )}
            <div className="owned-treasure-info">
              <span className="owned-treasure-name">{def?.name ?? 'Treasure'}</span>
              <span className="owned-treasure-badges">
                {def?.open === true && <Pill tone="gold">OPEN</Pill>}
                {t.revealed && def?.open !== true && <Pill tone="green">Revealed</Pill>}
                {!t.revealed && def?.open !== true && <Pill tone="neutral">Face down</Pill>}
              </span>
              {def !== undefined && <span className="owned-treasure-text">{def.text}</span>}
            </div>
          </div>
        );
      })}
      {player.returnMod > 0 && (
        <p className="treasure-note">
          <Icon name="shield" size={12} /> Heavy haul: you must walk <b>+{player.returnMod}</b> further to exit.
        </p>
      )}
    </div>
  );
}

export interface RivalPanelProps {
  view: GameView;
  player: PlayerView;
  placeTarget: boolean;
  placingMonsterName?: string;
  onPlaceHere?: () => void;
}

/** One opponent's board: progress, labyrinth, monster and treasures. */
export function RivalPanel({ view, player, placeTarget, placingMonsterName, onPlaceHere }: RivalPanelProps) {
  const isActive = view.phase === 'playing' && !view.pending && view.currentPlayerId === player.id;
  const isDeciding = view.pending?.playerId === player.id;
  return (
    <section
      className={cn(
        'panel rival-panel',
        isActive && 'is-active',
        isDeciding && 'is-deciding',
        player.exited && 'is-exited',
        player.exiting && !player.exited && 'is-exiting',
        placeTarget && 'is-place-target',
      )}
      aria-label={`${player.name}'s labyrinth`}
      data-player={player.id}
    >
      <header className="rival-head">
        <span className={cn('rival-avatar', player.isBot && 'is-bot')} aria-hidden="true">
          {player.isBot ? <Icon name="bot" size={16} /> : player.name.slice(0, 1).toUpperCase()}
        </span>
        <h3 className="rival-name">{player.name}</h3>
        {player.isBot && <span className="tag">AI</span>}
        {isActive && <span className="tag tag--active">Acting</span>}
        {isDeciding && <span className="tag tag--active">Deciding</span>}
        {player.exited && <span className="tag tag--gold">Returned</span>}
        <span className="rival-hand" title="Cards in hand">
          <Icon name="cards" size={12} /> {player.handCount}
        </span>
      </header>
      <ProgressTrack player={player} threshold={view.threshold} compact />
      <div className="rival-grid">
        <div className="rival-block">
          <span className="block-label">Labyrinth</span>
          <LabyrinthStrip player={player} variant="rival" />
        </div>
        <div className="rival-block">
          <span className="block-label">Treasures</span>
          <TreasuresRival player={player} />
        </div>
      </div>
      {player.monster !== null && <MonsterSlot player={player} variant="rival" />}
      {placeTarget && onPlaceHere !== undefined && (
        <button type="button" className="btn btn--primary place-here-btn" onClick={onPlaceHere}>
          <Icon name="skull" size={15} /> Place {placingMonsterName ?? 'monster'} here
        </button>
      )}
    </section>
  );
}

/** The viewer's own expedition board. */
export function OwnPanel({
  view,
  me,
  onBattleClick,
}: {
  view: GameView;
  me: PlayerView;
  onBattleClick?: () => void;
}) {
  const md = me.monster !== null ? DEFS[me.monster.defId] : undefined;
  const isActive = view.phase === 'playing' && !view.pending && view.currentPlayerId === me.id;
  return (
    <section className={cn('panel own-panel', isActive && 'is-active', me.exited && 'is-exited', me.monster !== null && 'is-blocked')} aria-label="Your expedition">
      <header className="own-head">
        <span className="own-avatar" aria-hidden="true">
          <Icon name="compass" size={19} />
        </span>
        <h2 className="own-name">Your expedition</h2>
        {isActive && <span className="tag tag--active">Your turn</span>}
        {view.pending?.playerId === me.id && <span className="tag tag--active">Resolve the prompt</span>}
        {me.exitBonus && (
          <Pill tone="gold">
            <Icon name="trophy" size={11} /> Exit Bonus +100g
          </Pill>
        )}
        {me.exited && (
          <Pill tone="green">
            <Icon name="check" size={11} /> Returned safely
          </Pill>
        )}
        <span className="own-hand-count" title="Cards in hand">
          <Icon name="cards" size={12} /> {me.handCount} in hand
        </span>
      </header>
      <ProgressTrack player={me} threshold={view.threshold} />
      <div className="own-grid">
        <div className="own-block own-block-lab">
          <div className="block-head">
            <span className="block-label">Your labyrinth</span>
            <span className="muted small">
              {me.labyrinth.length} card{me.labyrinth.length === 1 ? '' : 's'} played
            </span>
          </div>
          <LabyrinthStrip player={me} variant="own" />
        </div>
        <div className="own-block own-block-monster">
          <div className="block-head">
            <span className="block-label">Blocking monster</span>
            {md !== undefined && <span className="muted small">battle to clear the way</span>}
          </div>
          {me.monster !== null && md !== undefined ? (
            <div className="own-monster-wrap">
              <MonsterSlot player={me} variant="own" onClick={onBattleClick} />
              {onBattleClick !== undefined && !me.exited && view.phase === 'playing' && (
                <button type="button" className="btn btn--danger own-battle-btn" onClick={onBattleClick}>
                  <Icon name="swords" size={15} /> Battle {md.name}
                </button>
              )}
            </div>
          ) : (
            <div className="own-monster-empty">
              {me.exited ? 'You are safely back on the surface.' : 'No monster is blocking your path.'}
            </div>
          )}
        </div>
        <div className="own-block own-block-treasure">
          <div className="block-head">
            <span className="block-label">Your treasures</span>
            <span className="muted small">max 2 · only you see face-down cards</span>
          </div>
          <TreasuresOwn player={me} />
        </div>
      </div>
      <footer className="own-stats">
        <span>
          <Icon name="swords" size={12} /> Defeated <b>{me.stats.monstersDefeated}</b>
        </span>
        <span>
          <Icon name="skull" size={12} /> Placed <b>{me.stats.monstersPlaced}</b>
        </span>
        <span>
          <Icon name="labyrinth" size={12} /> Labyrinth cards <b>{me.stats.labyrinthCards}</b>
        </span>
        <span>
          <Icon name="trap" size={12} /> Traps drawn <b>{me.stats.trapsDrawn}</b>
        </span>
        <span>
          <Icon name="trash" size={12} /> Treasures discarded <b>{me.stats.treasuresDiscarded}</b>
        </span>
      </footer>
    </section>
  );
}
