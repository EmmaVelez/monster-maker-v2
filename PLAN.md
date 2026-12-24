# Monster Maker v2 — Plan

A second-generation, multiplayer browser implementation of **Monster Maker**
(30th Anniversary Remake Edition, Sho Project / Epoch), built in the same
house style as the Resident Evil Deck Building Game project (`../re-deck-builder`):
an authoritative Node/WebSocket server, a pure TypeScript engine, a polished
dark-table React client with the real card scans, bots, pass-and-play, invite
rooms, a searchable card reference, and single-service Render deployment.

All rules and card data come from the local source material:

- `Documents/My Games/Tabletop Simulator/Mods/Images/monster/Monster_Maker_Rulebook.pdf`
- `Documents/My Games/Tabletop Simulator/Mods/Images/monster/*` (53 images)
- `Documents/My Games/Tabletop Simulator/Mods/Workshop/3232136342.json` (the
  TTS mod **"[ENG] Monster Maker 30th Anniversary Remake Edition"**, which
  supplied the exact deck lists behind those images)

---

## 1. What changed from v1 (`../monster-maker`)

The first version was a functional two-evening prototype with invented card
names, no card art, plain DOM and a minimal rules pass. v2 is a ground-up
rebuild in a new folder.

| Area | v1 | v2 |
| --- | --- | --- |
| Card data | Placeholder monsters/characters (Goblin 10, Wyvern 20, invented names) | Transcribed from the actual mod: 20 monsters strength 6–25, 30 named characters, exact deck counts (Labyrinth 15/20/10/5), 25 real treasures with printed values/effects |
| Card art | CSS text cards | 94 WebP art files: 30 character scans, 20 monsters, labyrinth cards, 4 specials, 25 treasure scans, backs, tiles, exit token, cover art, two help cards — sliced from the TTS card sheets |
| Return distance | Treated "+10 return distance" as bonus exit distance | Correctly adds to the required return distance (rulebook's Moon example → 250g) |
| Rules completeness | Core loop; no OPEN-draw block details, no heavy treasure, no auto-heal edge cases | Full rules digest (`RULES.md`), 20 documented rulings, deterministic treasure assignment, Cleric/Upgrade edge cases |
| Engine | Mutating closure-based RNG, plain string logs | Pure reducer, serialisable seeded RNG inside state, structured log entries, public animation events, per-player sanitised view builder shared by server & hot-seat |
| Multiplayer | Bare rooms, no reconnect, no chat, no spectator | 4-letter invite rooms, reconnection tokens (auto-rejoin after refresh), chat, spectators, host transfer, AI takeover on mid-game leave, rematch, presence counts |
| Bots | Simple heuristic | Forecast-driven heuristic (exact win-probability), blocks rivals near the chest, cycles dead hands, handles every prompt; 250-game soak passes |
| Modes | Online only | Online + **Pass & Play** on one device with a privacy hand-off gate |
| UI | One-file DOM | 25+ components: lobby, room lobby, table, progress tracks, hover zoom, battle forecast with win chance, dice battle report, prompts, Victory Judgment breakdown, card reference, rules modal, toasts, responsive mobile layout |
| Tests | 8 | 181 (engine 120, server 36, client 25) + 21-check production smoke test + simulation tool |

---

## 2. Source-material audit (M0)

- **Rulebook PDF** — extracted all 24 pages of text and rendered pages 19–21
  as images to read the worked scoring examples (which matter for the return
  distance ruling). Rulebook pages referenced throughout `RULES.md`.
- **TTS mod JSON** — parsed `ObjectStates`:
  - object 20 `DeckCustom`: 125 Adventure cards with `CardID` counts →
    15× Labyrinth 10, 20× Labyrinth 20, 10× Labyrinth 30, 5× Labyrinth 40,
    5× Trap, 5× Diversion (Alternate Path), 10× Small Treasure Room,
    5× Cleric, 30 characters, 20 monsters.
  - object 28 `Deck`: 25 distinct treasure cards (each once).
  - `CustomDeck` entries map every card id to its image sheet cell or URL.
- **Images** — 25 individual treasure scans (English text), 8 multi-card
  scan sheets (characters ×4, monsters ×3, labyrinth ×1) with Japanese text,
  card backs, enter/exit tiles, exit bonus token, help cards ("On Your Turn",
  "End Game"), scoring chart, logo, cover illustration.
- **Discovered pitfalls:**
  - v1's monster roster did not match the cards (the real 20 are Giant Rat 6
    through Dragon 25; four Undead).
  - Monster sheets are stored sideways in portrait cells → rotate 90° CCW
    (PIL `rotate(90)`).
  - Two scan cells share a similar underscore filename collision pattern
    (`dDjpPcS` reverse back vs `2yQXYsT` reward card) → resolved by mapping
    CustomDeck keys and filename prefixes.
  - "Warrior or Dwarf +2" on Mithril Shield is a translation of Fighter.
  - The rulebook's "First" example uses ×10 on an overshoot, contradicting the
    stated ×2 rule; the stated rule is implemented.

