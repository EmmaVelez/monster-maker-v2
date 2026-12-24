import {
  CHAT_MAX_LENGTH,
  GameError,
  MAX_CHAT_ENTRIES,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  ROOM_CODE_PATTERN,
  SESSION_ID_PATTERN,
  TREASURE,
  applyAction,
  botAction,
  buildGameView,
  createGame,
  normalizeRewardKeys,
} from '@mm/game-core';
import type {
  Action,
  ChatEntry,
  ClientMessage,
  GameState,
  GameView,
  Presence,
  RewardKey,
  RoomOptions,
  RoomView,
  ServerMessage,
  SeatView,
} from '@mm/game-core';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Minimal socket surface the hub needs (the real ws.WebSocket satisfies it). */
export interface HubSocket {
  send(data: string): void;
  readyState: number;
}

export interface Seat {
  id: string;
  name: string;
  isBot: boolean;
}

export interface Room {
  code: string;
  hostId: string;
  seats: Seat[];
  game: GameState | null;
  options: RoomOptions;
  chat: ChatEntry[];
  chatSeq: number;
  botTimer: ReturnType<typeof setTimeout> | null;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
  botGeneration: number;
  botCounter: number;
  createdAt: number;
}

interface Connection {
  ws: HubSocket;
  sessionId: string;
  name: string;
  roomCode: string | null;
  greeted: boolean;
}

export interface HubOptions {
  /** Delay before a bot takes its action (ms). Default 850. */
  botDelayMs?: number;
  /** How long a game room with nobody connected is kept for reconnection (ms). Default 30 min. */
  cleanupDelayMs?: number;
  /** Injectable clock for tests. */
  now?: () => number;
  /** Injectable seed source for games (tests pass a counter). */
  seed?: () => number;
  /** Upper bound on concurrent rooms (abuse guard). Default 500. */
  maxRooms?: number;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const WS_OPEN = 1;

function cleanName(raw: unknown, fallback = 'Adventurer'): string {
  if (typeof raw !== 'string') return fallback;
  // Strip control characters, collapse whitespace, cap length.
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
  return cleaned.length > 0 ? cleaned : fallback;
}

function normalizeCode(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toUpperCase() : '';
}

// ---------------------------------------------------------------------------
// Hub — all room / session logic, independent of HTTP & the ws server
// ---------------------------------------------------------------------------

export class Hub {
  readonly rooms = new Map<string, Room>();
  readonly conns = new Map<HubSocket, Connection>();
  private readonly botDelayMs: number;
  private readonly cleanupDelayMs: number;
  private readonly now: () => number;
  private readonly seed: () => number;
  private readonly maxRooms: number;

  constructor(opts: HubOptions = {}) {
    this.botDelayMs = opts.botDelayMs ?? 850;
    this.cleanupDelayMs = opts.cleanupDelayMs ?? 30 * 60 * 1000;
    this.now = opts.now ?? (() => Date.now());
    this.seed = opts.seed ?? (() => (Math.random() * 0xffffffff) >>> 0);
    this.maxRooms = opts.maxRooms ?? 500;
  }

  // --- socket plumbing -----------------------------------------------------

  private send(ws: HubSocket, msg: ServerMessage): void {
    if (ws.readyState !== WS_OPEN) return;
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* socket died mid-send; close handler will clean up */
    }
  }

  private sendError(ws: HubSocket, message: string): void {
    this.send(ws, { type: 'error', message });
  }

  presence(): Presence {
    const sessions = new Set<string>();
    for (const c of this.conns.values()) if (c.greeted) sessions.add(c.sessionId);
    let games = 0;
    for (const r of this.rooms.values()) {
      // Count only games somebody is actually connected to; abandoned rooms
      // waiting out their reconnect window should not inflate the lobby count.
      if (r.game && r.game.phase === 'playing' && this.connectedSessions(r).size > 0) games += 1;
    }
    return { online: sessions.size, games };
  }

  private broadcastPresence(): void {
    const presence = this.presence();
    for (const [ws, conn] of this.conns) if (conn.greeted) this.send(ws, { type: 'presence', presence });
  }

  /** Session ids with at least one live connection inside the room. */
  private connectedSessions(room: Room): Set<string> {
    const set = new Set<string>();
    for (const c of this.conns.values()) if (c.greeted && c.roomCode === room.code) set.add(c.sessionId);
    return set;
  }

