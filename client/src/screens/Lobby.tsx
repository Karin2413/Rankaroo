import { useMemo, useRef, useState, ViewTransition } from 'react';
import { renderSVG } from 'uqr';
import { CATEGORIES, LEVELS, LIMITS, OWN_SHARES, QUESTION_MODES, type RoomView, type Settings } from '../../../shared/protocol.ts';
import { AvatarPicker } from '../AvatarPicker.tsx';
import { saveProfile, loadProfile } from '../profile.ts';
import { QuestionsDialog } from './Questions.tsx';
import { Avatar } from '../Avatar.tsx';
import { act, ActionError, connection } from '../net.ts';
import { Dialog, ErrorText, useScreenFocus } from '../ui.tsx';

const LEVEL_TEXT: Record<(typeof LEVELS)[number], [string, string]> = {
  family: ['Family', 'Fine for all ages'],
  friends: ['Friends', 'A little cheekier'],
  adults: ['Adults', 'Dating, drinks and nights out'],
};

export const MODE_TEXT: Record<Settings['questionMode'], [string, string]> = {
  standard: ['Standard', 'Rankaroo’s questions only'],
  mix: ['Mix', 'Rankaroo’s and your own'],
  own: ['Own only', 'Only the group’s questions'],
};
export const SHARE_TEXT: Record<Settings['ownShare'], string> = { 25: 'Now and then', 50: 'Half the time', 75: 'Mostly' };

export const summary = (s: Settings) =>
  [
    `${s.rounds} rounds`,
    `${s.seconds} seconds`,
    s.questionMode === 'own' ? 'your own questions only' : `${LEVEL_TEXT[s.level][0].toLowerCase()} questions`,
    s.questionMode === 'mix' ? `your own ${SHARE_TEXT[s.ownShare].toLowerCase()}` : '',
    s.playerQuestions ? 'everyone adds questions' : '',
    s.pickQuestions ? 'players pick' : '',
  ].filter(Boolean).join(', ');

