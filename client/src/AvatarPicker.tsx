import { startTransition, useDeferredValue, useEffect, useId, useOptimistic, useState, ViewTransition } from 'react';
import { AVATAR_CATEGORIES, avatarCategory, avatarsIn, CHARACTERS, randomClassic, type AvatarCategory } from '../../shared/avatars.ts';
import { AVATAR } from '../../shared/protocol.ts';
import { Avatar, AVATAR_COLOR_NAMES, AVATAR_COLORS, describeAvatar, FACE_NAMES, HAT_NAMES, parseAvatar, SHAPE_NAMES } from './Avatar.tsx';
import { ActionError } from './net.ts';
import { buzz, Dialog, ErrorText } from './ui.tsx';

const random = (n: number) => Math.floor(Math.random() * n);

/**
 * Choose a look. One category shows at a time, so the grid stays small enough to scan.
 * `taken` maps the looks other players in the room already have to their names.
 */
export function AvatarPicker({ open, onClose, avatar: saved, onChange, taken = new Map() }: {
  open: boolean;
  onClose: () => void;
  avatar: string;
  onChange: (avatar: string) => void | Promise<void>;
  taken?: ReadonlyMap<string, string>;
}) {
  const id = useId();
  // Shown at once while the room saves it; falls back if the save fails.
  const [avatar, setShown] = useOptimistic(saved);
  const [category, setCategory] = useState<AvatarCategory>(() => avatarCategory(saved));
  // The tabs answer at once; the grid follows a moment later, which runs its fade.
  const shownCategory = useDeferredValue(category);
  const [error, setError] = useState('');
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (open) {
      setCategory(avatarCategory(saved));
      setError('');
    }
    // Only when the dialog opens: switching tabs must not jump back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const choose = (next: string) => {
    if (next === avatar) return;
    setError('');
    buzz();
    // A transition, so the preview swaps with its pop instead of jumping.
    startTransition(async () => {
      setShown(next);
      try {
        await onChange(next);
        setSaid(`${describeAvatar(next)} selected`);
      } catch (e) {
        setError(e instanceof ActionError ? e.message : 'That look couldn’t be saved. Try again.');
      }
    });
  };
  const surprise = () => {
    const free = (a: string | undefined): a is string => !!a && a !== avatar && !taken.has(a);
    const characters = CHARACTERS.map((c) => `c-${c[0]}`).filter(free);
    // Mostly a character, sometimes a built look, never one that's taken.
    let next = random(5) === 0 ? randomClassic(random) : characters[random(characters.length)];
    for (let i = 0; i < 20 && !free(next); i++) next = randomClassic(random);
    if (!free(next)) return;
    setCategory(avatarCategory(next));
    choose(next);
  };

  return (
    <Dialog open={open} onClose={onClose} title="Your look">
      <div className="look-head">
        <ViewTransition key={avatar} enter="pick" exit="pick-out" default="none">
          <div className="look-preview"><Avatar avatar={avatar} size={104} /></div>
        </ViewTransition>
        <div className="field">
          <p className="display h3">{describeAvatar(avatar)}</p>
          <button type="button" className="quiet" onClick={surprise}>Surprise me</button>
        </div>
      </div>
      <p className="sr-only" role="status">{said}</p>
      {error && <ErrorText id={`${id}-e`}>{error}</ErrorText>}

      <fieldset>
        <legend className="sr-only">Category</legend>
        <div className="tabs">
          {AVATAR_CATEGORIES.map((c) => (
            <label key={c.id} className="option">
              <input type="radio" name={`${id}-cat`} checked={category === c.id} onChange={() => setCategory(c.id)} />
              <span>{c.name}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <ViewTransition key={shownCategory} enter="fade" exit="none" default="none">
        <div>
          {shownCategory === 'classic' ? (
            <Builder avatar={avatar} onChange={choose} taken={taken} />
          ) : (
            <fieldset>
              <legend className="sr-only">{AVATAR_CATEGORIES.find((c) => c.id === shownCategory)!.name}</legend>
              <div className="pick-grid">
                {avatarsIn(shownCategory).map((a) => {
                  const owner = taken.get(a);
                  return (
                    <label key={a} className={`pick${owner ? ' taken' : ''}`}>
                      <input
                        type="radio"
                        name={`${id}-look`}
                        checked={avatar === a}
                        disabled={!!owner}
                        aria-describedby={owner ? `${id}-${a}` : undefined}
                        onChange={() => choose(a)}
                      />
                      <span className="pick-face">
                        <Avatar avatar={a} size={52} />
                        {avatar === a && <b className="tick" aria-hidden="true">✓</b>}
                      </span>
                      <span className="pick-name">{describeAvatar(a)}</span>
                      {owner && <span id={`${id}-${a}`} className="pick-owner">{owner}</span>}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
        </div>
      </ViewTransition>
      <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
    </Dialog>
  );
}

/** The original build-your-own look, unchanged: shape, colour, face and hat. */
function Builder({ avatar, onChange, taken }: { avatar: string; onChange: (a: string) => void; taken: ReadonlyMap<string, string> }) {
  const id = useId();
  const built = avatarCategory(avatar) === 'classic';
  const a = built ? parseAvatar(avatar) : { shape: 0, color: 0, face: 0, hat: 0 };
  const rows: { part: keyof typeof a; legend: string; count: number; names: string[] }[] = [
    { part: 'shape', legend: 'Shape', count: AVATAR.shapes, names: SHAPE_NAMES },
    { part: 'color', legend: 'Colour', count: AVATAR.colors, names: AVATAR_COLOR_NAMES },
    { part: 'face', legend: 'Face', count: AVATAR.faces, names: FACE_NAMES },
    { part: 'hat', legend: 'Hat', count: AVATAR.hats, names: HAT_NAMES },
  ];
  const with_ = (part: keyof typeof a, i: number) => Object.values({ ...a, [part]: i }).join('-');
  return (
    <div className="field" style={{ gap: 'var(--space-4)' }}>
      {!built && <p className="small">Build a look from parts. Pick anything below to start.</p>}
      {rows.map(({ part, legend, count, names }) => (
        <fieldset key={part}>
          <legend>{legend}</legend>
          <div className="swatches">
            {Array.from({ length: count }, (_, i) => {
              const preview = with_(part, i);
              const by = taken.get(preview);
              return (
                <label key={i} className={`swatch${by ? ' taken' : ''}`}>
                  <input type="radio" name={`${id}-${part}`} checked={built && a[part] === i} disabled={!!by} onChange={() => onChange(preview)} />
                  <span>
                    {part === 'color' ? (
                      <i style={{ width: '1.9rem', height: '1.9rem', borderRadius: '50%', background: AVATAR_COLORS[i] }} />
                    ) : (
                      <Avatar avatar={preview} size={38} />
                    )}
                    <span className="sr-only">{names[i]}{by ? `, taken by ${by}` : ''}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