  private roomViewFor(room: Room, sessionId: string): RoomView {
    const online = this.connectedSessions(room);
    const seats: SeatView[] = room.seats.map((s) => ({
      id: s.id,
      name: s.name,
      isBot: s.isBot,
      isHost: s.id === room.hostId,
      isMe: s.id === sessionId,
      connected: s.isBot || online.has(s.id),
    }));
    const host = room.seats.find((s) => s.id === room.hostId);
    return {
      code: room.code,
      hostId: room.hostId,
      hostName: host?.name ?? '',
      seats,
      inGame: room.game !== null,
      options: { rewardKeys: [...room.options.rewardKeys], shortGame: room.options.shortGame },
      chat: room.chat.map((c) => ({ ...c })),
    };
  }

  private stateViewFor(room: Room, sessionId: string): GameView {
    const seated = room.seats.some((s) => s.id === sessionId);
    const viewerId = seated ? sessionId : `spectator:${sessionId}`;
    const view = buildGameView(room.game!, viewerId);
    return { ...view, hostId: room.hostId, chat: room.chat.map((c) => ({ ...c })) };
  }

  /** Sends the current lobby or game view to every connection attached to the room. */
  broadcastRoom(room: Room): void {
    for (const [ws, conn] of this.conns) {
      if (!conn.greeted || conn.roomCode !== room.code) continue;
      if (room.game === null) this.send(ws, { type: 'room', view: this.roomViewFor(room, conn.sessionId) });
      else this.send(ws, { type: 'state', view: this.stateViewFor(room, conn.sessionId) });
    }
  }

