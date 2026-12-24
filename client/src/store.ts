import { create } from 'zustand';
import {
  applyAction,
  createGame,
  normalizeRewardKeys,
  SESSION_ID_PATTERN,
} from '@mm/game-core';
import type {
  Action,
  ClientMessage,
  GameState,
  GameView,
  Presence,
  RewardKey,
  RoomView,
  ServerMessage,
} from '@mm/game-core';
import { GameSocket, defaultServerUrl, type ConnectionStatus } from './net/ws';

// ---------------------------------------------------------------------------
// Persistence helpers
// ---------------------------------------------------------------------------

const LS_NAME = 'mmv2:name';
const LS_SESSION = 'mmv2:session';
const LS_ROOM = 'mmv2:room';

function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStored(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* storage may be unavailable (private mode); the session still works in-memory */
  }
}

function randomId(length: number): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[bytes[i]! % alphabet.length];
  return out;
}

function loadSessionId(): string {
  const existing = readStored(LS_SESSION);
  if (existing !== null && SESSION_ID_PATTERN.test(existing)) return existing;
  const fresh = `s-${randomId(22)}`;
  writeStored(LS_SESSION, fresh);
  return fresh;
}

function cleanName(raw: string, fallback = 'Adventurer'): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 20);
  return cleaned.length > 0 ? cleaned : fallback;
}

// ---------------------------------------------------------------------------
// Store types
// ---------------------------------------------------------------------------

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'error';
  text: string;
}

export interface LocalSetup {
  names: string[];
  shortGame: boolean;
  rewardKeys: RewardKey[];
}

export interface LocalState {
  active: boolean;
  game: GameState | null;
  /** Seat id whose private view is currently shown (the player who must act). */
  viewerId: string;
  /** True while the device is being passed: the board and hand stay hidden. */
  handoff: boolean;
  /**
   * After a battle the acting player first sees the battle report; this holds
   * the next player's seat id until they press Continue, then the handoff happens.
   */
  afterReport: string | null;
  setup: LocalSetup;
}

export const DEFAULT_LOCAL_SETUP: LocalSetup = {
  names: ['Player 1', 'Player 2'],
  shortGame: false,
  rewardKeys: [],
};

const EMPTY_LOCAL: LocalState = {
  active: false,
  game: null,
  viewerId: '',
  handoff: false,
  afterReport: null,
  setup: DEFAULT_LOCAL_SETUP,
};

export interface Store {
  // --- connection / online --------------------------------------------------
  status: ConnectionStatus;
  sessionId: string;
  name: string;
  presence: Presence;
  room: RoomView | null;
  view: GameView | null;
  /** The room this client is attached to (kept for automatic rejoin after a refresh). */
  roomCode: string | null;
  // --- local pass & play ----------------------------------------------------
  local: LocalState;
  // --- notifications ----------------------------------------------------------
  toasts: Toast[];
  lastError: string | null;

  // --- actions -----------------------------------------------------------------
  handleServerMessage(msg: ServerMessage): void;
  setName(name: string): void;
  createRoom(): void;
  joinRoom(code: string): void;
  leaveRoom(): void;
  addBot(): void;
  removeBot(seatId: string): void;
  updateOptions(opts: { rewardKeys?: RewardKey[]; shortGame?: boolean }): void;
  startGame(): void;
  rematch(): void;
  sendAction(action: Action): void;
  sendChat(text: string): void;

  startHotseat(names: string[], options: { shortGame: boolean; rewardKeys: RewardKey[] }): void;
  hotseatAction(action: Action): void;
  hotseatReveal(): void;
  /** Called after the battle report is dismissed: hands the device to the next player. */
  hotseatContinue(): void;
  hotseatRematch(): void;
  hotseatExit(): void;

  toast(text: string, kind?: Toast['kind']): void;
  dismissToast(id: number): void;
}

// ---------------------------------------------------------------------------
// Store implementation
// ---------------------------------------------------------------------------

let socket: GameSocket | null = null;
let socketBound = false;
let toastSeq = 0;

