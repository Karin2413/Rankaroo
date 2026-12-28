import { useId, useMemo, useState, ViewTransition, type ReactNode } from 'react';
import { LIMITS, type CustomQuestionView, type RoomView } from '../../../shared/protocol.ts';
import { finishQuestion, PROBLEM_TEXT, QUESTION_MAX, questionKey, questionProblem } from '../../../shared/questionText.ts';
import { collections, useCollections, type Collection } from '../collections.ts';
import { act, ActionError } from '../net.ts';
import { Dialog, ErrorText } from '../ui.tsx';

/** Exactly how the question will look on everyone's phone, with the same type as the round screen. */
export function QuestionPreview({ text, from }: { text: string; from: string | null }) {
  return (
    <figure className="preview" aria-label="Preview of how the question looks in the game">
      <p className="display preview-question">{text || 'Who would…?'}</p>
      <figcaption className="credit">{from ? `From ${from}` : 'From the group'}</figcaption>
    </figure>
  );
}

interface Line { text: string; problem: string | null }

/** One question per line. Bullets and numbers people paste from notes are dropped. */
function parseList(raw: string, known: ReadonlySet<string>): Line[] {
  const seen = new Set<string>();
  return raw
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, ''))
    .filter((l) => l.trim())
    .map((l, i) => {
      const text = finishQuestion(l);
      const key = questionKey(text);
      const problem = questionProblem(text);
      const why = problem ? PROBLEM_TEXT[problem]
        : known.has(key) ? 'Already in this list'
        : seen.has(key) ? 'Repeated above'
        : i >= LIMITS.questionBatch ? `Only ${LIMITS.questionBatch} at a time`
        : null;
      seen.add(key);
      return { text, problem: why };
    });
}

/**
 * Write one question, or paste a list. Used in a room and in the collection editor.
 * `onAdd` returns an error message, or null when it worked.
 */
