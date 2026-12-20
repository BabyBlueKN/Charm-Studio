import { beforeAll, describe, expect, it } from 'vitest';
import { checkMesh } from '../src/check';
import type { Local } from '../src/cut';
import { enhance, type EnhanceSizes } from '../src/enhance';
import { loadEngine, type Engine } from '../src/engine';
import { volume } from '../src/topology';
import type { TriMesh } from '../src/types';
import { box, sphere } from './shapes';

const sizes: EnhanceSizes = { creaseDeg: 45, smoothDeg: 8, maxLevels: 3, maxTriangles: 1_000_000, fits: 5 };
const local = (m: TriMesh, source?: (t: number) => number): Local => ({ ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => (source ? source(t) : t)) });
const at = (m: TriMesh, i: number): [number, number, number] => [m.positions[3 * i]!, m.positions[3 * i + 1]!, m.positions[3 * i + 2]!];
/** A drum with flat ends, `n` sides, standing on z = 0. */
function drum(r: number, h: number, n: number): TriMesh {
  const positions: number[] = [0, 0, 0, 0, 0, h], indices: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    positions.push(r * Math.cos(a), r * Math.sin(a), 0, r * Math.cos(a), r * Math.sin(a), h);
    const b = 2 + 2 * i, c = 2 + 2 * ((i + 1) % n);
    indices.push(0, c, b, 1, b + 1, c + 1, b, c, c + 1, b, c + 1, b + 1);
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

let engine: Engine;
beforeAll(async () => {
  engine = await loadEngine();
});

describe('Enhance', () => {
  it('makes a ball with facets round without making it smaller', () => {
    const r = 20, coarse = local(sphere(r, 6)), e = enhance(coarse, sizes), fine = e.mesh!;
    expect(e.before).toBe(coarse.source.length);
    expect(e.after).toBe(e.before * 4 ** e.levels);
    expect(e.levels).toBeGreaterThanOrEqual(2);
    expect(checkMesh(engine, fine).issues).toEqual([]);
    let far = 0;
    for (let i = 0; i < fine.positions.length / 3; i++) far = Math.max(far, Math.abs(Math.hypot(...at(fine, i)) - r));
    expect(far).toBeLessThan(0.01 * r); // every point within 1 % of the ball
    const ball = (4 / 3) * Math.PI * r ** 3;
    expect(Math.abs(volume(fine) - ball) / ball).toBeLessThan(0.01);
    expect(Math.abs(volume(coarse) - ball) / ball).toBeGreaterThan(0.08); // the facets were 8 % short of it
    expect(e.offMm).toBeLessThan(0.05);
  });

  it('keeps sharp edges and corners: a box stays the box', () => {
    const b = local(box(30, 20, 10)), e = enhance(b, { ...sizes, maxLevels: 2 }), fine = e.mesh!;
    expect(e.levels).toBe(1); // nothing to smooth: one step, as asked
    expect(volume(fine)).toBeCloseTo(6000, 3);
    for (let i = 0; i < fine.positions.length / 3; i++) {
      const [x, y, z] = at(fine, i);
      expect(Math.min(Math.abs(x), Math.abs(x - 30), Math.abs(y), Math.abs(y - 20), Math.abs(z), Math.abs(z - 10))).toBeLessThan(1e-5);
    }
    expect(checkMesh(engine, fine).issues).toEqual([]);
  });

  it('rounds the side of a drum and keeps its rims sharp and its ends flat', () => {
    const r = 15, h = 12, d = local(drum(r, h, 12)), e = enhance(d, sizes), fine = e.mesh!;
    expect(checkMesh(engine, fine).issues).toEqual([]);
    let low = Infinity, high = -Infinity, wide = 0, narrow = Infinity;
    for (let i = 0; i < fine.positions.length / 3; i++) {
      const [x, y, z] = at(fine, i), q = Math.hypot(x, y);
      low = Math.min(low, z);
      high = Math.max(high, z);
      wide = Math.max(wide, q);
      if (z > 1 && z < h - 1) narrow = Math.min(narrow, q);
    }
    expect(low).toBeCloseTo(0, 5);
    expect(high).toBeCloseTo(h, 5);
    expect(wide).toBeLessThan(1.005 * r);
    expect(narrow).toBeGreaterThan(0.995 * r); // the flat sides were at 0.966 r
    const full = Math.PI * r * r * h;
    expect(Math.abs(volume(fine) - full) / full).toBeLessThan(0.01);
  });

  it('gives every piece of a triangle what the triangle was, so colours stay', () => {
    const s = sphere(20, 8), d = local(s, (t) => 1000 + t), e = enhance(d, { ...sizes, maxLevels: 1 }), fine = e.mesh!;
    expect(fine.source.length).toBe(4 * d.source.length);
    const centre = (m: TriMesh, t: number): number[] => [0, 1, 2].map((k) => (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3);
    for (let t = 0; t < fine.source.length; t++) {
      const from = fine.source[t]! - 1000, a = centre(fine, t), b = centre(s, from);
      expect(from).toBe(Math.floor(t / 4));
      expect(Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!)).toBeLessThan(6); // it lies where its triangle lay
    }
  });

  it('leaves a face made by a cut exactly as it is, so parts still fit', () => {
    const half = engine.Manifold.sphere(20, 16).trimByPlane([0, 0, 1], 0), m = half.getMesh(), mesh: TriMesh = { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) };
    half.delete();
    const flat = (q: TriMesh, t: number): boolean => [0, 1, 2].every((k) => Math.abs(q.positions[3 * q.indices[3 * t + k]! + 2]!) < 1e-6);
    const part = local(mesh, (t) => (flat(mesh, t) ? -1 : t)), e = enhance(part, sizes), fine = e.mesh!;
    expect(part.source.filter((s) => s < 0).length).toBeGreaterThan(0);
    expect(checkMesh(engine, fine).issues).toEqual([]);
    const area = (q: Local): number => {
      let sum = 0;
      for (let t = 0; t < q.source.length; t++) {
        if (q.source[t]! >= 0) continue;
        expect(flat(q, t)).toBe(true);
        const [a, b, c] = [0, 1, 2].map((k) => at(q, q.indices[3 * t + k]!));
        sum += Math.abs((b![0] - a![0]) * (c![1] - a![1]) - (b![1] - a![1]) * (c![0] - a![0])) / 2;
      }
      return sum;
    };
    expect(area(fine)).toBeCloseTo(area(part), 3);
    // The rim of the cut: every point of it is still on a straight piece between two points it had.
    for (let i = 0; i < mesh.positions.length / 3; i++) if (Math.abs(mesh.positions[3 * i + 2]!) < 1e-6) expect(at(fine, i)).toEqual(at(mesh, i));
    expect(volume(fine)).toBeGreaterThan(volume(part)); // the dome above it got rounder
  });

  it('refuses when it would make too many triangles, and takes fewer steps to stay under the limit', () => {
    const s = local(sphere(20, 6)), n = s.source.length;
    expect(enhance(s, { ...sizes, maxTriangles: 4 * n - 1 })).toEqual({ mesh: null, before: n, after: 4 * n, levels: 0, offMm: 0 });
    expect(enhance(s, { ...sizes, maxTriangles: 4 * n }).levels).toBe(1);
  });
});
