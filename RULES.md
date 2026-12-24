# Monster Maker v2 — Rules Digest & Rulings

This is the complete rule set implemented by the engine, transcribed from
`Monster_Maker_Rulebook.pdf` (24 pages, 2017 Epoch / Sho Project "Monster Maker
30th Anniversary Remake Edition") and cross-checked against the cards in the
Tabletop Simulator workshop mod **3232136342** ("[ENG] Monster Maker 30th
Anniversary Remake Edition"). Page references are to the rulebook PDF.

Where the rulebook is ambiguous or contradicts itself, the decision made by
this implementation is listed in [Rulings & edge cases](#rulings--edge-cases).

---

## 1. Components

| Deck | Cards | Breakdown |
| --- | --- | --- |
| **Adventure** | **125** | Labyrinth 10 ×15 · Labyrinth 20 ×20 · Labyrinth 30 ×10 · Labyrinth 40 ×5 (50 Labyrinth) · Diversion ×5 · Small Treasure Room ×10 · Trap ×5 · Cleric ×5 · 30 Character Cards (one of each) · 20 Monster Cards (one of each) |
| **Treasure** | **25** | one of each (see [Appendix C](#appendix-c--treasure-cards-25)) |

- **Diversion** is printed "Alternate Path" on the card and called *Diversion
  Card* in the rulebook; both names refer to the same card (`diversion`).
- The **30 Character Cards** are 12 Fighters, 4 Elves, 5 Thieves, 4 Dwarves and
  5 Magic Users. The **5 Cleric Cards** are a separate special Character Card
  type.
- The **20 Monster Cards** have fighting strengths 6 through 25; four are
  **Undead** (purple border): Skeleton 8, Zombie 11, Jack-O-Lantern 14,
  Dullahan 21.

The exact composition was read from the mod's two deck objects:
`DeckCustom` (125 Adventure cards) and `Deck` (25 Treasure cards).

---

## 2. Setup (p6)

1. Shuffle all 125 Adventure Cards face down and deal **5 cards** to each
   player (2–6 players).
2. If a Trap Card is dealt, reveal it to everyone, discard it, draw a
   replacement card, then **shuffle the Trap back into the remaining Adventure
   deck**. Repeat until nobody holds a Trap. (Traps replaced this way do not
   count toward the "Most traps drawn" reward.)
3. Shuffle all 25 Treasure Cards face down next to the Adventure deck.
4. Every player takes an Enter/Exit tile, **Enter** side up.
5. The first player is seat 1 (the host). In this implementation seat order is
   the turn order, starting with the host.

---

## 3. Turn structure (p7)

On your turn you take **exactly one** of four actions:

- **A. Move** — play a Labyrinth Card (p8–9)
- **B. Place a monster** — put a Monster Card into a rival's labyrinth (p10)
- **C. Battle a monster** — fight the monster in your labyrinth (p10–12)
- **D. Discard your hand** — discard any number of cards (p13)

Then **refresh your hand** (draw up to 5 cards; see Traps below and p13), and
the turn passes to the player on your left. Exited players are skipped.

### A. Labyrinth movement (p8–9)

- Play a **Labyrinth Card** (10 / 20 / 30 / 40) face up in front of you and add
  its distance to your total. Played Labyrinth Cards **stay in front of you**
  for the whole game — they are not discarded.
- **A monster in your labyrinth blocks all Labyrinth Cards** (this includes
  Small Treasure Rooms). You must battle it, bypass it with a Diversion, or
  discard.
- **Reaching the treasure chest:** when your entry total is **100 or more**
  (80 with 5 players, 70 with 6 players; optional short game 80 with 2–4
  players), flip your Enter/Exit tile to **Exit** and draw **one Treasure
  Card**. The full total — including any overshoot past the threshold — is
  kept as your entry distance.
- **Returning:** after flipping, each Labyrinth Card you play adds to your
  **exit distance**. Reach your **return target** = entry distance + heavy
  treasure modifiers and you return safely and leave the game. You can also
  keep playing Small Treasure Rooms while returning.
- **Diversion** (Alternate Path): a Labyrinth Card with distance 0. Discard
  the Monster Card in your labyrinth without fighting it. It can only be
  played while a monster is blocking you. Counts as a Labyrinth Card played.
- **Small Treasure Room:** a Labyrinth Card with distance 0. Draw one Treasure
  Card (subject to the normal treasure limit and OPEN rules). If both of your
  treasures are OPEN, you cannot draw, but the card is still a legal play.
- If you overshoot or fall short of your return target, penalties are applied
  at the Victory Judgment (see section 9).

### B. Place a Monster (p10)

- Play a Monster Card from your hand into **another player's** labyrinth.
- It can only be placed on a player who has **at least one Labyrinth Card** in
  front of them (a Small Treasure Room or Diversion counts as a Labyrinth
  Card).
- Only **one Monster Card** may be in a labyrinth at a time.
- You **cannot** place a monster on yourself, on a player who has **not played
  a Labyrinth Card**, or on a player who is **returning or has exited**.
- The monster remains in that labyrinth until it is defeated in battle or
  bypassed with a Diversion; it then goes to the Adventure discard pile. The
  player who placed it scores it for "Most monsters placed"; the player who
  clears it scores it for "Most monsters defeated".

### C. Battle a Monster (p10–12)

- If a monster is in your labyrinth, choose **any number of Character Cards**
  from your hand (at least one) to fight with. Each card reads **xD+y**: roll
  x six-sided dice and add y. Sum the fighting strength of all participating
  characters plus bonuses.
- Compare the battle value to the monster's fighting strength (reduced by
  Princess, see below).
  - **Equal or greater → victory:** the monster is discarded from your
    labyrinth.
  - **Less → defeat:** the monster stays in your labyrinth at **full
    strength**. There is no accumulated damage (FAQ p23).
- **All Character Cards that participated are discarded, win or lose.**
- **Undead & the Cleric** (p11): by discarding a **Cleric Card** in battle you
  banish an Undead monster outright. A Cleric acts on its own (it has no dice
  value); it cannot be mixed with Character Cards and cannot be used against a
  monster that is not Undead. Using a Cleric this way is your battle action.
- **Healing** (p11): immediately after a battle is complete, you may discard a
  **Cleric Card still in your hand** to return **one Character Card used in
  that battle** to your hand. This is optional and works after a win or a
  loss. It can even return a Cleric that was used to banish an Undead, if you
  hold a second Cleric. The turn pauses for this decision.
- **Undead-kill treasures** (Holy Grail, Ancient Amulet): in battle against an
  Undead monster, the treasure eliminates it without a fight (FAQ p23). No
  Character Cards are needed or spent; the treasure is flipped face up and
  kept. This is your battle action.
- **Class-bonus treasures** (p17): a treasure such as Holy Sword ("Fighter
  +3") adds its bonus once to a participating character of a listed class.
  Each Treasure Card can only be used by **one** Character Card, but several
  treasures **stack** on the same character (e.g. Thunder Spear +3 and Burning
  Axe +2 = Fighter +5). Every treasure that matches at least one participating
  character is automatically applied; used treasures are flipped face up and
  stay in your collection. Treasures that match nobody are not revealed and
  add nothing.
- **Princess** (OPEN): monsters have **−2 fighting strength** in all of your
  battles. The effective strength is floored at 0.

### D. Discard your Hand (p13)

- Discard **any number** of cards from your hand (0 is allowed).
- Then refresh to 5 as normal. This is also the "pass" action when your hand
  cannot help.

### Refresh your Hand (p13)

- After your action, draw Adventure Cards until you hold **5** cards, all at
  once. If the draw pile runs out, shuffle the discard pile into a new draw
  pile.
- **Traps:** if you draw one or more Trap Cards while refreshing:
  - **No Thief in hand:** you must discard down to **1 card** of your choice —
    every other card, including the Trap(s), is discarded. Your next turn
    starts with that single card.
  - **Thief in hand:** reveal the Thief and discard the Trap Card(s). Nothing
    else is lost and you draw no extra cards, so you start your next turn with
    fewer than 5 cards (5 minus the number of Traps discarded).
  - Drawing several Traps changes nothing: still just "keep 1" (or ignore all
    with a Thief).

---

## 4. Treasure Cards (p16–17)

- Treasure Cards are **not** added to your hand. Keep them face down in front
  of you; you may look at your own at any time.
- **Maximum 2 treasures.** When you draw a third, choose one of the three to
  discard and keep 2.
- **OPEN** treasures are revealed to everyone immediately and can **never** be
  discarded (neither an owned one nor a newly drawn one). If both of your
  treasures are OPEN, you **cannot draw** a Treasure Card at all — not from the
  chest and not from a Small Treasure Room.
- **Third-treasure discard:** the discard must be a non-OPEN card among your
  two owned treasures and the newly drawn card. Consequences:
  - drawn card is OPEN → you must keep it and discard one of your non-OPEN
    treasures (so drawing was legal only if at least one owned treasure was
    non-OPEN);
  - both owned treasures are OPEN → no draw happens at all;
  - both owned treasures are non-OPEN and the draw is non-OPEN → any of the
    three may be discarded.
- **Battle-effect treasures** are flipped face up when used in battle and stay
  in your collection.
- **Random-value treasures** are rolled at the Victory Judgment:
  1D×50g, 3D×20g, 6D×10g, 2D×40−100g (min 0g), 5D×20−200g (min 0g);
  Statue of the Goddess: 1D — 1–4 → 300g, 5–6 → 100g.
- **Heavy OPEN treasures** (Pile of Gold Coin +10, Pile of Silver Coin +10,
  Statue of a Hero +20) add to the **return distance you must walk back**
  (see Ruling 1).

---

## 5. End Phase & Game End (p18)

- The **first player to exit safely** receives the **Exit Bonus tile (+100g)**;
  the game immediately enters the **End Phase**.
- From then on **nobody refreshes their hand** after taking an action.
- The exited player is out of the game (their turns are skipped). Monsters
  cannot be placed on returning or exited players.
- If, on your turn in the End Phase, you cannot move, place a monster, or
  battle, you **must discard at least 1 card** as your action (discarding 0 is
  only allowed while another action is still possible).
- A player with no cards in hand in the End Phase has no possible action and
  is skipped.
- The game ends when **everyone has exited**, or when **no remaining player
  has any cards in hand**. (The game also ends safely if the draw and discard
  piles are both empty and a player has no cards.)
- Other players who can still return safely at the end simply do so; only the
  first exiter receives the bonus tile.

---

## 6. Victory Judgment (p19–21)

Only players who **reached the treasure chest** (flipped to Exit) score from
treasures, the exit bonus and distance. Everyone else scores **0g** from those
sources, regardless of any Treasure Cards they hold.

For each player who reached the chest:

```
return target = entry distance + sum of heavy-treasure return modifiers (+10 / +20)
treasures     = sum of final treasure values (dice rolled now; each card floored at 0)
exit bonus    = +100g if this player was the first to exit safely
excess        = max(0, exit distance − return target)       → penalty = excess × 2g
shortfall     = max(0, return target − exit distance)       → penalty = shortfall × 10g
base score    = max(0, treasures + exit bonus − penalty)
total         = base score + reward points (optional rules)
```

- A safe return is exit distance **≥** return target. A player who returned
  safely can still incur the ×2 overshoot penalty.
- A player who never returned when the game ended has exit < target and takes
  the ×10 shortfall penalty.
- Ties: every player with the highest total wins.

### Worked examples (rulebook p20–21)

| Player | Entry | Exit | Return modifier | Target | Treasures | Exit bonus | Penalty | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Silver | 100 | 100 | 0 | 100 | Crown of Kings 300 | +100 (first out) | 0 (exact) | **400** |
| Nine | 100 | 110 | 0 | 100 | Holy Sword 300 + Ancient Amulet 150 | 0 | (110−100)×2 = 20 | **430** |
| Moon | 100 | 80 | +10 (Pile of Gold Coin) | 110 | Pile of Gold Coin 300 + Mithril Armour 250 | 0 | (110−80)×10 = 300 | **250** |
| First | 100 | 110 | 0 | 100 | Goddess Statue + Mysterious Map (rolled) | 0 | (110−100)×2 = 20 | see Ruling 3 |

Moon's example is the key to reading the heavy-treasure text: the rulebook's
own illustration labels the entry side `100(+10)` and computes a 30-point
shortfall against an exit of 80 → 300g penalty → 250g total.

---

## 7. Optional Rules (p22)

- **Short game:** with 2–4 players, reach the chest at **80** instead of 100.
  5 players already use 80 and 6 players use 70.
- **Reward rule:** a host-selected subset of five categories, each worth
  **+100g** to the **sole leader** (a tie scores nothing for anyone):
  1. Most Monster Cards defeated
  2. Most Monster Cards placed into labyrinths
  3. Most Labyrinth Cards played (Labyrinth / Diversion / Small Treasure Room)
  4. Most Trap Cards drawn (in play, not the opening deal)
  5. Most Treasure Cards discarded
- **3-round rule** (play three games and total the scores): *not implemented*
  in v2 — rematches are independent games.

---

## 8. Card counts used by the engine

Verified by `game-core/src/data.test.ts` against the Tabletop Simulator mod deck
objects:

| Def ids | Copies | Total |
| --- | --- | --- |
| `lab-10` / `lab-20` / `lab-30` / `lab-40` | 15 / 20 / 10 / 5 | 50 |
| `diversion` / `treasure-room` / `trap` / `cleric` | 5 / 10 / 5 / 5 | 25 |
| character cards (`ch-*`) | 1 each | 30 |
| monster cards (`mo-*`) | 1 each | 20 |
| **Adventure deck** | | **125** |
| treasure cards (`tr-*`) | 1 each | 25 |
| **Treasure deck** | | **25** |

---

## Rulings & edge cases

These are the places where the rulebook needed interpretation; each is locked
in by tests.

1. **Heavy treasures increase the required return distance.** The card text
   "+10 to your [return distance]" / "+20 to your [return distance]" is applied
   as `return target = entry distance + modifier`, not as exit progress. This
   is the only reading consistent with the rulebook's Moon example (p21:
   `Enter: 100(+10)`, exit 80 → "30 distance away from exiting" → 300g
   penalty). Heavy modifiers stack (FAQ p23).
2. **"Warrior or Dwarf +2" on Mithril Shield** applies to the **Fighter**
   class. The English scan uses "Warrior" as a translation of Fighter; every
   other class-bonus card uses "Fighter".
3. **Overshoot penalty is ×2, shortfall ×10.** The rulebook's "First" example
   (p20) applies ×10 to a 10-point overshoot, contradicting the stated rule
   and the "Nine" example immediately above it (a 10-point overshoot ×2 = 20).
   The engine follows the stated rule: excess ×2, shortfall ×10.
4. **Scores are floored at 0 before rewards.** `base = max(0, treasures +
   exit bonus − penalty)`; optional reward points are then added, so rewards
   can also go to a player who never left the labyrinth. Every total is ≥ 0.
5. **Players who never reached the chest** score 0g from treasures, exit bonus
   and distance. Their treasures are not rolled. (They can still earn reward
   points under the optional reward rule.)
6. **Setup Traps** are replaced and shuffled back into the deck (p6). They are
   logged but do not count toward the "Most traps drawn" statistic/reward;
   only Traps drawn while refreshing count.
7. **Trap with a Thief:** no extra cards are drawn after discarding the Trap;
   the hand simply has fewer than 5 cards (FAQ p23).
8. **Cleric healing** is offered immediately after any battle that used at
   least one Character Card (including a Cleric used to banish an Undead), if a
   Cleric remains in hand. Declining is always allowed. It is not offered when
   an Undead was banished by a treasure alone (no Character Card was used).
   One Cleric returns exactly one used card; the returned card arrives before
   the end-of-turn refresh.
9. **Cleric in battle** acts alone. A selection mixing a Cleric with Character
   Cards is rejected. Character Cards may still fight an Undead normally
   without using a Cleric or treasure.
10. **Undead-kill treasures** are never discarded. If both a Cleric and an
    undead-kill treasure are available, the player chooses which to use. The
    treasure path spends no cards; the Cleric path may trigger healing.
11. **Class-bonus assignment:** every owned class-bonus treasure that matches
    at least one selected character is applied once. Assignment to a
    particular character is deterministic (largest bonus first, then def id,
    to the first matching selected character) and only affects the display
    breakdown, since treasures stack without limit. Unmatched treasures are
    not revealed.
12. **Monster strength reduction** from Princess (OPEN) is applied once per
    owned copy (there is one in the deck) and cannot reduce strength below 0.
13. **A monster blocks Small Treasure Rooms** as well as Labyrinth Cards (p8,
    p9, p10). **Diversion** is the only Labyrinth-type card playable while
    blocked, and requires a monster to be present.
14. **Played Labyrinth-type cards stay in the labyrinth**, not in the discard
    pile. Diversion and Small Treasure Room count for "Labyrinth cards played".
15. **Third treasure drawn during the move that reaches the chest** (or from a
    Small Treasure Room) pauses the turn: the discard decision is resolved
    first, then the End Phase check/refresh/turn pass continue. Similarly, a
    battle that triggers healing pauses before the refresh and turn pass.
16. **End Phase with an empty hand:** such players are skipped. If all
    remaining players are empty-handed, the game ends immediately.
    Discarding 0 is rejected only when `endPhase` is true, the player has no
    other legal action, and discards nothing.
17. **Exiting first:** the End Phase begins immediately when the first player's
    exit move completes; that player does not refresh (they are out) and
    nobody refreshes afterwards.
18. **A player who leaves an online game mid-match** is replaced by a bot for
    the rest of that game (so the table never stalls). In the lobby, leaving
    removes the seat; if the host leaves, the next connected human becomes
    host.
19. **Princess vs. undead-kill:** Princess lowers strength for dice battles;
    an undead-kill treasure or Cleric ignores strength entirely.
20. **Card draw order:** the Adventure deck is one shuffled pile of all 125
    cards (not separated by type); the Treasure deck is one pile of all 25.

---

## Appendix A — Character Cards (30)

Romanised from the katakana name plates on cards 109/110/107/104 of the mod.

| Class | Name | Strength | | Class | Name | Strength |
| --- | --- | --- | --- | --- | --- | --- |
| Fighter | Tamron | 6D+1 | | Thief | Hattatos | 1D+1 |
| Fighter | Zeldran | 3D+3 | | Thief | Shing | 1D |
| Fighter | Joan | 2D+2 | | Thief | Rejik | 1D+3 |
| Fighter | Roland | 4D+3 | | Thief | Bertanius | 1D+2 |
| Fighter | Tartus | 2D+3 | | Thief | Hahn | 1D+4 |
| Fighter | Chichina | 6D | | Dwarf | Rockmock | 3D+1 |
| Fighter | Irena | 3D+2 | | Dwarf | Golbowa | 4D+1 |
| Fighter | Diane | 6D+2 | | Dwarf | Nimrem | 5D+1 |
| Fighter | Canaan | 5D+3 | | Dwarf | Miku | 2D+1 |
| Fighter | Arjaruk | 6D+3 | | Magic User | Zarusai | 2D+4 |
| Fighter | Lacuna | 4D+2 | | Magic User | Lufia | 5D+4 |
| Fighter | Miriece | 5D+2 | | Magic User | Vishnas | 3D+4 |
| Elf | Aruru | 3D | | Magic User | Gandawulf | 6D+4 |
| Elf | Sigird | 2D | | Magic User | Borgard | 4D+4 |
| Elf | Elsais | 5D | | **Cleric** | Cleric ×5 | special |
| Elf | Loriene | 4D | | | | |

Each Character Card exists once in the Adventure deck; there are five Cleric
cards.

## Appendix B — Monster Cards (20)

| Strength | Monster | Undead | | Strength | Monster | Undead |
| --- | --- | --- | --- | --- | --- | --- |
| 6 | Giant Rat | | | 16 | Ogre | |
| 7 | Kobold | | | 17 | Cockatrice | |
| 8 | Skeleton | yes | | 18 | Slime | |
| 9 | Giant Spider | | | 19 | Minotaur | |
| 10 | Goblin | | | 20 | Wyvern | |
| 11 | Zombie | yes | | 21 | Dullahan | yes |
| 12 | Hell Hound | | | 22 | Troll | |
| 13 | Lizardman | | | 23 | Chimera | |
| 14 | Jack-O-Lantern | yes | | 24 | Black Magician | |
| 15 | Gargoyle | | | 25 | Dragon | |

## Appendix C — Treasure Cards (25)

| Value | Name | Effect |
| --- | --- | --- |
| 300g | Holy Sword | Fighter +3 |
| 300g | Crown of Kings | — |
| 300g | Pile of Gold Coin | OPEN · return distance +10 |
| 250g | Holy Grail | eliminate Undead |
| 250g | Mithril Armour | Fighter or Dwarf +3 |
| 250g | Sun Ring | Magic User or Elf +2 |
| 250g | Statue of a Hero | OPEN · return distance +20 |
| 200g | Golden Statue | — |
| 200g | Frozen Sword | Fighter or Elf +2 |
| 200g | Pile of Silver Coin | OPEN · return distance +10 |
| 200g | Mithril Shield | Fighter ("Warrior") or Dwarf +2 |
| 200g | Magic Grimoire | Magic User +3 |
| 150g | Burning Axe | Fighter or Dwarf +2 |
| 150g | Moonlight Dagger | Thief or Fighter +2 |
| 150g | Earth Staff | Magic User or Elf +2 |
| 150g | Thunder Spear | Fighter +3 |
| 150g | Wind Bow | Thief or Elf +2 |
| 150g | Ancient Amulet | eliminate Undead |
| 1D×50g | Ancient Texts | rolled at Victory Judgment |
| 3D×20g | Mysterious Map | rolled at Victory Judgment |
| 6D×10g | Royal Tomb Map | rolled at Victory Judgment |
| 2D×40g − 100g | Book of Contraindications | rolled; negative → 0g |
| 5D×20g − 200g | Demon Statue | rolled; negative → 0g |
| 1D: 300g/100g | Goddess Statue | 1–4 → 300g · 5–6 → 100g |
| 400g | Princess | OPEN · monsters −2 strength in your battles |
