import { DEFS, TREASURE, isLabyrinthLike } from './data/cards';
import {
  GameError,
  diceSumDistribution,
  hasUndeadKillTreasure,
  legalMonsterTargets,
  monsterPowerModifier,
  previewBattle,
  returnTarget,
} from './engine';
import { MAX_TREASURES } from './types';
import type { Action, CardInstance, GameState, PlayerState, TreasureDef } from './types';

/**
 * Heuristic bot. It only ever returns an action a human could legally send,
 * and it is deterministic for a given state (no hidden randomness), which
 * keeps server tests and simulations reproducible.
 */

/** Average dice result (3.5 per die) plus the printed flat bonus. */
export function expectedCharacterStrength(defId: string): number {
  const d = DEFS[defId];
  if (!d || d.kind !== 'character') return 0;
  return 3.5 * (d.dice ?? 0) + (d.bonus ?? 0);
}

/** Expected gold value of one treasure (for deciding which third treasure to discard). */
export function expectedTreasureGold(def: TreasureDef): number {
  if (def.valueKind === 'fixed') return def.value ?? 0;
  if (def.valueKind === 'dice') {
    const dist = diceSumDistribution(def.dice ?? 0);
    const mult = def.value ?? 0;
    const minus = def.minus ?? 0;
    let expected = 0;
    for (let sum = 0; sum < dist.length; sum++) {
      expected += dist[sum]! * Math.max(0, sum * mult - minus);
    }
    return expected;
  }
  if (def.table) {
    const span = def.table.highMax - def.table.highMin + 1;
    const pHigh = Math.min(1, Math.max(0, span / 6));
    return pHigh * def.table.high + (1 - pHigh) * def.table.low;
  }
  return 0;
}

/** How much a player wants to keep a treasure they already own (gold + battle effects − heavy burden). */
export function treasureKeepsakeValue(def: TreasureDef, hand: readonly CardInstance[]): number {
  let value = expectedTreasureGold(def);
  const effect = def.effect;
  if (effect) {
    if (effect.type === 'classBonus') {
      const hasMatch = hand.some((c) => {
        const cls = DEFS[c.defId]?.charClass;
        return cls !== undefined && effect.classes.includes(cls);
      });
      // A matching character in hand makes the battle bonus immediately useful.
      value += hasMatch ? effect.amount * 12 : effect.amount * 2;
    } else if (effect.type === 'undeadKill') {
      value += 35;
    } else if (effect.type === 'returnDistance') {
      // Heavy treasures add to the distance that must be walked back (+10 costs
      // about 20g of overshoot penalty or a measure of card flexibility).
      value -= effect.amount * 4;
    } else if (effect.type === 'monsterPower') {
      value += effect.amount * 10;
    }
  }
  return value;
}

/** Utility of a single card for "which card do I keep after a Trap?" and for choosing dead cards to cycle. */
export function keepUtility(state: GameState, p: PlayerState, card: CardInstance): number {
  const d = DEFS[card.defId];
  if (!d) return 0;
  switch (d.kind) {
    case 'labyrinth':
      return (d.distance ?? 0) * 0.75 + (p.exiting ? 1 : 0);
    case 'treasureRoom': {
      const bothOpen = p.treasures.length >= MAX_TREASURES && p.treasures.every((t) => TREASURE[t.defId]!.open);
      return bothOpen ? 4 : 18;
    }
    case 'diversion':
      return p.monster ? 22 : 4;
    case 'character':
      return expectedCharacterStrength(card.defId) + (d.charClass === 'Thief' ? 3 : 0);
    case 'cleric':
      return 14;
    case 'monster':
      return 8 + (d.power ?? 0) * 0.6;
    case 'trap':
      return 0;
    default:
      return 0;
  }
}

/** Lower is more disposable when cycling in the normal phase; every useful card stays ≥ 15. */
function cycleUtility(state: GameState, p: PlayerState, card: CardInstance): number {
  const d = DEFS[card.defId];
  if (!d) return 0;
  switch (d.kind) {
    case 'labyrinth':
    case 'diversion':
      return 16;
    case 'treasureRoom': {
      const bothOpen = p.treasures.length >= MAX_TREASURES && p.treasures.every((t) => TREASURE[t.defId]!.open);
      return bothOpen || p.exiting ? 10 : 18;
    }
    case 'character':
      return expectedCharacterStrength(card.defId) + 2;
    case 'cleric':
      return 15;
    case 'monster':
      return 12 + (d.power ?? 0) * 0.4;
    case 'trap':
      return 0;
    default:
      return 0;
  }
}

