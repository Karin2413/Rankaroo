import { addTransitionType, startTransition, useEffect, useReducer, ViewTransition } from 'react';
import type { RoomView } from '../../shared/protocol.ts';
import logo from './assets/rankaroo-stacked.svg';
import { connection, useConnection } from './net.ts';
import { Final } from './screens/Final.tsx';
import { Home } from './screens/Home.tsx';
import { Lobby } from './screens/Lobby.tsx';
import { Results } from './screens/Results.tsx';
import { Picking, Question, Waiting } from './screens/Round.tsx';
import { Spotlight } from './Spotlight.tsx';

/** Which screen a room state shows. A different key is a different screen. */
export function screenOf(room: RoomView | null): string {
  if (!room) return 'home';
  const r = room.round;
  switch (room.phase) {
    case 'LOBBY':
      return 'lobby';
    case 'PICKING':
      return `picking-${r!.id}`;
    case 'QUESTION':
      return `${r!.myRanking || !r!.targets.length || connection.now() > r!.deadline ? 'waiting' : 'question'}-${r!.id}`;
    case 'ROUND_RESULTS':
      return `results-${r!.id}`;
    case 'FINAL_RESULTS':
      return 'final';
  }
}

// Every server update is a transition, so lists glide and screens change with an animation.
connection.onState = (apply, from, to) =>
  startTransition(() => {
    if (screenOf(from) !== screenOf(to)) addTransitionType('screen');
    apply();
  });

export function App() {
  const { room, status, restoring } = useConnection();
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const screen = screenOf(room);

  // The timer running out moves you from ranking to waiting without a message from the server.
  useEffect(() => {
    const r = room?.round;
    if (room?.phase !== 'QUESTION' || !r || r.myRanking) return;
    const t = setTimeout(() => startTransition(() => {
      addTransitionType('screen');
      refresh();
    }), Math.max(0, r.deadline - connection.now()) + 50);
    return () => clearTimeout(t);
  }, [room]);

  let body;
  if (restoring && !room) body = <div className="page splash"><p className="brand" role="status"><img src={logo} alt="Rankaroo, loading" width={645} height={410} /></p></div>;
  else if (!room) body = <Home />;
  else if (screen === 'lobby') body = <Lobby room={room} />;
  else if (screen.startsWith('picking')) body = <Picking room={room} />;
  else if (screen.startsWith('question')) body = <Question room={room} />;
  else if (screen.startsWith('waiting')) body = <Waiting room={room} />;
  else if (screen.startsWith('results')) body = <Results room={room} />;
  else body = <Final room={room} />;

  return (
    <>
      <Spotlight screen={screen} />
      {room && status !== 'online' && <p className="offline" role="status">Reconnecting…</p>}
      <ViewTransition key={screen} enter={{ screen: 'screen', default: 'none' }} exit={{ screen: 'screen', default: 'none' }} default="none">
        <div>{body}</div>
      </ViewTransition>
    </>
  );
}
