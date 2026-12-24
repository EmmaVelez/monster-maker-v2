import type {
  AdventureDef,
  CharClass,
  RewardDef,
  RewardKey,
  TreasureDef,
} from '../types';

/**
 * Monster Maker (30th Anniversary Remake Edition) card database.
 *
 * Transcribed from the Tabletop Simulator mod "[ENG] Monster Maker 30th
 * Anniversary Remake Edition" (Steam workshop id 3232136342) and the printed
 * rulebook `Monster_Maker_Rulebook.pdf` in the same image folder:
 *   - the mod's deck objects give the exact composition of the 125-card
 *     Adventure deck and the 25-card Treasure deck;
 *   - the character/monster/labyrinth sheets give the printed stats & names;
 *   - the 25 individual treasure scans give values and effects.
 *
 * Card ids are the lowercase form of their art id: `ch-tamron` → art file
 * `CH-TAMRON.webp`.
 */

// ---------------------------------------------------------------------------
// Adventure deck: 125 cards
// ---------------------------------------------------------------------------

function character(
  id: string,
  name: string,
  charClass: CharClass,
  dice: number,
  bonus: number,
): AdventureDef {
  const strength = bonus > 0 ? `${dice}D+${bonus}` : `${dice}D`;
  const thief = charClass === 'Thief' ? ' Thief: ignores Trap cards when refreshing your hand.' : '';
  return {
    id,
    kind: 'character',
    name,
    copies: 1,
    charClass,
    dice,
    bonus,
    text: `${strength} · ${charClass}.${thief}`,
  };
}

function monster(id: string, name: string, power: number, undead = false): AdventureDef {
  return {
    id,
    kind: 'monster',
    name,
    copies: 1,
    power,
    undead,
    text: `Fighting strength ${power}.${undead ? ' Undead.' : ''}`,
  };
}

const LABYRINTH_DEFS: AdventureDef[] = [
  { id: 'lab-10', kind: 'labyrinth', name: 'Labyrinth 10', copies: 15, distance: 10, text: 'Advance 10 through the labyrinth.' },
  { id: 'lab-20', kind: 'labyrinth', name: 'Labyrinth 20', copies: 20, distance: 20, text: 'Advance 20 through the labyrinth.' },
  { id: 'lab-30', kind: 'labyrinth', name: 'Labyrinth 30', copies: 10, distance: 30, text: 'Advance 30 through the labyrinth.' },
  { id: 'lab-40', kind: 'labyrinth', name: 'Labyrinth 40', copies: 5, distance: 40, text: 'Advance 40 through the labyrinth.' },
];

const SPECIAL_DEFS: AdventureDef[] = [
  {
    id: 'diversion',
    kind: 'diversion',
    name: 'Diversion',
    copies: 5,
    text: 'Labyrinth Card (Alternate Path). Discard the Monster Card in your labyrinth without fighting it. Distance 0.',
  },
  {
    id: 'treasure-room',
    kind: 'treasureRoom',
    name: 'Small Treasure Room',
    copies: 10,
    text: 'Labyrinth Card. Distance 0. Draw one Treasure Card (if both of your treasures are OPEN you cannot draw).',
  },
  {
    id: 'trap',
    kind: 'trap',
    name: 'Trap',
    copies: 5,
    text: 'When drawn while refreshing your hand: keep only 1 card and discard the rest (including the Trap) — unless you hold a Thief, who ignores the Trap and discards it instead.',
  },
  {
    id: 'cleric',
    kind: 'cleric',
    name: 'Cleric',
    copies: 5,
    text: 'Special Character Card. Discard in battle to banish an Undead monster, or discard right after a battle to return one Character Card used in that battle to your hand.',
  },
];

/**
 * The 30 Character Cards, with printed stats.
 * Japanese names were romanised from the card scans.
 */
