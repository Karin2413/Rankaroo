import { useId, useRef, useState, type FormEvent } from 'react';
import { LIMITS } from '../../../shared/protocol.ts';
import logo from '../assets/rankaroo-stacked.svg';
import { Avatar, describeAvatar } from '../Avatar.tsx';
import { AvatarPicker } from '../AvatarPicker.tsx';
import { act, ActionError, connection, useConnection } from '../net.ts';
import { loadProfile, saveProfile, type Profile } from '../profile.ts';
import { CollectionsDialog } from './Questions.tsx';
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
  const [library, setLibrary] = useState(false);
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
      const { result } = await act(kind === 'create' ? { type: 'create', name, avatar: profile.avatar } : { type: 'join', code: cleaned, name, avatar: profile.avatar });
      // Someone in the room already had this look, so the room picked a free one.
      if (result?.avatar) {
        saveProfile({ ...profile, avatar: result.avatar });
        sessionStorage.setItem('ryf.lookNote', `${describeAvatar(profile.avatar)} was taken, so you’re ${describeAvatar(result.avatar)}. Change it below.`);
      }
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
            <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
              <button type="button" className="quiet" onClick={() => setHelp(true)}>How to play</button>
              <button type="button" className="quiet" onClick={() => setLibrary(true)}>Your question collections</button>
            </div>
          </>
        ) : (
          <>
            <button type="submit" className="btn btn-primary" aria-busy={busy || undefined}>{busy ? 'Joining…' : 'Join room'}</button>
            <button type="button" className="quiet" style={{ justifySelf: 'center' }} onClick={() => { setMode('home'); setError(null); history.replaceState(null, '', '/'); }}>Back</button>
          </>
        )}
      </div>

      <AvatarPicker open={editing} avatar={profile.avatar} onClose={() => setEditing(false)} onChange={(avatar) => update({ ...profile, avatar })} />
      <CollectionsDialog open={library} onClose={() => setLibrary(false)} />
      <HowToPlay open={help} onClose={() => setHelp(false)} />
    </form>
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
        <li><p>Want your own questions? The host can add them in the lobby, or let everyone send some in to approve first. Save the good ones as a collection for next time.</p></li>
      </ol>
      <button type="button" className="btn btn-primary" onClick={onClose}>Got it</button>
    </Dialog>
  );
}

