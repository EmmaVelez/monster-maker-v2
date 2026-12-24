import { useState } from 'react';
import type { RoomView } from '@mm/game-core';
import { MAX_PLAYERS } from '@mm/game-core';
import { useStore } from '../store';
import { ChatFeed, ChatForm } from './Chat';
import { Icon } from './Icon';
import { OptionsEditor } from './OptionsEditor';
import { cn, rewardLabel } from './gameLogic';

function chestDistance(players: number, shortGame: boolean): number {
  if (players >= 6) return 70;
  if (players === 5) return 80;
  return shortGame ? 80 : 100;
}

/** The waiting room: invite code, seats, bots, optional rules, chat and Start. */
export function RoomLobby({
  room,
  onOpenReference,
  onOpenRules,
}: {
  room: RoomView;
  onOpenReference: () => void;
  onOpenRules: () => void;
}) {
  const sessionId = useStore((s) => s.sessionId);
  const status = useStore((s) => s.status);
  const addBot = useStore((s) => s.addBot);
  const removeBot = useStore((s) => s.removeBot);
  const updateOptions = useStore((s) => s.updateOptions);
  const startGame = useStore((s) => s.startGame);
  const leaveRoom = useStore((s) => s.leaveRoom);
  const sendChat = useStore((s) => s.sendChat);
  const toast = useStore((s) => s.toast);

  const [copied, setCopied] = useState(false);
  const isHost = sessionId === room.hostId;
  const seated = room.seats.some((s) => s.id === sessionId);
  const online = status === 'connected';
  const humans = room.seats.filter((s) => !s.isBot).length;
  const full = room.seats.length >= MAX_PLAYERS;
  const chest = chestDistance(Math.max(2, room.seats.length), room.options.shortGame);
  const shareLink =
    typeof window !== 'undefined' ? `${window.location.origin}/?room=${room.code}` : '';

  const copyCode = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast(`Could not copy automatically - the room code is ${room.code}.`, 'info');
    }
  };

  return (
    <div className="room-page">
      <header className="room-top">
        <div className="brand brand--compact">
          <span className="brand__sigil">
            <Icon name="labyrinth" size={22} />
          </span>
          <div className="brand__text">
            <span className="brand__name">Monster Maker</span>
            <span className="brand__sub">War room</span>
          </div>
        </div>
        <div className="room-top__actions">
          {!online && (
            <span className="conn conn--offline">
              <span className="conn__dot" /> Reconnecting…
            </span>
          )}
          <button type="button" className="btn btn--small btn--ghost" onClick={onOpenReference}>
            <Icon name="search" size={15} /> Cards
          </button>
          <button type="button" className="btn btn--small btn--ghost" onClick={onOpenRules}>
            <Icon name="book" size={15} /> Rules
          </button>
          <button type="button" className="btn btn--small btn--ghost" onClick={leaveRoom}>
            <Icon name="leave" size={15} /> Leave table
          </button>
        </div>
      </header>

      <main className="room-main">
        <section className="room-code-card">
          <div>
            <span className="eyebrow">
              <Icon name="scroll" size={14} /> Invite code
            </span>
            <div className="room-code-row">
              <strong className="room-code" aria-label={`Room code ${room.code}`}>
                {room.code}
              </strong>
              <button type="button" className="btn btn--small" onClick={() => void copyCode()}>
                <Icon name={copied ? 'check' : 'copy'} size={15} /> {copied ? 'Copied' : 'Copy code'}
              </button>
            </div>
            <p className="panel__hint">
              Friends enter this code under <em>Join with a code</em>, or open{' '}
              {shareLink !== '' && <code className="inline-code">{shareLink}</code>}. Late joiners during a
              game become spectators.
            </p>
          </div>
          <div className="room-code-card__stats">
            <div>
              <span>Humans</span>
              <strong>{humans}</strong>
            </div>
            <div>
              <span>Seated</span>
              <strong>
                {room.seats.length}/{MAX_PLAYERS}
              </strong>
            </div>
            <div>
              <span>Rules</span>
              <strong>{room.options.shortGame ? 'Short game' : 'Standard'}</strong>
            </div>
          </div>
        </section>

        <div className="room-grid">
          <div className="room-col">
            <section className="panel" aria-labelledby="seats-title">
              <div className="panel__head">
                <span className="panel__icon">
                  <Icon name="users" size={18} />
                </span>
                <div>
                  <h2 id="seats-title">Adventurers</h2>
                  <p>The host can add AI companions to empty seats, pick options and start the game.</p>
                </div>
              </div>

              <ul className="seat-list">
                {Array.from({ length: MAX_PLAYERS }, (_, index) => {
                  const seat = room.seats[index];
                  if (seat === undefined) {
                    return (
                      <li key={`empty-${index}`} className="seat-row seat-row--empty">
                        <span className="seat-row__badge">{index + 1}</span>
                        <span className="seat-row__avatar">
                          <Icon name="plus" size={17} />
                        </span>
                        <div className="seat-row__info">
                          <strong>Empty seat</strong>
                          <span>Waiting for an adventurer or a bot</span>
                        </div>
                        {isHost && (
                          <button
                            type="button"
                            className="btn btn--small"
                            onClick={addBot}
                            disabled={!online || full}
                          >
                            <Icon name="plus" size={14} /> Add bot
                          </button>
                        )}
                      </li>
                    );
                  }
                  return (
                    <li
                      key={seat.id}
                      className={cn(
                        'seat-row',
                        seat.isMe && 'seat-row--you',
                        seat.isBot && 'seat-row--bot',
                        !seat.isBot && !seat.connected && 'is-offline',
                      )}
                    >
                      <span className="seat-row__badge">{index + 1}</span>
                      <span className={cn('seat-row__avatar', seat.isBot && 'seat-row__avatar--bot')}>
                        {seat.isBot ? <Icon name="bot" size={19} /> : seat.name.slice(0, 1).toUpperCase()}
                      </span>
                      <div className="seat-row__info">
                        <strong>
                          {seat.name}
                          {seat.isMe ? ' (you)' : ''}
                          {seat.isHost && (
                            <span className="tag tag--gold">
                              <Icon name="crown" size={12} /> Host
                            </span>
                          )}
                          {seat.isBot && <span className="tag">AI</span>}
                          {!seat.isBot && !seat.connected && <span className="tag tag--live">Offline</span>}
                        </strong>
                        <span>
                          {seat.isBot
                            ? 'Heuristic bot · ready'
                            : seat.connected
                              ? 'Ready'
                              : 'Disconnected — seat reserved'}
                        </span>
                      </div>
                      {isHost && seat.isBot && (
                        <button
                          type="button"
                          className="btn btn--small btn--ghost"
                          onClick={() => removeBot(seat.id)}
                          disabled={!online}
                          aria-label={`Remove ${seat.name}`}
                        >
                          Remove
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {!seated && (
                <p className="notice" style={{ marginTop: 12 }}>
                  <Icon name="eye" size={15} /> You are watching this room as a spectator.
                </p>
              )}
              <div className="lobby-start">
                {isHost ? (
                  <>
                    <button
                      type="button"
                      className="btn btn--primary btn--wide btn--large"
                      onClick={startGame}
                      disabled={!online}
                    >
                      <Icon name="swords" size={18} /> Start the expedition
                      <small>
                        {room.seats.length === 1 ? '· you + an automatic bot' : `· ${room.seats.length} players`}
                      </small>
                    </button>
                    <p className="panel__hint">
                      You can start solo — a bot joins automatically. The first seat takes the first turn.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="waiting-box" role="status">
                      <span className="waiting-dots" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                      </span>
                      Waiting for <b>{room.hostName}</b> to start the game.
                    </div>
                    <p className="panel__hint">You can chat with the table while you wait.</p>
                  </>
                )}
              </div>
            </section>

            <section className="panel lobby-options" aria-labelledby="options-title">
              <div className="panel__head">
                <span className="panel__icon">
                  <Icon name="spark" size={18} />
                </span>
                <div>
                  <h2 id="options-title">Game options</h2>
                  <p>{isHost ? 'Optional rules apply to this table.' : 'Set by the host for this table.'}</p>
                </div>
              </div>
              <OptionsEditor
                options={room.options}
                onChange={(next) => updateOptions(next)}
                disabled={!isHost || !online}
              />
            </section>
          </div>

          <div className="room-col">
            <section className="panel" aria-labelledby="setup-title">
              <div className="panel__head">
                <span className="panel__icon">
                  <Icon name="compass" size={18} />
                </span>
                <div>
                  <h2 id="setup-title">Expedition setup</h2>
                  <p>What every adventurer can expect once the game begins.</p>
                </div>
              </div>
              <div className="setup-preview">
                <div className="setup-line">
                  <span className="setup-line__label setup-line__label--hero">Table</span>
                  <div className="setup-line__chips">
                    <span className="setup-chip setup-chip--hero">
                      {room.seats.length} / {MAX_PLAYERS} seats
                    </span>
                    <span className="setup-chip setup-chip--hero">
                      {humans} human{humans === 1 ? '' : 's'}
                    </span>
                    <span className="setup-chip setup-chip--hero">2 treasures max each</span>
                  </div>
                </div>
                <div className="setup-line">
                  <span className="setup-line__label setup-line__label--village">Labyrinth</span>
                  <div className="setup-line__chips">
                    <span className="setup-chip setup-chip--village">Chest at {chest}</span>
                    <span className="setup-chip setup-chip--village">Hand size 5</span>
                    <span className="setup-chip setup-chip--village">
                      {room.options.shortGame ? 'Short game' : 'Standard distance'}
                    </span>
                  </div>
                </div>
                <div className="setup-line">
                  <span className="setup-line__label setup-line__label--monster">Rewards</span>
                  <div className="setup-line__chips">
                    {room.options.rewardKeys.length === 0 ? (
                      <span className="setup-chip">None selected</span>
                    ) : (
                      room.options.rewardKeys.map((key) => (
                        <span key={key} className="setup-chip setup-chip--monster">
                          {rewardLabel(key)} · +100g
                        </span>
                      ))
                    )}
                  </div>
                </div>
                <div className="setup-line">
                  <span className="setup-line__label">Every game</span>
                  <div className="setup-line__chips">
                    <span className="setup-chip">125 Adventure Cards</span>
                    <span className="setup-chip">25 Treasure Cards</span>
                    <span className="setup-chip">Placed monsters</span>
                    <span className="setup-chip">Traps</span>
                  </div>
                </div>
              </div>
            </section>

            <section className="panel lobby-chat" aria-labelledby="chat-title">
              <div className="panel__head">
                <span className="panel__icon">
                  <Icon name="chat" size={18} />
                </span>
                <div>
                  <h2 id="chat-title">Table chat</h2>
                  <p>Say hello while the table fills up.</p>
                </div>
              </div>
              <ChatFeed chat={room.chat} />
              <ChatForm
                onSend={(text) => {
                  if (!online) return false;
                  sendChat(text);
                  return true;
                }}
                disabled={!online}
              />
            </section>

            <section className="panel" aria-labelledby="how-title">
              <div className="panel__head">
                <span className="panel__icon">
                  <Icon name="book" size={18} />
                </span>
                <div>
                  <h2 id="how-title">How to play</h2>
                  <p>A quick refresher while you wait for the table to fill.</p>
                </div>
              </div>
              <ol className="rules-list">
                <li>
                  <strong>Pick one action per turn</strong>
                  <span>
                    <em>Move</em> with a Labyrinth Card, <em>place a monster</em> on a rival,{' '}
                    <em>battle</em> the monster blocking you, or <em>discard</em> to refresh to five.
                  </span>
                </li>
                <li>
                  <strong>Reach the treasure chest</strong>
                  <span>
                    Add up Labyrinth distances until you reach the chest, then flip your tile and walk the
                    same distance back out — heavy treasures add even more.
                  </span>
                </li>
                <li>
                  <strong>Fight with dice</strong>
                  <span>
                    Choose Character Cards and roll their dice. Meet or beat the monster's strength to
                    defeat it; every fighter is discarded win or lose.
                  </span>
                </li>
                <li>
                  <strong>Watch for traps and undead</strong>
                  <span>
                    Drawing a Trap while refreshing leaves you only one card unless you reveal a Thief.
                    Clerics banish Undead outright or heal after a battle.
                  </span>
                </li>
                <li>
                  <strong>Score the Victory Judgment</strong>
                  <span>
                    Only players who reached the chest score their treasures and the +100g Exit Bonus,
                    minus 2g per excess or 10g per missing return step.
                  </span>
                </li>
              </ol>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
