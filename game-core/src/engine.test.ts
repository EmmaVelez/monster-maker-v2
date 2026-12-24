import {
  GameError,
  applyAction,
  assignClassBonusTreasures,
  buildGameView,
  computeTreasureValue,
  countAllCards,
  createGame,
  diceSumDistribution,
  finishGame,
  hasOtherAction,
  legalMonsterTargets,
  monsterPowerModifier,
  previewBattle,
  returnDistanceModifier,
  returnTarget,
  winnersFromScores,
} from './engine';
import { TREASURE } from './data/cards';
import type { Action, CardInstance, GameState, PlayerState, TreasureInstance } from './types';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function players(n: number) {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}` }));
}

function mk(n = 2, seed = 101, opts: { shortGame?: boolean; rewardKeys?: ('monstersDefeated' | 'monstersPlaced' | 'labyrinthCards' | 'trapsDrawn' | 'treasuresDiscarded')[] } = {}): GameState {
  return createGame(players(n), { seed, ...opts });
}

let xid = 0;
function addCard(p: PlayerState, defId: string): CardInstance {
  const card = { uid: `x${++xid}`, defId };
  p.hand.push(card);
  return card;
}
function addTreasure(p: PlayerState, defId: string, revealed?: boolean): TreasureInstance {
  const t: TreasureInstance = { uid: `t${++xid}`, defId, revealed: revealed ?? !!TREASURE[defId]!.open };
  p.treasures.push(t);
  return t;
}
/** A stack of harmless deck cards so hand refreshes never interfere with a test. */
function fillerDeck(s: GameState, n = 30): void {
  s.deck = Array.from({ length: n }, () => 'diversion');
}
function play(s: GameState, actor: string, action: Action): GameState {
  return applyAction(s, actor, action);
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

describe('setup', () => {
  it('deals 5 Adventure Cards to every player and builds both decks', () => {
    for (const n of [2, 3, 4, 5, 6]) {
      const s = mk(n, 42);
      expect(s.players).toHaveLength(n);
      expect(s.turn).toBe(1);
      expect(s.current).toBe(0);
      for (const p of s.players) {
        expect(p.hand).toHaveLength(5);
        expect(p.hand.some((c) => c.defId === 'trap')).toBe(false);
        expect(p.entryDist).toBe(0);
        expect(p.labyrinth).toEqual([]);
        expect(p.treasures).toEqual([]);
      }
      const counts = countAllCards(s);
      expect(counts.adventure).toBe(125);
      expect(counts.treasure).toBe(25);
      expect(s.treasureDeck).toHaveLength(25);
      expect(s.phase).toBe('playing');
      expect(s.endPhase).toBe(false);
      expect(s.scores).toBeNull();
    }
  });

  it('rejects player counts outside 2–6 and duplicate ids', () => {
    expect(() => createGame(players(1))).toThrow(/2–6 players/);
    expect(() => createGame(players(7))).toThrow(/2–6 players/);
    expect(() => createGame([{ id: 'a', name: 'A' }, { id: 'a', name: 'B' }])).toThrow(/unique/);
  });

  it('replaces a Trap dealt during setup and shuffles it back into the deck', () => {
    let trapped: GameState | null = null;
    let seed = 1;
    for (; seed < 5000; seed++) {
      const s = createGame(players(3), { seed });
      if (s.setupTraps > 0) {
        trapped = s;
        break;
      }
    }
    expect(trapped).not.toBeNull();
    const s = trapped!;
    expect(s.setupTraps).toBeGreaterThan(0);
    for (const p of s.players) {
      expect(p.hand).toHaveLength(5);
      expect(p.hand.filter((c) => c.defId === 'trap')).toHaveLength(0);
    }
    // All five Trap cards are back in the draw pile, none in hand/discard.
    expect(s.deck.filter((d) => d === 'trap')).toHaveLength(5);
    expect(s.discard).toEqual([]);
    expect(s.log.some((l) => l.kind === 'trap' && /Trap/.test(l.text))).toBe(true);
    expect(countAllCards(s).adventure).toBe(125);
  });

  it('uses the 5/6 player thresholds and the optional short game', () => {
    expect(mk(2).threshold).toBe(100);
    expect(mk(4).threshold).toBe(100);
    expect(mk(4, 1, { shortGame: true }).threshold).toBe(80);
    expect(mk(5).threshold).toBe(80);
    expect(mk(6).threshold).toBe(70);
    expect(mk(6, 1, { shortGame: true }).threshold).toBe(70);
  });

  it('is deterministic for a fixed seed and pure (never mutates its input)', () => {
    const a = mk(3, 777);
    const b = mk(3, 777);
    expect(a).toEqual(b);
    const before = structuredClone(a);
    const uid = a.players[0]!.hand[0]!.uid;
    const next = applyAction(a, 'p1', { type: 'discard', cardUids: [uid] });
    expect(a).toEqual(before);
    expect(next).not.toEqual(before);
  });
});

// ---------------------------------------------------------------------------
// Movement
// ---------------------------------------------------------------------------

describe('labyrinth movement', () => {
  it('advances on the way in, refreshes to 5, and passes the turn', () => {
    const s = mk(2);
    fillerDeck(s);
    const p = s.players[0]!;
    p.hand = [addCard(p, 'lab-20')];
    const next = play(s, 'p1', { type: 'move', cardUid: p.hand[0]!.uid });
    expect(next.players[0]!.entryDist).toBe(20);
    expect(next.players[0]!.labyrinth.map((c) => c.defId)).toEqual(['lab-20']);
    expect(next.players[0]!.hand).toHaveLength(5);
    expect(next.players[0]!.stats.labyrinthCards).toBe(1);
    expect(next.current).toBe(1);
    expect(next.turn).toBe(2);
    // Played Labyrinth Cards stay in front of the player, they are not discarded.
    expect(next.discard).toHaveLength(0);
    expect(next.players[0]!.labyrinth).toHaveLength(1);
    expect(next.lastAction?.events[0]).toMatchObject({ kind: 'move', mode: 'enter', entryDist: 20, reachedChest: false });
  });

  it('reaches the treasure chest at the threshold, keeps the full overshoot, draws a treasure and flips to exit', () => {
    const s = mk(2);
    fillerDeck(s);
    const p = s.players[0]!;
    p.entryDist = 85;
    s.treasureDeck = ['tr-crown-of-kings']; // top of deck = last element
    p.hand = [addCard(p, 'lab-30')];
    const next = play(s, 'p1', { type: 'move', cardUid: p.hand[0]!.uid });
    const me = next.players[0]!;
    expect(me.entryDist).toBe(115); // overshoot is kept
    expect(me.exiting).toBe(true);
    expect(me.exited).toBe(false);
    expect(me.treasures).toHaveLength(1);
    expect(me.treasures[0]!.defId).toBe('tr-crown-of-kings');
    expect(me.treasures[0]!.revealed).toBe(false);
    expect(returnTarget(me)).toBe(115);
    expect(next.lastAction?.events[0]).toMatchObject({ kind: 'move', mode: 'enter', reachedChest: true, entryDist: 115 });
    // The owner sees the treasure; the opponent only sees a face-down card.
    expect(buildGameView(next, 'p1').players[0]!.treasures[0]!.defId).toBe('tr-crown-of-kings');
    expect(buildGameView(next, 'p2').players[0]!.treasures[0]!.defId).toBeNull();
    // The draw is not named in public logs.
    expect(next.log.some((l) => l.text.includes('Crown of Kings'))).toBe(false);
  });

  it('reveals an OPEN treasure immediately to everyone', () => {
    const s = mk(2);
    fillerDeck(s);
    const p = s.players[0]!;
    p.entryDist = 90;
    s.treasureDeck = ['tr-princess'];
    p.hand = [addCard(p, 'lab-10')];
    const next = play(s, 'p1', { type: 'move', cardUid: p.hand[0]!.uid });
    expect(next.players[0]!.treasures[0]).toMatchObject({ defId: 'tr-princess', revealed: true });
    const opp = buildGameView(next, 'p2').players[0]!.treasures[0]!;
    expect(opp).toMatchObject({ defId: 'tr-princess', open: true, revealed: true });
    expect(next.log.some((l) => l.text.includes('Princess') && l.text.includes('OPEN'))).toBe(true);
  });

  it('counts exit distance, exits safely at the entry distance, and triggers the End Phase for the first exiter', () => {
    const s = mk(3);
    fillerDeck(s);
    const p1 = s.players[0]!;
    p1.exiting = true;
    p1.entryDist = 100;
    p1.labyrinth = [{ uid: 'l1', defId: 'lab-60' }, { uid: 'l2', defId: 'lab-40' }];
    p1.hand = [addCard(p1, 'lab-20')];
    // 20 exit: not out yet, refreshes to 5, turn passes.
    let next = play(s, 'p1', { type: 'move', cardUid: p1.hand[0]!.uid });
    expect(next.players[0]!.exitDist).toBe(20);
    expect(next.players[0]!.exited).toBe(false);
    expect(next.endPhase).toBe(false);
    expect(next.players[0]!.hand).toHaveLength(5);
    expect(next.current).toBe(1);

    // Player 2 does something; then player 3; then back to player 1 who exits with a 40 + 20.
    fillerDeck(next);
    const p2 = next.players[1]!;
    p2.hand = [addCard(p2, 'lab-10')];
    next = play(next, 'p2', { type: 'move', cardUid: p2.hand[0]!.uid });
    const p3 = next.players[2]!;
    p3.hand = [addCard(p3, 'lab-10')];
    next = play(next, 'p3', { type: 'move', cardUid: p3.hand[0]!.uid });
    expect(next.current).toBe(0);

    const a = next.players[0]!;
    a.hand = [addCard(a, 'lab-40'), addCard(a, 'lab-40')];
    // 20 + 40 = 60 exit: still short, turn passes; then 60 + 40 = 100 → safe return.
    next = play(next, 'p1', { type: 'move', cardUid: a.hand[0]!.uid });
    expect(next.players[0]!.exitDist).toBe(60);
    expect(next.players[0]!.exited).toBe(false);
    expect(next.current).toBe(1);
    fillerDeck(next);
    const p2b = next.players[1]!;
    p2b.hand = [addCard(p2b, 'lab-10')];
    next = play(next, 'p2', { type: 'move', cardUid: p2b.hand[0]!.uid });
    const p3b = next.players[2]!;
    p3b.hand = [addCard(p3b, 'lab-10')];
    next = play(next, 'p3', { type: 'move', cardUid: p3b.hand[0]!.uid });
    expect(next.current).toBe(0);
    const a2 = next.players[0]!;
    a2.hand = [addCard(a2, 'lab-40')];
    next = play(next, 'p1', { type: 'move', cardUid: a2.hand[0]!.uid });
    expect(next.players[0]!.exitDist).toBe(100);
    expect(next.players[0]!.exited).toBe(true);
    expect(next.endPhase).toBe(true);
    expect(next.firstExiter).toBe('p1');
    expect(next.players[0]!.exitBonus).toBe(true);
    expect(next.current).toBe(1);
    expect(next.log.some((l) => l.kind === 'end' && l.text.includes('Exit Bonus'))).toBe(true);
  });

  it('does not refresh hands after the End Phase has begun', () => {
    const s = mk(2);
    fillerDeck(s);
    const p2 = s.players[1]!;
    p2.hand = [addCard(p2, 'lab-10'), addCard(p2, 'lab-10'), addCard(p2, 'lab-10')];
    // Pretend player 1 just exited first.
    s.endPhase = true;
    s.firstExiter = 'p1';
    s.players[0]!.exited = true;
    s.players[0]!.exiting = true;
    s.players[0]!.exitBonus = true;
    s.current = 1;
    const before = p2.hand.map((c) => c.uid);
    const next = play(s, 'p2', { type: 'move', cardUid: before[0]! });
    expect(next.players[1]!.hand.map((c) => c.uid)).toHaveLength(2);
    expect(next.players[1]!.hand.map((c) => c.uid)).toEqual(before.slice(1));
    // The exited player is skipped, so player 2 acts again.
    expect(next.current).toBe(1);
    expect(next.turn).toBe(s.turn + 1);
  });

  it('blocks Labyrinth Cards and Small Treasure Rooms while a monster is present', () => {
    const s = mk(2);
    fillerDeck(s);
    const p = s.players[0]!;
    p.monster = { uid: 'm1', defId: 'mo-goblin', placedBy: 'p2' };
    p.labyrinth = [{ uid: 'l1', defId: 'lab-10' }];
    const lab = addCard(p, 'lab-20');
    const room = addCard(p, 'treasure-room');
    expect(() => play(s, 'p1', { type: 'move', cardUid: lab.uid })).toThrow(/blocks your labyrinth/i);
    expect(() => play(s, 'p1', { type: 'move', cardUid: room.uid })).toThrow(/blocks your labyrinth/i);
  });

  it('Diversion discards the blocking monster without a fight, counts as a labyrinth card, and allows the turn to finish', () => {
    const s = mk(2);
    fillerDeck(s);
    const p = s.players[0]!;
    p.labyrinth = [{ uid: 'l1', defId: 'lab-10' }];
    p.monster = { uid: 'm1', defId: 'mo-troll', placedBy: 'p2' };
    p.hand = [addCard(p, 'diversion')];
    const divUid = p.hand[0]!.uid;
    const next = play(s, 'p1', { type: 'move', cardUid: divUid });
    const after = next.players[0]!;
    expect(after.monster).toBeNull();
    expect(after.labyrinth.map((c) => c.defId)).toEqual(['lab-10', 'diversion']);
    expect(after.stats.labyrinthCards).toBe(1);
    expect(after.stats.monstersDefeated).toBe(0); // avoided, not defeated
    expect(next.discard.some((c) => c.uid === 'm1' && c.defId === 'mo-troll')).toBe(true);
    expect(after.hand).toHaveLength(5); // refreshed
    expect(next.current).toBe(1);
    expect(next.lastAction?.events[0]).toMatchObject({ kind: 'move', mode: 'diversion', discardedMonsterDefId: 'mo-troll' });
  });

  it('Diversion cannot be played without a monster', () => {
    const s = mk(2);
    const p = s.players[0]!;
    const div = addCard(p, 'diversion');
    expect(() => play(s, 'p1', { type: 'move', cardUid: div.uid })).toThrow(/while a monster/i);
  });

  it('Small Treasure Room advances 0 distance and draws a treasure', () => {
    const s = mk(2);
    fillerDeck(s);
    const p = s.players[0]!;
    p.labyrinth = [{ uid: 'l1', defId: 'lab-10' }];
    s.treasureDeck = ['tr-golden-statue'];
    p.hand = [addCard(p, 'treasure-room')];
    const next = play(s, 'p1', { type: 'move', cardUid: p.hand[0]!.uid });
    const after = next.players[0]!;
    expect(after.entryDist).toBe(0);
    expect(after.exiting).toBe(false);
    expect(after.treasures).toHaveLength(1);
    expect(after.treasures[0]!.defId).toBe('tr-golden-statue');
    expect(after.stats.labyrinthCards).toBe(1);
    expect(after.hand).toHaveLength(5);
    expect(next.current).toBe(1);
    expect(next.lastAction?.events[0]).toMatchObject({ kind: 'move', mode: 'treasureRoom' });
  });

  it('lets a returning player play a Small Treasure Room for another treasure', () => {
    const s = mk(2);
    fillerDeck(s);
    const p = s.players[0]!;
    p.exiting = true;
    p.entryDist = 100;
    p.exitDist = 20;
    s.treasureDeck = ['tr-ancient-texts'];
    p.hand = [addCard(p, 'treasure-room')];
    const next = play(s, 'p1', { type: 'move', cardUid: p.hand[0]!.uid });
    expect(next.players[0]!.exitDist).toBe(20); // no movement
    expect(next.players[0]!.treasures.map((t) => t.defId)).toEqual(['tr-ancient-texts']);
  });

  it('rejects moving with a card that is not in hand or is not a movement card', () => {
    const s = mk(2);
    const p = s.players[0]!;
    const character = addCard(p, 'ch-diane');
    expect(() => play(s, 'p1', { type: 'move', cardUid: 'nope' })).toThrow(/not in your hand/);
    expect(() => play(s, 'p1', { type: 'move', cardUid: character.uid })).toThrow(/not a Labyrinth Card/);
    expect(() => play(s, 'p1', { type: 'move', cardUid: 'nope' })).toThrow(GameError);
  });
});

// ---------------------------------------------------------------------------
// Treasures: maximum 2, OPEN rules, third-treasure discard
// ---------------------------------------------------------------------------

describe('treasure limit and OPEN rules', () => {
  it('draws a third treasure with a pending choice, then continues the turn after discarding the drawn card', () => {
    const s = mk(2);
    fillerDeck(s);
    const p = s.players[0]!;
    p.hand = [addCard(p, 'treasure-room')];
    addTreasure(p, 'tr-crown-of-kings');
    addTreasure(p, 'tr-golden-statue');
    s.treasureDeck = ['tr-holy-sword'];
    const roomUid = p.hand[0]!.uid;
    const mid = play(s, 'p1', { type: 'move', cardUid: roomUid });
    expect(mid.pending).toEqual({ type: 'treasureDiscard', playerId: 'p1', drawn: expect.objectContaining({ defId: 'tr-holy-sword' }) });
    expect(mid.current).toBe(0); // turn paused
    expect(mid.players[0]!.treasures).toHaveLength(2);
    // Public log must not reveal the hidden draw.
    expect(mid.log.some((l) => l.text.includes('Holy Sword'))).toBe(false);
    // The owner's view reveals all three options; the opponent's view reveals none.
    const mine = buildGameView(mid, 'p1').pending;
    expect(mine?.type).toBe('treasureDiscard');
    if (mine?.type === 'treasureDiscard') {
      expect(mine.options).toHaveLength(3);
      expect(mine.options!.every((o) => o.canDiscard)).toBe(true);
      expect(mine.options!.find((o) => o.isDrawn)?.defId).toBe('tr-holy-sword');
    }
    const theirs = buildGameView(mid, 'p2').pending;
    expect(theirs).toEqual({ type: 'treasureDiscard', playerId: 'p1' });
    // Another player cannot resolve it.
    expect(() => play(mid, 'p2', { type: 'resolveTreasureDiscard', discardUid: 't1' })).toThrow(/Waiting for Player 1/);
    const drawnUid = mid.pending!.type === 'treasureDiscard' ? mid.pending!.drawn.uid : '';
    const done = play(mid, 'p1', { type: 'resolveTreasureDiscard', discardUid: drawnUid });
    expect(done.pending).toBeNull();
    expect(done.players[0]!.treasures.map((t) => t.defId)).toEqual(['tr-crown-of-kings', 'tr-golden-statue']);
    expect(done.treasureDiscard.map((t) => t.defId)).toEqual(['tr-holy-sword']);
    expect(done.players[0]!.stats.treasuresDiscarded).toBe(1);
    expect(done.players[0]!.hand).toHaveLength(5); // refresh happened after resolution
    expect(done.current).toBe(1);
    // The pending resolution is its own action: the move was already broadcast when it paused.
    expect(done.lastAction?.events.map((e) => e.kind)).toEqual(['treasureDiscard']);
  });

  it('never allows an OPEN treasure to be discarded (neither owned nor newly drawn)', () => {
    const s = mk(2);
    fillerDeck(s);
    const p = s.players[0]!;
    p.hand = [addCard(p, 'treasure-room')];
    const princess = addTreasure(p, 'tr-princess'); // OPEN
    const crown = addTreasure(p, 'tr-crown-of-kings');
    s.treasureDeck = ['tr-pile-of-gold-coin']; // OPEN, heavy
    const mid = play(s, 'p1', { type: 'move', cardUid: p.hand[0]!.uid });
    expect(mid.pending?.type).toBe('treasureDiscard');
    const pv = buildGameView(mid, 'p1').pending!;
    if (pv.type !== 'treasureDiscard') throw new Error('expected treasureDiscard');
    const drawn = pv.options!.find((o) => o.isDrawn)!;
    expect(drawn).toMatchObject({ defId: 'tr-pile-of-gold-coin', open: true, canDiscard: false });
    expect(pv.options!.find((o) => o.uid === princess.uid)?.canDiscard).toBe(false);
    expect(pv.options!.find((o) => o.uid === crown.uid)?.canDiscard).toBe(true);
    expect(() => play(mid, 'p1', { type: 'resolveTreasureDiscard', discardUid: princess.uid })).toThrow(/OPEN/);
    expect(() => play(mid, 'p1', { type: 'resolveTreasureDiscard', discardUid: drawn.uid })).toThrow(/OPEN/);
    const done = play(mid, 'p1', { type: 'resolveTreasureDiscard', discardUid: crown.uid });
    expect(done.players[0]!.treasures.map((t) => t.defId).sort()).toEqual(['tr-pile-of-gold-coin', 'tr-princess']);
    expect(done.players[0]!.treasures.every((t) => t.revealed)).toBe(true);
    expect(done.treasureDiscard.map((t) => t.defId)).toEqual(['tr-crown-of-kings']);
    expect(done.current).toBe(1);
  });

  it('cannot draw at all when both treasures are OPEN (treasure room and treasure chest)', () => {
    const s = mk(2);
    fillerDeck(s);
    const p = s.players[0]!;
    addTreasure(p, 'tr-princess');
    addTreasure(p, 'tr-pile-of-gold-coin');
    s.treasureDeck = ['tr-holy-sword'];
    p.entryDist = 80;
    p.hand = [addCard(p, 'treasure-room')];
    let next = play(s, 'p1', { type: 'move', cardUid: p.hand[0]!.uid });
    expect(next.pending).toBeNull();
    expect(next.players[0]!.treasures).toHaveLength(2);
    expect(next.treasureDeck).toEqual(['tr-holy-sword']); // nothing drawn
    expect(next.current).toBe(1);
    expect(next.log.some((l) => /cannot draw a treasure/.test(l.text))).toBe(true);

    // Now reach the chest with both OPEN: still no draw, but the player flips to exit.
    const s2 = mk(2);
    fillerDeck(s2);
    const q = s2.players[0]!;
    addTreasure(q, 'tr-princess');
    addTreasure(q, 'tr-pile-of-silver-coin');
    s2.treasureDeck = ['tr-holy-sword'];
    q.entryDist = 95;
    q.hand = [addCard(q, 'lab-10')];
    const reached = play(s2, 'p1', { type: 'move', cardUid: q.hand[0]!.uid });
    expect(reached.players[0]!.exiting).toBe(true);
    expect(reached.players[0]!.treasures).toHaveLength(2);
    expect(reached.treasureDeck).toEqual(['tr-holy-sword']);
    expect(reached.pending).toBeNull();
    expect(reached.current).toBe(1);
  });

  it('pauses the turn when the chest draw is the third treasure, and resumes afterwards', () => {
    const s = mk(2);
    fillerDeck(s);
    const p = s.players[0]!;
    addTreasure(p, 'tr-crown-of-kings');
    addTreasure(p, 'tr-golden-statue');
    p.entryDist = 90;
    s.treasureDeck = ['tr-holy-sword'];
    p.hand = [addCard(p, 'lab-10')];
    const mid = play(s, 'p1', { type: 'move', cardUid: p.hand[0]!.uid });
    expect(mid.players[0]!.exiting).toBe(true);
    expect(mid.pending?.type).toBe('treasureDiscard');
    expect(mid.endPhase).toBe(false);
    const drawnUid = mid.pending!.type === 'treasureDiscard' ? mid.pending!.drawn.uid : '';
    const done = play(mid, 'p1', { type: 'resolveTreasureDiscard', discardUid: drawnUid });
    expect(done.players[0]!.treasures.map((t) => t.defId)).toEqual(['tr-crown-of-kings', 'tr-golden-statue']);
    expect(done.players[0]!.hand).toHaveLength(5);
    expect(done.current).toBe(1);
  });

  it('rejects discarding a treasure that is not one of the pending choices', () => {
    const s = mk(2);
    fillerDeck(s);
    const p = s.players[0]!;
    addTreasure(p, 'tr-crown-of-kings');
    addTreasure(p, 'tr-golden-statue');
    s.treasureDeck = ['tr-holy-sword'];
    p.hand = [addCard(p, 'treasure-room')];
    const mid = play(s, 'p1', { type: 'move', cardUid: p.hand[0]!.uid });
    expect(() => play(mid, 'p1', { type: 'resolveTreasureDiscard', discardUid: 'bogus' })).toThrow(/not one of your choices/);
  });
});

// ---------------------------------------------------------------------------
// Placing monsters
// ---------------------------------------------------------------------------

describe('placing a monster', () => {
  function setup() {
    const s = mk(3);
    fillerDeck(s);
    s.treasureDeck = [];
    const p1 = s.players[0]!;
    const p2 = s.players[1]!;
    const p3 = s.players[2]!;
    p2.labyrinth = [{ uid: 'p2-l1', defId: 'lab-10' }];
    p3.labyrinth = [{ uid: 'p3-l1', defId: 'treasure-room' }]; // a Small Treasure Room counts as a Labyrinth Card
    p1.hand = [addCard(p1, 'mo-wyvern')];
    return { s, p1, p2, p3 };
  }

  it('places a monster on a rival who has a Labyrinth Card (Small Treasure Room counts)', () => {
    const { s, p1, p3 } = setup();
    expect(legalMonsterTargets(s, p1).map((p) => p.id)).toEqual(['p2', 'p3']);
    const next = play(s, 'p1', { type: 'placeMonster', cardUid: p1.hand[0]!.uid, targetId: 'p3' });
    expect(next.players[2]!.monster).toMatchObject({ defId: 'mo-wyvern', placedBy: 'p1' });
    expect(next.players[0]!.stats.monstersPlaced).toBe(1);
    expect(next.players[0]!.hand).toHaveLength(5);
    expect(next.current).toBe(1);
    expect(next.lastAction?.events[0]).toMatchObject({ kind: 'placeMonster', targetId: 'p3', monsterDefId: 'mo-wyvern' });
  });

  it('rejects invalid targets: self, no labyrinth, already has a monster, exiting, exited', () => {
    const { s, p1, p2, p3 } = setup();
    const card = p1.hand[0]!.uid;
    expect(() => play(s, 'p1', { type: 'placeMonster', cardUid: card, targetId: 'p1' })).toThrow(/own labyrinth/);
    p3.labyrinth = [];
    expect(() => play(s, 'p1', { type: 'placeMonster', cardUid: card, targetId: 'p3' })).toThrow(/has not played a Labyrinth Card/);
    p2.monster = { uid: 'm0', defId: 'mo-kobold', placedBy: 'p3' };
    expect(() => play(s, 'p1', { type: 'placeMonster', cardUid: card, targetId: 'p2' })).toThrow(/already has a monster/);
    p2.monster = null;
    p2.exiting = true;
    p2.entryDist = 100;
    expect(() => play(s, 'p1', { type: 'placeMonster', cardUid: card, targetId: 'p2' })).toThrow(/on the way out/);
    p2.exiting = false;
    p2.exited = true;
    expect(() => play(s, 'p1', { type: 'placeMonster', cardUid: card, targetId: 'p2' })).toThrow(/already returned/);
    expect(legalMonsterTargets(s, p1)).toEqual([]);
  });

  it('cannot place a non-monster card or from another player’s hand', () => {
    const { s, p1, p2 } = setup();
    const lab = addCard(p1, 'lab-10');
    expect(() => play(s, 'p1', { type: 'placeMonster', cardUid: lab.uid, targetId: 'p2' })).toThrow(/Only a Monster Card/);
    p2.hand = [addCard(p2, 'mo-goblin')];
    expect(() => play(s, 'p1', { type: 'placeMonster', cardUid: p2.hand[0]!.uid, targetId: 'p2' })).toThrow(/not in your hand/);
  });

  it('cannot target a player who is already returning, even with a fresh labyrinth', () => {
    const { s, p1, p2, p3 } = setup();
    p2.exiting = true;
    // Only P1's monster is in hand, and P2 (returning) and P3 (already has a monster) are both invalid targets.
    p3.monster = { uid: 'm9', defId: 'mo-kobold', placedBy: 'p1' };
    expect(legalMonsterTargets(s, p1)).toEqual([]);
    expect(hasOtherAction(s, p1)).toBe(false);
    expect(() => play(s, 'p1', { type: 'placeMonster', cardUid: p1.hand[0]!.uid, targetId: 'p2' })).toThrow(/on the way out/);
  });
});

// ---------------------------------------------------------------------------
// Battling
// ---------------------------------------------------------------------------

describe('battles', () => {
  function battleSetup(monsterId = 'mo-dragon') {
    const s = mk(2);
    fillerDeck(s, 40);
    const p = s.players[0]!;
    p.labyrinth = [{ uid: 'l1', defId: 'lab-10' }];
    p.monster = { uid: 'm1', defId: monsterId, placedBy: 'p2' };
    p.hand = [];
    return { s, p };
  }

  it('dice sum distribution is a proper probability distribution', () => {
    const d1 = diceSumDistribution(1);
    expect(d1).toHaveLength(7);
    expect(d1[1]).toBeCloseTo(1 / 6);
    const d2 = diceSumDistribution(2);
    expect(d2[2]).toBeCloseTo(1 / 36);
    expect(d2[7]).toBeCloseTo(6 / 36);
    expect(d2.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(diceSumDistribution(0)).toEqual([1]);
  });

  it('wins a dice battle, rolls a die per die, discards the participants and the monster, and refreshes', () => {
    const { s, p } = battleSetup('mo-goblin'); // strength 10
    const diane = addCard(p, 'ch-diane'); // 6D+2 → minimum 8 ... use Zeldran too? Diane alone vs 10 is not guaranteed.
    void diane;
    const strong = addCard(p, 'ch-arjaruk'); // 6D+3 → min 9
    const strong2 = addCard(p, 'ch-canaan'); // 5D+3 → min 8 → combined min 17 ≥ 10 guaranteed
    const preview = previewBattle(s, 'p1', [strong.uid, strong2.uid]);
    expect(preview.kind).toBe('dice');
    expect(preview.dice).toBe(11);
    expect(preview.flatBonus).toBe(6);
    expect(preview.minTotal).toBe(17);
    expect(preview.effectivePower).toBe(10);
    expect(preview.winChance).toBe(1);
    const next = play(s, 'p1', { type: 'battle', cardUids: [strong.uid, strong2.uid] });
    const after = next.players[0]!;
    expect(after.monster).toBeNull();
    expect(after.stats.monstersDefeated).toBe(1);
    expect(after.hand).toHaveLength(5);
    expect(next.discard.map((c) => c.defId)).toEqual(expect.arrayContaining(['ch-arjaruk', 'ch-canaan', 'mo-goblin']));
    expect(next.discard).toHaveLength(3);
    const ev = next.lastAction?.events[0]!;
    expect(ev.kind).toBe('battle');
    if (ev.kind === 'battle') {
      expect(ev.won).toBe(true);
      expect(ev.via).toBe('dice');
      expect(ev.characters).toHaveLength(2);
      expect(ev.characters[0]!.rolls).toHaveLength(6);
      expect(ev.characters[1]!.rolls).toHaveLength(5);
      for (const r of [...ev.characters[0]!.rolls, ...ev.characters[1]!.rolls]) {
        expect(r).toBeGreaterThanOrEqual(1);
        expect(r).toBeLessThanOrEqual(6);
      }
      const sumA = ev.characters[0]!.rolls.reduce((a, b) => a + b, 0) + 3;
      const sumB = ev.characters[1]!.rolls.reduce((a, b) => a + b, 0) + 3;
      expect(ev.total).toBe(sumA + sumB);
      expect(ev.total).toBeGreaterThanOrEqual(10);
    }
    expect(next.current).toBe(1);
  });

  it('loses a dice battle, leaves the monster in place, and still discards the characters', () => {
    const { s, p } = battleSetup('mo-dragon'); // strength 25
    const shing = addCard(p, 'ch-shing'); // 1D → max 6 < 25
    const preview = previewBattle(s, 'p1', [shing.uid]);
    expect(preview.winChance).toBe(0);
    const next = play(s, 'p1', { type: 'battle', cardUids: [shing.uid] });
    const after = next.players[0]!;
    expect(after.monster).toMatchObject({ defId: 'mo-dragon' });
    expect(after.stats.monstersDefeated).toBe(0);
    expect(next.discard.filter((c) => c.defId === 'ch-shing')).toHaveLength(1);
    expect(next.discard.some((c) => c.defId === 'mo-dragon')).toBe(false);
    expect(next.current).toBe(1);
    expect(after.hand).toHaveLength(5);
    const ev = next.lastAction?.events[0]!;
    if (ev.kind === 'battle') expect(ev.won).toBe(false);
  });

  it('validates battle selections through previewBattle and applyAction', () => {
    const { s, p } = battleSetup('mo-goblin');
    const shing = addCard(p, 'ch-shing');
    const cleric = addCard(p, 'cleric');
    const lab = addCard(p, 'lab-10');
    expect(previewBattle(s, 'p1', []).kind).toBe('invalid');
    expect(() => play(s, 'p1', { type: 'battle', cardUids: [] })).toThrow(/Select at least one Character Card/);
    expect(previewBattle(s, 'p1', [cleric.uid]).kind).toBe('invalid'); // Cleric vs a living monster
    expect(() => play(s, 'p1', { type: 'battle', cardUids: [cleric.uid] })).toThrow(/only be used against an Undead/);
    expect(previewBattle(s, 'p1', [lab.uid]).kind).toBe('invalid');
    expect(previewBattle(s, 'p1', [shing.uid, cleric.uid]).kind).toBe('invalid');
    expect(() => play(s, 'p1', { type: 'battle', cardUids: [shing.uid, 'missing'] })).toThrow(/not in your hand/);
    expect(previewBattle(s, 'p1', [shing.uid]).kind).toBe('dice');
  });

  it('allows Character Cards to fight an Undead normally (dice battle)', () => {
    const { s, p } = battleSetup('mo-skeleton'); // 8, undead
    const zeldran = addCard(p, 'ch-zeldran'); // 3D+3 → min 6; add Joan 2D+2 → min 4 → total min 10 ≥ 8
    const joan = addCard(p, 'ch-joan');
    const preview = previewBattle(s, 'p1', [zeldran.uid, joan.uid]);
    expect(preview.kind).toBe('dice');
    expect(preview.winChance).toBe(1);
    const next = play(s, 'p1', { type: 'battle', cardUids: [zeldran.uid, joan.uid] });
    expect(next.players[0]!.monster).toBeNull();
    expect(next.players[0]!.stats.monstersDefeated).toBe(1);
    const ev = next.lastAction?.events[0]!;
    if (ev.kind === 'battle') expect(ev.via).toBe('dice');
  });

  it('a Cleric banishes an Undead monster on its own and can be healed back by a second Cleric', () => {
    const { s, p } = battleSetup('mo-dullahan'); // 21, undead
    const c1 = addCard(p, 'cleric');
    const c2 = addCard(p, 'cleric');
    const extra = addCard(p, 'ch-shing');
    const preview = previewBattle(s, 'p1', [c1.uid]);
    expect(preview).toMatchObject({ kind: 'cleric', winChance: 1, effectivePower: 21 });
    // Mixing a Cleric with characters is rejected.
    expect(previewBattle(s, 'p1', [c1.uid, extra.uid]).kind).toBe('invalid');
    expect(() => play(s, 'p1', { type: 'battle', cardUids: [c1.uid, extra.uid] })).toThrow(/on its own/);
    const mid = play(s, 'p1', { type: 'battle', cardUids: [c1.uid] });
    const afterBattle = mid.players[0]!;
    expect(afterBattle.monster).toBeNull();
    expect(afterBattle.stats.monstersDefeated).toBe(1);
    expect(mid.discard.map((c) => c.uid)).toEqual(expect.arrayContaining([c1.uid, 'm1']));
    expect(afterBattle.hand.map((c) => c.uid)).toEqual(expect.arrayContaining([c2.uid, extra.uid]));
    expect(mid.pending?.type).toBe('heal');
    expect(mid.current).toBe(0); // paused for healing
    // View: only the actor sees the healing choices.
    const mine = buildGameView(mid, 'p1').pending!;
    if (mine.type !== 'heal') throw new Error('expected heal');
    expect(mine.clerics?.map((c) => c.uid)).toEqual([c2.uid]);
    expect(mine.used?.map((c) => c.uid)).toEqual([c1.uid]);
    expect(buildGameView(mid, 'p2').pending).toEqual({ type: 'heal', playerId: 'p1' });
    // Resolve: spend c2 to bring c1 back.
    const done = play(mid, 'p1', { type: 'resolveHeal', heal: true, returnUid: c1.uid, clericUid: c2.uid });
    const after = done.players[0]!;
    expect(after.hand.map((c) => c.uid)).toContain(c1.uid);
    expect(after.hand.map((c) => c.uid)).not.toContain(c2.uid);
    expect(done.discard.map((c) => c.uid)).toContain(c2.uid);
    expect(done.discard.map((c) => c.uid)).not.toContain(c1.uid);
    expect(done.pending).toBeNull();
    expect(after.hand).toHaveLength(5); // refreshed after resolution
    expect(done.current).toBe(1);
    expect(done.lastAction?.events.map((e) => e.kind)).toEqual(['heal']);
  });

  it('healing can be declined and requires valid choices', () => {
    const { s, p } = battleSetup('mo-skeleton');
    const c1 = addCard(p, 'cleric');
    const c2 = addCard(p, 'cleric');
    const other = addCard(p, 'ch-shing');
    const mid = play(s, 'p1', { type: 'battle', cardUids: [c1.uid] });
    expect(mid.pending?.type).toBe('heal');
    expect(() => play(mid, 'p1', { type: 'resolveHeal', heal: true, returnUid: c1.uid, clericUid: other.uid })).toThrow(/not in your hand/);
    expect(() => play(mid, 'p1', { type: 'resolveHeal', heal: true, returnUid: other.uid, clericUid: c2.uid })).toThrow(/not used in this battle/);
    expect(() => play(mid, 'p1', { type: 'resolveHeal', heal: true, returnUid: c1.uid })).toThrow(/which Cleric/);
    const done = play(mid, 'p1', { type: 'resolveHeal', heal: false });
    expect(done.pending).toBeNull();
    expect(done.players[0]!.hand.map((c) => c.uid)).toContain(c2.uid);
    expect(done.players[0]!.hand).toHaveLength(5);
    expect(done.current).toBe(1);
    expect(done.lastAction?.events.map((e) => e.kind)).toEqual(['heal']);
  });

  it('a Cleric used alone against an Undead with no second Cleric in hand does not pause for healing', () => {
    const { s, p } = battleSetup('mo-zombie');
    const c1 = addCard(p, 'cleric');
    addCard(p, 'ch-shing');
    const next = play(s, 'p1', { type: 'battle', cardUids: [c1.uid] });
    expect(next.pending).toBeNull();
    expect(next.players[0]!.monster).toBeNull();
    expect(next.current).toBe(1);
    expect(next.players[0]!.hand).toHaveLength(5);
  });

  it('an undead-kill treasure banishes an Undead without characters, is revealed and kept, and needs no heal', () => {
    const { s, p } = battleSetup('mo-jack-o-lantern');
    const amulet = addTreasure(p, 'tr-ancient-amulet'); // hidden until used
    const cleric = addCard(p, 'cleric');
    const preview = previewBattle(s, 'p1', []);
    expect(preview).toMatchObject({ kind: 'treasure', winChance: 1, effectivePower: 14 });
    const next = play(s, 'p1', { type: 'battle', cardUids: [] });
    const after = next.players[0]!;
    expect(after.monster).toBeNull();
    expect(after.stats.monstersDefeated).toBe(1);
    expect(after.treasures[0]).toMatchObject({ uid: amulet.uid, revealed: true });
    expect(after.hand.map((c) => c.uid)).toContain(cleric.uid); // untouched
    expect(next.discard.map((c) => c.defId)).toEqual(['mo-jack-o-lantern']);
    expect(next.pending).toBeNull();
    expect(next.current).toBe(1);
    const ev = next.lastAction?.events[0]!;
    if (ev.kind === 'battle') {
      expect(ev.via).toBe('treasure');
      expect(ev.undeadKillTreasureDefId).toBe('tr-ancient-amulet');
      expect(ev.characters).toEqual([]);
    }
    // Opponents now see the revealed treasure.
    expect(buildGameView(next, 'p2').players[0]!.treasures[0]).toMatchObject({ defId: 'tr-ancient-amulet', revealed: true });
  });

  it('two undead-kill treasures and a Cleric are all legal answers to an Undead; empty selection without either is not', () => {
    const { s, p } = battleSetup('mo-zombie');
    const shing = addCard(p, 'ch-shing');
    addTreasure(p, 'tr-holy-grail');
    expect(previewBattle(s, 'p1', []).kind).toBe('treasure');
    expect(previewBattle(s, 'p1', [shing.uid]).kind).toBe('dice'); // choosing dice instead is allowed
    // Without treasure or Cleric, an empty selection is rejected.
    const s2 = battleSetup('mo-skeleton');
    addCard(s2.p, 'ch-shing');
    expect(previewBattle(s2.s, 'p1', []).kind).toBe('invalid');
    expect(() => play(s2.s, 'p1', { type: 'battle', cardUids: [] })).toThrow(/Select at least one Character Card/);
  });

  it('assigns class-bonus treasures to matching characters, stacks them, reveals used ones, and leaves others hidden', () => {
    const { s, p } = battleSetup('mo-dragon'); // 25
    const diane = addCard(p, 'ch-diane'); // Fighter 6D+2
    const chichina = addCard(p, 'ch-chichina'); // Fighter 6D
    const tamron = addCard(p, 'ch-tamron'); // Fighter 6D+1
    const shing = addCard(p, 'ch-shing'); // Thief 1D
    const spear = addTreasure(p, 'tr-thunder-spear'); // Fighter +3
    const axe = addTreasure(p, 'tr-burning-axe'); // Fighter or Dwarf +2
    const sword = addTreasure(p, 'tr-holy-sword'); // Fighter +3
    const dagger = addTreasure(p, 'tr-moonlight-dagger'); // Thief or Fighter +2
    const grimoire = addTreasure(p, 'tr-magic-grimoire'); // Magic User +3 — no Magic User selected
    const assign = assignClassBonusTreasures(p, [diane, chichina, tamron, shing]);
    expect(assign.map((a) => a.amount).sort()).toEqual([2, 2, 3, 3]);
    const forecast = previewBattle(s, 'p1', [diane.uid, chichina.uid, tamron.uid]);
    expect(forecast.kind).toBe('dice');
    expect(forecast.dice).toBe(18);
    expect(forecast.flatBonus).toBe(2 + 0 + 1 + 10); // printed bonuses + all matching treasures (3+2+3+2)
    expect(forecast.minTotal).toBe(31); // 18 + 13
    expect(forecast.winChance).toBe(1);
    expect(forecast.treasureBonuses).toHaveLength(4);
    const next = play(s, 'p1', { type: 'battle', cardUids: [diane.uid, chichina.uid, tamron.uid] });
    const after = next.players[0]!;
    expect(after.monster).toBeNull();
    expect(after.treasures.find((t) => t.uid === spear.uid)!.revealed).toBe(true);
    expect(after.treasures.find((t) => t.uid === axe.uid)!.revealed).toBe(true);
    expect(after.treasures.find((t) => t.uid === sword.uid)!.revealed).toBe(true);
    expect(after.treasures.find((t) => t.uid === dagger.uid)!.revealed).toBe(true);
    expect(after.treasures.find((t) => t.uid === grimoire.uid)!.revealed).toBe(false);
    const ev = next.lastAction?.events[0]!;
    if (ev.kind === 'battle') {
      expect(ev.won).toBe(true);
      expect(ev.total).toBeGreaterThanOrEqual(25);
      expect(ev.characters.reduce((n, c) => n + c.treasureBonus, 0)).toBe(10);
      expect(ev.treasureBonuses).toHaveLength(4);
    }
  });

  it('a matching treasure applies once even with only one matching character, and no matching class means no bonus and no reveal', () => {
    const { s, p } = battleSetup('mo-giant-rat'); // 6
    const diane = addCard(p, 'ch-diane'); // min 8 ≥ 6 → guaranteed win
    const spear = addTreasure(p, 'tr-thunder-spear');
    const grimoire = addTreasure(p, 'tr-magic-grimoire');
    const forecast = previewBattle(s, 'p1', [diane.uid]);
    expect(forecast.flatBonus).toBe(2 + 3); // Diane's +2 and the Spear +3 (not the Grimoire)
    expect(forecast.minTotal).toBe(11);
    expect(forecast.treasureBonuses.map((b) => b.defId)).toEqual(['tr-thunder-spear']);
    const next = play(s, 'p1', { type: 'battle', cardUids: [diane.uid] });
    const after = next.players[0]!;
    expect(after.treasures.find((t) => t.uid === spear.uid)!.revealed).toBe(true);
    expect(after.treasures.find((t) => t.uid === grimoire.uid)!.revealed).toBe(false);

    // No matching character at all: the Grimoire stays hidden and adds nothing.
    const s2 = battleSetup('mo-giant-rat');
    const d2 = addCard(s2.p, 'ch-diane');
    const g2 = addTreasure(s2.p, 'tr-magic-grimoire');
    const f2 = previewBattle(s2.s, 'p1', [d2.uid]);
    expect(f2.flatBonus).toBe(2);
    expect(f2.treasureBonuses).toEqual([]);
    const n2 = play(s2.s, 'p1', { type: 'battle', cardUids: [d2.uid] });
    expect(n2.players[0]!.treasures.find((t) => t.uid === g2.uid)!.revealed).toBe(false);
  });

  it('Princess reduces the monster’s fighting strength by 2 in your battles', () => {
    const { s, p } = battleSetup('mo-dragon'); // 25
    const princess = addTreasure(p, 'tr-princess'); // OPEN
    expect(monsterPowerModifier(p)).toBe(2);
    const diane = addCard(p, 'ch-diane'); // 6D+2
    addCard(p, 'ch-chichina');
    const forecast = previewBattle(s, 'p1', [diane.uid]);
    expect(forecast.kind).toBe('dice');
    expect(forecast.monsterPower).toBe(25);
    expect(forecast.monsterPenalty).toBe(2);
    expect(forecast.effectivePower).toBe(23);
    expect(forecast.winChance).toBeGreaterThan(0.5);
    expect(forecast.winChance).toBeLessThan(0.6);
    // Without the Princess the same single Diane roll would need 25.
    const s2 = battleSetup('mo-dragon');
    const d2 = addCard(s2.p, 'ch-diane');
    const f2 = previewBattle(s2.s, 'p1', [d2.uid]);
    expect(f2.effectivePower).toBe(25);
    expect(forecast.winChance).toBeGreaterThan(f2.winChance);
    void princess;
    void p;
  });

  it('has no accumulated damage: a lost battle leaves the monster at full strength', () => {
    const { s, p } = battleSetup('mo-ogre'); // 16
    const shing = addCard(p, 'ch-shing');
    const next = play(s, 'p1', { type: 'battle', cardUids: [shing.uid] });
    expect(next.players[0]!.monster).toMatchObject({ defId: 'mo-ogre' });
    expect(next.players[1]!.hand.length).toBe(5);
    // Same monster strength the next time it is previewed.
    const nextP = next.players[1]!;
    nextP.monster = { ...next.players[0]!.monster! };
    const c = addCard(nextP, 'ch-shing');
    // (previewBattle works for any seated player)
    const forecast = previewBattle(next, 'p2', [c.uid]);
    expect(forecast.effectivePower).toBe(16);
    void s;
  });
});

// ---------------------------------------------------------------------------
// Traps
// ---------------------------------------------------------------------------

describe('Traps', () => {
  const normalCards = ['lab-10', 'lab-20', 'lab-30', 'lab-40', 'treasure-room'];

  it('keeps only 1 card after refreshing when no Thief is held', () => {
    const s = mk(2);
    const p = s.players[0]!;
    p.entryDist = 0;
    // Hand of 3 before the action; refresh draws 2: a Trap and a Labyrinth.
    p.hand = [addCard(p, 'lab-10'), addCard(p, 'treasure-room'), addCard(p, 'lab-20')];
    const discardMe = p.hand[2]!;
    s.deck = [...Array(10).fill('diversion'), 'lab-30', 'trap']; // top = 'trap', then 'lab-30'
    const mid = play(s, 'p1', { type: 'discard', cardUids: [discardMe.uid] });
    const afterDraw = mid.players[0]!;
    expect(afterDraw.hand).toHaveLength(5);
    expect(afterDraw.stats.trapsDrawn).toBe(1);
    expect(mid.pending).toEqual({ type: 'trap', playerId: 'p1' });
    expect(mid.current).toBe(0); // paused
    expect(buildGameView(mid, 'p2').pending).toEqual({ type: 'trap', playerId: 'p1' });
    // Other players cannot act.
    expect(() => play(mid, 'p2', { type: 'discard', cardUids: [] })).toThrow(/Waiting for Player 1/);
    const keep = afterDraw.hand.find((c) => c.defId === 'lab-30')!;
    const done = play(mid, 'p1', { type: 'resolveTrap', keepUid: keep.uid });
    const after = done.players[0]!;
    expect(after.hand).toEqual([keep]);
    expect(after.hand).toHaveLength(1);
    expect(done.discard.filter((c) => c.defId === 'trap')).toHaveLength(1);
    expect(done.discard.filter((c) => c.uid === keep.uid)).toHaveLength(0);
    expect(done.pending).toBeNull();
    expect(done.current).toBe(1); // now the turn passes
    expect(done.turn).toBe(2);
    // Trap keep/refresh events belong to the discard action that drew the Trap; the resolution reports trapResolved.
    expect(mid.lastAction?.events.map((e) => e.kind)).toEqual(['discard', 'trap']);
    expect(done.lastAction?.events.map((e) => e.kind)).toEqual(['trapResolved']);
  });

  it('only accepts a card from hand as the kept card', () => {
    const s = mk(2);
    const p = s.players[0]!;
    p.hand = [addCard(p, 'lab-10')];
    s.deck = [...Array(8).fill('lab-20'), 'trap', 'lab-40'];
    const mid = play(s, 'p1', { type: 'discard', cardUids: [] });
    expect(mid.pending?.type).toBe('trap');
    expect(() => play(mid, 'p1', { type: 'resolveTrap', keepUid: 'nope' })).toThrow(/one card from your hand/);
    expect(() => play(mid, 'p1', { type: 'move', cardUid: mid.players[0]!.hand[0]!.uid })).toThrow(/Resolve the Trap first/);
  });

  it('a Thief in hand ignores the Trap: Traps are discarded, nothing else is lost, and no decision pauses the turn', () => {
    const s = mk(2);
    fill(s);
    const p = s.players[0]!;
    p.hand = [addCard(p, 'ch-shing'), addCard(p, 'lab-10'), addCard(p, 'lab-20')]; // refreshes 2 cards
    s.deck = [...Array(8).fill('diversion'), 'trap', 'trap']; // top two are both Traps
    const next = play(s, 'p1', { type: 'discard', cardUids: [] });
    const after = next.players[0]!;
    expect(next.pending).toBeNull();
    expect(after.hand).toHaveLength(3); // 5 in hand − 2 traps discarded
    expect(after.hand.some((c) => c.defId === 'trap')).toBe(false);
    expect(after.hand.some((c) => c.defId === 'ch-shing')).toBe(true);
    expect(after.stats.trapsDrawn).toBe(2);
    expect(next.discard.filter((c) => c.defId === 'trap')).toHaveLength(2);
    expect(next.current).toBe(1);
    const ev = next.lastAction?.events.find((e) => e.kind === 'trap');
    expect(ev).toMatchObject({ kind: 'trap', negatedByThief: true, trapsDrawn: 2 });
    void normalCards;
  });

  it('multiple Traps without a Thief still just mean "keep 1 card"', () => {
    const s = mk(2);
    fill(s);
    const p = s.players[0]!;
    p.hand = [addCard(p, 'lab-10'), addCard(p, 'lab-20'), addCard(p, 'lab-30'), addCard(p, 'lab-40')]; // refreshes 1 card
    s.deck = [...Array(8).fill('diversion'), 'lab-10', 'trap', 'trap']; // top card is a Trap
    const mid = play(s, 'p1', { type: 'discard', cardUids: [] });
    expect(mid.pending?.type).toBe('trap');
    expect(mid.players[0]!.stats.trapsDrawn).toBe(1);
    const keep = mid.players[0]!.hand.find((c) => c.defId === 'lab-40')!;
    const done = play(mid, 'p1', { type: 'resolveTrap', keepUid: keep.uid });
    expect(done.players[0]!.hand).toEqual([keep]);
    expect(done.discard.filter((c) => c.defId === 'trap')).toHaveLength(1);
    expect(done.discard).toHaveLength(4); // 4 other cards discarded
    expect(done.current).toBe(1);
  });
});

function fill(s: GameState): void {
  fillerDeck(s);
}

// ---------------------------------------------------------------------------
// Discard action and End Phase rules
// ---------------------------------------------------------------------------

describe('discard action and End Phase', () => {
  it('discards any number (including 0) and refreshes to 5', () => {
    const s = mk(2);
    fillerDeck(s);
    const p = s.players[0]!;
    p.hand = [addCard(p, 'lab-10'), addCard(p, 'lab-20'), addCard(p, 'lab-30')];
    const next = play(s, 'p1', { type: 'discard', cardUids: [p.hand[0]!.uid, p.hand[1]!.uid] });
    expect(next.players[0]!.hand).toHaveLength(5);
    expect(next.players[0]!.hand.some((c) => c.uid === p.hand[0]!.uid)).toBe(false);
    expect(next.discard).toHaveLength(2);
    expect(next.current).toBe(1);

    const s2 = mk(2);
    fillerDeck(s2);
    const p2 = s2.players[0]!;
    p2.hand = [addCard(p2, 'lab-10')];
    const next2 = play(s2, 'p1', { type: 'discard', cardUids: [] });
    expect(next2.players[0]!.hand).toHaveLength(5); // drew 4
    expect(next2.current).toBe(1);
    expect(next2.lastAction?.events[0]).toMatchObject({ kind: 'discard', count: 0 });
  });

  it('rejects cards that are not in hand or duplicate uids', () => {
    const s = mk(2);
    const p = s.players[0]!;
    p.hand = [addCard(p, 'lab-10')];
    expect(() => play(s, 'p1', { type: 'discard', cardUids: ['nope'] })).toThrow(/not in your hand/);
    expect(() => play(s, 'p1', { type: 'discard', cardUids: [p.hand[0]!.uid, p.hand[0]!.uid] })).toThrow(/twice/);
  });

  it('in the End Phase, discarding 0 is allowed when another action exists, but at least 1 card must go when nothing else is possible', () => {
    const s = mk(2);
    fillerDeck(s);
    s.endPhase = true;
    s.firstExiter = 'p2';
    s.players[1]!.exited = true;
    s.players[1]!.exiting = true;
    const p = s.players[0]!;

    // With a Labyrinth Card in hand, another action exists → discard 0 is fine.
    p.hand = [addCard(p, 'lab-10')];
    expect(hasOtherAction(s, p)).toBe(true);
    let next = play(s, 'p1', { type: 'discard', cardUids: [] });
    expect(next.players[0]!.hand).toHaveLength(1); // no refresh in End Phase
    expect(next.current).toBe(0); // P2 exited, so P1 goes again

    // Only useless cards (a Trap, a Monster with no legal target): must discard at least 1.
    const s2 = mk(2);
    fillerDeck(s2);
    s2.endPhase = true;
    s2.firstExiter = 'p2';
    s2.players[1]!.exited = true;
    s2.players[1]!.exiting = true;
    const q = s2.players[0]!;
    q.hand = [addCard(q, 'trap'), addCard(q, 'mo-goblin')];
    expect(hasOtherAction(s2, q)).toBe(false);
    expect(() => play(s2, 'p1', { type: 'discard', cardUids: [] })).toThrow(/at least 1 card/);
    const done = play(s2, 'p1', { type: 'discard', cardUids: [q.hand[0]!.uid] });
    expect(done.players[0]!.hand).toHaveLength(1); // no refresh
    // More cards remain, so the game continues with the same player.
    expect(done.phase).toBe('playing');
    expect(done.current).toBe(0);
    void next;
  });

  it('ends the game when the remaining players have no cards in hand during the End Phase', () => {
    const s = mk(2);
    fillerDeck(s);
    s.endPhase = true;
    s.firstExiter = 'p2';
    s.players[1]!.exited = true;
    s.players[1]!.exiting = true;
    s.players[1]!.exitBonus = true;
    s.players[1]!.entryDist = 100;
    s.players[1]!.exitDist = 100;
    s.treasureDeck = [];
    const p = s.players[0]!;
    p.entryDist = 30; // never reached the chest
    p.hand = [addCard(p, 'trap')];
    const done = play(s, 'p1', { type: 'discard', cardUids: [p.hand[0]!.uid] });
    expect(done.phase).toBe('finished');
    expect(done.scores).not.toBeNull();
    expect(winnersFromScores(done.scores!)).toEqual(['p2']);
    expect(done.scores![0]!.total).toBe(0); // never reached the chest
    expect(done.scores![1]!.exitBonus).toBe(100);
  });

  it('ends the game as soon as everyone has exited', () => {
    const s = mk(2);
    fillerDeck(s);
    const p1 = s.players[0]!;
    const p2 = s.players[1]!;
    // P2 already exited first earlier: the End Phase has begun.
    s.endPhase = true;
    s.firstExiter = 'p2';
    p2.exited = true;
    p2.exiting = true;
    p2.exitBonus = true;
    p2.entryDist = 100;
    p2.exitDist = 100;
    s.treasureDeck = [];
    p1.exiting = true;
    p1.entryDist = 100;
    p1.exitDist = 80;
    p1.hand = [addCard(p1, 'lab-20')];
    const done = play(s, 'p1', { type: 'move', cardUid: p1.hand[0]!.uid });
    expect(done.players[0]!.exited).toBe(true);
    expect(done.phase).toBe('finished');
    expect(done.firstExiter).toBe('p2'); // bonus stays with the first exiter
    expect(done.players[0]!.exitBonus).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Turn order / errors
// ---------------------------------------------------------------------------

describe('turn enforcement', () => {
  it('rejects out-of-turn actions, unknown players, and actions after game over', () => {
    const s = mk(2);
    const p1Card = s.players[0]!.hand[0]!;
    expect(() => play(s, 'p2', { type: 'discard', cardUids: [] })).toThrow(/not your turn/);
    expect(() => play(s, 'ghost', { type: 'discard', cardUids: [] })).toThrow(/not a player/);
    const finished = structuredClone(s);
    finished.phase = 'finished';
    expect(() => play(finished, 'p1', { type: 'discard', cardUids: [p1Card.uid] })).toThrow(/already over/);
    expect(() => play(s, 'p1', { type: 'resolveTrap', keepUid: p1Card.uid })).toThrow(/no decision pending/);
  });

  it('rejects a pending decision type that does not match the pending prompt', () => {
    const s = mk(2);
    fillerDeck(s);
    const p = s.players[0]!;
    p.hand = [addCard(p, 'lab-10')];
    s.deck = [...Array(8).fill('lab-20'), 'trap', 'lab-20'];
    const mid = play(s, 'p1', { type: 'discard', cardUids: [] });
    expect(mid.pending?.type).toBe('trap');
    expect(() => play(mid, 'p1', { type: 'resolveHeal', heal: false })).toThrow(/Resolve the Trap first/);
    expect(() => play(mid, 'p1', { type: 'discard', cardUids: [] })).toThrow(/Resolve the Trap first/);
  });
});

// ---------------------------------------------------------------------------
// Victory Judgment
// ---------------------------------------------------------------------------

describe('Victory Judgment', () => {
  it('reproduces the rulebook examples (Silver 400, Nine 430, Moon 250)', () => {
    const s = mk(3);
    const [silver, nine, moon] = s.players as [PlayerState, PlayerState, PlayerState];

    // Silver: Crown of Kings 300 + Exit Bonus 100, enter 100 exit 100.
    silver.exiting = true; silver.exited = true; silver.exitBonus = true; silver.entryDist = 100; silver.exitDist = 100;
    addTreasure(silver, 'tr-crown-of-kings', true);

    // Nine: Holy Sword 300 + Ancient Talisman (Ancient Amulet) 150, enter 100 exit 110 → 10 excess × 2 = 20 penalty.
    nine.exiting = true; nine.exited = true; nine.entryDist = 100; nine.exitDist = 110;
    addTreasure(nine, 'tr-holy-sword', true);
    addTreasure(nine, 'tr-ancient-amulet', true);

    // Moon: Pile of Gold Coin 300 (+10 return distance) + Mithril Armour 250, enter 100, exit 80.
    //      Return target = 110 → 30 short × 10 = 300 penalty → 550 − 300 = 250.
    moon.exiting = true; moon.exited = false; moon.entryDist = 100; moon.exitDist = 80;
    addTreasure(moon, 'tr-pile-of-gold-coin');
    addTreasure(moon, 'tr-mithril-armour');

    expect(returnDistanceModifier(moon)).toBe(10);
    expect(returnTarget(moon)).toBe(110);

    finishGame(s);
    expect(s.phase).toBe('finished');
    const byId = Object.fromEntries(s.scores!.map((r) => [r.playerId, r]));
    expect(byId['p1']).toMatchObject({ treasures: 300, exitBonus: 100, penalty: 0, penaltyKind: 'none', total: 400 });
    expect(byId['p2']).toMatchObject({ treasures: 450, exitBonus: 0, penalty: 20, penaltyKind: 'excess', total: 430 });
    expect(byId['p3']).toMatchObject({ treasures: 550, exitBonus: 0, penalty: 300, penaltyKind: 'shortage', total: 250, base: 250 });
    expect(winnersFromScores(s.scores!)).toEqual(['p2']);
  });

  it('scores a player who never reached the chest 0 regardless of treasures, and applies the ×2 / ×10 penalties', () => {
    const s = mk(3);
    const [a, b, c] = s.players as [PlayerState, PlayerState, PlayerState];
    // A: reached the chest, overshot the exit by 10 → (exit 110 vs 100) 20g penalty.
    a.exiting = true; a.exited = true; a.entryDist = 100; a.exitDist = 110;
    addTreasure(a, 'tr-crown-of-kings', true);
    // B: reached the chest, short by 10 → 100g penalty.
    b.exiting = true; b.entryDist = 100; b.exitDist = 90;
    addTreasure(b, 'tr-golden-statue', true);
    // C: never reached the chest but somehow holds a treasure (e.g. Small Treasure Room) → score 0.
    c.exiting = false; c.entryDist = 60; c.exitDist = 0;
    addTreasure(c, 'tr-princess');
    finishGame(s);
    const byId = Object.fromEntries(s.scores!.map((r) => [r.playerId, r]));
    expect(byId['p1']).toMatchObject({ reachedChest: true, penaltyKind: 'excess', penalty: 20, total: 280 });
    expect(byId['p2']).toMatchObject({ reachedChest: true, penaltyKind: 'shortage', penalty: 100, total: 100 });
    expect(byId['p3']).toMatchObject({ reachedChest: false, treasures: 0, penalty: 0, base: 0, total: 0 });
  });

  it('never lets a score go below 0', () => {
    const s = mk(2);
    const p = s.players[0]!;
    p.exiting = true; p.entryDist = 100; p.exitDist = 40; // 60 short → 600 penalty
    addTreasure(p, 'tr-ancient-texts', true); // ≤ 300g
    finishGame(s);
    expect(s.scores![0]!.penalty).toBe(600);
    expect(s.scores![0]!.base).toBe(0);
    expect(s.scores![0]!.total).toBe(0);
  });

  it('rolls dice-value treasures at Victory Judgment, including the negative-value floor and the Goddess Statue table', () => {
    // Deterministic rolls come from the seeded rng; every seed must satisfy the formulas.
    for (let seed = 1; seed <= 40; seed++) {
      const s = mk(2, seed);
      const p = s.players[0]!;
      p.exiting = true; p.exited = true; p.entryDist = 100; p.exitDist = 100;
      addTreasure(p, 'tr-ancient-texts'); // 1D × 50
      addTreasure(p, 'tr-goddess-statue'); // 1–4 → 300, 5–6 → 100
      finishGame(s);
      const row = s.scores![0]!;
      const texts = row.treasureLines.find((l) => l.defId === 'tr-ancient-texts')!;
      const goddess = row.treasureLines.find((l) => l.defId === 'tr-goddess-statue')!;
      const m = /1D=\[(\d)\] = (\d) × 50 = (\d+)g/.exec(texts.rollText);
      expect(m).not.toBeNull();
      const rolled = Number(m![1]);
      expect(rolled).toBeGreaterThanOrEqual(1);
      expect(rolled).toBeLessThanOrEqual(6);
      expect(texts.value).toBe(rolled * 50);
      const g = /1D=(\d) → (\d+)g/.exec(goddess.rollText)!;
      const gr = Number(g[1]);
      expect(goddess.value).toBe(gr >= 1 && gr <= 4 ? 300 : 100);
      expect(row.treasures).toBe(texts.value + goddess.value);
    }
  });

  it('floors a negative dice treasure at 0g (Book of Contraindications, Demon Statue)', () => {
    // Find rng states that roll two 1s (2D×40−100 = −20 → 0) and five 1s (5D×20−200 = −100 → 0).
    let foundBook = false;
    for (let rngState = 1; rngState < 5000 && !foundBook; rngState++) {
      const s = mk(2);
      s.rngState = rngState;
      const v = computeTreasureValue(s, { uid: 't', defId: 'tr-book-of-contraindications', revealed: false });
      if (v.value === 0) {
        expect(v.rollText).toMatch(/2D=\[1,1\] = 2 × 40 − 100 = 0g \(floored at 0\)/);
        foundBook = true;
      } else {
        expect(v.value).toBeGreaterThan(0);
      }
    }
    expect(foundBook).toBe(true);
    let foundDemon = false;
    for (let rngState = 1; rngState < 5000 && !foundDemon; rngState++) {
      const s = mk(2);
      s.rngState = rngState;
      const v = computeTreasureValue(s, { uid: 't', defId: 'tr-demon-statue', revealed: false });
      if (v.value === 0) {
        expect(v.rollText).toMatch(/^5D=\[[\d,]+\] = \d+ × 20 − 200 = 0g/);
        foundDemon = true;
      }
    }
    expect(foundDemon).toBe(true);
  });

  it('applies optional rewards (+100g) to sole leaders only, and ties score nothing', () => {
    const s = mk(3, 55, { rewardKeys: ['monstersDefeated', 'monstersPlaced', 'trapsDrawn', 'treasuresDiscarded'] });
    const [a, b, c] = s.players as [PlayerState, PlayerState, PlayerState];
    for (const p of [a, b, c]) {
      p.exiting = true; p.exited = true; p.entryDist = 100; p.exitDist = 100;
    }
    addTreasure(a, 'tr-crown-of-kings', true);
    addTreasure(b, 'tr-crown-of-kings', true);
    addTreasure(c, 'tr-crown-of-kings', true);
    a.stats.monstersDefeated = 3;
    b.stats.monstersDefeated = 1;
    c.stats.monstersDefeated = 1;
    a.stats.monstersPlaced = 2; b.stats.monstersPlaced = 2; // tie → nobody
    b.stats.trapsDrawn = 2; // sole leader → b +100
    c.stats.treasuresDiscarded = 1; // sole leader → c +100
    finishGame(s);
    const byId = Object.fromEntries(s.scores!.map((r) => [r.playerId, r]));
    expect(byId['p1']).toMatchObject({ rewardTotal: 100, total: 400 });
    expect(byId['p1']!.rewards.map((r) => r.key)).toEqual(['monstersDefeated']);
    expect(byId['p2']).toMatchObject({ rewardTotal: 100, total: 400 });
    expect(byId['p2']!.rewards.map((r) => r.key)).toEqual(['trapsDrawn']);
    expect(byId['p3']).toMatchObject({ rewardTotal: 100, total: 400 });
    expect(byId['p3']!.rewards.map((r) => r.key)).toEqual(['treasuresDiscarded']);
    expect(winnersFromScores(s.scores!)).toEqual(['p1', 'p2', 'p3']); // three-way tie
  });

  it('ignores disabled reward categories and rewards players who never reached the chest', () => {
    const s = mk(2, 77, { rewardKeys: ['monstersPlaced'] });
    const [a, b] = s.players as [PlayerState, PlayerState];
    a.exiting = true; a.exited = true; a.entryDist = 100; a.exitDist = 100;
    a.stats.monstersDefeated = 5; // not enabled
    b.entryDist = 40; // never reached the chest
    b.stats.monstersPlaced = 4; // enabled, sole leader
    finishGame(s);
    const byId = Object.fromEntries(s.scores!.map((r) => [r.playerId, r]));
    expect(byId['p1']).toMatchObject({ rewards: [], rewardTotal: 0, total: 0 });
    expect(byId['p2']).toMatchObject({ reachedChest: false, base: 0, rewardTotal: 100, total: 100 });
  });

  it('normalizes reward keys (dedupe, drop unknown, canonical order)', () => {
    const s = createGame(players(2), { seed: 5, rewardKeys: ['trapsDrawn' as const, 'bogus' as never, 'monstersDefeated', 'trapsDrawn'] });
    expect(s.rewardKeys).toEqual(['monstersDefeated', 'trapsDrawn']);
  });
});