  private makeCode(): string {
    for (let attempt = 0; attempt < 200; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)]!;
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new GameError('Could not allocate a room code — please try again.');
  }

  // --- message entry points -------------------------------------------------

  /** Handles one raw WebSocket text frame. Errors are sent back as `error` messages. */
  handleMessage(ws: HubSocket, raw: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      this.sendError(ws, 'Invalid JSON message.');
      return;
    }
    if (typeof parsed !== 'object' || parsed === null || typeof (parsed as { type?: unknown }).type !== 'string') {
      this.sendError(ws, 'Messages must be JSON objects with a string "type".');
      return;
    }
    const msg = parsed as ClientMessage;
    try {
      this.route(ws, msg);
    } catch (err) {
      if (err instanceof GameError) {
        this.sendError(ws, err.message);
      } else {
        console.error('[hub] unexpected error handling', (msg as { type?: string }).type, err);
        this.sendError(ws, 'Something went wrong on the server. Please try again.');
      }
    }
  }

  /** Call when a socket closes. */
  handleClose(ws: HubSocket): void {
    const conn = this.conns.get(ws);
    if (!conn) return;
    this.conns.delete(ws);
    const room = conn.roomCode ? this.rooms.get(conn.roomCode) : undefined;
    if (!room) {
      if (conn.greeted) this.broadcastPresence();
      return;
    }
    const stillConnected = this.connectedSessions(room).has(conn.sessionId);
    if (!room.game) {
      // Lobby: a disconnected human gives up their seat immediately.
      if (!stillConnected) {
        this.removeHumanSeat(room, conn.sessionId);
        if (this.rooms.has(room.code)) this.broadcastRoom(room);
      }
    } else if (!stillConnected) {
      // In a game: keep the seat for reconnection; others just see the player go offline.
      this.broadcastRoom(room);
    }
    this.maybeCleanup(room);
    this.broadcastPresence();
  }

  private route(ws: HubSocket, msg: ClientMessage): void {
    if (msg.type === 'hello') {
      this.onHello(ws, msg);
      return;
    }
    const conn = this.conns.get(ws);
    if (!conn || !conn.greeted) throw new GameError('Say hello first.');

    switch (msg.type) {
      case 'createRoom':
        this.onCreateRoom(conn, msg.name);
        break;
      case 'joinRoom':
        this.onJoinRoom(conn, msg.code, msg.name);
        break;
      case 'leaveRoom':
        this.onLeaveRoom(conn);
        break;
      case 'setOptions':
        this.onSetOptions(conn, msg);
        break;
      case 'addBot':
        this.onAddBot(conn);
        break;
      case 'removeBot':
        this.onRemoveBot(conn, msg.seatId);
        break;
      case 'startGame':
        this.onStartGame(conn);
        break;
      case 'rematch':
        this.onRematch(conn);
        break;
      case 'action':
        this.onAction(conn, msg.action);
        break;
      case 'chat':
        this.onChat(conn, msg.text);
        break;
      default: {
        const unknown = (msg as { type?: unknown }).type;
        throw new GameError(`Unknown message type: ${String(unknown)}`);
      }
    }
  }

  // --- hello / rooms --------------------------------------------------------

  private onHello(ws: HubSocket, msg: Extract<ClientMessage, { type: 'hello' }>): void {
    if (typeof msg.sessionId !== 'string' || !SESSION_ID_PATTERN.test(msg.sessionId)) {
      throw new GameError('Invalid session id.');
    }
    const name = cleanName(msg.name);
    let conn = this.conns.get(ws);
    if (!conn) {
      conn = { ws, sessionId: msg.sessionId, name, roomCode: null, greeted: true };
      this.conns.set(ws, conn);
    } else {
      conn.sessionId = msg.sessionId;
      if (typeof msg.name === 'string' && msg.name.trim() !== '') conn.name = name;
      conn.greeted = true;
    }
    this.send(ws, { type: 'welcome', sessionId: conn.sessionId, presence: this.presence() });
    this.broadcastPresence();

    if (typeof msg.roomCode === 'string' && msg.roomCode.trim() !== '') {
      const code = normalizeCode(msg.roomCode);
      const room = this.rooms.get(code);
      if (!room) {
        this.send(ws, { type: 'left', reason: 'That room is no longer available.' });
        return;
      }
      try {
        this.joinOrSpectate(conn, room);
      } catch (err) {
        // Auto-rejoin is best-effort: fall back to the lobby with a notice.
        this.send(ws, { type: 'left', reason: err instanceof GameError ? err.message : 'Could not rejoin the room.' });
      }
    }
  }

  private onCreateRoom(conn: Connection, rawName: unknown): void {
    if (typeof rawName === 'string' && rawName.trim() !== '') conn.name = cleanName(rawName, conn.name);
    // Leave the previous room first (if any).
    this.detach(conn);
    if (this.rooms.size >= this.maxRooms) throw new GameError('The server is busy — please try again in a moment.');
    const code = this.makeCode();
    const room: Room = {
      code,
      hostId: conn.sessionId,
      seats: [{ id: conn.sessionId, name: conn.name, isBot: false }],
      game: null,
      options: { rewardKeys: [], shortGame: false },
      chat: [],
      chatSeq: 0,
      botTimer: null,
      cleanupTimer: null,
      botGeneration: 0,
      botCounter: 0,
      createdAt: this.now(),
    };
    this.rooms.set(code, room);
    conn.roomCode = code;
    this.broadcastRoom(room);
    this.broadcastPresence();
  }

  private onJoinRoom(conn: Connection, rawCode: unknown, rawName: unknown): void {
    const code = normalizeCode(rawCode);
    if (!ROOM_CODE_PATTERN.test(code)) throw new GameError('Enter a 4-character room code.');
    if (typeof rawName === 'string' && rawName.trim() !== '') conn.name = cleanName(rawName, conn.name);
    const room = this.rooms.get(code);
    if (!room) throw new GameError('Room not found. Check the code and try again.');
    if (conn.roomCode === code) {
      // Already attached (clicked Join twice) — just resend the view.
      this.broadcastRoom(room);
      return;
    }
    this.detach(conn);
    this.joinOrSpectate(conn, room);
  }

  /** Seat the connection if the room is in the lobby; otherwise reconnect a seat or attach as spectator. */
  private joinOrSpectate(conn: Connection, room: Room): void {
    if (room.game !== null) {
      // A seated player reconnects to their own view; anyone else watches as a
      // spectator (their viewer id is not a seat, so no hand is shown).
      conn.roomCode = room.code;
      this.clearCleanup(room);
      this.broadcastRoom(room);
      this.broadcastPresence();
      return;
    }
    const existing = room.seats.find((s) => s.id === conn.sessionId && !s.isBot);
    if (!existing) {
      if (room.seats.length >= MAX_PLAYERS) throw new GameError('That room is full (6 players max).');
      room.seats.push({ id: conn.sessionId, name: conn.name, isBot: false });
    } else {
      existing.name = conn.name; // keep the latest chosen display name on rejoin
    }
    conn.roomCode = room.code;
    this.clearCleanup(room);
    this.broadcastRoom(room);
    this.broadcastPresence();
  }

  /** Removes a human seat from a lobby room and cleans the room up if it is now empty. */
  private removeHumanSeat(room: Room, sessionId: string): void {
    const seat = room.seats.find((s) => s.id === sessionId && !s.isBot);
    if (!seat) return;
    room.seats = room.seats.filter((s) => s !== seat);
    if (!room.seats.some((s) => !s.isBot)) {
      this.deleteRoom(room.code, 'The room was closed.');
      return;
    }
    this.ensureHost(room);
  }

  /** Picks a live human as host if the current host is gone; prefers a connected human. */
  private ensureHost(room: Room): void {
    const hostStillHuman = room.seats.some((s) => s.id === room.hostId && !s.isBot);
    if (hostStillHuman) return;
    const connected = this.connectedSessions(room);
    const humans = room.seats.filter((s) => !s.isBot);
    const next = humans.find((s) => connected.has(s.id)) ?? humans[0];
    if (next) room.hostId = next.id;
  }

  private deleteRoom(code: string, reason?: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    this.clearTimers(room);
    this.rooms.delete(code);
    for (const [ws, conn] of this.conns) {
      if (conn.roomCode === code) {
        conn.roomCode = null;
        this.send(ws, { type: 'left', ...(reason !== undefined ? { reason } : {}) });
      }
    }
    this.broadcastPresence();
  }

  private clearCleanup(room: Room): void {
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }
  }

  private clearTimers(room: Room): void {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    this.clearCleanup(room);
    room.botGeneration += 1;
  }

  /** If nobody is connected: lobby rooms close at once, game rooms wait for reconnection. */
  private maybeCleanup(room: Room): void {
    if (!this.rooms.has(room.code)) return;
    if (this.connectedSessions(room).size > 0) {
      this.clearCleanup(room);
      return;
    }
    if (room.game === null) {
      this.deleteRoom(room.code, 'The room was closed.');
      return;
    }
    if (room.cleanupTimer) return;
    room.cleanupTimer = setTimeout(() => {
      room.cleanupTimer = null;
      const current = this.rooms.get(room.code);
      if (!current) return;
      if (this.connectedSessions(current).size > 0) return;
      this.deleteRoom(current.code, 'The room was closed after everyone left.');
    }, this.cleanupDelayMs);
    room.cleanupTimer.unref?.();
  }

  /** Detaches a connection from whatever room it is in (seat or spectator). */
  private detach(conn: Connection): void {
    const code = conn.roomCode;
    if (!code) return;
    const room = this.rooms.get(code);
    conn.roomCode = null;
    if (!room) return;

    if (room.game !== null && room.game.phase !== 'finished') {
      // Mid-game: a departing human's seat is taken over by a bot so the game can finish.
      const seat = room.seats.find((s) => s.id === conn.sessionId && !s.isBot);
      if (seat) {
        seat.isBot = true;
        const gp = room.game.players.find((p) => p.id === seat.id);
        if (gp) {
          gp.isBot = true;
          if (!gp.name.endsWith(' (AI)')) gp.name = `${gp.name.slice(0, 16)} (AI)`;
          seat.name = gp.name;
        }
        this.pushSystemChat(room, `${seat.name} left the expedition — a bot takes over their seat.`);
        this.ensureHost(room);
        this.broadcastRoom(room);
        this.scheduleBots(room);
        this.maybeCleanup(room);
        return;
      }
      // Spectator detaches silently.
      this.maybeCleanup(room);
      return;
    }

    // Lobby or finished game: remove the human seat entirely.
    this.removeHumanSeat(room, conn.sessionId);
    if (this.rooms.has(room.code)) this.broadcastRoom(room);
    else this.maybeCleanup(room);
  }

  private onLeaveRoom(conn: Connection): void {
    if (!conn.roomCode) {
      this.send(conn.ws, { type: 'left' });
      return;
    }
    this.detach(conn);
    this.send(conn.ws, { type: 'left' });
    this.broadcastPresence();
  }

  // --- lobby controls -------------------------------------------------------

  private hostLobbyRoom(conn: Connection): Room {
    const room = conn.roomCode ? this.rooms.get(conn.roomCode) : undefined;
    if (!room) throw new GameError('You are not in a room.');
    if (room.game !== null) throw new GameError('The game has already started.');
    if (room.hostId !== conn.sessionId) throw new GameError('Only the host can change the lobby.');
    return room;
  }

  private onSetOptions(conn: Connection, msg: Extract<ClientMessage, { type: 'setOptions' }>): void {
    const room = this.hostLobbyRoom(conn);
    if (msg.rewardKeys !== undefined) {
      if (!Array.isArray(msg.rewardKeys)) throw new GameError('rewardKeys must be a list.');
      const cleaned = normalizeRewardKeys(msg.rewardKeys as RewardKey[]);
      room.options.rewardKeys = cleaned;
    }
    if (msg.shortGame !== undefined) room.options.shortGame = !!msg.shortGame;
    this.broadcastRoom(room);
  }

  private onAddBot(conn: Connection): void {
    const room = this.hostLobbyRoom(conn);
    if (room.seats.length >= MAX_PLAYERS) throw new GameError(`A room holds at most ${MAX_PLAYERS} players.`);
    room.botCounter += 1;
    room.seats.push({ id: `bot-${room.code}-${room.botCounter}`, name: `Bot ${room.botCounter}`, isBot: true });
    this.broadcastRoom(room);
  }

  private onRemoveBot(conn: Connection, seatId: unknown): void {
    const room = this.hostLobbyRoom(conn);
    const seat = room.seats.find((s) => s.id === seatId);
    if (!seat) throw new GameError('That seat no longer exists.');
    if (!seat.isBot) throw new GameError('Only bot seats can be removed.');
    room.seats = room.seats.filter((s) => s !== seat);
    this.broadcastRoom(room);
  }

  private onStartGame(conn: Connection): void {
    const room = this.hostLobbyRoom(conn);
    // A lone host is paired with a bot so a game always has at least two players.
    while (room.seats.length < 2) {
      room.botCounter += 1;
      room.seats.push({ id: `bot-${room.code}-${room.botCounter}`, name: `Bot ${room.botCounter}`, isBot: true });
    }
    const game = createGame(
      room.seats.map((s) => ({ id: s.id, name: s.name, isBot: s.isBot })),
      { shortGame: room.options.shortGame, rewardKeys: room.options.rewardKeys, seed: this.seed() },
    );
    room.game = game;
    room.chatSeq += 1;
    room.chat.push({
      id: room.chatSeq,
      from: 'Table',
      playerId: 'system',
      text: `The expedition begins! Treasure chest at ${game.threshold}. Good luck.`,
      at: this.now(),
      system: true,
    });
    if (room.chat.length > MAX_CHAT_ENTRIES) room.chat.splice(0, room.chat.length - MAX_CHAT_ENTRIES);
    this.broadcastRoom(room);
    this.broadcastPresence();
    this.scheduleBots(room);
  }

  private onRematch(conn: Connection): void {
    const room = conn.roomCode ? this.rooms.get(conn.roomCode) : undefined;
    if (!room) throw new GameError('You are not in a room.');
    if (room.game === null) throw new GameError('There is no game to restart.');
    if (room.hostId !== conn.sessionId) throw new GameError('Only the host can start a rematch.');
    if (room.game.phase !== 'finished') throw new GameError('Finish the current game first.');
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    // Seats that belong to humans who are no longer connected are dropped so
    // new players can join; bots stay at the table.
    const connected = this.connectedSessions(room);
    room.seats = room.seats.filter((s) => s.isBot || connected.has(s.id));
    if (!room.seats.some((s) => !s.isBot)) {
      this.deleteRoom(room.code, 'The room was closed.');
      return;
    }
    room.game = null;
    this.ensureHost(room);
    this.broadcastRoom(room);
    this.broadcastPresence();
  }

  // --- in-game actions / chat -----------------------------------------------

  private seatOf(room: Room, sessionId: string): Seat | undefined {
    return room.seats.find((s) => s.id === sessionId && !s.isBot);
  }

  private onAction(conn: Connection, action: unknown): void {
    const room = conn.roomCode ? this.rooms.get(conn.roomCode) : undefined;
    if (!room || room.game === null) throw new GameError('No game is in progress in your room.');
    const seat = this.seatOf(room, conn.sessionId);
    if (!seat) throw new GameError('Spectators cannot take actions.');
    if (typeof action !== 'object' || action === null) throw new GameError('Malformed action.');
    const next = applyAction(room.game, seat.id, action as Action);
    const wasFinished = room.game.phase === 'finished';
    room.game = next;
    this.broadcastRoom(room);
    if (!wasFinished && next.phase === 'finished') this.broadcastPresence();
    this.scheduleBots(room);
  }

  private pushSystemChat(room: Room, text: string): void {
    room.chatSeq += 1;
    room.chat.push({ id: room.chatSeq, from: 'Table', playerId: 'system', text, at: this.now(), system: true });
    if (room.chat.length > MAX_CHAT_ENTRIES) room.chat.splice(0, room.chat.length - MAX_CHAT_ENTRIES);
  }

  private onChat(conn: Connection, rawText: unknown): void {
    const room = conn.roomCode ? this.rooms.get(conn.roomCode) : undefined;
    if (!room) throw new GameError('Join a room before chatting.');
    if (typeof rawText !== 'string') return;
    const text = rawText.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX_LENGTH);
    if (text.length === 0) return;
    room.chatSeq += 1;
    room.chat.push({ id: room.chatSeq, from: conn.name, playerId: conn.sessionId, text, at: this.now() });
    if (room.chat.length > MAX_CHAT_ENTRIES) room.chat.splice(0, room.chat.length - MAX_CHAT_ENTRIES);
    this.broadcastRoom(room);
  }

  // --- bot scheduler --------------------------------------------------------

  /** If the player who must act next is a bot, schedules its action. */
  scheduleBots(room: Room): void {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    const game = room.game;
    if (!game || game.phase === 'finished') return;
    const actorId = game.pending ? game.pending.playerId : game.players[game.current]?.id;
    const actor = game.players.find((p) => p.id === actorId);
    if (!actor?.isBot) return;

    const generation = ++room.botGeneration;
    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      if (room.botGeneration !== generation) return;
      const current = room.game;
      if (!current || current.phase === 'finished' || this.rooms.get(room.code) !== room) return;
      const who = current.pending ? current.pending.playerId : current.players[current.current]?.id;
      const bot = current.players.find((p) => p.id === who);
      if (!bot?.isBot) return;
      try {
        const action = botAction(current, bot.id);
        room.game = applyAction(current, bot.id, action);
      } catch (err) {
        console.error('[hub] bot action failed:', err);
        // Never spin forever on a failing bot: try one safe pending resolution, otherwise stop.
        const fallback = this.fallbackBotAction(current, bot.id);
        if (!fallback) return;
        try {
          room.game = applyAction(current, bot.id, fallback);
        } catch (err2) {
          console.error('[hub] bot fallback failed:', err2);
          return;
        }
      }
      this.broadcastRoom(room);
      if (room.game.phase === 'finished') this.broadcastPresence();
      this.scheduleBots(room);
    }, this.botDelayMs);
    room.botTimer.unref?.();
  }

  private fallbackBotAction(game: GameState, playerId: string): Action | null {
    const p = game.players.find((x) => x.id === playerId);
    if (!p) return null;
    if (game.pending && game.pending.playerId === playerId) {
      if (game.pending.type === 'trap') {
        const keep = p.hand[0];
        return keep ? { type: 'resolveTrap', keepUid: keep.uid } : null;
      }
      if (game.pending.type === 'treasureDiscard') {
        const t = [...p.treasures, game.pending.drawn].find((x) => !TREASURE[x.defId]?.open);
        return t ? { type: 'resolveTreasureDiscard', discardUid: t.uid } : null;
      }
      return { type: 'resolveHeal', heal: false };
    }
    return { type: 'discard', cardUids: [] };
  }

  /** Clears every timer (used by tests and graceful shutdown). */
  shutdown(): void {
    for (const room of this.rooms.values()) this.clearTimers(room);
    for (const conn of this.conns.values()) conn.roomCode = null;
    this.conns.clear();
    this.rooms.clear();
  }
}
