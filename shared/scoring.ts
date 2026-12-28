/**
 * Scoring engine. Pure and deterministic: no clock, no randomness, no I/O.
 * The reasoning and worked examples are in docs/SCORING.md.
 */

/** ranker id -> target ids, most applicable first */
export type Rankings = ReadonlyMap<string, readonly string[]>;

export interface ConsensusEntry {
  id: string;
  /** Average share of neutral voters who put this person above someone else: 0..1. Null without votes. */
  share: number | null;
  /** `share` expressed as an average finishing place among all targets, 1 = top. */
  averagePlace: number | null;
  /** Competition ranking (1, 2, 2, 4). Null without votes. */
  place: number | null;
}

export interface Prediction {
  /** 0..1, or null when nobody else submitted. */
  accuracy: number | null;
  points: number;
  comparison: { id: string; mine: number; group: number | null }[];
}

export const MAX_POINTS = 1000;
/** Shares are ratios of small integers; anything closer than this is a genuine tie. */
const EPSILON = 1e-9;

/**
 * Each pair (X, Y) is judged only by voters who ranked both, so X and Y never
 * influence their own head-to-head and both are measured by the same people.
 */
export function consensus(targets: readonly string[], rankings: Rankings): ConsensusEntry[] {
  // Sorting fixes the order of floating point additions, so input order can't change results.
  const ids = [...targets].sort();
  const index = new Map(ids.map((id, i) => [id, i]));
  const n = ids.length;
  const wins = new Int32Array(n * n);

  for (const ranking of rankings.values()) {
    const known = ranking.map((id) => index.get(id)).filter((i): i is number => i !== undefined);
    for (let a = 0; a < known.length; a++) {
      for (let b = a + 1; b < known.length; b++) wins[known[a]! * n + known[b]!]!++;
    }
  }

  const shares = new Map<string, number | null>();
  for (let x = 0; x < n; x++) {
    let sum = 0;
    let judged = 0;
    for (let y = 0; y < n; y++) {
      const won = wins[x * n + y]!;
      const votes = won + wins[y * n + x]!;
      if (x === y || votes === 0) continue;
      sum += won / votes;
      judged++;
    }
    shares.set(ids[x]!, judged ? sum / judged : null);
  }

  const entries = targets.map((id) => {
    const share = shares.get(id)!;
    const better = share === null ? 0 : ids.filter((o) => (shares.get(o) ?? -1) > share + EPSILON).length;
    return {
      id,
      share,
      averagePlace: share === null ? null : 1 + (n - 1) * (1 - share),
      place: share === null ? null : better + 1,
    };
  });
  // Stable: tied people keep the order they were passed in.
  return entries.sort((a, b) => (a.place ?? Infinity) - (b.place ?? Infinity) || 0);
}

/** Score one player's ranking against everyone else's (their own vote is left out). */
export function predict(playerId: string, targets: readonly string[], rankings: Rankings): Prediction {
  const mine = rankings.get(playerId);
  if (!mine) return { accuracy: null, points: 0, comparison: [] };

  const others = new Map([...rankings].filter(([id]) => id !== playerId));
  const group = new Map(consensus(targets, others).map((e) => [e.id, e.share]));

  let earned = 0;
  let available = 0;
  for (let a = 0; a < mine.length; a++) {
    for (let b = a + 1; b < mine.length; b++) {
      const above = group.get(mine[a]!) ?? null;
      const below = group.get(mine[b]!) ?? null;
      if (above === null || below === null) continue;
      const gap = above - below;
      if (Math.abs(gap) <= EPSILON) continue; // the group is tied: no right answer
      available += Math.abs(gap);
      if (gap > 0) earned += gap;
    }
  }

  const accuracy = others.size === 0 ? null : available === 0 ? 0.5 : earned / available;
  const comparison = mine.map((id, i) => {
    const share = group.get(id) ?? null;
    const better = share === null ? 0 : mine.filter((o) => (group.get(o) ?? -1) > share + EPSILON).length;
    return { id, mine: i + 1, group: share === null ? null : better + 1 };
  });
  return { accuracy, points: accuracy === null ? 0 : Math.round(accuracy * MAX_POINTS), comparison };
}

/** Shared places for equal totals: 1, 2, 2, 4. */
export function standings<T extends { points: number }>(rows: readonly T[]): (T & { place: number })[] {
  return rows
    .map((row) => ({ ...row, place: 1 + rows.filter((o) => o.points > row.points).length }))
    .sort((a, b) => a.place - b.place);
}
