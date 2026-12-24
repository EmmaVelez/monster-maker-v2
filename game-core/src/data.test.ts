import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ADVENTURE_DECK_SIZE,
  ADVENTURE_DEFS,
  ALL_REWARD_KEYS,
  DEFS,
  REWARD_DEFS,
  TREASURE,
  TREASURE_DECK_SIZE,
  TREASURE_DEFS,
  adventureDeckIds,
  thresholdFor,
  treasureDeckIds,
} from './data/cards';

const ART_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'CARD-ART');

describe('Adventure deck composition (from the TTS mod deck objects)', () => {
  it('has exactly 125 cards with the published breakdown', () => {
    const ids = adventureDeckIds();
    expect(ids).toHaveLength(125);
    expect(ADVENTURE_DECK_SIZE).toBe(125);
    const counts = new Map<string, number>();
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);

    // Labyrinth 50: 10x15, 20x20, 30x10, 40x5
    expect(counts.get('lab-10')).toBe(15);
    expect(counts.get('lab-20')).toBe(20);
    expect(counts.get('lab-30')).toBe(10);
    expect(counts.get('lab-40')).toBe(5);
    // 5 Diversion, 10 Small Treasure Room, 5 Trap, 5 Cleric
    expect(counts.get('diversion')).toBe(5);
    expect(counts.get('treasure-room')).toBe(10);
    expect(counts.get('trap')).toBe(5);
    expect(counts.get('cleric')).toBe(5);
    // 30 unique characters (plus the 5 Clerics above)
    const characters = ADVENTURE_DEFS.filter((d) => d.kind === 'character');
    expect(characters).toHaveLength(30);
    for (const c of characters) expect(counts.get(c.id)).toBe(1);
    // 20 unique monsters
    const monsters = ADVENTURE_DEFS.filter((d) => d.kind === 'monster');
    expect(monsters).toHaveLength(20);
    for (const m of monsters) expect(counts.get(m.id)).toBe(1);

    // Every def's declared copies match the built deck.
    for (const def of ADVENTURE_DEFS) expect(counts.get(def.id)).toBe(def.copies);
  });

  it('has 30 unique ids and every id maps to a def', () => {
    const ids = ADVENTURE_DEFS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(DEFS[id]?.id).toBe(id);
  });

  it('monsters are exactly strength 6..25 with four Undead', () => {
    const monsters = ADVENTURE_DEFS.filter((d) => d.kind === 'monster');
    expect(monsters.map((m) => m.power).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([
      6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25,
    ]);
    const undead = monsters.filter((m) => m.undead).map((m) => m.name).sort();
    expect(undead).toEqual(['Dullahan', 'Jack-O-Lantern', 'Skeleton', 'Zombie']);
    expect(DEFS['mo-dragon']?.power).toBe(25);
    expect(DEFS['mo-giant-rat']?.power).toBe(6);
  });

  it('character classes and printed strengths are transcribed', () => {
    const chars = ADVENTURE_DEFS.filter((d) => d.kind === 'character');
    const byClass = new Map<string, number>();
    for (const c of chars) byClass.set(c.charClass ?? '', (byClass.get(c.charClass ?? '') ?? 0) + 1);
    expect(byClass.get('Fighter')).toBe(12);
    expect(byClass.get('Elf')).toBe(4);
    expect(byClass.get('Thief')).toBe(5);
    expect(byClass.get('Dwarf')).toBe(4);
    expect(byClass.get('Magic User')).toBe(5);
    const diane = DEFS['ch-diane']!;
    expect([diane.name, diane.charClass, diane.dice, diane.bonus]).toEqual(['Diane', 'Fighter', 6, 2]);
    const shing = DEFS['ch-shing']!;
    expect([shing.charClass, shing.dice, shing.bonus]).toEqual(['Thief', 1, 0]);
    expect(shing.text).toMatch(/Thief: ignores Trap/);
    const borgard = DEFS['ch-borgard']!;
    expect([borgard.charClass, borgard.dice, borgard.bonus]).toEqual(['Magic User', 4, 4]);
  });
});

