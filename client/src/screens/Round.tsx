import { useMemo, useRef, useState } from 'react';
import type { RoomView } from '../../../shared/protocol.ts';
import { Avatar } from '../Avatar.tsx';
import { act, ActionError, useConnection } from '../net.ts';
import { RankList } from '../RankList.tsx';
import { Countdown, Dialog, ErrorText, useScreenFocus, useServerNow } from '../ui.tsx';
import { PersonTile } from './Lobby.tsx';

const draftKey = (roundId: string) => `ryf.draft.${roundId}`;

function HostMenu({ room }: { room: RoomView }) {
  const [open, setOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState('');
  const run = async (action: Parameters<typeof act>[0]) => {
    try {
      await act(action);
      setOpen(false);
      setEnding(false);
    } catch (e) {
      setError((e as ActionError).message);
    }
  };
  return (
    <>
      <button type="button" className="quiet small" onClick={() => setOpen(true)}>Host options</button>
      <Dialog open={open} onClose={() => { setOpen(false); setEnding(false); setError(''); }} title="Host options">
        {ending ? (
          <>
            <p>The game ends for everyone. Scores so far go to the final scoreboard.</p>
            <div className="split">
              <button type="button" className="btn btn-secondary" onClick={() => setEnding(false)}>Keep playing</button>
              <button type="button" className="btn btn-primary" onClick={() => run({ type: 'endGame' })}>End game</button>
            </div>
          </>
        ) : (
          <>
            {room.phase === 'QUESTION' && (
              <button type="button" className="btn btn-secondary" onClick={() => run({ type: 'skip', roundId: room.round!.id })}>New question</button>
            )}
            <p className="small">A new question restarts this round for everyone. Rankings already sent are cleared.</p>
            <button type="button" className="btn btn-secondary" onClick={() => setEnding(true)}>End game</button>
          </>
        )}
        {error && <ErrorText id="host-error">{error}</ErrorText>}
      </Dialog>
    </>
  );
}

function RoundTop({ room, deadline }: { room: RoomView; deadline: number | null }) {
  const me = room.players.find((p) => p.id === room.me)!;
  const r = room.round!;
  return (
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <span className="chip">Question {r.number} of {r.total}</span>
      <span className="row" style={{ gap: 'var(--space-2)' }}>
        {me.isHost && <HostMenu room={room} />}
        {deadline !== null && <Countdown deadline={deadline} />}
      </span>
    </div>
  );
}

export function Picking({ room }: { room: RoomView }) {
  const r = room.round!;
  const picker = room.players.find((p) => p.id === r.pickerId);
  const heading = useRef<HTMLHeadingElement>(null);
  useScreenFocus(heading, 'Pick a question');
  const [error, setError] = useState('');
  return (
    <main className="page">
      <RoundTop room={room} deadline={r.deadline} />
      {r.candidates ? (
        <>
          <h1 ref={heading} tabIndex={-1} className="display h1">Your turn: pick the question</h1>
          <ul className="field" style={{ gap: 'var(--space-3)' }} data-spotlight="right">
            {r.candidates.map((q) => (
              <li key={q.id}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: '100%', fontSize: '1.7rem', textAlign: 'left', justifyContent: 'flex-start', minHeight: '5rem', lineHeight: 1.05 }}
                  onClick={() => act({ type: 'pick', roundId: r.id, questionId: q.id }).catch((e: ActionError) => setError(e.message))}
                >
                  {q.text}
                </button>
              </li>
            ))}
          </ul>
          {error && <ErrorText id="pick-error">{error}</ErrorText>}
        </>
      ) : (
        <div className="center field" style={{ marginTop: '18dvh', gap: 'var(--space-4)', justifyItems: 'center' }}>
          {picker && <span data-spotlight="center"><Avatar avatar={picker.avatar} size={120} /></span>}
          <h1 ref={heading} tabIndex={-1} className="display h1">{picker?.name ?? 'Someone'} is picking the next question…</h1>
        </div>
      )}
    </main>
  );
}

