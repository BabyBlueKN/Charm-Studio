import { describe, expect, it } from 'vitest';
import { belowDefaults as R } from '@charm-studio/defaults';
import { carried, ceiling, lidMesh, lidTops, stretch, type Mesh, type Skin } from '../src';

const C = 0.2;
/** An underside on a grid of 0.2 mm, `wide` by `deep` mm: `at` says how high it lies over a place, Infinity where there is nothing. */
function skin(wide: number, deep: number, at: (x: number, y: number) => number): Skin {
  const nx = Math.round(wide / C) + 1, ny = Math.round(deep / C) + 1;
  return { x0: 0, y0: 0, nx, ny, cellMm: C, lowest: Float32Array.from({ length: nx * ny }, (_, k) => at((k % nx) * C, Math.floor(k / nx) * C)) };
}
const cell = (s: Skin, x: number, y: number): number => Math.round(y / C) * s.nx + Math.round(x / C);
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
const all = (s: Skin): Uint8Array => new Uint8Array(s.nx * s.ny).fill(1);

describe('the room a support of ours keeps', () => {
  it('is one empty layer below a flat face', () => {
    const s = skin(10, 8, () => 3), room = ceiling(s, R.gapMm, R.sideMm);
    expect(Math.min(...room)).toBeCloseTo(3 - R.gapMm);
    expect(Math.max(...room)).toBeCloseTo(3 - R.gapMm);
  });
  it('is kept sideways too below a skin that rises: the step of the support stays clear of the step of the part beside it', () => {
    const rise = Math.tan((20 * Math.PI) / 180), s = skin(10, 4, (x) => 2 + rise * x), room = ceiling(s, R.gapMm, R.sideMm);
    for (let i = 2; i < s.nx - 2; i++) {
      const k = cell(s, i * C, 2);
      // Below what lies a cell nearer to the low side, not only below what is right over it.
      expect(s.lowest[k - 1]! - room[k]!).toBeGreaterThanOrEqual(R.gapMm - 1e-6);
      expect(s.lowest[k]! - room[k]!).toBeGreaterThan(R.gapMm + 0.9 * rise * C);
    }
  });
  it('keeps away from a wall of the part beside it, and is nothing where no part is near', () => {
    // Low for 5 mm, then high; nothing at all beyond 8 mm.
    const s = skin(10, 4, (x) => (x < 5 ? 3 : x <= 8 ? 10 : Infinity)), room = ceiling(s, R.gapMm, R.sideMm);
    expect(room[cell(s, 4, 2)]!).toBeCloseTo(3 - R.gapMm);
    // The cell beside the low part still counts it; the next one is further than the room sideways.
    expect(room[cell(s, 5, 2)]!).toBeCloseTo(3 - R.gapMm);
    expect(room[cell(s, 5.2, 2)]!).toBeCloseTo(10 - R.gapMm);
    expect(room[cell(s, 8.2, 2)]!).toBeCloseTo(10 - R.gapMm);
    expect(room[cell(s, 9, 2)]!).toBe(Infinity);
  });
});

describe('what the slicer prints of a short stretch', () => {
  it('keeps a tooth two lines wide and 1.4 mm long, leaves out the small block, and is not sure of one line', () => {
    expect(stretch(R.tooth.longMm, R.tooth.thickMm, R)).toBe('kept');
    expect(stretch(0.8, 0.6, R)).toBe('left out');
    expect(stretch(0.5, R.lineMm, R)).toBe('left out');
    expect(stretch(1.4, R.lineMm, R)).toBe('unsure');
    expect(stretch(1.0, R.tooth.thickMm, R)).toBe('unsure');
  });
});

