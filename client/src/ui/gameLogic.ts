import { DEFS, REWARD_DEFS, TREASURE } from '@mm/game-core';
import type {
  AdventureDef,
  BattleForecast,
  CardInstance,
  GameView,
  PendingView,
  PlayerView,
  RewardKey,
  TreasureDef,
  TreasureView,
} from '@mm/game-core';
import { previewBattleFor } from '@mm/game-core';

/**
 * Pure UI helpers shared by the table, the action dock and the tests.
 * They mirror the engine's legality rules against the sanitized PlayerView.
 */

export type UiMode =
  | { kind: 'idle' }
  | { kind: 'battle' }
  | { kind: 'place'; cardUid: string }
  | { kind: 'discard' };

export function myPlayer(view: GameView): PlayerView | undefined {
  return view.players.find((p) => p.isMe);
}

export function isSpectator(view: GameView): boolean {
  return !view.players.some((p) => p.isMe);
}

export function isMyTurn(view: GameView): boolean {
  if (view.phase !== 'playing' || view.pending !== null) return false;
  const me = myPlayer(view);
  return me !== undefined && view.currentPlayerId === me.id && !me.exited;
}

export function myPending(view: GameView): PendingView | null {
  const me = myPlayer(view);
  if (!me || !view.pending) return null;
  return view.pending.playerId === me.id ? view.pending : null;
}

export function currentActorId(view: GameView): string {
  return view.pending ? view.pending.playerId : view.currentPlayerId;
}

export function playerName(view: GameView, id: string | null | undefined): string {
  if (!id) return '';
  const p = view.players.find((x) => x.id === id);
  return p?.name ?? (id.startsWith('bot-') ? 'Bot' : 'Player');
}

export function playerById(view: GameView, id: string): PlayerView | undefined {
  return view.players.find((p) => p.id === id);
}

// ---------------------------------------------------------------------------
// Card metadata helpers
// ---------------------------------------------------------------------------

export function defOf(defId: string): AdventureDef | undefined {
  return DEFS[defId];
}

export function kindLabel(defId: string): string {
  const d = DEFS[defId];
  if (!d) return 'Card';
  switch (d.kind) {
    case 'labyrinth':
      return `Labyrinth · ${d.distance}`;
    case 'diversion':
      return 'Diversion';
    case 'treasureRoom':
      return 'Small Treasure Room';
    case 'trap':
      return 'Trap';
    case 'cleric':
      return 'Cleric';
    case 'character':
      return d.charClass ?? 'Character';
    case 'monster':
      return d.undead ? 'Monster · Undead' : 'Monster';
  }
}

export function statLine(defId: string): string {
  const d = DEFS[defId];
  if (!d) return '';
  switch (d.kind) {
    case 'character': {
      const bonus = d.bonus ?? 0;
      return `${d.dice}D${bonus > 0 ? `+${bonus}` : ''} · ${d.charClass}`;
    }
    case 'monster':
      return `Fighting strength ${d.power}${d.undead ? ' · Undead' : ''}`;
    case 'labyrinth':
      return `Distance ${d.distance}`;
    case 'treasureRoom':
      return 'Distance 0 · draw a treasure';
    case 'diversion':
      return 'Distance 0 · discard a monster';
    case 'trap':
      return 'Hand hazard';
    case 'cleric':
      return 'Special Character Card';
  }
}

export function treasureValueBadge(def: TreasureDef): string {
  if (def.valueKind === 'fixed') return `${def.value}g`;
  if (def.valueKind === 'table') return '1D: 300g / 100g';
  const minus = def.minus ? ` − ${def.minus}g` : '';
  return `${def.dice}D × ${def.value}g${minus}`;
}

export function rewardLabel(key: RewardKey): string {
  return REWARD_DEFS.find((r) => r.key === key)?.label ?? key;
}

/** Type label for a treasure, shown in the zoom caption. */
export function treasureTypeLabel(def: TreasureDef): string {
  if (def.open) return 'OPEN Treasure';
  if (def.effect?.type === 'classBonus' || def.effect?.type === 'undeadKill') return 'Battle Treasure';
  if (def.valueKind !== 'fixed') return 'Random-value Treasure';
  return 'Treasure';
}

// ---------------------------------------------------------------------------
// Movement / placement / discard legality on a PlayerView
// ---------------------------------------------------------------------------

export interface PlayCheck {
  ok: boolean;
  hint?: string;
}

export function canPlayMoveNow(me: PlayerView, defId: string): PlayCheck {
  const d = DEFS[defId];
  if (!d) return { ok: false, hint: 'Unknown card.' };
  if (me.exited) return { ok: false, hint: 'You have already returned to the surface.' };
  if (d.kind === 'diversion') {
    return me.monster
      ? { ok: true }
      : { ok: false, hint: 'A Diversion only works while a monster is blocking your labyrinth.' };
  }
  if (d.kind === 'labyrinth' || d.kind === 'treasureRoom') {
    if (me.monster) {
      return {
        ok: false,
        hint: `${DEFS[me.monster.defId]?.name ?? 'A monster'} blocks your labyrinth — battle it, play a Diversion, or discard.`,
      };
    }
    return { ok: true };
  }
  return { ok: false, hint: `${d.name} is not a Labyrinth Card.` };
}

/** Rivals that can legally receive a Monster Card right now. */
export function legalMonsterTargets(view: GameView, me: PlayerView): PlayerView[] {
  return view.players.filter(
    (t) => t.id !== me.id && !t.exited && !t.exiting && t.labyrinth.length > 0 && t.monster === null,
  );
}

export function monsterCardsInHand(me: PlayerView): CardInstance[] {
  return me.hand.filter((c) => DEFS[c.defId]?.kind === 'monster');
}

