/** The support of our own for a part that leans, and when leaning is worth it (W-65): on parts made here, judged by geometry. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { braceDefaults, goalWayDefaults, leaningDefaults, propDefaults, shellWayDefaults, splitterDefaults, standDefaults } from '../../defaults/src/index';
import { checkMesh, connect, goalWays, hanging, holdLeaning, loadEngine, looksBetter, looksCount, mirrored, pairsOf, restsHidden, showing, standing, turnedTo, volume, type Engine, type GoalWay, type LeaningSizes, type ShellSupport, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';
import { withoutSpikes } from '../src/shellWay';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const stand = { ...standDefaults.sizes, ...standDefaults.filaments.PLA }, props = { ...propDefaults.sizes, ...propDefaults.filaments.PLA }, S = goalWayDefaults, LAY = { ...splitterDefaults.wayUp, ...splitterDefaults.layWay };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }));
const corners = ({ positions: p, indices: x }: TriMesh, t: number): [Vec3, Vec3, Vec3] => [0, 1, 2].map((k) => [...p.subarray(3 * x[3 * t + k]!, 3 * x[3 * t + k]! + 3)]) as [Vec3, Vec3, Vec3];
/** `cut`: where a cut made a face, by the middle of its triangles. */
const partOf = (m: Manifold, cut: (x: number, y: number, z: number) => boolean): Local => {
  const g = m.getMesh(), mesh = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) });
  return { ...mesh, source: Int32Array.from({ length: mesh.indices.length / 3 }, (_, t) => { const c = corners(mesh, t); return cut(...([0, 1, 2].map((k) => (c[0][k]! + c[1][k]! + c[2][k]!) / 3) as Vec3)) ? -1 : t; }) };
};
/** Half a flattened ball with its cut face down: an eye, or a belly. */
const lens = (wide: number, high: number): Local => partOf(engine.Manifold.sphere(1, 96).scale([wide, wide, high]).trimByPlane([0, 0, 1], 0).refineToLength(wide / 12), (_x, _y, z) => z < 0.01);
/** A body: a long lens with two pins on its cut face, which stand out of it. */
const body = (): Local => { const M = engine.Manifold, pin = M.cylinder(6, 4, 4, 32).translate([0, 0, -5]); return partOf(M.sphere(1, 96).scale([24, 32, 26]).trimByPlane([0, 0, 1], 0).add(pin.translate([0, 14, 0])).add(pin.translate([0, -14, 0])).refineToLength(4), (_x, _y, z) => z < 0.01); };
const leaning = (deg: number): Vec3 => [0, Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180)];
const hold = (part: Local, down: Vec3, over: Partial<LeaningSizes> = {}, rough = false): { laid: Local; made: ShellSupport | null } => { const laid = { ...part, positions: turnedTo(part, down).positions }; return { laid, made: holdLeaning(engine, laid, Uint8Array.from(part.source, (s) => Number(s === -1)), null, stand, shellWayDefaults, props, { ...leaningDefaults, ...over }, rough) }; };