const CHARACTER_DEFS: AdventureDef[] = [
  // --- Sheet 109 ---
  character('ch-tamron', 'Tamron', 'Fighter', 6, 1),
  character('ch-zeldran', 'Zeldran', 'Fighter', 3, 3),
  character('ch-joan', 'Joan', 'Fighter', 2, 2),
  character('ch-aruru', 'Aruru', 'Elf', 3, 0),
  character('ch-hattatos', 'Hattatos', 'Thief', 1, 1),
  character('ch-shing', 'Shing', 'Thief', 1, 0),
  character('ch-rejik', 'Rejik', 'Thief', 1, 3),
  character('ch-zarusai', 'Zarusai', 'Magic User', 2, 4),
  // --- Sheet 110 ---
  character('ch-roland', 'Roland', 'Fighter', 4, 3),
  character('ch-tartus', 'Tartus', 'Fighter', 2, 3),
  character('ch-rockmock', 'Rockmock', 'Dwarf', 3, 1),
  character('ch-chichina', 'Chichina', 'Fighter', 6, 0),
  character('ch-lufia', 'Lufia', 'Magic User', 5, 4),
  character('ch-irena', 'Irena', 'Fighter', 3, 2),
  character('ch-sigird', 'Sigird', 'Elf', 2, 0),
  character('ch-diane', 'Diane', 'Fighter', 6, 2),
  character('ch-elsais', 'Elsais', 'Elf', 5, 0),
  // --- Sheet 107 ---
  character('ch-golbowa', 'Golbowa', 'Dwarf', 4, 1),
  character('ch-vishnas', 'Vishnas', 'Magic User', 3, 4),
  character('ch-bertanius', 'Bertanius', 'Thief', 1, 2),
  character('ch-canaan', 'Canaan', 'Fighter', 5, 3),
  character('ch-gandawulf', 'Gandawulf', 'Magic User', 6, 4),
  character('ch-nimrem', 'Nimrem', 'Dwarf', 5, 1),
  character('ch-arjaruk', 'Arjaruk', 'Fighter', 6, 3),
  character('ch-lacuna', 'Lacuna', 'Fighter', 4, 2),
  character('ch-loriene', 'Loriene', 'Elf', 4, 0),
  // --- Sheet 104 ---
  character('ch-hahn', 'Hahn', 'Thief', 1, 4),
  character('ch-miku', 'Miku', 'Dwarf', 2, 1),
  character('ch-borgard', 'Borgard', 'Magic User', 4, 4),
  character('ch-miriece', 'Miriece', 'Fighter', 5, 2),
];

/**
 * The 20 Monster Cards, ordered by fighting strength.
 * Undead monsters carry the Undead keyword (purple border on the card).
 */
const MONSTER_DEFS: AdventureDef[] = [
  monster('mo-giant-rat', 'Giant Rat', 6),
  monster('mo-kobold', 'Kobold', 7),
  monster('mo-skeleton', 'Skeleton', 8, true),
  monster('mo-giant-spider', 'Giant Spider', 9),
  monster('mo-goblin', 'Goblin', 10),
  monster('mo-zombie', 'Zombie', 11, true),
  monster('mo-hell-hound', 'Hell Hound', 12),
  monster('mo-lizardman', 'Lizardman', 13),
  monster('mo-jack-o-lantern', 'Jack-O-Lantern', 14, true),
  monster('mo-gargoyle', 'Gargoyle', 15),
  monster('mo-ogre', 'Ogre', 16),
  monster('mo-cockatrice', 'Cockatrice', 17),
  monster('mo-slime', 'Slime', 18),
  monster('mo-minotaur', 'Minotaur', 19),
  monster('mo-wyvern', 'Wyvern', 20),
  monster('mo-dullahan', 'Dullahan', 21, true),
  monster('mo-troll', 'Troll', 22),
  monster('mo-chimera', 'Chimera', 23),
  monster('mo-black-magician', 'Black Magician', 24),
  monster('mo-dragon', 'Dragon', 25),
];

export const ADVENTURE_DEFS: AdventureDef[] = [
  ...LABYRINTH_DEFS,
  ...SPECIAL_DEFS,
  ...CHARACTER_DEFS,
  ...MONSTER_DEFS,
];

export const DEFS: Record<string, AdventureDef> = Object.fromEntries(
  ADVENTURE_DEFS.map((d) => [d.id, d]),
);

// ---------------------------------------------------------------------------
// Treasure deck: 25 cards
// ---------------------------------------------------------------------------

