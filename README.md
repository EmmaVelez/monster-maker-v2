# Monster Maker v2

A multiplayer browser deck-building game in the style of the Resident Evil Deck
Building Game — built from the **Monster Maker 30th Anniversary Remake Edition**
rulebook and the real card art in the local Tabletop Simulator mod. Race
through the labyrinth, dodge monsters planted by rivals, battle with dice, grab
treasure, and get back to the surface before anyone else.

> Unofficial fan project. Monster Maker is a design of Sho Project / Epoch;
> card art comes from the TTS workshop mod *"[ENG] Monster Maker 30th
> Anniversary Remake Edition"* (id 3232136342). Not for commercial use.

![Landing page](docs/screenshots/landing.webp)

| Online table | Battle report |
| --- | --- |
| ![Game table](docs/screenshots/table.webp) | ![Battle report](docs/screenshots/battle.webp) |
| **Victory Judgment** | **Card Reference** |
| ![Victory Judgment](docs/screenshots/victory.webp) | ![Card Reference](docs/screenshots/card-reference.webp) |
| **Waiting room** | **Trap prompt** |
| ![Room lobby](docs/screenshots/lobby.webp) | ![Trap prompt](docs/screenshots/prompt-trap.webp) |
| **Mid-game (chat open)** | **Mobile layout** |
| ![Mid-game table](docs/screenshots/table-midgame.webp) | ![Mobile layout](docs/screenshots/mobile.webp) |

## Highlights

- **Complete rules engine** — 125-card Adventure deck and 25-card Treasure
  deck with the exact composition of the physical game; one action per turn
  (move / place monster / battle / discard), hand refresh, Traps & Thieves,
  treasure limit and OPEN rules, Diversion and Small Treasure Room, Cleric
  banish & healing, undead-kill and class-bonus treasures, Princess, the End
  Phase, and the full Victory Judgment with dice-value treasures and distance
  penalties. See [`RULES.md`](RULES.md).
- **Real card art everywhere** — 94 WebP images sliced from the mod's card
  sheets and individual scans (characters, monsters, labyrinth & special cards,
  all 25 treasures, card backs, enter/exit tiles, exit bonus token, help cards,
  cover illustration). Hover any card for a large zoom with English name, stats
  and rules text.
- **Online multiplayer** — create a room, share the 4-character code, add bots
  (2–6 players). Includes chat, spectators for late joiners, automatic
  reconnection after a refresh (same seat, same hand), host migration, AI
  takeover when a player leaves mid-game, rematch, and live presence counts.
- **Bots** — a forecast-driven heuristic that computes exact dice win
  probabilities, blocks rivals who are close to the chest, cycles dead hands,
  and resolves every prompt. Used for empty seats and for the 250-game soak
  simulation.
- **Pass & Play** — play locally on one device with a privacy hand-off screen
  between players. Same engine, same table UI, no server needed.
- **At-a-glance table** — progress tracks (entering / returning / returned),
  labyrinth strips with distance totals, treasure and monster cards, a battle
  forecast with min/max/average and **exact win chance**, animated dice battle
  reports, prompt modals (Trap / third treasure / Cleric healing), and a
  detailed Victory Judgment breakdown.
- **Card Reference & Rules** — searchable compendium of every card with counts
  and English rules text; a full How to Play modal with the box's reference
  cards.
- **Responsive** — works on desktop, tablet and phone layouts.
- **Deploy-ready** — single Render Web Service (static SPA + WebSocket on one
  origin) via [`render.yaml`](render.yaml).

## Quick start

Requirements: **Node.js 20+** (Render pins 22.10.0) and npm 9+.

```bash
npm install
npm run build          # typechecks + builds the client into client/dist
npm start              # single server on http://localhost:8080 (SPA + WebSocket)
```

Open <http://localhost:8080>.

### Development

```bash
npm run dev:server     # game server on :8080 (tsx watch)
npm run dev:client     # Vite dev server on :5173 (open http://localhost:5173)
```

