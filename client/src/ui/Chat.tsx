import { useEffect, useRef, useState } from 'react';
import { CHAT_MAX_LENGTH } from '@mm/game-core';
import type { ChatEntry } from '@mm/game-core';
import { CHAT_TIME, cn } from './gameLogic';

function formatTime(at: number): string {
  try {
    return CHAT_TIME.format(new Date(at));
  } catch {
    return '';
  }
}

/** Scrollable chat feed pinned to the newest message. */
export function ChatFeed({ chat, className }: { chat: readonly ChatEntry[]; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.length]);
  return (
    <div className={cn('chat-feed', className)} aria-live="polite">
      {chat.length === 0 && <p className="muted small">No messages yet — say hello!</p>}
      {chat.map((c) =>
        c.system ? (
          <p key={c.id} className="chat-line chat-system">
            {c.text}
          </p>
        ) : (
          <p key={c.id} className="chat-line">
            <span className="chat-from">{c.from}</span>
            <span className="chat-time">{formatTime(c.at)}</span>
            <span className="chat-text">{c.text}</span>
          </p>
        ),
      )}
    </div>
  );
}

/** Chat input row. Calls onSend(text) then clears (optimistically) when send returns true. */
export function ChatForm({
  onSend,
  disabled = false,
  placeholder = 'Message the table…',
}: {
  onSend: (text: string) => boolean;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState('');
  const submit = (e: React.FormEvent): void => {
    e.preventDefault();
    const trimmed = text.trim();
    if (trimmed === '' || disabled) return;
    if (onSend(trimmed)) setText('');
  };
  return (
    <form className="chat-form" onSubmit={submit}>
      <input
        className="chat-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={CHAT_MAX_LENGTH}
        placeholder={placeholder}
        disabled={disabled}
        aria-label="Chat message"
        autoComplete="off"
      />
      <button type="submit" className="btn btn--small btn--primary" disabled={disabled || text.trim() === ''}>
        Send
      </button>
    </form>
  );
}
