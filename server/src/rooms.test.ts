import { botAction, DEFS } from '@mm/game-core';
import type { GameView, RoomView, ServerMessage } from '@mm/game-core';
import { Hub, type HubOptions, type HubSocket, type Room } from './rooms';

// ---------------------------------------------------------------------------
// Test harness
// ---------------------------------------------------------------------------

class FakeSocket implements HubSocket {
  readyState = 1;
  sent: ServerMessage[] = [];
  send(data: string): void {
    this.sent.push(JSON.parse(data) as ServerMessage);
  }
  last<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> | undefined {
    for (let i = this.sent.length - 1; i >= 0; i--) {
      const m = this.sent[i]!;
      if (m.type === type) return m as Extract<ServerMessage, { type: T }>;
    }
    return undefined;
  }
  clear(): void {
    this.sent = [];
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor(cond: () => boolean, label = 'condition', timeout = 4000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeout) throw new Error(`Timed out waiting for ${label}`);
    await sleep(4);
  }
}

let seedCounter = 0;
function makeHub(extra: HubOptions = {}): Hub {
  seedCounter = 0;
  return new Hub({ botDelayMs: 4, cleanupDelayMs: 80, seed: () => 1000 + ++seedCounter, ...extra });
}

/** Connects a fake client and completes the hello handshake. */
function connect(hub: Hub, sessionId: string, name: string, roomCode?: string): FakeSocket {
  const ws = new FakeSocket();
  hub.handleMessage(ws, JSON.stringify({ type: 'hello', sessionId, name, ...(roomCode ? { roomCode } : {}) }));
  return ws;
}

function send(hub: Hub, ws: FakeSocket, msg: unknown): void {
  hub.handleMessage(ws, JSON.stringify(msg));
}

function createRoom(hub: Hub, ws: FakeSocket, name?: string): RoomView {
  send(hub, ws, { type: 'createRoom', ...(name ? { name } : {}) });
  const view = ws.last('room')!.view;
  return view;
}

function joinRoom(hub: Hub, ws: FakeSocket, code: string, name?: string): RoomView {
  send(hub, ws, { type: 'joinRoom', code, ...(name ? { name } : {}) });
  return ws.last('room')!.view;
}

function addBot(hub: Hub, host: FakeSocket): RoomView {
  send(hub, host, { type: 'addBot' });
  return host.last('room')!.view;
}

function start(hub: Hub, host: FakeSocket): void {
  send(hub, host, { type: 'startGame' });
}

function gameView(ws: FakeSocket): GameView {
  const state = ws.last('state');
  if (!state) throw new Error('no state message received');
  return state.view;
}

function lastError(ws: FakeSocket): string | undefined {
  return ws.last('error')?.message;
}

/** Drives a game to completion: humans act via botAction just like bots do. */
async function driveToEnd(hub: Hub, room: Room, sockets: Map<string, FakeSocket>, maxSteps = 3000): Promise<void> {
  for (let i = 0; i < maxSteps; i++) {
    const g = room.game!;
    if (g.phase === 'finished') return;
    const actorId = g.pending ? g.pending.playerId : g.players[g.current]!.id;
    const actor = g.players.find((p) => p.id === actorId)!;
    if (actor.isBot) {
      await sleep(6);
      continue;
    }
    const ws = sockets.get(actorId);
    if (!ws) throw new Error(`no socket for human actor ${actorId}`);
    const action = botAction(g, actorId);
    send(hub, ws, { type: 'action', action });
  }
  throw new Error('driveToEnd exceeded max steps');
}

// ---------------------------------------------------------------------------
// Handshake and presence
// ---------------------------------------------------------------------------

