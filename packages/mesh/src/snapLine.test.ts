import { describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { SEAM_SIZES, seamSkin, seamThrough } from './seam';
import { edgeMarks, snapLine, snapPlace, withoutSlips } from './snapLine';
import type { Vec3 } from './types';

const S = splitterDefaults.snap, SEAM = { ...SEAM_SIZES, ...splitterDefaults.seam, groove: 0 };
/** A sheet of 60 x 40 mm in squares of half a mm, as high as `high` says, painted as `paint` says by the middle of each triangle. */
function sheet(high: (x: number, y: number) => number, paint: ((x: number, y: number) => number) | null = null, differ?: (a: number, b: number) => number) {
  const W = 120, H = 80, positions = new Float32Array(3 * (W + 1) * (H + 1)), indices = new Uint32Array(6 * W * H), at = (i: number, j: number): number => j * (W + 1) + i;
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) positions.set([i / 2, j / 2, high(i / 2, j / 2)], 3 * at(i, j));
  for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k += 6) indices.set([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1)], k);
  const skin = seamSkin({ positions, indices }, SEAM), own = paint && Uint8Array.from(skin.source, (_, t) => {
    const q = [0, 1, 2].map((c) => 3 * skin.indices[3 * t + c]!), mid = (k: number): number => q.reduce((s, o) => s + skin.positions[o + k]!, 0) / 3;
    return paint(mid(0), mid(1));
  });
  return { skin, marks: edgeMarks(skin, own, differ) };
}
type Sheet = ReturnType<typeof sheet>;
const snap = ({ skin, marks }: Sheet, dots: Vec3[], closed: boolean) => snapLine(skin, marks, dots, closed, S, (i) => seamThrough(skin, [dots[i]!, dots[(i + 1) % dots.length]!], false, SEAM).points);
const flat = (): number => 0;
/** A fold 1 mm to each side of `y` and as deep. */
const fold = (y: number, at: number, deep = 1): number => -deep * Math.max(0, 1 - Math.abs(y - at));

describe('Snap to edges: a line drawn roughly goes to the edge beside it', () => {
  it('goes into a groove, all along it', () => {
    const { points } = snap(sheet((_, y) => fold(y, 20)), [[10, 21.5, 0], [30, 18.6, 0], [50, 21.2, 0]], false);
    for (const [, y] of points) expect(Math.abs(y - 20)).toBeLessThan(0.5);
  });

  it('takes the near groove, not the deeper one further off, and keeps to it', () => {
    // As beside a stripe of a sleeve: before, each dot went to the deepest groove within 3 mm by itself.
    const { points } = snap(sheet((_, y) => fold(y, 20, 0.7) + fold(y, 23.5, 1.4)), [[10, 20.8, 0], [30, 21.2, 0], [50, 20.6, 0]], false);
    for (const [, y] of points) expect(Math.abs(y - 20)).toBeLessThan(0.6);
  });

  it('goes to the border of two colours where the skin is even', () => {
    const { points } = snap(sheet(flat, (_, y) => (y < 20 ? 0 : 1)), [[10, 21.8, 0], [30, 18.5, 0], [50, 21.5, 0]], false);
    for (const [, y] of points) expect(Math.abs(y - 20)).toBeLessThan(0.5);
  });

  it('takes a strong border before a soft one that lies nearer', () => {
    const { points } = snap(sheet(flat, (_, y) => (y < 20 ? 0 : y < 22.5 ? 1 : 2), (a, b) => (Math.min(a, b) === 0 ? 1 : 0.35)), [[10, 21.8, 0], [30, 21.8, 0], [50, 21.8, 0]], false);
    for (const [, y] of points) expect(Math.abs(y - 20)).toBeLessThan(0.6);
  });

  it('stays where it was drawn when there is no edge near', () => {
    const { points, onEdge, at } = snap(sheet((_, y) => fold(y, 35)), [[10, 10, 0], [30, 10, 0], [50, 10, 0]], false);
    expect(onEdge).toBe(0);
    expect(at).toHaveLength(3);
    for (const [, y] of points) expect(Math.abs(y - 10)).toBeLessThan(0.1);
  });

  it('a rough loop round a patch of colour follows its border, a thin patch to its very ends', () => {
    for (const [w, h] of [[24, 16], [30, 4]] as const) {
      const inside = (x: number, y: number): boolean => Math.abs(x - 30) < w / 2 && Math.abs(y - 20) < h / 2, a = w / 2 + 1, b = h / 2 + 1;
      const { points, onEdge } = snap(sheet(flat, (x, y) => (inside(x, y) ? 1 : 0)), [[30 - a, 20 - b, 0], [30, 20 - b - 0.6, 0], [30 + a, 20 - b, 0], [30 + a, 20 + b, 0], [30, 20 + b - 0.4, 0], [30 - a, 20 + b, 0]], true);
      expect(onEdge, `${w} x ${h}`).toBeGreaterThan(0.9);
      expect(Math.max(...points.map((q) => q[0])) - Math.min(...points.map((q) => q[0])), `${w} x ${h}`).toBeGreaterThan(w - 1.5);
      for (const [x, y] of points) expect(Math.abs(Math.max(Math.abs(x - 30) - w / 2, Math.abs(y - 20) - h / 2)), `${w} x ${h}, at ${x.toFixed(1)}, ${y.toFixed(1)}`).toBeLessThan(1);
    }
  });

  it('moves one dot to the edge right beside it, and no other', () => {
    const { skin, marks } = sheet((_, y) => fold(y, 20));
    expect(Math.abs(snapPlace(skin, marks, [30, 21, 0], S.dotMm, S)[1] - 20)).toBeLessThan(0.5);
    expect(snapPlace(skin, marks, [30, 10, 0], S.dotMm, S)).toEqual([30, 10, 0]);
  });
});

