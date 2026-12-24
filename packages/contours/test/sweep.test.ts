/** The quicker sweep against clipper2 itself: every ring, point and order must be the very same. */
import { readFileSync } from 'node:fs';
import { Clipper64, ClipperOffset, ClipType, EndType, FillRule, JoinType, PathType, PolyTree64, type Paths64, type PolyPath64 } from 'clipper2-ts';
import { expect, it } from 'vitest';
import { offset, regionsToPaths } from '../src/clip';
import { clip, work } from '../src/sweep';
import type { Region } from '../src/types';

const text = (n: PolyPath64): string => `${(n.poly ?? []).map((q) => `${q.x},${q.y}`).join(' ')}[${Array.from({ length: n.count }, (_, i) => text(n.child(i))).join('|')}]`;
const random = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

function same(type: ClipType, subject: Paths64, other: Paths64 | null, fill: FillRule, inLine = true): void {
  const old = new Clipper64(), tree = new PolyTree64();
  old.preserveCollinear = inLine;
  old.addPaths(subject, PathType.Subject);
  if (other) old.addPaths(other, PathType.Clip);
  old.execute(type, fill, tree);
  expect(text(clip(type, subject, other, fill, inLine)) === text(tree)).toBe(true);
}

/** Rings that cross themselves and each other; `grid` > 1 puts many points and level edges on the same places. */
function tangle(rnd: () => number, rings: number, points: number, size: number, grid: number): Paths64 {
  return Array.from({ length: rings }, () => {
    const cx = rnd() * size, cy = rnd() * size, r = (0.1 + 0.5 * rnd()) * size;
    return Array.from({ length: 3 + Math.floor(rnd() * points) }, () => ({ x: grid * Math.round((cx + (rnd() - 0.5) * r) / grid), y: grid * Math.round((cy + (rnd() - 0.5) * r) / grid) }));
  });
}

it('gives the very same as the clipper for tangles, also where many edges cross in one point', () => {
  const rnd = random(5);
  for (const [size, grid] of [[1e6, 1], [400, 1], [60, 1], [4000, 200], [2000, 250], [1e5, 1000]] as const)
    for (let k = 0; k < 40; k++) {
      const a = tangle(rnd, 1 + Math.floor(rnd() * 8), 14, size, grid), b = tangle(rnd, 1 + Math.floor(rnd() * 5), 10, size, grid);
      for (const type of [ClipType.Union, ClipType.Difference, ClipType.Intersection, ClipType.Xor])
        for (const fill of [FillRule.NonZero, FillRule.EvenOdd, FillRule.Positive]) same(type, a, b, fill, k % 2 === 0);
    }
});

it('gives the very same for shapes that lie edge on edge', () => {
  // Squares and steps side by side: only level and upright edges, most of them shared.
  const rnd = random(11), cells = (n: number): Paths64 => Array.from({ length: n }, () => {
    const x = 100 * Math.floor(rnd() * 12), y = 100 * Math.floor(rnd() * 12), w = 100 * (1 + Math.floor(rnd() * 4)), h = 100 * (1 + Math.floor(rnd() * 4));
    return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x: x + w / 2, y: y + h }, { x: x + w / 2, y: y + h / 2 }, { x, y: y + h / 2 }];
  });
  for (let k = 0; k < 150; k++) {
    const a = cells(12), b = cells(7);
    same(ClipType.Union, a, b, FillRule.NonZero);
    same(ClipType.Difference, a, b, FillRule.NonZero, k % 2 === 0);
    same(ClipType.Union, a, null, FillRule.EvenOdd);
  }
});

const drawn: Region[] = (JSON.parse(readFileSync(new URL('./outlines-2026-12-24.json', import.meta.url), 'utf8')) as Record<string, string[][]>).goat!.map((g) => {
  const [outer, ...holes] = g.map((r) => {
    let x = 0, y = 0;
    return r.split(' ').map((s): [number, number] => { const [a, b] = s.split(','); return [(x += parseInt(a!, 36)) / 1e4, (y += parseInt(b!, 36)) / 1e4]; });
  });
  return { outer: outer!, holes };
});

it('grows and shrinks a real picture as the clipper does', () => {
  for (const [mm, tol] of [[0.3, 0.01], [-0.25, 0.01], [0.2, 0.0004], [-0.2, 0.002], [1.5, 0.01], [0.001, 0.002], [0.00004, 0.002]] as const) {
    const engine = new ClipperOffset(2, Math.max(1, tol * 1e4)), tree = new PolyTree64();
    engine.addPaths(regionsToPaths(drawn), JoinType.Round, EndType.Polygon);
    engine.execute(mm * 1e4, tree);
    const old: number[][] = [];
    const visit = (n: PolyPath64): void => { for (let i = 0; i < n.count; i++) { old.push((n.child(i).poly ?? []).flatMap((p) => [p.x, p.y])); visit(n.child(i)); } };
    visit(tree);
    const flat = (r: Region['outer']) => r.flatMap(([x, y]) => [Math.round(x * 1e4), Math.round(y * 1e4)]);
    const sorted = (x: number[][]) => x.map(String).sort();
    expect(sorted(offset(drawn, mm, tol).flatMap((g) => [flat(g.outer), ...g.holes.map(flat)]))).toEqual(sorted(old));
  }
  expect(offset(drawn, -100)).toEqual([]);
});

it('counts what it did', () => {
  Object.assign(work, { runs: 0, points: 0, steps: 0, edges: 0 });
  clip(ClipType.Union, [[{ x: 0, y: 0 }, { x: 100, y: 10 }, { x: 50, y: 90 }]], null, FillRule.NonZero);
  expect(work).toEqual({ runs: 1, points: 3, steps: 2, edges: 4 });
});