export const TREASURE_DEFS: TreasureDef[] = [
  {
    id: 'tr-holy-sword', name: 'Holy Sword', copies: 1, valueKind: 'fixed', value: 300,
    effect: { type: 'classBonus', classes: ['Fighter'], amount: 3 },
    text: '300g. Fighter +3 in battle.',
  },
  {
    id: 'tr-pile-of-silver-coin', name: 'Pile of Silver Coin', copies: 1, valueKind: 'fixed', value: 200, open: true,
    effect: { type: 'returnDistance', amount: 10 },
    text: '200g. OPEN. Heavy: your return distance is +10 (you must travel 10 further to exit).',
  },
  {
    id: 'tr-burning-axe', name: 'Burning Axe', copies: 1, valueKind: 'fixed', value: 150,
    effect: { type: 'classBonus', classes: ['Fighter', 'Dwarf'], amount: 2 },
    text: '150g. Fighter or Dwarf +2 in battle.',
  },
  {
    id: 'tr-moonlight-dagger', name: 'Moonlight Dagger', copies: 1, valueKind: 'fixed', value: 150,
    effect: { type: 'classBonus', classes: ['Thief', 'Fighter'], amount: 2 },
    text: '150g. Thief or Fighter +2 in battle.',
  },
  {
    id: 'tr-ancient-amulet', name: 'Ancient Amulet', copies: 1, valueKind: 'fixed', value: 150,
    effect: { type: 'undeadKill' },
    text: '150g. Eliminates an Undead monster in battle. The treasure is revealed and kept.',
  },
  {
    id: 'tr-demon-statue', name: 'Demon Statue', copies: 1, valueKind: 'dice', value: 20, dice: 5, minus: 200,
    text: '5D × 20g − 200g at Victory Judgment (minimum 0g).',
  },
  {
    id: 'tr-earth-staff', name: 'Earth Staff', copies: 1, valueKind: 'fixed', value: 150,
    effect: { type: 'classBonus', classes: ['Magic User', 'Elf'], amount: 2 },
    text: '150g. Magic User or Elf +2 in battle.',
  },
  {
    id: 'tr-goddess-statue', name: 'Goddess Statue', copies: 1, valueKind: 'table', dice: 1,
    table: { highMin: 1, highMax: 4, high: 300, low: 100 },
    text: 'Roll 1D at Victory Judgment: 1–4 = 300g, 5–6 = 100g.',
  },
  {
    id: 'tr-pile-of-gold-coin', name: 'Pile of Gold Coin', copies: 1, valueKind: 'fixed', value: 300, open: true,
    effect: { type: 'returnDistance', amount: 10 },
    text: '300g. OPEN. Heavy: your return distance is +10 (you must travel 10 further to exit).',
  },
  {
    id: 'tr-holy-grail', name: 'Holy Grail', copies: 1, valueKind: 'fixed', value: 250,
    effect: { type: 'undeadKill' },
    text: '250g. Eliminates an Undead monster in battle. The treasure is revealed and kept.',
  },
  {
    id: 'tr-book-of-contraindications', name: 'Book of Contraindications', copies: 1, valueKind: 'dice', value: 40, dice: 2, minus: 100,
    text: '2D × 40g − 100g at Victory Judgment (minimum 0g).',
  },
  {
    id: 'tr-thunder-spear', name: 'Thunder Spear', copies: 1, valueKind: 'fixed', value: 150,
    effect: { type: 'classBonus', classes: ['Fighter'], amount: 3 },
    text: '150g. Fighter +3 in battle.',
  },
  {
    id: 'tr-golden-statue', name: 'Golden Statue', copies: 1, valueKind: 'fixed', value: 200,
    text: '200g. No special effect.',
  },
  {
    id: 'tr-frozen-sword', name: 'Frozen Sword', copies: 1, valueKind: 'fixed', value: 200,
    effect: { type: 'classBonus', classes: ['Fighter', 'Elf'], amount: 2 },
    text: '200g. Fighter or Elf +2 in battle.',
  },
  {
    id: 'tr-princess', name: 'Princess', copies: 1, valueKind: 'fixed', value: 400, open: true,
    effect: { type: 'monsterPower', amount: 2 },
    text: '400g. OPEN. Monsters have −2 fighting strength in your battles.',
  },
  {
    id: 'tr-mithril-armour', name: 'Mithril Armour', copies: 1, valueKind: 'fixed', value: 250,
    effect: { type: 'classBonus', classes: ['Fighter', 'Dwarf'], amount: 3 },
    text: '250g. Fighter or Dwarf +3 in battle.',
  },
  {
    id: 'tr-crown-of-kings', name: 'Crown of Kings', copies: 1, valueKind: 'fixed', value: 300,
    text: '300g. No special effect.',
  },
  {
    id: 'tr-ancient-texts', name: 'Ancient Texts', copies: 1, valueKind: 'dice', value: 50, dice: 1,
    text: '1D × 50g at Victory Judgment.',
  },
  {
    id: 'tr-mysterious-map', name: 'Mysterious Map', copies: 1, valueKind: 'dice', value: 20, dice: 3,
    text: '3D × 20g at Victory Judgment.',
  },
  {
    id: 'tr-sun-ring', name: 'Sun Ring', copies: 1, valueKind: 'fixed', value: 250,
    effect: { type: 'classBonus', classes: ['Magic User', 'Elf'], amount: 2 },
    text: '250g. Magic User or Elf +2 in battle.',
  },
  {
    id: 'tr-royal-tomb-map', name: 'Royal Tomb Map', copies: 1, valueKind: 'dice', value: 10, dice: 6,
    text: '6D × 10g at Victory Judgment.',
  },
  {
    id: 'tr-statue-of-a-hero', name: 'Statue of a Hero', copies: 1, valueKind: 'fixed', value: 250, open: true,
    effect: { type: 'returnDistance', amount: 20 },
    text: '250g. OPEN. Heavy: your return distance is +20 (you must travel 20 further to exit).',
  },
  {
    // Printed text: "Warrior or Dwarf +2". In this edition "Warrior" refers to the Fighter class.
    id: 'tr-mithril-shield', name: 'Mithril Shield', copies: 1, valueKind: 'fixed', value: 200,
    effect: { type: 'classBonus', classes: ['Fighter', 'Dwarf'], amount: 2 },
    text: '200g. Fighter (printed "Warrior") or Dwarf +2 in battle.',
  },
  {
    id: 'tr-magic-grimoire', name: 'Magic Grimoire', copies: 1, valueKind: 'fixed', value: 200,
    effect: { type: 'classBonus', classes: ['Magic User'], amount: 3 },
    text: '200g. Magic User +3 in battle.',
  },
  {
    id: 'tr-wind-bow', name: 'Wind Bow', copies: 1, valueKind: 'fixed', value: 150,
    effect: { type: 'classBonus', classes: ['Thief', 'Elf'], amount: 2 },
    text: '150g. Thief or Elf +2 in battle.',
  },
];

