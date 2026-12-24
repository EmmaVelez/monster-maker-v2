import { useMemo } from 'react';
import { DEFS, TREASURE } from '@mm/game-core';
import type { Action, CardInstance, GameView, PlayerView } from '@mm/game-core';
import { useStore } from '../store';
import { CardArt, Pill } from './CardArt';
import { Icon } from './Icon';
import {
  battleForecast,
  battleSelectable,
  cardInfo,
  cn,
  currentActorId,
  discardZeroAllowed,
  formatChance,
  isMyTurn,
  isSpectator as isSpectatorView,
  legalMonsterTargets,
  monsterCardsInHand,
  myPending,
  myPlayer,
  playerById,
  undeadKillTreasure,
} from './gameLogic';
import type { UiMode } from './gameLogic';

export interface ActionDockProps {
  view: GameView;
  mode: UiMode;
  selected: string[];
  onCardClick: (card: CardInstance) => void;
  onSetMode: (mode: UiMode) => void;
  onCancel: () => void;
  onAction: (action: Action) => void;
  onShowResults: () => void;
}

type Glow = 'gold' | 'green' | 'red' | 'violet' | null;

interface HandCardState {
  selectable: boolean;
  selected: boolean;
  dimmed: boolean;
  glow: Glow;
  badge?: string;
}

function handCardState(
  view: GameView,
  me: PlayerView,
  card: CardInstance,
  mode: UiMode,
  selected: readonly string[],
  myTurn: boolean,
): HandCardState {
  const d = DEFS[card.defId];
  const isSel = selected.includes(card.uid);
  if (me.exited) return { selectable: false, selected: false, dimmed: true, glow: null };
  if (mode.kind === 'battle') {
    const selectable = battleSelectable(me, card) && (d?.kind === 'cleric' || selected.length === 0 || !selectedHasCleric(me, selected));
    return { selectable, selected: isSel, dimmed: !selectable && !isSel, glow: isSel ? 'gold' : null, badge: isSel ? 'Fighting' : undefined };
  }
  if (mode.kind === 'discard') {
    return { selectable: true, selected: isSel, dimmed: false, glow: isSel ? 'red' : null, badge: isSel ? 'Discard' : undefined };
  }
  if (mode.kind === 'place') {
    const isMonster = d?.kind === 'monster';
    const active = card.uid === mode.cardUid;
    return { selectable: isMonster, selected: active, dimmed: !isMonster, glow: active ? 'violet' : null, badge: active ? 'Placing' : undefined };
  }
  // idle
  if (!myTurn) return { selectable: false, selected: false, dimmed: false, glow: null };
  if (d?.kind === 'labyrinth' || d?.kind === 'treasureRoom') {
    const ok = me.monster === null;
    return { selectable: ok, selected: false, dimmed: !ok, glow: ok ? 'green' : null };
  }
  if (d?.kind === 'diversion') {
    const ok = me.monster !== null;
    return { selectable: ok, selected: false, dimmed: !ok, glow: ok ? 'green' : null };
  }
  if (d?.kind === 'monster') {
    const ok = legalMonsterTargets(view, me).length > 0;
    return { selectable: ok, selected: false, dimmed: !ok, glow: ok ? 'violet' : null };
  }
  return { selectable: false, selected: false, dimmed: false, glow: null };
}

function selectedHasCleric(me: PlayerView, selected: readonly string[]): boolean {
  return selected.some((u) => {
    const c = me.hand.find((x) => x.uid === u);
    return c !== undefined && DEFS[c.defId]?.kind === 'cleric';
  });
}

