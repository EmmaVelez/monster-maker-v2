import { useState } from 'react';
import type { RoomView } from '@mm/game-core';
import { MAX_PLAYERS } from '@mm/game-core';
import { useStore } from '../store';
import { ChatFeed, ChatForm } from './Chat';
import { OptionsEditor } from './OptionsEditor';
import { Pill } from './CardArt';
import { cn } from './gameLogic';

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
  const emptySeats = Math.max(0, MAX_PLAYERS - room.seats.length);

  const copyCode = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast(`Could not copy automatically — the room code is ${room.code}.`, 'info');
    }
  };

  return (
    <div className="lobby">
      <header className="lobby-top">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            ⚔
          </span>
          <span className="brand-name">
            Monster Maker <span className="brand-v2">v2</span>
          </span>
          <span className="brand-sub">Waiting room</span>
        </div>
        <div className="lobby-top-actions">
          {!online && <span className="conn-chip conn-disconnected"><span className="conn-dot" />Reconnecting…</span>}
          <button type="button" className="btn btn-ghost" onClick={onOpenReference}>
            📖 Cards
          </button>
          <button type="button" className="btn btn-ghost" onClick={onOpenRules}>
            📜 Rules
          </button>
          <button type="button" className="btn btn-ghost" onClick={leaveRoom}>
            🚪 Leave
          </button>
        </div>
      </header>

      <main className="lobby-grid">
        <section className="panel lobby-seats" aria-labelledby="seats-title">
          <div className="room-code-block">
            <span className="field-label">Share this room code</span>
            <div className="room-code-row">
              <span className="room-code" aria-label={`Room code ${room.code}`}>
                {room.code.split('').map((ch, i) => (
                  <span key={i} className="room-code-char">
                    {ch}
                  </span>
                ))}
              </span>
              <button type="button" className="btn" onClick={() => void copyCode()}>
                {copied ? '✓ Copied!' : 'Copy code'}
              </button>
            </div>
            <p className="muted small">Friends open this site, type the code and join your table. Late joiners during a game become spectators.</p>
          </div>

          <h2 id="seats-title" className="panel-title">
            🧙 Adventurers <small>{room.seats.length}/{MAX_PLAYERS}</small>
          </h2>
          <ul className="seat-list">
            {room.seats.map((seat) => (
              <li
                key={seat.id}
                className={cn('seat-row', seat.isMe && 'is-me', seat.isBot && 'is-bot', !seat.connected && 'is-offline')}
              >
                <span className="seat-avatar" aria-hidden="true">
                  {seat.isBot ? '🤖' : seat.isHost ? '👑' : '🧙'}
                </span>
                <span className="seat-name">{seat.name}</span>
                <span className="seat-badges">
                  {seat.isHost && <Pill tone="gold">Host</Pill>}
                  {seat.isMe && <Pill tone="blue">You</Pill>}
                  {seat.isBot && <Pill tone="violet">Bot</Pill>}
                  {!seat.isBot && !seat.connected && <Pill tone="red">Offline</Pill>}
                </span>
                {isHost && seat.isBot && (
                  <button
                    type="button"
                    className="btn btn-tiny seat-remove"
                    onClick={() => removeBot(seat.id)}
                    disabled={!online}
                    aria-label={`Remove ${seat.name}`}
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
            {Array.from({ length: emptySeats }, (_, i) => (
              <li key={`empty-${i}`} className="seat-row seat-empty">
                <span className="seat-avatar" aria-hidden="true">
                  ＋
                </span>
                <span className="seat-name muted">Empty seat</span>
              </li>
            ))}
          </ul>
          {isHost && (
            <button type="button" className="btn add-bot-btn" onClick={addBot} disabled={!online || room.seats.length >= MAX_PLAYERS}>
              ＋ Add bot
            </button>
          )}
          {!seated && <p className="muted small">You are watching this room as a spectator.</p>}
        </section>

        <section className="panel lobby-options" aria-labelledby="options-title">
          <h2 id="options-title" className="panel-title">
            ⚙ Game options {!isHost && <small>set by the host</small>}
          </h2>
          <OptionsEditor options={room.options} onChange={(next) => updateOptions(next)} disabled={!isHost || !online} />
          <div className="lobby-start">
            {isHost ? (
              <button type="button" className="btn btn-primary btn-big btn-block" onClick={startGame} disabled={!online}>
                ⚔ Start game
                <small>
                  {room.seats.length === 1 ? 'you + an automatic bot' : `${room.seats.length} players`}
                </small>
              </button>
            ) : (
              <div className="waiting-box" role="status">
                <span className="waiting-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                Waiting for <b>{room.hostName}</b> to start the game…
              </div>
            )}
            <p className="muted small">
              2–6 players. You can start solo — a bot joins automatically. The first seat takes the first turn.
            </p>
          </div>
        </section>

        <section className="panel lobby-chat" aria-labelledby="chat-title">
          <h2 id="chat-title" className="panel-title">
            💬 Table chat
          </h2>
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
      </main>
    </div>
  );
}
