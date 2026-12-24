import { useState } from 'react';
import type { FormEvent } from 'react';
import type { RewardKey } from '@mm/game-core';
import { useStore } from '../store';
import { artUrl } from './art';
import { CardArt } from './CardArt';
import { Icon } from './Icon';
import { OptionsEditor } from './OptionsEditor';
import { cn } from './gameLogic';

const DEFAULT_NAMES = ['Player 1', 'Player 2', 'Player 3', 'Player 4', 'Player 5', 'Player 6'];

const HERO_FAN = [
  'ch-diane',
  'tr-princess',
  'mo-dullahan',
  'ch-tamron',
  'lab-40',
  'tr-holy-grail',
  'mo-dragon',
  'treasure-room',
];

const GALLERY_CARDS = [
  'ch-tamron',
  'ch-lufia',
  'mo-dullahan',
  'lab-30',
  'tr-princess',
  'ch-gandawulf',
  'mo-dragon',
  'diversion',
  'tr-mithril-armour',
  'ch-aruru',
  'mo-skeleton',
  'tr-holy-grail',
];

/** Landing page: create/join an online room, set up pass & play, open the reference. */
export function Landing({
  onOpenReference,
  onOpenRules,
}: {
  onOpenReference: () => void;
  onOpenRules: () => void;
}) {
  const status = useStore((s) => s.status);
  const name = useStore((s) => s.name);
  const setName = useStore((s) => s.setName);
  const presence = useStore((s) => s.presence);
  const createRoom = useStore((s) => s.createRoom);
  const joinRoom = useStore((s) => s.joinRoom);
  const startHotseat = useStore((s) => s.startHotseat);

  const [joinCode, setJoinCode] = useState('');
  const [hotseatOpen, setHotseatOpen] = useState(false);
  const [count, setCount] = useState(2);
  const [names, setNames] = useState<string[]>(DEFAULT_NAMES);
  const [shortGame, setShortGame] = useState(false);
  const [rewardKeys, setRewardKeys] = useState<RewardKey[]>([]);

  const online = status === 'connected';
  const connClass = online ? 'online' : status === 'connecting' ? 'connecting' : 'offline';

  const submitJoin = (e: FormEvent): void => {
    e.preventDefault();
    if (joinCode.length === 4) joinRoom(joinCode);
  };
  const submitCreate = (e: FormEvent): void => {
    e.preventDefault();
    createRoom();
  };
  const setNameAt = (index: number, value: string): void => {
    setNames((prev) => prev.map((n, i) => (i === index ? value : n)));
  };
  const startLocal = (): void => {
    startHotseat(names.slice(0, count), { shortGame, rewardKeys });
  };

  return (
    <div className="lobby landing-page">
      <header className="landing-nav">
        <div className="brand">
          <span className="brand__sigil">
            <Icon name="labyrinth" size={26} />
          </span>
          <div className="brand__text">
            <span className="brand__name">Monster Maker</span>
            <span className="brand__sub">Labyrinth Deck-Building Race</span>
          </div>
        </div>
        <div className="landing-nav__right">
          <span className="nav-link">
            <Icon name="users" size={15} /> 2–6 adventurers
          </span>
          <button type="button" className="btn btn--small btn--ghost" onClick={onOpenRules} aria-label="How to play">
            <Icon name="book" size={15} /> <span className="landing-nav__btn-label">How to play</span>
          </button>
          <button
            type="button"
            className="btn btn--small btn--ghost"
            onClick={onOpenReference}
            aria-label="Card reference"
          >
            <Icon name="search" size={15} /> <span className="landing-nav__btn-label">Card reference</span>
          </button>
          <span className={`conn conn--${connClass}`}>
            <span className="conn__dot" />
            {online ? 'Server live' : status === 'connecting' ? 'Connecting…' : 'Reconnecting…'}
          </span>
        </div>
      </header>

      <section className="landing-hero">
        <div className="landing-hero__bg" aria-hidden="true" />
        <div className="landing-hero__copy">
          <span className="eyebrow">
            <Icon name="compass" size={14} /> A labyrinth deck-building race
          </span>
          <h1>
            Race the maze. <em>Claim the treasure.</em>
          </h1>
          <p className="landing-hero__lead">
            Sneak through the labyrinth, grab treasure and get back out — and watch for the monsters
            your rivals plant in your path. Build your hand, roll the dice and outwit everyone at the
            table.
          </p>
          <div className="landing-hero__chips">
            <span className="feature-chip">
              <Icon name="wifi" size={14} /> Online rooms
            </span>
            <span className="feature-chip">
              <Icon name="bot" size={14} /> AI companions
            </span>
            <span className="feature-chip">
              <Icon name="cards" size={14} /> Pass &amp; play
            </span>
            <span className="feature-chip">
              <Icon name="spark" size={14} /> 125 adventure + 25 treasure cards
            </span>
          </div>
          <a className="btn btn--primary btn--large landing-hero__cta" href="#play">
            Enter the labyrinth <Icon name="arrow" size={17} />
          </a>
        </div>
        <div className="landing-hero__fan" aria-hidden="true">
          <div className="fan-glow" />
          {HERO_FAN.map((id, index) => {
            const url = artUrl(id);
            return (
              <div key={id} className={`fan-card fan-card--${index}`}>
                {url !== undefined && <img src={url} alt="" draggable={false} />}
              </div>
            );
          })}
        </div>
      </section>

      <main id="play" className="landing-play">
        <div className="play-grid">
          <section className="panel play-panel play-panel--online" aria-labelledby="online-title">
            <div className="panel__head">
              <span className="panel__icon">
                <Icon name="wifi" size={18} />
              </span>
              <div>
                <h2 id="online-title">Play online</h2>
                <p>Create a private room and invite friends with a four-letter code.</p>
              </div>
            </div>

            <label className="field">
              <span>Your name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Adventurer"
                maxLength={20}
                autoComplete="nickname"
              />
            </label>

            <form onSubmit={submitCreate} className="create-row">
              <button type="submit" className="btn btn--primary btn--wide btn--large" disabled={!online}>
                <Icon name="plus" size={17} /> Create a room
              </button>
            </form>

            <div className="or-divider">
              <span>or join with a code</span>
            </div>

            <form onSubmit={submitJoin} className="join-row">
              <input
                className="text-input code-input"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
                placeholder="CODE"
                maxLength={4}
                aria-label="Room code"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
              />
              <button type="submit" className="btn" disabled={!online || joinCode.length !== 4}>
                Join room
              </button>
            </form>

            {!online && (
              <p className="panel__hint panel__hint--warn">
                The game server is not connected yet. Pass &amp; play works offline.
              </p>
            )}
            <p className="panel__hint">
              Empty seats can be filled with AI companions once you are in the room.
            </p>
          </section>

          <section className="panel play-panel hotseat-panel" aria-labelledby="hotseat-title">
            <div className="panel__head">
              <span className="panel__icon">
                <Icon name="cards" size={18} />
              </span>
              <div>
                <h2 id="hotseat-title">Pass &amp; play</h2>
                <p>One device, two to six adventurers. Hands stay hidden between turns.</p>
              </div>
            </div>

            {!hotseatOpen ? (
              <>
                <button type="button" className="btn btn--wide btn--large" onClick={() => setHotseatOpen(true)}>
                  <Icon name="cards" size={17} /> Set up pass &amp; play
                </button>
                <p className="panel__hint">
                  No account or server needed — the full rules engine runs right in your browser.
                </p>
              </>
            ) : (
              <div className="hotseat-setup">
                <div className="hotseat-count">
                  <span className="field-label">Adventurers</span>
                  <div className="segmented" role="group" aria-label="Number of players">
                    {[2, 3, 4, 5, 6].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={cn('segmented-btn', count === n && 'is-active')}
                        onClick={() => setCount(n)}
                        aria-pressed={count === n}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="hotseat-names">
                  {Array.from({ length: count }, (_, i) => (
                    <label key={i} className="field">
                      <span>Player {i + 1}</span>
                      <input
                        value={names[i] ?? ''}
                        onChange={(e) => setNameAt(i, e.target.value)}
                        maxLength={20}
                        placeholder={DEFAULT_NAMES[i]}
                      />
                    </label>
                  ))}
                </div>
                <OptionsEditor
                  options={{ shortGame, rewardKeys }}
                  onChange={(next) => {
                    setShortGame(next.shortGame);
                    setRewardKeys(next.rewardKeys);
                  }}
                />
                <div className="btn-row">
                  <button type="button" className="btn btn--primary btn--large" onClick={startLocal}>
                    Start pass &amp; play <Icon name="arrow" size={16} />
                  </button>
                  <button type="button" className="btn" onClick={() => setHotseatOpen(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="panel play-panel play-panel--tables" aria-labelledby="tables-title">
            <div className="panel__head">
              <span className="panel__icon">
                <Icon name="users" size={18} />
              </span>
              <div>
                <h2 id="tables-title">The labyrinth awaits</h2>
                <p>See who is online right now, or browse the cards before you play.</p>
              </div>
            </div>

            <div className="presence-box">
              <Icon name="labyrinth" size={26} />
              <strong>
                {presence.online} {presence.online === 1 ? 'adventurer' : 'adventurers'} online
              </strong>
              <span>
                {presence.games} {presence.games === 1 ? 'game' : 'games'} in progress · share a room code
                to invite friends.
              </span>
            </div>

            <div className="quick-links">
              <button type="button" className="btn btn--ghost btn--wide quick-link" onClick={onOpenReference}>
                <Icon name="search" size={17} />
                <span className="quick-link__body">
                  <b>Card reference</b>
                  <small>Search all 125 adventure and 25 treasure cards.</small>
                </span>
              </button>
              <button type="button" className="btn btn--ghost btn--wide quick-link" onClick={onOpenRules}>
                <Icon name="book" size={17} />
                <span className="quick-link__body">
                  <b>How to play</b>
                  <small>Turn actions, battles, traps and Victory Judgment.</small>
                </span>
              </button>
            </div>
          </section>
        </div>

        <section className="how-strip">
          <div className="how-step">
            <span className="how-step__num">I</span>
            <div>
              <strong>Delve the labyrinth</strong>
              <p>Play Labyrinth Cards to advance toward the treasure chest — 100 away in a standard game.</p>
            </div>
          </div>
          <div className="how-step">
            <span className="how-step__num">II</span>
            <div>
              <strong>Dodge monsters and rivals</strong>
              <p>Rivals plant Monster Cards in your path. Fight them with dice, slip past with a Diversion, or lose a turn.</p>
            </div>
          </div>
          <div className="how-step">
            <span className="how-step__num">III</span>
            <div>
              <strong>Grab treasure and escape</strong>
              <p>At the chest flip your tile and walk back out. The most gold after the Victory Judgment wins.</p>
            </div>
          </div>
        </section>

        <section className="lobby-gallery">
          <div className="lobby-gallery__head">
            <span className="eyebrow">30th Anniversary Remake Edition</span>
            <h2>Adventurers, monsters and glittering hoards</h2>
            <p>
              Thirty named characters, twenty monsters from Giant Rat to Dragon, fifty Labyrinth Cards and
              twenty-five unique Treasure Cards — every card in the box with real scanned art and English
              rules text.
            </p>
          </div>
          <div className="gallery-row">
            {GALLERY_CARDS.map((id) => (
              <div className="gallery-card" key={id}>
                <CardArt defId={id} size="ref" zoom={false} />
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <span>
          <strong>Monster Maker v2</strong> — an unofficial fan implementation of the Monster Maker 30th
          Anniversary Remake Edition.
        </span>
        <span>Card art from the Tabletop Simulator workshop mod. Not affiliated with Sho Project / Epoch.</span>
      </footer>
    </div>
  );
}

