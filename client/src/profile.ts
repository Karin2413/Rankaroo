import { CHARACTERS, isValidAvatar } from '../../shared/avatars.ts';
import { LIMITS } from '../../shared/protocol.ts';

export interface Profile {
  name: string;
  avatar: string;
}
const KEY = 'ryf.profile';

/** A first-time player gets a random character. */
export function randomAvatar() {
  return `c-${CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)]![0]}`;
}

export function loadProfile(): Profile {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '');
    if (typeof p.name === 'string' && typeof p.avatar === 'string' && isValidAvatar(p.avatar)) {
      return { name: p.name.slice(0, LIMITS.nameLength), avatar: p.avatar };
    }
  } catch {
    // First visit, or storage was cleared.
  }
  return { name: '', avatar: randomAvatar() };
}

export function saveProfile(p: Profile) {
  localStorage.setItem(KEY, JSON.stringify(p));
}