describe('a support of our own for a part that leans', () => {
  for (const [name, make, deg] of [['an eye', () => lens(11, 7), 45], ['a body with pins', body, 45]] as const) describe(name, () => {
    let part: Local, laid: Local, made: ShellSupport;
    beforeAll(() => { part = make(); const r = hold(part, leaning(deg)); laid = r.laid; made = r.made!; }, 60_000);
    it('is made, closed, and in one piece with the part, of which nothing is lost', () => {
      expect(made).not.toBeNull();
      expect(checkMesh(engine, made.support)).toMatchObject({ ready: true });
      expect(checkMesh(engine, made.mesh)).toMatchObject({ ready: true, shells: 1 });
      expect(volume(made.mesh)).toBeCloseTo(volume(laid) + volume(made.support), 0);
      expect(made.leftMm2).toBeLessThanOrEqual(leaningDefaults.leftMm2);
    });
    it('stands while it prints, where the part alone would not', () => {
      expect(standing(laid, stand).verdict).not.toBe('stands');
      expect(made.stands.verdict).toBe('stands');
      expect(standing(made.mesh, { ...stand, tipMm2: leaningDefaults.tipMm2 }).verdict).toBe('stands');
    });
    it('prints without support itself: all of it stands on the plate, and nothing hangs but its necks', () => {
      for (const m of solidOf(made.support).decompose()) expect(m.boundingBox().min[2]).toBeCloseTo(0, 2);
      for (const q of hanging(made.support, new Uint8Array(made.support.indices.length / 3), braceDefaults.roughDeg, braceDefaults.wideMm)) if (q.z > 0.1) expect(made.necks.some(({ at }) => Math.hypot(at[0] - q.x, at[1] - q.y, at[2] - q.z) < 3), `${q.x} ${q.y} ${q.z}`).toBe(true);
    });
    it('touches hidden faces only, at its necks, and one layer round the foot', () => {
      const support = solidOf(made.support), whole = solidOf(laid);
      expect(made.necks.length).toBeGreaterThanOrEqual(3);
      const near = support.intersect(whole.translate([0, 0, -0.1])).decompose().filter((m) => m.volume() > 0.01).map((m) => m.boundingBox());
      for (const { min, max } of near) expect(max[2]! < 0.4 || made.necks.some(({ at }) => Math.hypot(at[0] - (min[0]! + max[0]!) / 2, at[1] - (min[1]! + max[1]!) / 2) < 1), `${min} ${max}`).toBe(true);
      // Skin that shows, as a thin sheet of its own lying just outside the part: nothing of the support is in it above the first layers.
      let seen = 0;
      for (let t = 0; t < laid.source.length; t++) {
        if (laid.source[t] === -1) continue;
        const [a, b, c] = corners(laid, t), n = [0, 1, 2].map((k) => { const [i, j] = [(k + 1) % 3, (k + 2) % 3]; return (b[i]! - a[i]!) * (c[j]! - a[j]!) - (b[j]! - a[j]!) * (c[i]! - a[i]!); }), l = Math.hypot(...n), at = [0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3 + (0.05 * n[k]!) / l) as Vec3;
        if (at[2] < 0.4) continue;
        seen++;
        expect(made.necks.some(({ at: q }) => Math.hypot(q[0] - at[0], q[1] - at[1], q[2] - at[2]) < 0.5), `a neck at skin that shows, ${at}`).toBe(false);
        if (at[2] < 12 && support.intersect(engine.Manifold.cube([0.06, 0.06, 0.06], true).translate(at)).volume() > 1e-6) throw new Error(`The support touches skin that shows at ${at}.`);
      }
      expect(seen).toBeGreaterThan(100);
    }, 60_000);
    it('is about the same when it is only tried, which is what the costs are worked out with', () => {
      const rough = hold(part, leaning(deg), {}, true).made!;
      expect(rough.stands.verdict).toBe('stands');
      expect(rough.grams / made.grams).toBeGreaterThan(0.7);
      expect(rough.grams / made.grams).toBeLessThan(1.4);
    }, 60_000);
  });
  it('puts something under every tip that would start in the air, such as the corner of a square peg', () => {
    const peg = (x: number, y: number, turn: number): Manifold => engine.Manifold.cube([7, 7, 6], true).rotate([0, 0, turn]).translate([x, y, -2]);
    // Leaning this little the whole cut face needs walls, and their lines run past the pegs.
    const part = partOf(engine.Manifold.sphere(1, 96).scale([24, 32, 26]).trimByPlane([0, 0, 1], 0).add(peg(3, 15, 60)).add(peg(-6, -10, 75)).refineToLength(4), (_x, _y, z) => z < 0.01), { laid, made } = hold(part, leaning(28)), { positions: p, indices: x } = laid;
    const lowest = new Uint8Array(p.length / 3).fill(1), support = solidOf(made!.support);
    for (let i = 0; i < x.length; i++) for (const o of [1, 2]) if (p[3 * x[i - (i % 3) + ((i + o) % 3)]! + 2]! <= p[3 * x[i]! + 2]!) lowest[x[i]!] = 0;
    const tips = [...lowest.keys()].filter((i) => lowest[i] && p[3 * i + 2]! > 1);
    expect(tips.length).toBeGreaterThanOrEqual(2);
    // Less than two layers below it.
    for (const i of tips) expect(support.intersect(engine.Manifold.cylinder(0.4, 0.45).translate([p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]! - 0.4])).isEmpty(), `nothing under ${p.subarray(3 * i, 3 * i + 3)}`).toBe(false);
    // And no thin post is left standing beside the walls.
    expect(withoutSpikes(engine, support, props.padMm, made!.necks.map((q) => q.at), (m) => m).gone).toEqual([]);
  }, 60_000);
  it('gets finer with a small part, which has no room for the walls of a shell', () => {
    const part = lens(8, 5);
    expect(hold(part, leaning(45)).made).not.toBeNull();
    expect(hold(part, leaning(45), { leastShare: 1 }).made).toBeNull();
  }, 60_000);
  it('holds nothing that has no hidden face', () => {
    expect(hold({ ...lens(11, 7), source: new Int32Array(lens(11, 7).source.length).map((_, t) => t) }, leaning(45)).made).toBeNull();
  }, 60_000);
});

