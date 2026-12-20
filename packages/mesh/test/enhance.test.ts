import { beforeAll, describe, expect, it } from 'vitest';
import { checkMesh } from '../src/check';
import type { Local } from '../src/cut';
import { enhance, type EnhanceSizes } from '../src/enhance';
import { loadEngine, type Engine } from '../src/engine';
import { volume } from '../src/topology';
import { TriTree } from '../src/tree';
import type { TriMesh } from '../src/types';
import { box, join, sphere } from './shapes';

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

/** A bar 20 wide along x, with a cross-section at each of `xs`, as high there as `top` says. */
function bar(xs: number[], top: number[]): TriMesh {
  const positions: number[] = [], indices: number[] = [];
  xs.forEach((x, i) => positions.push(x, 0, 0, x, 20, 0, x, 20, top[i]!, x, 0, top[i]!));
  for (let s = 0; s + 1 < xs.length; s++) for (let j = 0; j < 4; j++) {
    const a = 4 * s + j, b = 4 * s + ((j + 1) % 4);
    indices.push(a, b + 4, a + 4, a, b, b + 4);
  }
  const e = 4 * (xs.length - 1);
  indices.push(0, 2, 1, 0, 3, 2, e, e + 1, e + 2, e, e + 2, e + 3);
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}
const normal = (m: TriMesh, t: number): number[] => {
  const [a, b, c] = [0, 1, 2].map((k) => at(m, m.indices[3 * t + k]!));
  const u = b!.map((v, k) => v - a![k]!), w = c!.map((v, k) => v - a![k]!);
  return [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
};
/** How many pieces face the other way than the triangle of the model they come from. */
function turned(model: TriMesh, fine: TriMesh): number {
  const each = fine.indices.length / model.indices.length;
  let count = 0;
  for (let t = 0; t < fine.indices.length / 3; t++) {
    const n = normal(fine, t), o = normal(model, Math.floor(t / each));
    if (n[0]! * o[0]! + n[1]! * o[1]! + n[2]! * o[2]! < 0) count++;
  }
  return count;
}
/** How far the finer mesh gets from the surface of the model at most, mm. */
function away(model: TriMesh, fine: TriMesh): number {
  const tree = new TriTree(model.positions, model.indices);
  let far = 0;
  for (let i = 0; i < fine.positions.length / 3; i++) far = Math.max(far, tree.nearest(...at(fine, i)));
  return far;
}

let engine: Engine;
beforeAll(async () => {
  engine = await loadEngine();
});
/** The part of a ball of 20 mm on the far side of a plane, the cut marked as one. */
function cutBall(n: number, way: [number, number, number], offset: number): { part: Local; onCut: (p: readonly number[]) => number } {
  const s = sphere(20, n), l = Math.hypot(...way), unit = way.map((v) => v / l) as [number, number, number];
  const whole = new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: s.positions, triVerts: s.indices })), piece = whole.trimByPlane(unit, offset), m = piece.getMesh();
  const mesh: TriMesh = { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) };
  whole.delete();
  piece.delete();
  const onCut = (p: readonly number[]): number => p[0]! * unit[0] + p[1]! * unit[1] + p[2]! * unit[2] - offset;
  return { part: local(mesh, (t) => ([0, 1, 2].every((k) => Math.abs(onCut(at(mesh, mesh.indices[3 * t + k]!))) < 1e-3) ? -1 : t)), onCut };
}