export function Question({ room }: { room: RoomView }) {
  const r = room.round!;
  const now = useServerNow();
  const { status } = useConnection();
  const players = useMemo(() => new Map(room.players.map((p) => [p.id, p])), [room.players]);
  const [order, setOrder] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(draftKey(r.id)) ?? 'null');
      if (Array.isArray(saved) && saved.length === r.targets.length && saved.every((id) => r.targets.includes(id))) return saved;
    } catch {
      // No draft yet.
    }
    return r.targets;
  });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useScreenFocus(heading, `Question ${r.number}`);
  const intro = now < r.startsAt;
  const timeUp = now > r.deadline;

  // Saved at the moment of the move, not in an effect: React holds effects back until the glide
  // animation ends, and a refresh in that window would lose the move.
  const change = (next: string[]) => {
    sessionStorage.setItem(draftKey(r.id), JSON.stringify(next));
    setOrder(next);
  };

  const submit = async () => {
    if (sending) return;
    setSending(true);
    setError('');
    try {
      await act({ type: 'submit', roundId: r.id, ranking: order });
      sessionStorage.removeItem(draftKey(r.id));
    } catch (e) {
      const err = e as ActionError;
      if (err.code !== 'ALREADY_SUBMITTED') setError(err.code === 'OFFLINE' ? 'Your ranking didn’t reach the game. Check your connection and try again.' : err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <main className="page">
      <RoundTop room={room} deadline={intro ? null : r.deadline} />
      <h1 ref={heading} tabIndex={-1} className={`display question${intro ? ' pop' : ''}`} data-spotlight="left">{r.question!.text}</h1>
      {r.question!.custom && <p className="credit">{r.question!.from ? `From ${r.question!.from}` : 'From the group'}</p>}
      {intro ? (
        <p className="center display h2 pulse" style={{ marginTop: 'var(--space-6)' }}>Get ready…</p>
      ) : (
        <div className="rise field" style={{ gap: 'var(--space-2)' }}>
          <p className="label">Most likely</p>
          <RankList order={order} players={players} me={room.me} onChange={change} disabled={timeUp || sending} />
          <p className="label">Least likely</p>
        </div>
      )}
      {!intro && (
        <div className="bottom">
          {error && <ErrorText id="submit-error">{error}</ErrorText>}
          {timeUp ? (
            <p className="panel center" role="status">Time’s up. No ranking from you this round.</p>
          ) : (
            <button type="button" className="btn btn-primary" onClick={submit} aria-busy={sending || undefined} aria-describedby={error ? 'submit-error' : undefined}>
              {sending ? (status === 'online' ? 'Sending…' : 'Waiting for connection…') : 'Submit ranking'}
            </button>
          )}
        </div>
      )}
    </main>
  );
}

export function Waiting({ room }: { room: RoomView }) {
  const r = room.round!;
  const heading = useRef<HTMLHeadingElement>(null);
  const inRound = r.targets.length > 0;
  const submitted = r.myRanking !== null;
  useScreenFocus(heading, submitted ? 'Ranking sent' : 'Waiting');
  const ids = inRound ? r.targets : room.players.filter((p) => !p.left).map((p) => p.id);
  const participants = room.players.filter((p) => ids.includes(p.id));
  const done = participants.filter((p) => r.submitted.includes(p.id)).length;
  return (
    <main className="page">
      <RoundTop room={room} deadline={null} />
      <div className="center" style={{ marginTop: 'var(--space-6)' }}>
        <h1 ref={heading} tabIndex={-1} className="display h1 pop" data-spotlight="right">
          {submitted ? <>Your ranking<br />is in</> : inRound ? 'Time’s up' : 'Sit this one out'}
        </h1>
        <p style={{ marginTop: 'var(--space-3)' }}>
          {submitted ? 'Results appear when everyone is done.' : inRound ? 'No ranking from you this round.' : 'You joined after this round started.'}
        </p>
      </div>
      <section className="slab field" style={{ gap: 'var(--space-4)', padding: 'var(--space-4)' }} aria-labelledby="sent-heading">
        <h2 id="sent-heading" className="display h2" aria-live="polite">{done} of {participants.length} submitted</h2>
        <ul className="people">
          {participants.map((p) => {
            const sent = r.submitted.includes(p.id);
            return (
              <li key={p.id}>
                <PersonTile name={p.name} avatar={p.avatar} size={58} tick={sent} away={!p.connected} isMe={p.id === room.me} state={sent ? 'Done' : p.connected ? 'Thinking…' : 'Away'} />
              </li>
            );
          })}
        </ul>
      </section>
      <div className="bottom center"><div style={{ justifySelf: 'center' }}><Countdown deadline={r.deadline} big /></div></div>
    </main>
  );
}