export function Composer({ known, author, anonymousChoice, onAdd, addLabel = 'Add' }: {
  known: ReadonlySet<string>;
  author: string;
  anonymousChoice: boolean;
  onAdd: (texts: string[], anonymous: boolean) => Promise<string | null>;
  addLabel?: string;
}) {
  const id = useId();
  const [mode, setMode] = useState<'one' | 'list'>('one');
  const [text, setText] = useState('');
  const [list, setList] = useState('');
  const [anonymous, setAnonymous] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lines = useMemo(() => parseList(list, known), [list, known]);
  const good = lines.filter((l) => !l.problem);
  const one = finishQuestion(text);

  const submit = async () => {
    let texts: string[];
    if (mode === 'one') {
      const problem = questionProblem(text);
      if (problem) return setError(PROBLEM_TEXT[problem]);
      if (known.has(questionKey(one))) return setError('That question is already in this list.');
      texts = [one];
    } else {
      if (!good.length) return setError(lines.length ? 'None of these lines can be added. Fix the ones marked below.' : 'Paste or type your questions, one per line.');
      texts = good.map((l) => l.text);
    }
    setBusy(true);
    const failed = await onAdd(texts, anonymousChoice && anonymous);
    setBusy(false);
    if (failed) return setError(failed);
    setError('');
    if (mode === 'one') setText('');
    else setList('');
  };

  return (
    <div className="field" style={{ gap: 'var(--space-3)' }}>
      <div className="options" role="radiogroup" aria-label="How to add">
        {(['one', 'list'] as const).map((m) => (
          <label key={m} className="option">
            <input type="radio" name={`${id}-mode`} checked={mode === m} onChange={() => { setMode(m); setError(''); }} />
            <span>{m === 'one' ? 'One question' : 'Paste a list'}</span>
          </label>
        ))}
      </div>
      {mode === 'one' ? (
        <div className="field">
          <label htmlFor={`${id}-q`} className="label">Start with “Who…” so everyone can be ranked</label>
          <input
            id={`${id}-q`}
            className="input"
            name="question"
            autoComplete="off"
            enterKeyHint="done"
            maxLength={QUESTION_MAX}
            placeholder="Who is most likely to…"
            value={text}
            aria-invalid={!!error || undefined}
            aria-describedby={error ? `${id}-e` : `${id}-n`}
            onChange={(e) => { setText(e.target.value); if (error) setError(''); }}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), submit())}
          />
          <p id={`${id}-n`} className="small counter num" aria-live="off">{one.length} of {QUESTION_MAX}</p>
        </div>
      ) : (
        <div className="field">
          <label htmlFor={`${id}-l`} className="label">One question per line, up to {LIMITS.questionBatch}</label>
          <textarea
            id={`${id}-l`}
            className="input textarea"
            name="questions"
            rows={5}
            autoComplete="off"
            placeholder={'Who is most likely to forget our anniversary?\nWho would make the best team captain?'}
            value={list}
            aria-invalid={!!error || undefined}
            aria-describedby={error ? `${id}-e` : undefined}
            onChange={(e) => { setList(e.target.value); if (error) setError(''); }}
          />
          {lines.length > 0 && (
            <ul className="lines" aria-label="Lines found">
              {lines.map((l, i) => (
                <li key={i} className={l.problem ? 'line bad' : 'line'}>
                  <span aria-hidden="true">{l.problem ? '×' : '✓'}</span>
                  <span className="grow">{l.text}{l.problem && <small> {l.problem}</small>}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {mode === 'one' && <QuestionPreview text={one} from={anonymousChoice && !anonymous ? author : null} />}
      {anonymousChoice && (
        <label className="switch">
          <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
          Anonymous: don’t show my name
        </label>
      )}
      {error && <ErrorText id={`${id}-e`}>{error}</ErrorText>}
      <button type="button" className="btn btn-secondary" aria-busy={busy || undefined} onClick={submit}>
        {mode === 'one' ? addLabel : `${addLabel} ${good.length || ''} ${good.length === 1 ? 'question' : 'questions'}`.replace(/\s+/g, ' ')}
      </button>
    </div>
  );
}

/** A question in a list, with the actions this player may take. Editing happens in place. */
function QuestionItem({ q, isHost, onSaid }: { q: CustomQuestionView; isHost: boolean; onSaid: (s: string) => void }) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(q.text);
  const [anonymous, setAnonymous] = useState(q.anonymous);
  const [error, setError] = useState('');
  const run = async (action: Parameters<typeof act>[0], said: string) => {
    try {
      await act(action);
      setError('');
      onSaid(said);
      return true;
    } catch (e) {
      setError((e as ActionError).message);
      return false;
    }
  };
  const save = async () => {
    const problem = questionProblem(text);
    if (problem) return setError(PROBLEM_TEXT[problem]);
    const sendsBack = !isHost && q.status === 'approved';
    if (await run({ type: 'editQuestion', questionId: q.id, text: finishQuestion(text), anonymous }, sendsBack ? 'Saved. It goes back to the host for review.' : 'Saved')) setEditing(false);
  };
  const who = q.mine ? (q.anonymous ? 'You, anonymous' : 'You') : q.anonymous ? 'Anonymous' : q.author ?? 'Someone who left';

  if (editing) {
    return (
      <div className="q-item editing">
        <label htmlFor={`${id}-t`} className="sr-only">Edit question</label>
        <input
          id={`${id}-t`}
          className="input"
          autoComplete="off"
          maxLength={QUESTION_MAX}
          value={text}
          autoFocus
          aria-invalid={!!error || undefined}
          aria-describedby={error ? `${id}-e` : undefined}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEditing(false); } }}
        />
        {q.mine && (
          <label className="switch"><input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />Anonymous: don’t show my name</label>
        )}
        {error && <ErrorText id={`${id}-e`}>{error}</ErrorText>}
        <div className="row">
          <button type="button" className="tool grow" onClick={save}>Save</button>
          <button type="button" className="tool grow" onClick={() => { setEditing(false); setText(q.text); setAnonymous(q.anonymous); setError(''); }}>Cancel</button>
        </div>
      </div>
    );
  }
  return (
    <div className="q-item">
      <p className="q-text">{q.text}</p>
      <p className="q-meta small">
        {who}
        {!isHost && <span className={q.status === 'pending' ? 'status wait' : 'status ok'}>{q.status === 'pending' ? 'Waiting for the host' : 'In the game'}</span>}
      </p>
      {error && <ErrorText id={`${id}-e`}>{error}</ErrorText>}
      <div className="q-actions">
        {isHost && q.status === 'pending' && (
          <button type="button" className="tool approve" onClick={() => run({ type: 'approveQuestion', questionId: q.id }, 'Approved')}>
            Approve<span className="sr-only"> “{q.text}”</span>
          </button>
        )}
        <button type="button" className="tool" onClick={() => setEditing(true)}>Edit<span className="sr-only"> “{q.text}”</span></button>
        <button type="button" className="tool" onClick={() => run({ type: 'removeQuestion', questionId: q.id }, 'Removed')}>
          Remove<span className="sr-only"> “{q.text}”</span>
        </button>
      </div>
    </div>
  );
}

