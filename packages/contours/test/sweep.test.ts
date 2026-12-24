/** The quicker sweep against clipper2 itself: every ring, point and order must be the very same. */
import { readFileSync } from 'node:fs';
import { Clipper64, ClipperOffset, ClipType, EndType, FillRule, JoinType, PathType, PolyTree64, type Paths64, type PolyPath64 } from 'clipper2-ts';
import { expect, it } from 'vitest';
import { bounds, difference, intersection, offset, partIn, rect, regionsToPaths, totalArea } from '../src/clip';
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

it('leaves shapes that lie elsewhere out without changing a digit', () => {
  // Every shape of the picture with its neighbours far and near, turned a little so that nothing lies on the grid.
  const far = drawn.map((g, i) => ({ g, others: drawn.filter((_, k) => k !== i) }));
  let left = 0;
  for (const { g, others } of far) for (const by of [0.4, 1.1]) {
    const grown = offset([g], by), box = bounds(grown)!, near = others.filter((o) => { const b = bounds([o])!; return b.min[0] <= box.max[0] && b.max[0] >= box.min[0] && b.min[1] <= box.max[1] && b.max[1] >= box.min[1]; }), aside = others.filter((o) => !near.includes(o));
    left += aside.length;
    expect(difference(grown, near, aside)).toEqual(difference(grown, others));
    expect(intersection(grown, near, aside)).toEqual(intersection(grown, others));
  }
  expect(left).toBeGreaterThan(10);
});

it('cuts out what lies in a box as the clipper does', () => {
  const whole = bounds(drawn)!, w = whole.max[0] - whole.min[0], h = whole.max[1] - whole.min[1];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    const x = whole.min[0] + (w * i) / 6, y = whole.min[1] + (h * j) / 6, box = { min: [x, y] as [number, number], max: [x + w / 6, y + h / 6] as [number, number] };
    const a = partIn(drawn, box, 0.5), b = intersection(drawn, [rect(x - 0.5, y - 0.5, x + w / 6 + 0.5, y + h / 6 + 0.5)]);
    expect(totalArea(difference(a, offset(b, 0.0005))) + totalArea(difference(b, offset(a, 0.0005)))).toBeLessThan(1e-6);
  }
});

it('counts what it did', () => {
  Object.assign(work, { runs: 0, points: 0, steps: 0, edges: 0 });
  clip(ClipType.Union, [[{ x: 0, y: 0 }, { x: 100, y: 10 }, { x: 50, y: 90 }]], null, FillRule.NonZero);
  expect(work).toEqual({ runs: 1, points: 3, steps: 2, edges: 4 });
});
