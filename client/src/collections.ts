import { useSyncExternalStore } from 'react';
import { LIMITS } from '../../shared/protocol.ts';
import { finishQuestion, questionKey, questionProblem } from '../../shared/questionText.ts';

/**
 * Saved question collections. There are no accounts, so they live on this device only, in the
 * browser's storage. Nothing here is sent anywhere until a player adds a collection to a room.
 */
export interface Collection {
  id: string;
  name: string;
  questions: string[];
  updatedAt: number;
}

const KEY = 'ryf.collections';
export const COLLECTION_LIMITS = { collections: 30, questions: LIMITS.customQuestions, name: 40 } as const;

const listeners = new Set<() => void>();
let cache: Collection[] | null = null;

function read(): Collection[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    cache = (Array.isArray(raw) ? raw : [])
      .filter((c): c is Collection => typeof c?.id === 'string' && typeof c?.name === 'string' && Array.isArray(c?.questions))
      .map((c) => ({ ...c, name: c.name.slice(0, COLLECTION_LIMITS.name), questions: cleanList(c.questions.filter((q): q is string => typeof q === 'string')) }));
  } catch {
    cache = [];
  }
  return cache;
}

function write(next: Collection[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked (private mode): the change still holds for this visit.
  }
  listeners.forEach((l) => l());
}

/** Finished, valid and without duplicates, in the order given. */
export function cleanList(questions: readonly string[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const q of questions) {
    const text = finishQuestion(q);
    const key = questionKey(text);
    if (questionProblem(text) || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out.slice(0, COLLECTION_LIMITS.questions);
}

export const collections = {
  list: read,
  subscribe(l: () => void) {
    listeners.add(l);
    const onStorage = (e: StorageEvent) => e.key === KEY && ((cache = null), l());
    addEventListener('storage', onStorage);
    return () => {
      listeners.delete(l);
      removeEventListener('storage', onStorage);
    };
  },
  create(name: string, questions: string[] = []): Collection {
    const c = { id: crypto.randomUUID(), name: name.trim().slice(0, COLLECTION_LIMITS.name) || 'My questions', questions: cleanList(questions), updatedAt: Date.now() };
    write([c, ...read()].slice(0, COLLECTION_LIMITS.collections));
    return c;
  },
  update(id: string, change: Partial<Pick<Collection, 'name' | 'questions'>>) {
    write(read().map((c) => (c.id === id ? {
      ...c,
      ...(change.name !== undefined ? { name: change.name.trim().slice(0, COLLECTION_LIMITS.name) || c.name } : {}),
      ...(change.questions ? { questions: cleanList(change.questions) } : {}),
      updatedAt: Date.now(),
    } : c)));
  },
  remove(id: string) {
    write(read().filter((c) => c.id !== id));
  },
};

export const useCollections = () => useSyncExternalStore(collections.subscribe, collections.list);
