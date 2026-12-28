import { AVATAR } from './protocol.ts';

/**
 * The avatar catalogue, shared so the server can check what a phone sends.
 * Two kinds of avatar string:
 * - "s-c-f-h": the original build-your-own look (shape, colour, face, hat). Unchanged.
 * - "c-<id>": one of the illustrated characters below. Drawings live in client/src/characters.tsx.
 */
export const AVATAR_CATEGORIES = [
  { id: 'animals', name: 'Animals' },
  { id: 'characters', name: 'Characters' },
  { id: 'fantasy', name: 'Fantasy' },
  { id: 'party', name: 'Party' },
  { id: 'classic', name: 'Build your own' },
] as const;
export type AvatarCategory = (typeof AVATAR_CATEGORIES)[number]['id'];

export const CHARACTERS = [
  ['kangaroo', 'Kangaroo', 'animals'], ['fox', 'Fox', 'animals'], ['panda', 'Panda', 'animals'],
  ['penguin', 'Penguin', 'animals'], ['tiger', 'Tiger', 'animals'], ['lion', 'Lion', 'animals'],
  ['koala', 'Koala', 'animals'], ['owl', 'Owl', 'animals'], ['raccoon', 'Raccoon', 'animals'],
  ['frog', 'Frog', 'animals'], ['capybara', 'Capybara', 'animals'], ['axolotl', 'Axolotl', 'animals'],
  ['cat', 'Cat', 'animals'], ['bunny', 'Bunny', 'animals'],

  ['detective', 'Detective', 'characters'], ['astronaut', 'Astronaut', 'characters'], ['pirate', 'Pirate', 'characters'],
  ['scientist', 'Scientist', 'characters'], ['adventurer', 'Adventurer', 'characters'], ['gamer', 'Gamer', 'characters'],
  ['chef', 'Chef', 'characters'], ['dj', 'DJ', 'characters'], ['superhero', 'Superhero', 'characters'],
  ['wizard', 'Wizard', 'characters'], ['ninja', 'Ninja', 'characters'], ['rockstar', 'Rock star', 'characters'],

  ['dragon', 'Dragon', 'fantasy'], ['alien', 'Alien', 'fantasy'], ['robot', 'Robot', 'fantasy'],
  ['ghost', 'Ghost', 'fantasy'], ['monster', 'Monster', 'fantasy'], ['dinosaur', 'Dinosaur', 'fantasy'],
  ['unicorn', 'Unicorn', 'fantasy'], ['sloth', 'Sloth', 'fantasy'], ['yeti', 'Yeti', 'fantasy'],
  ['vampire', 'Vampire', 'fantasy'],

  ['disco', 'Disco ball', 'party'], ['cupcake', 'Cupcake', 'party'], ['cactus', 'Cactus', 'party'],
  ['pizza', 'Pizza slice', 'party'], ['donut', 'Doughnut', 'party'], ['balloon', 'Balloon', 'party'],
  ['popcorn', 'Popcorn', 'party'], ['avocado', 'Avocado', 'party'],
] as const satisfies readonly (readonly [string, string, Exclude<AvatarCategory, 'classic'>])[];

export type CharacterId = (typeof CHARACTERS)[number][0];
export const CHARACTER = new Map(CHARACTERS.map(([id, name, category]) => [id as string, { id: id as CharacterId, name: name as string, category: category as AvatarCategory }]));

const CLASSIC = /^(\d)-(\d)-(\d)-(\d)$/;

export function isClassic(avatar: string) {
  const m = CLASSIC.exec(avatar);
  if (!m) return false;
  const [s, c, f, h] = m.slice(1).map(Number) as [number, number, number, number];
  return s < AVATAR.shapes && c < AVATAR.colors && f < AVATAR.faces && h < AVATAR.hats;
}

export function isValidAvatar(avatar: string) {
  return isClassic(avatar) || (avatar.startsWith('c-') && CHARACTER.has(avatar.slice(2)));
}

export function avatarCategory(avatar: string): AvatarCategory {
  return isClassic(avatar) ? 'classic' : (CHARACTER.get(avatar.slice(2))?.category ?? 'classic');
}

/** Every avatar in a category, in catalogue order. Build-your-own has too many to list. */
export function avatarsIn(category: Exclude<AvatarCategory, 'classic'>): string[] {
  return CHARACTERS.filter((c) => c[2] === category).map((c) => `c-${c[0]}`);
}

/** Integer in [0, max). */
type Random = (max: number) => number;

export function randomClassic(random: Random) {
  return [random(AVATAR.shapes), random(AVATAR.colors), random(AVATAR.faces), random(AVATAR.hats)].join('-');
}

/** A free avatar like `wanted`: the same category when it can be, any free one otherwise. */
export function freeAvatar(wanted: string, taken: ReadonlySet<string>, random: Random): string {
  if (!taken.has(wanted)) return wanted;
  const category = avatarCategory(wanted);
  if (category === 'classic') {
    for (let i = 0; i < 200; i++) {
      const a = randomClassic(random);
      if (!taken.has(a)) return a;
    }
  } else {
    const same = avatarsIn(category).filter((a) => !taken.has(a));
    if (same.length) return same[random(same.length)]!;
  }
  const any = CHARACTERS.map((c) => `c-${c[0]}`).filter((a) => !taken.has(a));
  return any.length ? any[random(any.length)]! : randomClassic(random);
}
