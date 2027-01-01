import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { surfaceMovement, checkMesh, findScars, smoothSpots, spotAround, connect, flatBase, cutAtPlane, likeOf, loadEngine, makeRoom, MeshError, partPicture, repairPart, volume, type Engine } from '../src';
import { triangleArea } from '../src/topology';
import { TriTree } from '../src/tree';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
/** A part in which the faces of the first solid are those of the model, and all others were made by a cut. */
function cutFrom(model: Manifold, bite: Manifold) {
  const own = model.asOriginal(), m = own.subtract(bite).getMesh(), source = new Int32Array(m.triVerts.length / 3).fill(-1), mesh = own.getMesh();
  for (let r = 0; r < m.runOriginalID.length; r++) if (m.runOriginalID[r] === own.originalID()) for (let t = m.runIndex[r]! / 3; t < m.runIndex[r + 1]! / 3; t++) source[t] = m.faceID[t]!;
  return { part: connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts), source }), original: { positions: Float32Array.from(mesh.vertProperties), indices: Uint32Array.from(mesh.triVerts) } };
}

describe('making a part whole again', () => {
  it('fills a bite out of a ball so that it is a ball again, and leaves the rest alone', () => {
    const { part } = cutFrom(engine.Manifold.sphere(10, 96), engine.Manifold.sphere(5, 48).translate([11, 0, 0]));
    const r = repairPart(engine, part, { aroundMm: 1, places: [0] }), p = r.mesh.positions;
    let worst = 0;
    for (let i = 0; i < p.length; i += 3) worst = Math.max(worst, Math.abs(Math.hypot(p[i]!, p[i + 1]!, p[i + 2]!) - 10));
    expect(worst).toBeLessThan(0.25);
    expect(Math.abs(volume(r.mesh) / engine.Manifold.sphere(10, 96).volume() - 1)).toBeLessThan(0.01);
    expect(checkMesh(engine, r.mesh).issues).toEqual([]);
    expect(r.mesh.source).not.toContain(-1);
    // What was further away is where it was.
    const old = new TriTree(part.positions, part.indices);
    let moved = 0;
    r.mesh.source.forEach((s, t) => { if (s >= 0) for (let k = 0; k < 3; k++) moved = Math.max(moved, old.nearest(...([0, 1, 2].map((q) => p[3 * r.mesh.indices[3 * t + k]! + q]!) as [number, number, number]), 1)); });
    expect(moved).toBeLessThan(1e-5);
    const strip = r.mesh.source.reduce((n, s, t) => n + (s < 0 ? triangleArea(p, r.mesh.indices, t) : 0), 0);
    expect(strip).toBeLessThan(0.2 * 4 * Math.PI * 100);
  });

  it('leaves no edge where old and new skin meet', () => {
    const { part } = cutFrom(engine.Manifold.sphere(10, 96), engine.Manifold.sphere(5, 48).translate([11, 0, 0])), { mesh } = repairPart(engine, part, { aroundMm: 1, places: [0] });
    const { positions: p, indices: x } = mesh, normal = (t: number): number[] => {
      const [a, b, c] = [0, 1, 2].map((k) => p.subarray(3 * x[3 * t + k]!, 3 * x[3 * t + k]! + 3)), u = [0, 1, 2].map((k) => b![k]! - a![k]!), v = [0, 1, 2].map((k) => c![k]! - a![k]!);
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n);
      return n.map((q) => q / l);
    }, sides = new Map<string, number>();
    let sharpest = 1;
    for (let t = 0; t < mesh.source.length; t++) for (let k = 0; k < 3; k++) {
      const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, e = `${Math.min(a, b)},${Math.max(a, b)}`, o = sides.get(e);
      if (o === undefined) sides.set(e, t);
      else if (mesh.source[t]! < 0 || mesh.source[o]! < 0) sharpest = Math.min(sharpest, normal(t).reduce((s, v, i) => s + v * normal(o)[i]!, 0));
    }
    expect((Math.acos(sharpest) * 180) / Math.PI).toBeLessThan(8);
  });

  it('rounds off a straight cut, also where its face has only long thin triangles', () => {
    const half = cutAtPlane(engine, connect(cutFrom(engine.Manifold.sphere(10, 64), engine.Manifold.cube([1, 1, 1]).translate([50, 0, 0])).part), { normal: [0, 0, 1], point: [0, 0, 6] }).parts.find((q) => q.side === -1)!;
    const r = repairPart(engine, half.mesh as Parameters<typeof repairPart>[1], { aroundMm: 1, places: [0] });
    expect(checkMesh(engine, r.mesh).issues).toEqual([]);
    expect(r.addedMm3).toBeGreaterThan(0.5 * (engine.Manifold.sphere(10, 64).volume() - half.volumeMm3));
  });

  it('stays beside the cut on a model of a few large triangles', () => {
    const cone = engine.Manifold.cylinder(40, 20, 4, 24), half = cutAtPlane(engine, cutFrom(cone, engine.Manifold.cube([1, 1, 1]).translate([50, 0, 0])).part, { normal: [0, 0, 1], point: [0, 0, 20] }).parts.find((q) => q.side === -1)!;
    const r = repairPart(engine, half.mesh as Parameters<typeof repairPart>[1], { aroundMm: 2.5, places: [0] }), p = r.mesh.positions;
    expect(checkMesh(engine, r.mesh).issues).toEqual([]);
    expect(r.addedMm3).toBeGreaterThan(100);
    // A flat side counts as flat whatever its triangles look like: else this became a balloon.
    const thin = repairPart(engine, half.mesh as Parameters<typeof repairPart>[1], { aroundMm: 1, places: [0] }).mesh.positions;
    expect(thin.reduce((m, v, i) => (i % 3 === 2 ? Math.max(m, v) : m), 0)).toBeLessThan(30);
    r.mesh.source.forEach((s, t) => { if (s < 0) for (let k = 0; k < 3; k++) expect(p[3 * r.mesh.indices[3 * t + k]! + 2]!).toBeGreaterThan(15); });
  });

  it('gives the new skin the color around it', () => {
    const { part, original } = cutFrom(engine.Manifold.sphere(10, 96), engine.Manifold.sphere(5, 48).translate([11, 0, 0])), n = original.indices.length / 3;
    const red = Uint8Array.from({ length: 3 * n }, (_, i) => [200, 20, 40][i % 3]!), points = Uint8Array.from({ length: original.positions.length }, (_, i) => [200, 20, 40][i % 3]!);
    const { mesh, newTriangles } = repairPart(engine, part, { aroundMm: 1, places: [0] }, red)!;
    expect(mesh.source.filter((s) => likeOf(s) >= 0).length).toBe(newTriangles);
    const seen = partPicture(mesh, original, { colours: points });
    expect(seen.cut.indices.length).toBe(0);
    expect(seen.indices.length).toBe(mesh.indices.length);
    expect(new Set(Array.from({ length: seen.colours!.length / 3 }, (_, i) => seen.colours!.subarray(3 * i, 3 * i + 3).join()))).toEqual(new Set(['200,20,40']));
  });

  it('makes room for it in what held it, and only there', () => {
    const ball = engine.Manifold.sphere(10, 96), hand = engine.Manifold.sphere(5, 48).translate([11, 0, 0]), { part } = cutFrom(ball, hand), held = cutFrom(hand, engine.Manifold.cube([1, 1, 1]).translate([50, 0, 0])).part;
    const { mesh } = repairPart(engine, part, { aroundMm: 1, places: [0] }), r = makeRoom(engine, held, mesh)!;
    expect(volume(r.mesh) + r.removedMm3).toBeCloseTo(hand.volume(), 1);
    expect(Math.abs(r.removedMm3 / hand.intersect(ball).volume() - 1)).toBeLessThan(0.05);
    expect([r.loose, r.lost]).toEqual([0, 0]);
    expect(r.mesh.source).toContain(-1);
    expect(checkMesh(engine, r.mesh).issues).toEqual([]);
    expect(makeRoom(engine, r.mesh, mesh)).toBeNull(); // now they fit
  });

  it('never loses a body without saying so when it makes room', () => {
    const whole = (s: Manifold): ReturnType<typeof cutFrom>['part'] => cutFrom(s, engine.Manifold.cube([1, 1, 1]).translate([500, 0, 0])).part, both = (a: Manifold, b: Manifold): Manifold => a.add(b);
    // A thin plate of which only a corner is touched stays, although it is thin everywhere.
    const plate = engine.Manifold.cube([60, 60, 0.2]), cube = engine.Manifold.cube([10, 10, 10]).translate([0, 0, 5]), corner = makeRoom(engine, whole(both(plate, cube)), whole(engine.Manifold.cube([4, 4, 2], true)))!;
    expect(volume(corner.mesh) + corner.removedMm3).toBeCloseTo(plate.volume() + cube.volume(), 1);
    expect([corner.loose, corner.lost]).toEqual([0, 0]);
    // One body cut in two, and another one swallowed: both are said.
    const bar = engine.Manifold.cube([40, 4, 4], true), bead = engine.Manifold.sphere(1, 24).translate([0, 5, 0]), cut = makeRoom(engine, whole(both(bar, bead)), whole(engine.Manifold.cube([6, 20, 20], true)))!;
    expect([cut.loose, cut.lost]).toEqual([1, 1]);
  });

  it('fills the places that were chosen, and knows the one the part stands on', () => {
    const body = engine.Manifold.cylinder(30, 10, 6, 64), bite = engine.Manifold.sphere(3, 32).translate([8, 0, 16]), { part } = cutFrom(body, bite), stood = flatBase(engine, part, { at: 2, upTo: 2 }).mesh, scars = findScars(stood);
    expect(scars.map((s) => s.floor)).toEqual([true, false]);
    const { mesh } = repairPart(engine, stood, { aroundMm: 1, places: [1] });
    expect(checkMesh(engine, mesh).issues).toEqual([]);
    expect(findScars(mesh).map((s) => [s.floor, Math.round(s.areaMm2)])).toEqual([[true, Math.round(scars[0]!.areaMm2)]]);
    expect(mesh.positions.reduce((m, v, i) => (i % 3 === 2 ? Math.min(m, v) : m), Infinity)).toBeCloseTo(2, 4);
  });

  it('leaves a bead alone that lies in the strip altogether', () => {
    const ball = engine.Manifold.sphere(10, 64), bead = engine.Manifold.sphere(0.5, 16).translate([0, 0, 10.6]), bite = engine.Manifold.sphere(4, 32).translate([0, 0, 11.2]), { part } = cutFrom(ball.add(bead.translate([0, 3.9, 0])), bite);
    const shells = checkMesh(engine, part).shells, places = findScars(part).map((_, i) => i), { mesh } = repairPart(engine, part, { aroundMm: 2.5, places });
    expect(shells).toBe(2);
    expect(checkMesh(engine, mesh)).toMatchObject({ shells: 2, issues: [] });
  });

  it('comes to an end on boxes of few triangles, and never grows spikes', () => {
    let seed = 7, made = 0;
    const u = (a: number, b: number): number => a + ((b - a) * (seed = (seed * 48271) % 2147483647)) / 2147483647;
    const boxes: [[number, number, number], number, [number, number, number]][] = [[[20, 20, 20], 6, [10, 10, 10]], [[13.7, 36.8, 36.5], 3.1, [6.85, 5.8, 13.4]], [[24.1, 16.3, 25.1], 3.5, [12.05, -2.9, -2]]];
    for (let i = 0; i < 9; i++) {
      const d: [number, number, number] = [u(10, 30), u(10, 30), u(10, 30)];
      boxes.push([d, u(2, 5), [d[0] / 2, u(-0.3, 0.3) * d[1], u(-0.3, 0.3) * d[2]]]);
    }
    boxes.forEach(([d, r, at], i) => {
      const { part } = cutFrom(engine.Manifold.cube(d, true), engine.Manifold.sphere(r, 24).translate(at));
      let out: ReturnType<typeof repairPart>;
      try {
        out = repairPart(engine, part, { aroundMm: [5, 2.5, 1][i % 3]!, places: [0] });
      } catch (e) {
        expect(e).toBeInstanceOf(MeshError); // refused in words
        return;
      }
      made++;
      expect(checkMesh(engine, out.mesh).issues).toEqual([]);
      out.mesh.positions.forEach((v, k) => expect(Math.abs(v)).toBeLessThan(d[k % 3]! / 2 + 2 * r + 5));
    });
    expect(made).toBeGreaterThan(6);
  }, 120_000);

  it('gives the same triangles, bit for bit, however it goes about it', () => {
    // The number is that of the way it was done before 2026-12-29, when it was made quicker. A change of what it makes gives another one.
    const { part } = cutFrom(engine.Manifold.sphere(10, 64), engine.Manifold.cube([8, 9, 7], true).rotate([20, 30, 10]).translate([9, 1, 2])), { mesh } = repairPart(engine, part, { aroundMm: 1.3, places: [0] });
    const h = createHash('sha256');
    for (const v of [mesh.positions, mesh.indices, mesh.source]) h.update(Buffer.from(v.slice().buffer));
    expect(h.digest('hex').slice(0, 16)).toBe('2ddaf050a42adf35');
  });

  it('has nothing to do where nothing was cut', () => {
    const { part } = cutFrom(engine.Manifold.sphere(10, 32), engine.Manifold.cube([1, 1, 1]).translate([50, 0, 0]));
    expect(findScars(part)).toEqual([]);
    expect(() => repairPart(engine, part, { aroundMm: 1, places: [0] })).toThrow('no longer there');
  });
});

