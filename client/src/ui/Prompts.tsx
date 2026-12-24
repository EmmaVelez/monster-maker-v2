import { useState } from 'react';
import { TREASURE } from '@mm/game-core';
import type { Action, GameView, PendingView, PlayerView } from '@mm/game-core';
import { CardArt } from './CardArt';
import { Icon } from './Icon';
import { cardInfo, cn, myPending, myPlayer, treasureValueBadge } from './gameLogic';

type TreasurePending = Extract<PendingView, { type: 'treasureDiscard' }>;
type HealPending = Extract<PendingView, { type: 'heal' }>;

/** Renders the modal decision the viewer must resolve (Trap / third treasure / Cleric heal). */
export function Prompts({ view, onAction }: { view: GameView; onAction: (action: Action) => void }) {
  const pending = myPending(view);
  const me = myPlayer(view);
  if (pending === null || me === undefined) return null;
  if (pending.type === 'trap') return <TrapPrompt me={me} handKey={me.hand.map((c) => c.uid).join(',')} onAction={onAction} />;
  if (pending.type === 'treasureDiscard') return <TreasureDiscardPrompt pending={pending} onAction={onAction} />;
  if (pending.type === 'heal') return <HealPrompt pending={pending} onAction={onAction} />;
  return null;
}

// ---------------------------------------------------------------------------
// Trap: keep exactly one card
// ---------------------------------------------------------------------------

