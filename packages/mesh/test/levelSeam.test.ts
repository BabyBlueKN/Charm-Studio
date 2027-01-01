/**
 * A flat face behind a seam and the seam round it in one plane (cleanup 37), on a ball with a cap whose seam is level but for one corner, or goes up and down a little. Before, the face was laid up to half a
 * step of the plan's grid under the seam and leaned by 2 degrees even on a level one: both parts then stood on a corner of their seam.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { connect, cutPull, loadEngine, sealed, type Engine, type PullCut, type TriMesh, type Vec3 } from '../src';

const sizes = { ...splitterDefaults.pull, pegGapMm: splitterDefaults.pegs.gapMm }, { seamMm } = splitterDefaults.pullLevel, R = 15, SEAM = 4;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

/** A ball with a ring of its corners along the seam, `up(angle)` over 4 mm. */
function ball(up: (angle: number) => number): { mesh: TriMesh; on: Uint8Array } {
  const N = 160, M = 40, at: number[] = [], on: number[] = [], low = 0.02 - R, high = R - 0.02;
  const ring = (k: number, i: number): Vec3 => { const a = (2 * Math.PI * i) / N, s = SEAM + up(a), f = k / M, z = f <= 0.5 ? low + (s - low) * Math.sin(Math.PI * f) : high - (high - s) * Math.sin(Math.PI * (1 - f)), r = Math.sqrt(R * R - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; };
  const add = (a: Vec3, b: Vec3, c: Vec3, mine: boolean): void => { at.push(...a, ...b, ...c); on.push(Number(mine)); };
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    for (let k = 0; k < M; k++) { add(ring(k, i), ring(k, j), ring(k + 1, j), k >= M / 2); add(ring(k, i), ring(k + 1, j), ring(k + 1, i), k >= M / 2); }
    add([0, 0, -R], ring(0, j), ring(0, i), false);
    add([0, 0, R], ring(M, i), ring(M, j), true);
  }
  return { mesh: connect({ positions: Float32Array.from(at), indices: Uint32Array.from({ length: at.length / 3 }, (_, k) => k) }), on: Uint8Array.from(on) };
}
/** One corner that is so much higher, mm, and goes back to level within some 5 mm to both sides. */
const corner = (mm: number) => (a: number): number => mm * Math.exp(-((Math.min(a, 2 * Math.PI - a) / 0.35) ** 2));
/** How far a part reaches past the flat face it can lie on, and how large that is. */
function lies({ parts, way }: PullCut, chosen: boolean): { past: number; mm2: number } {
  const { positions: p, indices: x, source } = parts.find((q) => q.chosen === chosen)!.mesh, dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!, faces: { n: number[]; c: number[]; mm2: number }[] = [], ends: number[][] = [];
  source.forEach((s, t) => {
    if (s >= 0) return;
    const [a, b, c] = [0, 1, 2].map((k) => Array.from(p.slice(3 * x[3 * t + k]!, 3 * x[3 * t + k]! + 3))) as [number[], number[], number[]], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!), n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l = Math.hypot(...n);
    ends.push(a, b, c);
    if (l > 1e-9) faces.push({ n: n.map((v) => v / l), c: a.map((v, k) => (v + b[k]! + c[k]!) / 3), mm2: l / 2 });
  });
  let out: number[] = way.map((v) => (chosen ? -v : v));
  for (const near of [0.9, 0.99, 0.999, 0.9999]) { const sum = [0, 0, 0]; for (const f of faces) if (dot(f.n, out) > near) f.n.forEach((v, k) => { sum[k]! += v * f.mm2; }); out = sum.map((v) => v / Math.hypot(...sum)); }
  const level = faces.filter((f) => dot(f.n, out) > 0.9995).map((f) => ({ at: dot(f.c, out), mm2: f.mm2 }));
  const best = level.reduce((b, f) => { const mm2 = level.reduce((m, g) => m + (g.at >= f.at && g.at <= f.at + 0.03 ? g.mm2 : 0), 0); return mm2 > b.mm2 ? { at: f.at, mm2 } : b; }, { at: 0, mm2: 0 });
  return { past: ends.reduce((m, v) => Math.max(m, dot(v, out)), -Infinity) - best.at, mm2: best.mm2 };
}
const cutOf = (up: (a: number) => number, level = true): PullCut => { const { mesh, on } = ball(up); return cutPull(engine, mesh, on, { ...sizes, flat: { ...splitterDefaults.pullFlat, ...(level && { level: splitterDefaults.pullLevel }) } }); };

