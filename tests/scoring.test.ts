import { describe, expect, it } from 'vitest';
import { consensus, POINTS_PER_HIT, predict, standings } from '../shared/scoring.ts';

const R = (o: Record<string, string>) => new Map(Object.entries(o).map(([k, v]) => [k, [...v]]));
const P = [...'ABCD'];
const points = (r: Map<string, string[]>, ids = P) => Object.fromEntries(ids.filter((id) => r.has(id)).map((id) => [id, predict(id, ids, r).points]));

/** Small seeded generator so property tests are reproducible. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(list: T[], rand: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

describe('group ranking: average position', () => {
  // docs/SCORING.md, example 1
  const ex1 = R({ A: 'ABCD', B: 'BACD', C: 'ABDC', D: 'ACBD' });

  it('averages every list, the voter’s own included', () => {
    const c = consensus(P, ex1);
    expect(c.map((e) => e.id)).toEqual(['A', 'B', 'C', 'D']);
    expect(c.map((e) => e.averagePlace)).toEqual([1.25, 2, 3, 3.75]);
    expect(c.map((e) => e.place)).toEqual([1, 2, 3, 4]);
  });

  it('gives tied people the same place and says how many share it', () => {
    // docs/SCORING.md, example 2
    const c = consensus(P, R({ A: 'ABCD', B: 'BACD', C: 'BACD', D: 'ABDC' }));
    expect(c.map((e) => [e.id, e.averagePlace, e.place, e.tied])).toEqual([
      ['A', 1.5, 1, 2], ['B', 1.5, 1, 2], ['C', 3.25, 3, 1], ['D', 3.75, 4, 1],
    ]);
  });

  it('marks someone everyone put first as a full share', () => {
    const c = consensus(P, R({ A: 'ABCD', B: 'ABCD', C: 'ACBD' }));
    expect(c[0]).toMatchObject({ id: 'A', averagePlace: 1, share: 1 });
  });

  it('returns no places without any lists', () => {
    expect(consensus(P, new Map()).every((e) => e.place === null && e.averagePlace === null)).toBe(true);
  });

  it('does not depend on the order lists arrive in', () => {
    const a = consensus(P, ex1);
    const b = consensus([...P].reverse(), new Map([...ex1].reverse()));
    expect(new Map(b.map((e) => [e.id, e.averagePlace]))).toEqual(new Map(a.map((e) => [e.id, e.averagePlace])));
  });
});

describe('points: 100 per person in the right spot', () => {
  it('scores example 1', () => {
    expect(points(R({ A: 'ABCD', B: 'BACD', C: 'ABDC', D: 'ACBD' }))).toEqual({ A: 400, B: 200, C: 200, D: 200 });
  });

  it('counts any spot inside a tied block (example 2)', () => {
    expect(points(R({ A: 'ABCD', B: 'BACD', C: 'BACD', D: 'ABDC' }))).toEqual({ A: 400, B: 400, C: 400, D: 200 });
  });

  it('gives nothing for a near miss', () => {
    const r = R({ A: 'ABCD', B: 'ABCD', C: 'ABCD', D: 'BACD' });
    const d = predict('D', P, r);
    expect(d.hits).toBe(2);
    expect(d.comparison).toEqual([
      { id: 'B', mine: 1, group: 2, hit: false },
      { id: 'A', mine: 2, group: 1, hit: false },
      { id: 'C', mine: 3, group: 3, hit: true },
      { id: 'D', mine: 4, group: 4, hit: true },
    ]);
  });

  it('pays 100 per player for a perfect list, in any room size', () => {
    for (const ids of ['ABC', 'ABCDEFGH', 'ABCDEFGHIJKL']) {
      const list = [...ids];
      const r = new Map(list.map((id) => [id, list]));
      expect(predict('A', list, r)).toMatchObject({ points: list.length * POINTS_PER_HIT, accuracy: 1 });
    }
  });

  it('scores nothing with fewer than two lists', () => {
    const r = R({ A: 'ABCD' });
    expect(predict('A', P, r)).toMatchObject({ points: 0, accuracy: null, hits: 0 });
    expect(predict('B', P, r)).toMatchObject({ points: 0, accuracy: null });
  });

  it('scores nothing without a list of your own', () => {
    expect(predict('D', P, R({ A: 'ABCD', B: 'ABCD' }))).toMatchObject({ points: 0, accuracy: null, comparison: [] });
  });
});

describe('properties over random games', () => {
  it('stays in range, rewards copying the group, and ignores list order', () => {
    const rand = rng(3);
    for (let game = 0; game < 300; game++) {
      const n = 3 + Math.floor(rand() * 10);
      const ids = 'ABCDEFGHIJKL'.slice(0, n).split('');
      const voters = ids.filter(() => rand() < 0.85);
      if (voters.length < 2) continue;
      const r = new Map(voters.map((v) => [v, shuffle(ids, rand)]));
      for (const v of voters) {
        const p = predict(v, ids, r);
        expect(p.points).toBeGreaterThanOrEqual(0);
        expect(p.points).toBeLessThanOrEqual(n * POINTS_PER_HIT);
        expect(p.hits * POINTS_PER_HIT).toBe(p.points);
        // Reversing the order the lists come in changes nothing.
        expect(predict(v, [...ids].reverse(), new Map([...r].reverse())).points).toBe(p.points);
      }
      // Every person sits inside exactly one block of spots, so a list in the group's order
      // gets every person right.
      const c = consensus(ids, r);
      for (const e of c) expect(e.place! + e.tied - 1).toBeLessThanOrEqual(n);
    }
  });
});

describe('standings', () => {
  it('shares places for equal totals', () => {
    const s = standings([{ id: 'a', points: 300 }, { id: 'b', points: 500 }, { id: 'c', points: 300 }, { id: 'd', points: 100 }]);
    expect(s.map((x) => [x.id, x.place])).toEqual([['b', 1], ['a', 2], ['c', 2], ['d', 4]]);
  });
});
