import { CHARACTER } from '../../shared/avatars.ts';
import { CHARACTER_ART } from './characters.tsx';

/** The player icons, exactly as approved in the design preview. */
export const AVATAR_COLORS = ['#FFD400', '#3DBE4B', '#F05050', '#8FD3FF', '#FF9F40', '#C9A7FF', '#FFFFFF', '#FF8CC6'];
export const AVATAR_COLOR_NAMES = ['yellow', 'green', 'coral', 'sky blue', 'orange', 'lilac', 'white', 'pink'];
export const SHAPES = [
  <circle cx="32" cy="34" r="24" />,
  <rect x="9" y="11" width="46" height="46" rx="9" />,
  <path d="M32 7 57 34 32 61 7 34Z" strokeLinejoin="round" />,
  <path d="M18 11h28l12 23-12 23H18L6 34Z" />,
  <path d="M32 9c6-6 15 0 14 7 8 0 13 9 7 15 6 6 1 15-7 15 1 8-8 13-14 7-6 6-15 1-14-7-8 0-13-9-7-15-6-6-1-15 7-15-1-7 8-13 14-7Z" />,
  <path d="M8 58V32a24 24 0 0 1 48 0v26l-8-6-8 6-8-6-8 6-8-6Z" />,
];
export const SHAPE_NAMES = ['round', 'square', 'diamond', 'hexagon', 'flower', 'ghost'];
const line = { stroke: '#001F5F', strokeWidth: 3.4, fill: 'none', strokeLinecap: 'round' } as const;
export const FACES = [
  <><circle cx="24" cy="31" r="3.4" /><circle cx="40" cy="31" r="3.4" /><path d="M23 40q9 9 18 0" {...line} /></>,
  <><path d="M20 32q4-6 8 0M36 32q4-6 8 0" {...line} /><path d="M23 39h18q-2 11-9 11t-9-11Z" /></>,
  <><circle cx="24" cy="31" r="3.4" /><path d="M36 31h8M25 42q8 4 14-3" {...line} /></>,
  <><path d="M17 27h13v8H17zM34 27h13v8H34zM30 29h4M26 43h12" {...line} fill="#001F5F" /></>,
  <><circle cx="24" cy="30" r="3.4" /><circle cx="40" cy="30" r="3.4" /><circle cx="32" cy="43" r="5" /></>,
  <><circle cx="24" cy="30" r="3.4" /><circle cx="40" cy="30" r="3.4" /><path d="M24 41h16" {...line} /><path d="M32 41h7v5a3.5 3.5 0 0 1-7 0Z" fill="#C00000" /></>,
];
export const FACE_NAMES = ['smiling', 'laughing', 'winking', 'cool', 'surprised', 'cheeky'];
const HATS = [
  null,
  <><path d="M32-9 43 13H21Z" fill="#C00000" /><circle cx="32" cy="-9" r="4" fill="#fff" /></>,
  <path d="M19 13 17-3l9 7 6-10 6 10 9-7-2 16Z" fill="#FFD400" stroke="#001F5F" strokeWidth="2" />,
];
export const HAT_NAMES = ['no hat', 'party hat', 'crown'];

export function parseAvatar(avatar: string) {
  const [shape = 0, color = 0, face = 0, hat = 0] = avatar.split('-').map(Number);
  return { shape, color, face, hat };
}

export function describeAvatar(avatar: string) {
  const character = CHARACTER.get(avatar.slice(2));
  if (avatar.startsWith('c-') && character) return character.name;
  const a = parseAvatar(avatar);
  return `${AVATAR_COLOR_NAMES[a.color]} ${SHAPE_NAMES[a.shape]}, ${FACE_NAMES[a.face]}${a.hat ? `, ${HAT_NAMES[a.hat]}` : ''}`;
}

/** Decorative by default: the player's name always sits next to it. */
export function Avatar({ avatar, size = 44, label }: { avatar: string; size?: number; label?: string }) {
  const character = avatar.startsWith('c-') ? CHARACTER_ART[avatar.slice(2) as keyof typeof CHARACTER_ART] : undefined;
  const a = parseAvatar(avatar);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 -4 64 68"
      overflow="visible"
      className="avatar"
      data-avatar={avatar}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {character ?? (
        <>
          <g fill={AVATAR_COLORS[a.color]}>{SHAPES[a.shape]}</g>
          <g fill="#001F5F">{FACES[a.face]}</g>
          {HATS[a.hat]}
        </>
      )}
    </svg>
  );
}

/** The silhouette alone, for the stage and the winner's spotlight. */
export function Silhouette({ shape, fill }: { shape: number; fill: string }) {
  return <g fill={fill}>{SHAPES[shape]}</g>;
}
