import {
  applyAction,
  botAction,
  buildGameView,
  createGame,
  hasOtherAction as engineHasOtherAction,
  previewBattle,
  REWARD_DEFS,
  TREASURE,
  TREASURE_DEFS,
} from '@mm/game-core';
import type { GameState, GameView, PlayerView } from '@mm/game-core';
import * as L from './gameLogic';

function twoPlayerGame(seed = 42): GameState {
  return createGame(
    [
      { id: 'alice', name: 'Alice' },
      { id: 'bobby', name: 'Bobby' },
    ],
    { seed },
  );
}

function botPlayers(n: number) {
  return Array.from({ length: n }, (_, i) => ({ id: `b${i + 1}`, name: `Bot ${i + 1}`, isBot: true }));
}

describe('view helpers', () => {
  it('identifies me, spectators, turns and pending ownership', () => {
    const s = twoPlayerGame();
    const va = buildGameView(s, 'alice');
    const vb = buildGameView(s, 'bobby');
    const vs = buildGameView(s, 'watcher');
    expect(L.myPlayer(va)?.id).toBe('alice');
    expect(L.myPlayer(vs)).toBeUndefined();
    expect(L.isSpectator(va)).toBe(false);
    expect(L.isSpectator(vs)).toBe(true);
    expect(L.isMyTurn(va)).toBe(true);
    expect(L.isMyTurn(vb)).toBe(false);
    expect(L.isMyTurn(vs)).toBe(false);
    expect(L.myPending(va)).toBeNull();
    expect(L.currentActorId(va)).toBe('alice');
    expect(L.playerName(va, 'alice')).toBe('Alice');
    expect(L.playerName(va, 'nobody')).toBe('Player');

    // A pending prompt for Alice: not "my turn" any more, and the actor is the pending player.
    const pending: GameView = {
      ...va,
      pending: { type: 'trap', playerId: 'alice' },
    };
    expect(L.myPending(pending)?.type).toBe('trap');
    expect(L.isMyTurn(pending)).toBe(false);
    expect(L.currentActorId(pending)).toBe('alice');
    expect(L.myPending({ ...va, pending: { type: 'trap', playerId: 'bobby' } })).toBeNull();
  });
});

describe('movement & placement legality', () => {
  const s = twoPlayerGame();
  const view = buildGameView(s, 'alice');
  const base = L.myPlayer(view)!;

  function withMonster(me: PlayerView, defId = 'mo-goblin'): PlayerView {
    return { ...me, monster: { uid: 'm1', defId, placedBy: 'bobby' } };
  }

  it('allows Labyrinth Cards and Small Treasure Rooms only when no monster blocks the way', () => {
    expect(L.canPlayMoveNow(base, 'lab-10')).toEqual({ ok: true });
    expect(L.canPlayMoveNow(base, 'treasure-room')).toEqual({ ok: true });
    const blocked = withMonster(base);
    expect(L.canPlayMoveNow(blocked, 'lab-40')).toMatchObject({ ok: false });
    expect(L.canPlayMoveNow(blocked, 'lab-40').hint).toMatch(/Goblin blocks your labyrinth/);
    expect(L.canPlayMoveNow(blocked, 'treasure-room').ok).toBe(false);
    expect(L.canPlayMoveNow(blocked, 'diversion')).toEqual({ ok: true });
    expect(L.canPlayMoveNow(base, 'diversion').ok).toBe(false);
    expect(L.canPlayMoveNow(base, 'ch-diane').ok).toBe(false);
    expect(L.canPlayMoveNow({ ...base, exited: true }, 'lab-10').ok).toBe(false);
    expect(L.canPlayMoveNow(base, 'no-such-card').ok).toBe(false);
  });

  it('lists legal monster targets: rival with a Labyrinth Card, no monster, not returning', () => {
    const rival = view.players[1]!;
    const build = (over: Partial<PlayerView>): GameView => ({ ...view, players: [base, { ...rival, ...over }] });
    expect(L.legalMonsterTargets(view, base)).toHaveLength(0); // rival has played nothing yet
    const withLab = build({ labyrinth: [{ uid: 'l1', defId: 'lab-10' }] });
    expect(L.legalMonsterTargets(withLab, base).map((t) => t.id)).toEqual(['bobby']);
    expect(L.legalMonsterTargets(build({ labyrinth: [{ uid: 'l1', defId: 'lab-10' }], exiting: true }), base)).toHaveLength(0);
    expect(L.legalMonsterTargets(build({ labyrinth: [{ uid: 'l1', defId: 'lab-10' }], exited: true }), base)).toHaveLength(0);
    expect(L.legalMonsterTargets(build({ labyrinth: [{ uid: 'l1', defId: 'lab-10' }], monster: { uid: 'x', defId: 'mo-kobold', placedBy: 'alice' } }), base)).toHaveLength(0);
    expect(L.legalMonsterTargets(build({ labyrinth: [{ uid: 'l1', defId: 'treasure-room' }] }), base)).toHaveLength(1);
  });

  it('counts monster cards in hand and undead-kill treasures from the view', () => {
    const me: PlayerView = {
      ...base,
      hand: [
        { uid: 'a', defId: 'mo-goblin' },
        { uid: 'b', defId: 'ch-diane' },
        { uid: 'c', defId: 'mo-dragon' },
      ],
      treasures: [
        { uid: 't1', defId: 'tr-ancient-amulet', revealed: false, open: false },
        { uid: 't2', defId: 'tr-crown-of-kings', revealed: false, open: false },
      ],
    };
    expect(L.monsterCardsInHand(me).map((c) => c.defId)).toEqual(['mo-goblin', 'mo-dragon']);
    expect(L.hasUndeadKill(view, me)).toBe(true);
    expect(L.undeadKillTreasure(me)?.uid).toBe('t1');
    expect(L.undeadKillTreasure({ ...me, treasures: [{ uid: 'x', defId: null, revealed: false, open: false }] })).toBeUndefined();
  });

  it('discardZeroAllowed mirrors the End Phase rule', () => {
    expect(L.discardZeroAllowed(view, base)).toBe(true);
    const endView: GameView = { ...view, endPhase: true };
    const withLab: PlayerView = { ...base, hand: [{ uid: 'l', defId: 'lab-10' }] };
    expect(L.discardZeroAllowed(endView, withLab)).toBe(true);
    const onlyTrap: PlayerView = { ...base, hand: [{ uid: 't', defId: 'trap' }] };
    expect(L.hasOtherAction(endView, onlyTrap)).toBe(false);
    expect(L.discardZeroAllowed(endView, onlyTrap)).toBe(false);
  });
});

