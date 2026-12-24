import {
  ADVENTURE_DEFS,
  ALL_REWARD_KEYS,
  DEFS,
  TREASURE,
  TREASURE_DEFS,
  adventureDeckIds,
  rewardDef,
  thresholdFor,
  treasureDeckIds,
} from './data/cards';
import { rand, randomSeed, shuffleInPlace } from './rng';
import {
  EXIT_BONUS_GOLD,
  HAND_SIZE,
  MAX_LOG_ENTRIES,
  MAX_PLAYERS,
  MAX_TREASURES,
  MIN_PLAYERS,
  REWARD_GOLD,
} from './types';
import type {
  Action,
  AdventureDef,
  CardInstance,
  CharacterBattleLine,
  CharClass,
  GameEvent,
  GameState,
  GameView,
  LogKind,
  MonsterInPlay,
  PendingTreasureOption,
  PendingView,
  PlayerState,
  PlayerStats,
  PlayerView,
  RewardKey,
  RewardLine,
  ScoreRow,
  TreasureDef,
  TreasureInstance,
  TreasureScoreLine,
  TreasureView,
} from './types';

/** Thrown for any illegal action; the message is safe to show to the player. */
export class GameError extends Error {}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const clone = <T>(value: T): T => structuredClone(value);

function nextUid(s: GameState): string {
  s.uidCounter += 1;
  return `c${s.uidCounter}`;
}

function rollDie(s: GameState): number {
  return 1 + Math.floor(rand(s) * 6);
}

function defOf(card: CardInstance): AdventureDef {
  const def = DEFS[card.defId];
  if (!def) throw new GameError(`Unknown adventure card: ${card.defId}`);
  return def;
}

function treasureOf(t: TreasureInstance): TreasureDef {
  const def = TREASURE[t.defId];
  if (!def) throw new GameError(`Unknown treasure card: ${t.defId}`);
  return def;
}

function addLog(s: GameState, kind: LogKind, text: string, playerId?: string): void {
  s.logSeq += 1;
  s.log.push({ seq: s.logSeq, turn: s.turn, kind, text, ...(playerId !== undefined ? { playerId } : {}) });
  if (s.log.length > MAX_LOG_ENTRIES) s.log.splice(0, s.log.length - MAX_LOG_ENTRIES);
}

export function playerById(s: GameState, id: string): PlayerState | undefined {
  return s.players.find((p) => p.id === id);
}

/** Validates / de-dupes / orders a list of reward keys. */
export function normalizeRewardKeys(keys: readonly RewardKey[] | undefined): RewardKey[] {
  if (!keys || keys.length === 0) return [];
  const wanted = new Set(keys);
  return ALL_REWARD_KEYS.filter((k) => wanted.has(k));
}

/** Anything that owns treasures: a full PlayerState or a sanitized PlayerView. */
export interface TreasureHolder {
  treasures: readonly { defId: string | null }[];
}

/** Sum of return-distance modifiers from a player's treasures (+10 / +20). */
export function returnDistanceModifier(p: TreasureHolder): number {
  return p.treasures.reduce((sum, t) => {
    const e = t.defId !== null ? TREASURE[t.defId]?.effect : undefined;
    return e?.type === 'returnDistance' ? sum + e.amount : sum;
  }, 0);
}

/** Sum of monster-power reductions granted by a player's treasures (Princess: 2). */
export function monsterPowerModifier(p: TreasureHolder): number {
  return p.treasures.reduce((sum, t) => {
    const e = t.defId !== null ? TREASURE[t.defId]?.effect : undefined;
    return e?.type === 'monsterPower' ? sum + e.amount : sum;
  }, 0);
}

/**
 * The exit distance a player must reach for a safe return:
 * the full entry distance plus any "heavy treasure" return-distance modifiers.
 * (Rulebook p21: Enter 100(+10) with an 80 exit is 30 short → 300g penalty.)
 */
export function returnTarget(p: PlayerState): number {
  return p.entryDist + returnDistanceModifier(p);
}

/** True when the player owns an undead-kill treasure (Holy Grail, Ancient Amulet, Holy Grail…). */
export function hasUndeadKillTreasure(p: TreasureHolder): boolean {
  return p.treasures.some((t) => t.defId !== null && TREASURE[t.defId]?.effect?.type === 'undeadKill');
}

function findUndeadKillTreasure(p: PlayerState): TreasureInstance | undefined {
  return p.treasures.find((t) => treasureOf(t).effect?.type === 'undeadKill');
}

export function hasThiefInHand(p: PlayerState): boolean {
  return p.hand.some((c) => DEFS[c.defId]?.charClass === 'Thief');
}

/** Rivals that can legally receive a Monster Card from player `p` right now. */
export function legalMonsterTargets(s: GameState, p: PlayerState): PlayerState[] {
  return s.players.filter(
    (t) => t.id !== p.id && !t.exited && !t.exiting && t.labyrinth.length > 0 && t.monster === null,
  );
}

/**
 * True when the player has at least one of the other three actions available
 * (move, place a monster, battle). Used for the End Phase "must discard at
 * least 1 card when no other action is possible" rule.
 */