describe('making a spot smooth', () => {
  /** A body with a bump, the triangle at the top of the bump, and colours: the bump red, the rest blue. */
  const bumped = (body: Manifold, bump: Manifold, bumpAt: [number, number, number], r: number) => {
    const m = body.add(bump).refineToLength(1).getMesh(), mesh = connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }), n = mesh.indices.length / 3, part = { ...mesh, source: Int32Array.from({ length: n }, (_, t) => t) };
    const mid = (t: number) => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + mesh.positions[3 * mesh.indices[3 * t + c]! + k]! / 3, 0));
    const colours = new Uint8Array(3 * n), far = Array.from({ length: n }, (_, t) => Math.hypot(...mid(t).map((v, k) => v - bumpAt[k]!)));
    far.forEach((d, t) => colours.set(d < r + 0.05 ? [220, 20, 20] : [20, 20, 220], 3 * t));
    return { part, colours, mid };
  };
  const highest = (m: { positions: Float32Array }): number => m.positions.reduce((h, v, i) => (i % 3 === 2 ? Math.max(h, v) : h), -Infinity);
  const red = (m: { source: Int32Array }, colours: Uint8Array): number => m.source.reduce((n, s) => n + Number(colours[3 * (s >= 0 ? s : likeOf(s))]! > 100), 0);

  it('takes a bump off a ball, with the color from around it or with its own', () => {
    const { part, colours, mid } = bumped(engine.Manifold.sphere(20, 96), engine.Manifold.sphere(2, 32).translate([0, 0, 20]), [0, 0, 20], 2), n = part.source.length;
    const top = part.source.reduce((b, t) => (mid(t)[2]! > mid(b)[2]! ? t : b), 0), spot = { triangle: top, radiusMm: 6 };
    expect(highest(part)).toBeGreaterThan(21.9);
    const r = smoothSpots(engine, part, { spots: [spot], keepColours: false }, colours);
    expect(checkMesh(engine, r.mesh).issues).toEqual([]);
    expect(highest(r.mesh)).toBeGreaterThan(19.7);
    expect(highest(r.mesh)).toBeLessThan(20.3);
    expect(r.addedMm3).toBeLessThan(-10);
    expect(red(r.mesh, colours)).toBe(0);
    // Further away nothing moved.
    const kept = new Set(r.mesh.source.filter((s) => s >= 0)), { centre } = spotAround(part, spot);
    for (let t = 0; t < n; t++) if (!kept.has(t)) expect(Math.hypot(...mid(t).map((v, k) => v - centre[k]!))).toBeLessThan(9);
    const own = smoothSpots(engine, part, { spots: [spot], keepColours: true }, colours);
    expect([...own.mesh.positions]).toEqual([...r.mesh.positions]);
    expect(red(own.mesh, colours)).toBeGreaterThan(10);
  });
  it('makes a bump on a flat face of few large triangles flat, and leaves the cut faces alone', () => {
    const box = engine.Manifold.cube([40, 40, 10], true), { part } = cutFrom(box.add(engine.Manifold.sphere(2, 24).translate([0, 0, 5])), engine.Manifold.cube([30, 60, 60]).translate([9, -30, -30]));
    const { positions: p, indices: x } = part, high = (t: number): number => Math.max(...[0, 1, 2].map((k) => p[3 * x[3 * t + k]! + 2]!)), top = part.source.reduce((b, _, t) => (high(t) > high(b) ? t : b), 0);
    const r = smoothSpots(engine, part, { spots: [{ triangle: top, radiusMm: 8 }], keepColours: false });
    expect(checkMesh(engine, r.mesh).issues).toEqual([]);
    expect(highest(r.mesh)).toBeLessThan(5.1);
    expect(findScars(r.mesh).map((s) => Math.round(s.areaMm2))).toEqual(findScars(part).map((s) => Math.round(s.areaMm2)));
    expect(() => smoothSpots(engine, part, { spots: [{ triangle: part.source.indexOf(-1), radiusMm: 0.1 }], keepColours: false })).toThrow('made by a cut');
    expect(() => smoothSpots(engine, part, { spots: [{ triangle: 1e9, radiusMm: 1 }], keepColours: false })).toThrow('no longer there');
  });
});