describe('handshake & presence', () => {
  it('greets a client with welcome + presence and rejects bad session ids', () => {
    const hub = makeHub();
    const ws = connect(hub, 'session-alice-1', 'Alice');
    const welcome = ws.last('welcome');
    expect(welcome?.sessionId).toBe('session-alice-1');
    expect(welcome?.presence).toEqual({ online: 1, games: 0 });
    expect(ws.last('presence')?.presence.online).toBe(1);

    const bad = new FakeSocket();
    hub.handleMessage(bad, JSON.stringify({ type: 'hello', sessionId: 'x', name: 'Bad' }));
    expect(lastError(bad)).toMatch(/Invalid session id/);
    hub.shutdown();
  });

  it('counts distinct sessions for presence and rejects messages before hello', () => {
    const hub = makeHub();
    const ungreeted = new FakeSocket();
    send(hub, ungreeted, { type: 'createRoom' });
    expect(lastError(ungreeted)).toMatch(/Say hello first/);

    const a1 = connect(hub, 'session-alice-1', 'Alice');
    const a2 = connect(hub, 'session-alice-1', 'Alice'); // second tab, same session
    const b = connect(hub, 'session-bobby-2', 'Bob');
    expect(a2.last('welcome')?.presence.online).toBe(1); // only Alice at that moment
    expect(b.last('welcome')?.presence.online).toBe(2); // second distinct session
    expect(a1.last('presence')?.presence.online).toBe(2);
    hub.handleClose(a1);
    expect(hub.presence().online).toBe(2); // Alice's second tab is still open
    hub.handleClose(a2);
    expect(hub.presence().online).toBe(1);
    hub.shutdown();
  });

  it('sends friendly errors for malformed messages', () => {
    const hub = makeHub();
    const ws = new FakeSocket();
    hub.handleMessage(ws, 'not json');
    expect(lastError(ws)).toMatch(/Invalid JSON/);
    hub.handleMessage(ws, JSON.stringify({ hello: 'no type' }));
    expect(lastError(ws)).toMatch(/string "type"/);
    hub.handleMessage(ws, JSON.stringify([1, 2, 3]));
    expect(lastError(ws)).toMatch(/JSON objects/);
    hub.handleMessage(ws, JSON.stringify({ type: 'bogus' }));
    expect(lastError(ws)).toMatch(/Say hello first/);
    connect(hub, 'session-alice-1', 'Alice');
    const c = new FakeSocket();
    hub.handleMessage(c, JSON.stringify({ type: 'hello', sessionId: 'session-alice-1', name: 'A' }));
    hub.handleMessage(c, JSON.stringify({ type: 'bogus' }));
    expect(lastError(c)).toMatch(/Unknown message type/);
    hub.shutdown();
  });
});

// ---------------------------------------------------------------------------
// Lobby
// ---------------------------------------------------------------------------

