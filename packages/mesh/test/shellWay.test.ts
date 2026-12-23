import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { propDefaults, shellWayDefaults, standDefaults } from '../../defaults/src/index';
import { checkMesh, connect, loadEngine, shellWay, turnedTo, volume, type Engine, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const stand = { ...standDefaults.sizes, ...standDefaults.filaments.PLA }, props = { ...propDefaults.sizes, ...propDefaults.filaments.PLA };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }));
type Face = (at: Vec3, normal: Vec3) => boolean;
const middles = ({ positions: p, indices: x }: TriMesh, is: Face): boolean[] => Array.from({ length: x.length / 3 }, (_, t) => {
  const [a, b, c] = [0, 1, 2].map((k) => [...p.subarray(3 * x[3 * t + k]!, 3 * x[3 * t + k]! + 3)]) as [number[], number[], number[]], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!);
  const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l = Math.hypot(...n);
  return is(a.map((v, k) => (v + b[k]! + c[k]!) / 3) as Vec3, n.map((v) => v / l) as Vec3);
});
const partOf = (m: Manifold, cut: Face): Local => {
  const g = m.getMesh(), { positions, indices } = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) });
  return { positions, indices, source: Int32Array.from(middles({ positions, indices }, cut), (hid, t) => (hid ? -1 : t)) };
};
/** A dome open to below: a flattened ball, `wide` and `high`, less a smaller one, with its cut face inside and under it. */
const dome = (wide: number, high: number, wall: number): Manifold => {
  const M = engine.Manifold, ball = (a: number, b: number): Manifold => M.sphere(1, 96).scale([a, a, b]);
  return ball(wide, high).subtract(ball(wide - 2 * wall, high - wall)).trimByPlane([0, 0, 1], 0);
};
const insideOf = (wide: number, high: number): Face => ([x, y, z], n) => z < 0.01 || (n[2] < 0 && (x * x + y * y) / wide ** 2 + (z / high) ** 2 < 1);
const shell = (): Local => partOf(dome(35, 14, 4), insideOf(32, 12));
const run = (part: Local, over: { tiltDeg?: number } = {}, keepOff: Uint8Array | null = null) => shellWay(engine, part, stand, { ...shellWayDefaults, ...over }, props, keepOff);

describe('a dome printed tilted', () => {
  it('tilts a flat dome by the angle asked for, and says what is won', () => {
    const part = shell();
    for (const tiltDeg of [45, 40]) {
      const r = run(part, { tiltDeg });
      expect(r.worth, r.words).toBe(true);
      expect(r.open!.down[2]).toBeCloseTo(-1, 3);
      expect((Math.acos(-r.tilted!.down[2]) * 180) / Math.PI).toBeCloseTo(tiltDeg, 1);
      expect(r.tilted!.flatMm2).toBeLessThan(0.7 * r.open!.flatMm2);
      expect(r.tilted!.stepMm).toBeLessThan(r.open!.stepMm);
      expect(r.words).toMatch(/Not tested in print/);
    }
  }, 60_000);

  it('holds it with walls that touch the part at their necks only, all in the hidden face', () => {
    const part = shell(), r = run(part), { mesh, support, necks, marks, stands, leftMm2, grams } = r.made!, laid = turnedTo(part, r.tilted!.down), body = solidOf(laid);
    expect(checkMesh(engine, mesh)).toMatchObject({ ready: true, shells: 1 });
    expect(volume(mesh)).toBeCloseTo(volume(laid) + volume(support), 0); // nothing of the part is lost
    expect(stands.verdict).toBe('stands');
    expect(leftMm2).toBe(0);
    expect(grams).toBeGreaterThan(0.5);
    expect(necks.length).toBeGreaterThanOrEqual(3);
    // Lift the support by half a layer: it then runs into the part at its necks and round the foot of the rim, and nowhere else.
    const near = solidOf(support).intersect(body.translate([0, 0, -0.1])).decompose().filter((m) => m.volume() > 0.01).map((m) => m.boundingBox());
    for (const { min, max } of near) expect(max[2]! < 0.4 || necks.some(({ at }) => Math.hypot(at[0] - (min[0]! + max[0]!) / 2, at[1] - (min[1]! + max[1]!) / 2) < 1), `${min} ${max}`).toBe(true);
    expect(marks.finishedMm2).toBeLessThan(shellWayDefaults.marksShare * (r.open!.flatMm2 - r.tilted!.flatMm2));
    // Every triangle of the finished surface that the support does not reach is still known by its number, and the support has none.
    const kept = new Set(mesh.source);
    expect(part.source.filter((s) => s >= 0 && kept.has(s)).length).toBeGreaterThan(0.95 * part.source.filter((s) => s >= 0).length);
  }, 60_000);

  it('puts no neck where it is told to keep off', () => {
    const part = shell(), right = middles(part, ([x]) => x > 0), keepOff = Uint8Array.from(right, Number), r = run(part, {}, keepOff), laid = turnedTo(part, r.tilted!.down);
    expect(run(part).made!.necks.length).toBeGreaterThan(0);
    for (const { at } of r.made?.necks ?? []) {
      let best = Infinity, tri = -1;
      middles(laid, () => true).forEach((_, t) => {
        const c = [0, 1, 2].map((k) => (laid.positions[3 * laid.indices[3 * t]! + k]! + laid.positions[3 * laid.indices[3 * t + 1]! + k]! + laid.positions[3 * laid.indices[3 * t + 2]! + k]!) / 3), d = Math.hypot(c[0]! - at[0], c[1]! - at[1], c[2]! - at[2]);
        if (d < best) { best = d; tri = t; }
      });
      expect(keepOff[tri]).toBe(0);
    }
  }, 60_000);

  it('is not worth it for half a ball, a part with no hidden face, a small one and a tall one, and says why', () => {
    expect(run(partOf(dome(30, 30, 4), insideOf(26, 26)))).toMatchObject({ worth: false, made: null, words: expect.stringMatching(/some place always faces up/) });
    expect(run(partOf(dome(35, 14, 4), () => false))).toMatchObject({ worth: false, words: expect.stringMatching(/no wide hidden face/) });
    expect(run(partOf(dome(5, 2.5, 1), insideOf(4, 2)))).toMatchObject({ worth: false, words: expect.stringMatching(/only 0\.\d cm²/) });
    expect(run(partOf(engine.Manifold.cylinder(60, 12, 12, 48), ([, , z]) => z < 0.01))).toMatchObject({ worth: false, words: expect.stringMatching(/too high/) });
  }, 60_000);
});
