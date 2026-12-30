import { describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { meshVolume } from '../src/pieceShape';
import { purgePiece } from '../src/purge';
import { usefulPiece, type UsefulShape } from '../src/usefulPiece';
import type { Mesh } from '../src/writer';

const R = splitterDefaults.purge.shapes.useful, H = 0.2, /** What the flat sides of the outline make of a radius, mm. */ SIDES = 0.04, SHAPES: UsefulShape[] = ['cup', 'castle', 'planter'];
/** Layers whose number of filaments goes up and down: 1, 3, 8, 2, 1, 5. */
const uses = Array.from({ length: 500 }, (_, k) => Array.from({ length: [1, 3, 8, 2, 1, 5][Math.floor(k / 37) % 6]! }, (_, i) => ((i + Math.floor(k / 90)) % 8) + 1).sort((a, b) => a - b));
const make = (shape: UsefulShape, h = H) => usefulPiece(shape, { uses, takes: (k) => uses[k]!.length > 1, border: (k) => k * h, settings: {} }, R);
/** Every edge is there once in each direction. */
function openEdges({ positions: p, indices: t }: Mesh): number {
  const at = new Map<string, number>(), key = (i: number): string => [0, 1, 2].map((k) => Math.round(p[3 * i + k]! * 1e4)).join(), edges = new Map<string, number>();
  const id = (i: number): number => { const k = key(i); if (!at.has(k)) at.set(k, at.size); return at.get(k)!; };
  for (let q = 0; q < t.length; q += 3) for (let k = 0; k < 3; k++) { const a = id(t[q + k]!), b = id(t[q + ((k + 1) % 3)]!), e = a < b ? `${a} ${b}` : `${b} ${a}`; edges.set(e, (edges.get(e) ?? 0) + (a < b ? 1 : -1)); }
  return [...edges.values()].filter((n) => n !== 0).length;
}
/** Area of a filament at a height, from its outlines, and how far out and in they go from the middle. */
function cut(m: Mesh, z: number, mid: number): { mm2: number; out: number; into: number } {
  const { positions: p, indices: t } = m;
  let twice = 0, out = 0, into = Infinity;
  for (let q = 0; q < t.length; q += 3) {
    const v = [0, 1, 2].map((k) => 3 * t[q + k]!), up = v.map((i) => p[i + 2]! > z);
    if (up[0] === up[1] && up[1] === up[2]) continue;
    const k = up[0] === up[1] ? 2 : up[1] === up[2] ? 0 : 1, on = (a: number, b: number): [number, number] => { const [lo, hi] = a < b ? [a, b] : [b, a], f = (z - p[lo + 2]!) / (p[hi + 2]! - p[lo + 2]!); return [p[lo]! + f * (p[hi]! - p[lo]!) - mid, p[lo + 1]! + f * (p[hi + 1]! - p[lo + 1]!) - mid]; };
    const a = on(v[k]!, v[(k + 1) % 3]!), b = on(v[k]!, v[(k + 2) % 3]!), [c, d] = up[k] ? [a, b] : [b, a];
    twice += c[0] * d[1] - d[0] * c[1];
    for (const e of [c, d]) { out = Math.max(out, Math.hypot(...e)); into = Math.min(into, Math.hypot(...e)); }
  }
  return { mm2: twice / 2, out, into };
}

describe('a purge piece to keep, for a whole figure', () => {
  it.each(SHAPES)('gives every filament of a layer enough, and only those: %s', (shape) => {
    const p = make(shape)!, mid = p.wide / 2;
    expect(p.leastMm3).toBeGreaterThanOrEqual(R.volumeMm3);
    for (let k = 9; k < uses.length; k += 13) {
      const here = p.parts.map((e) => ({ f: e.filament, ...cut(e.mesh, (k + 0.5) * H, mid) })).filter((c) => c.mm2 > 1e-6);
      if (uses[k]!.length > 1) { expect(here.map((c) => c.f)).toEqual(uses[k]); for (const c of here) expect(c.mm2 * H).toBeGreaterThan(R.volumeMm3 - 0.5); }
      // No change: one filament that is there anyway, and no gap.
      else { expect(here).toHaveLength(1); expect(uses[k]).toContain(here[0]!.f); }
    }
  });
  it.each(SHAPES)('is closed, and its volume is the one that is told: %s', (shape) => {
    const p = make(shape)!, sum = p.parts.reduce((n, e) => n + meshVolume(e.mesh), 0);
    for (const e of p.parts) { expect(openEdges(e.mesh)).toBe(0); expect(meshVolume(e.mesh)).toBeGreaterThan(0); }
    expect(sum / p.mm3).toBeGreaterThan(0.98);
    expect(sum / p.mm3).toBeLessThan(1.02);
  });
  it.each(SHAPES)('hangs nowhere by more than 45 degrees and stays open: %s', (shape) => {
    const p = make(shape)!, mid = p.wide / 2;
    let was: { out: number; into: number } | null = null;
    for (let k = 9; k < uses.length; k++) {
      const all = p.parts.map((e) => cut(e.mesh, (k + 0.5) * H, mid)).filter((c) => c.mm2 > 1e-6), now = { out: Math.max(...all.map((c) => c.out)), into: Math.min(...all.map((c) => c.into)) };
      if (was) { expect(now.out - was.out).toBeLessThan(H + SIDES); expect(was.into - now.into).toBeLessThan(H + SIDES); }
      expect(2 * now.into).toBeGreaterThan(R.openMm - 0.5);
      was = now;
    }
  });
  it('is thicker with thin layers, and is none where it would be too low', () => {
    expect(make('cup', 0.12)!.leastMm3).toBeGreaterThanOrEqual(R.volumeMm3);
    expect(make('cup', 0.06)).toBeNull();
  });
  it('gives enough on the first layer of one filament again too, as the layer before may have ended in another', () => {
    // Three boxes on each other; the one in the middle has a stripe of a second filament.
    const box = (z: number, h: number, o: number) => ({ p: [0, 0, z, 20, 0, z, 20, 20, z, 0, 20, z, 0, 0, z + h, 20, 0, z + h, 20, 20, z + h, 0, 20, z + h], t: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7].map((i) => i + o) });
    const all = [box(0, 30, 0), box(30, 20, 8), box(50, 20, 16), box(70, 20, 24)], side = (f: number) => [1, 1, 1, 1, f, f, 1, 1, 1, 1, 1, 1];
    const p = purgePiece({ positions: all.flatMap((b) => b.p), indices: all.flatMap((b) => b.t), paint: [1, 2, 1, 2].flatMap(side), filament: 1 }, 0.2, { ...splitterDefaults.purge, shape: 'cup' })!, mid = (p.x1 - p.x0) / 2;
    const at = (k: number) => p.parts.map((e) => cut({ ...e.mesh, positions: Array.from(e.mesh.positions, (v, i) => v - (i % 3 === 0 ? p.x0 : i % 3 === 1 ? p.y0 : 0)) }, (k + 0.5) * H, mid)).filter((c) => c.mm2 > 1e-6).map((c) => c.mm2 * H);
    const layers = Array.from({ length: 440 }, (_, k) => at(k)), first = layers.flatMap((l, k) => (k > 20 && l.length === 1 && layers[k - 1]!.length === 2 ? [k] : []));
    expect(first.length).toBeGreaterThan(0);
    for (const k of first) expect(layers[k]![0]).toBeGreaterThan(R.volumeMm3 - 0.5);
  });
  it('stands behind or beside the part like a block, and is a block where the figure is too low', () => {
    const b = (h: number) => ({ positions: [0, 0, 0, 20, 0, 0, 20, 20, 0, 0, 20, 0, 0, 0, h, 20, 0, h, 20, 20, h, 0, 20, h], indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7], paint: [1, 1, 1, 1, 2, 2, 1, 1, 1, 1, 1, 1], filament: 1 });
    const rules = { ...splitterDefaults.purge, shape: 'cup' as const }, high = purgePiece(b(100), 0.2, rules)!, low = purgePiece(b(20), 0.2, rules)!;
    expect([high.shape, low.shape]).toEqual(['cup', 'block']);
    expect(high.y0).toBeGreaterThan(20);
    expect(high.topMm).toBeCloseTo(100, 0);
  });
});
