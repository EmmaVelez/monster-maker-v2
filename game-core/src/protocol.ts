import type { Action, GameView, RewardKey, RoomView } from './types';

/**
 * WebSocket protocol shared by the authoritative server and the browser client.
 * Every message is a JSON object with a `type` discriminator.
 */

export interface Presence {
  /** Distinct connected sessions. */
  online: number;
  /** Rooms with a game currently in progress. */
  games: number;
}

export type ClientMessage =
  | { type: 'hello'; sessionId: string; name: string; roomCode?: string }
  | { type: 'createRoom'; name?: string }
  | { type: 'joinRoom'; code: string; name?: string }
  | { type: 'leaveRoom' }
  | { type: 'setOptions'; rewardKeys?: RewardKey[]; shortGame?: boolean }
  | { type: 'addBot' }
  | { type: 'removeBot'; seatId: string }
  | { type: 'startGame' }
  | { type: 'rematch' }
  | { type: 'action'; action: Action }
  | { type: 'chat'; text: string };

export type ServerMessage =
  | { type: 'welcome'; sessionId: string; presence: Presence }
  | { type: 'room'; view: RoomView }
  | { type: 'state'; view: GameView }
  | { type: 'left'; reason?: string }
  | { type: 'presence'; presence: Presence }
  | { type: 'error'; message: string };

export const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{6,64}$/;
export const ROOM_CODE_PATTERN = /^[A-Z0-9]{4}$/;
export const MAX_NAME_LENGTH = 20;
export const MAX_CHAT_ENTRIES = 100;
