import { describe, expect, it } from 'vitest';
import { mat4, vec3, type Aabb, type Vec3 } from '@charm-studio/core';
import { faceAxes, primitiveDefs, primitiveKinds, primitiveLocalBounds, transformToMatrix, type Transform } from '@charm-studio/document';
import { bodyOf, faceFromLoops, faceGaps, fromFace, gridLines, guideLines, shownStep, snapFace, snapOnFace, standing, standOn, toFace, type SnapFace } from './faceSnap';
import { primitiveGhost } from './ghostMesh';
import type { XY } from './snapping';

const near = (a: readonly number[], b: readonly number[], digits = 9) => a.forEach((v, i) => expect(v, `${a.join()} vs ${b.join()}`).toBeCloseTo(b[i]!, digits));
const square: Aabb = { min: [-5, -5, 0], max: [5, 5, 12] };
const tight = { gridMm: 1, toleranceMm: 0.6 };

/** The face of a box of the given size and transform, `normal` in its own axes. */
function boxFace(size: Vec3, t: Transform, normal: Vec3): SnapFace {
  const m = transformToMatrix(t), axis = normal.findIndex((v) => v !== 0), [u, v] = [0, 1, 2].filter((a) => a !== axis) as [number, number];
  const box: Aabb = { min: [-size[0] / 2, -size[1] / 2, 0], max: [size[0] / 2, size[1] / 2, size[2]] };
  const at = (iu: boolean, iv: boolean): Vec3 => {
    const p: Vec3 = [0, 0, 0];
    p[axis] = normal[axis]! > 0 ? box.max[axis]! : box.min[axis]!;
    p[u] = iu ? box.max[u]! : box.min[u]!;
    p[v] = iv ? box.max[v]! : box.min[v]!;
    return mat4.transformPoint(m, p);
  };
  const loops = [[at(false, false), at(true, false), at(true, true), at(false, true)]];
  const n = mat4.transformDirection(m, normal);
  return snapFace(faceFromLoops({ planar: true, normal: n, middle: [0, 0, 0], loops }), loops, { box, matrix: m }, 20);
}
const still: Transform = { position: [20, 10, 0], rotation: [0, 0, 0], mirror: [false, false, false] };

describe('the frame of a face', () => {
  it('is measured from the middle, with y up on a wall and x along world X on top', () => {
    const top = boxFace([30, 20, 10], still, [0, 0, 1]);
    near(top.origin, [20, 10, 10]);
    near(top.axes.x, [1, 0, 0]);
    near(top.half, [15, 10]);
    const side = boxFace([30, 20, 10], still, [0, -1, 0]);
    near(side.origin, [20, 0, 5]);
    near(side.axes.y, [0, 0, 1]);
    near(side.axes.n, [0, -1, 0]);
    near(side.half, [15, 5]);
  });

  it('runs along a turned object, by 45° at most', () => {
    for (const z of [17, 44, 46, 80, 123]) {
      const f = boxFace([30, 20, 10], { ...still, rotation: [0, 0, z] }, [0, 0, 1]);
      expect([...f.half].sort((a, b) => a - b)[0]).toBeCloseTo(10, 9);
      expect(f.axes.x[0]).toBeGreaterThan(Math.SQRT1_2 - 1e-9);
      near(vec3.cross(f.axes.x, f.axes.y), f.axes.n);
    }
  });

  it('axes are right-handed and square for any direction, the bottom too', () => {
    for (const n of [[0, 0, -1], [0.3, -0.5, 0.2], [1, 0, 0], [1e-9, 0, 1]] as Vec3[]) {
      const a = faceAxes(n);
      near(vec3.cross(a.x, a.y), vec3.normalize(n), 8);
      expect(vec3.dot(a.x, a.y)).toBeCloseTo(0, 12);
    }
  });
});