/** Mirror of the engine's hasOtherAction, computed from the view (for the End Phase discard rule). */
export function hasOtherAction(view: GameView, me: PlayerView): boolean {
  if (me.exited) return false;
  const kindOf = (id: string): string | undefined => DEFS[id]?.kind;
  if (!me.monster) {
    if (me.hand.some((c) => ['labyrinth', 'treasureRoom'].includes(kindOf(c.defId) ?? ''))) return true;
  } else {
    if (me.hand.some((c) => kindOf(c.defId) === 'diversion')) return true;
    if (me.hand.some((c) => kindOf(c.defId) === 'character')) return true;
    const mdef = DEFS[me.monster.defId];
    if (mdef?.undead) {
      if (me.hand.some((c) => kindOf(c.defId) === 'cleric')) return true;
      if (me.treasures.some((t) => t.defId !== null && TREASURE[t.defId]?.effect?.type === 'undeadKill')) return true;
    }
  }
  if (me.hand.some((c) => kindOf(c.defId) === 'monster') && legalMonsterTargets(view, me).length > 0) return true;
  return false;
}

export function discardZeroAllowed(view: GameView, me: PlayerView): boolean {
  return !view.endPhase || hasOtherAction(view, me);
}

export function hasUndeadKill(view: GameView, me: PlayerView): boolean {
  void view;
  return me.treasures.some((t) => t.defId !== null && TREASURE[t.defId]?.effect?.type === 'undeadKill');
}

export function undeadKillTreasure(me: PlayerView): TreasureView | undefined {
  return me.treasures.find((t) => t.defId !== null && TREASURE[t.defId]?.effect?.type === 'undeadKill');
}

// ---------------------------------------------------------------------------
// Battle selection & forecast
// ---------------------------------------------------------------------------

/** Whether a hand card can be toggled in battle mode (before considering exclusivity). */
export function battleSelectable(me: PlayerView, card: CardInstance): boolean {
  if (!me.monster) return false;
  const d = DEFS[card.defId];
  if (!d) return false;
  const mdef = DEFS[me.monster.defId];
  if (d.kind === 'character') return true;
  if (d.kind === 'cleric') return !!mdef?.undead;
  return false;
}

/**
 * Applies the battle-mode selection rules when a card is toggled:
 *  - Clerics and Character Cards are never mixed;
 *  - against an Undead, a Cleric fights alone.
 */
export function toggleBattleSelection(me: PlayerView, selected: readonly string[], card: CardInstance): string[] {
  if (!battleSelectable(me, card)) return [...selected];
  if (selected.includes(card.uid)) return selected.filter((u) => u !== card.uid);
  const kind = DEFS[card.defId]?.kind;
  const hasCleric = selected.some((u) => DEFS[me.hand.find((c) => c.uid === u)?.defId ?? '']?.kind === 'cleric');
  if (kind === 'cleric') return [card.uid]; // a Cleric always goes alone
  if (hasCleric) return [card.uid]; // picking a character replaces the Cleric
  return [...selected, card.uid];
}

/** Battle forecast for the viewer's own selection (same math as the engine). */
export function battleForecast(me: PlayerView, selected: readonly string[]): BattleForecast {
  return previewBattleFor(me, selected);
}

/** Win chance as a rounded percentage string. */
export function formatChance(chance: number): string {
  if (chance >= 0.9999) return '100%';
  if (chance <= 0.0001) return '0%';
  const pct = chance * 100;
  return `${pct >= 99.5 ? pct.toFixed(1) : pct.toFixed(0)}%`;
}

// ---------------------------------------------------------------------------
// Misc display helpers
// ---------------------------------------------------------------------------

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function progressPercent(value: number, max: number): number {
  if (max <= 0) return 0;
  return Math.max(0, Math.min(100, (value / max) * 100));
}

/** Sorted score rows (highest total first) with dense ranks (ties share a rank). */
export function rankScores<T extends { total: number }>(rows: readonly T[]): Array<T & { rank: number }> {
  const sorted = [...rows].sort((a, b) => b.total - a.total);
  let lastTotal: number | null = null;
  let lastRank = 0;
  return sorted.map((row, i) => {
    if (row.total !== lastTotal) {
      lastRank = i + 1;
      lastTotal = row.total;
    }
    return { ...row, rank: lastRank };
  });
}

export const CHAT_TIME = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

// ---------------------------------------------------------------------------
// Unified card info (adventure + treasure)
// ---------------------------------------------------------------------------

export interface CardInfo {
  defId: string;
  name: string;
  /** Short type/category line, e.g. "Fighter", "Monster · Undead", "Battle Treasure". */
  category: string;
  /** Stat / value line, e.g. "6D+2 · Fighter", "Fighting strength 25 · Undead", "300g". */
  stat: string;
  text: string;
  kind: 'adventure' | 'treasure';
  copies: number;
  /** Character class or null. */
  charClass: string | null;
  /** Monster power or null. */
  power: number | null;
  undead: boolean;
  open: boolean;
}

export function cardInfo(defId: string): CardInfo | null {
  const a = DEFS[defId];
  if (a) {
    return {
      defId,
      name: a.name,
      category: kindLabel(defId),
      stat: statLine(defId),
      text: a.text,
      kind: 'adventure',
      copies: a.copies,
      charClass: a.charClass ?? null,
      power: a.power ?? null,
      undead: !!a.undead,
      open: false,
    };
  }
  const t = TREASURE[defId];
  if (t) {
    return {
      defId,
      name: t.name,
      category: treasureTypeLabel(t),
      stat: treasureValueBadge(t),
      text: t.text,
      kind: 'treasure',
      copies: t.copies,
      charClass: null,
      power: null,
      undead: false,
      open: !!t.open,
    };
  }
  return null;
}