describe('Enhance', () => {
  it('makes a ball with facets round without making it smaller', () => {
    const r = 20, coarse = local(sphere(r, 6)), e = enhance(coarse, sizes), fine = e.mesh!;
    expect(e.before).toBe(coarse.source.length);
    expect(e.after).toBe(e.before * 4 ** e.levels);
    expect(e.levels).toBeGreaterThanOrEqual(2);
    expect(checkMesh(engine, fine).issues).toEqual([]);
    let far = 0;
    for (let i = 0; i < fine.positions.length / 3; i++) far = Math.max(far, Math.abs(Math.hypot(...at(fine, i)) - r));
    expect(far).toBeLessThan(0.005 * r); // every point within 0.5 % of the ball
    // As much as a ball holds that has so many triangles, all their corners on it: that is 1 % short of the round one itself.
    const ball = (4 / 3) * Math.PI * r ** 3, best = volume(sphere(r, 22));
    expect(Math.abs(volume(fine) - best) / best).toBeLessThan(0.005);
    expect(Math.abs(volume(fine) - ball) / ball).toBeLessThan(0.015);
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
    expect(enhance(s, { ...sizes, maxTriangles: 4 * n - 1 })).toEqual({ mesh: null, before: n, after: 4 * n, levels: 0, offMm: 0, reason: 'budget' });
    expect(enhance(s, { ...sizes, maxTriangles: 4 * n }).levels).toBe(1);
  });

  // What the app asks for. The three models below are sound before (checkMesh finds nothing), and each came out folded.
  const app: EnhanceSizes = { creaseDeg: 40, smoothDeg: 8, maxLevels: 3, maxTriangles: 1_500_000, fits: 5 };

  it('keeps a straight sharp edge straight when its points are unevenly spaced (it ran 1.8 mm out of the box and back)', () => {
    const b = local(bar([0, 1, 30], [10, 10, 10])), e = enhance(b, app), fine = e.mesh!;
    expect(checkMesh(engine, b).issues).toEqual([]);
    expect(checkMesh(engine, fine).issues).toEqual([]);
    expect(turned(b, fine)).toBe(0);
    expect(away(b, fine)).toBeLessThan(1e-4); // every point still on the box, its edges among them
    for (let i = 0; i < fine.positions.length / 3; i++) at(fine, i).forEach((v, k) => expect(Math.min(v, [30, 20, 10][k]! - v)).toBeGreaterThanOrEqual(0));
    expect(volume(fine)).toBeCloseTo(6000, 2);
    expect(e.offMm).toBeLessThan(1e-4);
  });

  it('keeps a low ridge on a box: nothing folds, the edges beside it stay straight', () => {
    const b = local(bar([0, 10, 10.5, 11, 30], [10, 10, 10.1, 10, 10])), e = enhance(b, app), fine = e.mesh!;
    expect(volume(b)).toBeCloseTo(6001, 3);
    expect(checkMesh(engine, fine).issues).toEqual([]); // it passed through itself in six places
    expect(turned(b, fine)).toBe(0);
    expect(Math.abs(volume(fine) - 6001) / 6001).toBeLessThan(0.001); // it was 5995.4
    expect(away(b, fine)).toBeLessThan(0.05); // the foot of the ridge is rounded, by less than half its height
    for (let i = 0; i < fine.positions.length / 3; i++) {
      const [x, y, z] = at(fine, i);
      expect(Math.min(x, 30 - x, y, 20 - y, z)).toBeGreaterThan(-1e-4);
      expect(z).toBeLessThan(10.1 + 1e-4); // no higher than the ridge
      // The long edges: the lower ones whole, the upper ones away from the ridge.
      if ((y === 0 || y === 20) && z < 1) expect(z).toBeCloseTo(0, 4);
      if ((y === 0 || y === 20) && z > 9 && (x < 9 || x > 12)) expect(Math.abs(z - 10)).toBeLessThan(0.01);
    }
  });

  it.each([[[0, 0, 1], 5.9], [[1, 0.3, 0.2], 6.1], [[0.2, 0.1, 1], 12.3]] as [[number, number, number], number][])('rounds a piece cut off a ball without folding it at the rim of the cut: across %j at %d mm', (way, offset) => {
    const { part, onCut } = cutBall(10, way, offset), e = enhance(part, app), fine = e.mesh!;
    expect(checkMesh(engine, part).issues).toEqual([]);
    expect(checkMesh(engine, fine).issues).toEqual([]); // nine and eight places where it passed through itself, 320 pieces turned over
    expect(turned(part, fine)).toBe(0);
    expect(e.levels).toBe(2);
    const h = 20 - offset, cap = (Math.PI * h * h * (60 - h)) / 3; // what the round ball has on that side
    expect(volume(fine)).toBeGreaterThan(volume(part));
    expect(Math.abs(volume(fine) - cap) / cap).toBeLessThan(0.03); // the facets were 5 to 6 % short
    for (let i = 0; i < fine.positions.length / 3; i++) {
      expect(onCut(at(fine, i))).toBeGreaterThan(-1e-4); // nothing dips under the cut
      expect(Math.hypot(...at(fine, i))).toBeLessThan(20.05);
    }
    for (let i = 0; i < part.positions.length / 3; i++) if (Math.abs(onCut(at(part, i))) < 1e-3) expect(at(fine, i)).toEqual(at(part, i));
  });

  it('gives a sound mesh or none: rough models, and pieces cut at any place', () => {
    let seed = 777;
    const random = (): number => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    const models: Local[] = [];
    for (let i = 0; i < 24; i++) {
      const s = sphere(20, 8 + Math.floor(random() * 20)), rough = random() * 1.5;
      for (let k = 0; k < s.positions.length; k++) s.positions[k]! += (random() - 0.5) * rough;
      models.push(local(s));
    }
    for (let i = 0; i < 24; i++) models.push(cutBall(6 + Math.floor(random() * 12), [random() - 0.5, random() - 0.5, random() - 0.5], random() * 19).part);
    let made = 0;
    for (const m of models) {
      if (checkMesh(engine, m).issues.length) continue; // so rough that it passes through itself: not sound to begin with
      const e = enhance(m, app);
      if (!e.mesh) {
        expect(e).toEqual({ mesh: null, before: m.source.length, after: 4 * m.source.length, levels: 0, offMm: 0, reason: 'unsafe' });
        continue;
      }
      made++;
      expect(checkMesh(engine, e.mesh).issues).toEqual([]);
      expect(e.after).toBe(e.before * 4 ** e.levels);
    }
    expect(made).toBeGreaterThan(30);
  });

  it('does not refuse a model for passing through itself where it did before', () => {
    const two = local(join(sphere(20, 8), sphere(20, 8, [25, 3, 1]))), e = enhance(two, app);
    expect(checkMesh(engine, two).issues.map((i) => i.kind)).toEqual(['overlapping-shells']);
    expect(e.mesh).not.toBeNull();
    expect(checkMesh(engine, e.mesh!).issues.map((i) => i.kind)).toEqual(['overlapping-shells']);
  });

  it('makes exactly the steps asked for, so a saved step gives the same again', () => {
    const s = local(sphere(20, 6)), n = s.source.length, found = enhance(s, sizes);
    expect(found.levels).toBe(2);
    for (const levels of [1, 2, 3]) {
      const e = enhance(s, { ...sizes, maxLevels: 1, levels }); // `maxLevels` is for when it chooses itself
      expect(e.levels).toBe(levels);
      expect(e.after).toBe(n * 4 ** levels);
      expect(e.mesh!.source.length).toBe(e.after);
      expect(checkMesh(engine, e.mesh!).issues).toEqual([]);
      if (levels === found.levels) expect(e.mesh!.positions).toEqual(found.mesh!.positions);
    }
    // Still not more than a part may have, and then none rather than fewer.
    expect(enhance(s, { ...sizes, levels: 3, maxTriangles: 64 * n - 1 })).toEqual({ mesh: null, before: n, after: 64 * n, levels: 0, offMm: 0, reason: 'budget' });
  });

  it('enhances a ball of 90 000 triangles in under a second and a half', () => {
    const s = local(sphere(20, 150), () => 0);
    expect(s.source.length).toBe(89400);
    // The work it takes, not the wait: other tests run at the same time, and then the clock says more than twice as much.
    let work = Infinity, clock = Infinity;
    for (let i = 0; i < 3; i++) {
      // The work of this thread only: tests in other threads of the same process would count in `process.cpuUsage`.
      const cpu = (from?: NodeJS.CpuUsage): NodeJS.CpuUsage => ('threadCpuUsage' in process ? (process as unknown as { threadCpuUsage: (p?: NodeJS.CpuUsage) => NodeJS.CpuUsage }).threadCpuUsage(from) : process.cpuUsage(from));
      const start = performance.now(), from = cpu(), e = enhance(s, app), used = cpu(from);
      clock = Math.min(clock, performance.now() - start);
      work = Math.min(work, (used.user + used.system) / 1000);
      expect(e.after).toBe(4 * 89400);
    }
    console.log(`enhance, 89 400 triangles to 357 600: ${clock.toFixed(0)} ms (${work.toFixed(0)} ms of work)`);
    expect(work).toBeLessThan(1500);
  });
});

