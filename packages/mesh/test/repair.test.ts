import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { checkMesh, findScars, connect, flatBase, cutAtPlane, likeOf, loadEngine, makeRoom, MeshError, partPicture, repairPart, volume, type Engine } from '../src';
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

  it('gives the new skin the colour around it', () => {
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

  it('has nothing to do where nothing was cut', () => {
    const { part } = cutFrom(engine.Manifold.sphere(10, 32), engine.Manifold.cube([1, 1, 1]).translate([50, 0, 0]));
    expect(findScars(part)).toEqual([]);
    expect(() => repairPart(engine, part, { aroundMm: 1, places: [0] })).toThrow('no longer there');
  });
});
