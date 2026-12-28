import { useId, useRef, useState, type FormEvent } from 'react';
import { AVATAR, LIMITS } from '../../../shared/protocol.ts';
import logo from '../assets/rankaroo-stacked.svg';
import { Avatar, AVATAR_COLOR_NAMES, AVATAR_COLORS, FACE_NAMES, HAT_NAMES, parseAvatar, SHAPE_NAMES } from '../Avatar.tsx';
import { act, ActionError, connection, useConnection } from '../net.ts';
import { loadProfile, randomAvatar, saveProfile, type Profile } from '../profile.ts';
import { Dialog, ErrorText, useScreenFocus } from '../ui.tsx';

const codeFromUrl = () => location.pathname.match(/^\/join\/([A-Za-z]{5})\/?$/)?.[1]?.toUpperCase() ?? null;

export function Home() {
  const { notice } = useConnection();
  const [profile, setProfile] = useState<Profile>(loadProfile);
  const [mode, setMode] = useState<'home' | 'join'>(codeFromUrl() ? 'join' : 'home');
  const [code, setCode] = useState(codeFromUrl() ?? '');
  const [error, setError] = useState<{ field: 'name' | 'code' | 'form'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [help, setHelp] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useScreenFocus(heading, mode === 'join' ? 'Join a room' : 'Home');
  const ids = { name: useId(), nameError: useId(), code: useId(), codeError: useId() };

  const update = (p: Profile) => {
    setProfile(p);
    saveProfile(p);
  };

  async function go(kind: 'create' | 'join') {
    if (busy) return;
    const name = profile.name.trim();
    if (!name) {
      setError({ field: 'name', text: 'Enter your name so your friends know who you are.' });
      nameRef.current?.focus();
      return;
    }
    const cleaned = code.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (kind === 'join' && cleaned.length !== 5) {
      setError({ field: 'code', text: 'Enter the 5 letters on the host’s screen.' });
      codeRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await act(kind === 'create' ? { type: 'create', name, avatar: profile.avatar } : { type: 'join', code: cleaned, name, avatar: profile.avatar });
      history.replaceState(null, '', '/');
    } catch (e) {
      const err = e as ActionError;
      const field = err.code === 'NAME_TAKEN' ? 'name' : err.code === 'ROOM_NOT_FOUND' ? 'code' : 'form';
      setError({ field, text: err.message });
      (field === 'name' ? nameRef : field === 'code' ? codeRef : { current: null }).current?.focus();
    } finally {
      setBusy(false);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    go(mode === 'join' ? 'join' : 'create');
  };
  const nameInvalid = error?.field === 'name';

  return (
    <form className="page" onSubmit={submit} noValidate>
      {notice && (
        <p className="notice" role="status">
          {notice}
          <button type="button" className="tool" onClick={() => connection.dismissNotice()} aria-label="Dismiss">×</button>
        </p>
      )}
      {mode === 'join' ? (
        <h1 ref={heading} tabIndex={-1} className="logo logo-small">Join a room</h1>
      ) : (
        <h1 ref={heading} tabIndex={-1} className="brand" data-spotlight="right">
          <img src={logo} alt="Rankaroo" width={645} height={410} />
        </h1>
      )}

      <div className="slab row">
        <Avatar avatar={profile.avatar} size={62} />
        <div className="grow field">
          <label htmlFor={ids.name} className="label">Your name</label>
          <input
            ref={nameRef}
            id={ids.name}
            className="input name-input"
            name="nickname"
            autoComplete="nickname"
            autoCapitalize="words"
            enterKeyHint={mode === 'join' ? 'next' : 'go'}
            spellCheck={false}
            maxLength={LIMITS.nameLength}
            placeholder="Tap to type…"
            value={profile.name}
            aria-invalid={nameInvalid || undefined}
            aria-describedby={nameInvalid ? ids.nameError : undefined}
            onChange={(e) => {
              update({ ...profile, name: e.target.value });
              if (nameInvalid) setError(null);
            }}
          />
        </div>
        <button type="button" className="tool small" onClick={() => setEditing(true)}>Change look</button>
      </div>
      {nameInvalid && <ErrorText id={ids.nameError}>{error.text}</ErrorText>}

      {mode === 'join' && (
        <div className="field">
          <label htmlFor={ids.code} className="label">Room code</label>
          <input
            ref={codeRef}
            id={ids.code}
            className="input input-code"
            name="room-code"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            inputMode="text"
            maxLength={9}
            placeholder="ABCDE"
            value={code}
            aria-invalid={error?.field === 'code' || undefined}
            aria-describedby={error?.field === 'code' ? ids.codeError : undefined}
            data-spotlight="left"
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              if (error?.field === 'code') setError(null);
            }}
          />
          {error?.field === 'code' && <ErrorText id={ids.codeError}>{error.text}</ErrorText>}
        </div>
      )}
      {error?.field === 'form' && <ErrorText id="form-error">{error.text}</ErrorText>}

      <div className="bottom">
        {mode === 'home' ? (
          <>
            <button type="submit" className="btn btn-primary" aria-busy={busy || undefined}>{busy ? 'Creating…' : 'Create a room'}</button>
            <button type="button" className="btn btn-secondary" onClick={() => { setMode('join'); setError(null); }}>Join a room</button>
            <button type="button" className="quiet" style={{ justifySelf: 'center' }} onClick={() => setHelp(true)}>How to play</button>
          </>
        ) : (
          <>
            <button type="submit" className="btn btn-primary" aria-busy={busy || undefined}>{busy ? 'Joining…' : 'Join room'}</button>
            <button type="button" className="quiet" style={{ justifySelf: 'center' }} onClick={() => { setMode('home'); setError(null); history.replaceState(null, '', '/'); }}>Back</button>
          </>
        )}
      </div>

      <AvatarEditor open={editing} avatar={profile.avatar} onClose={() => setEditing(false)} onChange={(avatar) => update({ ...profile, avatar })} />
      <HowToPlay open={help} onClose={() => setHelp(false)} />
    </form>
  );
}

