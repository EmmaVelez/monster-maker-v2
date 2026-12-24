/**
 * Card art URLs.
 *
 * The artwork lives in `game-core/src/data/CARD-ART/<ID>.webp` — one WebP per
 * card id (the uppercase form of the def id), sliced from the Tabletop
 * Simulator mod's card sheets by `tools/slice_art.py`. Vite globs the folder
 * at build time so there is no manifest to keep in sync and the browser only
 * downloads the images actually rendered.
 */
const modules = import.meta.glob('../../../game-core/src/data/CARD-ART/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const BY_ID: Record<string, string> = {};
for (const [path, url] of Object.entries(modules)) {
  const file = path.slice(path.lastIndexOf('/') + 1).replace(/\.webp$/i, '');
  BY_ID[file.toUpperCase()] = url;
}

/** Art URL for a card def id (e.g. `ch-diane` → CH-DIANE.webp), or undefined. */
export function artUrl(defId: string): string | undefined {
  return BY_ID[defId.toUpperCase()];
}

function asset(name: string): string | undefined {
  return BY_ID[name];
}

/** Shared table assets (backs, tiles, token, cover art, help cards). */
export const ART = {
  backAdventure: asset('BACK-ADVENTURE'),
  backReverse: asset('BACK-REVERSE'),
  backTreasure: asset('BACK-TREASURE'),
  tileEnter: asset('TILE-ENTER'),
  tileExit: asset('TILE-EXIT'),
  exitBonus: asset('TOKEN-EXIT-BONUS'),
  cover: asset('ART-COVER'),
  logo: asset('ART-LOGO'),
  helpTurn: asset('HELP-TURN'),
  helpEndgame: asset('HELP-ENDGAME'),
  scoringSheet: asset('SHEET-SCORING'),
} as const;

/** Every art URL, used to warm the browser cache after first paint. */
export const ALL_ART_URLS: readonly string[] = Object.values(BY_ID);
