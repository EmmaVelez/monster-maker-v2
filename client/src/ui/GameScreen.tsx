import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFS, TREASURE } from '@mm/game-core';
import type { Action, CardInstance, GameView } from '@mm/game-core';
import { useStore } from '../store';
import { ActionDock } from './ActionDock';
import { BattleReport, type BattleEvent } from './BattleReport';
import { ChatFeed, ChatForm } from './Chat';
import { GameLogPanel } from './GameLogPanel';
import { OwnPanel, RivalPanel } from './PlayerPanels';
import { Prompts } from './Prompts';
import { VictoryJudgment } from './VictoryJudgment';
import {
  battleSelectable,
  canPlayMoveNow,
  cn,
  currentActorId,
  isMyTurn,
  isSpectator as isSpectatorView,
  legalMonsterTargets,
  myPending,
  myPlayer,
  playerById,
  playerName,
  toggleBattleSelection,
} from './gameLogic';
import type { UiMode } from './gameLogic';

export interface GameScreenProps {
  view: GameView;
  modeKind: 'online' | 'local';
  onOpenReference: () => void;
  onOpenRules: () => void;
}

interface ReportState {
  event: BattleEvent;
  actorName: string;
  actorMe: boolean;
}

const WIDE_QUERY = '(min-width: 1081px)';