describe('Slips of the hand', () => {
  const ring = (n: number, r = 10): Vec3[] => Array.from({ length: n }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n), 0]);
  it('leaves a good loop as it is, dot for dot', () => {
    for (const n of [3, 4, 8, 20]) expect(withoutSlips(ring(n), S.sameMm)).toEqual(ring(n));
    // A thin leaf turns back at both its ends.
    const leaf: Vec3[] = [[0, 0, 0], [5, 1, 0], [10, 1.4, 0], [15, 1, 0], [20, 0, 0], [15, -1, 0], [10, -1.4, 0], [5, -1, 0]];
    expect(withoutSlips(leaf, S.sameMm)).toEqual(leaf);
  });
  it('takes out a dot far out and back again, and one of two at one place', () => {
    const good = ring(10), out = [...good.slice(0, 4), [1, 1, 0] as Vec3, ...good.slice(4)];
    out.splice(4, 1, [-0.5, -0.8, 0]);
    const near = [...ring(12, 10).slice(0, 5), ring(12, 10)[4]!, ...ring(12, 10).slice(5)];
    expect(withoutSlips(near, S.sameMm)).toEqual(ring(12));
    const spike: Vec3[] = [[0, 0, 0], [10, 0, 0], [10.2, 30, 0], [10.4, 0, 0], [20, 0, 0], [20, 10, 0], [0, 10, 0]];
    expect(withoutSlips(spike, S.sameMm)).toEqual(spike.filter((_, i) => i !== 2));
  });
  it('takes out a small loop in the line, not half of a figure of eight', () => {
    const knot: Vec3[] = [[0, 0, 0], [12, 0, 0], [14, 2, 0], [12, 3, 0], [11, -2, 0], [30, 0, 0], [30, 30, 0], [0, 30, 0]], left = withoutSlips(knot, S.sameMm);
    expect(left.length).toBeLessThan(knot.length);
    for (const q of [knot[0]!, knot[5]!, knot[6]!, knot[7]!]) expect(left).toContainEqual(q);
    const eight: Vec3[] = [[0, 0, 0], [10, 10, 0], [20, 10, 0], [20, 0, 0], [10, 0, 0], [0, 10, 0]];
    expect(withoutSlips(eight, S.sameMm)).toEqual(eight);
  });
});
