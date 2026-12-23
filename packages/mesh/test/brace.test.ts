import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { braceDefaults, propDefaults, shellWayDefaults, standDefaults } from '../../defaults/src/index';
import { braceFor, checkMesh, connect, hiddenSide, loadEngine, standing, turnedTo, uprightWay, volume, type Engine, type TriMesh, type Upright, type Vec3 } from '../src';
import { hanging } from '../src/brace';
import type { Local } from '../src/cut';

let engine: Engine, part: Local, r: Upright;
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
/** Half a flattened ball, open to below, hollow inside with a flat ceiling, as a cut shell has it. */
const shell = (): Local => {
  const M = engine.Manifold, ball = (a: number, b: number): Manifold => M.sphere(1, 96).scale([a, a, b]);
  return partOf(ball(45, 20).subtract(ball(40, 16).trimByPlane([0, 0, -1], -9)).trimByPlane([0, 0, 1], 0), ([x, y, z], n) => z < 0.01 || (n[2] < 0 && (x * x + y * y) / 41 ** 2 + (z / 17) ** 2 < 1));
};
const run = (p: Local, keepOff: Uint8Array | null = null) => uprightWay(engine, p, stand, shellWayDefaults, braceDefaults, props, keepOff);
beforeAll(async () => { engine = await loadEngine(); part = shell(); r = run(part); }, 120_000);

describe('a dome standing on its edge with a brace', () => {
  it('leans so that it carries itself, and says so', () => {
    expect(r.worth, r.words).toBe(true);
    expect(r.carriesItself).toBe(true);
    expect(r.words).toMatch(/without support.*Not tested in print/);
    expect(Math.abs(r.look!.down[2])).toBeLessThan(Math.sin((25.5 * Math.PI) / 180));
    expect(r.look!.fails.high).toBeLessThanOrEqual(braceDefaults.leftMm2);
    for (const other of r.tried) expect(r.look!.cost).toBeLessThanOrEqual(other.cost * 1.5);
  });

  it('would fall over without it, and stands with it against pushes from every side at every height', () => {
    expect(standing(turnedTo(part, r.look!.down), stand).verdict).toBe('falls');
    const { stands, support, mesh } = r.made!;
    expect(stands).toMatchObject({ verdict: 'stands', why: null });
    expect(stands.safety).toBeGreaterThanOrEqual(stand.sure);
    expect(standing(mesh, stand)).toMatchObject({ verdict: 'stands', why: null });
    expect(standing(mesh, stand).bendMm).toBeLessThan(stand.bendMm);
    expect(r.made!.grams).toBeLessThan(10);
    expect(checkMesh(engine, mesh)).toMatchObject({ ready: true, shells: 1 });
    expect(volume(mesh)).toBeCloseTo(volume(part) + volume(support), 0); // nothing of the part is lost
  });

  it('touches the part at its necks and at the lowest edge only, never on finished skin', () => {
    const laid = turnedTo(part, r.look!.down) as Local, body = solidOf(laid), out = hiddenSide(laid)!, { necks, support } = r.made!;
    expect(necks.length).toBeGreaterThanOrEqual(3);
    // Pushed a little toward the part, the brace runs into it at its necks and round the points it stands on, and nowhere else.
    const near = solidOf(support).translate([-0.1 * out[0], -0.1 * out[1], 0]).intersect(body).decompose().filter((m) => m.volume() > 0.01).map((m) => m.boundingBox());
    expect(near.length).toBeGreaterThan(0);
    for (const { min, max } of near) expect(max[2]! < 0.4 || necks.some(({ at }) => Math.hypot(at[0] - (min[0]! + max[0]!) / 2, at[1] - (min[1]! + max[1]!) / 2) < 1), `${min} ${max}`).toBe(true);
    for (const { normal } of necks) expect(normal[0] * out[0] + normal[1] * out[1]).toBeGreaterThan(0.75);
    const kept = new Set(r.made!.mesh.source);
    expect(part.source.filter((s) => s >= 0 && kept.has(s)).length).toBeGreaterThan(0.97 * part.source.filter((s) => s >= 0).length);
  });

  it('is a brace that prints by itself: whole on the plate, with nothing that hangs but its necks', () => {
    const { support, necks } = r.made!, pieces = solidOf(support).decompose();
    expect(pieces.length).toBeLessThanOrEqual(1 + necks.length);
    for (const m of pieces) expect(m.boundingBox().min[2]).toBeCloseTo(0, 2);
    for (const q of hanging(support, new Uint8Array(support.indices.length / 3), braceDefaults.roughDeg, braceDefaults.wideMm)) if (q.z > 0.1) expect(necks.some(({ at }) => Math.hypot(at[0] - q.x, at[1] - q.y, at[2] - q.z) < 3), `${q.x} ${q.y} ${q.z}`).toBe(true);
  });

  it('puts no neck where it is told to keep off, and says when nothing holds', () => {
    const laid = turnedTo(part, r.look!.down) as Local, out = hiddenSide(laid)!, high = Uint8Array.from(middles(laid, ([, , z]) => z > 30), Number);
    const lower = braceFor(engine, laid, out, high, stand, shellWayDefaults, braceDefaults, props);
    for (const { at } of lower?.necks ?? []) expect(at[2]).toBeLessThan(31);
    expect(braceFor(engine, laid, out, new Uint8Array(high.length).fill(1), stand, shellWayDefaults, braceDefaults, props)).toBeNull();
    expect(run(partOf(engine.Manifold.sphere(20, 48), () => false))).toMatchObject({ worth: false, made: null, words: expect.stringMatching(/no wide hidden face/) });
  }, 60_000);
});

describe('what hangs', () => {
  it('counts a ledge at every height, also above another, and leaves out what is narrow', () => {
    const M = engine.Manifold, post = M.cube([10, 10, 60]), ledge = (z: number, wide: number) => M.cube([wide, 10, 4]).translate([10, 0, z]);
    const spots = (m: Manifold) => { const p = partOf(m, () => false); return hanging(p, new Uint8Array(p.indices.length / 3), 70, 1.2).filter((q) => q.z > 1); };
    const two = spots(post.add(ledge(20, 5)).add(ledge(40, 5)));
    for (const z of [20, 40]) expect(two.filter((q) => Math.abs(q.z - z) < 0.01).length * 0.16).toBeGreaterThan(40);
    expect(spots(post.add(ledge(20, 0.6)))).toHaveLength(0);
  });
});