describe('hasOtherAction parity with the engine', () => {
  it('matches the engine for every player at every step of several bot games', () => {
    let checked = 0;
    for (const seed of [3, 5, 8, 13]) {
      let s = createGame(botPlayers(4), {
        seed,
        rewardKeys: ['monstersDefeated', 'monstersPlaced', 'labyrinthCards', 'trapsDrawn', 'treasuresDiscarded'],
        shortGame: seed === 13,
      });
      for (let step = 0; step < 900 && s.phase !== 'finished'; step++) {
        for (const p of s.players) {
          const view = buildGameView(s, p.id);
          const vp = L.myPlayer(view)!;
          expect(L.hasOtherAction(view, vp), `seed ${seed} step ${step} ${p.id}`).toBe(engineHasOtherAction(s, p));
          checked += 1;
        }
        const actorId = s.pending ? s.pending.playerId : s.players[s.current]!.id;
        s = applyAction(s, actorId, botAction(s, actorId));
      }
      expect(s.phase).toBe('finished');
    }
    expect(checked).toBeGreaterThan(500);
  });
});

describe('battle selection & forecast', () => {
  const s = twoPlayerGame();
  const view = buildGameView(s, 'alice');
  const base = L.myPlayer(view)!;
  const cards = {
    diane: { uid: 'c1', defId: 'ch-diane' },
    tamron: { uid: 'c2', defId: 'ch-tamron' },
    cleric1: { uid: 'k1', defId: 'cleric' },
    cleric2: { uid: 'k2', defId: 'cleric' },
    lab: { uid: 'l1', defId: 'lab-10' },
    monster: { uid: 'm1', defId: 'mo-goblin' },
  };
  const hero: PlayerView = {
    ...base,
    monster: { uid: 'x1', defId: 'mo-zombie', placedBy: 'bobby' }, // Undead 11
    hand: [cards.diane, cards.tamron, cards.cleric1, cards.cleric2, cards.lab],
    treasures: [],
  };
  const living: PlayerView = { ...hero, monster: { uid: 'x2', defId: 'mo-goblin', placedBy: 'bobby' } };

  it('toggles Character Cards freely against a living monster (Clerics are not selectable)', () => {
    expect(L.battleSelectable(living, cards.diane)).toBe(true);
    expect(L.battleSelectable(living, cards.cleric1)).toBe(false);
    expect(L.battleSelectable(living, cards.lab)).toBe(false);
    expect(L.battleSelectable({ ...living, monster: null }, cards.diane)).toBe(false);
    let sel = L.toggleBattleSelection(living, [], cards.diane);
    expect(sel).toEqual(['c1']);
    sel = L.toggleBattleSelection(living, sel, cards.tamron);
    expect(sel).toEqual(['c1', 'c2']);
    sel = L.toggleBattleSelection(living, sel, cards.diane);
    expect(sel).toEqual(['c2']);
    expect(L.toggleBattleSelection(living, sel, cards.cleric1)).toEqual(['c2']); // not selectable
    expect(L.toggleBattleSelection(living, sel, cards.lab)).toEqual(['c2']);
  });

  it('keeps a Cleric alone against an Undead and lets a Character replace it', () => {
    expect(L.battleSelectable(hero, cards.cleric1)).toBe(true);
    expect(L.toggleBattleSelection(hero, [], cards.cleric1)).toEqual(['k1']);
    expect(L.toggleBattleSelection(hero, ['c1', 'c2'], cards.cleric1)).toEqual(['k1']); // Cleric always goes alone
    expect(L.toggleBattleSelection(hero, ['k1'], cards.cleric2)).toEqual(['k2']); // swapping Cleric
    expect(L.toggleBattleSelection(hero, ['k1'], cards.cleric1)).toEqual([]); // toggling off
    expect(L.toggleBattleSelection(hero, ['k1'], cards.diane)).toEqual(['c1']); // Character replaces Cleric
  });

  it('formats win chances for the forecast', () => {
    expect(L.formatChance(1)).toBe('100%');
    expect(L.formatChance(0.999999)).toBe('100%');
    expect(L.formatChance(0)).toBe('0%');
    expect(L.formatChance(0.5)).toBe('50%');
    expect(L.formatChance(0.876)).toBe('88%');
  });

  it('battleForecast on the sanitized view equals the engine forecast across bot games', () => {
    let compared = 0;
    for (const seed of [2, 7, 11, 21]) {
      let s = createGame(botPlayers(4), { seed });
      for (let step = 0; step < 700 && s.phase !== 'finished'; step++) {
        for (const p of s.players) {
          if (!p.monster) continue;
          const viewP = buildGameView(s, p.id);
          const vp = L.myPlayer(viewP)!;
          const uids = p.hand.map((c) => c.uid);
          const selections: string[][] = [
            [],
            [...uids],
            uids.slice(0, 1),
            uids.slice(0, 2),
            uids.filter((u) => p.hand.find((c) => c.uid === u)?.defId === 'cleric'),
            uids.filter((u) => p.hand.find((c) => c.uid === u)?.defId === 'cleric').slice(0, 1),
          ];
          for (const sel of selections) {
            expect(L.battleForecast(vp, sel), `seed ${seed} step ${step}`).toEqual(previewBattle(s, p.id, sel));
            compared += 1;
          }
        }
        const actorId = s.pending ? s.pending.playerId : s.players[s.current]!.id;
        s = applyAction(s, actorId, botAction(s, actorId));
      }
    }
    expect(compared).toBeGreaterThan(100);
  });
});