---

## 3. Architecture

```
monster-maker-v2/
├─ game-core/                 pure, dependency-free TypeScript
│  └─ src/
│     ├─ types.ts             cards, state, actions, events, views, protocol payloads
│     ├─ data/cards.ts        125-card Adventure definitions + 25 Treasures + thresholds + rewards
│     ├─ data/CARD-ART/*.webp 94 card/table images (built by tools/slice_art.py)
│     ├─ rng.ts               mulberry32 PRNG whose state lives inside GameState
│     ├─ engine.ts            createGame, applyAction (pure reducer), previewBattleFor,
│     │                       buildGameView (sanitizer), finishGame/scoring, helpers
│     ├─ bot.ts               deterministic heuristic bot + expected-value helpers
│     └─ protocol.ts          ClientMessage / ServerMessage unions
├─ server/                    authoritative Node service
│  └─ src/
│     ├─ rooms.ts             Hub: connections, rooms, seats, reconnect/spectate,
│     │                       chat, bots scheduler, rematch, cleanup timers
│     ├─ app.ts               createApp: HTTP static SPA + ws server, heartbeat, /healthz
│     └─ main.ts              runnable entry (PORT, STATIC_DIR)
├─ client/                    React 18 + Vite + zustand
│  ├─ public/fonts/           Victoria Typewriter (shared with REDBG)
│  └─ src/
│     ├─ net/ws.ts            auto-reconnecting WebSocket wrapper
│     ├─ store.ts             zustand store: online session + pass & play state machine + toasts
│     ├─ ui/                  gameLogic (view-level rules), Zoom, CardArt, Landing,
│     │                       RoomLobby, GameScreen, ActionDock, PlayerPanels, ProgressTrack,
│     │                       BattleReport, Prompts, VictoryJudgment, CardReference, RulesModal…
│     └─ styles/              base, cards, lobby, table, overlays
├─ tools/
│  ├─ slice_art.py            reproducible art slicer (TTS image folder → CARD-ART)
│  ├─ smoke.mjs               production smoke test (HTTP + WebSocket against the real server)
│  └─ simulate.ts             all-bot balance/soak simulation
├─ render.yaml                Render blueprint (single free web service)
├─ README.md · RULES.md · PLAN.md
```

### Design decisions

1. **Pure reducer with serialisable RNG.** `applyAction(state, playerId, action)`
   clones and returns a new state; dice rolls come from a mulberry32 state
   stored on `GameState`. Same seed + actions ⇒ identical game (locked by
   tests). No wall-clock or hidden randomness in the engine.
2. **Public events + sanitised views.** Each action records `lastAction.events`
   containing only public information (cards played, dice results, battle
   totals, prompt events). `buildGameView(state, viewerId)` strips opponents'
   hands, hides face-down treasure identities (owners still see their own) and
   scopes pending-decision details to the deciding player. The server and the
   pass-and-play client call the same builder; privacy tests assert hidden
   information never leaks through hands, views, logs or events.
3. **Rules helpers work on views.** `previewBattleFor(actor, uids)` is computed
   directly from the sanitised `PlayerView` (own hand, monster, treasures), so
   the client's battle forecast, the bot and the engine all use one exact
   probability calculation (dice-sum convolution).
4. **Authoritative hub independent of sockets.** `Hub` accepts a minimal socket
   interface; HTTP/WS wiring lives in `app.ts`. This lets the room/session/bot
   logic be tested with fake sockets and real timers, plus a second suite over
   real WebSockets.
