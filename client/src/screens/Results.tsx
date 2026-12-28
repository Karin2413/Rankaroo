import { startTransition, useEffect, useRef, useState, ViewTransition } from 'react';
import type { PlayerView, RoomView, StandingView } from '../../../shared/protocol.ts';
import { Avatar } from '../Avatar.tsx';
import { Medal } from '../Medal.tsx';
import { act, ActionError } from '../net.ts';
import { ErrorText, reducedMotion, useScreenFocus } from '../ui.tsx';

/** Reveal order: header, 3rd, 2nd, 1st, your score, leaderboard. */
const STEP_MS = [500, 750, 750, 900, 900];
const FINAL_STEP = STEP_MS.length;

function useReveal(key: string) {
  const [step, setStep] = useState(() => (reducedMotion() ? FINAL_STEP : 0));
  useEffect(() => {
    if (step >= FINAL_STEP) return;
    const t = setTimeout(() => startTransition(() => setStep((s) => s + 1)), STEP_MS[step]);
    return () => clearTimeout(t);
  }, [step, key]);
  return [step, () => startTransition(() => setStep(FINAL_STEP))] as const;
}

function CountUp({ to, run }: { to: number; run: boolean }) {
  const [value, setValue] = useState(reducedMotion() ? to : 0);
  useEffect(() => {
    if (!run || reducedMotion()) return setValue(to);
    const start = performance.now();
    let frame = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 900);
      setValue(Math.round(to * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, run]);
  return <>{value}</>;
}

/** Guessing at random puts about one person in the right spot, so two or more is already good. */
const verdict = (hits: number, total: number) =>
  hits === total ? 'You read the room' : hits >= total / 2 ? 'Close call' : hits >= 2 ? 'Half right' : 'Nobody thinks like you';

export function Results({ room }: { room: RoomView }) {
  const r = room.round!;
  const res = r.results!;
  const players = new Map(room.players.map((p) => [p.id, p]));
  const [step, skip] = useReveal(r.id);
  const heading = useRef<HTMLHeadingElement>(null);
  useScreenFocus(heading, `Results, question ${r.number}`);
  const me = room.players.find((p) => p.id === room.me)!;
  const host = room.players.find((p) => p.isHost)!;
  const myScore = res.scores.find((s) => s.playerId === room.me);
  const podium = res.group.filter((g) => g.place !== null && g.place <= 3).slice(0, 3);
  // Shown in order 3, 2, 1 as the reveal goes on.
  const revealed = (place: number) => step >= 4 - place;
  const last = r.number >= r.total;
  const [error, setError] = useState('');

  return (
    <main className="page">
      <h1 ref={heading} tabIndex={-1} className="display h3 center">{r.question!.text}</h1>

      {!res.scored && res.submissions < 2 ? (
        <p className="panel center" role="status">Fewer than two rankings came in, so nobody scores this round.</p>
      ) : (
        <ol className="podium" aria-label="The group’s ranking" data-spotlight="center">
          {podium.map((g, i) => {
            const p = players.get(g.playerId)!;
            const place = g.place!;
            const slot = i + 1; // tied people fill the next slot but keep their shared place
            return (
              <li key={g.playerId} className="step" data-place={slot} style={{ visibility: revealed(slot) ? 'visible' : 'hidden' }}>
                {revealed(slot) && (
                  <ViewTransition enter="join" default="none">
                    <div className="field" style={{ justifyItems: 'center', gap: 0 }}>
                      <Avatar avatar={p.avatar} size={slot === 1 ? 76 : 58} />
                      <Medal place={place} size={slot === 1 ? 64 : 52} />
                      <div className="slab">
                        <p className="step-name"><span className="sr-only">Place {place}: </span>{p.name}</p>
                        <p className="small">average {g.averagePlace?.toFixed(1)}</p>
                      </div>
                    </div>
                  </ViewTransition>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {step >= 4 && (
        <div className="field rise" style={{ gap: 'var(--space-3)' }}>
          {myScore && (
            <section className="panel" aria-labelledby="score-heading">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <h2 id="score-heading" className="display h2">
                  {!myScore.submitted ? 'No ranking from you' : res.scored ? verdict(myScore.points / 100, res.mine.length) : 'Not scored'}
                </h2>
                <p className="score num" aria-label={`${myScore.points} points`}>+<CountUp to={myScore.points} run={step >= 4} /></p>
              </div>
              {myScore.submitted && res.mine.length > 0 && <p className="small" style={{ marginTop: 'var(--space-2)' }}>{res.scored ? `${myScore.points / 100} of ${res.mine.length} in the right spot, 100 points each.` : 'Fewer than two rankings came in.'}</p>}
              {myScore.submitted && res.mine.length > 0 && (
                <table className="compare small">
                  <caption className="sr-only">Your ranking compared with the group’s</caption>
                  <thead><tr><th scope="col">Player</th><th scope="col">You</th><th scope="col">Group</th><th scope="col"><span className="sr-only">Right spot</span></th></tr></thead>
                  <tbody>
                    {res.mine.map((m) => (
                      <tr key={m.playerId}>
                        <th scope="row">{players.get(m.playerId)?.name}{m.playerId === room.me && ' (you)'}</th>
                        <td className="num">{m.mine}</td>
                        <td className="num">{m.group ?? '–'}</td>
                        <td className="hit">{m.hit ? <><span aria-hidden="true">✓ +100</span><span className="sr-only">right, 100 points</span></> : <span className="sr-only">not right</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}
          {res.highlights.map((h) => (
            <section key={h.kind} className="slab highlight"><h3>{h.title}</h3><p>{h.text}</p></section>
          ))}
          {res.answers && <Answers answers={res.answers} players={players} />}
          <Leaderboard standings={room.standings} players={players} animate={step >= FINAL_STEP} me={room.me} />
        </div>
      )}

      <div className="bottom">
        {step < FINAL_STEP && <button type="button" className="quiet" style={{ justifySelf: 'center' }} onClick={skip}>Show all</button>}
        {error && <ErrorText id="next-error">{error}</ErrorText>}
        {me.isHost ? (
          <button type="button" className="btn btn-primary" onClick={() => act({ type: 'next', roundId: r.id }).catch((e: ActionError) => setError(e.message))}>
            {last ? 'See final scores' : 'Next question'}
          </button>
        ) : (
          <p className="panel center">Waiting for {host.name} to continue…</p>
        )}
      </div>
    </main>
  );
}

function Answers({ answers, players }: { answers: { playerId: string; ranking: string[] }[]; players: Map<string, PlayerView> }) {
  return (
    <details className="panel">
      <summary>Everyone’s rankings</summary>
      <ul className="field" style={{ gap: 'var(--space-3)', marginTop: 'var(--space-2)' }}>
        {answers.map((a) => (
          <li key={a.playerId}>
            <strong>{players.get(a.playerId)?.name}:</strong> {a.ranking.map((id) => players.get(id)?.name).join(', ')}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Starts in the previous order, then glides to the new one so changes in position are visible. */
function Leaderboard({ standings, players, animate, me }: { standings: StandingView[]; players: Map<string, PlayerView>; animate: boolean; me: string }) {
  const [settled, setSettled] = useState(animate);
  useEffect(() => {
    if (!animate) return;
    const t = setTimeout(() => startTransition(() => setSettled(true)), 150);
    return () => clearTimeout(t);
  }, [animate]);
  const rows = settled ? standings : [...standings].sort((a, b) => (a.previousPlace ?? 99) - (b.previousPlace ?? 99));
  return (
    <section aria-labelledby="board-heading">
      <h2 id="board-heading" className="display h2" style={{ marginBottom: 'var(--space-2)' }}>Leaderboard</h2>
      <ol className="board">
        {rows.map((s) => {
          const p = players.get(s.playerId);
          const moved = s.previousPlace === null ? 0 : s.previousPlace - s.place;
          return (
            <ViewTransition key={s.playerId} update="reorder" default="none">
              <li className="board-row slab" style={s.playerId === me ? { boxShadow: 'inset 0 -5px 0 var(--slab-edge), 0 0 0 3px var(--yellow)' } : undefined}>
                <Medal place={s.place} size={32} />
                <Avatar avatar={p?.avatar ?? '0-0-0-0'} size={36} />
                <span className="grow rank-name">{p?.name}{s.playerId === me && <span className="sr-only"> (you)</span>}</span>
                {settled && moved !== 0 && (
                  <span className="move" style={{ color: moved > 0 ? 'var(--yellow)' : 'var(--ink-soft)' }}>
                    <span aria-hidden="true">{moved > 0 ? '▲' : '▼'}{Math.abs(moved)}</span>
                    <span className="sr-only">{moved > 0 ? 'up' : 'down'} {Math.abs(moved)}</span>
                  </span>
                )}
                <span className="board-points num">{s.points.toLocaleString()}</span>
              </li>
            </ViewTransition>
          );
        })}
      </ol>
    </section>
  );
}