function QuestionList({ title, items, isHost, onSaid, action }: {
  title: string; items: CustomQuestionView[]; isHost: boolean; onSaid: (s: string) => void; action?: ReactNode;
}) {
  const id = useId();
  if (!items.length) return null;
  return (
    <section className="field" aria-labelledby={id} style={{ gap: 'var(--space-2)' }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h3 id={id} className="sub">{title} <span className="num">({items.length})</span></h3>
        {action}
      </div>
      <ul className="q-list">
        {items.map((q) => (
          <ViewTransition key={q.id} enter="join" exit="join" update="reorder">
            <li><QuestionItem q={q} isHost={isHost} onSaid={onSaid} /></li>
          </ViewTransition>
        ))}
      </ul>
    </section>
  );
}

export function QuestionsDialog({ open, onClose, room }: { open: boolean; onClose: () => void; room: RoomView }) {
  const me = room.players.find((p) => p.id === room.me)!;
  const isHost = me.isHost;
  const canAdd = isHost || room.settings.playerQuestions;
  const [said, setSaid] = useState('');
  const [library, setLibrary] = useState(false);
  const pending = room.questions.filter((q) => q.status === 'pending');
  const approved = room.questions.filter((q) => q.status === 'approved');
  const known = useMemo(() => new Set(room.questions.map((q) => questionKey(q.text))), [room.questions]);
  const total = room.questionCounts.approved + room.questionCounts.pending;
  const left = Math.min(LIMITS.customQuestions - total, LIMITS.questionsPerPlayer - room.questions.filter((q) => q.mine).length);

  const add = async (texts: string[], anonymous: boolean) => {
    try {
      const { result } = await act({ type: 'addQuestions', texts, anonymous });
      const n = result?.added ?? 0;
      const d = result?.duplicates ?? 0;
      setSaid(`${n === 1 ? 'Added 1 question' : `Added ${n} questions`}${isHost ? '' : ' for the host to review'}.${d ? ` ${d} ${d === 1 ? 'was' : 'were'} already in this game.` : ''}`);
      return null;
    } catch (e) {
      return (e as ActionError).message;
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={isHost ? 'Questions' : 'Your questions'}>
      <p className="small">
        {room.questionCounts.approved} in the game{room.questionCounts.pending ? `, ${room.questionCounts.pending} waiting for review` : ''}.{' '}
        {isHost
          ? room.settings.playerQuestions ? 'Players can send in questions. You approve them before they come up.' : 'Only you can add questions. Turn on “Everyone can add questions” in the settings to let players send them in.'
          : 'Only you and the host can read what you send in.'}
      </p>
      <p className="sr-only" role="status">{said}</p>
      {said && <p className="chip fade-in" aria-hidden="true">{said}</p>}

      {canAdd ? (
        left > 0 ? (
          <Composer known={known} author={me.name} anonymousChoice onAdd={add} />
        ) : (
          <p className="panel small">{total >= LIMITS.customQuestions ? 'This room has the most questions it can hold.' : 'You’ve added the most questions one player can.'} Remove one to add another.</p>
        )
      ) : (
        <p className="panel small">The host hasn’t turned on questions from players.</p>
      )}

      {isHost ? (
        <>
          <QuestionList
            title="Waiting for review" items={pending} isHost onSaid={setSaid}
            action={pending.length > 1 && <button type="button" className="tool" onClick={() => act({ type: 'approveAll' }).then(() => setSaid('All approved'))}>Approve all</button>}
          />
          <QuestionList title="In the game" items={approved} isHost onSaid={setSaid} />
        </>
      ) : (
        <QuestionList title="Sent by you" items={room.questions} isHost={false} onSaid={setSaid} />
      )}

      <div className="row" style={{ flexWrap: 'wrap' }}>
        {canAdd && <button type="button" className="quiet grow" onClick={() => setLibrary(true)}>Saved collections</button>}
        {room.questions.length > 0 && (
          <button
            type="button"
            className="quiet grow"
            onClick={() => {
              const c = collections.create(`Questions from room ${room.code}`, room.questions.map((q) => q.text));
              setSaid(`Saved ${c.questions.length} questions as “${c.name}” on this phone.`);
            }}
          >
            Save these as a collection
          </button>
        )}
      </div>
      <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
      <CollectionsDialog open={library} onClose={() => setLibrary(false)} onUse={canAdd ? (c) => add(c.questions, true).then((e) => { if (!e) setLibrary(false); return e; }) : undefined} useLabel={isHost ? 'Add to this game' : 'Send to the host'} />
    </Dialog>
  );
}

/**
 * Collections saved on this phone. From a room, `onUse` adds one; from the home screen there is
 * no room, so collections can only be made and edited.
 */
export function CollectionsDialog({ open, onClose, onUse, useLabel = 'Add to this game' }: {
  open: boolean; onClose: () => void; onUse?: (c: Collection) => Promise<string | null>; useLabel?: string;
}) {
  const list = useCollections();
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Collection | null>(null);
  const [said, setSaid] = useState('');
  const [error, setError] = useState('');
  const current = list.find((c) => c.id === editing) ?? null;
  const nameId = useId();

  return (
    <Dialog open={open} onClose={() => { setEditing(null); setError(''); onClose(); }} title={current ? 'Edit collection' : 'Saved collections'}>
      <p className="sr-only" role="status">{said}</p>
      {current ? (
        <>
          <div className="field">
            <label htmlFor={nameId} className="label">Name</label>
            <input id={nameId} className="input" autoComplete="off" maxLength={40} defaultValue={current.name} onBlur={(e) => collections.update(current.id, { name: e.target.value })} />
          </div>
          <Composer
            known={new Set(current.questions.map(questionKey))}
            author="you"
            anonymousChoice={false}
            addLabel="Add"
            onAdd={async (texts) => { collections.update(current.id, { questions: [...current.questions, ...texts] }); setSaid(`Added ${texts.length}`); return null; }}
          />
          {current.questions.length > 0 && (
            <ul className="q-list">
              {current.questions.map((q) => (
                <ViewTransition key={q} enter="join" exit="join" update="reorder">
                  <li className="q-item row">
                    <p className="q-text grow">{q}</p>
                    <button type="button" className="tool" onClick={() => { collections.update(current.id, { questions: current.questions.filter((x) => x !== q) }); setSaid('Removed'); }}>
                      Remove<span className="sr-only"> “{q}”</span>
                    </button>
                  </li>
                </ViewTransition>
              ))}
            </ul>
          )}
          <button type="button" className="btn btn-primary" onClick={() => setEditing(null)}>Done</button>
        </>
      ) : (
        <>
          <p className="small">Collections stay on this phone, so you can bring the same questions to another game.</p>
          {list.length === 0 && <p className="panel small">No collections yet. Make one now, or save a room’s questions when you play.</p>}
          <ul className="q-list">
            {list.map((c) => (
              <li key={c.id} className="q-item">
                <p className="q-text">{c.name}</p>
                <p className="q-meta small">{c.questions.length} {c.questions.length === 1 ? 'question' : 'questions'}</p>
                <div className="q-actions">
                  {onUse && c.questions.length > 0 && (
                    <button type="button" className="tool approve" onClick={async () => setError((await onUse(c)) ?? '')}>
                      {useLabel}<span className="sr-only">: {c.name}</span>
                    </button>
                  )}
                  <button type="button" className="tool" onClick={() => setEditing(c.id)}>Edit<span className="sr-only"> {c.name}</span></button>
                  <button type="button" className="tool" onClick={() => setDeleting(c)}>Delete<span className="sr-only"> {c.name}</span></button>
                </div>
              </li>
            ))}
          </ul>
          {error && <ErrorText id="collections-error">{error}</ErrorText>}
          <button type="button" className="btn btn-secondary" onClick={() => setEditing(collections.create('My questions').id)}>New collection</button>
        </>
      )}
      <Dialog open={deleting !== null} onClose={() => setDeleting(null)} title="Delete this collection?">
        <p>“{deleting?.name}” and its {deleting?.questions.length} questions are deleted from this phone. Questions already in a game stay there.</p>
        <div className="split">
          <button type="button" className="btn btn-secondary" onClick={() => setDeleting(null)}>Keep</button>
          <button type="button" className="btn btn-primary" onClick={() => { collections.remove(deleting!.id); setDeleting(null); setSaid('Deleted'); }}>Delete</button>
        </div>
      </Dialog>
    </Dialog>
  );
}
