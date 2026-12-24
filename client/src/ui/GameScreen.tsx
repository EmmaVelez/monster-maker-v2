import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFS, TREASURE } from '@mm/game-core';
import type { Action, CardInstance, GameView } from '@mm/game-core';
import { useStore } from '../store';
import { ActionDock } from './ActionDock';
import { BattleReport, type BattleEvent } from './BattleReport';
import { ChatFeed, ChatForm } from './Chat';
import { GameLogPanel } from './GameLogPanel';
import { Icon } from './Icon';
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

/** The table: top bar, sidebar (party + log/chat), expedition board, action dock and overlays. */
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
  const connClass = online ? 'online' : status === 'connecting' ? 'connecting' : 'offline';

  const [mode, setMode] = useState<UiMode>({ kind: 'idle' });
  const [selected, setSelected] = useState<string[]>([]);
  const [report, setReport] = useState<ReportState | null>(null);
  const [victoryDismissed, setVictoryDismissed] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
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
          `New treasure: ${def.name} - ${t.open ? 'OPEN, revealed to everyone' : t.revealed ? 'face up' : 'kept face down, only you can see it'}.`,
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
          ? 'Another player has a prompt open - the table resumes once they resolve it.'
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
        toast('No rival can receive a monster right now - they need a Labyrinth Card, no monster, and must not be returning.', 'info');
        return;
      }
      setSelected([]);
      setMode({ kind: 'place', cardUid: card.uid });
      return;
    }
    if (d.kind === 'character' || d.kind === 'cleric') {
      toast(
        me.monster !== null
          ? 'Press "Battle" (or click the monster) to send your characters into battle.'
          : 'Character Cards are used in battle when a monster blocks your labyrinth.',
        'info',
      );
      return;
    }
    if (d.kind === 'trap') {
      toast('Trap cards are never played - they resolve automatically when drawn while refreshing your hand.', 'info');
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
    setSidebarTab(tab);
    setSidebarOpen(true);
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

  const phaseLabel =
    view.phase === 'finished'
      ? 'Game over'
      : view.pending !== null
        ? 'Decision'
        : view.endPhase
          ? 'End phase'
          : 'Expedition';
  const phaseClass =
    view.phase === 'finished'
      ? 'phase-pill--gameOver'
      : view.pending !== null
        ? 'phase-pill--dungeon'
        : view.endPhase
          ? 'phase-pill--end'
          : 'phase-pill--expedition';
  const headerSub = localMode ? 'Pass & Play' : roomCode !== null ? `Table ${roomCode}` : 'Table';

  return (
    <div className={cn('app', sidebarOpen && 'sidebar-open')} data-phase={view.phase} data-mode={mode.kind}>
      <header className="game-top">
        <div className="game-top__left">
          <div className="brand brand--compact">
            <span className="brand__sigil">
              <Icon name="labyrinth" size={20} />
            </span>
            <div className="brand__text">
              <span className="brand__name">Monster Maker</span>
              <span className="brand__sub">{headerSub}</span>
            </div>
          </div>
          <div className="game-top__divider" />
          <div className="turn-meta" role="status" aria-live="polite">
            <span className="turn-meta__round">Turn {view.turn}</span>
            <span className={cn('phase-pill', phaseClass)}>{phaseLabel}</span>
            <span className="turn-meta__player">
              {view.phase === 'finished'
                ? 'Victory Judgment'
                : view.pending !== null
                  ? `${playerName(view, view.pending.playerId)} is deciding…`
                  : myTurn
                    ? 'Your move'
                    : actor !== undefined
                      ? `${actor.name}${actor.isBot ? ' (AI)' : ''}`
                      : ''}
            </span>
          </div>
        </div>

        <div className="game-top__right">
          {roomCode !== null && !localMode && (
            <button
              type="button"
              className="btn btn--small btn--ghost top-btn top-room"
              onClick={() => void copyCode()}
              title="Copy the room code"
            >
              <Icon name={copied ? 'check' : 'copy'} size={15} />
              <span className="top-btn__label">
                Room <b>{roomCode}</b>
              </span>
            </button>
          )}
          {view.endPhase && view.phase === 'playing' && (
            <span className="top-flag top-flag--danger" title="The first player exited: no more hand refreshes for anyone">
              <Icon name="bolt" size={13} /> End phase
            </span>
          )}
          {view.threshold !== 100 && (
            <span className="top-flag top-flag--gold" title="Distance needed to reach the treasure chest">
              <Icon name="chest" size={13} /> Chest at {view.threshold}
            </span>
          )}
          <span className="top-flag" title="Adventure deck remaining">
            <Icon name="cards" size={13} /> {view.deckCount}
          </span>
          <span className="top-flag" title="Adventure discard pile">
            <Icon name="scroll" size={13} /> {view.discardCount}
          </span>
          <span className="top-flag top-flag--gold" title="Treasure deck remaining">
            <Icon name="chest" size={13} /> {view.treasureDeckCount}
          </span>
          {!localMode && (
            <span className={`conn conn--${connClass} conn--compact`} title="Connection status">
              <span className="conn__dot" />
              {online ? 'Live' : status === 'connecting' ? 'Connecting' : 'Reconnecting'}
            </span>
          )}
          <button type="button" className="btn btn--small btn--ghost top-btn" onClick={onOpenReference} title="Card Reference">
            <Icon name="search" size={16} />
            <span className="top-btn__label">Cards</span>
          </button>
          <button type="button" className="btn btn--small btn--ghost top-btn" onClick={onOpenRules} title="How to Play">
            <Icon name="book" size={16} />
            <span className="top-btn__label">Rules</span>
          </button>
          <button
            type="button"
            className={cn('btn btn--small btn--ghost top-btn', sidebarOpen && sidebarTab === 'log' && 'is-active')}
            onClick={() => openSidebar('log')}
            title="Expedition log"
          >
            <Icon name="scroll" size={16} />
            <span className="top-btn__label">Log</span>
          </button>
          <button
            type="button"
            className={cn('btn btn--small btn--ghost top-btn', sidebarOpen && sidebarTab === 'chat' && 'is-active')}
            onClick={() => openSidebar('chat')}
            title="Table chat"
          >
            <Icon name="chat" size={16} />
            <span className="top-btn__label">Chat</span>
            {chatCount > 0 && <span className="top-btn__count">{chatCount}</span>}
          </button>
          <button
            type="button"
            className="btn btn--small btn--ghost top-btn"
            onClick={handleLeave}
            title={localMode ? 'Exit to menu' : 'Leave the room'}
          >
            <Icon name={localMode ? 'door' : 'leave'} size={16} />
            <span className="top-btn__label">{localMode ? 'Exit' : 'Leave'}</span>
          </button>
        </div>
      </header>

      <div className="app-body">
        <div
          className={cn('sidebar-scrim', sidebarOpen && 'is-open')}
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
        <aside className={cn('game-sidebar', sidebarOpen && 'is-open')} aria-label="Expedition party, game log and chat">
          <div className="game-sidebar__mobile-head">
            <strong>Expedition</strong>
            <button type="button" className="icon-btn" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar">
              <Icon name="x" size={18} />
            </button>
          </div>

          <section className="sidebar-section">
            <div className="sidebar-title">
              <h2>
                <Icon name="users" size={15} /> Party
              </h2>
              <span>{view.players.length} adventurers</span>
            </div>
            <ul className="player-list">
              {view.players.map((p) => {
                const isCurrent =
                  view.phase === 'playing' &&
                  ((view.pending !== null && view.pending.playerId === p.id) || view.currentPlayerId === p.id);
                const isDeciding = view.pending?.playerId === p.id;
                return (
                  <li
                    key={p.id}
                    className={cn('player-row', isCurrent && 'player-row--active', p.exited && 'player-row--exited')}
                  >
                    <span className={cn('player-row__avatar', p.isBot && 'player-row__avatar--bot')}>
                      {p.isBot ? <Icon name="bot" size={17} /> : p.name.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="player-row__body">
                      <div className="player-row__name">
                        <strong>
                          {p.name}
                          {p.isMe ? ' (you)' : ''}
                        </strong>
                        {isDeciding && <span className="tag tag--active">Deciding</span>}
                        {isCurrent && !isDeciding && <span className="tag tag--active">Acting</span>}
                        {p.isBot && <span className="tag">AI</span>}
                        {p.exited && <span className="tag tag--gold">Out</span>}
                      </div>
                      <div className="player-row__stats">
                        <span title="Progress">
                          <Icon name={p.exiting ? 'flag' : 'compass'} size={12} />
                          {p.exited
                            ? 'Returned'
                            : p.exiting
                              ? `${p.exitDist}/${p.returnTarget} exit`
                              : `${p.entryDist}/${view.threshold} chest`}
                        </span>
                        <span title="Cards in hand">
                          <Icon name="cards" size={12} /> {p.handCount}
                        </span>
                        <span title="Treasures held">
                          <Icon name="chest" size={12} /> {p.treasures.length}
                        </span>
                        <span title="Monsters defeated">
                          <Icon name="swords" size={12} /> {p.stats.monstersDefeated}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="table-piles">
              <span title="Adventure deck remaining">
                <Icon name="cards" size={13} /> {view.deckCount} deck
              </span>
              <span title="Adventure discard pile">
                <Icon name="scroll" size={13} /> {view.discardCount} discard
              </span>
              <span title="Treasure deck remaining">
                <Icon name="chest" size={13} /> {view.treasureDeckCount} treasure
              </span>
            </div>
          </section>

          <section className="sidebar-section sidebar-section--feed">
            <div className="feed-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === 'log'}
                className={sidebarTab === 'log' ? 'is-active' : ''}
                onClick={() => setSidebarTab('log')}
              >
                <Icon name="scroll" size={14} /> Chronicle
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === 'chat'}
                className={sidebarTab === 'chat' ? 'is-active' : ''}
                onClick={() => setSidebarTab('chat')}
              >
                <Icon name="chat" size={14} /> Table chat
                {chatCount > 0 && <span className="sidebar-count">{chatCount}</span>}
              </button>
            </div>
            {sidebarTab === 'log' ? (
              <GameLogPanel view={view} />
            ) : (
              <div className="sidebar-chat">
                <ChatFeed chat={view.chat} />
                <ChatForm
                  onSend={(text) => {
                    if (localMode) {
                      toast('Chat is for online rooms - pass & play happens on one screen.', 'info');
                      return false;
                    }
                    if (!online) return false;
                    sendChat(text);
                    return true;
                  }}
                  disabled={!localMode && !online}
                  placeholder={localMode ? 'Chat is for online rooms' : 'Message the table.'}
                />
              </div>
            )}
          </section>
        </aside>

        <main className="table game-board">
          <div className="game-board__inner">
            {spectator && (
              <div className="spectator-banner" aria-label="Spectator">
                <Icon name="eye" size={15} />
                <div>
                  <b>You are watching this game as a spectator.</b>
                  <p className="muted small">Hands and face-down treasures stay hidden, but every move is shown live.</p>
                </div>
                <button type="button" className="btn btn--small" onClick={handleLeave}>
                  Leave
                </button>
              </div>
            )}

            {rivals.length > 0 && (
              <section className="rivals-section" aria-label="Rivals">
                <div className="section-head">
                  <div className="section-head__title">
                    <span className="section-head__sigil section-head__sigil--danger">
                      <Icon name="users" size={18} />
                    </span>
                    <div>
                      <h2>{spectator ? 'Expeditions' : rivals.length === 1 ? 'Rival expedition' : 'Rival expeditions'}</h2>
                      <p>Watch their progress, treasures and blocking monsters.</p>
                    </div>
                  </div>
                  <div className="section-head__meta">
                    <span className="stat-pill">
                      <Icon name="users" size={14} /> {rivals.length} {rivals.length === 1 ? 'rival' : 'rivals'}
                    </span>
                  </div>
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
                <OwnPanel view={view} me={me} onBattleClick={myTurn && pendingMine === null ? () => handleSetMode({ kind: 'battle' }) : undefined} />
              </section>
            ) : null}
          </div>
        </main>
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
