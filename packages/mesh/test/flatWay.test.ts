import { describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { flatWayUp, hollowSide } from '../src/wayUp';
import type { TriMesh, Vec3 } from '../src/types';

const SIZES = { ...splitterDefaults.wayUp, ...splitterDefaults.layWay }, F = splitterDefaults.flatWay;
/** Points turned so that what was below looks along `down`. */
function turned(m: TriMesh, down: Vec3): TriMesh {
  const up = down.map((v) => -v) as Vec3, k = Math.abs(up[0]) < 0.6 ? 0 : 1, e: Vec3 = k ? [0, 1, 0] : [1, 0, 0], u = e.map((v, i) => v - up[k]! * up[i]!), l = Math.hypot(...u), a = u.map((v) => v / l), b = [up[1] * a[2]! - up[2] * a[1]!, up[2] * a[0]! - up[0] * a[2]!, up[0] * a[1]! - up[1] * a[0]!];
  const p = new Float32Array(m.positions.length);
  for (let i = 0; i < p.length; i += 3) for (let c = 0; c < 3; c++) p[i + c] = m.positions[i]! * a[c]! + m.positions[i + 1]! * b[c]! + m.positions[i + 2]! * up[c]!;
  return { ...m, positions: p };
}
/** A bowl standing on its rim: a half ball outside, a smaller one inside, whose faces are hidden. */
function bowl(outer: number, inner: number): { mesh: TriMesh; hidden: Uint8Array } {
  const p: number[] = [], x: number[] = [], hidden: number[] = [], N = 48, M = 12, at = (s: number, i: number, j: number): number => s * (M + 1) * N + i * N + (j % N);
  for (const r of [outer, inner]) for (let i = 0; i <= M; i++) for (let j = 0; j < N; j++) { const a = (i / M) * Math.PI / 2, b = (2 * Math.PI * j) / N, q = Math.max(1e-3, Math.sin(a)); p.push(r * q * Math.cos(b), r * q * Math.sin(b), r * Math.cos(a)); }
  const quad = (a: number, b: number, c: number, d: number, h: number): void => { x.push(a, b, c, a, c, d); hidden.push(h, h); };
  for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) { quad(at(0, i, j), at(0, i + 1, j), at(0, i + 1, j + 1), at(0, i, j + 1), 0); quad(at(1, i, j), at(1, i, j + 1), at(1, i + 1, j + 1), at(1, i + 1, j), 1); }
  for (let j = 0; j < N; j++) quad(at(0, M, j), at(1, M, j), at(1, M, j + 1), at(0, M, j + 1), 0);
  return { mesh: { positions: Float32Array.from(p), indices: Uint32Array.from(x) } as TriMesh, hidden: Uint8Array.from(hidden) };
}
const dot = (a: Vec3, b: Vec3): number => a.reduce((s, v, k) => s + v * b[k]!, 0);

describe('how parts lie for printing without help', () => {
  it('puts a flat side down, also when the part stands askew', () => {
    const box = (w: number, d: number, h: number): TriMesh => ({ positions: Float32Array.from([0, 0, 0, w, 0, 0, w, d, 0, 0, d, 0, 0, 0, h, w, 0, h, w, d, h, 0, d, h]), indices: Uint32Array.from([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]) }) as TriMesh;
    const askew: Vec3 = [0.36, 0.48, -0.8], w = flatWayUp(turned(box(30, 20, 5), askew), SIZES, F);
    expect(Math.abs(dot(w.down, askew))).toBeGreaterThan(0.999);
    expect([w.contactMm2 > 500, w.heightMm < 5.5]).toEqual([true, true]);
  });
  it('finds where a big part is hollow, not a small one', () => {
    const big = bowl(20, 16), small = bowl(8, 6);
    expect(dot(hollowSide(big.mesh, big.hidden, F)!, [0, 0, -1])).toBeGreaterThan(0.99);
    expect([hollowSide(small.mesh, small.hidden, F), hollowSide(big.mesh, null, F)]).toEqual([null, null]);
  });
  it('lays a hollow part with its hollow side down and never upside down', () => {
    // Its rim is too narrow to count as a flat side.
    const { mesh, hidden } = bowl(20, 19.6), w = flatWayUp(mesh, SIZES, { ...F, flatShare: 2 }, hidden);
    expect(w.down[2]).toBeLessThanOrEqual(F.over);
    expect(dot(w.down, hollowSide(mesh, hidden, F)!)).toBeGreaterThanOrEqual(F.hollowDown);
  });
});