describe('whether leaning is worth it', () => {
  const way = (over: Partial<GoalWay>): GoalWay => ({ down: [0, 0, -1], grams: 0, marksMm2: 0, underMm2: 0, stepsMm2: 0, stepsUnderMm2: 0, looksMm2: 0, heightMm: 10, firm: true, along: 1, costMm3: 0, ...over }) as GoalWay;
  it('takes a clear gain only: a thumbnail of skin at least, and two fifths of what spoils the look', () => {
    const usual = way({ looksMm2: 1000 });
    expect(looksBetter([way({ looksMm2: 500 })], [usual], S, 0)).toBe(true);
    expect(looksBetter([way({ looksMm2: 700 })], [usual], S, 0)).toBe(false); // less than two fifths
    expect(looksBetter([way({ looksMm2: 0 })], [way({ looksMm2: 100 })], S, 0)).toBe(false); // hardly to be seen
    // Its support has a price, and marks where people look may hardly grow.
    expect(looksBetter([way({ looksMm2: 580 })], [usual], S, 60 / S.gramMm2)).toBe(false);
    expect(looksBetter([way({ looksMm2: 100, marksMm2: 50 })], [usual], S, 0)).toBe(false);
    expect(looksBetter([way({ looksMm2: 100, marksMm2: 50, underMm2: 50 })], [usual], S, 0)).toBe(true);
    expect(looksCount({ looksMm2: 100, grams: 2 }, S)).toBe(100 + 2 * S.gramMm2);
  });
  it('finds a lean for an eye that lies flat, and none for a flat plate', () => {
    const eye = lens(14, 8), shows = showing(eye, -50, S), g = goalWays(eye, shows, [0, 0, -1], LAY, stand, S);
    expect(g.usual.stepsMm2).toBeGreaterThan(200);
    expect(g.leans.length).toBeGreaterThan(0);
    for (const w of g.leans) {
      expect(looksBetter([w], [g.usual], S, 0)).toBe(true);
      expect(restsHidden(eye, shows, w.down, stand.firstLayerMm)).toBe(true);
      expect(w.stepsMm2).toBeLessThan(0.4 * g.usual.stepsMm2);
    }
    const plate = partOf(engine.Manifold.cube([30, 20, 4]), (_x, _y, z) => z < 0.01);
    expect(goalWays(plate, showing(plate, -50, S), [0, 0, -1], LAY, stand, S).leans).toEqual([]);
  }, 60_000);
  it('never lets skin that shows lie on the plate', () => {
    const eye = lens(11, 7), shows = showing(eye, -50, S);
    expect(restsHidden(eye, shows, [0, 0, -1], stand.firstLayerMm)).toBe(true);
    expect(restsHidden(eye, shows, [0, 0, 1], stand.firstLayerMm)).toBe(false);
  });
});