describe('display helpers', () => {
  it('ranks scores with shared ranks for ties', () => {
    const rows = [
      { id: 'a', total: 300 },
      { id: 'b', total: 520 },
      { id: 'c', total: 300 },
      { id: 'd', total: 100 },
    ];
    const ranked = L.rankScores(rows);
    expect(ranked.map((r) => [r.id, r.rank])).toEqual([
      ['b', 1],
      ['a', 2],
      ['c', 2],
      ['d', 4],
    ]);
  });

  it('describes every adventure and treasure card', () => {
    const info = L.cardInfo('ch-diane')!;
    expect(info).toMatchObject({ name: 'Diane', category: 'Fighter', stat: '6D+2 · Fighter', kind: 'adventure', copies: 1 });
    expect(info.text).toMatch(/6D\+2/);
    expect(L.cardInfo('mo-skeleton')).toMatchObject({ category: 'Monster · Undead', stat: 'Fighting strength 8 · Undead', power: 8, undead: true });
    expect(L.cardInfo('lab-30')).toMatchObject({ category: 'Labyrinth · 30', stat: 'Distance 30', copies: 10 });
    expect(L.cardInfo('treasure-room')).toMatchObject({ name: 'Small Treasure Room', copies: 10 });
    expect(L.cardInfo('diversion')).toMatchObject({ name: 'Diversion', copies: 5 });
    const sword = L.cardInfo('tr-holy-sword')!;
    expect(sword).toMatchObject({ name: 'Holy Sword', category: 'Battle Treasure', stat: '300g', kind: 'treasure' });
    expect(L.cardInfo('tr-pile-of-gold-coin')).toMatchObject({ category: 'OPEN Treasure', stat: '300g', open: true });
    expect(L.cardInfo('tr-mysterious-map')?.stat).toBe('3D × 20g');
    expect(L.cardInfo('tr-book-of-contraindications')?.stat).toBe('2D × 40g − 100g');
    expect(L.cardInfo('tr-goddess-statue')?.stat).toBe('1D: 300g / 100g');
    expect(L.cardInfo('nope')).toBeNull();
    for (const t of TREASURE_DEFS) expect(L.cardInfo(t.id)?.name).toBe(t.name);
    expect(TREASURE['tr-princess']?.open).toBe(true);
  });

  it('exposes reward labels for every reward key', () => {
    for (const r of REWARD_DEFS) expect(L.rewardLabel(r.key)).toBe(r.label);
  });
});

describe('cardInfo & friends on raw views', () => {
  it('returns the right info for Cleric and traps', () => {
    expect(L.cardInfo('cleric')).toMatchObject({ category: 'Cleric', stat: 'Special Character Card' });
    expect(L.cardInfo('trap')).toMatchObject({ category: 'Trap', stat: 'Hand hazard' });
    expect(L.kindLabel('missing')).toBe('Card');
    expect(L.statLine('missing')).toBe('');
  });
});