describe('Treasure deck (25 cards)', () => {
  it('has 25 unique cards', () => {
    expect(TREASURE_DECK_SIZE).toBe(25);
    expect(TREASURE_DEFS).toHaveLength(25);
    expect(new Set(TREASURE_DEFS.map((t) => t.id)).size).toBe(25);
    expect(treasureDeckIds()).toHaveLength(25);
    for (const t of TREASURE_DEFS) expect(TREASURE[t.id]?.id).toBe(t.id);
  });

  it('transcribes the printed values and effects', () => {
    const sword = TREASURE['tr-holy-sword']!;
    expect([sword.value, sword.open]).toEqual([300, undefined]);
    expect(sword.effect).toEqual({ type: 'classBonus', classes: ['Fighter'], amount: 3 });

    const grail = TREASURE['tr-holy-grail']!;
    expect([grail.value, grail.effect]).toEqual([250, { type: 'undeadKill' }]);
    expect(TREASURE['tr-ancient-amulet']).toMatchObject({ value: 150, effect: { type: 'undeadKill' } });

    // Heavy OPEN treasures add to the distance that must be walked back.
    expect(TREASURE['tr-pile-of-gold-coin']).toMatchObject({ value: 300, open: true, effect: { type: 'returnDistance', amount: 10 } });
    expect(TREASURE['tr-pile-of-silver-coin']).toMatchObject({ value: 200, open: true, effect: { type: 'returnDistance', amount: 10 } });
    expect(TREASURE['tr-statue-of-a-hero']).toMatchObject({ value: 250, open: true, effect: { type: 'returnDistance', amount: 20 } });
    expect(TREASURE['tr-princess']).toMatchObject({ value: 400, open: true, effect: { type: 'monsterPower', amount: 2 } });

    // Random-value treasures.
    expect(TREASURE['tr-ancient-texts']).toMatchObject({ valueKind: 'dice', dice: 1, value: 50 });
    expect(TREASURE['tr-mysterious-map']).toMatchObject({ valueKind: 'dice', dice: 3, value: 20 });
    expect(TREASURE['tr-royal-tomb-map']).toMatchObject({ valueKind: 'dice', dice: 6, value: 10 });
    expect(TREASURE['tr-book-of-contraindications']).toMatchObject({ valueKind: 'dice', dice: 2, value: 40, minus: 100 });
    expect(TREASURE['tr-demon-statue']).toMatchObject({ valueKind: 'dice', dice: 5, value: 20, minus: 200 });
    expect(TREASURE['tr-goddess-statue']?.table).toEqual({ highMin: 1, highMax: 4, high: 300, low: 100 });

    // Plain fixed values.
    expect(TREASURE['tr-crown-of-kings']).toMatchObject({ value: 300, valueKind: 'fixed' });
    expect(TREASURE['tr-crown-of-kings']?.effect).toBeUndefined();
    expect(TREASURE['tr-mithril-shield']?.effect).toEqual({ type: 'classBonus', classes: ['Fighter', 'Dwarf'], amount: 2 });
    expect(TREASURE['tr-mithril-armour']?.effect).toEqual({ type: 'classBonus', classes: ['Fighter', 'Dwarf'], amount: 3 });
    expect(TREASURE['tr-thunder-spear']?.effect).toEqual({ type: 'classBonus', classes: ['Fighter'], amount: 3 });
    expect(TREASURE['tr-burning-axe']?.effect).toEqual({ type: 'classBonus', classes: ['Fighter', 'Dwarf'], amount: 2 });
  });
});

describe('Rules data helpers', () => {
  it('computes the chest threshold per player count and the optional short game', () => {
    expect([2, 3, 4, 5, 6].map((n) => thresholdFor(n))).toEqual([100, 100, 100, 80, 70]);
    expect([2, 3, 4, 5, 6].map((n) => thresholdFor(n, true))).toEqual([80, 80, 80, 80, 70]);
  });

  it('lists the five optional reward categories', () => {
    expect(REWARD_DEFS).toHaveLength(5);
    expect(ALL_REWARD_KEYS).toEqual(['monstersDefeated', 'monstersPlaced', 'labyrinthCards', 'trapsDrawn', 'treasuresDiscarded']);
  });

  it('ships a WebP art file for every card def and table asset', () => {
    const files = new Set(fs.readdirSync(ART_DIR));
    for (const def of ADVENTURE_DEFS) expect(files.has(`${def.id.toUpperCase()}.webp`), `${def.id} art`).toBe(true);
    for (const def of TREASURE_DEFS) expect(files.has(`${def.id.toUpperCase()}.webp`), `${def.id} art`).toBe(true);
    for (const asset of [
      'BACK-ADVENTURE', 'BACK-REVERSE', 'BACK-TREASURE', 'TILE-ENTER', 'TILE-EXIT',
      'TOKEN-EXIT-BONUS', 'ART-COVER', 'ART-LOGO', 'HELP-TURN', 'HELP-ENDGAME', 'SHEET-SCORING',
    ]) {
      expect(files.has(`${asset}.webp`), `${asset} asset`).toBe(true);
    }
  });
});
