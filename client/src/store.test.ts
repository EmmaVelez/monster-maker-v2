import { buildGameView, createGame, TREASURE } from '@mm/game-core';
import type { GameState, GameView, PlayerState, RoomView } from '@mm/game-core';

// The store touches window.localStorage / window.setTimeout; provide a tiny stub
// before importing it (the module is loaded dynamically so the stub exists first).
let useStore: typeof import('./store').useStore;
let DEFAULT_LOCAL_SETUP: typeof import('./store').DEFAULT_LOCAL_SETUP;

beforeAll(async () => {
  const store: Record<string, string> = {};
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => (k in store ? store[k]! : null),
      setItem: (k: string, v: string) => {
        store[k] = String(v);
      },
      removeItem: (k: string) => {
        delete store[k];
      },
    },
    // Shrink auto-dismiss timers so no real 4–6s timers linger after the tests.
    setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, Math.min(ms ?? 0, 25)),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  };
  const mod = await import('./store');
  useStore = mod.useStore;
  DEFAULT_LOCAL_SETUP = mod.DEFAULT_LOCAL_SETUP;
});

beforeEach(() => {
  useStore.setState({
    status: 'connected',
    room: null,
    view: null,
    roomCode: null,
    toasts: [],
    lastError: null,
    presence: { online: 0, games: 0 },
    local: { active: false, game: null, viewerId: '', handoff: false, afterReport: null, setup: DEFAULT_LOCAL_SETUP },
  });
});

let _x = 0;
function addCard(p: PlayerState, defId: string) {
  const card = { uid: `x${++_x}`, defId };
  p.hand.push(card);
  return card;
}

function localGame(n = 2, seed = 77, opts: { shortGame?: boolean; rewardKeys?: ('monstersDefeated' | 'monstersPlaced' | 'labyrinthCards' | 'trapsDrawn' | 'treasuresDiscarded')[] } = {}): GameState {
  return createGame(
    Array.from({ length: n }, (_, i) => ({ id: `local-${i + 1}`, name: `Player ${i + 1}` })),
    { seed, ...opts },
  );
}