/** The table: top bar, rival panels, own expedition, sidebar (log/chat), action dock and overlays. */
export function GameScreen({ view, modeKind, onOpenReference, onOpenRules }: GameScreenProps) {
  const localMode = modeKind === 'local';

  const sendAction = useStore((s) => s.sendAction);
  const hotseatAction = useStore((s) => s.hotseatAction);
  const hotseatContinue = useStore((s) => s.hotseatContinue);
  const hotseatRematch = useStore((s) => s.hotseatRematch);
  const hotseatExit = useStore((s) => s.hotseatExit);
  const leaveRoom = useStore((s) => s.leaveRoom);
  const rematch = useStore((s) => s.rematch);
  const sendChat = useStore((s) => s.sendChat);
  const status = useStore((s) => s.status);
  const roomCode = useStore((s) => s.roomCode);
  const sessionId = useStore((s) => s.sessionId);
  const local = useStore((s) => s.local);
  const toast = useStore((s) => s.toast);

  const me = myPlayer(view);
  const spectator = isSpectatorView(view);
  const myTurn = isMyTurn(view);
  const pendingMine = myPending(view);
  const rivals = view.players.filter((p) => !p.isMe);
  const actorId = currentActorId(view);
  const actor = playerById(view, actorId);
  const isHost = localMode ? true : view.hostId !== null && view.hostId === sessionId;
  const online = status === 'connected';

  const [mode, setMode] = useState<UiMode>({ kind: 'idle' });
  const [selected, setSelected] = useState<string[]>([]);
  const [report, setReport] = useState<ReportState | null>(null);
  const [victoryDismissed, setVictoryDismissed] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.matchMedia(WIDE_QUERY).matches,
  );
  const [sidebarTab, setSidebarTab] = useState<'log' | 'chat'>('log');
  const [copied, setCopied] = useState(false);

  const resetMode = useCallback((): void => {
    setMode({ kind: 'idle' });
    setSelected([]);
  }, []);

  // --- derived values kept in sync with the view -----------------------------
  const actionSeq = view.lastAction?.seq ?? 0;
  const pendingKey = view.pending !== null ? `${view.pending.type}:${view.pending.playerId}` : '';
  const anyPendingKey = pendingKey;

  // Any accepted action, prompt or turn change clears the local selection UI.
  useEffect(() => {
    setMode({ kind: 'idle' });
    setSelected([]);
  }, [actionSeq, anyPendingKey, view.currentPlayerId, view.phase]);

  // A new game brings the Victory Judgment back if the player had dismissed the previous one.
  useEffect(() => {
    if (view.phase !== 'finished') setVictoryDismissed(false);
  }, [view.phase, view.gameId]);

  // --- battle report detection -------------------------------------------------
  const lastSeqRef = useRef<number | null>(view.lastAction?.seq ?? null);
  useEffect(() => {
    const la = view.lastAction;
    if (la === null || lastSeqRef.current === la.seq) return;
    lastSeqRef.current = la.seq;
    const battle = la.events.find((e): e is BattleEvent => e.kind === 'battle');
    if (battle !== undefined) {
      setReport({ event: battle, actorName: playerName(view, la.playerId), actorMe: la.playerId === view.me });
    }
  }, [view]);

  // --- toasts: new own treasure, your turn (online) ----------------------------
  const treasureKey = me !== undefined ? me.treasures.map((t) => t.uid).join(',') : '';
  const prevTreasureRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevTreasureRef.current;
    prevTreasureRef.current = treasureKey;
    if (prev === null || me === undefined) return;
    const known = new Set(prev.split(',').filter((x) => x !== ''));
    for (const t of me.treasures) {
      if (known.has(t.uid) || t.defId === null) continue;
      const def = TREASURE[t.defId];
      if (def !== undefined) {
        toast(
          `New treasure: ${def.name} — ${t.open ? 'OPEN, revealed to everyone' : t.revealed ? 'face up' : 'kept face down, only you can see it'}.`,
          'success',
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [treasureKey]);

  const turnKey = `${view.turn}:${view.currentPlayerId}:${pendingKey}:${view.phase}`;
  const prevTurnRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevTurnRef.current;
    prevTurnRef.current = turnKey;
    if (prev === null || prev === turnKey || localMode) return;
    if (myTurn) toast('Your turn!', 'info');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnKey]);

  // Close the off-canvas sidebar when the viewport narrows across the breakpoint.
  useEffect(() => {
    const mq = window.matchMedia(WIDE_QUERY);
    const onChange = (e: MediaQueryListEvent): void => {
      if (!e.matches) setSidebarOpen(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // --- actions -------------------------------------------------------------------
  const dispatch = useCallback(
    (action: Action): void => {
      setMode({ kind: 'idle' });
      setSelected([]);
      if (localMode) hotseatAction(action);
      else sendAction(action);
    },
    [localMode, hotseatAction, sendAction],
  );

  const handleSetMode = (next: UiMode): void => {
    if (next.kind === 'battle') {
      if (me === undefined || me.monster === null) {
        toast('No monster is blocking your labyrinth.', 'info');
        return;
      }
    }
    setSelected([]);
    setMode(next);
  };

  const handleCardClick = (card: CardInstance): void => {
    if (view.phase !== 'playing' || me === undefined) return;
    if (pendingMine !== null) return;
    if (!myTurn) {
      toast(
        view.pending !== null
          ? 'Another player has a prompt open — the table resumes once they resolve it.'
          : `It's ${actor?.name ?? 'another player'}'s turn. You can act when the turn passes to you.`,
        'info',
      );
      return;
    }
    const d = DEFS[card.defId];
    if (d === undefined) return;

    if (mode.kind === 'battle') {
      if (!battleSelectable(me, card)) {
        toast(
          d.kind === 'cleric'
            ? 'A Cleric can only be used against an Undead monster.'
            : 'Only Character Cards (or a Cleric against Undead) can join a battle.',
          'info',
        );
        return;
      }
      setSelected((prev) => toggleBattleSelection(me, prev, card));
      return;
    }
    if (mode.kind === 'discard') {
      setSelected((prev) => (prev.includes(card.uid) ? prev.filter((u) => u !== card.uid) : [...prev, card.uid]));
      return;
    }
    if (mode.kind === 'place') {
      if (d.kind === 'monster') {
        setMode({ kind: 'place', cardUid: card.uid });
      } else {
        resetMode();
      }
      return;
    }

    // Idle mode: the card itself decides the action.
    if (d.kind === 'labyrinth' || d.kind === 'diversion' || d.kind === 'treasureRoom') {
      const check = canPlayMoveNow(me, card.defId);
      if (!check.ok) {
        toast(check.hint ?? 'You cannot play that card right now.', 'error');
        return;
      }
      dispatch({ type: 'move', cardUid: card.uid });
      return;
    }
    if (d.kind === 'monster') {
      if (legalMonsterTargets(view, me).length === 0) {
        toast('No rival can receive a monster right now — they need a Labyrinth Card, no monster, and must not be returning.', 'info');
        return;
      }
      setSelected([]);
      setMode({ kind: 'place', cardUid: card.uid });
      return;
    }
    if (d.kind === 'character' || d.kind === 'cleric') {
      toast(
        me.monster !== null
          ? 'Press “Battle” (or click the monster) to send your characters into battle.'
          : 'Character Cards are used in battle when a monster blocks your labyrinth.',
        'info',
      );
      return;
    }
    if (d.kind === 'trap') {
      toast('Trap cards are never played — they resolve automatically when drawn while refreshing your hand.', 'info');
    }
  };

  const handlePlaceAt = (targetId: string): void => {
    if (mode.kind !== 'place') return;
    dispatch({ type: 'placeMonster', cardUid: mode.cardUid, targetId });
  };

  const handleReportClose = useCallback((): void => {
    setReport(null);
    if (localMode && local.afterReport !== null) hotseatContinue();
  }, [localMode, local.afterReport, hotseatContinue]);

  const handleLeave = (): void => {
    if (localMode) {
      if (window.confirm('Exit pass & play and return to the menu? The current game will be lost.')) hotseatExit();
    } else {
      leaveRoom();
    }
  };

  const copyCode = async (): Promise<void> => {
    if (roomCode === null) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast(`Room code: ${roomCode}`, 'info');
    }
  };

  const openSidebar = (tab: 'log' | 'chat'): void => {
    if (sidebarOpen && sidebarTab === tab) setSidebarOpen(false);
    else {
      setSidebarTab(tab);
      setSidebarOpen(true);
    }
  };

  // --- derived render data ----------------------------------------------------------
  const placingCard = mode.kind === 'place' && me !== undefined ? me.hand.find((c) => c.uid === mode.cardUid) : undefined;
  const placingMonsterName = placingCard !== undefined ? DEFS[placingCard.defId]?.name : undefined;
  const placeTargets = useMemo(
    () => (mode.kind === 'place' && me !== undefined ? new Set(legalMonsterTargets(view, me).map((t) => t.id)) : new Set<string>()),
    [mode, view, me],
  );
  const showVictory = view.phase === 'finished' && view.scores !== null && !victoryDismissed;
  const chatCount = view.chat.filter((c) => !c.system).length;

  return (
    <div className={cn('app', sidebarOpen && 'sidebar-open')} data-phase={view.phase} data-mode={mode.kind}>
      <header className="topbar">
        <div className="topbar-brand">
          <span className="brand-mark" aria-hidden="true">
            ⚔
          </span>
          <span className="brand-name">
            Monster Maker <span className="brand-v2">v2</span>
          </span>
          {localMode ? (
            <span className="topbar-chip topbar-chip-local">Pass &amp; Play</span>
          ) : (
            roomCode !== null && (
              <button type="button" className="topbar-chip topbar-room" onClick={() => void copyCode()} title="Click to copy the room code">
                Room <b>{roomCode}</b> {copied ? '✓' : '⧉'}
              </button>
            )
          )}
        </div>

        <div className="topbar-turn" role="status" aria-live="polite">
          <span className="topbar-turn-num">Turn {view.turn}</span>
          {view.phase === 'finished' ? (
            <span className="topbar-turn-actor">Victory Judgment</span>
          ) : view.pending !== null ? (
            <span className="topbar-turn-actor">{playerName(view, view.pending.playerId)} is deciding…</span>
          ) : (
            <span className={cn('topbar-turn-actor', myTurn && 'is-me')}>
              {myTurn ? 'Your turn' : `${actor?.name ?? '…'} is acting`}
              {!myTurn && actor?.isBot === true ? ' 🤖' : ''}
            </span>
          )}
          {view.endPhase && view.phase === 'playing' && (
            <span className="phase-chip" title="The first player exited: no more hand refreshes for anyone">
              End Phase · no refresh
            </span>
          )}
          {view.threshold !== 100 && (
            <span className="topbar-chip topbar-chip-soft" title="Distance needed to reach the treasure chest">
              Chest at {view.threshold}
            </span>
          )}
        </div>

        <div className="topbar-actions">
          <span className="deck-chips" aria-label="Deck counts">
            <span className="deck-chip" title="Adventure deck remaining">
              🎴 {view.deckCount}
            </span>
            <span className="deck-chip" title="Adventure discard pile">
              ♻ {view.discardCount}
            </span>
            <span className="deck-chip" title="Treasure deck remaining">
              💰 {view.treasureDeckCount}
            </span>
          </span>
          {!localMode && !online && (
            <span className="conn-chip conn-disconnected" title="The connection dropped — reconnecting automatically">
              <span className="conn-dot" />
              Reconnecting…
            </span>
          )}
          <button type="button" className="btn btn-ghost btn-top" onClick={onOpenReference} title="Card Reference">
            📖<span className="btn-top-label"> Cards</span>
          </button>
          <button type="button" className="btn btn-ghost btn-top" onClick={onOpenRules} title="How to Play">
            📜<span className="btn-top-label"> Rules</span>
          </button>
          <button
            type="button"
            className={cn('btn btn-ghost btn-top', sidebarOpen && sidebarTab === 'log' && 'is-active')}
            onClick={() => openSidebar('log')}
            title="Game log"
          >
            🧾<span className="btn-top-label"> Log</span>
          </button>
          <button
            type="button"
            className={cn('btn btn-ghost btn-top', sidebarOpen && sidebarTab === 'chat' && 'is-active')}
            onClick={() => openSidebar('chat')}
            title="Table chat"
          >
            💬<span className="btn-top-label"> Chat</span>
            {chatCount > 0 && <span className="btn-top-count">{chatCount}</span>}
          </button>
          <button type="button" className="btn btn-ghost btn-top" onClick={handleLeave} title={localMode ? 'Exit to menu' : 'Leave the room'}>
            🚪<span className="btn-top-label"> {localMode ? 'Exit' : 'Leave'}</span>
          </button>
        </div>
      </header>

      <div className="app-body">
        <main className="table">
          {rivals.length > 0 && (
            <section className="rivals-section" aria-label="Rivals">
              <div className="section-label">
                <span>{spectator ? 'Players' : rivals.length === 1 ? 'Your rival' : 'Rivals'}</span>
                <span className="section-line" aria-hidden="true" />
              </div>
              <div className={cn('rivals-grid', `rivals-grid-${Math.min(rivals.length, 3)}`)}>
                {rivals.map((p) => (
                  <RivalPanel
                    key={p.id}
                    view={view}
                    player={p}
                    placeTarget={placeTargets.has(p.id)}
                    placingMonsterName={placingMonsterName}
                    onPlaceHere={() => handlePlaceAt(p.id)}
                  />
                ))}
              </div>
            </section>
          )}

          {me !== undefined ? (
            <section className="own-section" aria-label="Your expedition">
              <div className="section-label">
                <span>Your expedition</span>
                <span className="section-line" aria-hidden="true" />
              </div>
              <OwnPanel view={view} me={me} onBattleClick={myTurn && pendingMine === null ? () => handleSetMode({ kind: 'battle' }) : undefined} />
            </section>
          ) : (
            <section className="spectator-banner panel" aria-label="Spectator">
              <span aria-hidden="true">👁</span>
              <div>
                <b>You are watching this game as a spectator.</b>
                <p className="muted small">Hands and face-down treasures stay hidden, but every move is shown live.</p>
              </div>
              <button type="button" className="btn btn-small" onClick={handleLeave}>
                Leave
              </button>
            </section>
          )}
        </main>

        {sidebarOpen && (
          <>
            <div className="sidebar-scrim" onClick={() => setSidebarOpen(false)} aria-hidden="true" />
            <aside className="sidebar" aria-label="Game log and chat">
              <header className="sidebar-head">
                <div className="sidebar-tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sidebarTab === 'log'}
                    className={cn('sidebar-tab', sidebarTab === 'log' && 'is-active')}
                    onClick={() => setSidebarTab('log')}
                  >
                    🧾 Game log
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sidebarTab === 'chat'}
                    className={cn('sidebar-tab', sidebarTab === 'chat' && 'is-active')}
                    onClick={() => setSidebarTab('chat')}
                  >
                    💬 Chat
                    {chatCount > 0 && <span className="sidebar-count">{chatCount}</span>}
                  </button>
                </div>
                <button type="button" className="btn btn-tiny sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar">
                  ✕
                </button>
              </header>
              {sidebarTab === 'log' ? (
                <GameLogPanel view={view} />
              ) : (
                <div className="sidebar-chat">
                  <ChatFeed chat={view.chat} />
                  <ChatForm
                    onSend={(text) => {
                      if (localMode) {
                        toast('Chat is for online rooms — pass & play happens on one screen.', 'info');
                        return false;
                      }
                      if (!online) return false;
                      sendChat(text);
                      return true;
                    }}
                    disabled={!localMode && !online}
                    placeholder={localMode ? 'Chat is for online rooms' : 'Message the table…'}
                  />
                </div>
              )}
            </aside>
          </>
        )}
      </div>

      <ActionDock
        view={view}
        mode={mode}
        selected={selected}
        onCardClick={handleCardClick}
        onSetMode={handleSetMode}
        onCancel={resetMode}
        onAction={dispatch}
        onShowResults={() => setVictoryDismissed(false)}
      />

      <Prompts
        view={view}
        onAction={(action) => {
          if (localMode) hotseatAction(action);
          else sendAction(action);
        }}
      />

      {showVictory && (
        <VictoryJudgment
          view={view}
          mode={localMode ? 'local' : 'online'}
          isHost={isHost}
          connected={localMode || online}
          onRematch={() => {
            setVictoryDismissed(false);
            if (localMode) hotseatRematch();
            else rematch();
          }}
          onLeave={() => {
            if (localMode) hotseatExit();
            else leaveRoom();
          }}
          onDismiss={() => setVictoryDismissed(true)}
        />
      )}

      {report !== null && (
        <BattleReport event={report.event} actorName={report.actorName} actorMe={report.actorMe} onClose={handleReportClose} />
      )}
    </div>
  );
}

// Re-exported for tests that want to probe the hand click rules without a DOM.
export { battleSelectable, legalMonsterTargets };