export const useStore = create<Store>((set, get) => {
  const send = (msg: ClientMessage, offlineMessage = 'Connecting to the server… please try again in a moment.'): boolean => {
    if (socket !== null && socket.send(msg)) return true;
    get().toast(offlineMessage, 'error');
    return false;
  };

  const applyLocal = (next: LocalState): void => set({ local: next });

  const startLocalGame = (setup: LocalSetup): void => {
    const names = setup.names.map((n, i) => cleanName(n, `Player ${i + 1}`));
    const rewardKeys = normalizeRewardKeys(setup.rewardKeys);
    // No seed → createGame draws a fresh random one for every new game / rematch.
    const game = createGame(
      names.map((name, i) => ({ id: `local-${i + 1}`, name })),
      { shortGame: setup.shortGame, rewardKeys },
    );
    applyLocal({
      active: true,
      game,
      viewerId: `local-${game.current + 1}`,
      handoff: true,
      afterReport: null,
      setup: { names, shortGame: setup.shortGame, rewardKeys },
    });
  };

  return {
    // --- initial state ---------------------------------------------------
    status: 'connecting',
    sessionId: loadSessionId(),
    name: readStored(LS_NAME) ?? '',
    presence: { online: 0, games: 0 },
    room: null,
    view: null,
    roomCode: readStored(LS_ROOM),
    local: EMPTY_LOCAL,
    toasts: [],
    lastError: null,

    // --- server messages -------------------------------------------------
    handleServerMessage(msg: ServerMessage): void {
      switch (msg.type) {
        case 'welcome': {
          set({ status: 'connected', sessionId: msg.sessionId, presence: msg.presence });
          break;
        }
        case 'presence': {
          set({ presence: msg.presence });
          break;
        }
        case 'room': {
          writeStored(LS_ROOM, msg.view.code);
          set({ room: msg.view, view: null, roomCode: msg.view.code });
          break;
        }
        case 'state': {
          set({ view: msg.view, room: null });
          break;
        }
        case 'left': {
          writeStored(LS_ROOM, null);
          set({ room: null, view: null, roomCode: null });
          if (msg.reason) get().toast(msg.reason, 'info');
          break;
        }
        case 'error': {
          set({ lastError: msg.message });
          get().toast(msg.message, 'error');
          const message = msg.message;
          window.setTimeout(() => {
            if (useStore.getState().lastError === message) set({ lastError: null });
          }, 6000);
          break;
        }
        default:
          break;
      }
    },

    // --- online lobby ------------------------------------------------------
    setName(name: string): void {
      const clean = name.slice(0, 20);
      writeStored(LS_NAME, clean.trim() === '' ? null : clean);
      set({ name: clean });
    },

    createRoom(): void {
      const name = cleanName(get().name);
      set({ name });
      send({ type: 'createRoom', name });
    },

    joinRoom(code: string): void {
      const cleanCode = code.trim().toUpperCase();
      if (cleanCode === '') {
        get().toast('Enter the 4-character room code first.', 'error');
        return;
      }
      const name = cleanName(get().name);
      set({ name });
      send({ type: 'joinRoom', code: cleanCode, name });
    },

    leaveRoom(): void {
      if (!send({ type: 'leaveRoom' })) {
        writeStored(LS_ROOM, null);
        set({ room: null, view: null, roomCode: null });
      }
    },

    addBot(): void {
      send({ type: 'addBot' });
    },

    removeBot(seatId: string): void {
      send({ type: 'removeBot', seatId });
    },

    updateOptions(opts: { rewardKeys?: RewardKey[]; shortGame?: boolean }): void {
      send({ type: 'setOptions', ...opts });
    },

    startGame(): void {
      send({ type: 'startGame' });
    },

    rematch(): void {
      send({ type: 'rematch' });
    },

    sendAction(action: Action): void {
      if (!send({ type: 'action', action })) {
        // Offline: nudge the socket and tell the player why nothing happened.
        socket?.nudge();
      }
    },

    sendChat(text: string): void {
      const trimmed = text.trim();
      if (trimmed === '') return;
      send({ type: 'chat', text: trimmed });
    },

    // --- pass & play (local) ----------------------------------------------
    startHotseat(names: string[], options: { shortGame: boolean; rewardKeys: RewardKey[] }): void {
      startLocalGame({ names, shortGame: options.shortGame, rewardKeys: normalizeRewardKeys(options.rewardKeys) });
    },

    hotseatReveal(): void {
      const local = get().local;
      if (!local.active || local.game === null) return;
      applyLocal({ ...local, handoff: false });
    },

    hotseatAction(action: Action): void {
      const local = get().local;
      if (!local.active || local.game === null || local.handoff) return;
      try {
        const next = applyAction(local.game, local.viewerId, action);
        if (next.phase === 'finished') {
          applyLocal({ ...local, game: next, handoff: false, afterReport: null });
          return;
        }
        const nextActorId = next.pending ? next.pending.playerId : next.players[next.current]!.id;
        const handoffNeeded = nextActorId !== local.viewerId;
        // A battle report is shown to the acting player first; hotseatContinue()
        // then hands the device over. Other actions hand over immediately
        // (unless the same player must resolve a prompt for their own turn).
        const hadBattle = next.lastAction?.events.some((e) => e.kind === 'battle') ?? false;
        if (handoffNeeded && hadBattle) {
          applyLocal({ ...local, game: next, viewerId: local.viewerId, handoff: false, afterReport: nextActorId });
        } else {
          applyLocal({ ...local, game: next, viewerId: nextActorId, handoff: handoffNeeded, afterReport: null });
        }
      } catch (err) {
        get().toast(err instanceof Error ? err.message : String(err), 'error');
      }
    },

    hotseatContinue(): void {
      const local = get().local;
      if (!local.active || local.afterReport === null) return;
      applyLocal({ ...local, viewerId: local.afterReport, handoff: true, afterReport: null });
    },

    hotseatRematch(): void {
      startLocalGame(get().local.setup);
    },

    hotseatExit(): void {
      applyLocal({ ...EMPTY_LOCAL, setup: get().local.setup });
    },

    // --- toasts ------------------------------------------------------------
    toast(text: string, kind: Toast['kind'] = 'info'): void {
      const id = ++toastSeq;
      const next = [...get().toasts.slice(-3), { id, kind, text }];
      set({ toasts: next });
      window.setTimeout(() => get().dismissToast(id), kind === 'error' ? 6000 : 4200);
    },

    dismissToast(id: number): void {
      set({ toasts: get().toasts.filter((t) => t.id !== id) });
    },
  };
});

/** Creates the single WebSocket (once) and binds it to the store. Safe under StrictMode. */
export function ensureSocket(): void {
  if (socketBound) return;
  socketBound = true;
  socket = new GameSocket({
    url: defaultServerUrl(),
    getHello: () => {
      const s = useStore.getState();
      return {
        type: 'hello',
        sessionId: s.sessionId,
        name: cleanName(s.name),
        ...(s.roomCode !== null ? { roomCode: s.roomCode } : {}),
      };
    },
    onMessage: (msg) => useStore.getState().handleServerMessage(msg),
    onStatus: (status) => useStore.setState({ status }),
  });
  socket.connect();

  // Reconnect promptly after sleep / network blips instead of waiting for the backoff timer.
  window.addEventListener('online', () => socket?.nudge());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') socket?.nudge();
  });
}
