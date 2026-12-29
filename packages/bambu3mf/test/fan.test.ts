import { describe, expect, it } from 'vitest';
import { fanDefaults as R } from '@charm-studio/defaults';
import { fanFor, type Fan, type Mesh } from '../src';

const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
/** Boxes, all of their undersides hidden. */
const boxes = (...all: [number[], number[]][]): { positions: number[]; indices: number[]; hidden: number[] } => ({
  positions: all.flatMap(([[x, y, z], [u, v, w]]) => [x, y, z, u, y, z, u, v, z, x, v, z, x, y, w, u, y, w, u, v, w, x, v, w] as number[]),
  indices: all.flatMap((_, b) => quads.flatMap(([a, c, d, e]) => [a!, c!, d!, a!, d!, e!].map((i) => i + 8 * b))),
  hidden: all.flatMap(() => quads.flatMap((_, k) => [Number(k === 0), Number(k === 0)])),
});
/** A plate on a leg: 30 by 24 mm hang 20 mm above the plate. */
const table = boxes([[0, 0, 0], [10, 24, 20]], [[10, 0, 20], [40, 24, 24]]);
const made = (points: number, part = table, more = {}): Fan => { const f = fanFor(part, part.hidden, { points, ...more }, R); if (!f) throw new Error('No fan.'); return f; };
/** Every edge is gone round as often one way as the other; the volume of what it encloses. */
function closed({ positions: p, indices: t }: Mesh): number {
  const edges = new Map<string, number>();
  let v = 0;
  for (let q = 0; q < t.length; q += 3) {
    const at = [t[q]!, t[q + 1]!, t[q + 2]!], [a, b, c] = at.map((i) => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!]) as [number[], number[], number[]];
    at.forEach((i, k) => { const j = at[(k + 1) % 3]!, key = i < j ? `${i} ${j}` : `${j} ${i}`; edges.set(key, (edges.get(key) ?? 0) + (i < j ? 1 : -1)); });
    v += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
  }
  expect([...edges.values()].every((n) => n === 0)).toBe(true);
  return v;
}

describe('the support that is to let go', () => {
  it('is closed walls that stand on the plate and stop one empty layer below the part', () => {
    const f = made(0), p = f.mesh.positions;
    expect(closed(f.mesh)).toBeCloseTo(f.mm3, 1);
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!];
      low = Math.min(low, z);
      if (x > 10 && x < 40 && y > 0 && y < 24) high = Math.max(high, z);
      // Clear of the leg.
      expect(x <= 10 - R.besideMm && x > 0 && y > 0 && y < 24).toBe(false);
    }
    expect(low).toBeCloseTo(0);
    expect(high).toBeCloseTo(20 - R.gapMm);
  });
  it('holds all that hangs, with little plastic and a tab beside the part', () => {
    const f = made(0);
    expect(f.heldMm2).toBeGreaterThan(0.95 * f.hangMm2);
    // A tenth of the room below the part would be 1440 mm³.
    expect(f.mm3).toBeLessThan(800);
    expect(f.tabs).toBeGreaterThan(0);
    expect(f.points).toEqual([]);
  });
  it('crosses the empty layer only at a few points in one row', () => {
    const f = made(4);
    expect(f.points).toHaveLength(4);
    const a = (f.pullDeg * Math.PI) / 180, across = f.points.map(([x, y]) => y * Math.cos(a) - x * Math.sin(a));
    expect(Math.max(...across) - Math.min(...across)).toBeLessThan(1e-6);
    for (const q of f.points) expect(q[2]).toBeCloseTo(20);
  });
  it('makes a larger gap when asked, and goes the way it is told', () => {
    const f = made(0, table, { gapMm: 0.4, pullDeg: 0 }), p = f.mesh.positions;
    let high = 0;
    for (let i = 0; i < p.length; i += 3) if (p[i]! > 10 && p[i]! < 40 && p[i + 1]! > 0 && p[i + 1]! < 24) high = Math.max(high, p[i + 2]!);
    expect(high).toBeCloseTo(19.6);
    expect(f.pullDeg).toBe(0);
  });
  it('is not made for a face that shows, nor where the part itself is in the way below', () => {
    expect(fanFor(table, table.hidden.map(() => 0), { points: 0 }, R)).toBeNull();
    const roofed = boxes([[0, 0, 0], [40, 24, 3]], [[0, 0, 3], [4, 24, 20]], [[0, 0, 20], [40, 24, 24]]);
    expect(fanFor(roofed, roofed.hidden, { points: 0 }, R)).toBeNull();
  });
});