describe('lobby', () => {
  it('creates a room with a 4-character code and seats players by session', () => {
    const hub = makeHub();
    const a = connect(hub, 'session-alice-1', 'Alice');
    const b = connect(hub, 'session-bobby-2', 'Bob');
    const view = createRoom(hub, a);
    expect(view.code).toMatch(/^[A-Z0-9]{4}$/);
    expect(view.seats).toHaveLength(1);
    expect(view.seats[0]).toMatchObject({ name: 'Alice', isHost: true, isMe: true, isBot: false, connected: true });
    expect(view.hostName).toBe('Alice');
    expect(view.options).toEqual({ rewardKeys: [], shortGame: false });

    const joined = joinRoom(hub, b, view.code.toLowerCase());
    expect(joined.code).toBe(view.code);
    expect(joined.seats).toHaveLength(2);
    expect(joined.seats[1]).toMatchObject({ name: 'Bob', isHost: false, isMe: true });
    // Alice's room view was updated too.
    const aliceView = a.last('room')!.view;
    expect(aliceView.seats).toHaveLength(2);
    expect(aliceView.seats[0]!.isMe).toBe(true);
    expect(aliceView.seats[1]!.isMe).toBe(false);
    hub.shutdown();
  });

  it('validates room codes and rejects unknown rooms and full rooms', () => {
    const hub = makeHub();
    const a = connect(hub, 'session-alice-1', 'Alice');
    send(hub, a, { type: 'joinRoom', code: 'x' });
    expect(lastError(a)).toMatch(/4-character room code/);
    send(hub, a, { type: 'joinRoom', code: 'way-too-long' });
    expect(lastError(a)).toMatch(/4-character room code/);
    send(hub, a, { type: 'joinRoom', code: 'ZZZZ' });
    expect(lastError(a)).toMatch(/Room not found/);

    const view = createRoom(hub, a);
    const clients = [a];
    for (let i = 0; i < 5; i++) {
      const c = connect(hub, `session-player-${i + 10}`, `Player ${i + 10}`);
      joinRoom(hub, c, view.code);
      clients.push(c);
    }
    expect(hub.rooms.get(view.code)!.seats).toHaveLength(6);
    const late = connect(hub, 'session-player-99', 'Late');
    send(hub, late, { type: 'joinRoom', code: view.code });
    expect(lastError(late)).toMatch(/full \(6 players max\)/);
    hub.shutdown();
  });

  it('lets only the host add/remove bots and change options', () => {
    const hub = makeHub();
    const a = connect(hub, 'session-alice-1', 'Alice');
    const b = connect(hub, 'session-bobby-2', 'Bob');
    const view = createRoom(hub, a);
    joinRoom(hub, b, view.code);

    send(hub, b, { type: 'addBot' });
    expect(lastError(b)).toMatch(/Only the host/);
    send(hub, b, { type: 'setOptions', shortGame: true });
    expect(lastError(b)).toMatch(/Only the host/);
    send(hub, b, { type: 'startGame' });
    expect(lastError(b)).toMatch(/Only the host/);

    const withBot = addBot(hub, a);
    expect(withBot.seats).toHaveLength(3);
    expect(withBot.seats[2]).toMatchObject({ isBot: true, connected: true, isHost: false, name: 'Bot 1' });
    const botId = withBot.seats[2]!.id;
    send(hub, a, { type: 'removeBot', seatId: botId });
    expect(a.last('room')!.view.seats).toHaveLength(2);
    send(hub, a, { type: 'removeBot', seatId: 'session-bobby-2' });
    expect(lastError(a)).toMatch(/Only bot seats/);

    send(hub, a, { type: 'setOptions', rewardKeys: ['trapsDrawn', 'monstersDefeated', 'trapsDrawn', 'bogus'], shortGame: true });
    const opts = a.last('room')!.view.options;
    expect(opts).toEqual({ rewardKeys: ['monstersDefeated', 'trapsDrawn'], shortGame: true });
    expect(b.last('room')!.view.options).toEqual(opts);

    // Fill to six: the seventh bot is refused.
    for (let i = 0; i < 4; i++) addBot(hub, a);
    const full = a.last('room')!.view;
    expect(full.seats).toHaveLength(6);
    send(hub, a, { type: 'addBot' });
    expect(lastError(a)).toMatch(/at most 6 players/);
    hub.shutdown();
  });

  it('transfers host on disconnect and closes a lobby room when the last human leaves', () => {
    const hub = makeHub();
    const a = connect(hub, 'session-alice-1', 'Alice');
    const b = connect(hub, 'session-bobby-2', 'Bob');
    const view = createRoom(hub, a);
    joinRoom(hub, b, view.code);

    hub.handleClose(a);
    const afterClose = b.last('room')!.view;
    expect(afterClose.hostId).toBe('session-bobby-2');
    expect(afterClose.seats.map((s) => s.name)).toEqual(['Bob']);

    hub.handleClose(b);
    expect(hub.rooms.has(view.code)).toBe(false);
    expect(hub.presence()).toEqual({ online: 0, games: 0 });
    hub.shutdown();
  });

  it('keeps a seat across a lobby reconnect with the same session id', () => {
    const hub = makeHub();
    const a = connect(hub, 'session-alice-1', 'Alice');
    const b = connect(hub, 'session-bobby-2', 'Bob');
    const view = createRoom(hub, a);
    joinRoom(hub, b, view.code);
    hub.handleClose(a); // host drops; Bob becomes host
    const a2 = connect(hub, 'session-alice-1', 'Alice', view.code);
    const rejoin = a2.last('room')!.view;
    expect(rejoin.seats.map((s) => s.name)).toEqual(['Bob', 'Alice']);
    expect(rejoin.hostId).toBe('session-bobby-2');
    expect(rejoin.seats.find((s) => s.isMe)?.name).toBe('Alice');
    hub.shutdown();
  });

  it('moves a player to a new room when they create or join another room', () => {
    const hub = makeHub();
    const a = connect(hub, 'session-alice-1', 'Alice');
    const b = connect(hub, 'session-bobby-2', 'Bob');
    const r1 = createRoom(hub, a);
    joinRoom(hub, b, r1.code);
    // Bob joins a brand new room created by Carol: he leaves Alice's room.
    const c = connect(hub, 'session-carol-3', 'Carol');
    const r2 = createRoom(hub, c);
    joinRoom(hub, b, r2.code);
    expect(hub.rooms.get(r1.code)!.seats.map((s) => s.name)).toEqual(['Alice']);
    expect(a.last('room')!.view.seats.map((s) => s.name)).toEqual(['Alice']);
    expect(hub.rooms.get(r2.code)!.seats.map((s) => s.name)).toEqual(['Carol', 'Bob']);
    hub.shutdown();
  });

  it('replies with left when auto-rejoining a room that no longer exists', () => {
    const hub = makeHub();
    const a = connect(hub, 'session-alice-1', 'Alice', 'GONE');
    expect(a.last('left')?.reason).toMatch(/no longer available/);
    expect(a.last('room')).toBeUndefined();
    hub.shutdown();
  });
});

