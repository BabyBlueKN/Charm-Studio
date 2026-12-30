/** What was made fast for models of a million triangles gives what the plain way gives. */
import { beforeAll, describe, expect, it } from 'vitest';
import { crossingDepth, crossings, type Crossing } from '../src/crossings';
import { loadEngine, type Engine } from '../src/engine';
import { SmallestCut } from '../src/minCut';
import { ascending } from '../src/regions';
import { TriTree } from '../src/tree';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

/** The same numbers every time. */
function chance(seed: number): () => number {
  let s = seed;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}

describe('SmallestCut on a large net', () => {
  /** A sheet of places, tied inside along one rim and outside along the other. `alone`: so many more that are joined to nothing, which makes it take the other way. */
  const sheet = (seed: number, alone: number): { mine: Uint8Array; cost: number } => {
    const wide = 200, high = 120, count = wide * high, next = chance(seed), cut = new SmallestCut(count + alone, 2 * count), joins: [number, number, number, number][] = [];
    for (let i = 0; i < count; i++) {
      if (i % wide) { const there = next(), back = next() < 0.2 ? 0 : next(); joins.push([i - 1, i, there, back]); }
      if (i >= wide) { const there = next(), back = next() < 0.2 ? 0 : next(); joins.push([i - wide, i, there, back]); }
    }
    for (const [a, b, there, back] of joins) cut.join(a, b, there, back);
    for (let x = 0; x < wide; x++) { cut.tie(x, 2 * next(), 0); cut.tie(count - 1 - x, 0, 2 * next()); }
    for (let i = 0; i < alone; i++) cut.tie(count + i, 1, 0);
    const mine = cut.run().slice(0, count);
    return { mine, cost: joins.reduce((sum, [a, b, there, back]) => sum + (mine[a] && !mine[b] ? there : mine[b] && !mine[a] ? back : 0), 0) };
  };
  it.each([1, 2, 3])('is cut in the same places both ways, %i', (seed) => {
    const pushed = sheet(seed, 0), grown = sheet(seed, 6000);
    expect(pushed.cost).toBeCloseTo(grown.cost, 6);
    expect(Buffer.compare(pushed.mine, grown.mine)).toBe(0);
    // It is a cut at all: some are in and some are not.
    expect(new Set(pushed.mine).size).toBe(2);
  });
});

describe('crossings', () => {
  /** Each triangle by itself, as it was done before. */
  const plain = (p: Float32Array, x: Uint32Array, only: (t: number) => boolean = () => true, limit = Infinity): Crossing[] => {
    const out: Crossing[] = [], tree = new TriTree(p, x);
    for (let t = 0; t < x.length / 3 && out.length < limit; t++) {
      if (!only(t)) continue;
      const at = (k: number): number[] => [0, 1, 2].map((c) => p[3 * x[3 * t + c]! + k]!);
      tree.query(Math.min(...at(0)), Math.min(...at(1)), Math.min(...at(2)), Math.max(...at(0)), Math.max(...at(1)), Math.max(...at(2)), (u) => {
        if (u === t || (u < t && only(u))) return;
        const depthMm = crossingDepth(p, x, t, u);
        if (depthMm > 0) out.push({ a: t, b: u, depthMm });
      });
    }
    return out;
  };
  it('are the same pairs in the same order, all of them, of some triangles, and up to a limit', () => {
    // Two balls through each other, one mesh.
    const a = engine.Manifold.sphere(10, 64).getMesh(), b = engine.Manifold.sphere(8, 48).translate([7, 1, 0.5]).getMesh(), n = a.vertProperties.length / 3;
    const p = Float32Array.from([...a.vertProperties, ...b.vertProperties]), x = Uint32Array.from([...a.triVerts, ...[...b.triVerts].map((v) => v + n)]);
    const all = plain(p, x);
    expect(all.length).toBeGreaterThan(50);
    expect(crossings(p, x)).toEqual(all);
    for (const only of [(t: number) => t % 3 === 0, (t: number) => t % 40 === 0, (t: number) => t > x.length / 6]) expect(crossings(p, x, only)).toEqual(plain(p, x, only));
    expect(crossings(p, x, undefined, 5)).toEqual(plain(p, x, undefined, 5));
    expect(crossings(p, x, undefined, all.length)).toEqual(all);
  });
});

it('puts numbers in order, equal ones as they came', () => {
  const next = chance(7), numbers = Float64Array.from({ length: 5000 }, (_, i) => (i % 5 ? 20 * next() : Math.floor(4 * next())));
  numbers.set([Infinity, 0, 1e-300, 1e300], 100);
  const plain = Array.from(numbers, (_, i) => i).sort((a, b) => (numbers[a]! < numbers[b]! ? -1 : numbers[a]! > numbers[b]! ? 1 : 0));
  expect([...ascending(numbers)]).toEqual(plain);
});