describe('snapping on a face', () => {
  const f = boxFace([40.5, 30, 20], still, [0, 0, 1]);
  const body = standing(square);

  it("uses the face's own grid, from its middle and not from world zero", () => {
    const off = boxFace([40, 30, 20], { ...still, position: [20.3, 10.4, 0] }, [0, 0, 1]);
    const s = snapOnFace(off, body, [3.4, -6.3], tight);
    near(s.at, [3, -6]);
    near(standOn(off, body, s.at).position, [23.3, 4.4, 20]);
  });

  it('snaps to the middle and flush with the edges, with a guide for each', () => {
    const mid = snapOnFace(f, body, [0.4, 0.3], tight);
    near(mid.at, [0, 0]);
    expect(mid.guideX).toBeCloseTo(0, 9);
    const corner = snapOnFace(f, body, [15.5, 9.8], tight);
    near(corner.at, [15.25, 10]);
    near(corner.point!, [20.25, 15]);
    const flush = snapOnFace(f, body, [15.5, 6.2], tight);
    near(flush.at, [15.25, 6]);
    expect(flush.guideX).toBeCloseTo(20.25, 9);
    expect(guideLines(f, body, flush).length).toBeGreaterThanOrEqual(1);
    expect(guideLines(f, body, corner).length).toBeGreaterThanOrEqual(2);
  });

  it('lets nothing pull further than the tolerance, and Alt turns it off', () => {
    near(snapOnFace(f, body, [3.45, 4.55], { gridMm: 5, toleranceMm: 0.3 }).at, [3.45, 4.55]);
    const free = snapOnFace(f, body, [0.31, 0.17], { ...tight, off: true });
    near(free.at, [0.31, 0.17]);
    expect(free.guideX).toBeNull();
  });

  it('on a curved face uses only the grid', () => {
    const curved: SnapFace = { planar: false, origin: [0, 0, 0], axes: faceAxes([1, 0, 0]), half: [0, 0], loops: [], points: [], object: null };
    const s = snapOnFace(curved, body, [2.3, 4.8], tight);
    near(s.at, [2, 5]);
    expect(s.guideX).toBeNull();
    expect(faceGaps(curved, body, s.at)).toEqual([]);
  });

  it('says how far the shape is from the nearer edges', () => {
    expect(faceGaps(f, body, [10, 0]).map((g) => +g.mm.toFixed(6))).toEqual([5.25, 10]);
    expect(faceGaps(f, body, [15.25, 10])).toEqual([]);
  });
});

describe('standing on a face', () => {
  const corners = (b: Aabb): Vec3[] => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [0, 1, 2].map((a) => (i & (1 << a) ? b.max[a]! : b.min[a]!)) as Vec3);

  it('puts the base flat on top, side and sloped faces with its middle on the point', () => {
    const tilted: Transform = { position: [5, -3, 12], rotation: [25, -40, 70], mirror: [false, false, false] };
    for (const n of [[0, 0, 1], [0, -1, 0], [1, 0, 0], [0, 0, -1]] as Vec3[]) for (const t of [still, tilted]) {
      const f = boxFace([40, 30, 20], t, n), at: XY = [3, -2];
      const m = transformToMatrix(standOn(f, standing(square), at, 1.5));
      near(mat4.transformPoint(m, [0, 0, 0]), fromFace(f, at, 1.5));
      const heights = corners(square).map((c) => vec3.dot(vec3.sub(mat4.transformPoint(m, c), f.origin), f.axes.n));
      expect(Math.min(...heights)).toBeCloseTo(1.5, 9);
      expect(Math.max(...heights)).toBeCloseTo(13.5, 9);
    }
  });

  it('an existing object keeps its turn and mirror, on its own underside', () => {
    const t: Transform = { position: [7, 8, 0], rotation: [0, 0, 30], mirror: [true, false, false] };
    const own: Aabb = { min: [-2, -5, 0], max: [6, 5, 12] };
    const world = (q: Transform): Aabb => {
      const ps = corners(own).map((c) => mat4.transformPoint(transformToMatrix(q), c));
      return { min: [0, 1, 2].map((a) => Math.min(...ps.map((p) => p[a]!))) as Vec3, max: [0, 1, 2].map((a) => Math.max(...ps.map((p) => p[a]!))) as Vec3 };
    };
    const plate = faceAxes([0, 0, 1]), body = bodyOf(t, world(t), own);
    const back = standOn({ origin: [0, 0, 0], axes: plate }, body, [(world(t).min[0] + world(t).max[0]) / 2, (world(t).min[1] + world(t).max[1]) / 2]);
    near(back.position, t.position);
    near(back.rotation, t.rotation);
    expect(back.mirror).toEqual(t.mirror);
    // Onto a wall, and from there back to the plate: it stands up again, and never sinks in.
    const wall = standOn({ origin: [50, 0, 20], axes: faceAxes([1, 0, 0]) }, body, [0, 0]);
    expect(world(wall).min[0]).toBeCloseTo(50, 9);
    const again = standOn({ origin: [0, 0, 0], axes: plate }, bodyOf(wall, world(wall), own), [0, 0]);
    expect(world(again).min[2]).toBeCloseTo(0, 9);
    expect(world(again).max[2]).toBeCloseTo(12, 9);
  });
});