describe('thin posts that are left where the part cuts a wall free', () => {
  it('are taken out, but not walls, short ends, what carries something wider, or what a neck stands on', () => {
    const box = (x: number, wide: number, deep: number, from: number, to: number): Manifold => engine.Manifold.cube([wide, deep, to - from]).translate([x, 0, from]);
    const foot = box(0, 60, 4, 0, 1.2), wall = box(2, 8, 0.8, 1, 20), spike = box(14, 0.8, 1, 1, 9), short = box(20, 0.8, 1, 1, 2.5), stem = box(26, 0.8, 1, 1, 9), head = box(24, 5, 3, 8.9, 12), held = box(36, 0.8, 1, 1, 9), onWall = box(4, 0.8, 0.8, 19.9, 25);
    const all = engine.Manifold.union([foot, wall, spike, short, stem, head, held, onWall]), own = <S extends Manifold>(m: S): S => m, { support, gone } = withoutSpikes(engine, all, 1.2, [[36.4, 0.5, 9]], own);
    const at = (z: number): number[] => support.slice(z).decompose().map((c) => Math.round(c.bounds().min[0]!)).sort((a, b) => a - b);
    expect(support.status()).toBe('NoError');
    expect(gone).toHaveLength(2);
    expect(at(2)).toEqual([2, 20, 26, 36]);
    expect(at(10)).toEqual([2, 24]);
    expect(at(22)).toEqual([]);
    expect(support.volume()).toBeCloseTo(all.volume() - 0.8 * 7.7 - 0.8 * 0.8 * 4.6, 0);
  });
});

describe('parts that belong together', () => {
  const at = (m: TriMesh, move: Vec3, flip = false): TriMesh => ({ positions: m.positions.map((v, i) => (flip && i % 3 === 0 ? -v : v) + move[i % 3]!), indices: flip ? Uint32Array.from(m.indices, (_, i) => m.indices[i - (i % 3) + [0, 2, 1][i % 3]!]!) : m.indices });
  it('are found when they are mirrored, and across what', () => {
    const arm = partOf(engine.Manifold.cylinder(30, 6, 3, 32).rotate([20, 30, 0]), () => false), n = mirrored(at(arm, [20, 0, 0]), at(arm, [-20, 0, 0], true))!;
    expect(Math.abs(n[0])).toBeGreaterThan(0.99);
    // Not when one is not turned over, is larger, or is something else.
    expect(mirrored(at(arm, [20, 0, 0]), at(arm, [-20, 0, 0]))).toBeNull();
    expect(mirrored(at(arm, [20, 0, 0]), at(partOf(engine.Manifold.cylinder(30, 9, 5, 32).rotate([20, 30, 0]), () => false), [-20, 0, 0], true))).toBeNull();
    expect(mirrored(at(arm, [20, 0, 0]), at(lens(11, 7), [-20, 0, 0], true))).toBeNull();
  });
  it('are a pair only side by side, and each once', () => {
    const arm = partOf(engine.Manifold.cylinder(30, 6, 3, 32).rotate([20, 30, 0]), () => false), up = (m: TriMesh): TriMesh => ({ positions: m.positions.map((v, i) => (i % 3 === 2 ? -v : v)), indices: Uint32Array.from(m.indices, (_, i) => m.indices[i - (i % 3) + [0, 2, 1][i % 3]!]!) });
    const right = at(arm, [20, 0, 0]), left = at(arm, [-20, 0, 0], true);
    expect(pairsOf([right, lens(11, 7), left, left])).toEqual([[0, 2]]);
    // Mirrored, but one above the other.
    const above = at(arm, [0, 0, 40]);
    expect(Math.abs(mirrored(above, up(above))![2])).toBeGreaterThan(0.99);
    expect(pairsOf([above, up(above)])).toEqual([]);
  });
});
