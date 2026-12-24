import { applyAction, buildGameView, createGame, finishGame } from './engine';
import { TREASURE } from './data/cards';
import type { GameState, PlayerState } from './types';

const players = () => [
  { id: 'alice', name: 'Alice' },
  { id: 'bob', name: 'Bob' },
  { id: 'carol', name: 'Carol' },
];

function fresh(seed = 202): GameState {
  const s = createGame(players(), { seed, rewardKeys: ['monstersDefeated'] });
  s.deck = [...Array(40).fill('diversion')];
  return s;
}

describe('buildGameView — hidden information', () => {
  it('shows only the viewer’s own hand; spectators see no hand at all', () => {
    const s = fresh();
    const alice = buildGameView(s, 'alice');
    const bob = buildGameView(s, 'bob');
    const spec = buildGameView(s, 'spectator-1');

    expect(alice.me).toBe('alice');
    expect(alice.players[0]!.isMe).toBe(true);
    expect(alice.players[0]!.hand).toHaveLength(5);
    expect(alice.players[0]!.hand).toEqual(s.players[0]!.hand);
    // Opponents: hand count only.
    expect(alice.players[1]!.hand).toEqual([]);
    expect(alice.players[1]!.handCount).toBe(5);
    expect(alice.players[1]!.isMe).toBe(false);
    expect(bob.players[0]!.hand).toEqual([]);
    expect(bob.players[1]!.hand).toEqual(s.players[1]!.hand);

    expect(spec.players.every((p) => !p.isMe)).toBe(true);
    expect(spec.players.every((p) => p.hand.length === 0 && p.handCount === 5)).toBe(true);
    expect(spec.me).toBe('spectator-1');

    // The serialised view for Bob never contains Alice's hand defIds in a way that reveals them.
    const aliceDefs = s.players[0]!.hand.map((c) => c.defId);
    const bobJson = JSON.stringify(bob.players[0]!.hand);
    expect(bobJson).toBe('[]');
    expect(aliceDefs.length).toBe(5);
  });

  it('hides face-down treasures from opponents but shows them to their owner; revealed and OPEN treasures are public', () => {
    const s = fresh();
    const alice = s.players[0]!;
    alice.treasures = [
      { uid: 't1', defId: 'tr-crown-of-kings', revealed: false }, // hidden
      { uid: 't2', defId: 'tr-holy-sword', revealed: true }, // revealed by a battle
      { uid: 't3', defId: 'tr-princess', revealed: true }, // OPEN
    ];
    const mine = buildGameView(s, 'alice').players[0]!.treasures;
    expect(mine).toEqual([
      { uid: 't1', revealed: false, open: false, defId: 'tr-crown-of-kings' },
      { uid: 't2', revealed: true, open: false, defId: 'tr-holy-sword' },
      { uid: 't3', revealed: true, open: true, defId: 'tr-princess' },
    ]);
    const theirs = buildGameView(s, 'bob').players[0]!.treasures;
    expect(theirs).toEqual([
      { uid: 't1', revealed: false, open: false, defId: null },
      { uid: 't2', revealed: true, open: false, defId: 'tr-holy-sword' },
      { uid: 't3', revealed: true, open: true, defId: 'tr-princess' },
    ]);
    // Even the treasure count and OPEN flag of a hidden card are public knowledge; the identity is not.
    const spec = buildGameView(s, 'spec').players[0]!.treasures;
    expect(spec[0]!.defId).toBeNull();
  });

  it('does not leak a face-down treasure draw through the log, events, or opponents’ views', () => {
    const s = fresh(55);
    const alice = s.players[0]!;
    alice.entryDist = 95;
    alice.hand = [{ uid: 'xlab', defId: 'lab-10' }];
    s.treasureDeck = ['tr-mysterious-map']; // hidden draw
    const next = applyAction(s, 'alice', { type: 'move', cardUid: 'xlab' });
    expect(next.players[0]!.treasures[0]).toMatchObject({ defId: 'tr-mysterious-map', revealed: false });

    const bobView = buildGameView(next, 'bob');
    const bobJson = JSON.stringify(bobView);
    expect(bobJson).not.toContain('mysterious-map');
    expect(bobJson).not.toContain('Mysterious Map');
    // Log entries and events also stay silent about the card.
    expect(JSON.stringify(bobView.log)).not.toContain('Mysterious');
    expect(JSON.stringify(bobView.lastAction)).not.toContain('mysterious');

    // Alice's own view shows the card in her collection (not anywhere public).
    const aliceView = buildGameView(next, 'alice');
    expect(aliceView.players[0]!.treasures[0]).toMatchObject({ defId: 'tr-mysterious-map', revealed: false });
    expect(JSON.stringify(aliceView.lastAction)).not.toContain('mysterious');
  });

  it('exposes pending treasure-discard options only to the player who must decide', () => {
    const s = fresh();
    const alice = s.players[0]!;
    alice.treasures = [
      { uid: 'ta', defId: 'tr-crown-of-kings', revealed: false },
      { uid: 'tb', defId: 'tr-princess', revealed: true },
    ];
    s.treasureDeck = ['tr-golden-statue'];
    alice.hand = [{ uid: 'xroom', defId: 'treasure-room' }];
    const mid = applyAction(s, 'alice', { type: 'move', cardUid: 'xroom' });
    expect(mid.pending?.type).toBe('treasureDiscard');

    const mine = buildGameView(mid, 'alice').pending!;
    if (mine.type !== 'treasureDiscard') throw new Error('expected treasureDiscard');
    expect(mine.options).toHaveLength(3);
    expect(mine.options!.find((o) => o.uid === 'tb')).toMatchObject({ open: true, canDiscard: false });
    expect(mine.options!.find((o) => o.isDrawn)).toMatchObject({ defId: 'tr-golden-statue', canDiscard: true });

    const bobs = buildGameView(mid, 'bob');
    expect(bobs.pending).toEqual({ type: 'treasureDiscard', playerId: 'alice' });
    const bobJson = JSON.stringify(bobs);
    expect(bobJson).not.toContain('golden-statue');
    expect(bobJson).not.toContain('crown-of-kings');
    expect(JSON.stringify(buildGameView(mid, 'spectator').pending)).toBe('{"type":"treasureDiscard","playerId":"alice"}');
  });

  it('exposes healing choices only to the player who must decide', () => {
    const s = fresh();
    const alice = s.players[0]!;
    alice.labyrinth = [{ uid: 'l1', defId: 'lab-10' }];
    alice.monster = { uid: 'm1', defId: 'mo-skeleton', placedBy: 'bob' };
    alice.hand = [
      { uid: 'cA', defId: 'cleric' },
      { uid: 'cB', defId: 'cleric' },
    ];
    const mid = applyAction(s, 'alice', { type: 'battle', cardUids: ['cA'] });
    expect(mid.pending?.type).toBe('heal');
    const mine = buildGameView(mid, 'alice').pending!;
    if (mine.type !== 'heal') throw new Error('expected heal');
    expect(mine.clerics).toEqual([{ uid: 'cB', defId: 'cleric' }]);
    expect(mine.used).toEqual([{ uid: 'cA', defId: 'cleric' }]);
    expect(buildGameView(mid, 'bob').pending).toEqual({ type: 'heal', playerId: 'alice' });
    expect(JSON.stringify(buildGameView(mid, 'bob').pending)).not.toContain('cleric');
  });

  it('sanitizes a Cleric banish heal prompt the same way', () => {
    const s = fresh();
    const alice = s.players[0]!;
    alice.monster = { uid: 'm1', defId: 'mo-zombie', placedBy: 'bob' };
    alice.hand = [
      { uid: 'c1', defId: 'cleric' },
      { uid: 'c2', defId: 'cleric' },
      { uid: 'c3', defId: 'cleric' },
    ];
    const mid = applyAction(s, 'alice', { type: 'battle', cardUids: ['c1'] });
    const mine = buildGameView(mid, 'alice').pending!;
    if (mine.type !== 'heal') throw new Error('expected heal');
    expect(mine.clerics?.map((c) => c.uid)).toEqual(['c2', 'c3']);
    expect(mine.used?.map((c) => c.uid)).toEqual(['c1']);
  });
});

