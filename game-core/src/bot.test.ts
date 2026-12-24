import { botAction, expectedTreasureGold, treasureKeepsakeValue } from './bot';
import { TREASURE } from './data/cards';
import { applyAction, countAllCards, createGame } from './engine';
import type { Action, GameState, PlayerState } from './types';

function botPlayers(n: number) {
  return Array.from({ length: n }, (_, i) => ({ id: `b${i + 1}`, name: `Bot ${i + 1}`, isBot: true }));
}

let xid = 0;
function addCard(p: PlayerState, defId: string) {
  const card = { uid: `x${++xid}`, defId };
  p.hand.push(card);
  return card;
}
function addTreasure(p: PlayerState, defId: string) {
  const t = { uid: `t${++xid}`, defId, revealed: !!TREASURE[defId]!.open };
  p.treasures.push(t);
  return t;
}

/** Plays a full all-bot game, checking card conservation and basic invariants after every action. */
function runBotGame(n: number, seed: number, opts: { shortGame?: boolean; rewardKeys?: ('monstersDefeated' | 'monstersPlaced' | 'labyrinthCards' | 'trapsDrawn' | 'treasuresDiscarded')[] } = {}) {
  let s: GameState = createGame(botPlayers(n), { seed, ...opts });
  let steps = 0;
  while (s.phase !== 'finished' && steps < 3000) {
    const actorId = s.pending ? s.pending.playerId : s.players[s.current]!.id;
    const actor = s.players.find((p) => p.id === actorId)!;
    expect(actor.isBot).toBe(true);
    const action: Action = botAction(s, actorId);
    s = applyAction(s, actorId, action);
    steps += 1;

    const counts = countAllCards(s);
    expect(counts.adventure, `seed ${seed} step ${steps}: adventure cards conserved`).toBe(125);
    expect(counts.treasure, `seed ${seed} step ${steps}: treasure cards conserved`).toBe(25);
    for (const p of s.players) {
      expect(p.hand.length).toBeLessThanOrEqual(5);
      expect(p.treasures.length).toBeLessThanOrEqual(2);
      expect(p.entryDist).toBeGreaterThanOrEqual(0);
      expect(p.exitDist).toBeGreaterThanOrEqual(0);
      if (s.pending) expect(s.pending.playerId).toBe(actorId);
      if (p.exited) {
        expect(p.exiting).toBe(true);
        expect(p.exitDist).toBeGreaterThanOrEqual(p.entryDist);
      }
    }
    if (s.endPhase) expect(s.firstExiter).not.toBeNull();
    if (s.players.every((p) => p.exited)) expect(s.phase).toBe('finished');
  }
  return { s, steps };
}

describe('bot simulations', () => {
  const table: number[][] = [];
  for (const n of [2, 3, 4, 5, 6]) {
    for (const seed of [11, 22, 33, 44, 55, 66]) {
      table.push([n, seed]);
    }
  }

  it.each(table)('completes a %i-player all-bot game (seed %i) with valid scoring', (n, seed) => {
    const { s, steps } = runBotGame(n, seed);
    expect(s.phase).toBe('finished');
    expect(steps).toBeLessThan(3000);
    expect(s.scores).not.toBeNull();
    expect(s.scores).toHaveLength(n);
    for (const row of s.scores!) {
      expect(row.total).toBeGreaterThanOrEqual(0);
      expect(row.base).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(row.total)).toBe(true);
      if (!row.reachedChest) {
        expect(row.treasures).toBe(0);
        expect(row.exitBonus).toBe(0);
        expect(row.penalty).toBe(0);
      }
    }
    const max = Math.max(...s.scores!.map((r) => r.total));
    expect(max).toBeGreaterThan(0);
    expect(s.log.some((l) => l.kind === 'score' && /Victory Judgment/.test(l.text))).toBe(true);
  });

  it('completes games with every optional reward category enabled and with the short game', () => {
    const keys = ['monstersDefeated', 'monstersPlaced', 'labyrinthCards', 'trapsDrawn', 'treasuresDiscarded'] as const;
    for (const seed of [7, 8, 9]) {
      const full = runBotGame(4, seed, { rewardKeys: [...keys], shortGame: true });
      expect(full.s.phase).toBe('finished');
      expect(full.s.threshold).toBe(80);
      expect(full.s.rewardKeys).toHaveLength(5);
      const six = runBotGame(6, seed, { rewardKeys: [...keys] });
      expect(six.s.phase).toBe('finished');
      expect(six.s.threshold).toBe(70);
    }
  });

  it('games are deterministic for a given seed', () => {
    const a = runBotGame(3, 1234);
    const b = runBotGame(3, 1234);
    expect(a.steps).toBe(b.steps);
    expect(a.s.scores).toEqual(b.s.scores);
    expect(a.s.log.map((l) => l.text)).toEqual(b.s.log.map((l) => l.text));
  });
});

