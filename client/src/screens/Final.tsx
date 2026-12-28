import { useRef, useState } from 'react';
import type { RoomView } from '../../../shared/protocol.ts';
import { Avatar } from '../Avatar.tsx';
import { Medal } from '../Medal.tsx';
import { act, ActionError } from '../net.ts';
import { Confetti, ErrorText, useScreenFocus } from '../ui.tsx';
import { LeaveDialog } from './Lobby.tsx';

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export function Final({ room }: { room: RoomView }) {
  const final = room.final!;
  const players = new Map(room.players.map((p) => [p.id, p]));
  const name = (id: string) => players.get(id)?.name ?? 'Someone';
  const winners = final.rows.filter((r) => r.place === 1);
  const me = room.players.find((p) => p.id === room.me)!;
  const host = room.players.find((p) => p.isHost)!;
  const heading = useRef<HTMLHeadingElement>(null);
  const title = winners.length ? `${list(winners.map((w) => name(w.playerId)))} ${winners.length > 1 ? 'win' : 'wins'}` : 'Game over';
  useScreenFocus(heading, title);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState('');
  const run = (action: Parameters<typeof act>[0]) => act(action).catch((e: ActionError) => setError(e.message));
  const rounds = final.rows[0]?.rounds.length ?? 0;

  return (
    <main className="page">
      <Confetti />
      <div className="center field" style={{ justifyItems: 'center', gap: 'var(--space-2)', marginTop: 'var(--space-3)' }}>
        <div className="row pop" style={{ justifyContent: 'center' }} data-spotlight="right">
          {winners.map((w) => <Avatar key={w.playerId} avatar={players.get(w.playerId)!.avatar} size={winners.length > 1 ? 88 : 118} />)}
        </div>
        <h1 ref={heading} tabIndex={-1} className="logo" style={{ fontSize: winners.length > 1 ? '3.6rem' : '5.2rem', margin: 0, lineHeight: 0.9 }}>{title}</h1>
        {winners[0] && <p className="display h2 num">{winners[0].points.toLocaleString()} points</p>}
      </div>

      <ol className="board" aria-label="Final scores">
        {final.rows.map((r) => (
          <li key={r.playerId} className="board-row slab">
            <Medal place={r.place} size={32} />
            <Avatar avatar={players.get(r.playerId)?.avatar ?? '0-0-0-0'} size={36} />
            <span className="grow rank-name"><span className="sr-only">Place {r.place}: </span>{name(r.playerId)}</span>
            <span className="board-points num">{r.points.toLocaleString()}</span>
          </li>
        ))}
      </ol>

      {final.awards.length > 0 && (
        <section className="field" aria-labelledby="awards-heading">
          <h2 id="awards-heading" className="sr-only">Awards</h2>
          {final.awards.map((a) => (
            <div key={a.title} className="panel row">
              <Avatar avatar={players.get(a.playerId)?.avatar ?? '0-0-0-0'} size={40} />
              <p className="grow"><strong>{a.title}: {name(a.playerId)}</strong><br /><span className="small">{a.text}</span></p>
            </div>
          ))}
        </section>
      )}

      {rounds > 1 && (
        <details className="panel">
          <summary>Points per round</summary>
          <div className="table-wrap" role="region" aria-label="Points per round" tabIndex={0}>
            <table className="table small">
              <thead>
                <tr><th scope="col">Player</th>{Array.from({ length: rounds }, (_, i) => <th key={i} scope="col">R{i + 1}<span className="sr-only">, round {i + 1}</span></th>)}</tr>
              </thead>
              <tbody>
                {final.rows.map((r) => (
                  <tr key={r.playerId}>
                    <th scope="row">{name(r.playerId)}</th>
                    {r.rounds.map((p, i) => <td key={i}>{p ?? <span aria-label="no ranking">–</span>}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      <div className="bottom">
        {error && <ErrorText id="final-error">{error}</ErrorText>}
        {me.isHost ? (
          <div className="split">
            <button type="button" className="btn btn-primary" onClick={() => run({ type: 'start' })}>Play again</button>
            <button type="button" className="btn btn-secondary" onClick={() => run({ type: 'lobby' })}>Lobby</button>
          </div>
        ) : (
          <p className="panel center">{host.name} can start a new game or go back to the lobby.</p>
        )}
        <button type="button" className="quiet" style={{ justifySelf: 'center' }} onClick={() => setLeaving(true)}>Leave room</button>
      </div>
      <LeaveDialog open={leaving} onClose={() => setLeaving(false)} />
    </main>
  );
}