it('bounds movement across a face when its corners stay connected', () => {
  const before = { positions: Float32Array.of(0,0,0, 1,0,0, 0,1,0), indices: Uint32Array.of(0,1,2) };
  const after = { positions: Float32Array.of(0,0,0, 1,0,0.25, 0,1,0), indices: before.indices.slice() };
  expect(surfaceMovement(before, after)).toBe(0.25);
});

it.each(['ball', 'rounded box'])('bounds movement tightly across 24 spots on a %s', (shape) => {
  const M = engine.Manifold;
  const solid = shape === 'ball' ? M.sphere(20, 128) : M.cube([40, 30, 20], true).minkowskiSum(M.sphere(4, 48));
  const g = solid.getMesh(), before = connect({ positions: Float32Array.from(g.vertProperties), indices: g.triVerts });
  const spots = Array.from({ length: 24 }, (_, i) => ({ triangle: Math.floor(i * before.indices.length / 72), radiusMm: 3 }));
  const { mesh } = smoothSpots(engine, before, { spots, keepColours: false });
  let sample = 0;
  for (const [from, to] of [[before, mesh], [mesh, before]] as const) {
    const tree = new TriTree(to.positions, to.indices), p = from.positions, x = from.indices;
    for (let t = 0; t < x.length; t += 3) {
      const a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!;
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4 - i; j++) {
        const at = (k: number) => (i * p[a + k]! + j * p[b + k]! + (4 - i - j) * p[c + k]!) / 4;
        sample = Math.max(sample, tree.nearest(at(0), at(1), at(2)));
      }
    }
  }
  const bound = surfaceMovement(before, mesh);
  expect(bound).toBeGreaterThanOrEqual(sample);
  expect(bound).toBeLessThanOrEqual(sample + 0.05);
});

it('bounds the distance at an edge midpoint after smoothing a spot', () => {
  const before = connect({
    positions: Float32Array.of(-10,10,0, 10,10,0, 10,10,20, -10,10,20, -10,-10,0, 10,-10,0, 10,-10,20, -10,-10,20),
    indices: Uint32Array.of(0,3,2, 0,2,1, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7),
  });
  const { mesh } = smoothSpots(engine, before, { spots: [{ triangle: 0, radiusMm: 10 }], keepColours: false });
  const distance = new TriTree(mesh.positions, mesh.indices).nearest(-10, 10, 10);
  expect(distance).toBeCloseTo(1.355983, 5);
  const bound = surfaceMovement(before, mesh);
  expect(bound).toBeGreaterThanOrEqual(distance);
  expect(bound).toBeLessThan(1.61);
  expect(surfaceMovement(before, before)).toBe(0);
});
