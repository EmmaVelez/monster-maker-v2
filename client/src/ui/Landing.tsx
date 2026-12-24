import { useState } from 'react';
import type { FormEvent } from 'react';
import type { RewardKey } from '@mm/game-core';
import { useStore } from '../store';
import { ART } from './art';
import { CardArt } from './CardArt';
import { OptionsEditor } from './OptionsEditor';
import { cn } from './gameLogic';

const DEFAULT_NAMES = ['Player 1', 'Player 2', 'Player 3', 'Player 4', 'Player 5', 'Player 6'];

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
    <div className="landing">
      <div className="landing-inner">
        <header className="hero">
          <div className="hero-copy">
            <p className="hero-kicker">A labyrinth deck-building race · 2–6 adventurers</p>
            <h1 className="hero-title">
              Monster <span className="hero-title-gold">Maker</span>
              <span className="hero-v2">v2</span>
            </h1>
            <p className="hero-tagline">
              Race through the labyrinth, grab treasure and get back out — and watch for the monsters your rivals plant
              in your path.
            </p>
            <div className="hero-actions">
              <button type="button" className="btn btn-ghost" onClick={onOpenRules}>
                📜 How to Play
              </button>
              <button type="button" className="btn btn-ghost" onClick={onOpenReference}>
                📖 Card Reference
              </button>
              <span className={cn('conn-chip', `conn-${status}`)}>
                <span className="conn-dot" aria-hidden="true" />
                {online ? 'Server online' : status === 'connecting' ? 'Connecting…' : 'Reconnecting…'}
              </span>
            </div>
          </div>
          <div className="hero-art" aria-hidden="true">
            {ART.cover !== undefined && <img className="hero-cover" src={ART.cover} alt="" />}
            <div className="hero-cover-fade" />
            <div className="hero-fan">
              <CardArt defId="ch-diane" size="lg" zoom={false} className="hero-fan-card hero-fan-1" />
              <CardArt defId="tr-princess" size="lg" zoom={false} className="hero-fan-card hero-fan-2" />
              <CardArt defId="mo-dullahan" size="lg" zoom={false} className="hero-fan-card hero-fan-3" />
            </div>
          </div>
        </header>

        <div className="landing-grid">
          <section className="panel play-panel" aria-labelledby="online-title">
            <h2 id="online-title" className="panel-title">
              <span className="panel-icon">🌐</span> Play online
            </h2>
            <p className="panel-lead">
              Create a private room and share the 4-letter code. Friends join from any browser — fill empty seats with
              bots or let others watch as spectators.
            </p>
            <label className="field">
              <span className="field-label">Your name</span>
              <input
                className="text-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Adventurer"
                maxLength={20}
                autoComplete="nickname"
              />
            </label>
            <form onSubmit={submitCreate} className="create-row">
              <button type="submit" className="btn btn-primary btn-big" disabled={!online}>
                <span aria-hidden="true">🏰</span> Create a room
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
              <button type="submit" className="btn btn-big" disabled={!online || joinCode.length !== 4}>
                Join room
              </button>
            </form>
            <p className="presence-line" aria-live="polite">
              <span>👥 <b>{presence.online}</b> {presence.online === 1 ? 'adventurer' : 'adventurers'} online</span>
              <span className="presence-sep">·</span>
              <span>⚔ <b>{presence.games}</b> {presence.games === 1 ? 'game' : 'games'} in progress</span>
            </p>
          </section>

          <section className="panel hotseat-panel" aria-labelledby="hotseat-title">
            <h2 id="hotseat-title" className="panel-title">
              <span className="panel-icon">🎲</span> Pass &amp; Play
            </h2>
            <p className="panel-lead">
              No room or server needed — everyone shares this screen. Hands stay secret: the device asks each player to
              confirm before revealing their cards.
            </p>
            {!hotseatOpen ? (
              <button type="button" className="btn btn-big btn-block" onClick={() => setHotseatOpen(true)}>
                Set up pass &amp; play <span aria-hidden="true">▸</span>
              </button>
            ) : (
              <div className="hotseat-setup">
                <div className="hotseat-count" role="group" aria-label="Number of players">
                  <span className="field-label">Adventurers</span>
                  <div className="segmented">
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
                    <label key={i} className="field field-inline">
                      <span className="field-label">Player {i + 1}</span>
                      <input
                        className="text-input"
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
                  <button type="button" className="btn btn-primary btn-big" onClick={startLocal}>
                    Start pass &amp; play <span aria-hidden="true">▸</span>
                  </button>
                  <button type="button" className="btn" onClick={() => setHotseatOpen(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>

        <footer className="landing-footer">
          <span>Monster Maker v2 — an unofficial fan implementation of the Monster Maker 30th Anniversary Remake Edition.</span>
          <span className="landing-footer-sep">·</span>
          <span>Card art from the Tabletop Simulator workshop mod.</span>
        </footer>
      </div>
    </div>
  );
}
