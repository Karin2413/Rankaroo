import { useId, useMemo, useRef, useState, ViewTransition } from 'react';
import { renderSVG } from 'uqr';
import { CATEGORIES, LEVELS, LIMITS, type RoomView, type Settings } from '../../../shared/protocol.ts';
import { Avatar } from '../Avatar.tsx';
import { act, ActionError, connection } from '../net.ts';
import { Dialog, ErrorText, useScreenFocus } from '../ui.tsx';

const LEVEL_TEXT: Record<(typeof LEVELS)[number], [string, string]> = {
  family: ['Family', 'Fine for all ages'],
  friends: ['Friends', 'A little cheekier'],
  adults: ['Adults', 'Dating, drinks and nights out'],
};

export const summary = (s: Settings) =>
  `${s.rounds} rounds, ${s.seconds} seconds, ${LEVEL_TEXT[s.level][0].toLowerCase()} questions${s.pickQuestions ? ', players pick' : ''}`;

export function Lobby({ room }: { room: RoomView }) {
  const me = room.players.find((p) => p.id === room.me)!;
  const host = room.players.find((p) => p.isHost)!;
  const present = room.players.filter((p) => !p.left);
  const ready = present.filter((p) => p.ready).length;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useScreenFocus(heading, `Room ${room.code}`);
  const link = `${location.origin}/join/${room.code}`;
  const qr = useMemo(() => renderSVG(link, { border: 1, whiteColor: '#ffffff', blackColor: '#001F5F' }), [link]);
  const missing = LIMITS.minPlayers - present.length;

  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(done);
    } catch {
      setMessage('Copying isn’t allowed here. Read the code out loud instead.');
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Rank your friends', text: `Join my game with code ${room.code}`, url: link });
      } catch {
        // Closing the share sheet isn't an error.
      }
    } else copy(link, 'Link copied');
  };
  const run = async (action: Parameters<typeof act>[0]) => {
    setError('');
    setBusy(true);
    try {
      await act(action);
    } catch (e) {
      setError((e as ActionError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page">
      <div className="center">
        <h1 ref={heading} tabIndex={-1} className="label">Room code</h1>
        <p className="code" aria-label={room.code.split('').join(' ')} translate="no" data-spotlight="left">{room.code}</p>
      </div>
      <div className="tools">
        <button type="button" className="tool" onClick={share}>Share link</button>
        <button type="button" className="tool" onClick={() => copy(room.code, 'Code copied')}>Copy code</button>
        <button type="button" className="tool" onClick={() => setQrOpen(true)}>QR code</button>
      </div>
      <p className="sr-only" role="status">{message}</p>
      {message && <p className="chip fade-in" aria-hidden="true">{message}</p>}

      <section aria-labelledby="players-heading" className="field" style={{ gap: 'var(--space-3)' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 id="players-heading" className="display h2">{present.length} of {room.settings.maxPlayers} players</h2>
          <span className="chip">{ready} ready</span>
        </div>
        <ul className="people">
          {present.map((p) => (
            <ViewTransition key={p.id} enter="join" exit="join" update="reorder">
              <li>
                <PersonTile
                  name={p.name}
                  avatar={p.avatar}
                  state={!p.connected ? 'Away' : p.isHost ? 'Host' : p.ready ? 'Ready' : 'Not ready'}
                  tick={p.ready}
                  away={!p.connected}
                  isMe={p.id === room.me}
                  onSelect={me.isHost && p.id !== me.id ? () => setRemoving(p.id) : undefined}
                />
              </li>
            </ViewTransition>
          ))}
          {present.length < room.settings.maxPlayers && <li aria-hidden="true" className="person"><span className="seat" /></li>}
        </ul>
      </section>

      <div className="bottom">
        <div className="panel row small">
          <p className="grow">{summary(room.settings)}{room.customCount ? `, ${room.customCount} of your own` : ''}</p>
          {me.isHost && <button type="button" className="link" onClick={() => setSettingsOpen(true)}>Change<span className="sr-only"> settings</span></button>}
        </div>
        {error && <ErrorText id="lobby-error">{error}</ErrorText>}
        {me.isHost ? (
          <>
            {missing > 0 && <p className="center small" id="start-hint">Waiting for {missing} more {missing === 1 ? 'player' : 'players'}…</p>}
            <button
              type="button"
              className="btn btn-primary"
              aria-disabled={missing > 0 || undefined}
              aria-describedby={missing > 0 ? 'start-hint' : undefined}
              aria-busy={busy || undefined}
              onClick={() => (missing > 0 ? setError(`You need at least ${LIMITS.minPlayers} players to start.`) : run({ type: 'start' }))}
            >
              Start game
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-primary" aria-pressed={me.ready} onClick={() => run({ type: 'ready', ready: !me.ready })}>
              {me.ready ? 'I’m ready ✓' : 'I’m ready'}
            </button>
            <p className="center small">{host.name} starts the game when everyone is in.</p>
          </>
        )}
        <button type="button" className="quiet" style={{ justifySelf: 'center' }} onClick={() => setLeaving(true)}>Leave room</button>
      </div>

      <Dialog open={qrOpen} onClose={() => setQrOpen(false)} title="Scan to join">
        <div className="qr" role="img" aria-label={`QR code for ${link}`} dangerouslySetInnerHTML={{ __html: qr }} />
        <p className="center">Or go to <strong translate="no">{location.host}</strong> and enter <strong translate="no">{room.code}</strong>.</p>
      </Dialog>
      <LeaveDialog open={leaving} onClose={() => setLeaving(false)} />
      <Dialog open={removing !== null} onClose={() => setRemoving(null)} title={`Remove ${room.players.find((p) => p.id === removing)?.name ?? ''}?`}>
        <p>They can join again with the code.</p>
        <div className="split">
          <button type="button" className="btn btn-secondary" onClick={() => setRemoving(null)}>Keep</button>
          <button type="button" className="btn btn-primary" onClick={() => { run({ type: 'removePlayer', playerId: removing! }); setRemoving(null); }}>Remove</button>
        </div>
      </Dialog>
      {me.isHost && <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} room={room} />}
    </main>
  );
}

export function PersonTile({ name, avatar, state, tick, away, isMe, onSelect, size = 74 }: {
  name: string; avatar: string; state: string; tick: boolean; away: boolean; isMe?: boolean; onSelect?: () => void; size?: number;
}) {
  const body = (
    <>
      <span className="badge-wrap"><Avatar avatar={avatar} size={size} />{tick && <b className="tick" aria-hidden="true">✓</b>}</span>
      <span className="person-name">{name}{isMe && <span className="sr-only"> (you)</span>}</span>
      <span className="person-state">{isMe ? `You · ${state}` : state}</span>
    </>
  );
  const cls = `person${away ? ' away' : ''}`;
  return onSelect ? (
    // The visible words stay first in the name, so voice control users can say what they see.
    <button type="button" className={cls} onClick={onSelect}>{body}<span className="sr-only">, remove from room</span></button>
  ) : (
    <span className={cls}>{body}</span>
  );
}

export function LeaveDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Leave this room?">
      <p>You can join again with the code while the room is in the lobby.</p>
      <div className="split">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Stay</button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={async () => {
            onClose();
            await act({ type: 'leave' }).catch(() => {});
            connection.forget(null);
          }}
        >
          Leave
        </button>
      </div>
    </Dialog>
  );
}

function SettingsDialog({ open, onClose, room }: { open: boolean; onClose: () => void; room: RoomView }) {
  const [draft, setDraft] = useState<Settings>(room.settings);
  const [question, setQuestion] = useState('');
  const [error, setError] = useState('');
  const [questionError, setQuestionError] = useState('');
  const qid = useId();
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const reset = () => {
    setDraft(room.settings);
    setError('');
    setQuestionError('');
  };

  const save = async () => {
    try {
      await act({ type: 'settings', settings: draft });
      onClose();
    } catch (e) {
      setError((e as ActionError).message);
    }
  };
  const add = async () => {
    const text = question.trim();
    if (!text) return setQuestionError('Type a question first.');
    try {
      await act({ type: 'addQuestion', text: /[?!.]$/.test(text) ? text : `${text}?` });
      setQuestion('');
      setQuestionError('');
    } catch (e) {
      setQuestionError((e as ActionError).message);
    }
  };
  const radios = <K extends 'rounds' | 'seconds'>(key: K, values: readonly Settings[K][], unit: string) => (
    <div className="options">
      {values.map((v) => (
        <label key={String(v)} className="option">
          <input type="radio" name={key} checked={draft[key] === v} onChange={() => set(key, v)} />
          <span>{v}<span className="sr-only"> {unit}</span></span>
        </label>
      ))}
    </div>
  );

  return (
    <Dialog open={open} onClose={() => { reset(); onClose(); }} title="Game settings">
      <fieldset><legend>Rounds</legend>{radios('rounds', LIMITS.rounds, 'rounds')}</fieldset>
      <fieldset><legend>Seconds per question</legend>{radios('seconds', LIMITS.seconds, 'seconds')}</fieldset>
      <div className="field">
        <label htmlFor="max-players" style={{ fontWeight: 800 }}>Most players</label>
        <select id="max-players" className="input" style={{ width: '7rem' }} value={draft.maxPlayers} onChange={(e) => set('maxPlayers', Number(e.target.value))}>
          {Array.from({ length: LIMITS.maxPlayers - LIMITS.minPlayers + 1 }, (_, i) => i + LIMITS.minPlayers).map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </div>
      <fieldset>
        <legend>Questions for</legend>
        <div className="options">
          {LEVELS.map((l) => (
            <label key={l} className="option">
              <input type="radio" name="level" checked={draft.level === l} onChange={() => set('level', l)} />
              <span style={{ textAlign: 'center' }}>{LEVEL_TEXT[l][0]}<small style={{ fontWeight: 600 }}>{LEVEL_TEXT[l][1]}</small></span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Categories</legend>
        <div className="options">
          {CATEGORIES.map((c) => (
            <label key={c.id} className="option">
              <input
                type="checkbox"
                checked={draft.categories.includes(c.id)}
                onChange={(e) => set('categories', e.target.checked ? [...draft.categories, c.id] : draft.categories.filter((x) => x !== c.id))}
              />
              <span>{c.name}</span>
            </label>
          ))}
        </div>
        <div className="row" style={{ marginTop: 'var(--space-2)' }}>
          <button type="button" className="link" onClick={() => set('categories', CATEGORIES.map((c) => c.id))}>Select all</button>
          <button type="button" className="link" onClick={() => set('categories', [])}>Clear</button>
        </div>
      </fieldset>
      <fieldset>
        <legend>Rules</legend>
        <label className="switch"><input type="checkbox" checked={draft.revealAnswers} onChange={(e) => set('revealAnswers', e.target.checked)} />Show everyone’s rankings after each round</label>
        <label className="switch"><input type="checkbox" checked={draft.pickQuestions} onChange={(e) => set('pickQuestions', e.target.checked)} />Players take turns picking the question</label>
      </fieldset>
      <section className="field" aria-labelledby={`${qid}-h`}>
        <h3 id={`${qid}-h`} style={{ fontWeight: 800, fontSize: '1.1rem' }}>Your own questions</h3>
        {room.customQuestions.length > 0 && (
          <ul className="field">
            {room.customQuestions.map((q) => (
              <li key={q.id} className="row slab">
                <span className="grow">{q.text}</span>
                <button type="button" className="tool" aria-label={`Remove “${q.text}”`} onClick={() => act({ type: 'removeQuestion', questionId: q.id })}>×</button>
              </li>
            ))}
          </ul>
        )}
        <label htmlFor={qid} className="label">Start with “Who…” so everyone can be ranked</label>
        <div className="row">
          <input
            id={qid}
            className="input grow"
            name="custom-question"
            autoComplete="off"
            maxLength={LIMITS.questionLength}
            placeholder="Who would…"
            value={question}
            enterKeyHint="done"
            aria-invalid={!!questionError || undefined}
            aria-describedby={questionError ? `${qid}-e` : undefined}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
          />
          <button type="button" className="tool" onClick={add}>Add</button>
        </div>
        {questionError && <ErrorText id={`${qid}-e`}>{questionError}</ErrorText>}
      </section>
      {error && <ErrorText id="settings-error">{error}</ErrorText>}
      <button type="button" className="btn btn-primary" onClick={save}>Save settings</button>
    </Dialog>
  );
}