describe('pass & play (local) state machine', () => {
  it('startHotseat creates a private game, begins at a hand-off gate and normalizes options', () => {
    useStore.getState().startHotseat([' Alice ', '', 'Carol'], { shortGame: true, rewardKeys: ['monstersDefeated', 'treasuresDiscarded', 'monstersDefeated'] });
    const local = useStore.getState().local;
    expect(local.active).toBe(true);
    expect(local.game?.players.map((p) => p.name)).toEqual(['Alice', 'Player 2', 'Carol']);
    expect(local.game?.players.every((p, i) => p.id === `local-${i + 1}`)).toBe(true);
    expect(local.viewerId).toBe('local-1');
    expect(local.handoff).toBe(true);
    expect(local.afterReport).toBeNull();
    expect(local.game?.threshold).toBe(80);
    expect(local.game?.rewardKeys).toEqual(['monstersDefeated', 'treasuresDiscarded']);
    expect(local.setup.names).toEqual(['Alice', 'Player 2', 'Carol']);

    const revealedBefore = buildGameView(local.game!, local.viewerId);
    expect(revealedBefore.players[0]!.hand).toHaveLength(5);
    useStore.getState().hotseatReveal();
    expect(useStore.getState().local.handoff).toBe(false);
  });

  it('hands the device to the next player after an action, and back again', () => {
    useStore.getState().startHotseat(['Alice', 'Bob'], { shortGame: false, rewardKeys: [] });
    useStore.getState().hotseatReveal();
    // Pass the turn by discarding nothing (legal in the normal phase).
    useStore.getState().hotseatAction({ type: 'discard', cardUids: [] });
    let local = useStore.getState().local;
    expect(local.viewerId).toBe('local-2');
    expect(local.handoff).toBe(true);
    expect(local.afterReport).toBeNull();
    expect(local.game?.current).toBe(1);
    // Bob reveals and acts; turn returns to Alice with a hand-off.
    useStore.getState().hotseatReveal();
    expect(useStore.getState().local.handoff).toBe(false);
    useStore.getState().hotseatAction({ type: 'discard', cardUids: [] });
    local = useStore.getState().local;
    expect(local.viewerId).toBe('local-1');
    expect(local.handoff).toBe(true);
    expect(local.game?.turn).toBe(3);
  });

  it('does not hand off when the acting player must resolve their own prompt (Trap)', () => {
    const game = localGame(2, 3);
    const p1 = game.players[0]!;
    p1.hand = [addCard(p1, 'lab-10'), addCard(p1, 'lab-20'), addCard(p1, 'lab-30'), addCard(p1, 'lab-40')]; // refreshes 1 card
    game.deck = [...Array(8).fill('diversion'), 'lab-10', 'trap']; // top card = Trap
    useStore.setState({
      local: {
        active: true,
        game,
        viewerId: 'local-1',
        handoff: false,
        afterReport: null,
        setup: { names: ['Player 1', 'Player 2'], shortGame: false, rewardKeys: [] },
      },
    });
    useStore.getState().hotseatAction({ type: 'discard', cardUids: [] });
    let local = useStore.getState().local;
    expect(local.game?.pending).toEqual({ type: 'trap', playerId: 'local-1' });
    expect(local.viewerId).toBe('local-1'); // stays with the same player
    expect(local.handoff).toBe(false);
    expect(local.afterReport).toBeNull();

    const view = buildGameView(local.game!, local.viewerId);
    expect(view.pending?.type).toBe('trap');
    const keep = local.game!.players[0]!.hand.find((c) => c.defId === 'lab-10')!;
    useStore.getState().hotseatAction({ type: 'resolveTrap', keepUid: keep.uid });
    local = useStore.getState().local;
    expect(local.game?.pending).toBeNull();
    expect(local.viewerId).toBe('local-2'); // now the turn passes
    expect(local.handoff).toBe(true);
  });

  it('keeps the battle report with the acting player, then hotseatContinue() hands over', () => {
    const game = localGame(2, 9);
    game.deck = [...Array(20).fill('diversion')];
    const p1 = game.players[0]!;
    p1.labyrinth = [{ uid: 'l1', defId: 'lab-10' }];
    p1.monster = { uid: 'm1', defId: 'mo-goblin', placedBy: 'local-2' };
    p1.hand = [];
    const a = addCard(p1, 'ch-arjaruk'); // 6D+3
    const b = addCard(p1, 'ch-canaan'); // 5D+3 → min 17 ≥ 10, guaranteed win
    useStore.setState({
      local: {
        active: true,
        game,
        viewerId: 'local-1',
        handoff: false,
        afterReport: null,
        setup: { names: ['Player 1', 'Player 2'], shortGame: false, rewardKeys: [] },
      },
    });
    useStore.getState().hotseatAction({ type: 'battle', cardUids: [a.uid, b.uid] });
    const local = useStore.getState().local;
    expect(local.game?.players[0]!.monster).toBeNull();
    expect(local.game?.current).toBe(1);
    expect(local.game?.lastAction?.events.some((e) => e.kind === 'battle')).toBe(true);
    // The viewer stays on Player 1 so they can read the dice, with a deferred handoff.
    expect(local.viewerId).toBe('local-1');
    expect(local.handoff).toBe(false);
    expect(local.afterReport).toBe('local-2');

    useStore.getState().hotseatContinue();
    const after = useStore.getState().local;
    expect(after.viewerId).toBe('local-2');
    expect(after.handoff).toBe(true);
    expect(after.afterReport).toBeNull();
  });

  it('shows the Victory Judgment to the last acting player with no hand-off', () => {
    const game = localGame(2, 12);
    game.deck = [...Array(20).fill('diversion')];
    game.treasureDeck = [];
    game.endPhase = true;
    game.firstExiter = 'local-2';
    const p1 = game.players[0]!;
    const p2 = game.players[1]!;
    p2.exited = true;
    p2.exiting = true;
    p2.exitBonus = true;
    p2.entryDist = 100;
    p2.exitDist = 100;
    p2.treasures = [{ uid: 'tp', defId: 'tr-crown-of-kings', revealed: true }];
    p1.hand = [addCard(p1, 'trap')]; // cannot move, place or battle → must discard it
    p1.entryDist = 30;
    useStore.setState({
      local: {
        active: true,
        game,
        viewerId: 'local-1',
        handoff: false,
        afterReport: null,
        setup: { names: ['Player 1', 'Player 2'], shortGame: false, rewardKeys: [] },
      },
    });
    useStore.getState().hotseatAction({ type: 'discard', cardUids: [p1.hand[0]!.uid] });
    const local = useStore.getState().local;
    expect(local.game?.phase).toBe('finished');
    expect(local.handoff).toBe(false);
    expect(local.afterReport).toBeNull();
    expect(local.viewerId).toBe('local-1');
    const view = buildGameView(local.game!, local.viewerId);
    expect(view.phase).toBe('finished');
    expect(view.scores).toHaveLength(2);
    expect(view.winners).toEqual(['local-2']);
    expect(view.scores!.find((r) => r.playerId === 'local-2')).toMatchObject({ treasures: 300, exitBonus: 100, total: 400 });
    expect(view.scores!.find((r) => r.playerId === 'local-1')).toMatchObject({ reachedChest: false, total: 0 });
    expect(TREASURE['tr-crown-of-kings']?.value).toBe(300);
  });

  it('rejects illegal actions with a toast and leaves the game untouched', () => {
    useStore.getState().startHotseat(['Alice', 'Bob'], { shortGame: false, rewardKeys: [] });
    useStore.getState().hotseatReveal();
    const before = useStore.getState().local.game;
    useStore.getState().hotseatAction({ type: 'discard', cardUids: ['not-a-card'] });
    expect(useStore.getState().local.game).toBe(before);
    expect(useStore.getState().local.handoff).toBe(false);
    const toasts = useStore.getState().toasts;
    expect(toasts.at(-1)).toMatchObject({ kind: 'error' });
    expect(toasts.at(-1)!.text).toMatch(/not in your hand/);
  });

  it('ignores actions while the hand-off gate is up', () => {
    useStore.getState().startHotseat(['Alice', 'Bob'], { shortGame: false, rewardKeys: [] });
    const before = useStore.getState().local;
    expect(before.handoff).toBe(true);
    useStore.getState().hotseatAction({ type: 'discard', cardUids: [] });
    expect(useStore.getState().local).toBe(before);
  });

  it('rematches with the same setup and a fresh deal, and exits cleanly', () => {
    useStore.getState().startHotseat(['Zoe', 'Max'], { shortGame: true, rewardKeys: ['trapsDrawn'] });
    const first = useStore.getState().local.game!;
    useStore.getState().hotseatReveal();
    useStore.getState().hotseatAction({ type: 'discard', cardUids: [] });
    expect(useStore.getState().local.handoff).toBe(true);

    useStore.getState().hotseatRematch();
    const local = useStore.getState().local;
    expect(local.active).toBe(true);
    expect(local.handoff).toBe(true);
    expect(local.viewerId).toBe('local-1');
    expect(local.afterReport).toBeNull();
    expect(local.game).not.toBe(first);
    expect(local.game?.gameId).not.toBe(first.gameId);
    expect(local.game?.players.map((p) => p.name)).toEqual(['Zoe', 'Max']);
    expect(local.game?.threshold).toBe(80);
    expect(local.game?.rewardKeys).toEqual(['trapsDrawn']);
    expect(local.game?.turn).toBe(1);
    expect(local.game?.actionSeq).toBe(0);

    useStore.getState().hotseatExit();
    const out = useStore.getState().local;
    expect(out.active).toBe(false);
    expect(out.game).toBeNull();
    expect(out.handoff).toBe(false);
    expect(out.setup.names).toEqual(['Zoe', 'Max']); // remembered for the next setup
  });
});