function TrapPrompt({
  me,
  handKey,
  onAction,
}: {
  me: PlayerView;
  handKey: string;
  onAction: (action: Action) => void;
}) {
  const [keep, setKeep] = useState<string | null>(null);
  // A new Trap prompt replaces the old selection.
  const [lastKey, setLastKey] = useState(handKey);
  if (lastKey !== handKey) {
    setLastKey(handKey);
    setKeep(null);
  }
  const chosen = me.hand.find((c) => c.uid === keep);
  const chosenInfo = chosen !== undefined ? cardInfo(chosen.defId) : null;

  return (
    <div className="overlay prompt-overlay" role="dialog" aria-modal="true" aria-label="Trap">
      <div className="prompt-card prompt-trap">
        <header className="prompt-head">
          <span className="prompt-icon" aria-hidden="true">
            <Icon name="trap" size={26} />
          </span>
          <div>
            <h2>Trap!</h2>
            <p>
              You drew a Trap while refreshing your hand. <b>Keep ONE card</b> — every other card, including the Trap,
              is discarded. Your next turn starts with only that card.
            </p>
          </div>
        </header>
        <div className="prompt-hand">
          {me.hand.map((c) => {
            const info = cardInfo(c.defId);
            return (
              <div key={c.uid} className="prompt-pick">
                <CardArt
                  defId={c.defId}
                  size="prompt"
                  selected={keep === c.uid}
                  onClick={() => setKeep(c.uid)}
                  glow={keep === c.uid ? 'gold' : null}
                />
                <span className="prompt-pick-name">{info?.name ?? c.defId}</span>
                <span className="prompt-pick-stat">{info?.stat}</span>
              </div>
            );
          })}
        </div>
        <footer className="prompt-foot">
          <span className="prompt-hint">
            {chosenInfo !== null
              ? `Keep ${chosenInfo.name} and discard the other ${me.hand.length - 1} card${me.hand.length - 1 === 1 ? '' : 's'}.`
              : 'Click a card to choose what to keep.'}
          </span>
          <button
            type="button"
            className="btn btn--primary btn--large"
            disabled={keep === null}
            onClick={() => {
              if (keep !== null) onAction({ type: 'resolveTrap', keepUid: keep });
            }}
          >
            Keep this card
          </button>
        </footer>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Third treasure: discard one non-OPEN treasure
// ---------------------------------------------------------------------------

function TreasureDiscardPrompt({ pending, onAction }: { pending: TreasurePending; onAction: (action: Action) => void }) {
  const options = pending.options ?? [];
  const [choice, setChoice] = useState<string | null>(null);
  const chosen = options.find((o) => o.uid === choice);
  const chosenDef = chosen !== undefined ? TREASURE[chosen.defId] : undefined;

  return (
    <div className="overlay prompt-overlay" role="dialog" aria-modal="true" aria-label="Third treasure">
      <div className="prompt-card prompt-treasure">
        <header className="prompt-head">
          <span className="prompt-icon" aria-hidden="true">
            <Icon name="chest" size={26} />
          </span>
          <div>
            <h2>Third treasure!</h2>
            <p>
              You can keep only <b>2 Treasure Cards</b>. Choose one <b>non-OPEN</b> treasure to discard — OPEN treasures
              can never be discarded, so the newly drawn treasure has to stay if it is OPEN.
            </p>
          </div>
        </header>
        <div className="prompt-hand prompt-hand-wide">
          {options.map((o) => {
            const def = TREASURE[o.defId];
            return (
              <div key={o.uid} className={cn('prompt-pick', o.isDrawn && 'is-drawn', o.open && 'is-open')}>
                <CardArt
                  defId={o.defId}
                  size="prompt"
                  selected={choice === o.uid}
                  disabled={!o.canDiscard}
                  onClick={() => {
                    if (o.canDiscard) setChoice(o.uid);
                  }}
                  glow={choice === o.uid ? 'red' : null}
                  corner={o.isDrawn ? 'NEW' : undefined}
                />
                <span className="prompt-pick-name">{def?.name ?? o.defId}</span>
                <span className="prompt-pick-stat">
                  {def !== undefined ? treasureValueBadge(def) : ''}
                  {o.open ? ' · OPEN' : ''}
                </span>
                {!o.canDiscard && (
                  <span className="prompt-lock">
                    <Icon name="lock" size={11} /> OPEN — cannot discard
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <footer className="prompt-foot">
          <span className="prompt-hint">
            {chosenDef !== undefined
              ? `Discard ${chosenDef.name} and keep the other two.`
              : 'Choose which treasure to discard.'}
          </span>
          <button
            type="button"
            className="btn btn--primary btn--large"
            disabled={chosen === undefined || !chosen.canDiscard}
            onClick={() => {
              if (chosen !== undefined) onAction({ type: 'resolveTreasureDiscard', discardUid: chosen.uid });
            }}
          >
            Discard chosen treasure
          </button>
        </footer>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cleric healing
// ---------------------------------------------------------------------------

function HealPrompt({ pending, onAction }: { pending: HealPending; onAction: (action: Action) => void }) {
  const used = pending.used ?? [];
  const clerics = pending.clerics ?? [];
  const [returnUid, setReturnUid] = useState<string | null>(used.length === 1 ? used[0]!.uid : null);
  const [clericUid, setClericUid] = useState<string | null>(clerics[0]?.uid ?? null);
  const returnInfo = returnUid !== null ? cardInfo(used.find((u) => u.uid === returnUid)?.defId ?? '') : null;
  const ready = returnUid !== null && clericUid !== null;

  return (
    <div className="overlay prompt-overlay" role="dialog" aria-modal="true" aria-label="Cleric healing">
      <div className="prompt-card prompt-heal">
        <header className="prompt-head">
          <span className="prompt-icon" aria-hidden="true">
            <Icon name="heal" size={25} />
          </span>
          <div>
            <h2>Cleric's healing</h2>
            <p>
              Immediately after a battle you may discard a <b>Cleric</b> still in your hand to return one Character Card
              used in that battle to your hand — before you refresh.
            </p>
          </div>
        </header>
        <div className="prompt-section">
          <h3 className="prompt-sub">1 · Cleric to discard</h3>
          <div className="prompt-clerics">
            {clerics.map((c) => (
              <button
                key={c.uid}
                type="button"
                className={cn('prompt-cleric', clericUid === c.uid && 'is-selected')}
                onClick={() => setClericUid(c.uid)}
                aria-pressed={clericUid === c.uid}
              >
                <CardArt defId={c.defId} size="sm" zoom={false} />
                <span>
                  {clericUid === c.uid ? (
                    <>
                      <Icon name="check" size={13} /> Spending this Cleric
                    </>
                  ) : (
                    'Use this Cleric'
                  )}
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="prompt-section">
          <h3 className="prompt-sub">2 · Character Card to return to your hand</h3>
          <div className="prompt-hand prompt-hand-wide">
            {used.map((u) => {
              const info = cardInfo(u.defId);
              return (
                <div key={u.uid} className="prompt-pick">
                  <CardArt
                    defId={u.defId}
                    size="md"
                    selected={returnUid === u.uid}
                    onClick={() => setReturnUid(u.uid)}
                    glow={returnUid === u.uid ? 'gold' : null}
                  />
                  <span className="prompt-pick-name">{info?.name ?? u.defId}</span>
                  <span className="prompt-pick-stat">{info?.stat}</span>
                </div>
              );
            })}
          </div>
        </div>
        <footer className="prompt-foot">
          <span className="prompt-hint">The Cleric goes to the discard pile; the returned card comes back before you refresh to 5.</span>
          <div className="prompt-foot-buttons">
            <button type="button" className="btn" onClick={() => onAction({ type: 'resolveHeal', heal: false })}>
              Decline
            </button>
            <button
              type="button"
              className="btn btn--primary btn--large"
              disabled={!ready}
              onClick={() => {
                if (returnUid !== null && clericUid !== null) {
                  onAction({ type: 'resolveHeal', heal: true, returnUid, clericUid });
                }
              }}
            >
              {returnInfo !== null ? `Discard Cleric · return ${returnInfo.name}` : 'Return chosen Character'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