In dev the client connects to `ws://localhost:8080`; override with
`?server=ws://host:port` or `VITE_WS_URL`. The default port can be changed with
`PORT`.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run build` | Typecheck + Vite production build of the client |
| `npm start` | Start the production server (`PORT` default 8080) |
| `npm test` | All tests: game-core 120 · server 36 · client 25 = **181** |
| `npm run typecheck` | `tsc --noEmit` in all three workspaces |
| `npm run smoke` | 21-check deploy smoke test against the real server + built client |
| `npm run simulate -- 10` | All-bot soak/balance simulation (2–6 players, standard & optional rules) |
| `npm run dev:server` / `dev:client` | Development processes |

## Deploy to Render

The repository ships a Render blueprint ([`render.yaml`](render.yaml)) defining
one free **Web Service**:

1. Push the repo to GitHub (already at
   <https://github.com/EmmaVelez/monster-maker-v2>).
2. In the Render dashboard choose **New → Blueprint** and select the repo
   (or **New → Web Service** and copy the two commands below).
3. Render runs:
   - **Build:** `npm ci --include=dev && npm run build --workspace client`
   - **Start:** `npm run start --workspace server`
   - **Health check:** `/healthz`
   - **Env:** `NODE_VERSION=22.10.0`
4. The server serves `client/dist` (hashed assets with immutable caching, SPA
   fallback, `/healthz`) **and** hosts the WebSocket on the same origin/port,
   so the browser connects to `wss://<your-service>.onrender.com` automatically.

Notes:

- No database is needed. Rooms live in server memory: a restart, redeploy or
  free-tier idle spin-down clears rooms and games in progress — just create a
  new room.
- `STATIC_DIR` does not need to be set; the server resolves `client/dist`
  relative to the repository root (an explicit `STATIC_DIR` is honoured too).
- `tsx` and `ws` are runtime dependencies (not devDependencies) so the start
  command works with Render's production install.

## How to play (short version)

Full rules and rulings: [`RULES.md`](RULES.md). The in-app **How to Play**
modal has the same content plus the box's reference cards.

- 2–6 players. Everyone starts with 5 Adventure Cards. Chest distance is 100
  (80 with 5 players, 70 with 6; optional short game 80 with 2–4).
- On your turn take **one** action: **move** (play a Labyrinth Card / Diversion
  / Small Treasure Room), **place a monster** on a rival, **battle** the
  monster in your labyrinth, or **discard** any number of cards. Then refresh
  to 5.
- Reach the chest to draw a treasure and flip to Exit. Return with at least
  your entry distance (+ heavy-treasure modifiers) to leave safely. First out
  gets the +100g Exit Bonus tile and starts the End Phase (no more refreshes).
- Treasures: max 2; OPEN treasures are revealed and can never be discarded;
  if both are OPEN you cannot draw. Heavy OPEN treasures add +10/+20 to the
  distance you must walk back.
- Traps drawn while refreshing make you keep only 1 card — unless you hold a
  Thief.
- Victory Judgment: treasures + exit bonus − distance penalty (overshoot ×2g,
  shortfall ×10g, never below 0). Players who never reached the chest score 0g.
- Optional reward rules (+100g each, sole leader only): most monsters
  defeated / placed, most labyrinth cards played, most traps drawn, most
  treasures discarded.

## Project layout

```
monster-maker-v2/
├─ game-core/          pure TypeScript engine, card data, bot, protocol types
│  └─ src/data/CARD-ART/   94 WebP card & table images
├─ server/             Hub (rooms, bots, chat, reconnect) + HTTP/WebSocket app
├─ client/             React 18 + Vite + zustand UI
├─ tools/              slice_art.py · smoke.mjs · simulate.ts
├─ docs/screenshots/   README images
├─ render.yaml         Render blueprint
├─ RULES.md            complete rules digest, rulings, card appendices
├─ PLAN.md             design, milestones, verification, follow-ups
└─ README.md
```

Key modules:

- `game-core/src/engine.ts` — `createGame`, pure `applyAction`, `previewBattleFor`
  (shared forecast for UI/bot), `buildGameView` (per-player sanitizer),
  `finishGame` (Victory Judgment). All randomness comes from a mulberry32 state
  stored inside `GameState`, so games are deterministic and serialisable.
- `game-core/src/bot.ts` — heuristic bot with exact win-chance evaluation.
- `server/src/rooms.ts` — `Hub`: 4-letter rooms, seats, connection/session
  handling, spectators, chat, bot scheduler, rematch, cleanup timers.
- `server/src/app.ts` — `createApp`: static SPA serving + `/healthz` +
  `WebSocketServer` with heartbeat on one HTTP server.
- `client/src/store.ts` — zustand store for the online session and the local
  pass-and-play state machine.
- `client/src/ui/gameLogic.ts` — view-level rules and helpers (movement/placement
  legality, battle selection, forecast, scoring ranks) shared by components and
  tested against the engine.

## Card data & art provenance

- **Adventure deck (125)**: Labyrinth 10 ×15, Labyrinth 20 ×20, Labyrinth 30
  ×10, Labyrinth 40 ×5, Diversion ×5, Small Treasure Room ×10, Trap ×5, Cleric
  ×5, 30 unique Character Cards, 20 unique Monster Cards (strength 6–25; four
  Undead). Counts were read directly from the TTS mod's deck objects and are
  asserted in `game-core/src/data.test.ts`.
- **Treasure deck (25)**: every card once, values/effects transcribed from the
  individual scans.
- **Art**: `tools/slice_art.py` reads the local `monster` image folder and
  writes `game-core/src/data/CARD-ART/<ID>.webp`; card def ids are the
  lowercase art ids (`ch-diane` → `CH-DIANE.webp`). Dropping another WebP into
  that folder is enough for Vite to bundle it.
- Character and monster scans carry Japanese printed names; English names are
  romanised from the card name plates, and English stats/rules text is shown
  in zoom captions, the reference and tooltips.
- The 30th Anniversary rulebook's two inconsistent worked examples are resolved
  in [`RULES.md`](RULES.md) ("Rulings & edge cases").

## Testing

```bash
npm test          # 181 tests: game-core 120, server 36, client 25
npm run smoke     # 21 checks: health, SPA assets/MIME/cache, traversal, live WS game
npm run simulate  # all-bot soak: card conservation, finish rate, battle/trap stats
```

- **game-core** — deck composition & art presence, setup (including Trap
  replacement and re-shuffle), movement/chest/exit/overspend, Diversion/Small
  Treasure Room blocking, monster placement restrictions, dice battles with
  rolls recorded, loss/no-carry-over, Cleric banish & heal, undead-kill
  treasures, class-bonus assignment/reveal, Princess, treasure limit/OPEN/
  third-discard, Traps/Thief, End Phase rules, scoring (rulebook examples,
  dice floors, rewards, ties, zero floor), view sanitisation, determinism, and
  all-bot simulations for 2–6 players.
- **server** — lobby & seat lifecycle, host controls/transfer, options,
  bots acting automatically, reconnect after disconnect, mid-game AI takeover,
  spectators, chat sanitisation, full game to Victory Judgment + rematch, room
  cleanup, malformed input, real HTTP static serving (MIME, caching, SPA
  fallback, traversal) and a real WebSocket round trip.
- **client** — view helper parity with the engine across full bot games
  (`hasOtherAction` and `battleForecast` vs `previewBattle`), battle selection
  rules, scoring ranks/card info, and the pass-and-play state machine
  (hand-offs, own-prompt pause, deferred hand-off after battles, Victory
  Judgment, rematch, errors) plus online message handling.

## Known limitations

- Rooms and games are **in memory** (no persistence); a server restart clears
  them.
- The optional **3-round rule** (three games, combined score) is not
  implemented; rematches are independent.
- Bot strength is heuristic, not optimal play.
- Card art is from fan-made TTS scans; some monster scans have slight edge
  imperfections which are hidden by the rounded card frame.
- The online lobby shows live presence counts but no public room browser
  (rooms are joined by code).