describe('the lid', () => {
  it('stands below what needs it and a little round it, one empty layer down, as a closed block', () => {
    const s = skin(12, 10, () => 3), need = new Uint8Array(s.nx * s.ny);
    for (let y = 4; y <= 6 + 1e-9; y += C) for (let x = 4; x <= 8 + 1e-9; x += C) need[cell(s, x, y)] = 1;
    const tops = lidTops(s, need, R), lid = lidMesh(s, tops);
    expect(tops[cell(s, 6, 5)]!).toBeCloseTo(3 - R.gapMm);
    expect(tops[cell(s, 4 - R.lid.roundMm + 0.1, 5)]!).toBeCloseTo(3 - R.gapMm);
    expect(tops[cell(s, 4 - R.lid.roundMm - 0.3, 5)]!).toBe(-1);
    expect(lid.mm2).toBeGreaterThan(4 * 2);
    expect(lid.mm2).toBeLessThan((4 + 2 * R.lid.roundMm + 0.4) * (2 + 2 * R.lid.roundMm + 0.4));
    expect(lid.mm3).toBeCloseTo(lid.mm2 * (3 - R.gapMm), 3);
    expect(closed(lid.mesh)).toBeCloseTo(lid.mm3, 3);
    let low = Infinity, high = -Infinity;
    for (let i = 2; i < lid.mesh.positions.length; i += 3) { low = Math.min(low, lid.mesh.positions[i]!); high = Math.max(high, lid.mesh.positions[i]!); }
    expect(low).toBe(0);
    expect(high).toBeCloseTo(3 - R.gapMm);
  });
  it('has no needles: in a narrow slot between low strands it stays near their height', () => {
    // 3 mm high all over, but for a slot 0.6 mm wide where the next hair is 9 mm higher.
    const s = skin(12, 10, (x) => (Math.abs(x - 6) < 0.25 ? 12 : 3)), tops = lidTops(s, all(s), R), lid = lidMesh(s, tops);
    expect(ceiling(s, R.gapMm, 0)[cell(s, 6, 5)]!).toBeCloseTo(12 - R.gapMm);
    for (let k = 0; k < tops.length; k++) expect(tops[k]!).toBeLessThanOrEqual(3 - R.gapMm + R.lid.spikeMm + 1e-6);
    expect(closed(lid.mesh)).toBeCloseTo(lid.mm3, 3);
  });
  it('is left out where it would be narrower than three lines, smaller than a few square mm or lower than a few layers', () => {
    const none = (t: Float32Array): boolean => t.every((z) => z === -1);
    // A strand 0.6 mm wide; a spot of 1 by 1 mm; a face 0.4 mm above the plate.
    expect(none(lidTops(skin(12, 10, (x) => (x >= 6 && x <= 6.6 ? 3 : Infinity)), all(skin(12, 10, () => 3)), R))).toBe(true);
    const s = skin(12, 10, (x, y) => (x >= 5 && x <= 6 && y >= 5 && y <= 6 ? 3 : Infinity));
    expect(none(lidTops(s, all(s), { ...R, lid: { ...R.lid, roundMm: 0 } }))).toBe(true);
    expect(none(lidTops(skin(12, 10, () => 0.4), all(skin(12, 10, () => 0.4)), R))).toBe(true);
  });
  it('follows a slope in steps that are one closed body', () => {
    const s = skin(12, 10, (x, y) => 2 + 0.4 * x + 0.1 * y), tops = lidTops(s, all(s), R), lid = lidMesh(s, tops);
    expect(lid.mm2).toBeGreaterThan(100);
    expect(closed(lid.mesh)).toBeCloseTo(lid.mm3, 2);
    for (let k = 0; k < tops.length; k++) if (tops[k]! > 0) expect(s.lowest[k]! - tops[k]!).toBeGreaterThanOrEqual(R.gapMm - 1e-6);
  });
  it('as a thin lid stays only where a wall carries it, as far as it can reach out', () => {
    const s = skin(12, 10, () => 3), tops = lidTops(s, all(s), R), wall = new Float32Array(s.nx * s.ny).fill(-1);
    // One wall along y at x = 2 mm, up into the lid.
    for (let j = 0; j < s.ny; j++) wall[j * s.nx + Math.round(2 / C)] = 3 - R.gapMm - 0.3;
    const thin = carried(tops, wall, s, R), lid = lidMesh(s, thin, R.lid.thickMm);
    expect(thin[cell(s, 2, 5)]!).toBeCloseTo(3 - R.gapMm);
    expect(thin[cell(s, 2 + R.lid.reachMm - 0.2, 5)]!).toBeCloseTo(3 - R.gapMm);
    expect(thin[cell(s, 2 + R.lid.reachMm + 0.4, 5)]!).toBe(-1);
    expect(lid.mm3).toBeCloseTo(lid.mm2 * R.lid.thickMm, 3);
    expect(closed(lid.mesh)).toBeCloseTo(lid.mm3, 3);
    // A wall that ends below the lid carries nothing.
    expect(carried(tops, wall.map((z) => (z > 0 ? z - 1 : z)), s, R).every((z) => z === -1)).toBe(true);
  });
});
