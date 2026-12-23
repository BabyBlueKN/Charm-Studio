/** The search for the nearest wall stops early; it must find exactly what a look at every wall finds. */
import { afterEach, expect, it, vi } from 'vitest';
import { cookieShape, boundaryGrid, silhouetteCutter, type Region } from '../src/index';
import { defaultCutterSettings } from '@charm-studio/document';

type Grid = ReturnType<typeof boundaryGrid>;
type P = [number, number];

/** The distance to every segment, in the arithmetic the index uses. */
function everyWall(this: unknown, q: P, self: number, maxR: number): number {
  const { segs, owner } = this as { segs: [P, P][]; owner: number[] };
  let best = maxR;
  segs.forEach(([p, r], i) => {
    if (owner[i] === self) return;
    const dx = r[0] - p[0], dy = r[1] - p[1], l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((q[0] - p[0]) * dx + (q[1] - p[1]) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(q[0] - (p[0] + dx * t), q[1] - (p[1] + dy * t)));
  });
  return best;
}
/** Repeatable numbers from 0 to 1. */
const numbers = (seed: number) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
const wavy = (cx: number, cy: number, r: number, n: number): Region => ({
  outer: Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n, d = r * (1 + 0.25 * Math.sin(5 * a)); return [cx + d * Math.cos(a), cy + d * Math.sin(a)] as P; }),
  holes: [],
});

afterEach(() => vi.restoreAllMocks());

it('nearest wall: the same number as a look at every wall', () => {
  const regions = [wavy(0, 0, 20, 300), wavy(33, 4, 9, 40), wavy(-5, 38, 12, 7)];
  const next = numbers(7);
  for (const cell of [0.5, 1, 2, 3.7]) {
    const grid = boundaryGrid(regions, cell);
    const points: P[] = Array.from({ length: 400 }, () => [next() * 90 - 40, next() * 90 - 30]);
    // On a wall, on its corners, on the lines between cells, and far from everything.
    points.push(...regions[0]!.outer.slice(0, 20), [0, 0], [cell, cell], [-cell, 3 * cell], [2 * cell, 0.3], [500, -500]);
    for (const q of points) for (const reach of [0.4, 2, 6, 25]) for (const self of [-1, 0]) {
      expect(grid.nearestOther(q, self, reach)).toBe(everyWall.call(grid, q, self, reach));
    }
  }
});

it('a cutter is the same, face for face, as one made with a look at every wall', () => {
  const outlines: [string, Region[]][] = [['star', cookieShape('star', 60, 58)], ['wavy', [wavy(0, 0, 28, 240)]]];
  const settings = defaultCutterSettings();
  for (const [name, outline] of outlines) for (const change of [{}, { heightMm: 22 }, { clearanceMm: 1 }, { baseWallMm: 3, cuttingEdgeMm: 0.8 }, { lipExtensionMm: 6 }]) {
    const made = silhouetteCutter(outline, { ...settings, ...change });
    const spy = vi.spyOn(Object.getPrototypeOf(boundaryGrid([])) as Grid, 'nearestOther').mockImplementation(everyWall);
    const slow = silhouetteCutter(outline, { ...settings, ...change });
    expect(spy, name).toHaveBeenCalled();
    spy.mockRestore();
    expect(made, name).toEqual(slow);
  }
});

it('a point that is no number ends the search at once', () => {
  const grid = boundaryGrid([wavy(0, 0, 20, 30)], 1);
  for (const q of [[NaN, 0], [0, Infinity]] as P[]) expect(grid.nearestOther(q, -1, 6)).toBe(6);
  expect(grid.nearestOther([0, 0], -1, Infinity)).toBe(Infinity);
});