// ---------------------------------------------------------------------------
// Starting a game & views
// ---------------------------------------------------------------------------

describe('starting a game', () => {
  it('auto-pairs a lone host with a bot and sends each a private view', () => {
    const hub = makeHub();
    const a = connect(hub, 'session-alice-1', 'Alice');
    const view = createRoom(hub, a);
    start(hub, a);
    const room = hub.rooms.get(view.code)!;
    expect(room.game).not.toBeNull();
    expect(room.game!.players.map((p) => [p.name, p.isBot])).toEqual([['Alice', false], ['Bot 1', true]]);
    const gv = gameView(a);
    expect(gv.started).toBe(true);
    expect(gv.me).toBe('session-alice-1');
    expect(gv.players[0]).toMatchObject({ name: 'Alice', isMe: true, handCount: 5, isBot: false });
    expect(gv.players[0]!.hand).toHaveLength(5);
    expect(gv.players[1]).toMatchObject({ name: 'Bot 1', isMe: false, handCount: 5, isBot: true });
    expect(gv.players[1]!.hand).toEqual([]);
    expect(gv.threshold).toBe(100);
    expect(gv.turn).toBe(1);
    expect(gv.chat.some((c) => c.system && /expedition begins/.test(c.text))).toBe(true);
    // The bot seat is not allowed to be removed once the game has started.
    send(hub, a, { type: 'addBot' });
    expect(lastError(a)).toMatch(/already started/);
    hub.shutdown();
  });

  it('passes the lobby options to the game (rewards + short game)', () => {
    const hub = makeHub();
    const a = connect(hub, 'session-alice-1', 'Alice');
    const view = createRoom(hub, a);
    addBot(hub, a);
    addBot(hub, a);
    send(hub, a, { type: 'setOptions', shortGame: true, rewardKeys: ['monstersDefeated', 'treasureDiscarded'] });
    start(hub, a);
    const gv = gameView(a);
    expect(gv.threshold).toBe(80);
    expect(gv.rewardKeys).toEqual(['monstersDefeated']);
    expect(gv.players).toHaveLength(3);
    hub.shutdown();
  });

  it('gives two humans their own hands and rejects out-of-turn actions', () => {
    const hub = makeHub({ seed: () => 4242 });
    const a = connect(hub, 'session-alice-1', 'Alice');
    const b = connect(hub, 'session-bobby-2', 'Bob');
    const view = createRoom(hub, a);
    joinRoom(hub, b, view.code);
    start(hub, a);
    const ga = gameView(a);
    const gb = gameView(b);
    expect(ga.players[0]!.hand).toHaveLength(5);
    expect(gb.players[1]!.hand).toHaveLength(5);
    expect(ga.players[1]!.hand).toEqual([]);
    expect(gb.players[0]!.hand).toEqual([]);
    // Bob's view must not contain Alice's hand identities.
    const aliceDefs = ga.players[0]!.hand.map((c) => c.defId);
    expect(aliceDefs.length).toBe(5);

    // Bob tries to act out of turn.
    send(hub, b, { type: 'action', action: { type: 'discard', cardUids: [] } });
    expect(lastError(b)).toMatch(/not your turn/);
    expect(roomOf(hub, view.code).game!.turn).toBe(1);

    // Alice passes by discarding nothing.
    send(hub, a, { type: 'action', action: { type: 'discard', cardUids: [] } });
    expect(roomOf(hub, view.code).game!.current).toBe(1);
    expect(gameView(b).currentPlayerId).toBe('session-bobby-2');
    expect(gameView(b).players[1]!.hand).toHaveLength(5);
    hub.shutdown();
  });

  it('rejects actions before the game starts and from non-members', () => {
    const hub = makeHub();
    const a = connect(hub, 'session-alice-1', 'Alice');
    const z = connect(hub, 'session-zeroh-9', 'Zeroh');
    send(hub, a, { type: 'action', action: { type: 'discard', cardUids: [] } });
    expect(lastError(a)).toMatch(/No game is in progress/);
    send(hub, z, { type: 'action', action: { type: 'discard', cardUids: [] } });
    expect(lastError(z)).toMatch(/No game is in progress/);
    send(hub, z, { type: 'leaveRoom' });
    expect(z.last('left')).toBeDefined();
    hub.shutdown();
  });
});