/**
 * How dangerous a rival's labyrinth is to us right now (higher = better monster target).
 * Only players who are still entering can legally receive monsters — returning
 * players are protected by the rules — so the score focuses on how close the
 * rival is to reaching the treasure chest.
 */
function targetThreat(state: GameState, t: PlayerState): number {
  const gap = state.threshold - t.entryDist;
  let threat: number;
  if (gap <= 20) threat = 46; // one good Labyrinth Card from the chest
  else if (gap <= 40) threat = 30;
  else if (gap <= 60) threat = 17;
  else threat = 4;
  // Slight preference for the player who is furthest ahead overall.
  threat += Math.min(8, t.entryDist / 15);
  return threat;
}

interface Candidate {
  action: Action;
  score: number;
}

function addPlaceMonsterCandidates(cands: Candidate[], state: GameState, p: PlayerState): void {
  const monsters = p.hand.filter((c) => DEFS[c.defId]?.kind === 'monster');
  if (monsters.length === 0) return;
  const targets = legalMonsterTargets(state, p);
  if (targets.length === 0) return;
  for (const m of monsters) {
    const power = DEFS[m.defId]?.power ?? 0;
    for (const t of targets) {
      // Placing costs the whole action and spends the monster card.
      const score = 18 + power * 1.25 + targetThreat(state, t);
      cands.push({ action: { type: 'placeMonster', cardUid: m.uid, targetId: t.id }, score });
    }
  }
}

function addDiscardCandidate(cands: Candidate[], state: GameState, p: PlayerState): void {
  if (state.endPhase) {
    // The End Phase only forces a discard when nothing else is possible.
    if (cands.length === 0 && p.hand.length > 0) {
      const worst = p.hand
        .slice()
        .sort((a, b) => keepUtility(state, p, a) - keepUtility(state, p, b))[0]!;
      cands.push({ action: { type: 'discard', cardUids: [worst.uid] }, score: 1 });
    }
    return;
  }
  // Normal phase: passing (discard 0) is always available; cycling dead cards is slightly better.
  const blocked = p.monster !== null;
  const scored = p.hand.map((c) => {
    const kind = DEFS[c.defId]?.kind;
    // While a monster blocks the labyrinth, Labyrinth Cards and Small Treasure Rooms are dead cards.
    const dead = blocked && (kind === 'labyrinth' || kind === 'treasureRoom');
    return { c, v: cycleUtility(state, p, c), dead };
  });
  const discardSet = new Set<string>();
  for (const x of scored) {
    if (blocked) {
      // Keep fighters, Clerics, Diversions and the best monster; cycle dead cards and Traps.
      if (x.dead || x.v < 1) discardSet.add(x.c.uid);
    } else if (x.v < 15) {
      discardSet.add(x.c.uid);
    }
  }
  // Extra monsters beyond the strongest are redundant (only one can be placed per turn).
  const monsters = p.hand.filter((c) => DEFS[c.defId]?.kind === 'monster');
  if (monsters.length > 1) {
    const weakest = monsters
      .slice()
      .sort((a, b) => (DEFS[a.defId]?.power ?? 0) - (DEFS[b.defId]?.power ?? 0))
      .slice(0, monsters.length - 1);
    for (const m of weakest) discardSet.add(m.uid);
  }
  // Stalemate fallback: when no real action exists and the hand is full, dig
  // through the deck — keep the single most useful card and discard the rest.
  // (cands already holds every non-discard candidate offered this turn.)
  const hasRealAction = cands.some((c) => c.score >= 14);
  if (!hasRealAction && p.hand.length >= 5) {
    const eff = (x: { v: number; dead: boolean }): number => (x.dead ? 0 : x.v);
    const best = scored.slice().sort((a, b) => eff(b) - eff(a) || b.v - a.v)[0]!;
    discardSet.delete(best.c.uid);
    for (const x of scored) if (x.c.uid !== best.c.uid) discardSet.add(x.c.uid);
  }
  if (discardSet.size > 0) {
    cands.push({ action: { type: 'discard', cardUids: [...discardSet] }, score: 9 + Math.min(4, discardSet.size) * 2.2 });
  } else {
    cands.push({ action: { type: 'discard', cardUids: [] }, score: 3 });
  }
}