describe('a seam next to a flat face lies in its plane', () => {
  // The rest has room behind its seam all round, so that its face lies that much deeper.
  it.each([['level', (): number => 0], ['a corner 0.3 mm higher', corner(0.3)], ['a corner 0.3 mm lower', corner(-0.3)], ['up and down by 0.15 mm', (a: number): number => 0.15 * Math.cos(3 * a)]] as const)('%s', (_, up) => {
    const cut = cutOf(up), part = lies(cut, true), rest = lies(cut, false);
    expect(cut.flat).toBe(true);
    for (const q of cut.parts) expect(sealed(q.mesh)).toBe(true);
    expect([part.mm2, rest.mm2].map((v) => v > 0.85 * Math.PI * (R * R - SEAM * SEAM))).toEqual([true, true]);
    expect(part.past).toBeLessThan(0.05);
    expect(rest.past).toBeLessThan(sizes.gapMm + 0.07);
  }, 120_000);
  /** How far the seam is from the line it was to follow, mm up or down, and from where to where it goes. */
  const seam = (cut: PullCut, up: (a: number) => number): { off: number; low: number; high: number } => {
    const { mesh } = cut.parts.find((q) => q.chosen)!, skin = new Set<number>(), met = { off: 0, low: Infinity, high: -Infinity };
    mesh.source.forEach((s, t) => { if (s >= 0) for (let k = 0; k < 3; k++) skin.add(mesh.indices[3 * t + k]!); });
    mesh.source.forEach((s, t) => {
      if (s < 0) for (const q of mesh.indices.subarray(3 * t, 3 * t + 3)) if (skin.has(q)) {
        const [x, y, z] = mesh.positions.subarray(3 * q, 3 * q + 3) as unknown as Vec3;
        met.off = Math.max(met.off, Math.abs(z - SEAM - up((Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI))));
        met.low = Math.min(met.low, z);
        met.high = Math.max(met.high, z);
      }
    });
    return met;
  };
  it('the seam goes no further than it may, and a corner that is too far off stays a corner', () => {
    const made = seam(cutOf(corner(1)), corner(1));
    // It was 0.6 mm off beside that corner before, where the taper began on the seam itself.
    expect(seam(cutOf(corner(1), false), corner(1)).off).toBeGreaterThan(0.5);
    expect(made.off).toBeLessThan(seamMm + 0.1);
    expect(made.high - made.low).toBeGreaterThan(1 - 2 * seamMm - 0.05);
  }, 120_000);
  it('a seam that goes up and down by more than that has no one plane, and is cut as before', () => {
    const wavy = (a: number): number => 1.5 * Math.cos(2 * a), [now, before] = [cutOf(wavy), cutOf(wavy, false)];
    expect(3).toBeGreaterThan(splitterDefaults.pullLevel.mostMm);
    expect(now.flat).toBe(before.flat);
    expect(now.parts.map((q) => [...q.mesh.positions])).toEqual(before.parts.map((q) => [...q.mesh.positions]));
  }, 120_000);
  it('a cut kept with cleanup 36 or before is made as it was: both parts stood on a corner', () => {
    const cut = cutOf(() => 0, false);
    expect(lies(cut, true).past).toBeGreaterThan(0.3);
    expect(lies(cut, false).past).toBeGreaterThan(0.12);
  }, 120_000);
});
