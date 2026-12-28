import { describe, expect, it } from 'vitest';
import { consensus, predict, standings } from '../shared/scoring.ts';

const R = (o: Record<string, string>) => new Map(Object.entries(o).map(([k, v]) => [k, [...v]]));
const places = (t: string, r: Map<string, string[]>) =>
  Object.fromEntries(consensus([...t], r).map((e) => [e.id, e.place]));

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
const permutations = (s: string): string[] =>
  s.length < 2 ? [s] : [...s].flatMap((c, i) => permutations(s.slice(0, i) + s.slice(i + 1)).map((p) => c + p));

describe('collective ranking', () => {
  // docs/SCORING.md, example 1
  it('ranks everyone when all agree', () => {
    const r = R({ A: 'BCD', B: 'ACD', C: 'ABD', D: 'ABC' });
    const c = consensus([...'ABCD'], r);
    expect(c.map((e) => e.id)).toEqual(['A', 'B', 'C', 'D']);
    expect(c.map((e) => e.averagePlace)).toEqual([1, 2, 3, 4]);
  });

  it('judges a pair only by people outside it', () => {
    // C and D split on A vs B; A and B putting each other last must not matter.
    const c = places('ABCD', R({ A: 'CDB', B: 'CDA', C: 'ABD', D: 'BAC' }));
    expect(c.A).toBe(c.B);
  });

  it('removes the self-exclusion bias that plain average ranks have', () => {
    // Everyone holds the true order A>B>C>D>E. Averaging positions gives B (1.75) credit for
    // the vacancy in A's own list; head-to-head gives exactly 2.
    const r = R({ A: 'BCDE', B: 'ACDE', C: 'ABDE', D: 'ABCE', E: 'ABCD' });
    const naiveB = (1 + 2 + 2 + 2) / 4;
    expect(naiveB).toBe(1.75);
    expect(consensus([...'ABCDE'], r).find((e) => e.id === 'B')!.averagePlace).toBe(2);
  });

  it('gives tied people the same place and skips the next one', () => {
    const r = R({ A: 'BCD', B: 'ACD', C: 'BAD', D: 'ACB' });
    const c = consensus([...'ABCD'], r);
    const sorted = c.map((e) => e.place!);
    expect(sorted[0]).toBe(1);
    const twoWay = places('ABCD', R({ C: 'ABD', D: 'BAC' }));
    expect(twoWay.A).toBe(1);
    expect(twoWay.B).toBe(1);
    expect(Math.min(twoWay.C!, twoWay.D!)).toBe(3);
  });

  it('returns no places without any submissions', () => {
    expect(consensus([...'ABC'], new Map()).every((e) => e.place === null && e.share === null)).toBe(true);
  });

  it('uses the pairs it has when a ranking is incomplete', () => {
    const c = places('ABCD', R({ D: 'AB', C: 'ABD' }));
    expect(c.A).toBe(1);
    expect(c.B).toBe(2);
  });
});

