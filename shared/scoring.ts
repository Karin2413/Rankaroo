/**
 * Scoring engine. Pure and deterministic: no clock, no randomness, no I/O.
 * The rules and worked examples are in docs/SCORING.md.
 *
 * Everyone ranks the whole group, themselves included. The group's ranking is each person's
 * average position over every submitted list. A player scores POINTS_PER_HIT for every person
 * they put exactly where the group's ranking has them.
 */

/** ranker id -> player ids, most applicable first. Every list holds every participant. */
export type Rankings = ReadonlyMap<string, readonly string[]>;

export interface ConsensusEntry {
  id: string;
  /** Average position over every list that includes this person, 1 = top. Null without votes. */
  averagePlace: number | null;
  /** `averagePlace` rescaled to 0..1, where 1 means everyone put this person first. */
  share: number | null;
  /** Competition ranking (1, 2, 2, 4). Null without votes. */
  place: number | null;
  /** Number of people sharing `place`, so the positions place … place + tied − 1 all count as right. */
  tied: number;
}

export interface Prediction {
  /** Fraction of people put in the right position, 0..1. Null when the round isn't scored. */
  accuracy: number | null;
  /** How many people were put in the right position. */
  hits: number;
  points: number;
  comparison: { id: string; mine: number; group: number | null; hit: boolean }[];
}

export const POINTS_PER_HIT = 100;
/** A round needs at least this many lists; with one, the only voter would set the answer alone. */
export const MIN_SUBMISSIONS = 2;
/** Averages are ratios of small integers; anything closer than this is a genuine tie. */
const EPSILON = 1e-9;

export function consensus(players: readonly string[], rankings: Rankings): ConsensusEntry[] {
  // Sorting fixes the order of floating point additions, so input order can't change results.
  const ids = [...players].sort();
  const n = ids.length;
  const average = new Map<string, number | null>();
  for (const id of ids) {
    let sum = 0;
    let votes = 0;
    for (const voter of [...rankings.keys()].sort()) {
      const position = rankings.get(voter)!.indexOf(id);
      if (position < 0) continue;
      sum += position + 1;
      votes++;
    }
    average.set(id, votes ? sum / votes : null);
  }

  const entries = players.map((id) => {
    const avg = average.get(id)!;
    const better = avg === null ? 0 : ids.filter((o) => (average.get(o) ?? Infinity) < avg - EPSILON).length;
    const tied = avg === null ? 0 : ids.filter((o) => Math.abs((average.get(o) ?? Infinity) - avg) <= EPSILON).length;
    return {
      id,
      averagePlace: avg,
      share: avg === null ? null : n < 2 ? 1 : (n - avg) / (n - 1),
      place: avg === null ? null : better + 1,
      tied,
    };
  });
  // Stable: tied people keep the order they were passed in.
  return entries.sort((a, b) => (a.place ?? Infinity) - (b.place ?? Infinity) || 0);
}

/** Score one player's list against the group's ranking, which includes their own list. */
export function predict(playerId: string, players: readonly string[], rankings: Rankings): Prediction {
  const mine = rankings.get(playerId);
  if (!mine) return { accuracy: null, hits: 0, points: 0, comparison: [] };

  const group = new Map(consensus(players, rankings).map((e) => [e.id, e]));
  const scored = rankings.size >= MIN_SUBMISSIONS;
  const comparison = mine.map((id, i) => {
    const g = group.get(id);
    const position = i + 1;
    // Tied people share a block of positions; any spot inside that block is right.
    const hit = scored && !!g && g.place !== null && position >= g.place && position < g.place + g.tied;
    return { id, mine: position, group: g?.place ?? null, hit };
  });
  const hits = comparison.filter((c) => c.hit).length;
  return {
    accuracy: scored && mine.length ? hits / mine.length : null,
    hits,
    points: hits * POINTS_PER_HIT,
    comparison,
  };
}

/** Shared places for equal totals: 1, 2, 2, 4. */
export function standings<T extends { points: number }>(rows: readonly T[]): (T & { place: number })[] {
  return rows
    .map((row) => ({ ...row, place: 1 + rows.filter((o) => o.points > row.points).length }))
    .sort((a, b) => a.place - b.place);
}