describe('bot decisions', () => {
  function fresh(n = 2) {
    const s = createGame(botPlayers(n), { seed: 3 });
    return s;
  }

  it('keeps the strongest card after a Trap', () => {
    const s = fresh();
    const p = s.players[0]!;
    p.hand = [addCard(p, 'ch-shing'), addCard(p, 'lab-10'), addCard(p, 'ch-diane'), addCard(p, 'trap'), addCard(p, 'mo-goblin')];
    s.pending = { type: 'trap', playerId: p.id };
    const action = botAction(s, p.id);
    expect(action).toEqual({ type: 'resolveTrap', keepUid: p.hand[2]!.uid }); // Diane (6D+2) is the best card
  });

  it('prefers a Diversion over sacrificing characters when a monster blocks the way', () => {
    const s = fresh();
    const p = s.players[0]!;
    p.labyrinth = [{ uid: 'l1', defId: 'lab-10' }];
    p.monster = { uid: 'm1', defId: 'mo-troll', placedBy: 'b2' };
    p.hand = [addCard(p, 'diversion'), addCard(p, 'ch-diane'), addCard(p, 'lab-20'), addCard(p, 'lab-30'), addCard(p, 'mo-goblin')];
    const action = botAction(s, p.id);
    expect(action.type).toBe('move');
    if (action.type === 'move') expect(p.hand.find((c) => c.uid === action.cardUid)?.defId).toBe('diversion');
  });

  it('banishes an Undead with an undead-kill treasure or a Cleric', () => {
    const s = fresh();
    const p = s.players[0]!;
    p.monster = { uid: 'm1', defId: 'mo-dullahan', placedBy: 'b2' };
    addTreasure(p, 'tr-holy-grail');
    p.hand = [addCard(p, 'ch-shing'), addCard(p, 'lab-20'), addCard(p, 'lab-30'), addCard(p, 'lab-10'), addCard(p, 'cleric')];
    expect(botAction(s, p.id)).toEqual({ type: 'battle', cardUids: [] });

    const s2 = fresh();
    const q = s2.players[0]!;
    q.monster = { uid: 'm1', defId: 'mo-dullahan', placedBy: 'b2' };
    const cleric = addCard(q, 'cleric');
    q.hand.push(addCard(q, 'lab-20'), addCard(q, 'lab-30'), addCard(q, 'lab-10'), addCard(q, 'lab-40'));
    expect(botAction(s2, q.id)).toEqual({ type: 'battle', cardUids: [cleric.uid] });
  });

  it('exits safely when it can, choosing the move with the least overshoot', () => {
    const s = fresh(2);
    const p = s.players[0]!;
    p.exiting = true;
    p.entryDist = 100;
    p.exitDist = 80; // needs 20
    const big = addCard(p, 'lab-40'); // overshoot 20 → 40g penalty
    const exact = addCard(p, 'lab-20'); // exact
    const small = addCard(p, 'lab-10');
    p.hand.push(addCard(p, 'lab-10'), addCard(p, 'lab-10'));
    const action = botAction(s, p.id);
    expect(action).toEqual({ type: 'move', cardUid: exact.uid });
    void big;
    void small;
  });

  it('reaches the treasure chest when possible', () => {
    const s = fresh(2);
    const p = s.players[0]!;
    p.entryDist = 85;
    const a = addCard(p, 'lab-10');
    const b = addCard(p, 'lab-20'); // reaches 105
    const c = addCard(p, 'lab-40'); // reaches 125 (more overshoot)
    p.hand.push(addCard(p, 'treasure-room'), addCard(p, 'mo-goblin'));
    const action = botAction(s, p.id);
    expect(action.type).toBe('move');
    if (action.type === 'move') {
      // Small Treasure Room also scores well, but reaching the chest with the 30 card is best.
      expect([a.uid, b.uid, c.uid]).toContain(action.cardUid);
      expect(action.cardUid).toBe(b.uid);
    }
  });

  it('places a monster on a rival who is about to reach the treasure chest', () => {
    const s = fresh(2);
    const p = s.players[0]!;
    const rival = s.players[1]!;
    rival.entryDist = 85; // one 20-card from the chest
    rival.labyrinth = [{ uid: 'r1', defId: 'lab-40' }, { uid: 'r2', defId: 'lab-40' }];
    const dragon = addCard(p, 'mo-dragon');
    p.hand.push(addCard(p, 'lab-10'), addCard(p, 'lab-10'), addCard(p, 'lab-10'), addCard(p, 'lab-10'));
    p.entryDist = 30;
    const action = botAction(s, p.id);
    expect(action).toEqual({ type: 'placeMonster', cardUid: dragon.uid, targetId: rival.id });
  });

  it('never tries to place a monster on a returning player (the rules protect them)', () => {
    const s = fresh(2);
    const p = s.players[0]!;
    const rival = s.players[1]!;
    rival.exiting = true;
    rival.entryDist = 100;
    rival.exitDist = 85;
    rival.labyrinth = [{ uid: 'r1', defId: 'lab-40' }];
    const dragon = addCard(p, 'mo-dragon');
    p.hand.push(addCard(p, 'lab-10'), addCard(p, 'lab-10'), addCard(p, 'lab-10'), addCard(p, 'lab-10'));
    p.entryDist = 30;
    const action = botAction(s, p.id);
    expect(action.type).not.toBe('placeMonster');
    // Sanity: the placement would be rejected by the engine anyway.
    expect(() => applyAction(s, p.id, { type: 'placeMonster', cardUid: dragon.uid, targetId: rival.id })).toThrow(/on the way out/);
  });

  it('digs for answers with the discard action when a monster blocks a dead hand', () => {
    const s = fresh(2);
    const p = s.players[0]!;
    p.labyrinth = [{ uid: 'l1', defId: 'lab-10' }];
    p.monster = { uid: 'm1', defId: 'mo-dragon', placedBy: 'b2' };
    p.hand = [];
    const keep = addCard(p, 'ch-shing');
    const junk = [addCard(p, 'lab-10'), addCard(p, 'lab-20'), addCard(p, 'lab-30'), addCard(p, 'lab-40')];
    const action = botAction(s, p.id);
    expect(action.type).toBe('discard');
    if (action.type === 'discard') {
      expect(action.cardUids).toHaveLength(4);
      expect(action.cardUids).toEqual(expect.arrayContaining(junk.map((c) => c.uid)));
      expect(action.cardUids).not.toContain(keep.uid);
    }
  });

  it('keeps the more valuable treasure when a third treasure must be discarded', () => {
    const s = fresh();
    const p = s.players[0]!;
    // Owned: heavy Pile of Gold Coin (300g but +10 return distance) and Ancient Texts (1D×50, expected 175g).
    const pile = addTreasure(p, 'tr-pile-of-gold-coin');
    const texts = addTreasure(p, 'tr-ancient-texts');
    // Drawn third: Crown of Kings (300g, no drawback).
    const crown = { uid: 'drawn-crown', defId: 'tr-crown-of-kings', revealed: false };
    s.pending = { type: 'treasureDiscard', playerId: p.id, drawn: crown };
    const action = botAction(s, p.id);
    // Ancient Texts (175g) is the weakest of the three once the heavy treasure's burden is priced in.
    expect(action.type).toBe('resolveTreasureDiscard');
    if (action.type === 'resolveTreasureDiscard') {
      expect(action.discardUid).toBe(texts.uid);
    }
    expect(pile.uid).not.toBe(texts.uid);
    // Pure expected gold values.
    expect(expectedTreasureGold(TREASURE['tr-crown-of-kings']!)).toBe(300);
    expect(expectedTreasureGold(TREASURE['tr-ancient-texts']!)).toBeCloseTo(175);
    expect(expectedTreasureGold(TREASURE['tr-goddess-statue']!)).toBeCloseTo(300 * (4 / 6) + 100 * (2 / 6));
    expect(expectedTreasureGold(TREASURE['tr-book-of-contraindications']!)).toBeGreaterThan(150);
    // A heavy OPEN treasure is still kept over weak cards, but is worth less than an unburdened 300g Crown.
    expect(treasureKeepsakeValue(TREASURE['tr-pile-of-gold-coin']!, [])).toBeLessThan(
      treasureKeepsakeValue(TREASURE['tr-crown-of-kings']!, []),
    );
    expect(treasureKeepsakeValue(TREASURE['tr-pile-of-gold-coin']!, [])).toBeGreaterThan(200);

    // An OPEN drawn treasure can never be the discard; the weakest non-OPEN card goes instead.
    const s2 = fresh();
    const q = s2.players[0]!;
    const crownOwned = addTreasure(q, 'tr-crown-of-kings');
    const textsOwned = addTreasure(q, 'tr-ancient-texts');
    const drawnOpen = { uid: 'drawn-heavy', defId: 'tr-pile-of-gold-coin', revealed: true };
    s2.pending = { type: 'treasureDiscard', playerId: q.id, drawn: drawnOpen };
    const action2 = botAction(s2, q.id);
    expect(action2).toEqual({ type: 'resolveTreasureDiscard', discardUid: textsOwned.uid });
    expect(crownOwned.uid).not.toBe(textsOwned.uid);
  });

  it('heals back a strong character with a spare Cleric when it is worth it', () => {
    const s = fresh();
    const p = s.players[0]!;
    const diane = { uid: 'used-diane', defId: 'ch-diane' };
    const spare = addCard(p, 'cleric');
    const other = addCard(p, 'lab-10');
    s.discard.push(diane);
    s.pending = { type: 'heal', playerId: p.id, clerics: [spare.uid], used: [diane] };
    expect(botAction(s, p.id)).toEqual({ type: 'resolveHeal', heal: true, returnUid: diane.uid, clericUid: spare.uid });
    // With only a weak 1D Thief used, the Cleric is worth more than the return → decline.
    const s2 = fresh();
    const q = s2.players[0]!;
    const shing = { uid: 'used-shing', defId: 'ch-shing' };
    const spare2 = addCard(q, 'cleric');
    q.hand.push(addCard(q, 'lab-10'));
    s2.discard.push(shing);
    s2.pending = { type: 'heal', playerId: q.id, clerics: [spare2.uid], used: [shing] };
    expect(botAction(s2, q.id)).toEqual({ type: 'resolveHeal', heal: false });
    void other;
  });

  it('in the End Phase with no other action, discards at least one card', () => {
    const s = createGame(botPlayers(2), { seed: 3 });
    s.endPhase = true;
    s.firstExiter = 'b2';
    s.players[1]!.exited = true;
    s.players[1]!.exiting = true;
    const p = s.players[0]!;
    p.hand = [addCard(p, 'trap'), addCard(p, 'mo-goblin')];
    const action = botAction(s, p.id);
    expect(action.type).toBe('discard');
    if (action.type === 'discard') expect(action.cardUids.length).toBeGreaterThanOrEqual(1);
  });
});