describe('online server-message handling', () => {
  const fakeView = { started: true, gameId: 'g1', me: 's-alice', players: [] } as unknown as GameView;
  const fakeRoom = { code: 'ABCD', hostId: 's-alice', seats: [], chat: [] } as unknown as RoomView;

  it('tracks welcome, presence, room, state, left and error messages', () => {
    const store = useStore.getState();
    store.handleServerMessage({ type: 'welcome', sessionId: 's-alice', presence: { online: 2, games: 1 } });
    expect(useStore.getState()).toMatchObject({ status: 'connected', sessionId: 's-alice', presence: { online: 2, games: 1 } });

    store.handleServerMessage({ type: 'presence', presence: { online: 5, games: 3 } });
    expect(useStore.getState().presence).toEqual({ online: 5, games: 3 });

    store.handleServerMessage({ type: 'room', view: fakeRoom });
    expect(useStore.getState()).toMatchObject({ room: fakeRoom, view: null, roomCode: 'ABCD' });

    store.handleServerMessage({ type: 'state', view: fakeView });
    expect(useStore.getState()).toMatchObject({ room: null, view: fakeView, roomCode: 'ABCD' });

    store.handleServerMessage({ type: 'error', message: 'Room not found.' });
    expect(useStore.getState().lastError).toBe('Room not found.');
    expect(useStore.getState().toasts.at(-1)).toMatchObject({ kind: 'error', text: 'Room not found.' });

    store.handleServerMessage({ type: 'left', reason: 'The room was closed.' });
    expect(useStore.getState()).toMatchObject({ room: null, view: null, roomCode: null });
    expect(useStore.getState().toasts.at(-1)).toMatchObject({ kind: 'info', text: 'The room was closed.' });
  });

  it('validates room codes before sending and stores the display name', () => {
    const store = useStore.getState();
    store.joinRoom('   ');
    expect(useStore.getState().toasts.at(-1)).toMatchObject({ kind: 'error' });
    store.setName('  A very long adventurer name beyond twenty chars');
    expect(useStore.getState().name.length).toBeLessThanOrEqual(20);
    store.setName('Alice');
    expect(useStore.getState().name).toBe('Alice');
  });

  it('dismisses toasts by id', () => {
    useStore.getState().toast('hello', 'info');
    const t = useStore.getState().toasts.at(-1)!;
    expect(t.text).toBe('hello');
    useStore.getState().dismissToast(t.id);
    expect(useStore.getState().toasts.some((x) => x.id === t.id)).toBe(false);
  });
});
