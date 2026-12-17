import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { checkMesh, connect, cutAtPlane, likeOf, loadEngine, makeRoom, partPicture, repairPart, volume, type Engine } from '../src';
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
    const r = repairPart(engine, part, { aroundMm: 1 })!, p = r.mesh.positions;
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
    const { part } = cutFrom(engine.Manifold.sphere(10, 96), engine.Manifold.sphere(5, 48).translate([11, 0, 0])), { mesh } = repairPart(engine, part, { aroundMm: 1 })!;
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
    const r = repairPart(engine, half.mesh as Parameters<typeof repairPart>[1], { aroundMm: 1 })!;
    expect(checkMesh(engine, r.mesh).issues).toEqual([]);
    expect(r.addedMm3).toBeGreaterThan(0.5 * (engine.Manifold.sphere(10, 64).volume() - half.volumeMm3));
  });

  it('stays beside the cut on a model of a few large triangles', () => {
    const cone = engine.Manifold.cylinder(40, 20, 4, 24), half = cutAtPlane(engine, cutFrom(cone, engine.Manifold.cube([1, 1, 1]).translate([50, 0, 0])).part, { normal: [0, 0, 1], point: [0, 0, 20] }).parts.find((q) => q.side === -1)!;
    const r = repairPart(engine, half.mesh as Parameters<typeof repairPart>[1], { aroundMm: 2.5 })!, p = r.mesh.positions;
    expect(checkMesh(engine, r.mesh).issues).toEqual([]);
    expect(r.addedMm3).toBeGreaterThan(100);
    // A flat side counts as flat whatever its triangles look like: else this became a balloon.
    const thin = repairPart(engine, half.mesh as Parameters<typeof repairPart>[1], { aroundMm: 1 })!.mesh.positions;
    expect(thin.reduce((m, v, i) => (i % 3 === 2 ? Math.max(m, v) : m), 0)).toBeLessThan(30);
    r.mesh.source.forEach((s, t) => { if (s < 0) for (let k = 0; k < 3; k++) expect(p[3 * r.mesh.indices[3 * t + k]! + 2]!).toBeGreaterThan(15); });
  });

  it('gives the new skin the colour around it', () => {
    const { part, original } = cutFrom(engine.Manifold.sphere(10, 96), engine.Manifold.sphere(5, 48).translate([11, 0, 0])), n = original.indices.length / 3;
    const red = Uint8Array.from({ length: 3 * n }, (_, i) => [200, 20, 40][i % 3]!), points = Uint8Array.from({ length: original.positions.length }, (_, i) => [200, 20, 40][i % 3]!);
    const { mesh, newTriangles } = repairPart(engine, part, { aroundMm: 1 }, red)!;
    expect(mesh.source.filter((s) => likeOf(s) >= 0).length).toBe(newTriangles);
    const seen = partPicture(mesh, original, { colours: points });
    expect(seen.cut.indices.length).toBe(0);
    expect(seen.indices.length).toBe(mesh.indices.length);
    expect(new Set(Array.from({ length: seen.colours!.length / 3 }, (_, i) => seen.colours!.subarray(3 * i, 3 * i + 3).join()))).toEqual(new Set(['200,20,40']));
  });

  it('makes room for it in what held it, and only there', () => {
    const ball = engine.Manifold.sphere(10, 96), hand = engine.Manifold.sphere(5, 48).translate([11, 0, 0]), { part } = cutFrom(ball, hand), held = cutFrom(hand, engine.Manifold.cube([1, 1, 1]).translate([50, 0, 0])).part;
    const { mesh } = repairPart(engine, part, { aroundMm: 1 })!, r = makeRoom(engine, held, mesh)!;
    expect(volume(r.mesh) + r.removedMm3).toBeCloseTo(hand.volume(), 1);
    expect(Math.abs(r.removedMm3 / hand.intersect(ball).volume() - 1)).toBeLessThan(0.05);
    expect(r.loose).toBe(0);
    expect(r.mesh.source).toContain(-1);
    expect(checkMesh(engine, r.mesh).issues).toEqual([]);
    expect(makeRoom(engine, r.mesh, mesh)).toBeNull(); // now they fit
  });

  it('has nothing to do where nothing was cut', () => {
    const { part } = cutFrom(engine.Manifold.sphere(10, 32), engine.Manifold.cube([1, 1, 1]).translate([50, 0, 0]));
    expect(repairPart(engine, part, { aroundMm: 1 })).toBeNull();
  });
});
