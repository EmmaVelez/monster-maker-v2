/**
 * Monster Maker v2 — shared type contract.
 *
 * Everything in this file is pure data: the engine state, the actions that
 * change it, the public events the client animates from, and the sanitized
 * views the server (or the local hot-seat mode) hands to each player.
 */

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

export type CardKind =
  | 'labyrinth'
  | 'diversion'
  | 'treasureRoom'
  | 'trap'
  | 'cleric'
  | 'character'
  | 'monster';

export type CharClass = 'Fighter' | 'Elf' | 'Thief' | 'Dwarf' | 'Magic User';

export interface AdventureDef {
  readonly id: string;
  readonly kind: CardKind;
  readonly name: string;
  /** Number of copies in the 125-card Adventure deck. */
  readonly copies: number;
  /** English rules text (shown in the reference and used for tooltips). */
  readonly text: string;
  /** Labyrinth cards: distance advanced. */
  readonly distance?: number;
  /** Character cards: class, dice count and flat bonus (xD+y). */
  readonly charClass?: CharClass;
  readonly dice?: number;
  readonly bonus?: number;
  /** Monster cards: fighting strength and Undead keyword. */
  readonly power?: number;
  readonly undead?: boolean;
}

export type TreasureEffect =
  | { readonly type: 'classBonus'; readonly classes: readonly CharClass[]; readonly amount: number }
  | { readonly type: 'undeadKill' }
  | { readonly type: 'returnDistance'; readonly amount: number }
  | { readonly type: 'monsterPower'; readonly amount: number };

export interface TreasureDef {
  readonly id: string;
  readonly name: string;
  readonly copies: 1;
  /** OPEN treasures are revealed on draw and can never be discarded. */
  readonly open?: boolean;
  readonly valueKind: 'fixed' | 'dice' | 'table';
  /** Fixed gold, or the per-die multiplier when valueKind === 'dice'. */
  readonly value?: number;
  readonly dice?: number;
  readonly minus?: number;
  /** Statue of the Goddess: 1D roll in [highMin, highMax] → high, else low. */
  readonly table?: { readonly highMin: number; readonly highMax: number; readonly high: number; readonly low: number };
  readonly effect?: TreasureEffect;
  readonly text: string;
}

// ---------------------------------------------------------------------------
// Rewards
// ---------------------------------------------------------------------------

export type RewardKey =
  | 'monstersDefeated'
  | 'monstersPlaced'
  | 'labyrinthCards'
  | 'trapsDrawn'
  | 'treasuresDiscarded';

export interface RewardDef {
  readonly key: RewardKey;
  readonly label: string;
  readonly help: string;
}

// ---------------------------------------------------------------------------
// Game state (authoritative — contains secret information)
// ---------------------------------------------------------------------------

export interface CardInstance {
  uid: string;
  defId: string;
}

export interface MonsterInPlay {
  uid: string;
  defId: string;
  placedBy: string;
}

export interface TreasureInstance {
  uid: string;
  defId: string;
  /** Face up to everyone. OPEN treasures start revealed; battle treasures flip. */
  revealed: boolean;
}

export interface PlayerStats {
  monstersDefeated: number;
  monstersPlaced: number;
  labyrinthCards: number;
  trapsDrawn: number;
  treasuresDiscarded: number;
}

export interface PlayerState {
  id: string;
  name: string;
  isBot: boolean;
  hand: CardInstance[];
  /** Labyrinth cards, Diversions and Small Treasure Rooms played in front of the player. */
  labyrinth: CardInstance[];
  monster: MonsterInPlay | null;
  /** Sum of Labyrinth card distances walked on the way in (kept even past the threshold). */
  entryDist: number;
  /** Sum of Labyrinth card distances walked after flipping to the exit side. */
  exitDist: number;
  /** True once the player has reached a treasure chest and flipped to the exit side. */
  exiting: boolean;
  /** True once the player has safely returned to the surface and left the game. */
  exited: boolean;
  treasures: TreasureInstance[];
  /** The Exit Bonus tile (+100g) — held only by the first player to exit. */
  exitBonus: boolean;
  stats: PlayerStats;
}

/** A decision that pauses the turn until the named player resolves it. */
export type Pending =
  | { type: 'trap'; playerId: string }
  | { type: 'treasureDiscard'; playerId: string; drawn: TreasureInstance }
  | { type: 'heal'; playerId: string; clerics: string[]; used: CardInstance[] };