describe('prediction points', () => {
  it('pays 1000 for a perfect read and 0 for the exact reverse', () => {
    const base = { A: 'BCD', B: 'ACD', C: 'ABD', D: 'ABC' };
    expect(predict('D', [...'ABCD'], R(base)).points).toBe(1000);
    expect(predict('D', [...'ABCD'], R({ ...base, D: 'CBA' })).points).toBe(0);
  });

  // docs/SCORING.md, example 2
  it('gives partial points for nearly correct rankings', () => {
    const others = { A: 'BCD', B: 'ACD', C: 'ABD' };
    const near = predict('D', [...'ABCD'], R({ ...others, D: 'BAC' }));
    expect(near.points).toBe(750);
    expect(near.comparison).toEqual([
      { id: 'B', mine: 1, group: 2 },
      { id: 'A', mine: 2, group: 1 },
      { id: 'C', mine: 3, group: 3 },
    ]);
  });

  // docs/SCORING.md, example 3
  it('ignores pairs the group is tied on', () => {
    const r = (d: string) => R({ B: 'ACD', A: 'BCD', D: d });
    expect(predict('D', [...'ABCD'], r('ABC')).points).toBe(1000);
    expect(predict('D', [...'ABCD'], r('BAC')).points).toBe(1000);
  });

  it('is neutral when the whole group is tied', () => {
    // D sees A, B, C each beaten once and winning once.
    const r = R({ A: 'BC', B: 'CA', C: 'AB', D: 'ABC' });
    expect(predict('D', [...'ABCD'], r).points).toBe(500);
  });

  it('pays nothing without a submission or without anyone to compare with', () => {
    const r = R({ A: 'BCD' });
    expect(predict('B', [...'ABCD'], r)).toMatchObject({ accuracy: null, points: 0 });
    expect(predict('A', [...'ABCD'], r)).toMatchObject({ accuracy: null, points: 0 });
  });

  it('works with three players', () => {
    // docs/SCORING.md, example 4: B is preferred over A, and A over C.
    const r = (a: string) => R({ A: a, B: 'AC', C: 'BA' });
    expect(predict('A', [...'ABC'], r('BC')).points).toBe(1000);
    expect(predict('A', [...'ABC'], r('CB')).points).toBe(0);
  });

  it("never lets a player's own submission move the yardstick", () => {
    const others = { A: 'BCDE', B: 'CADE', C: 'EABD', D: 'BECA' };
    const groupPlace = (e: string) =>
      Object.fromEntries(predict('E', [...'ABCDE'], R({ ...others, E: e })).comparison.map((c) => [c.id, c.group]));
    const reference = groupPlace('ABCD');
    for (const p of permutations('ABCD')) expect(groupPlace(p)).toEqual(reference);
  });

  it('averages exactly 500 for random guessing in every room size', () => {
    const rand = rng(7);
    for (const size of [3, 4, 5, 6]) {
      const ids = [...'ABCDEF'].slice(0, size);
      const base = Object.fromEntries(ids.map((id) => [id, shuffle(ids.filter((x) => x !== id), rand).join('')]));
      const mine = ids.slice(1).join('');
      const all = permutations(mine).map((p) => predict('A', ids, R({ ...base, A: p })).accuracy!);
      expect(all.reduce((s, x) => s + x, 0) / all.length).toBeCloseTo(0.5, 10);
    }
  });
});

describe('properties over random games', () => {
  it('stays in range, is order-independent and always offers a perfect answer', () => {
    const rand = rng(42);
    for (let game = 0; game < 300; game++) {
      const ids = [...'ABCDEFGHIJKL'].slice(0, 3 + Math.floor(rand() * 10));
      const entries = ids
        .filter(() => rand() > 0.2) // some players miss the timer
        .map((id) => [id, shuffle(ids.filter((x) => x !== id), rand)] as [string, string[]]);
      const r = new Map(entries);
      const again = new Map(shuffle(entries, rand));
      const byId = (c: ReturnType<typeof consensus>) => Object.fromEntries(c.map((e) => [e.id, e]));
      expect(byId(consensus(shuffle(ids, rand), again))).toEqual(byId(consensus(ids, r)));

      for (const [id] of entries) {
        const p = predict(id, ids, r);
        expect(predict(id, ids, again)).toEqual(p);
        expect(p.points).toBeGreaterThanOrEqual(0);
        expect(p.points).toBeLessThanOrEqual(1000);
        if (entries.length < 2) continue;
        const best = [...p.comparison].sort((a, b) => (a.group ?? 99) - (b.group ?? 99)).map((c) => c.id);
        expect([500, 1000]).toContain(predict(id, ids, new Map([...r, [id, best]])).points);
      }
    }
  });
});

describe('standings', () => {
  it('shares places on equal totals', () => {
    const s = standings([{ points: 5 }, { points: 9 }, { points: 5 }, { points: 1 }]);
    expect(s.map((x) => x.place)).toEqual([1, 2, 2, 4]);
  });
});