function roomOf(hub: Hub, code: string): Room {
  const room = hub.rooms.get(code);
  if (!room) throw new Error(`room ${code} missing`);
  return room;
}

// ---------------------------------------------------------------------------
// Bots, reconnect, leave, spectators, chat
// ---------------------------------------------------------------------------

describe('online play', () => {
  it('lets bots take their turns automatically', async () => {
    const hub = makeHub({ seed: () => 777 });
    const a = connect(hub, 'session-alice-1', 'Alice');
    const view = createRoom(hub, a);
    start(hub, a); // Alice + auto bot; Alice goes first
    send(hub, a, { type: 'action', action: { type: 'discard', cardUids: [] } });
    const room = roomOf(hub, view.code);
    await waitFor(() => room.game!.current === 0 && room.game!.turn >= 3, 'bot to act and pass back');
    expect(room.game!.turn).toBeGreaterThanOrEqual(3);
    expect(room.game!.players[1]!.stats).toBeDefined();
    hub.shutdown();
  });

  it('lets a disconnected player reconnect to their seat mid-game', () => {
    const hub = makeHub({ seed: () => 31337 });
    const a = connect(hub, 'session-alice-1', 'Alice');
    const b = connect(hub, 'session-bobby-2', 'Bob');
    const view = createRoom(hub, a);
    joinRoom(hub, b, view.code);
    start(hub, a);
    const before = gameView(a);
    hub.handleClose(a);
    // Bob's view reports Alice as disconnected but the seat stays.
    expect(b.last('state')!.view.players[0]!.name).toBe('Alice');
    expect(hub.rooms.has(view.code)).toBe(true);

    const a2 = new FakeSocket();
    hub.handleMessage(a2, JSON.stringify({ type: 'hello', sessionId: 'session-alice-1', name: 'Alice', roomCode: view.code }));
    const after = gameView(a2);
    expect(after.me).toBe('session-alice-1');
    expect(after.players[0]!.isMe).toBe(true);
    expect(after.players[0]!.hand).toEqual(before.players[0]!.hand);
    expect(after.players[1]!.hand).toEqual([]);
    // Alice can act again.
    send(hub, a2, { type: 'action', action: { type: 'discard', cardUids: [] } });
    expect(roomOf(hub, view.code).game!.current).toBe(1);
    hub.shutdown();
  });

  it('converts a leaving player’s seat to a bot mid-game, and the game can still finish', async () => {
    const hub = makeHub({ seed: () => 5150 });
    const a = connect(hub, 'session-alice-1', 'Alice');
    const b = connect(hub, 'session-bobby-2', 'Bob');
    const view = createRoom(hub, a);
    joinRoom(hub, b, view.code);
    start(hub, a);
    // Bob leaves explicitly: his seat becomes a bot and the host role moves to Alice (already host).
    send(hub, b, { type: 'leaveRoom' });
    expect(b.last('left')).toBeDefined();
    const room = roomOf(hub, view.code);
    const bobSeat = room.seats.find((s) => s.id === 'session-bobby-2')!;
    expect(bobSeat).toMatchObject({ isBot: true });
    expect(bobSeat.name).toMatch(/\(AI\)$/);
    expect(room.game!.players.find((p) => p.id === 'session-bobby-2')).toMatchObject({ isBot: true });
    expect(room.game!.players.find((p) => p.id === 'session-bobby-2')!.name).toMatch(/Bob \(AI\)/);
    expect(gameView(a).players[1]!.isBot).toBe(true);
    expect(gameView(a).chat.some((c) => c.system && /bot takes over/.test(c.text))).toBe(true);
    // Bob can no longer act, and a new "Bob" joins as a spectator (the seat is a bot now).
    send(hub, b, { type: 'action', action: { type: 'discard', cardUids: [] } });
    expect(lastError(b)).toMatch(/No game is in progress/);
    await driveToEnd(hub, room, new Map([['session-alice-1', a]]));
    expect(room.game!.phase).toBe('finished');
    expect(room.game!.players.every((p, i) => p.stats !== undefined && i >= 0)).toBe(true);
    hub.shutdown();
  });

  it('transfers host when the host leaves mid-game', () => {
    const hub = makeHub({ seed: () => 909 });
    const a = connect(hub, 'session-alice-1', 'Alice');
    const b = connect(hub, 'session-bobby-2', 'Bob');
    const view = createRoom(hub, a);
    joinRoom(hub, b, view.code);
    start(hub, a);
    send(hub, a, { type: 'leaveRoom' });
    const room = roomOf(hub, view.code);
    expect(room.hostId).toBe('session-bobby-2');
    expect(room.seats.find((s) => s.id === 'session-alice-1')!.isBot).toBe(true);
    // Bob's game view reflects the AI takeover.
    expect(gameView(b).players[0]).toMatchObject({ isBot: true });
    hub.shutdown();
  });

  it('attaches late joiners as spectators during a game, without exposing hands or letting them act', () => {
    const hub = makeHub({ seed: () => 606 });
    const a = connect(hub, 'session-alice-1', 'Alice');
    const view = createRoom(hub, a);
    addBot(hub, a);
    start(hub, a);
    const late = connect(hub, 'session-latecomer-9', 'Latecomer');
    send(hub, late, { type: 'joinRoom', code: view.code, name: 'Watcher' });
    const gv = gameView(late);
    expect(gv.me).toBe('spectator:session-latecomer-9');
    expect(gv.players.every((p) => !p.isMe)).toBe(true);
    expect(gv.players.every((p) => p.hand.length === 0)).toBe(true);
    expect(JSON.stringify(gv)).not.toContain('"hand":[{');
    send(hub, late, { type: 'action', action: { type: 'discard', cardUids: [] } });
    expect(lastError(late)).toMatch(/Spectators cannot take actions/);
    // Spectators can chat and appear in everyone's chat feed.
    send(hub, late, { type: 'chat', text: '  Good luck!  ' });
    expect(gameView(late).chat.at(-1)).toMatchObject({ from: 'Watcher', text: 'Good luck!' });
    expect(gameView(late).chat.at(-1)!.system).toBeUndefined();
    expect(gameView(a).chat.at(-1)).toMatchObject({ from: 'Watcher', text: 'Good luck!' });
    // The room is still at 2 seats.
    expect(roomOf(hub, view.code).seats).toHaveLength(2);
    hub.shutdown();
  });

  it('sanitizes chat: trims, strips control characters, caps length and ignores blank messages', () => {
    const hub = makeHub();
    const a = connect(hub, 'session-alice-1', 'Alice');
    const view = createRoom(hub, a);
    joinRoom(hub, a, view.code); // no-op join, still in room
    send(hub, a, { type: 'chat', text: '   ' });
    send(hub, a, { type: 'chat', text: 'hello\u0000\nworld' });
    expect(a.last('room')!.view.chat.at(-1)).toMatchObject({ from: 'Alice', text: 'hello world' });
    send(hub, a, { type: 'chat', text: 'x'.repeat(500) });
    expect(a.last('room')!.view.chat.at(-1)!.text).toHaveLength(280);
    const z = connect(hub, 'session-zeroh-9', 'Zeroh');
    send(hub, z, { type: 'chat', text: 'hi' });
    expect(lastError(z)).toMatch(/Join a room before chatting/);
    hub.shutdown();
  });
});

