import { AVATAR, LIMITS } from '../../shared/protocol.ts';

export interface Profile {
  name: string;
  avatar: string;
}
const KEY = 'ryf.profile';

export function randomAvatar() {
  const pick = (n: number) => Math.floor(Math.random() * n);
  return [pick(AVATAR.shapes), pick(AVATAR.colors), pick(AVATAR.faces), pick(AVATAR.hats)].join('-');
}

export function loadProfile(): Profile {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '');
    if (typeof p.name === 'string' && /^\d-\d-\d-\d$/.test(p.avatar)) {
      const [s, c, f, h] = p.avatar.split('-').map(Number);
      if (s < AVATAR.shapes && c < AVATAR.colors && f < AVATAR.faces && h < AVATAR.hats) return { name: p.name.slice(0, LIMITS.nameLength), avatar: p.avatar };
    }
  } catch {
    // First visit, or storage was cleared.
  }
  return { name: '', avatar: randomAvatar() };
}

export function saveProfile(p: Profile) {
  localStorage.setItem(KEY, JSON.stringify(p));
}