describe('the drawn grid', () => {
  it('is cut to the face and leaves holes clear', () => {
    const ring = (r: number): XY[] => [[-r, -r], [r, -r], [r, r], [-r, r]];
    const lines = gridLines([ring(10), ring(3.5)], 1);
    expect(lines.filter(([a, b]) => a[0] === b[0] && a[0] === 0)).toHaveLength(2);
    expect(lines.filter(([a, b]) => a[0] === b[0] && a[0] === 5)).toHaveLength(1);
    for (const [a, b] of lines) {
      const m: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      expect(Math.max(Math.abs(m[0]), Math.abs(m[1]))).toBeGreaterThan(3.5);
    }
  });

  it('gets coarser when zoomed out, always a multiple of the snap step', () => {
    expect(shownStep(1, 0.05)).toBe(1);
    expect(shownStep(1, 0.5)).toBe(5);
    expect(shownStep(0.5, 1)).toBe(10);
  });

  it('world and face coordinates are inverses', () => {
    const f = boxFace([40, 30, 20], { ...still, rotation: [10, 20, 30] }, [1, 0, 0]);
    near(toFace(f, fromFace(f, [3.2, -4.1], 7)), [3.2, -4.1]);
  });
});

describe('ghosts of the basic shapes', () => {
  it.each(primitiveKinds)('%s has the size of the exact solid and is closed', (kind) => {
    const { defaults } = primitiveDefs[kind], g = primitiveGhost(kind, defaults), b = primitiveLocalBounds(kind, defaults);
    const size = Math.max(...b.max.map((v, a) => v - b.min[a]!));
    for (let a = 0; a < 3; a++) {
      const vs = g.positions.filter((_, i) => i % 3 === a);
      // A polygon's bounds are those of its circle; the faceted outline may be a little inside.
      expect(Math.min(...vs) - b.min[a]!).toBeGreaterThan(-1e-9);
      expect(b.max[a]! - Math.max(...vs)).toBeGreaterThan(-1e-9);
      expect(Math.min(...vs) - b.min[a]!).toBeLessThan(size * 0.15);
      expect(b.max[a]! - Math.max(...vs)).toBeLessThan(size * 0.15);
    }
    expect(Math.min(...g.positions.filter((_, i) => i % 3 === 2))).toBeCloseTo(0, 9);
    // Every edge is used once in each direction: no gaps, and every triangle faces outwards.
    const at = (i: number) => [0, 1, 2].map((a) => g.positions[i * 3 + a]!.toFixed(6).replace('-0.000000', '0.000000')).join();
    const edges = new Map<string, number>();
    let volume = 0;
    for (let i = 0; i < g.indices.length; i += 3) {
      const t = g.indices.slice(i, i + 3), [p, q, r] = t.map((k) => g.positions.slice(k * 3, k * 3 + 3) as Vec3) as [Vec3, Vec3, Vec3];
      volume += vec3.dot(p, vec3.cross(q, r)) / 6;
      if (new Set(t.map(at)).size < 3) continue;
      t.forEach((k, j) => {
        const a = at(k), c = at(t[(j + 1) % 3]!);
        edges.set(`${a}|${c}`, (edges.get(`${a}|${c}`) ?? 0) + 1);
        edges.set(`${c}|${a}`, (edges.get(`${c}|${a}`) ?? 0) - 1);
      });
    }
    expect([...edges.values()].every((n) => n === 0)).toBe(true);
    expect(volume).toBeGreaterThan(0);
  });
});