export interface LogEntry {
  readonly seq: number;
  readonly turn: number;
  readonly kind: LogKind;
  readonly text: string;
  readonly playerId?: string;
}

export type LogKind =
  | 'system'
  | 'move'
  | 'battle'
  | 'monster'
  | 'treasure'
  | 'trap'
  | 'heal'
  | 'discard'
  | 'end'
  | 'score';

export interface GameState {
  /** Random seed / id of this deal. */
  gameId: string;
  /** mulberry32 state — kept inside the state so games are serialisable & replayable. */
  rngState: number;
  players: PlayerState[];
  current: number;
  turn: number;
  /** Face-down Adventure draw pile (defIds, top of deck = end of array). */
  deck: string[];
  /** Face-up Adventure discard pile. */
  discard: CardInstance[];
  /** Face-down Treasure draw pile (defIds). */
  treasureDeck: string[];
  /** Face-up Treasure discard pile. */
  treasureDiscard: TreasureInstance[];
  phase: 'playing' | 'finished';
  /** Begins the moment the first player exits safely: no more hand refreshes. */
  endPhase: boolean;
  firstExiter: string | null;
  /** Distance needed to reach the treasure chest (100, or 80/70 for 5/6 players). */
  threshold: number;
  /** Optional short game for 2–4 players (chest at 80). */
  shortGame: boolean;
  /** Optional reward categories enabled for this game (+100g each, unique leader only). */
  rewardKeys: RewardKey[];
  pending: Pending | null;
  log: LogEntry[];
  logSeq: number;
  /** Increments on every accepted action; clients use it to spot fresh events. */
  actionSeq: number;
  lastAction: { seq: number; playerId: string; events: GameEvent[] } | null;
  scores: ScoreRow[] | null;
  uidCounter: number;
  /** Number of traps revealed and re-shuffled during the initial deal (for stats/tests). */
  setupTraps: number;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export type Action =
  | { type: 'move'; cardUid: string }
  | { type: 'placeMonster'; cardUid: string; targetId: string }
  | { type: 'battle'; cardUids: string[] }
  | { type: 'discard'; cardUids: string[] }
  | { type: 'resolveTrap'; keepUid: string }
  | { type: 'resolveTreasureDiscard'; discardUid: string }
  | { type: 'resolveHeal'; heal: boolean; returnUid?: string; clericUid?: string };

// ---------------------------------------------------------------------------
// Public events (safe for every player — no hidden card identities)
// ---------------------------------------------------------------------------

export interface CharacterBattleLine {
  uid: string;
  defId: string;
  /** Individual die results, e.g. [3, 5, 1]. */
  rolls: number[];
  dice: number;
  /** Printed +y bonus. */
  bonus: number;
  /** Bonus granted by class-bonus treasures. */
  treasureBonus: number;
  total: number;
}

export interface TreasureBonusLine {
  uid: string;
  defId: string;
  /** Uid of the character card the treasure was assigned to. */
  targetUid: string;
  amount: number;
}

export type GameEvent =
  | {
      kind: 'move';
      playerId: string;
      defId: string;
      mode: 'enter' | 'exit' | 'diversion' | 'treasureRoom';
      entryDist: number;
      exitDist: number;
      threshold: number;
      reachedChest: boolean;
      exitedSafe: boolean;
      firstExit: boolean;
      discardedMonsterDefId?: string;
    }
  | { kind: 'placeMonster'; playerId: string; targetId: string; monsterDefId: string }
  | {
      kind: 'battle';
      playerId: string;
      monsterDefId: string;
      via: 'dice' | 'cleric' | 'treasure';
      /** Def id of the undead-kill treasure used when via === 'treasure'. */
      undeadKillTreasureDefId?: string;
      characters: CharacterBattleLine[];
      treasureBonuses: TreasureBonusLine[];
      total: number;
      monsterPower: number;
      monsterPenalty: number;
      effectivePower: number;
      won: boolean;
    }
  | { kind: 'discard'; playerId: string; count: number }
  | { kind: 'trap'; playerId: string; trapsDrawn: number; trapDefIds: string[]; negatedByThief: boolean }
  | { kind: 'trapResolved'; playerId: string; keptUid: string; discardedCount: number }
  | { kind: 'treasureDiscard'; playerId: string; discardedUid: string; drawnUid: string }
  | { kind: 'heal'; playerId: string; healed: boolean; returnedDefId?: string; clericDefId?: string };

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

export interface TreasureScoreLine {
  uid: string;
  defId: string;
  name: string;
  value: number;
  rollText: string;
}

export interface RewardLine {
  key: RewardKey;
  label: string;
  amount: number;
}

export interface ScoreRow {
  playerId: string;
  reachedChest: boolean;
  exitedSafe: boolean;
  treasures: number;
  treasureLines: TreasureScoreLine[];
  exitBonus: number;
  penaltyKind: 'none' | 'excess' | 'shortage';
  penalty: number;
  entryDist: number;
  exitDist: number;
  returnMod: number;
  returnTarget: number;
  rewards: RewardLine[];
  rewardTotal: number;
  /** Score from treasures + exit bonus − distance penalty, floored at 0. */
  base: number;
  total: number;
  stats: PlayerStats;
}

// ---------------------------------------------------------------------------
// Sanitized views
// ---------------------------------------------------------------------------

export interface TreasureView {
  uid: string;
  revealed: boolean;
  open: boolean;
  /** Present when the treasure is face up OR when the viewer owns it. */
  defId: string | null;
}

export interface PlayerView {
  id: string;
  name: string;
  isBot: boolean;
  isMe: boolean;
  handCount: number;
  /** Only populated for the viewer. */
  hand: CardInstance[];
  labyrinth: CardInstance[];
  monster: MonsterInPlay | null;
  placedByName?: string;
  entryDist: number;
  exitDist: number;
  /** Sum of return-distance modifiers from the player's treasures (+10 / +20). */
  returnMod: number;
  /** entryDist + returnMod — the exit distance that counts as a safe return. */
  returnTarget: number;
  exiting: boolean;
  exited: boolean;
  exitBonus: boolean;
  treasures: TreasureView[];
  stats: PlayerStats;
}

export interface PendingTreasureOption {
  uid: string;
  defId: string;
  open: boolean;
  revealed: boolean;
  isDrawn: boolean;
  canDiscard: boolean;
}

export type PendingView =
  | { type: 'trap'; playerId: string }
  | { type: 'treasureDiscard'; playerId: string; options?: PendingTreasureOption[] }
  | {
      type: 'heal';
      playerId: string;
      used?: { uid: string; defId: string }[];
      clerics?: { uid: string; defId: string }[];
    };

export interface GameView {
  started: true;
  gameId: string;
  /** Seat id of the player this view was built for. */
  me: string;
  players: PlayerView[];
  current: number;
  currentPlayerId: string;
  turn: number;
  phase: 'playing' | 'finished';
  endPhase: boolean;
  firstExiter: string | null;
  /** Seat id of the room host (who may start a rematch); null in local hot-seat games. */
  hostId: string | null;
  threshold: number;
  shortGame: boolean;
  rewardKeys: RewardKey[];
  deckCount: number;
  discardCount: number;
  treasureDeckCount: number;
  treasureDiscardCount: number;
  pending: PendingView | null;
  log: LogEntry[];
  lastAction: { seq: number; playerId: string; events: GameEvent[] } | null;
  scores: ScoreRow[] | null;
  /** Seat ids of the winner(s); ties list everyone tied for the top score. */
  winners: string[];
  /** Room chat (attached by the server; empty in local hot-seat games). */
  chat: ChatEntry[];
}

// ---------------------------------------------------------------------------
// Lobby / room views and chat
// ---------------------------------------------------------------------------

export interface ChatEntry {
  id: number;
  from: string;
  playerId: string;
  text: string;
  at: number;
  system?: boolean;
}

export interface SeatView {
  id: string;
  name: string;
  isBot: boolean;
  isHost: boolean;
  isMe: boolean;
  /** Humans currently connected (bots are always "present"). */
  connected: boolean;
}

export interface RoomOptions {
  rewardKeys: RewardKey[];
  shortGame: boolean;
}

export interface RoomView {
  code: string;
  hostId: string;
  hostName: string;
  seats: SeatView[];
  inGame: boolean;
  options: RoomOptions;
  chat: ChatEntry[];
}

export const MAX_PLAYERS = 6;
export const MIN_PLAYERS = 2;
export const HAND_SIZE = 5;
export const MAX_TREASURES = 2;
export const EXIT_BONUS_GOLD = 100;
export const REWARD_GOLD = 100;
export const CHAT_MAX_LENGTH = 280;
export const MAX_LOG_ENTRIES = 400;