describe('buildGameView — public state', () => {
  it('reports distances, return targets, monsters, stats, deck counts, turn and flags', () => {
    const s = fresh(9);
    const alice = s.players[0]!;
    alice.exiting = true;
    alice.entryDist = 100;
    alice.exitDist = 60;
    alice.monster = { uid: 'm1', defId: 'mo-goblin', placedBy: 'bob' };
    alice.treasures = [{ uid: 't1', defId: 'tr-pile-of-gold-coin', revealed: true }];
    alice.stats.labyrinthCards = 4;
    const bob = s.players[1]!;
    bob.labyrinth = [{ uid: 'l1', defId: 'lab-10' }];
    bob.entryDist = 10;

    const view = buildGameView(s, 'bob');
    expect(view.started).toBe(true);
    expect(view.gameId).toBe(s.gameId);
    expect(view.current).toBe(0);
    expect(view.currentPlayerId).toBe('alice');
    expect(view.turn).toBe(1);
    expect(view.phase).toBe('playing');
    expect(view.endPhase).toBe(false);
    expect(view.threshold).toBe(100);
    expect(view.rewardKeys).toEqual(['monstersDefeated']);
    expect(view.deckCount).toBe(s.deck.length);
    expect(view.discardCount).toBe(0);
    expect(view.treasureDeckCount).toBe(s.treasureDeck.length);
    expect(view.treasureDiscardCount).toBe(0);
    expect(view.scores).toBeNull();
    expect(view.winners).toEqual([]);

    const a = view.players[0]!;
    expect(a.entryDist).toBe(100);
    expect(a.exitDist).toBe(60);
    expect(a.returnMod).toBe(10);
    expect(a.returnTarget).toBe(110);
    expect(a.exiting).toBe(true);
    expect(a.exited).toBe(false);
    expect(a.monster).toEqual({ uid: 'm1', defId: 'mo-goblin', placedBy: 'bob' });
    expect(a.placedByName).toBe('Bob');
    expect(a.stats.labyrinthCards).toBe(4);
    expect(a.treasures[0]).toEqual({ uid: 't1', revealed: true, open: true, defId: 'tr-pile-of-gold-coin' });
    const b = view.players[1]!;
    expect(b.labyrinth).toEqual([{ uid: 'l1', defId: 'lab-10' }]);
    expect(b.returnMod).toBe(0);
    expect(b.returnTarget).toBe(10);
    expect(b.placedByName).toBeUndefined();
  });

  it('includes lastAction events and log entries for everyone', () => {
    const s = fresh();
    const alice = s.players[0]!;
    alice.hand = [{ uid: 'x1', defId: 'lab-20' }];
    const next = applyAction(s, 'alice', { type: 'move', cardUid: 'x1' });
    const bob = buildGameView(next, 'bob');
    expect(bob.lastAction?.seq).toBe(next.actionSeq);
    expect(bob.lastAction?.playerId).toBe('alice');
    expect(bob.lastAction?.events[0]).toMatchObject({ kind: 'move', defId: 'lab-20', mode: 'enter', entryDist: 20 });
    expect(bob.log.at(-1)?.text).toMatch(/Alice advances 20/);
  });

  it('returns score rows and winners after the game finishes', () => {
    const s = fresh();
    const [alice, bob, carol] = s.players as [PlayerState, PlayerState, PlayerState];
    for (const p of [alice, bob, carol]) {
      p.exiting = true;
      p.exited = true;
      p.entryDist = 100;
      p.exitDist = 100;
    }
    alice.treasures = [{ uid: 'a1', defId: 'tr-crown-of-kings', revealed: true }];
    bob.treasures = [{ uid: 'b1', defId: 'tr-crown-of-kings', revealed: true }];
    carol.treasures = [{ uid: 'c1', defId: 'tr-golden-statue', revealed: true }];
    alice.exitBonus = true;
    s.firstExiter = 'alice';
    s.endPhase = true;
    // finishGame is the reducer's terminal transition; the earlier tests drive
    // it through real actions, this one calls it directly on the crafted end state.
    finishGame(s);
    const view = buildGameView(s, 'bob');
    expect(view.phase).toBe('finished');
    expect(view.scores).toHaveLength(3);
    expect(view.winners).toEqual(['alice']); // 300 + 100 exit bonus; Bob 300; Carol 200 (Golden Statue)
    expect(view.scores![0]).toMatchObject({ playerId: 'alice', total: 400, exitBonus: 100 });
    expect(TREASURE['tr-golden-statue']!.value).toBe(200);
  });

  it('returns defensive copies (mutating a view never changes the game state)', () => {
    const s = fresh();
    const view = buildGameView(s, 'alice');
    view.players[0]!.entryDist = 999;
    view.players[0]!.hand.length = 0;
    view.log.length = 0;
    expect(s.players[0]!.entryDist).toBe(0);
    expect(s.players[0]!.hand).toHaveLength(5);
    expect(s.log.length).toBeGreaterThan(0);
  });
});