/** Bottom action dock: status bar, contextual controls, and your hand. */
export function ActionDock({ view, mode, selected, onCardClick, onSetMode, onCancel, onAction, onShowResults }: ActionDockProps) {
  const toast = useStore((s) => s.toast);
  const me = myPlayer(view);
  const spectator = isSpectatorView(view);
  const myTurn = isMyTurn(view);
  const pendingMine = myPending(view);
  const actor = playerById(view, currentActorId(view));

  const forecast = useMemo(
    () => (me !== undefined && mode.kind === 'battle' ? battleForecast(me, selected) : null),
    [me, mode.kind, selected],
  );

  let controls: React.ReactNode;
  if (view.phase === 'finished') {
    controls = (
      <div className="controls controls-finished">
        <div className="controls-head">
          <span className="controls-title">
            <Icon name="trophy" size={15} /> Game over
          </span>
          <span className="controls-sub">Victory Judgment is complete</span>
        </div>
        <p className="controls-hint">Review the final table, or reopen the Victory Judgment to see every scoring breakdown.</p>
        <div className="controls-buttons">
          <button type="button" className="btn btn--primary" onClick={onShowResults}>
            <Icon name="trophy" size={15} /> Show Victory Judgment
          </button>
        </div>
      </div>
    );
  } else if (spectator) {
    controls = (
      <div className="controls controls-waiting">
        <div>
          <div className="controls-head">
            <span className="controls-title">
              <Icon name="eye" size={15} /> Spectating
            </span>
          </div>
          <p className="controls-hint">
            {actor !== undefined ? `Watching ${actor.name}'s turn. Hands stay hidden - you see every card as it is played.` : 'You are watching this game.'}
          </p>
        </div>
      </div>
    );
  } else if (me === undefined) {
    controls = null;
  } else if (pendingMine !== null) {
    controls = (
      <div className="controls controls-waiting">
        <div>
          <div className="controls-head">
            <span className="controls-title">
              <Icon name="alert" size={15} /> Your decision
            </span>
          </div>
          <p className="controls-hint">Resolve the prompt above to continue your turn.</p>
        </div>
      </div>
    );
  } else if (!myTurn) {
    const waitingIsBot = actor?.isBot === true;
    controls = (
      <div className="controls controls-waiting">
        <div className="waiting-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div>
          <div className="controls-head">
            <span className="controls-title">
              {view.pending !== null
                ? `${actor?.name ?? 'Another player'} is deciding.`
                : waitingIsBot
                  ? `${actor?.name ?? 'A bot'} is thinking.`
                  : `Waiting for ${actor?.name ?? 'the next player'}.`}
            </span>
          </div>
          <p className="controls-hint">
            {view.pending !== null
              ? 'A prompt is open for them. The table resumes as soon as they resolve it.'
              : 'You can chat, hover cards to zoom, or browse the Card Reference while you wait.'}
          </p>
        </div>
      </div>
    );
  } else if (mode.kind === 'place' && me !== undefined) {
    controls = <PlaceControls view={view} me={me} mode={mode} onSetMode={onSetMode} onCancel={onCancel} onAction={onAction} />;
  } else if (mode.kind === 'battle' && me !== undefined && forecast !== null) {
    controls = <BattleControls me={me} forecast={forecast} selected={selected} onAction={onAction} onCancel={onCancel} />;
  } else if (mode.kind === 'discard' && me !== undefined) {
    controls = <DiscardControls view={view} me={me} selected={selected} onAction={onAction} onCancel={onCancel} />;
  } else if (me !== undefined) {
    controls = <IdleControls view={view} me={me} onSetMode={onSetMode} toast={toast} />;
  }

  const dockEyebrow = spectator ? (
    <>
      <Icon name="eye" size={13} /> Spectator
    </>
  ) : view.phase === 'finished' ? (
    <>
      <Icon name="trophy" size={13} /> Game over
    </>
  ) : myTurn ? (
    <>
      <Icon name="spark" size={13} /> Your turn
    </>
  ) : (
    <>
      <Icon name="users" size={13} /> {actor?.name ?? 'Waiting'}
    </>
  );

  const dockPhase =
    view.phase === 'finished'
      ? 'Victory Judgment'
      : spectator
        ? 'Watching the expedition'
        : mode.kind === 'battle'
          ? 'Choose fighters'
          : mode.kind === 'place'
            ? 'Place a monster'
            : mode.kind === 'discard'
              ? 'Choose cards to discard'
              : myTurn
                ? 'Choose your action'
                : `${actor?.name ?? 'Player'} is taking a turn`;

  const handHint = spectator
    ? 'Hands stay hidden — you see every card as it is played.'
    : me?.exited
      ? 'You have returned safely — sit back and watch the others.'
      : mode.kind === 'battle'
        ? 'Select Character Cards (or a Cleric against Undead) to roll into battle.'
        : mode.kind === 'discard'
          ? 'Click cards in your hand to mark them for discard.'
          : mode.kind === 'place'
            ? 'Choose a rival expedition to block.'
            : myTurn
              ? 'Click a Labyrinth Card to move, a monster to place, or use the actions in the dock.'
              : 'You can chat, hover cards to zoom, or browse the Card Reference while you wait.';

  return (
    <footer className={cn('dock', `dock-mode-${mode.kind}`, myTurn && 'dock--active')} aria-label="Your hand and actions">
      <div className="dock__inner">
        <div className="dock__bar">
          <div className="dock__status">
            <span className="dock__eyebrow">{dockEyebrow}</span>
            <strong className="dock__phase">{dockPhase}</strong>
          </div>
          <div className="dock__controls">{controls}</div>
        </div>

        <div className="dock__hand">
          <div className="dock__hand-head">
            <h2>
              {spectator ? (
                <>
                  <Icon name="eye" size={14} /> Spectator
                </>
              ) : (
                <>
                  <Icon name="hand" size={14} /> Your hand
                  <span className="count-badge">{me?.handCount ?? 0}</span>
                </>
              )}
            </h2>
            {!spectator && <p>{handHint}</p>}
            {mode.kind === 'battle' && (
              <span className="dock-mode-chip dock-mode-battle">
                <Icon name="swords" size={11} /> Select fighters
              </span>
            )}
            {mode.kind === 'discard' && (
              <span className="dock-mode-chip dock-mode-discard">
                <Icon name="trash" size={11} /> Select cards to discard
              </span>
            )}
            {mode.kind === 'place' && (
              <span className="dock-mode-chip dock-mode-place">
                <Icon name="target" size={11} /> Choose a target
              </span>
            )}
          </div>
          {spectator ? (
            <div className="hand hand--spectator">
              <p>
                <Icon name="eye" size={16} /> You are spectating this game - all hands are hidden.
              </p>
            </div>
          ) : me !== undefined ? (
            <div className={cn('hand-row', `hand-row-${mode.kind}`)} role="group" aria-label="Your hand">
              {me.hand.map((card) => {
                const state = handCardState(view, me, card, mode, selected, myTurn);
                const info = cardInfo(card.defId);
                const locked = !myTurn || pendingMine !== null;
                return (
                  <CardArt
                    key={card.uid}
                    defId={card.defId}
                    size="hand"
                    uid={card.uid}
                    className={cn('hand-card', locked && 'is-locked', state.selectable && mode.kind === 'idle' && 'is-playable')}
                    selected={state.selected}
                    dimmed={state.dimmed}
                    glow={state.glow}
                    badge={state.badge}
                    title={`${info?.name ?? card.defId} - ${info?.stat ?? ''}`}
                    onClick={() => onCardClick(card)}
                  />
                );
              })}
              {me.hand.length === 0 && (
                <div className="hand-empty muted">{me.exited ? 'You have returned to the surface - no more actions.' : 'No cards in hand.'}</div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </footer>
  );
}

// ---------------------------------------------------------------------------
// Idle: choose one of the four actions
// ---------------------------------------------------------------------------

function IdleControls({
  view,
  me,
  onSetMode,
  toast,
}: {
  view: GameView;
  me: PlayerView;
  onSetMode: (mode: UiMode) => void;
  toast: (text: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const blocked = me.monster !== null;
  const md = me.monster !== null ? DEFS[me.monster.defId] : undefined;
  const monsters = monsterCardsInHand(me);
  const targets = legalMonsterTargets(view, me);

  const placeClick = (): void => {
    if (monsters.length === 0) return;
    if (targets.length === 0) {
      toast('No rival can receive a monster right now - they need a Labyrinth Card, no monster, and must not be returning.', 'info');
      return;
    }
    if (monsters.length === 1) {
      onSetMode({ kind: 'place', cardUid: monsters[0]!.uid });
    } else {
      toast('You hold several Monster Cards - click the one you want to place in your hand.', 'info');
    }
  };

  return (
    <div className="controls controls-idle">
      <div className="controls-head">
        <span className="controls-title">
          <Icon name="spark" size={15} /> Your move
        </span>
        <span className="controls-sub">One action, then refresh to 5</span>
      </div>
      <p className="controls-hint">
        {me.exited
          ? 'You have returned safely - sit back and watch the others.'
          : blocked && md !== undefined
            ? `${md.name} blocks your labyrinth - play a Diversion, battle it, or discard.`
            : 'Click a Labyrinth Card in your hand to move - or choose another action below.'}
      </p>
      <div className="controls-buttons">
        <button
          type="button"
          className="btn btn--danger"
          onClick={() => onSetMode({ kind: 'battle' })}
          disabled={!blocked || me.exited}
          title={blocked ? `Battle ${md?.name ?? 'the monster'}` : 'No monster is blocking your labyrinth'}
        >
          <Icon name="swords" size={15} /> Battle {md?.name ?? ''}
        </button>
        <button
          type="button"
          className="btn"
          onClick={placeClick}
          disabled={monsters.length === 0 || targets.length === 0 || me.exited}
          title={monsters.length === 0 ? 'No Monster Cards in hand' : targets.length === 0 ? 'No legal target right now' : 'Place a monster in a rival\'s labyrinth'}
        >
          <Icon name="skull" size={15} /> Place {monsters.length > 0 && targets.length > 0 ? `${DEFS[monsters[0]!.defId]?.name ?? 'monster'}${monsters.length > 1 ? ` +${monsters.length - 1}` : ''}` : 'monster'}
        </button>
        <button type="button" className="btn" onClick={() => onSetMode({ kind: 'discard' })} disabled={me.exited}>
          <Icon name="trash" size={15} /> Discard hand
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Place a monster
// ---------------------------------------------------------------------------

function PlaceControls({
  view,
  me,
  mode,
  onSetMode,
  onCancel,
  onAction,
}: {
  view: GameView;
  me: PlayerView;
  mode: Extract<UiMode, { kind: 'place' }>;
  onSetMode: (mode: UiMode) => void;
  onCancel: () => void;
  onAction: (action: Action) => void;
}) {
  const card = me.hand.find((c) => c.uid === mode.cardUid);
  const info = card !== undefined ? cardInfo(card.defId) : null;
  const targets = legalMonsterTargets(view, me);
  const monsters = monsterCardsInHand(me);

  return (
    <div className="controls controls-place">
      <div className="controls-head">
        <span className="controls-title">
          <Icon name="skull" size={15} /> Place {info?.name ?? 'monster'}
        </span>
        <span className="controls-sub">{info?.stat}</span>
      </div>
      <p className="controls-hint">
        {targets.length === 0
          ? 'No rival can receive a monster right now. Cancel and choose another action.'
          : 'Choose a rival to block - they must have a Labyrinth Card, no monster, and must not be returning.'}
      </p>
      {monsters.length > 1 && (
        <div className="controls-targets" role="group" aria-label="Switch monster card">
          <span className="controls-targets-label">Monster in hand:</span>
          {monsters.map((m) => (
            <button
              key={m.uid}
              type="button"
              className={cn('btn btn--small', m.uid === mode.cardUid && 'is-active')}
              onClick={() => onSetMode({ kind: 'place', cardUid: m.uid })}
            >
              {DEFS[m.defId]?.name} ({DEFS[m.defId]?.power})
            </button>
          ))}
        </div>
      )}
      <div className="controls-buttons">
        {targets.map((t) => (
          <button key={t.id} type="button" className="btn btn--primary" onClick={() => onAction({ type: 'placeMonster', cardUid: mode.cardUid, targetId: t.id })}>
            <Icon name="target" size={15} /> Place on {t.name}
          </button>
        ))}
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {targets.length > 0 && <p className="controls-tip">You can also click "Place here" on a rival's panel.</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Battle forecast & selection
// ---------------------------------------------------------------------------

function BattleControls({
  me,
  forecast,
  selected,
  onAction,
  onCancel,
}: {
  me: PlayerView;
  forecast: NonNullable<ReturnType<typeof battleForecast>>;
  selected: readonly string[];
  onAction: (action: Action) => void;
  onCancel: () => void;
}) {
  const monster = me.monster;
  const md = monster !== null ? DEFS[monster.defId] : undefined;
  if (md === undefined) return null;
  const undead = !!md.undead;
  const kill = undeadKillTreasure(me);
  const killDef = kill !== undefined && kill.defId !== null ? TREASURE[kill.defId] : undefined;
  const canBanishTreasure = undead && killDef !== undefined;
  const isClericBanish = forecast.kind === 'cleric';
  const validDice = forecast.kind === 'dice';
  const hasFighters = me.hand.some((c) => DEFS[c.defId]?.kind === 'character');
  const hasCleric = undead && me.hand.some((c) => DEFS[c.defId]?.kind === 'cleric');
  const pct = Math.round(forecast.winChance * 100);

  return (
    <div className="controls controls-battle">
      <div className="controls-head">
        <span className="controls-title">
          <Icon name="swords" size={15} /> Battle {md.name}
        </span>
        <span className="controls-sub">
          Strength {forecast.effectivePower}
          {forecast.monsterPenalty > 0 ? ` (${forecast.monsterPower} - ${forecast.monsterPenalty} Princess)` : ''}
          {undead ? ' · Undead' : ''}
          {md.power !== undefined && forecast.monsterPenalty === 0 ? ` (printed ${md.power})` : ''}
        </span>
      </div>

      {validDice ? (
        <div className="forecast" aria-live="polite">
          <div className="forecast-chars">
            {forecast.lines.map((l) => {
              const ld = DEFS[l.defId];
              return (
                <span key={l.uid} className="forecast-char">
                  <b>{ld?.name}</b> {l.dice}D{l.bonus > 0 ? `+${l.bonus}` : ''}
                  {l.treasureBonus > 0 && <em className="forecast-char-treasure"> +{l.treasureBonus} treasure</em>}
                </span>
              );
            })}
          </div>
          <div className="forecast-grid">
            <span>
              Dice <b>{forecast.dice}D</b>
            </span>
            <span>
              Flat bonus <b>{forecast.flatBonus > 0 ? `+${forecast.flatBonus}` : '0'}</b>
            </span>
            <span>
              Range <b>{forecast.minTotal}-{forecast.maxTotal}</b>
            </span>
            <span>
              Average <b>{forecast.expectedTotal.toFixed(1)}</b>
            </span>
          </div>
          <div className={cn('forecast-chance', pct >= 100 && 'is-certain', pct <= 0 && 'is-hopeless')}>
            <span className="forecast-chance-label">Win chance</span>
            <div className="chance-bar" role="progressbar" aria-label="Win chance" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              <span className={cn('chance-fill', pct >= 100 && 'is-certain', pct < 25 && 'is-low')} style={{ width: `${pct}%` }} />
            </div>
            <b className="forecast-chance-num">{formatChance(forecast.winChance)}</b>
          </div>
          {forecast.treasureBonuses.length > 0 && (
            <div className="forecast-treasures">
              {forecast.treasureBonuses.map((tb) => (
                <Pill key={tb.uid} tone="gold">
                  <Icon name="spark" size={11} /> {TREASURE[tb.defId]?.name} +{tb.amount}
                </Pill>
              ))}
            </div>
          )}
        </div>
      ) : isClericBanish ? (
        <p className="forecast-note">
          <Icon name="heal" size={13} /> This Cleric will banish the Undead <b>{md.name}</b> without a single die roll. The Cleric goes to the discard pile.
        </p>
      ) : (
        <p className="forecast-note">
          {canBanishTreasure && killDef !== undefined
            ? `Select Character Cards to roll dice - or banish ${md.name} with ${killDef.name} without rolling.`
            : forecast.error ?? 'Select one or more Character Cards from your hand.'}
        </p>
      )}

      <div className="controls-buttons">
        {isClericBanish && (
          <button type="button" className="btn btn--primary btn--large" onClick={() => onAction({ type: 'battle', cardUids: [...selected] })}>
            <Icon name="heart" size={16} /> Banish with Cleric
          </button>
        )}
        {validDice && (
          <button type="button" className="btn btn--primary btn--large" onClick={() => onAction({ type: 'battle', cardUids: [...selected] })}>
            <Icon name="dice" size={16} /> Roll the dice <small>{forecast.dice}D{forecast.flatBonus > 0 ? `+${forecast.flatBonus}` : ''}</small>
          </button>
        )}
        {canBanishTreasure && !isClericBanish && killDef !== undefined && (
          <button
            type="button"
            className={cn('btn btn--large', !validDice && 'btn--primary')}
            onClick={() => onAction({ type: 'battle', cardUids: [] })}
            title={`${killDef.name}: eliminate an Undead in battle. It is revealed and kept.`}
          >
            <Icon name="spark" size={15} /> Banish with {killDef.name}
          </button>
        )}
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>

      {validDice && canBanishTreasure && killDef !== undefined && (
        <p className="controls-tip">Tip: {killDef.name} can banish this Undead for free, without spending any Character Cards.</p>
      )}
      {!validDice && !isClericBanish && !canBanishTreasure && !hasFighters && !hasCleric && (
        <p className="controls-tip">
          No Character Cards in hand. Cancel, then choose "Discard hand" to draw new cards - the monster keeps blocking movement until it is dealt with.
        </p>
      )}
      {validDice && forecast.winChance === 0 && (
        <p className="controls-tip">This roll cannot reach the monster's strength. Cancel and try again with more fighters next turn, or discard to dig for better cards.</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Discard selection
// ---------------------------------------------------------------------------

function DiscardControls({
  view,
  me,
  selected,
  onAction,
  onCancel,
}: {
  view: GameView;
  me: PlayerView;
  selected: readonly string[];
  onAction: (action: Action) => void;
  onCancel: () => void;
}) {
  const count = selected.length;
  const zeroAllowed = discardZeroAllowed(view, me);
  const hint = view.endPhase
    ? zeroAllowed
      ? 'End Phase: no hand refresh any more. You may discard any number of cards - 0 is allowed while another action is still possible.'
      : 'End Phase: you cannot move, place a monster or battle, so you must discard at least 1 card as your action.'
    : count === 0
      ? 'Click cards to mark them for discard. Discarding 0 is allowed: you end your turn and still refresh to 5.'
      : `Discarding ${count} card${count === 1 ? '' : 's'} draws ${count} new card${count === 1 ? '' : 's'} when you refresh to 5.`;

  return (
    <div className="controls controls-discard">
      <div className="controls-head">
        <span className="controls-title">
          <Icon name="trash" size={15} /> Discard your hand
        </span>
        <span className="controls-sub">
          {count} selected{view.endPhase ? ' · End Phase, no refresh' : ''}
        </span>
      </div>
      <p className="controls-hint">{hint}</p>
      <div className="controls-buttons">
        <button
          type="button"
          className="btn btn--primary btn--large"
          disabled={count === 0 && !zeroAllowed}
          onClick={() => onAction({ type: 'discard', cardUids: [...selected] })}
        >
          {count === 0
            ? zeroAllowed
              ? view.endPhase
                ? 'Discard nothing'
                : 'Discard nothing & refresh'
              : 'Select at least 1 card'
            : `Discard ${count} card${count === 1 ? '' : 's'}${view.endPhase ? '' : ' & refresh'}`}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {count === 0 && !view.endPhase && (
        <p className="controls-tip">Tip: discard cards that cannot help right now (extra monsters, blocked movement cards, Traps).</p>
      )}
    </div>
  );
}
