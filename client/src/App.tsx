import { useMemo, useState } from 'react';
import { buildGameView } from '@mm/game-core';
import { ensureSocket, useStore } from './store';
import { CardReference } from './ui/CardReference';
import { GameScreen } from './ui/GameScreen';
import { HotseatGate } from './ui/HotseatGate';
import { Landing } from './ui/Landing';
import { RoomLobby } from './ui/RoomLobby';
import { RulesModal } from './ui/RulesModal';
import { Toasts } from './ui/Toasts';
import { ZoomProvider } from './ui/Zoom';

// One WebSocket per tab, bound to the store (idempotent under StrictMode).
ensureSocket();

type ModalKind = 'cards' | 'rules' | null;

/**
 * App shell: picks the screen from the store state —
 * pass & play gate/table → online table (or spectator) → room lobby → landing.
 */
export default function App() {
  const room = useStore((s) => s.room);
  const onlineView = useStore((s) => s.view);
  const local = useStore((s) => s.local);
  const [modal, setModal] = useState<ModalKind>(null);

  const openReference = (): void => setModal('cards');
  const openRules = (): void => setModal('rules');

  const localView = useMemo(
    () => (local.active && local.game !== null && !local.handoff ? buildGameView(local.game, local.viewerId) : null),
    [local.active, local.game, local.handoff, local.viewerId],
  );

  let screen: React.ReactNode;
  if (local.active) {
    screen =
      localView !== null ? (
        <GameScreen
          key={`local-${localView.gameId}`}
          view={localView}
          modeKind="local"
          onOpenReference={openReference}
          onOpenRules={openRules}
        />
      ) : (
        <HotseatGate local={local} onOpenRules={openRules} />
      );
  } else if (onlineView !== null) {
    screen = <GameScreen view={onlineView} modeKind="online" onOpenReference={openReference} onOpenRules={openRules} />;
  } else if (room !== null) {
    screen = <RoomLobby room={room} onOpenReference={openReference} onOpenRules={openRules} />;
  } else {
    screen = <Landing onOpenReference={openReference} onOpenRules={openRules} />;
  }

  return (
    <ZoomProvider>
      {screen}
      {modal === 'cards' && <CardReference onClose={() => setModal(null)} />}
      {modal === 'rules' && <RulesModal onClose={() => setModal(null)} />}
      <Toasts />
    </ZoomProvider>
  );
}