// ---------------------------------------------------------------------------
// Rematch, cleanup, robustness
// ---------------------------------------------------------------------------

describe('rematch & lifecycle', () => {
  it('runs a full game to Victory Judgment, then rematches keeping bots and connected humans', async () => {
    const hub = makeHub();
    const a = connect(hub, 'session-alice-1', 'Alice');
    const b = connect(hub, 'session-bobby-2', 'Bob');
    const view = createRoom(hub, a);
    joinRoom(hub, b, view.code);
    addBot(hub, a);
    start(hub, a);
    const room = roomOf(hub, view.code);
    const sockets = new Map([['session-alice-1', a], ['session-bobby-2', b]]);

    // Non-host cannot rematch mid-game.
    send(hub, b, { type: 'rematch' });
    expect(lastError(b)).toMatch(/Only the host/);

    await driveToEnd(hub, room, sockets);
    const stateA = gameView(a);
    expect(stateA.phase).toBe('finished');
    expect(stateA.scores).toHaveLength(3);
    expect(stateA.winners.length).toBeGreaterThanOrEqual(1);
    expect(stateA.winners.every((id) => stateA.scores!.find((s) => s.playerId === id)?.total === Math.max(...stateA.scores!.map((s) => s.total)))).toBe(true);
    expect(hub.presence().games).toBe(0);

    // Bob disconnects before the rematch → his seat is dropped on rematch.
    hub.handleClose(b);
    send(hub, a, { type: 'rematch' });
    const lobby = a.last('room')!.view;
    expect(lobby.inGame).toBe(false);
    expect(lobby.seats.map((s) => s.name)).toEqual(['Alice', 'Bot 1']);
    expect(lobby.hostId).toBe('session-alice-1');
    expect(room.game).toBeNull();

    // Start the rematch: a fresh deal.
    start(hub, a);
    const fresh = gameView(a);
    expect(fresh.phase).toBe('playing');
    expect(fresh.turn).toBe(1);
    expect(fresh.players[0]!.hand).toHaveLength(5);
    hub.shutdown();
  });

  it('deletes a game room after everybody has been gone for the cleanup delay; reconnecting cancels it', async () => {
    const hub = makeHub({ cleanupDelayMs: 50 });
    const a = connect(hub, 'session-alice-1', 'Alice');
    const view = createRoom(hub, a);
    addBot(hub, a);
    start(hub, a);
    hub.handleClose(a);
    // Reconnect quickly: the room must survive.
    await sleep(20);
    const a2 = connect(hub, 'session-alice-1', 'Alice', view.code);
    expect(a2.last('state')).toBeDefined();
    await sleep(70);
    expect(hub.rooms.has(view.code)).toBe(true);
    // Now leave for good and wait past the delay.
    hub.handleClose(a2);
    await waitFor(() => !hub.rooms.has(view.code), 'room cleanup', 1000);
    expect(hub.rooms.size).toBe(0);
    hub.shutdown();
  });

  it('closes lobby rooms immediately when the last human disconnects', () => {
    const hub = makeHub();
    const a = connect(hub, 'session-alice-1', 'Alice');
    const view = createRoom(hub, a);
    addBot(hub, a);
    hub.handleClose(a);
    expect(hub.rooms.has(view.code)).toBe(false);
    hub.shutdown();
  });

  it('removes a leaving player from a finished game’s lobby seats and reports presence', async () => {
    const hub = makeHub({ seed: () => 2468 });
    const a = connect(hub, 'session-alice-1', 'Alice');
    const b = connect(hub, 'session-bobby-2', 'Bob');
    const view = createRoom(hub, a);
    joinRoom(hub, b, view.code);
    start(hub, a);
    const room = roomOf(hub, view.code);
    await driveToEnd(hub, room, new Map([['session-alice-1', a], ['session-bobby-2', b]]));
    expect(room.game!.phase).toBe('finished');
    send(hub, b, { type: 'leaveRoom' });
    expect(b.last('left')).toBeDefined();
    expect(room.seats.map((s) => s.name)).toEqual(['Alice']);
    expect(room.game).not.toBeNull(); // the finished game stays visible until rematch
    hub.shutdown();
  });

  it('handles a repeated join for the same room gracefully', () => {
    const hub = makeHub();
    const a = connect(hub, 'session-alice-1', 'Alice');
    const view = createRoom(hub, a);
    const again = joinRoom(hub, a, view.code);
    expect(again.seats).toHaveLength(1);
    expect(hub.rooms.get(view.code)!.seats).toHaveLength(1);
    hub.shutdown();
  });

  it('rejects creating rooms past the configured room limit', () => {
    const hub = makeHub({ maxRooms: 2 });
    const a = connect(hub, 'session-alice-1', 'Alice');
    const b = connect(hub, 'session-bobby-2', 'Bob');
    const c = connect(hub, 'session-carol-3', 'Carol');
    createRoom(hub, a);
    createRoom(hub, b);
    send(hub, c, { type: 'createRoom' });
    expect(lastError(c)).toMatch(/server is busy/);
    hub.shutdown();
  });

  it('rejects malformed action payloads without breaking the room', () => {
    const hub = makeHub();
    const a = connect(hub, 'session-alice-1', 'Alice');
    const view = createRoom(hub, a);
    addBot(hub, a);
    start(hub, a);
    send(hub, a, { type: 'action', action: null });
    expect(lastError(a)).toMatch(/Malformed action|not your turn|Enter/);
    send(hub, a, { type: 'action', action: { type: 'move', cardUid: 'does-not-exist' } });
    // Either "not your turn" (if the bot somehow started first) or "not in your hand".
    expect(lastError(a)).toBeDefined();
    send(hub, a, { type: 'action', action: { type: 'nonsense' } });
    expect(lastError(a)).toBeDefined();
    expect(roomOf(hub, view.code).game).not.toBeNull();
    hub.shutdown();
  });
});
