import { useMemo, useState } from 'react';
import { ADVENTURE_DEFS, TREASURE_DEFS } from '@mm/game-core';
import type { TreasureDef } from '@mm/game-core';
import { CardArt } from './CardArt';
import { Icon } from './Icon';
import { cardInfo, cn } from './gameLogic';
import { useEscape } from './useEscape';

type RefTab = 'all' | 'labyrinth' | 'special' | 'characters' | 'monsters' | 'treasures';

const TABS: ReadonlyArray<{ key: RefTab; label: string }> = [
  { key: 'all', label: 'All cards' },
  { key: 'labyrinth', label: 'Labyrinth' },
  { key: 'special', label: 'Special' },
  { key: 'characters', label: 'Characters' },
  { key: 'monsters', label: 'Monsters' },
  { key: 'treasures', label: 'Treasures' },
];

const CLASS_ORDER = ['Fighter', 'Elf', 'Thief', 'Dwarf', 'Magic User'];

const LABYRINTH_IDS = ADVENTURE_DEFS.filter((d) => d.kind === 'labyrinth').map((d) => d.id);
const SPECIAL_IDS = ['diversion', 'treasure-room', 'trap', 'cleric'];
const CHARACTER_IDS = ADVENTURE_DEFS.filter((d) => d.kind === 'character')
  .slice()
  .sort(
    (a, b) =>
      CLASS_ORDER.indexOf(a.charClass ?? '') - CLASS_ORDER.indexOf(b.charClass ?? '') ||
      3.5 * (b.dice ?? 0) + (b.bonus ?? 0) - (3.5 * (a.dice ?? 0) + (a.bonus ?? 0)) ||
      a.name.localeCompare(b.name),
  )
  .map((d) => d.id);
const MONSTER_IDS = ADVENTURE_DEFS.filter((d) => d.kind === 'monster')
  .slice()
  .sort((a, b) => (a.power ?? 0) - (b.power ?? 0))
  .map((d) => d.id);

function treasureSortValue(t: TreasureDef): number {
  if (t.valueKind === 'fixed') return t.value ?? 0;
  if (t.valueKind === 'dice') return (t.dice ?? 0) * 3.5 * (t.value ?? 0) - (t.minus ?? 0);
  return 233; // Statue of the Goddess expected value
}
const TREASURE_IDS = TREASURE_DEFS.slice()
  .sort((a, b) => treasureSortValue(b) - treasureSortValue(a) || a.name.localeCompare(b.name))
  .map((t) => t.id);

interface SectionDef {
  title: string;
  note: string;
  ids: string[];
}

const SECTIONS: Record<RefTab, SectionDef[]> = {
  all: [
    { title: 'Labyrinth Cards', note: '50 cards — advance toward the treasure chest', ids: LABYRINTH_IDS },
    { title: 'Special Adventure Cards', note: 'Diversion ×5 · Small Treasure Room ×10 · Trap ×5 · Cleric ×5', ids: SPECIAL_IDS },
    { title: 'Character Cards', note: '30 cards — roll dice in battle', ids: CHARACTER_IDS },
    { title: 'Monster Cards', note: '20 cards — strength 6 to 25, four are Undead', ids: MONSTER_IDS },
    { title: 'Treasure Cards', note: '25 cards — max 2 per player', ids: TREASURE_IDS },
  ],
  labyrinth: [{ title: 'Labyrinth Cards', note: '10 × 15 copies · 20 × 20 · 30 × 10 · 40 × 5', ids: LABYRINTH_IDS }],
  special: [{ title: 'Special Adventure Cards', note: 'Diversion ×5 · Small Treasure Room ×10 · Trap ×5 · Cleric ×5', ids: SPECIAL_IDS }],
  characters: [{ title: 'Character Cards', note: '12 Fighters · 4 Elves · 5 Thieves · 4 Dwarves · 5 Magic Users', ids: CHARACTER_IDS }],
  monsters: [{ title: 'Monster Cards', note: 'Undead (purple): Skeleton 8 · Zombie 11 · Jack-O-Lantern 14 · Dullahan 21', ids: MONSTER_IDS }],
  treasures: [{ title: 'Treasure Cards', note: 'OPEN treasures are revealed and can never be discarded', ids: TREASURE_IDS }],
};

