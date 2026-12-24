import { ART } from './art';
import { Icon } from './Icon';
import { useEscape } from './useEscape';

/** Complete rules summary + rulings, available from the landing page, lobby and table. */
export function RulesModal({ onClose }: { onClose: () => void }) {
  useEscape(onClose);
  return (
    <div
      className="overlay modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="How to play Monster Maker"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal rules-modal">
        <header className="rules-modal__head">
          <div>
            <span className="eyebrow">
              <Icon name="book" size={13} /> Rulebook · quick reference
            </span>
            <h2>
              <Icon name="book" size={22} /> How to Play
            </h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close rules">
            <Icon name="x" size={18} />
          </button>
        </header>
        <div className="rules-modal__body">
          <section>
            <h3>
              <Icon name="compass" size={16} /> The goal
            </h3>
            <p>
              You lead adventurers into a labyrinth, reach the treasure chest, and carry treasure back to the surface.
              The player with the most gold after the <b>Victory Judgment</b> wins. 2–6 players; a game takes about
              20–30 minutes.
            </p>
            <div className="rules-callout">
              <b>Treasure chest distance:</b> 100 with 2–4 players, 80 with 5 players, 70 with 6 players. The optional
              short game lowers 2–4 player games to 80.
            </div>
          </section>

          <section>
            <h3>
              <Icon name="refresh" size={16} /> Your turn — one action, then refresh
            </h3>
            <p>On your turn choose exactly <b>one</b> of these four actions:</p>
            <ol className="rules-list">
              <li>
                <b>Move.</b> Play a Labyrinth Card (Labyrinth 10/20/30/40, a Diversion or a Small Treasure Room) in
                front of you and advance.
              </li>
              <li>
                <b>Place a monster.</b> Put a Monster Card from your hand into a rival's labyrinth.
              </li>
              <li>
                <b>Battle a monster.</b> Defeat the monster blocking your labyrinth with Character Cards and dice (or a
                Cleric / an undead-kill treasure against Undead).
              </li>
              <li>
                <b>Discard your hand.</b> Discard any number of cards (0 is allowed unless the End Phase forces a
                discard).
              </li>
            </ol>
            <p>
              Then refresh your hand: draw Adventure Cards until you hold 5 again. Played Labyrinth Cards stay in front
              of you — they are your progress, not discard.
            </p>
          </section>

          <section>
            <h3>
              <Icon name="labyrinth" size={16} /> Moving through the labyrinth
            </h3>
            <ul>
              <li>
                <b>Entering:</b> add Labyrinth Card distances together. When the total reaches the chest distance, flip
                your Enter/Exit tile to <b>Exit</b> and draw one Treasure Card. Any distance past the chest still counts
                — you must walk it all back.
              </li>
              <li>
                <b>Returning:</b> after flipping, every Labyrinth Card you play adds to your <b>exit distance</b>. Reach
                your entry distance (plus any heavy-treasure modifiers) and you return safely and leave the game.
              </li>
              <li>
                <b>Small Treasure Room:</b> distance 0, draw one Treasure Card. It still counts as a Labyrinth Card.
              </li>
              <li>
                <b>Diversion</b> (printed “Alternate Path”): distance 0, discard the monster blocking your labyrinth
                without fighting it.
              </li>
              <li>
                A monster in your labyrinth blocks <em>all</em> Labyrinth Cards, including Small Treasure Rooms. Use a
                Diversion, battle it, or discard.
              </li>
            </ul>
          </section>

          <section>
            <h3>
              <Icon name="skull" size={16} /> Placing monsters
            </h3>
            <ul>
              <li>A Monster Card goes into any <b>other</b> player's labyrinth who has already played a Labyrinth Card.</li>
              <li>Only one monster can be in a labyrinth at a time.</li>
              <li>You cannot place a monster on yourself, or on a player who is already returning or has exited.</li>
              <li>The monster stays until defeated or bypassed with a Diversion; then it goes to the discard pile.</li>
            </ul>
          </section>

          <section>
            <h3>
              <Icon name="swords" size={16} /> Battles &amp; dice
            </h3>
            <ul>
              <li>
                Choose any number of Character Cards from your hand. Each shows <b>xD+y</b>: roll x dice and add y. The
                total of all selected characters is your battle value.
              </li>
              <li>
                If your battle value is <b>equal to or greater than</b> the monster's fighting strength, the monster is
                defeated and discarded. If not, it stays at full strength — there is no accumulated damage.
              </li>
              <li>
                <b>All Character Cards that fought are discarded</b>, win or lose.
              </li>
              <li>
                <b>Cleric (Undead):</b> discard a Cleric in battle to banish an Undead monster outright. It acts alone.
              </li>
              <li>
                <b>Cleric (Healing):</b> right after a battle, you may discard a Cleric still in your hand to return one
                Character Card used in that battle to your hand.
              </li>
              <li>
                <b>Undead-kill treasures</b> (Holy Grail, Ancient Amulet) banish an Undead in battle without rolling or
                discarding anything; the treasure is flipped face up and kept.
              </li>
              <li>
                <b>Battle treasures:</b> a class-bonus treasure adds its bonus once to a matching character (e.g. Holy
                Sword: Fighter +3). One treasure can only be used by one character, but several treasures stack on the
                same character. Used treasures are revealed face up and stay in your collection.
              </li>
              <li>
                <b>Princess (OPEN):</b> monsters have −2 fighting strength in all of your battles.
              </li>
              <li>Using a Cleric or an undead-kill treasure counts as your battle action for the turn.</li>
            </ul>
          </section>

          <section>
            <h3>
              <Icon name="chest" size={16} /> Treasure cards
            </h3>
            <ul>
              <li>You may keep at most <b>2</b> Treasure Cards, face down in front of you. You may look at your own at any time.</li>
              <li>
                <b>OPEN</b> treasures are revealed to everyone when drawn and can <b>never</b> be discarded. If both of
                your treasures are OPEN, you cannot draw another treasure (even from a Small Treasure Room or the chest).
              </li>
              <li>
                When you draw a third treasure, keep 2: discard one of the three that is not OPEN (it may be the newly
                drawn card).
              </li>
              <li>Random-value treasures (1D×50g, 3D×20g, 6D×10g, 2D×40−100g, 5D×20−200g, Goddess Statue) are rolled at Victory Judgment.</li>
              <li>
                <b>Heavy OPEN treasures</b> (Pile of Gold Coin +10, Pile of Silver Coin +10, Statue of a Hero +20) add
                to the return distance you must walk back to exit.
              </li>
            </ul>
          </section>

          <section>
            <h3>
              <Icon name="trap" size={16} /> Traps
            </h3>
            <p>
              Traps are only resolved when you draw them while <b>refreshing your hand</b>. Without a Thief, keep only
              one card from your whole hand and discard everything else (including the Trap). If you hold a{' '}
              <b>Thief</b> Character Card, reveal it: the Trap is simply discarded and the rest of your hand is safe.
              Multiple Traps still only mean “keep one card”. Traps dealt during setup are replaced and shuffled back
              into the deck.
            </p>
          </section>

          <section>
            <h3>
              <Icon name="flag" size={16} /> End phase &amp; game end
            </h3>
            <ul>
              <li>
                The first player to return safely receives the <b>Exit Bonus tile (+100g)</b> and starts the{' '}
                <b>End Phase</b>. From then on, nobody refreshes their hand after acting.
              </li>
              <li>If you cannot move, place a monster, or battle, you must discard at least 1 card as your action.</li>
              <li>The game ends when everyone has exited, or when the remaining players have no cards left in hand.</li>
            </ul>
          </section>

          <section>
            <h3>
              <Icon name="trophy" size={16} /> Victory Judgment
            </h3>
            <p>
              Only players who reached the treasure chest score. Add the values of your treasures and the Exit Bonus
              (+100g if you were first out). Then apply the distance penalty:
            </p>
            <ul>
              <li>
                <b>Overshoot:</b> exit distance greater than your return target → subtract <b>2g per excess point</b>.
              </li>
              <li>
                <b>Shortfall:</b> exit distance less than your return target → subtract <b>10g per missing point</b>.
              </li>
              <li>Scores never go below 0. The highest total wins; ties share the victory.</li>
            </ul>
            <div className="rules-callout">
              <b>Worked example (rulebook p21):</b> Moon reaches the chest at 100 and holds Pile of Gold Coin (300g,
              +10 return distance) and Mithril Armour (250g). The return target is 100 + 10 = 110. Moon's exit cards
              total 80, so they are 30 short: 30 × 10 = 300g penalty → 300 + 250 − 300 = <b>250g</b>.
            </div>
          </section>

          <section>
            <h3>
              <Icon name="spark" size={16} /> Optional rules
            </h3>
            <ul>
              <li>
                <b>Short game:</b> with 2–4 players, reach the chest at 80 instead of 100 (5 players already use 80 and
                6 players use 70).
              </li>
              <li>
                <b>Rewards (+100g each, chosen by the host):</b> Most monsters defeated · Most monsters placed · Most
                labyrinth cards played · Most traps drawn · Most treasures discarded. Only a sole leader scores; ties
                score nothing.
              </li>
            </ul>
          </section>

          <section>
            <h3>
              <Icon name="scroll" size={16} /> Rulings used in this implementation
            </h3>
            <ul>
              <li>
                “+10 / +20 to your return distance” on heavy treasures <b>increases the distance you must walk back</b>
                (the rulebook's Moon example above only works this way).
              </li>
              <li>
                The printed “Warrior or Dwarf +2” on Mithril Shield applies to the <b>Fighter</b> class (“Warrior” is
                the card's translation of Fighter).
              </li>
              <li>Traps replaced during the opening deal do not count toward the “Most traps drawn” reward.</li>
              <li>
                Reward points are added after the treasure/bonus/penalty total is floored at 0, so they can also reward
                a player who never reached the chest.
              </li>
              <li>The rulebook's “First” example applies a ×10 penalty to an overshoot; the stated rule is ×2 for excess and ×10 for shortfall, which is what this game uses.</li>
            </ul>
          </section>

          {(ART.helpTurn !== undefined || ART.helpEndgame !== undefined) && (
            <section>
              <h3>
                <Icon name="cards" size={16} /> Reference cards from the box
              </h3>
              <div className="rules-help-cards">
                {ART.helpTurn !== undefined && (
                  <figure>
                    <img src={ART.helpTurn} alt="On Your Turn reference card" loading="lazy" />
                    <figcaption>On Your Turn</figcaption>
                  </figure>
                )}
                {ART.helpEndgame !== undefined && (
                  <figure>
                    <img src={ART.helpEndgame} alt="End Game reference card" loading="lazy" />
                    <figcaption>End Game</figcaption>
                  </figure>
                )}
              </div>
            </section>
          )}

          <p className="rules-credits">
            Monster Maker is a design of Sho Project / Epoch (30th Anniversary Remake Edition). This is an unofficial fan
            project; card art is taken from the Tabletop Simulator workshop mod “[ENG] Monster Maker 30th Anniversary
            Remake Edition”.
          </p>
        </div>
        <div className="rules-modal__foot">
          <button type="button" className="btn btn--primary" onClick={onClose}>
            Back to the game <Icon name="arrow" size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