5. **Session model.** A random session id stored in `localStorage` identifies a
   player across reconnects. The room code is stored alongside it; on refresh
   the client sends `hello { sessionId, roomCode }` and is reattached to its
   seat (or as a spectator if seats are full / game is running).
6. **Leaving mid-game = AI takeover.** Explicitly leaving an unfinished game
   turns the human seat into a bot so the table finishes; a disconnected
   player's seat is kept for reconnection (game rooms survive 30 minutes with
   nobody connected; lobby rooms close as soon as the last human drops).
7. **Pass & Play reuses everything.** The local mode keeps the authoritative
   `GameState` in the zustand store, calls `applyAction` directly, builds the
   same `GameView`, and renders the same `GameScreen`. A gate hides the board
   between players; a battle report stays with the acting player before the
   hand-off (`afterReport`).
8. **Art pipeline.** `tools/slice_art.py` crops the 3×3 / 3×2 scan sheets,
   rotates monster cards upright, trims scanner edges, converts everything to
   WebP (≈4.4 MB total, 94 files) and writes `game-core/src/data/CARD-ART/`.
   The client resolves art with `import.meta.glob`, so Vite hashes and
   code-splits nothing extra — files are cached immutably under `/assets/`.

---

## 4. Milestones & status

- [x] **M0 — Source audit.** Extract rulebook, parse TTS mod deck objects,
      map sheet cells/URLs, inspect individual scans, resolve contradictions.
- [x] **M1 — Art pipeline.** `tools/slice_art.py` → 94 WebPs, visually verified
      (upright monsters, clean crops, all 25 treasures, backs/tiles/help cards).
- [x] **M2 — Engine & data.** Card database, counts, thresholds, reducer,
      scoring, views, protocol types, heuristic bot, 120 tests, 250-game soak.
- [x] **M3 — Server.** `Hub` (rooms, seats, bots, chat, spectators, reconnect,
      rematch, cleanup), `createApp` (static SPA + WS + health), 36 tests
      (fake sockets + real WS/HTTP integration).
- [x] **M4 — Client.** Landing, online lobby, room lobby, table, action dock,
      battle forecast + dice report, Traps/treasure/heal prompts, Victory
      Judgment, Card Reference, Rules, chat/log sidebar, toasts, zoom, hot-seat
      gate, responsive CSS, 25 client tests (view logic parity + store machine).
- [x] **M5 — Ship.** README/RULES/PLAN, render.yaml, smoke test (21 checks),
      screenshots, GitHub repository, clean-room `npm ci` build check.

---

## 5. Verification plan

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck (3 workspaces) | `npm run typecheck` | clean |
| Unit/integration tests | `npm test` | 181 passing (game-core 120 · server 36 · client 25) |
| Production build | `npm run build` | client bundle + 94 art assets |
| Deploy smoke | `npm run smoke` | 21/21 checks against real server entry |
| Bot soak | `npx tsx tools/simulate.ts 25` | all games finish, cards conserved |
| Clean-room install | temp clone: `npm ci --include=dev && npm run build` | matches Render build command |

Actively verified flows through the real UI (Playwright):

- landing → create room → second browser joins → add bot → start;
- full 3-player Pass & Play game played to Victory Judgment (76 actions, no
  console errors) exercising moves, monster placement, dice battles, Cleric
  banish, healing prompt, third-treasure prompt, Trap prompt, Victory screen;
- page refresh mid-game restores hand and seat; spectator join; leave → AI
  takeover; mobile viewport (390×844) landing, gate and table.

---

## 6. Risks, limitations & possible follow-ups

- **In-memory rooms.** Free Render instances restart/spin down; games are lost
  on restart (documented). Persistence (Redis/Postgres) would be the next
  infrastructure step.
- **3-round optional rule** is not implemented (the rulebook's optional
  "play three games and total the scores").
- **Card art licensing.** Unofficial fan project; art is from the TTS mod
  scans and is not redistributed commercially.
- **Japanese-only scans.** Character/monster sheet scans keep their printed
  Japanese names; the UI adds English names, stats and rules text in captions,
  the reference and the zoom card.
- **Balance** is the printed game's; the bot is intentionally heuristic, not a
  search AI.
- Possible polish later: card-flight animations, sound effects, reconnect grace
  indicator, room browser, 3-round series mode, colour-blind previews.