function matches(id: string, query: string): boolean {
  const info = cardInfo(id);
  if (info === null) return false;
  const haystack = [info.name, info.category, info.stat, info.text, info.defId].join(' ').toLowerCase();
  return query.split(/\s+/).every((token) => haystack.includes(token));
}

/** Searchable compendium of all 125 Adventure Cards and 25 Treasure Cards. */
export function CardReference({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<RefTab>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  useEscape(onClose);

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SECTIONS[tab]
      .map((s) => ({ ...s, ids: q === '' ? s.ids : s.ids.filter((id) => matches(id, q)) }))
      .filter((s) => s.ids.length > 0);
  }, [tab, query]);
  const totalShown = sections.reduce((n, s) => n + s.ids.length, 0);
  const selectedInfo = selected !== null ? cardInfo(selected) : null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Card reference"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal ref-modal">
        <header className="ref-head">
          <div className="ref-title-wrap">
            <span className="eyebrow ref-eyebrow">
              <Icon name="search" size={13} /> Compendium
            </span>
            <h2 className="ref-title">
              <Icon name="book" size={20} /> Card Reference
            </h2>
            <p className="ref-subtitle">125 Adventure Cards + 25 Treasure Cards — every card in the box, with English rules text.</p>
          </div>
          <div className="ref-search-wrap">
            <Icon name="search" size={15} />
            <input
              className="ref-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, class, effect…"
              aria-label="Search cards"
              autoFocus
            />
          </div>
          <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="Close card reference">
            <Icon name="x" size={18} />
          </button>
        </header>
        <nav className="ref-tabs" aria-label="Card categories">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              className={cn('ref-tab', tab === t.key && 'is-active')}
              onClick={() => setTab(t.key)}
              aria-pressed={tab === t.key}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div className="ref-body">
          <div className="ref-grid-wrap">
            {totalShown === 0 && (
              <p className="ref-empty">
                No cards match <b>“{query.trim()}”</b> in this category. Try another search or tab.
              </p>
            )}
            {sections.map((section) => (
              <section key={section.title} className="ref-section">
                <h3 className="ref-section-title">
                  {section.title} <span className="ref-section-note">{section.note}</span>
                </h3>
                <div className="ref-grid">
                  {section.ids.map((id) => {
                    const info = cardInfo(id);
                    if (info === null) return null;
                    return (
                      <button
                        key={id}
                        type="button"
                        className={cn('ref-item', selected === id && 'is-active')}
                        onClick={() => setSelected(id)}
                        aria-pressed={selected === id}
                      >
                        <CardArt defId={id} size="ref" zoom={false} />
                        <span className="ref-item-name">{info.name}</span>
                        <span className="ref-item-stat">{info.stat}</span>
                        <span className="ref-item-count">×{info.copies}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
          <aside className="ref-detail" aria-live="polite">
            {selectedInfo !== null ? (
              <>
                <CardArt defId={selectedInfo.defId} size="detail" zoom={false} />
                <h3 className="ref-detail-name">{selectedInfo.name}</h3>
                <p className="ref-detail-cat">
                  {selectedInfo.category}
                  <span className="ref-detail-copies"> · {selectedInfo.copies} in deck</span>
                </p>
                <p className="ref-detail-stat">{selectedInfo.stat}</p>
                <p className="ref-detail-text">{selectedInfo.text}</p>
              </>
            ) : (
              <div className="ref-detail-empty">
                <div className="ref-detail-empty-mark" aria-hidden="true">
                  <Icon name="cards" size={36} />
                </div>
                <p className="ref-detail-empty-title">Inspect a card</p>
                <p className="muted small">
                  Click any card to read its English name, stats and rules. On the table, hover a card to zoom in.
                </p>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