export function hasOtherAction(s: GameState, p: PlayerState): boolean {
  if (p.exited) return false; // players who returned safely are out of the game
  const monster = p.monster;
  if (!monster) {
    if (p.hand.some((c) => ['labyrinth', 'treasureRoom'].includes(defOf(c).kind))) return true;
  } else {
    if (p.hand.some((c) => defOf(c).kind === 'diversion')) return true;
    if (p.hand.some((c) => defOf(c).kind === 'character')) return true;
    const mdef = DEFS[monster.defId]!;
    if (mdef.undead) {
      if (p.hand.some((c) => defOf(c).kind === 'cleric')) return true;
      if (hasUndeadKillTreasure(p)) return true;
    }
  }
  if (p.hand.some((c) => defOf(c).kind === 'monster') && legalMonsterTargets(s, p).length > 0) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Deck / treasure / dice helpers
// ---------------------------------------------------------------------------

function reshuffleAdventure(s: GameState): boolean {
  if (s.discard.length === 0) return false;
  s.deck = shuffleInPlace(s.discard.map((c) => c.defId), s);
  s.discard = [];
  addLog(s, 'system', 'The Adventure deck ran out — the discard pile is shuffled into a new draw pile.');
  return true;
}

function drawAdventure(s: GameState, n: number): CardInstance[] {
  const drawn: CardInstance[] = [];
  for (let i = 0; i < n; i++) {
    if (s.deck.length === 0 && !reshuffleAdventure(s)) break;
    const defId = s.deck.pop()!;
    drawn.push({ uid: nextUid(s), defId });
  }
  return drawn;
}

/** Re-draw replacement cards for any Trap dealt during setup and shuffle those Traps back in. */
function resolveSetupTraps(s: GameState, p: PlayerState): void {
  for (let guard = 0; guard < 60; guard++) {
    const traps = p.hand.filter((c) => defOf(c).kind === 'trap');
    if (traps.length === 0) break;
    p.hand = p.hand.filter((c) => !traps.includes(c));
    // Setup Traps are replaced before play starts, so they do not count toward
    // the in-game "Most traps drawn" reward — only s.setupTraps records them.
    s.setupTraps += traps.length;
    addLog(
      s,
      'trap',
      `${p.name} is dealt ${traps.length} Trap${traps.length > 1 ? 's' : ''} — revealed, discarded, replaced, and shuffled back into the Adventure deck.`,
      p.id,
    );
    p.hand.push(...drawAdventure(s, traps.length));
    s.deck.push(...traps.map((c) => c.defId));
    shuffleInPlace(s.deck, s);
  }
}

/**
 * Draw one Treasure Card for `p` (rulebook p16):
 *  - with both treasures OPEN nothing can be drawn;
 *  - fewer than 2 treasures → added to the collection;
 *  - a third treasure → pending `treasureDiscard` (one non-OPEN treasure must go).
 */
function drawTreasure(s: GameState, p: PlayerState): void {
  if (p.treasures.length >= MAX_TREASURES && p.treasures.every((t) => treasureOf(t).open)) {
    addLog(s, 'treasure', `${p.name} cannot draw a treasure — both treasures are OPEN.`, p.id);
    return;
  }
  if (s.treasureDeck.length === 0) {
    if (s.treasureDiscard.length === 0) {
      addLog(s, 'system', 'There are no Treasure Cards left to draw.');
      return;
    }
    s.treasureDeck = shuffleInPlace(s.treasureDiscard.map((t) => t.defId), s);
    s.treasureDiscard = [];
    addLog(s, 'system', 'The Treasure deck is rebuilt from the treasure discard pile.');
  }
  const defId = s.treasureDeck.pop()!;
  const def = TREASURE[defId]!;
  const drawn: TreasureInstance = { uid: nextUid(s), defId, revealed: !!def.open };
  if (p.treasures.length < MAX_TREASURES) {
    p.treasures.push(drawn);
    if (def.open) addLog(s, 'treasure', `${p.name} draws ${def.name} — OPEN, revealed to everyone.`, p.id);
    else addLog(s, 'treasure', `${p.name} draws a treasure card and keeps it face down.`, p.id);
    return;
  }
  s.pending = { type: 'treasureDiscard', playerId: p.id, drawn };
  addLog(s, 'treasure', `${p.name} draws a third treasure and must discard one non-OPEN treasure to stay at 2.`, p.id);
}

/**
 * Refresh the hand up to 5 cards (rulebook p13), drawing all at once. If any
 * Trap was drawn, either a Thief in hand ignores it (Traps discarded) or a
 * pending `trap` decision keeps only 1 card.
 */
function refreshHand(s: GameState, p: PlayerState, ev: GameEvent[]): void {
  const need = HAND_SIZE - p.hand.length;
  if (need <= 0) return;
  const drawn = drawAdventure(s, need);
  p.hand.push(...drawn);
  const traps = drawn.filter((c) => defOf(c).kind === 'trap');
  if (traps.length === 0) return;
  p.stats.trapsDrawn += traps.length;
  const trapDefIds = traps.map((c) => c.defId);
  if (hasThiefInHand(p)) {
    const trapUids = new Set(traps.map((c) => c.uid));
    p.hand = p.hand.filter((c) => !trapUids.has(c.uid));
    s.discard.push(...traps);
    addLog(
      s,
      'trap',
      `${p.name} draws ${traps.length} Trap${traps.length > 1 ? 's' : ''}, but a Thief in hand ignores the effect — the Trap${traps.length > 1 ? 's are' : ' is'} discarded.`,
      p.id,
    );
    ev.push({ kind: 'trap', playerId: p.id, trapsDrawn: traps.length, trapDefIds, negatedByThief: true });
    return;
  }
  s.pending = { type: 'trap', playerId: p.id };
  addLog(
    s,
    'trap',
    `${p.name} draws ${traps.length} Trap${traps.length > 1 ? 's' : ''} while refreshing — keep only 1 card and discard the rest!`,
    p.id,
  );
  ev.push({ kind: 'trap', playerId: p.id, trapsDrawn: traps.length, trapDefIds, negatedByThief: false });
}

// ---------------------------------------------------------------------------
// Turn flow
// ---------------------------------------------------------------------------

/**
 * Ends the current player's action: starts the End Phase if they were the
 * first to exit, refreshes the hand (unless the End Phase has begun), and
 * passes the turn (unless a Trap decision paused it).
 */
function afterAction(s: GameState, p: PlayerState, ev: GameEvent[]): void {
  if (p.exited && !s.endPhase) {
    s.endPhase = true;
    s.firstExiter = p.id;
    p.exitBonus = true;
    addLog(
      s,
      'end',
      `${p.name} is the first to return to the surface and claims the Exit Bonus tile (+${EXIT_BONUS_GOLD}g)! The End Phase begins — no more hand refreshes.`,
      p.id,
    );
  }
  if (!s.endPhase) {
    refreshHand(s, p, ev);
    if (s.pending) return; // Trap decision pauses the turn until resolved.
  }
  advanceTurn(s);
}

/**
 * Pass the turn to the next player who can act.
 *  - Exited players are skipped.
 *  - In the End Phase a player with no cards in hand has no possible action and is skipped.
 *  - The game ends when everyone has exited, or nobody left can act.
 */
function advanceTurn(s: GameState): void {
  if (s.phase === 'finished') return;
  const nonExited = s.players.filter((p) => !p.exited);
  if (nonExited.length === 0) {
    finishGame(s);
    return;
  }
  const drawsPossible = s.deck.length > 0 || s.discard.length > 0;
  const canEverAct = (p: PlayerState): boolean => p.hand.length > 0 || (!s.endPhase && drawsPossible);
  if (nonExited.every((p) => !canEverAct(p))) {
    finishGame(s);
    return;
  }
  let next = s.current;
  for (let i = 0; i < s.players.length; i++) {
    next = (next + 1) % s.players.length;
    const cand = s.players[next]!;
    if (cand.exited) continue;
    if (cand.hand.length === 0 && (s.endPhase || !drawsPossible)) continue;
    s.current = next;
    s.turn += 1;
    return;
  }
  finishGame(s);
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export interface NewPlayer {
  id: string;
  name: string;
  isBot?: boolean;
}

export interface CreateGameOptions {
  /** Seed for the deterministic RNG; omitted → fresh random seed. */
  seed?: number;
  /** Optional short game: chest at 80 for 2–4 players (5/6 players are always 80/70). */
  shortGame?: boolean;
  /** Optional reward categories (+100g, sole leader only). */
  rewardKeys?: readonly RewardKey[];
}

export function createGame(players: readonly NewPlayer[], opts: CreateGameOptions = {}): GameState {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new GameError(`Monster Maker is played by ${MIN_PLAYERS}–${MAX_PLAYERS} players.`);
  }
  if (new Set(players.map((p) => p.id)).size !== players.length) {
    throw new GameError('Player ids must be unique.');
  }
  if (players.some((p) => !p.id || !p.name.trim())) {
    throw new GameError('Every player needs an id and a name.');
  }
  const seed = (opts.seed ?? randomSeed()) >>> 0;
  const shortGame = !!opts.shortGame;
  const s: GameState = {
    gameId: `game-${seed.toString(36)}`,
    rngState: seed,
    players: players.map((p) => ({
      id: p.id,
      name: p.name.trim().slice(0, 24),
      isBot: !!p.isBot,
      hand: [],
      labyrinth: [],
      monster: null,
      entryDist: 0,
      exitDist: 0,
      exiting: false,
      exited: false,
      treasures: [],
      exitBonus: false,
      stats: { monstersDefeated: 0, monstersPlaced: 0, labyrinthCards: 0, trapsDrawn: 0, treasuresDiscarded: 0 },
    })),
    current: 0,
    turn: 1,
    deck: [],
    discard: [],
    treasureDeck: [],
    treasureDiscard: [],
    phase: 'playing',
    endPhase: false,
    firstExiter: null,
    threshold: thresholdFor(players.length, shortGame),
    shortGame,
    rewardKeys: normalizeRewardKeys(opts.rewardKeys),
    pending: null,
    log: [],
    logSeq: 0,
    actionSeq: 0,
    lastAction: null,
    scores: null,
    uidCounter: 0,
    setupTraps: 0,
  };

  s.deck = shuffleInPlace(adventureDeckIds(), s);
  s.treasureDeck = shuffleInPlace(treasureDeckIds(), s);

  addLog(
    s,
    'system',
    `A new expedition sets out with ${players.length} adventurers. Treasure chest distance: ${s.threshold}. ${s.players[0]!.name} goes first.`,
    s.players[0]!.id,
  );
  for (const p of s.players) {
    p.hand = drawAdventure(s, HAND_SIZE);
    resolveSetupTraps(s, p);
    addLog(s, 'system', `${p.name} is dealt ${HAND_SIZE} Adventure Cards.`, p.id);
  }
  return s;
}

// ---------------------------------------------------------------------------
// Action 1 — Labyrinth movement
// ---------------------------------------------------------------------------

function doMove(s: GameState, p: PlayerState, cardUid: string, ev: GameEvent[]): void {
  const idx = p.hand.findIndex((c) => c.uid === cardUid);
  if (idx < 0) throw new GameError('That card is not in your hand.');
  const card = p.hand[idx]!;
  const def = defOf(card);

  if (def.kind === 'diversion') {
    if (!p.monster) throw new GameError('A Diversion can only be played while a monster is blocking your labyrinth.');
    p.hand.splice(idx, 1);
    p.labyrinth.push(card);
    p.stats.labyrinthCards += 1;
    const monster = p.monster;
    p.monster = null;
    s.discard.push({ uid: monster.uid, defId: monster.defId });
    addLog(s, 'move', `${p.name} plays a Diversion (Alternate Path) and slips past ${DEFS[monster.defId]!.name} without fighting.`, p.id);
    ev.push({
      kind: 'move',
      playerId: p.id,
      defId: card.defId,
      mode: 'diversion',
      entryDist: p.entryDist,
      exitDist: p.exitDist,
      threshold: s.threshold,
      reachedChest: p.exiting,
      exitedSafe: false,
      firstExit: false,
      discardedMonsterDefId: monster.defId,
    });
    afterAction(s, p, ev);
    return;
  }

  if (def.kind !== 'labyrinth' && def.kind !== 'treasureRoom') {
    throw new GameError(`${def.name} is not a Labyrinth Card.`);
  }
  if (p.monster) {
    throw new GameError(`${DEFS[p.monster.defId]!.name} blocks your labyrinth — battle it, play a Diversion, or discard.`);
  }
  p.hand.splice(idx, 1);
  p.labyrinth.push(card);
  p.stats.labyrinthCards += 1;

  if (def.kind === 'treasureRoom') {
    addLog(s, 'move', `${p.name} plays a Small Treasure Room (distance 0).`, p.id);
    drawTreasure(s, p);
    ev.push({
      kind: 'move',
      playerId: p.id,
      defId: card.defId,
      mode: 'treasureRoom',
      entryDist: p.entryDist,
      exitDist: p.exitDist,
      threshold: s.threshold,
      reachedChest: p.exiting,
      exitedSafe: false,
      firstExit: false,
    });
    if (s.pending) return; // third-treasure decision pauses the turn
    afterAction(s, p, ev);
    return;
  }

  const dist = def.distance ?? 0;

  if (!p.exiting) {
    p.entryDist += dist;
    if (p.entryDist >= s.threshold) {
      p.exiting = true;
      addLog(
        s,
        'move',
        `${p.name} advances ${dist} to ${p.entryDist} — reaches ${p.entryDist > s.threshold ? `${p.entryDist - s.threshold} past ` : ''}the treasure chest and turns for home! (Return target: ${returnTarget(p)}.)`,
        p.id,
      );
      drawTreasure(s, p);
      ev.push({
        kind: 'move',
        playerId: p.id,
        defId: card.defId,
        mode: 'enter',
        entryDist: p.entryDist,
        exitDist: p.exitDist,
        threshold: s.threshold,
        reachedChest: true,
        exitedSafe: false,
        firstExit: false,
      });
      if (s.pending) return; // third-treasure decision pauses the turn
      afterAction(s, p, ev);
      return;
    }
    addLog(s, 'move', `${p.name} advances ${dist} into the labyrinth (entry ${p.entryDist}/${s.threshold}).`, p.id);
    ev.push({
      kind: 'move',
      playerId: p.id,
      defId: card.defId,
      mode: 'enter',
      entryDist: p.entryDist,
      exitDist: p.exitDist,
      threshold: s.threshold,
      reachedChest: false,
      exitedSafe: false,
      firstExit: false,
    });
    afterAction(s, p, ev);
    return;
  }

  // Already on the way out.
  p.exitDist += dist;
  const target = returnTarget(p);
  const mod = returnDistanceModifier(p);
  const heavy = mod > 0 ? ` incl. +${mod} heavy treasure${mod > 1 ? 's' : ''}` : '';
  if (p.exitDist >= target) {
    p.exited = true;
    addLog(s, 'move', `${p.name} advances ${dist} toward the surface (exit ${p.exitDist}/${target}${heavy}) and returns safely!`, p.id);
    ev.push({
      kind: 'move',
      playerId: p.id,
      defId: card.defId,
      mode: 'exit',
      entryDist: p.entryDist,
      exitDist: p.exitDist,
      threshold: s.threshold,
      reachedChest: true,
      exitedSafe: true,
      firstExit: !s.endPhase,
    });
    afterAction(s, p, ev);
    return;
  }
  addLog(s, 'move', `${p.name} advances ${dist} toward the surface (exit ${p.exitDist}/${target}${heavy}).`, p.id);
  ev.push({
    kind: 'move',
    playerId: p.id,
    defId: card.defId,
    mode: 'exit',
    entryDist: p.entryDist,
    exitDist: p.exitDist,
    threshold: s.threshold,
    reachedChest: true,
    exitedSafe: false,
    firstExit: false,
  });
  afterAction(s, p, ev);
}

// ---------------------------------------------------------------------------
// Action 2 — Place a monster
// ---------------------------------------------------------------------------

function doPlaceMonster(s: GameState, p: PlayerState, cardUid: string, targetId: string, ev: GameEvent[]): void {
  const idx = p.hand.findIndex((c) => c.uid === cardUid);
  if (idx < 0) throw new GameError('That card is not in your hand.');
  const card = p.hand[idx]!;
  const def = defOf(card);
  if (def.kind !== 'monster') throw new GameError('Only a Monster Card can be placed in a rival’s labyrinth.');
  const target = s.players.find((x) => x.id === targetId);
  if (!target) throw new GameError('That player is not in this game.');
  if (target.id === p.id) throw new GameError('You cannot place a monster in your own labyrinth.');
  if (target.exited) throw new GameError(`${target.name} has already returned to the surface.`);
  if (target.exiting) throw new GameError(`${target.name} is already on the way out — monsters cannot be placed on returning players.`);
  if (target.labyrinth.length === 0) throw new GameError(`${target.name} has not played a Labyrinth Card yet.`);
  if (target.monster) throw new GameError(`${target.name} already has a monster in their labyrinth.`);

  p.hand.splice(idx, 1);
  target.monster = { uid: card.uid, defId: card.defId, placedBy: p.id };
  p.stats.monstersPlaced += 1;
  addLog(
    s,
    'monster',
    `${p.name} places ${def.name} (strength ${def.power}${def.undead ? ', Undead' : ''}) in ${target.name}’s labyrinth!`,
    p.id,
  );
  ev.push({ kind: 'placeMonster', playerId: p.id, targetId: target.id, monsterDefId: card.defId });
  afterAction(s, p, ev);
}

// ---------------------------------------------------------------------------
// Action 3 — Battle a monster (forecast + resolution)
// ---------------------------------------------------------------------------

/** A treasure plus the stats needed to preview/apply its battle bonus (works on state or view data). */
export interface TreasureLike {
  uid: string;
  defId: string | null;
}

export interface ClassBonusAssignment {
  defId: string;
  uid: string;
  targetUid: string;
  amount: number;
}

/**
 * Assign class-bonus treasures to the selected characters (rulebook p17):
 *  - each Treasure Card can only be used by ONE Character Card;
 *  - different treasures stack (even on the same character);
 *  - a treasure only applies if a participating character has a listed class.
 * To maximise the battle value, every treasure that matches at least one
 * selected character is used, assigned to the first matching character.
 */
export function assignClassBonusTreasures(
  p: { treasures: readonly TreasureLike[] },
  characters: readonly CardInstance[],
): ClassBonusAssignment[] {
  const usable = p.treasures
    .filter((t): t is { uid: string; defId: string } => t.defId !== null && TREASURE[t.defId]?.effect?.type === 'classBonus')
    .slice()
    .sort((a, b) => {
      const ea = TREASURE[a.defId]!.effect as { amount: number };
      const eb = TREASURE[b.defId]!.effect as { amount: number };
      return eb.amount - ea.amount || a.defId.localeCompare(b.defId);
    });
  const out: ClassBonusAssignment[] = [];
  for (const t of usable) {
    const e = TREASURE[t.defId]!.effect as { type: 'classBonus'; classes: readonly CharClass[]; amount: number };
    const target = characters.find((c) => {
      const cls = DEFS[c.defId]?.charClass;
      return cls !== undefined && e.classes.includes(cls);
    });
    if (target) {
      out.push({ defId: t.defId, uid: t.uid, targetUid: target.uid, amount: e.amount });
    }
  }
  return out;
}

/** Probability distribution of the sum of `count` six-sided dice (floats, sums to 1). */
export function diceSumDistribution(count: number): number[] {
  let dist = [1];
  for (let i = 0; i < count; i++) {
    const next = new Array<number>(dist.length + 6).fill(0);
    for (let sum = 0; sum < dist.length; sum++) {
      const p = dist[sum]! / 6;
      if (p === 0) continue;
      for (let d = 1; d <= 6; d++) next[sum + d] = (next[sum + d] ?? 0) + p;
    }
    dist = next;
  }
  return dist;
}

export interface BattleForecastLine {
  uid: string;
  defId: string;
  dice: number;
  bonus: number;
  treasureBonus: number;
}

export interface BattleForecast {
  /** 'dice' = roll for selected characters, 'cleric' = banish an Undead with one Cleric, 'treasure' = banish an Undead with an undead-kill treasure. */
  kind: 'dice' | 'cleric' | 'treasure' | 'invalid';
  /** Set when kind === 'invalid'. */
  error?: string;
  lines: BattleForecastLine[];
  treasureBonuses: { uid: string; defId: string; targetUid: string; amount: number }[];
  dice: number;
  /** Sum of printed +y bonuses and matching treasure bonuses. */
  flatBonus: number;
  minTotal: number;
  maxTotal: number;
  expectedTotal: number;
  monsterPower: number;
  monsterPenalty: number;
  effectivePower: number;
  /** Exact probability that the dice battle wins (1 for cleric/treasure). */
  winChance: number;
}

/** The player-shaped data a battle forecast needs — a PlayerState or a sanitized PlayerView. */
export interface BattleActor {
  id: string;
  hand: readonly CardInstance[];
  monster: MonsterInPlay | null;
  treasures: readonly TreasureLike[];
}

/**
 * Pure battle forecast for the UI and the bot, computed directly from
 * view-safe data (own hand, monster and treasures). Never throws: an illegal
 * selection comes back as `{ kind: 'invalid', error }`.
 */
export function previewBattleFor(actor: BattleActor, cardUids: readonly string[]): BattleForecast {
  const p = actor;
  const base = {
    lines: [] as BattleForecastLine[],
    treasureBonuses: [] as { uid: string; defId: string; targetUid: string; amount: number }[],
    dice: 0,
    flatBonus: 0,
    minTotal: 0,
    maxTotal: 0,
    expectedTotal: 0,
    monsterPower: 0,
    monsterPenalty: 0,
    effectivePower: 0,
    winChance: 0,
  };
  if (!p.monster) return { ...base, kind: 'invalid', error: 'No monster is blocking your labyrinth.' };
  const mdef = DEFS[p.monster.defId]!;
  const penalty = monsterPowerModifier(p);
  const monsterPower = mdef.power ?? 0;
  const effectivePower = Math.max(0, monsterPower - penalty);
  const undead = !!mdef.undead;

  const unique = [...new Set(cardUids)];
  const selected: CardInstance[] = [];
  for (const uid of unique) {
    const card = p.hand.find((c) => c.uid === uid);
    if (!card) return { ...base, kind: 'invalid', error: 'That card is not in your hand.', monsterPower, monsterPenalty: penalty, effectivePower };
    selected.push(card);
  }
  const withPower = { monsterPower, monsterPenalty: penalty, effectivePower };

  // --- Undead specials ------------------------------------------------------
  if (undead) {
    const clerics = selected.filter((c) => defOf(c).kind === 'cleric');
    if (selected.length === 0) {
      if (hasUndeadKillTreasure(p)) {
        return { ...base, ...withPower, kind: 'treasure', winChance: 1 };
      }
      return { ...base, ...withPower, kind: 'invalid', error: 'Select at least one Character Card to battle (or a Cleric / undead-kill treasure to banish the Undead).' };
    }
    if (clerics.length > 0) {
      if (selected.length !== 1) {
        return { ...base, ...withPower, kind: 'invalid', error: 'A Cleric banishes an Undead on its own — send the Cleric alone.' };
      }
      return {
        ...base,
        ...withPower,
        kind: 'cleric',
        lines: [{ uid: clerics[0]!.uid, defId: clerics[0]!.defId, dice: 0, bonus: 0, treasureBonus: 0 }],
        winChance: 1,
      };
    }
  }

  // --- Dice battle ----------------------------------------------------------
  if (selected.some((c) => defOf(c).kind === 'cleric')) {
    return { ...base, ...withPower, kind: 'invalid', error: 'A Cleric can only be used against an Undead monster.' };
  }
  const nonCharacters = selected.filter((c) => defOf(c).kind !== 'character');
  if (nonCharacters.length > 0) {
    return { ...base, ...withPower, kind: 'invalid', error: 'Only Character Cards can fight in a dice battle.' };
  }
  if (selected.length === 0) {
    return { ...base, ...withPower, kind: 'invalid', error: 'Select at least one Character Card to battle.' };
  }

  const bonuses = assignClassBonusTreasures(p, selected);
  const bonusByUid = new Map<string, number>();
  for (const b of bonuses) bonusByUid.set(b.targetUid, (bonusByUid.get(b.targetUid) ?? 0) + b.amount);
  const lines: BattleForecastLine[] = [];
  let dice = 0;
  let flatBonus = 0;
  for (const c of selected) {
    const d = defOf(c);
    const tb = bonusByUid.get(c.uid) ?? 0;
    const dn = d.dice ?? 0;
    const bn = d.bonus ?? 0;
    lines.push({ uid: c.uid, defId: c.defId, dice: dn, bonus: bn, treasureBonus: tb });
    dice += dn;
    flatBonus += bn + tb;
  }
  const dist = diceSumDistribution(dice);
  let winChance = 0;
  for (let sum = 0; sum < dist.length; sum++) {
    if (sum + flatBonus >= effectivePower) winChance += dist[sum]!;
  }
  // Snap floating-point noise at the ends (e.g. 0.9999999999999999 → 1).
  if (winChance > 1 - 1e-12) winChance = 1;
  else if (winChance < 1e-12) winChance = 0;
  winChance = Math.min(1, Math.max(0, winChance));
  return {
    kind: 'dice',
    lines,
    treasureBonuses: bonuses.map((b) => ({ uid: b.uid, defId: b.defId, targetUid: b.targetUid, amount: b.amount })),
    dice,
    flatBonus,
    minTotal: dice + flatBonus,
    maxTotal: dice * 6 + flatBonus,
    expectedTotal: dice * 3.5 + flatBonus,
    ...withPower,
    winChance,
  };
}

/** Convenience wrapper for a seated player in a full GameState (engine, bot, tests). */
export function previewBattle(s: GameState, playerId: string, cardUids: readonly string[]): BattleForecast {
  const p = playerById(s, playerId);
  if (!p) {
    return {
      kind: 'invalid',
      error: 'You are not a player in this game.',
      lines: [],
      treasureBonuses: [],
      dice: 0,
      flatBonus: 0,
      minTotal: 0,
      maxTotal: 0,
      expectedTotal: 0,
      monsterPower: 0,
      monsterPenalty: 0,
      effectivePower: 0,
      winChance: 0,
    };
  }
  return previewBattleFor(p, cardUids);
}

function healFollowUp(s: GameState, p: PlayerState, used: CardInstance[]): boolean {
  const handClerics = p.hand.filter((c) => defOf(c).kind === 'cleric');
  if (handClerics.length === 0 || used.length === 0) return false;
  s.pending = { type: 'heal', playerId: p.id, clerics: handClerics.map((c) => c.uid), used };
  addLog(s, 'heal', `${p.name} may discard a Cleric from hand to return one Character Card used in the battle.`, p.id);
  return true;
}

function doBattle(s: GameState, p: PlayerState, cardUids: string[], ev: GameEvent[]): void {
  if (!p.monster) throw new GameError('No monster is blocking your labyrinth.');
  const unique = [...new Set(cardUids)];
  const forecast = previewBattle(s, p.id, unique);
  if (forecast.kind === 'invalid') throw new GameError(forecast.error ?? 'That battle is not legal.');
  const monster = p.monster;
  const mdef = DEFS[monster.defId]!;
  const selected = unique.map((uid) => p.hand.find((c) => c.uid === uid)!);

  // --- Banished by an undead-kill treasure (no characters needed) -----------
  if (forecast.kind === 'treasure') {
    const treasure = findUndeadKillTreasure(p)!;
    treasure.revealed = true;
    s.discard.push({ uid: monster.uid, defId: monster.defId });
    p.monster = null;
    p.stats.monstersDefeated += 1;
    addLog(
      s,
      'battle',
      `${p.name} reveals ${TREASURE[treasure.defId]!.name} — the Undead ${mdef.name} (strength ${forecast.monsterPower}) is eliminated without a fight!`,
      p.id,
    );
    ev.push({
      kind: 'battle',
      playerId: p.id,
      monsterDefId: monster.defId,
      via: 'treasure',
      undeadKillTreasureDefId: treasure.defId,
      characters: [],
      treasureBonuses: [],
      total: forecast.effectivePower,
      monsterPower: forecast.monsterPower,
      monsterPenalty: forecast.monsterPenalty,
      effectivePower: forecast.effectivePower,
      won: true,
    });
    afterAction(s, p, ev);
    return;
  }

  // --- Banished by a Cleric --------------------------------------------------
  if (forecast.kind === 'cleric') {
    const cleric = selected[0]!;
    p.hand = p.hand.filter((c) => c.uid !== cleric.uid);
    s.discard.push(cleric);
    s.discard.push({ uid: monster.uid, defId: monster.defId });
    p.monster = null;
    p.stats.monstersDefeated += 1;
    addLog(s, 'battle', `${p.name} discards a Cleric to banish the Undead ${mdef.name} (strength ${forecast.monsterPower})!`, p.id);
    ev.push({
      kind: 'battle',
      playerId: p.id,
      monsterDefId: monster.defId,
      via: 'cleric',
      characters: [{ uid: cleric.uid, defId: cleric.defId, rolls: [], dice: 0, bonus: 0, treasureBonus: 0, total: 0 }],
      treasureBonuses: [],
      total: forecast.effectivePower,
      monsterPower: forecast.monsterPower,
      monsterPenalty: forecast.monsterPenalty,
      effectivePower: forecast.effectivePower,
      won: true,
    });
    if (healFollowUp(s, p, [cleric])) return; // paused for the healing decision
    afterAction(s, p, ev);
    return;
  }

  // --- Dice battle -----------------------------------------------------------
  const assignments = assignClassBonusTreasures(p, selected);
  const bonusByUid = new Map<string, number>();
  for (const a of assignments) bonusByUid.set(a.targetUid, (bonusByUid.get(a.targetUid) ?? 0) + a.amount);

  const lines: CharacterBattleLine[] = [];
  let total = 0;
  for (const c of selected) {
    const d = defOf(c);
    const rolls: number[] = [];
    let sum = 0;
    for (let i = 0; i < (d.dice ?? 0); i++) {
      const r = rollDie(s);
      rolls.push(r);
      sum += r;
    }
    const tb = bonusByUid.get(c.uid) ?? 0;
    const lineTotal = sum + (d.bonus ?? 0) + tb;
    total += lineTotal;
    lines.push({ uid: c.uid, defId: c.defId, rolls, dice: d.dice ?? 0, bonus: d.bonus ?? 0, treasureBonus: tb, total: lineTotal });
  }

  // Every treasure that contributed to the battle is flipped face up (kept).
  for (const a of assignments) {
    const t = p.treasures.find((x) => x.uid === a.uid);
    if (t) t.revealed = true;
  }

  const won = total >= forecast.effectivePower;
  p.hand = p.hand.filter((c) => !unique.includes(c.uid));
  s.discard.push(...selected);
  if (won) {
    s.discard.push({ uid: monster.uid, defId: monster.defId });
    p.monster = null;
    p.stats.monstersDefeated += 1;
  }

  const powerNote = forecast.monsterPenalty > 0 ? ` (${forecast.monsterPower} − ${forecast.monsterPenalty} Princess)` : '';
  const breakdown = lines
    .map((l) => {
      const d = DEFS[l.defId]!;
      const extra = [l.bonus > 0 ? `+${l.bonus}` : '', l.treasureBonus > 0 ? `+${l.treasureBonus} treasure` : ''].filter(Boolean).join('');
      return `${d.name} ${l.rolls.length ? `[${l.rolls.join('+')}]` : '0'}${extra} = ${l.total}`;
    })
    .join('; ');
  addLog(
    s,
    'battle',
    won
      ? `${p.name} defeats ${mdef.name} (strength ${forecast.effectivePower}${powerNote}) — battle value ${total}: ${breakdown}.`
      : `${p.name} fails to defeat ${mdef.name} (strength ${forecast.effectivePower}${powerNote}) — battle value ${total}: ${breakdown}. ${mdef.name} stays!`,
    p.id,
  );
  ev.push({
    kind: 'battle',
    playerId: p.id,
    monsterDefId: monster.defId,
    via: 'dice',
    characters: lines,
    treasureBonuses: assignments.map((a) => ({ uid: a.uid, defId: a.defId, targetUid: a.targetUid, amount: a.amount })),
    total,
    monsterPower: forecast.monsterPower,
    monsterPenalty: forecast.monsterPenalty,
    effectivePower: forecast.effectivePower,
    won,
  });

  if (healFollowUp(s, p, selected)) return; // paused for the healing decision
  afterAction(s, p, ev);
}

// ---------------------------------------------------------------------------
// Action 4 — Discard your hand
// ---------------------------------------------------------------------------

function doDiscard(s: GameState, p: PlayerState, cardUids: string[], ev: GameEvent[]): void {
  const unique = [...new Set(cardUids)];
  if (unique.length !== cardUids.length) throw new GameError('A card was listed twice.');
  const cards: CardInstance[] = [];
  for (const uid of unique) {
    const card = p.hand.find((c) => c.uid === uid);
    if (!card) throw new GameError('That card is not in your hand.');
    cards.push(card);
  }
  if (s.endPhase && cards.length === 0 && !hasOtherAction(s, p)) {
    throw new GameError('In the End Phase you must discard at least 1 card when you cannot take any other action.');
  }
  p.hand = p.hand.filter((c) => !unique.includes(c.uid));
  s.discard.push(...cards);
  if (cards.length === 0) {
    addLog(s, 'discard', `${p.name} discards nothing${s.endPhase ? '.' : ' and refreshes their hand.'}`, p.id);
  } else {
    addLog(s, 'discard', `${p.name} discards ${cards.length} card${cards.length > 1 ? 's' : ''}.`, p.id);
  }
  ev.push({ kind: 'discard', playerId: p.id, count: cards.length });
  afterAction(s, p, ev);
}

// ---------------------------------------------------------------------------
// Pending decisions
// ---------------------------------------------------------------------------

function resolveTrap(s: GameState, p: PlayerState, keepUid: string, ev: GameEvent[]): void {
  const kept = p.hand.find((c) => c.uid === keepUid);
  if (!kept) throw new GameError('Choose one card from your hand to keep.');
  const rest = p.hand.filter((c) => c.uid !== keepUid);
  p.hand = [kept];
  s.discard.push(...rest);
  s.pending = null;
  addLog(s, 'trap', `${p.name} keeps 1 card and discards ${rest.length} to the Trap.`, p.id);
  ev.push({ kind: 'trapResolved', playerId: p.id, keptUid: kept.uid, discardedCount: rest.length });
  advanceTurn(s); // no second refresh after a Trap
}

function resolveTreasureDiscard(s: GameState, p: PlayerState, discardUid: string, ev: GameEvent[]): void {
  const pending = s.pending;
  if (!pending || pending.type !== 'treasureDiscard') throw new GameError('No treasure discard is pending.');
  const all = [...p.treasures, pending.drawn];
  const target = all.find((t) => t.uid === discardUid);
  if (!target) throw new GameError('That treasure is not one of your choices.');
  if (treasureOf(target).open) throw new GameError('OPEN treasures cannot be discarded.');

  p.treasures = p.treasures.filter((t) => t.uid !== target.uid);
  s.treasureDiscard.push(target);
  if (target.uid !== pending.drawn.uid) {
    p.treasures.push(pending.drawn);
    const drawnDef = treasureOf(pending.drawn);
    if (drawnDef.open) {
      addLog(s, 'treasure', `${p.name} keeps ${drawnDef.name} (OPEN) and discards another treasure.`, p.id);
    } else {
      addLog(s, 'treasure', `${p.name} keeps the newly drawn treasure and discards one of their older treasures.`, p.id);
    }
  } else {
    addLog(s, 'treasure', `${p.name} discards the newly drawn treasure and keeps their two existing treasures.`, p.id);
  }
  p.stats.treasuresDiscarded += 1;
  s.pending = null;
  ev.push({ kind: 'treasureDiscard', playerId: p.id, discardedUid: target.uid, drawnUid: pending.drawn.uid });
  afterAction(s, p, ev);
}

function resolveHeal(
  s: GameState,
  p: PlayerState,
  action: { heal: boolean; returnUid?: string; clericUid?: string },
  ev: GameEvent[],
): void {
  const pending = s.pending;
  if (!pending || pending.type !== 'heal') throw new GameError('No healing decision is pending.');
  if (!action.heal) {
    s.pending = null;
    addLog(s, 'heal', `${p.name} declines the Cleric’s healing.`, p.id);
    ev.push({ kind: 'heal', playerId: p.id, healed: false });
    afterAction(s, p, ev);
    return;
  }
  const { returnUid, clericUid } = action;
  if (!returnUid || !clericUid) {
    throw new GameError('Choose which Character Card to return and which Cleric to discard.');
  }
  if (!pending.clerics.includes(clericUid)) throw new GameError('That Cleric is not in your hand.');
  if (!pending.used.some((c) => c.uid === returnUid)) throw new GameError('That Character Card was not used in this battle.');
  const clericIdx = p.hand.findIndex((c) => c.uid === clericUid && defOf(c).kind === 'cleric');
  if (clericIdx < 0) throw new GameError('That Cleric is not in your hand.');
  const discIdx = s.discard.findIndex((c) => c.uid === returnUid);
  if (discIdx < 0) throw new GameError('That Character Card is no longer in the discard pile.');
  const clericCard = p.hand.splice(clericIdx, 1)[0]!;
  const returned = s.discard.splice(discIdx, 1)[0]!;
  p.hand.push(returned);
  s.discard.push(clericCard);
  addLog(s, 'heal', `${p.name} discards a Cleric to return ${DEFS[returned.defId]!.name} to hand.`, p.id);
  ev.push({ kind: 'heal', playerId: p.id, healed: true, returnedDefId: returned.defId, clericDefId: clericCard.defId });
  s.pending = null;
  afterAction(s, p, ev);
}

// ---------------------------------------------------------------------------
// applyAction — the single entry point for changing the game
// ---------------------------------------------------------------------------

/**
 * Pure reducer: returns a NEW state with `action` applied. The input state is
 * never mutated. Illegal actions throw GameError with a player-friendly message.
 */
export function applyAction(state: GameState, playerId: string, action: Action): GameState {
  const s = clone(state);
  const p = s.players.find((x) => x.id === playerId);
  if (!p) throw new GameError('You are not a player in this game.');
  if (s.phase === 'finished') throw new GameError('The game is already over.');
  const ev: GameEvent[] = [];

  if (s.pending !== null) {
    if (s.pending.playerId !== playerId) {
      const waiting = playerById(s, s.pending.playerId);
      throw new GameError(`Waiting for ${waiting?.name ?? 'another player'} to resolve a decision.`);
    }
    const pendingType = s.pending.type;
    if (pendingType === 'trap') {
      if (action.type !== 'resolveTrap') throw new GameError('Resolve the Trap first: choose one card to keep.');
      resolveTrap(s, p, action.keepUid, ev);
    } else if (pendingType === 'treasureDiscard') {
      if (action.type !== 'resolveTreasureDiscard') throw new GameError('Choose which treasure to discard first.');
      resolveTreasureDiscard(s, p, action.discardUid, ev);
    } else {
      if (action.type !== 'resolveHeal') throw new GameError('Decide whether to use a Cleric for healing first.');
      resolveHeal(s, p, action, ev);
    }
    bumpActionSeq(s, playerId, ev);
    return s;
  }

  if (s.players[s.current]!.id !== playerId) {
    throw new GameError(`It is not your turn — ${s.players[s.current]!.name} is acting.`);
  }
  if (p.exited) throw new GameError('You have already returned to the surface.');

  switch (action.type) {
    case 'move':
      doMove(s, p, action.cardUid, ev);
      break;
    case 'placeMonster':
      doPlaceMonster(s, p, action.cardUid, action.targetId, ev);
      break;
    case 'battle':
      doBattle(s, p, action.cardUids, ev);
      break;
    case 'discard':
      doDiscard(s, p, action.cardUids, ev);
      break;
    case 'resolveTrap':
    case 'resolveTreasureDiscard':
    case 'resolveHeal':
      throw new GameError('There is no decision pending right now.');
    default: {
      const neverAction: never = action;
      throw new GameError(`Unknown action: ${JSON.stringify(neverAction)}`);
    }
  }
  bumpActionSeq(s, playerId, ev);
  return s;
}

function bumpActionSeq(s: GameState, playerId: string, events: GameEvent[]): void {
  s.actionSeq += 1;
  s.lastAction = { seq: s.actionSeq, playerId, events };
}

// ---------------------------------------------------------------------------
// Victory Judgment / scoring
// ---------------------------------------------------------------------------

/** Value of one Treasure Card at Victory Judgment (rolls dice for random-value cards). */
export function computeTreasureValue(s: GameState, t: TreasureInstance): { value: number; rollText: string } {
  const def = treasureOf(t);
  if (def.valueKind === 'table' && def.table) {
    const r = rollDie(s);
    const value = r >= def.table.highMin && r <= def.table.highMax ? def.table.high : def.table.low;
    return { value, rollText: `1D=${r} → ${value}g` };
  }
  if (def.valueKind === 'dice') {
    const rolls: number[] = [];
    let sum = 0;
    for (let i = 0; i < (def.dice ?? 0); i++) {
      const r = rollDie(s);
      rolls.push(r);
      sum += r;
    }
    const raw = sum * (def.value ?? 0) - (def.minus ?? 0);
    const value = Math.max(0, raw);
    const minusTxt = def.minus && def.minus > 0 ? ` − ${def.minus}` : '';
    const floorTxt = raw < 0 ? ' (floored at 0)' : '';
    return {
      value,
      rollText: `${def.dice}D=[${rolls.join(',')}] = ${sum} × ${def.value}${minusTxt} = ${value}g${floorTxt}`,
    };
  }
  return { value: def.value ?? 0, rollText: '' };
}

export function winnersFromScores(scores: readonly ScoreRow[]): string[] {
  if (scores.length === 0) return [];
  const max = Math.max(...scores.map((r) => r.total));
  return scores.filter((r) => r.total === max).map((r) => r.playerId);
}

/** Victory Judgment: values, exit bonus, distance penalties, optional rewards, winners. */
export function finishGame(s: GameState): void {
  if (s.phase === 'finished') return;
  s.phase = 'finished';
  s.pending = null;

  // Optional rewards (rulebook p22): +100g for the sole leader of each enabled category; ties score nothing.
  const rewardByPlayer = new Map<string, RewardLine[]>();
  for (const key of s.rewardKeys) {
    const rdef = rewardDef(key);
    const max = Math.max(...s.players.map((p) => p.stats[key]));
    const leaders = s.players.filter((p) => p.stats[key] === max);
    if (max > 0 && leaders.length === 1) {
      const leader = leaders[0]!;
      const lines = rewardByPlayer.get(leader.id) ?? [];
      lines.push({ key, label: rdef.label, amount: REWARD_GOLD });
      rewardByPlayer.set(leader.id, lines);
      addLog(s, 'score', `Reward — ${leader.name}: ${rdef.label} (+${REWARD_GOLD}g).`, leader.id);
    } else if (max > 0) {
      addLog(s, 'score', `Reward — ${rdef.label}: tie between ${leaders.map((l) => l.name).join(', ')}; nobody scores.`);
    }
  }

  s.scores = s.players.map((p) => {
    const reachedChest = p.exiting || p.exited;
    const mod = returnDistanceModifier(p);
    const target = p.entryDist + mod;
    const rewards = rewardByPlayer.get(p.id) ?? [];
    const rewardTotal = rewards.reduce((n, r) => n + r.amount, 0);
    const stats: PlayerStats = { ...p.stats };
    if (!reachedChest) {
      return {
        playerId: p.id,
        reachedChest: false,
        exitedSafe: false,
        treasures: 0,
        treasureLines: [],
        exitBonus: 0,
        penaltyKind: 'none',
        penalty: 0,
        entryDist: p.entryDist,
        exitDist: p.exitDist,
        returnMod: mod,
        returnTarget: target,
        rewards,
        rewardTotal,
        base: 0,
        total: Math.max(0, rewardTotal),
        stats,
      };
    }
    let treasures = 0;
    const treasureLines: TreasureScoreLine[] = [];
    for (const t of p.treasures) {
      const def = treasureOf(t);
      const v = computeTreasureValue(s, t);
      treasures += v.value;
      treasureLines.push({ uid: t.uid, defId: t.defId, name: def.name, value: v.value, rollText: v.rollText });
    }
    const exitBonus = p.exitBonus ? EXIT_BONUS_GOLD : 0;
    let penalty = 0;
    let penaltyKind: 'none' | 'excess' | 'shortage' = 'none';
    if (p.exitDist > target) {
      penalty = (p.exitDist - target) * 2;
      penaltyKind = 'excess';
    } else if (p.exitDist < target) {
      penalty = (target - p.exitDist) * 10;
      penaltyKind = 'shortage';
    }
    const base = Math.max(0, treasures + exitBonus - penalty);
    const total = Math.max(0, base + rewardTotal);
    return {
      playerId: p.id,
      reachedChest: true,
      exitedSafe: p.exited,
      treasures,
      treasureLines,
      exitBonus,
      penaltyKind,
      penalty,
      entryDist: p.entryDist,
      exitDist: p.exitDist,
      returnMod: mod,
      returnTarget: target,
      rewards,
      rewardTotal,
      base,
      total,
      stats,
    };
  });

  const winners = winnersFromScores(s.scores);
  const names = s.players.filter((p) => winners.includes(p.id)).map((p) => p.name);
  const max = Math.max(...s.scores.map((r) => r.total));
  addLog(
    s,
    'score',
    winners.length > 1
      ? `Victory Judgment — ${names.join(' & ')} tie as winners with ${max}g each!`
      : `Victory Judgment — ${names[0] ?? 'Nobody'} wins with ${max}g!`,
  );
}

// ---------------------------------------------------------------------------
// Per-player sanitized view
// ---------------------------------------------------------------------------

/**
 * Build the information-safe view for one viewer. Hand cards and face-down
 * treasures of other players (and pending-decision details) are stripped.
 * Works for spectators too (viewerId not seated → `isMe` on nobody).
 */
export function buildGameView(state: GameState, viewerId: string): GameView {
  const players: PlayerView[] = state.players.map((p) => {
    const isMe = p.id === viewerId;
    const mod = returnDistanceModifier(p);
    const treasures: TreasureView[] = p.treasures.map((t) => {
      const def = treasureOf(t);
      const visible = t.revealed || isMe;
      return { uid: t.uid, revealed: t.revealed, open: !!def.open, defId: visible ? t.defId : null };
    });
    const monster: MonsterInPlay | null = p.monster ? { ...p.monster } : null;
    const placedBy = monster ? state.players.find((x) => x.id === monster.placedBy) : undefined;
    return {
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      isMe,
      handCount: p.hand.length,
      hand: isMe ? p.hand.map((c) => ({ uid: c.uid, defId: c.defId })) : [],
      labyrinth: p.labyrinth.map((c) => ({ uid: c.uid, defId: c.defId })),
      monster,
      ...(placedBy ? { placedByName: placedBy.name } : {}),
      entryDist: p.entryDist,
      exitDist: p.exitDist,
      returnMod: mod,
      returnTarget: p.entryDist + mod,
      exiting: p.exiting,
      exited: p.exited,
      exitBonus: p.exitBonus,
      treasures,
      stats: { ...p.stats },
    };
  });

  let pending: PendingView | null = null;
  const pd = state.pending;
  if (pd) {
    if (pd.type === 'trap') {
      pending = { type: 'trap', playerId: pd.playerId };
    } else if (pd.type === 'treasureDiscard') {
      pending = { type: 'treasureDiscard', playerId: pd.playerId };
      if (pd.playerId === viewerId) {
        const actor = playerById(state, pd.playerId);
        if (actor) {
          const options: PendingTreasureOption[] = actor.treasures.map((t) => {
            const def = treasureOf(t);
            return { uid: t.uid, defId: t.defId, open: !!def.open, revealed: t.revealed, isDrawn: false, canDiscard: !def.open };
          });
          const drawnDef = treasureOf(pd.drawn);
          options.push({ uid: pd.drawn.uid, defId: pd.drawn.defId, open: !!drawnDef.open, revealed: pd.drawn.revealed, isDrawn: true, canDiscard: !drawnDef.open });
          pending.options = options;
        }
      }
    } else {
      pending = { type: 'heal', playerId: pd.playerId };
      if (pd.playerId === viewerId) {
        const actor = playerById(state, pd.playerId);
        pending.used = pd.used.map((c) => ({ uid: c.uid, defId: c.defId }));
        pending.clerics = (actor?.hand ?? [])
          .filter((c) => defOf(c).kind === 'cleric')
          .map((c) => ({ uid: c.uid, defId: c.defId }));
      }
    }
  }

  const current = state.players[state.current] ?? state.players[0]!;
  return {
    started: true,
    gameId: state.gameId,
    me: viewerId,
    players,
    current: state.current,
    currentPlayerId: current.id,
    turn: state.turn,
    phase: state.phase,
    endPhase: state.endPhase,
    firstExiter: state.firstExiter,
    hostId: null,
    threshold: state.threshold,
    shortGame: state.shortGame,
    rewardKeys: [...state.rewardKeys],
    deckCount: state.deck.length,
    discardCount: state.discard.length,
    treasureDeckCount: state.treasureDeck.length,
    treasureDiscardCount: state.treasureDiscard.length,
    pending,
    log: state.log.map((l) => ({ ...l })),
    lastAction: state.lastAction
      ? { seq: state.lastAction.seq, playerId: state.lastAction.playerId, events: clone(state.lastAction.events) }
      : null,
    scores: state.scores ? clone(state.scores) : null,
    winners: state.scores ? winnersFromScores(state.scores) : [],
    chat: [],
  };
}

// ---------------------------------------------------------------------------
// Lookup helpers used by tests / tools
// ---------------------------------------------------------------------------

/** Total number of cards in the game (hands, decks, discards, labyrinths, monsters, treasures) — for conservation tests. */
export function countAllCards(s: GameState): {
  adventure: number;
  treasure: number;
  inDecks: number;
  inHands: number;
  inLabyrinths: number;
  onMonsters: number;
  inDiscards: number;
  treasuresOwned: number;
  treasuresLoose: number;
} {
  const playerHands = s.players.reduce((n, p) => n + p.hand.length, 0);
  const labyrinths = s.players.reduce((n, p) => n + p.labyrinth.length, 0);
  const monsters = s.players.filter((p) => p.monster !== null).length;
  const treasuresOwned = s.players.reduce((n, p) => n + p.treasures.length, 0);
  const pendingTreasure = s.pending && s.pending.type === 'treasureDiscard' ? 1 : 0;
  return {
    adventure: playerHands + labyrinths + monsters + s.deck.length + s.discard.length,
    treasure: s.treasureDeck.length + s.treasureDiscard.length + treasuresOwned + pendingTreasure,
    inDecks: s.deck.length,
    inHands: playerHands,
    inLabyrinths: labyrinths,
    onMonsters: monsters,
    inDiscards: s.discard.length,
    treasuresOwned,
    treasuresLoose: s.treasureDeck.length + s.treasureDiscard.length + pendingTreasure,
  };
}

/** Exported for tests / data utilities. */
export const CARD_DEFS = DEFS;
export const TREASURE_CARD_DEFS = TREASURE;
export const ADVENTURE_CARD_LIST = ADVENTURE_DEFS;
export const TREASURE_CARD_LIST = TREASURE_DEFS;