function AvatarEditor({ open, avatar, onClose, onChange }: { open: boolean; avatar: string; onClose: () => void; onChange: (a: string) => void }) {
  const a = parseAvatar(avatar);
  const set = (part: keyof typeof a, value: number) => onChange(Object.values({ ...a, [part]: value }).join('-'));
  const rows: { part: keyof typeof a; legend: string; count: number; names: string[] }[] = [
    { part: 'shape', legend: 'Shape', count: AVATAR.shapes, names: SHAPE_NAMES },
    { part: 'color', legend: 'Colour', count: AVATAR.colors, names: AVATAR_COLOR_NAMES },
    { part: 'face', legend: 'Face', count: AVATAR.faces, names: FACE_NAMES },
    { part: 'hat', legend: 'Hat', count: AVATAR.hats, names: HAT_NAMES },
  ];
  return (
    <Dialog open={open} onClose={onClose} title="Your look">
      <div className="row" style={{ justifyContent: 'center', gap: 'var(--space-5)' }}>
        <Avatar avatar={avatar} size={104} />
        <button type="button" className="quiet" onClick={() => onChange(randomAvatar())}>Surprise me</button>
      </div>
      {rows.map(({ part, legend, count, names }) => (
        <fieldset key={part}>
          <legend>{legend}</legend>
          <div className="swatches">
            {Array.from({ length: count }, (_, i) => {
              const preview = Object.values({ ...a, [part]: i, ...(part === 'color' ? {} : {}) }).join('-');
              return (
                <label key={i} className="swatch">
                  <input type="radio" name={`avatar-${part}`} checked={a[part] === i} onChange={() => set(part, i)} />
                  <span>
                    {part === 'color' ? (
                      <i style={{ width: '1.9rem', height: '1.9rem', borderRadius: '50%', background: AVATAR_COLORS[i] }} />
                    ) : (
                      <Avatar avatar={preview} size={38} />
                    )}
                    <span className="sr-only">{names[i]}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
      <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
    </Dialog>
  );
}

export function HowToPlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="How to play">
      <ol className="steps">
        <li><p>One person creates a room. Everyone else joins on their own phone with the 5-letter code. You need at least 3 players.</p></li>
        <li><p>Each round asks a question, like “Who would survive longest on a deserted island?” Rank everyone in the room, from most to least likely, and that includes yourself. Everyone ranks the same list.</p></li>
        <li><p>When everyone is done, or time runs out, the game works out the group’s ranking from everyone’s average position.</p></li>
        <li><p>You get 100 points for every person you put in exactly the same spot as the group’s ranking. No ranking in time means no points that round.</p></li>
      </ol>
      <button type="button" className="btn btn-primary" onClick={onClose}>Got it</button>
    </Dialog>
  );
}