/** Chooses an action for a bot: first any pending decision, then the best-scoring legal turn action. */
export function botAction(state: GameState, playerId: string): Action {
  const p = state.players.find((x) => x.id === playerId);
  if (!p) throw new GameError('Bot is not a player in this game.');
  if (state.phase === 'finished') throw new GameError('The game is already over.');

  // --- Pending decisions ----------------------------------------------------
  const pd = state.pending;
  if (pd !== null) {
    if (pd.playerId !== playerId) throw new GameError('Waiting for another player to resolve a decision.');
    if (pd.type === 'trap') {
      if (p.hand.length === 0) throw new GameError('No card to keep after the Trap.');
      const best = p.hand.slice().sort((a, b) => keepUtility(state, p, b) - keepUtility(state, p, a) || a.uid.localeCompare(b.uid))[0]!;
      return { type: 'resolveTrap', keepUid: best.uid };
    }
    if (pd.type === 'treasureDiscard') {
      const candidates = [...p.treasures, pd.drawn].filter((t) => !TREASURE[t.defId]!.open);
      if (candidates.length === 0) throw new GameError('No discardable treasure.');
      const worst = candidates
        .slice()
        .sort(
          (a, b) =>
            treasureKeepsakeValue(TREASURE[a.defId]!, p.hand) - treasureKeepsakeValue(TREASURE[b.defId]!, p.hand) ||
            // on a tie, drop the newly drawn card
            (a.uid === pd.drawn.uid ? -1 : 0) - (b.uid === pd.drawn.uid ? -1 : 0),
        )[0]!;
      return { type: 'resolveTreasureDiscard', discardUid: worst.uid };
    }
    // heal
    const clericUid = pd.clerics[0];
    if (clericUid === undefined || pd.used.length === 0) return { type: 'resolveHeal', heal: false };
    const bestUsed = pd.used
      .slice()
      .sort((a, b) => {
        const va = a.defId === 'cleric' ? 14 : expectedCharacterStrength(a.defId) + (DEFS[a.defId]?.charClass === 'Thief' ? 3 : 0);
        const vb = b.defId === 'cleric' ? 14 : expectedCharacterStrength(b.defId) + (DEFS[b.defId]?.charClass === 'Thief' ? 3 : 0);
        return vb - va;
      })[0]!;
    const gain =
      bestUsed.defId === 'cleric'
        ? 14
        : expectedCharacterStrength(bestUsed.defId) + (DEFS[bestUsed.defId]?.charClass === 'Thief' ? 3 : 0);
    if (gain >= 8) return { type: 'resolveHeal', heal: true, returnUid: bestUsed.uid, clericUid };
    return { type: 'resolveHeal', heal: false };
  }

  if (state.players[state.current]?.id !== playerId) throw new GameError('It is not this bot’s turn.');

  // --- Turn action ----------------------------------------------------------
  const cands: Candidate[] = [];
  const hand = p.hand;
  const labyrinthCards = hand.filter((c) => DEFS[c.defId]?.kind === 'labyrinth');
  const treasureRooms = hand.filter((c) => DEFS[c.defId]?.kind === 'treasureRoom');
  const diversions = hand.filter((c) => DEFS[c.defId]?.kind === 'diversion');
  const characters = hand.filter((c) => DEFS[c.defId]?.kind === 'character');
  const clerics = hand.filter((c) => DEFS[c.defId]?.kind === 'cleric');

  if (p.monster) {
    const mdef = DEFS[p.monster.defId]!;
    const effPower = Math.max(0, (mdef.power ?? 0) - monsterPowerModifier(p));

    if (diversions.length > 0) {
      cands.push({ action: { type: 'move', cardUid: diversions[0]!.uid }, score: 64 + effPower * 0.4 });
    }
    if (mdef.undead && hasUndeadKillTreasure(p)) {
      cands.push({ action: { type: 'battle', cardUids: [] }, score: 120 + effPower * 0.6 });
    }
    if (mdef.undead && clerics.length > 0) {
      cands.push({ action: { type: 'battle', cardUids: [clerics[0]!.uid] }, score: 102 + effPower * 0.6 });
    }
    if (characters.length > 0) {
      // Try prefixes of strongest-first characters: the cheapest subset with the best win-chance trade-off.
      const sorted = characters
        .slice()
        .sort((a, b) => expectedCharacterStrength(b.defId) - expectedCharacterStrength(a.defId));
      const prefix: string[] = [];
      let best: { uids: string[]; score: number } | null = null;
      const clearValue = 62 + effPower * 1.15 + (p.exiting ? 20 : 0) + (p.entryDist > 0 ? 6 : 0);
      for (const c of sorted) {
        prefix.push(c.uid);
        const forecast = previewBattle(state, playerId, prefix);
        if (forecast.kind !== 'dice') continue;
        const spent = prefix.reduce((n, uid) => {
          const card = hand.find((x) => x.uid === uid);
          return n + (card ? expectedCharacterStrength(card.defId) : 0);
        }, 0);
        const score = forecast.winChance * clearValue - spent * 0.55;
        if (forecast.winChance > 0 && (best === null || score > best.score)) {
          best = { uids: [...prefix], score };
        }
      }
      if (best) cands.push({ action: { type: 'battle', cardUids: best.uids }, score: best.score });
    }
  } else if (!p.exiting) {
    // --- Entering the labyrinth ---
    const bothOpen = p.treasures.length >= MAX_TREASURES && p.treasures.every((t) => TREASURE[t.defId]!.open);
    for (const c of labyrinthCards) {
      const dist = DEFS[c.defId]?.distance ?? 0;
      const newEntry = p.entryDist + dist;
      let score = 33 + dist * 0.25 + newEntry * 0.04;
      if (newEntry >= state.threshold) {
        const overshoot = newEntry - state.threshold;
        // Reaching the chest = draw a treasure + flip to the exit side.
        score = 72 - overshoot * 0.5 - (bothOpen ? 12 : 0) + (p.treasures.length === 0 ? 4 : 0);
      }
      cands.push({ action: { type: 'move', cardUid: c.uid }, score });
    }
    if (treasureRooms.length > 0) {
      const score = bothOpen ? 5 : p.treasures.length < MAX_TREASURES ? 42 : 30;
      cands.push({ action: { type: 'move', cardUid: treasureRooms[0]!.uid }, score });
    }
  } else {
    // --- Returning to the surface ---
    const target = returnTarget(p);
    const bothOpen = p.treasures.length >= MAX_TREASURES && p.treasures.every((t) => TREASURE[t.defId]!.open);
    let bestExitScore = -Infinity;
    const exitMoves: Candidate[] = [];
    for (const c of labyrinthCards) {
      const dist = DEFS[c.defId]?.distance ?? 0;
      const newExit = p.exitDist + dist;
      if (newExit >= target) {
        const overshoot = newExit - target;
        // Exiting safely is the best thing that can happen; every point of overshoot costs 2g.
        const score = 125 - overshoot * 2.5;
        exitMoves.push({ action: { type: 'move', cardUid: c.uid }, score });
        if (score > bestExitScore) bestExitScore = score;
      } else {
        exitMoves.push({ action: { type: 'move', cardUid: c.uid }, score: 34 + dist * 0.25 });
      }
    }
    // Only offer exiting moves (the weakest non-exiting move is dropped if we can exit at all).
    for (const m of exitMoves) {
      if (m.score >= 100 || bestExitScore < 100) cands.push(m);
    }
    if (treasureRooms.length > 0) {
      cands.push({ action: { type: 'move', cardUid: treasureRooms[0]!.uid }, score: bothOpen ? 4 : 38 });
    }
  }

  // Actions available in both modes:
  addPlaceMonsterCandidates(cands, state, p);
  addDiscardCandidate(cands, state, p);

  let best: Candidate | null = null;
  for (const c of cands) {
    if (best === null || c.score > best.score) best = c;
  }
  if (best === null) return { type: 'discard', cardUids: [] };
  return best.action;
}

/** True when the player can currently play this hand card as a movement action. */
export function isMovementCard(defId: string): boolean {
  const d = DEFS[defId];
  return d !== undefined && isLabyrinthLike(d);
}