it('gives a part that the save check can see is no longer closed when saved, as for a cube and a bar touching along an edge', async () => {
  const { sealed } = await import('../src/cleanSplit');
  const { connect } = await import('../src/topology');
  // A 20 mm cube, and a 20 by 20 mm bar beside it at x = y = 20, with corners at z = 10, 30 and 40: the two share part of an edge.
  const p: number[] = [], x: number[] = [];
  const box = (lo: number[], hi: number[], zs: number[]) => {
    const o = p.length / 3, ring = (z: number) => [[lo[0]!, lo[1]!, z], [hi[0]!, lo[1]!, z], [hi[0]!, hi[1]!, z], [lo[0]!, hi[1]!, z]];
    for (const z of zs) for (const q of ring(z)) p.push(...q);
    const k = zs.length;
    x.push(o, o + 2, o + 1, o, o + 3, o + 2);
    const t = o + 4 * (k - 1);
    x.push(t, t + 1, t + 2, t, t + 2, t + 3);
    for (let j = 0; j + 1 < k; j++) for (let s = 0; s < 4; s++) {
      const a = o + 4 * j + s, b = o + 4 * j + ((s + 1) % 4), c = b + 4, d = a + 4;
      x.push(a, b, c, a, c, d);
    }
  };
  box([0, 0], [20, 20], [0, 20]);
  box([20, 20], [40, 40], [10, 30, 40]);
  const m = connect({ positions: Float32Array.from(p), indices: Uint32Array.from(x) }), part: Local = { ...m, source: Int32Array.from(m.source, (_, t) => t) };
  const r = enhance(part, { creaseDeg: 40, smoothDeg: 8, maxLevels: 2, fits: 5, maxTriangles: 2_000_000 });
  // Closed as given; enhanced, its points on the shared edge meet where the file would make them one: the worker refuses that.
  expect(checkMesh(engine, part).ready).toBe(true);
  expect(sealed(part)).toBe(true);
  expect(r.mesh && sealed(r.mesh)).toBe(false);
});