export function Lobby({ room }: { room: RoomView }) {
  const me = room.players.find((p) => p.id === room.me)!;
  const host = room.players.find((p) => p.isHost)!;
  const present = room.players.filter((p) => !p.left);
  const ready = present.filter((p) => p.ready).length;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removeQuestions, setRemoveQuestions] = useState(true);
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  // Set by the home screen when the room had to give you another look.
  const [lookNote, setLookNote] = useState(() => {
    const note = sessionStorage.getItem('ryf.lookNote');
    sessionStorage.removeItem('ryf.lookNote');
    return note;
  });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useScreenFocus(heading, `Room ${room.code}`);
  const link = `${location.origin}/join/${room.code}`;
  const qr = useMemo(() => renderSVG(link, { border: 1, whiteColor: '#ffffff', blackColor: '#001F5F' }), [link]);
  const missing = LIMITS.minPlayers - present.length;
  const ownShort = room.settings.questionMode === 'own' ? room.settings.rounds - room.questionCounts.approved : 0;
  const canAddQuestions = me.isHost || room.settings.playerQuestions;
  const taken = useMemo(() => new Map(present.filter((p) => p.id !== me.id).map((p) => [p.avatar, p.name])), [present, me.id]);
  const changeLook = async (avatar: string) => {
    await act({ type: 'avatar', avatar });
    saveProfile({ ...loadProfile(), avatar });
  };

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
        await navigator.share({ title: 'Rankaroo', text: `Join my game with code ${room.code}`, url: link });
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
      {lookNote && (
        <p className="notice" role="status">
          {lookNote}
          <button type="button" className="tool" onClick={() => setLookNote(null)} aria-label="Dismiss">×</button>
        </p>
      )}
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
                  onSelect={me.isHost && p.id !== me.id ? () => { setRemoving(p.id); setRemoveQuestions(true); } : undefined}
                />
              </li>
            </ViewTransition>
          ))}
          {present.length < room.settings.maxPlayers && <li aria-hidden="true" className="person"><span className="seat" /></li>}
        </ul>
        <button type="button" className="quiet" style={{ justifySelf: 'center' }} onClick={() => setLookOpen(true)}>Change your look</button>
      </section>

      {(canAddQuestions || room.questionCounts.approved + room.questionCounts.pending > 0) && (
        <section className="slab row" aria-labelledby="questions-heading">
          <div className="grow">
            <h2 id="questions-heading" className="sub">Your own questions</h2>
            <p className="small">
              {room.questionCounts.approved} in the game
              {room.questionCounts.pending > 0 && <>, <b>{room.questionCounts.pending} waiting{me.isHost ? ' for you' : ''}</b></>}
              {room.settings.questionMode === 'standard' && room.questionCounts.approved > 0 && '. Not used: questions are set to Standard'}
            </p>
          </div>
          <button type="button" className="tool" onClick={() => setQuestionsOpen(true)}>
            {me.isHost && room.questionCounts.pending ? 'Review' : canAddQuestions ? 'Add' : 'View'}
            <span className="sr-only"> questions</span>
          </button>
        </section>
      )}

      <div className="bottom">
        <div className="panel row small">
          <p className="grow">{summary(room.settings)}</p>
          {me.isHost && <button type="button" className="link" onClick={() => setSettingsOpen(true)}>Change<span className="sr-only"> settings</span></button>}
        </div>
        {error && <ErrorText id="lobby-error">{error}</ErrorText>}
        {me.isHost ? (
          <>
            {missing > 0 && <p className="center small" id="start-hint">Waiting for {missing} more {missing === 1 ? 'player' : 'players'}…</p>}
            {missing <= 0 && ownShort > 0 && (
              <p className="center small" id="start-hint">Add {ownShort} more approved {ownShort === 1 ? 'question' : 'questions'}, or pick fewer rounds.</p>
            )}
            <button
              type="button"
              className="btn btn-primary"
              aria-disabled={missing > 0 || ownShort > 0 || undefined}
              aria-describedby={missing > 0 || ownShort > 0 ? 'start-hint' : undefined}
              aria-busy={busy || undefined}
              onClick={() =>
                missing > 0 ? setError(`You need at least ${LIMITS.minPlayers} players to start.`)
                : ownShort > 0 ? setError(`Own only needs ${room.settings.rounds} approved questions. Add ${ownShort} more, or pick fewer rounds.`)
                : run({ type: 'start' })}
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
        <label className="switch"><input type="checkbox" checked={removeQuestions} onChange={(e) => setRemoveQuestions(e.target.checked)} />Also remove the questions they sent in</label>
        <div className="split">
          <button type="button" className="btn btn-secondary" onClick={() => setRemoving(null)}>Keep</button>
          <button type="button" className="btn btn-primary" onClick={() => { run({ type: 'removePlayer', playerId: removing!, removeQuestions }); setRemoving(null); }}>Remove</button>
        </div>
      </Dialog>
      {me.isHost && <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} room={room} />}
      <QuestionsDialog open={questionsOpen} onClose={() => setQuestionsOpen(false)} room={room} />
      <AvatarPicker open={lookOpen} onClose={() => setLookOpen(false)} avatar={me.avatar} onChange={changeLook} taken={taken} />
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
  const [error, setError] = useState('');
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const reset = () => {
    setDraft(room.settings);
    setError('');
  };

  const save = async () => {
    try {
      await act({ type: 'settings', settings: draft });
      onClose();
    } catch (e) {
      setError((e as ActionError).message);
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
        <legend>Questions</legend>
        <div className="options">
          {QUESTION_MODES.map((m) => (
            <label key={m} className="option">
              <input type="radio" name="question-mode" checked={draft.questionMode === m} onChange={() => set('questionMode', m)} />
              <span style={{ textAlign: 'center' }}>{MODE_TEXT[m][0]}<small style={{ fontWeight: 600 }}>{MODE_TEXT[m][1]}</small></span>
            </label>
          ))}
        </div>
      </fieldset>
      {draft.questionMode === 'mix' && (
        <fieldset>
          <legend>How often your own come up</legend>
          <div className="options">
            {OWN_SHARES.map((v) => (
              <label key={v} className="option">
                <input type="radio" name="own-share" checked={draft.ownShare === v} onChange={() => set('ownShare', v)} />
                <span style={{ textAlign: 'center' }}>{SHARE_TEXT[v]}<small style={{ fontWeight: 600 }}>about {v}% of rounds</small></span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label className="switch">
        <input type="checkbox" checked={draft.playerQuestions} onChange={(e) => set('playerQuestions', e.target.checked)} />
        Everyone can add questions. You approve each one first.
      </label>
      {draft.questionMode !== 'own' && <><fieldset>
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
      </fieldset></>}
      <fieldset>
        <legend>Rules</legend>
        <label className="switch"><input type="checkbox" checked={draft.revealAnswers} onChange={(e) => set('revealAnswers', e.target.checked)} />Show everyone’s rankings after each round</label>
        <label className="switch"><input type="checkbox" checked={draft.pickQuestions} onChange={(e) => set('pickQuestions', e.target.checked)} />Players take turns picking the question</label>
      </fieldset>
      {error && <ErrorText id="settings-error">{error}</ErrorText>}
      <button type="button" className="btn btn-primary" onClick={save}>Save settings</button>
    </Dialog>
  );
}