export const TREASURE: Record<string, TreasureDef> = Object.fromEntries(
  TREASURE_DEFS.map((d) => [d.id, d]),
);

// ---------------------------------------------------------------------------
// Deck helpers
// ---------------------------------------------------------------------------

export const ADVENTURE_DECK_SIZE = ADVENTURE_DEFS.reduce((n, d) => n + d.copies, 0); // 125
export const TREASURE_DECK_SIZE = TREASURE_DEFS.length; // 25

/** Ordered list of the 125 Adventure card defIds (not shuffled). */
export function adventureDeckIds(): string[] {
  const ids: string[] = [];
  for (const d of ADVENTURE_DEFS) {
    for (let i = 0; i < d.copies; i++) ids.push(d.id);
  }
  return ids;
}

/** Ordered list of the 25 Treasure card defIds (not shuffled). */
export function treasureDeckIds(): string[] {
  return TREASURE_DEFS.map((d) => d.id);
}

/**
 * Distance needed to reach the treasure chest.
 * Standard: 100 (2–4 players), 80 (5 players), 70 (6 players).
 * The optional short game lowers the 2–4 player threshold to 80.
 */
export function thresholdFor(playerCount: number, shortGame = false): number {
  if (playerCount >= 6) return 70;
  if (playerCount >= 5) return 80;
  return shortGame ? 80 : 100;
}

export const REWARD_DEFS: readonly RewardDef[] = [
  { key: 'monstersDefeated', label: 'Most monsters defeated', help: '+100g to the sole player who defeated the most monsters.' },
  { key: 'monstersPlaced', label: 'Most monsters placed', help: '+100g to the sole player who placed the most monsters in rival labyrinths.' },
  { key: 'labyrinthCards', label: 'Most labyrinth cards played', help: '+100g to the sole player who played the most Labyrinth Cards (Diversions and Small Treasure Rooms count).' },
  { key: 'trapsDrawn', label: 'Most traps drawn', help: '+100g to the sole player who drew the most Trap cards.' },
  { key: 'treasuresDiscarded', label: 'Most treasures discarded', help: '+100g to the sole player who discarded the most Treasure Cards.' },
];

export const ALL_REWARD_KEYS: readonly RewardKey[] = REWARD_DEFS.map((r) => r.key);

export function rewardDef(key: RewardKey): RewardDef {
  const def = REWARD_DEFS.find((r) => r.key === key);
  if (!def) throw new Error(`Unknown reward key: ${key}`);
  return def;
}

/** True for cards that count as Labyrinth Cards while played (Labyrinth / Diversion / Small Treasure Room). */
export function isLabyrinthLike(def: AdventureDef): boolean {
  return def.kind === 'labyrinth' || def.kind === 'diversion' || def.kind === 'treasureRoom';
}
