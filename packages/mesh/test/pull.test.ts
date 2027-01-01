/**
 * Natural parts that come straight off (cleanup 16), on shapes made here: hair that goes round a head and is held by nothing when it is cut
 * by which skin is nearer, a cap on a ball, and what has no way out at all.
 */
import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutPull, loadEngine, MeshError, pegParts, sealed, triangleArea, wrongSkin, type Engine, type PegJoint, type PegOptions, type PullCut, type TriMesh, type Vec3 } from '../src';
import { lockedIn } from '../src/partsCheck';
import { columnsOf, farFrom, frameOf, planAlong, planPulls, pullWays, sheetOf } from '../src/pull';
import { seenFrom } from '../src/unseen';
import { withSolids } from '../src/engine';
import { comesOffWith, depthOf, hangsOver, looseWithRoom, lumpOf, restOver, shadeOf } from '../src/object';
import { TriTree } from '../src/tree';
import { unpinched } from '../src/topology';
import { sphere } from './shapes';

const sizes = { ...splitterDefaults.pull, pegGapMm: splitterDefaults.pegs.gapMm };
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const middle = (m: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0)) as Vec3;
const pick = (m: TriMesh, yes: (c: Vec3) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(yes(middle(m, t))));
/** What the part shares with the rest, pulled out along its way by each of some lengths, mm3: the most. */
function inTheWay(cut: PullCut): number {
  const [part, rest] = [cut.parts.find((p) => p.chosen)!, cut.parts.find((p) => !p.chosen)!].map((p) => solidOf(p.mesh)) as [Manifold, Manifold];
  return Math.max(...[0, 0.3, 1, 1.7, 2.6, 4, 5.8, 7, 8.4, 9.6, 12, 20, 40].map((s) => part.translate([s * cut.way[0], s * cut.way[1], s * cut.way[2]]).intersect(rest).volume()));
}
/** Skin that came to the other side than was chosen, as a share of what was chosen. */
function astray(m: TriMesh, on: Uint8Array, cut: PullCut): number {
  let wrong = 0, all = 0;
  on.forEach((v, t) => { if (v) all += triangleArea(m.positions, m.indices, t); });
  for (const { mesh, chosen } of cut.parts) mesh.source.forEach((s, t) => { if (s >= 0 && !!on[s] !== chosen) wrong += triangleArea(mesh.positions, mesh.indices, t); });
  return wrong / all;
}
const codeOf = (run: () => unknown): string => { try { run(); } catch (e) { return (e as MeshError).code; } return 'cut'; };
const sound = (cut: PullCut): void => { for (const p of cut.parts) expect([checkMesh(engine, p.mesh).ready, sealed(p.mesh)]).toEqual([true, true]); };
/** A head of radius 20 on a neck, as one skin of small triangles. */
const head = (): TriMesh => { const { Manifold: M } = engine, q = M.union([M.sphere(20, 96), M.cylinder(26, 9, 9, 48).translate([0, 0, -40])]).refineToLength(1.2).getMesh(); return connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }); };
/** Boxes, each from one corner to the other, as one skin of small triangles. */
const joinedBoxes = (list: readonly (readonly [Vec3, Vec3])[], mm = 1): TriMesh => { const { Manifold: M } = engine, q = M.union(list.map(([a, b]) => M.cube([b[0] - a[0], b[1] - a[1], b[2] - a[2]]).translate(a))).refineToLength(mm).getMesh(); return connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }); };
/** A block with a lid; from the lid an arm goes down beside the block, and its hook in under an ear of the block. */
const hooked = (ear: number, hook: number): TriMesh => joinedBoxes([[[-20, -15, -20], [20, 15, 0]], [[-20, -15, 0], [26, 15, 4]], [[22, -3, -9 - hook], [26, 3, 1]], [[20.5, -3, -9 - hook], [23, 3, -9]], [[19, -2, -8], [21.5, 2, -8 + ear]]]);

describe('a part that comes straight off', () => {
  it('hair round a head: comes off whole, with a peg along its way, and leaves the face alone', () => {
    const m = head(), hair = pick(m, ([x, y, z]) => Math.hypot(x, y, z) > 19.5 && z > -14 && !(y < -6 && Math.abs(x) < 12 && z < 10)), cut = cutPull(engine, m, hair, sizes);
    expect(cut.parts.map((p) => p.chosen)).toEqual([true, false]);
    sound(cut);
    expect(cut.pegs.length).toBeGreaterThan(0);
    expect(cut.pegs[0]!.widthMm).toBeGreaterThanOrEqual(6);
    expect(inTheWay(cut)).toBeLessThan(0.5);
    expect(astray(m, hair, cut)).toBeLessThan(0.05);
  });

  describe('slivers of skin that earlier cuts left at the top of a part', () => {
    // A bodice on a skirt, its top a face of the cut that took the head off: `kept` of that face kept its skin. As large as a triangle here; on figures it is far less.
    const made = (kept: (from: number) => boolean) => {
      const { Manifold: M } = engine, q = M.cylinder(10, 16, 10, 48).translate([0, 0, -10]).add(M.cylinder(16, 10, 12, 48).translate([0, 0, -0.01])).refineToLength(1.5).getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
      const top = pick(m, ([, , z]) => z > 15.98), from = (t: number): number => Math.hypot(...middle(m, t).slice(0, 2));
      return { m: { ...m, source: Int32Array.from(top, (v, t) => (v && !kept(from(t)) ? -1 : t)) }, from, all: pick(m, ([, , z]) => z > 0), skin: (yes: (from: number) => boolean): number => top.reduce((sum, v, t) => sum + (v && yes(from(t)) ? triangleArea(m.positions, m.indices, t) : 0), 0), top };
    };
    // How high the skirt goes up in the bodice.
    const reach = (cut: PullCut): number => Math.max(...cut.parts.filter((p) => !p.chosen).flatMap(({ mesh: { positions: p } }) => Array.from(p).filter((_, i) => i % 3 === 2)));

    it('one pulls no needle up through the part', () => {
      const spot = (from: number): boolean => from < 1.5, { m, from, all, skin, top } = made(spot), on = Uint8Array.from(all, (v, t) => Number(!!v && !(top[t] && spot(from(t))))), mm2 = skin(spot);
      expect(mm2).toBeGreaterThan(0);
      expect(reach(cutPull(engine, m, on, sizes))).toBeGreaterThan(14);
      const cut = cutPull(engine, m, on, { ...sizes, straySkinMm2: 1.01 * mm2 });
      expect(reach(cut)).toBeLessThan(12);
      sound(cut);
      // What is larger than that was left on purpose.
      expect(reach(cutPull(engine, m, on, { ...sizes, straySkinMm2: 0.99 * mm2 }))).toBeGreaterThan(14);
    });

    it('a larger one goes with the part as well when nearly all that went with it is the hidden face of a cut', () => {
      const spot = (from: number): boolean => from < 1.5, { m, from, all, top } = made(spot), on = Uint8Array.from(all, (v, t) => Number(!!v && !(top[t] && spot(from(t))))), cut = (share: number, mostMm2: number, known = true): number => reach(cutPull(engine, m, on, { ...sizes, straySkinMm2: 0.01, strayHidden: { share, mostMm2, others: 0.1 }, ...(known && { behind: new Set(Array.from(all.keys()).filter((t) => top[t] && spot(from(t)))) }) }));
      expect(cut(0.2, 15)).toBeLessThan(12);
      expect(cut(0.001, 15)).toBeGreaterThan(14);
      expect(cut(0.2, 0.1)).toBeGreaterThan(14);
      // No earlier cut had chosen it: it is something of its own, still to come.
      expect(cut(0.2, 15, false)).toBeGreaterThan(14);
    });

    it('one close to the skin of its own side stays there', () => {
      // The skin of the skirt is 22 mm away from the spot, and a little less from the hidden face that goes with it.
      const spot = (from: number): boolean => from < 1.5, { m, from, all, skin, top } = made(spot), on = Uint8Array.from(all, (v, t) => Number(!!v && !(top[t] && spot(from(t))))), cut = (strayNearMm: number): number => reach(cutPull(engine, m, on, { ...sizes, straySkinMm2: 1.01 * skin(spot), strayNearMm }));
      expect(cut(12)).toBeLessThan(12);
      expect(cut(26)).toBeGreaterThan(14);
    });

    it('a hollow inside the part, which touches no other skin, goes with the part', () => {
      const { Manifold: M } = engine, q = M.cylinder(10, 16, 10, 48).translate([0, 0, -10]).add(M.cylinder(16, 10, 12, 48).translate([0, 0, -0.01])).refineToLength(1.5).subtract(M.cube([5, 5, 0.6], true).translate([0, 0, 14])).getMesh(), bare = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
      const hollow = pick(bare, ([x, y, z]) => Math.abs(x) < 3 && Math.abs(y) < 3 && Math.abs(z - 14) < 0.5), m = { ...bare, source: Int32Array.from(hollow, (v, t) => (v ? -1 : t)) }, on = Uint8Array.from(pick(bare, ([, , z]) => z > 0), (v, t) => Number(!!v && !hollow[t]));
      expect(hollow.reduce((a, b) => a + b)).toBeGreaterThan(11);
      expect(reach(cutPull(engine, m, on, sizes))).toBeGreaterThan(13);
      expect(reach(cutPull(engine, m, on, { ...sizes, straySkinMm2: 0.1 }))).toBeLessThan(12);
    });

    it('one in the middle of another goes with the part too, and not to the side of the other', () => {
      const inner = (from: number): boolean => from < 2, ring = (from: number): boolean => from >= 2 && from < 5, { m, from, all, skin, top } = made((r) => inner(r) || ring(r)), on = Uint8Array.from(all, (v, t) => Number(!!v && !(top[t] && ring(from(t)))));
      const cut = cutPull(engine, m, on, { ...sizes, straySkinMm2: 1.01 * Math.max(skin(inner), skin(ring)) });
      expect(skin(inner)).toBeGreaterThan(0);
      expect(reach(cut)).toBeLessThan(12);
      sound(cut);
    });
  });

  it('with a taper and a flat face: most of what is hidden lies in one plane, from the edge on the taper goes into the hair only, and all is as sound as before', () => {
    // A ball with a cap, the edge of which goes up and down three times.
    const m = connect(sphere(15, 48)), hair = pick(m, ([x, y, z]) => z > 3 + 2 * Math.sin(3 * Math.atan2(y, x)));
    // How much of what was cut open lies in the plane that has the most of it, pegs left out of it.
    const flatOf = (cut: PullCut): number => {
      const { mesh } = cut.parts.find((p) => !p.chosen)!, faces: { n: Vec3; d: number; mm2: number }[] = [];
      mesh.source.forEach((s, t) => {
        if (s >= 0) return;
        const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((e) => mesh.positions[3 * mesh.indices[3 * t + k]! + e]!)) as [Vec3, Vec3, Vec3], u = b.map((v, k) => v - a[k]!), v = c.map((w, k) => w - a[k]!);
        const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n);
        if (l > 1e-9) faces.push({ n: n.map((q) => q / l) as Vec3, d: (n[0]! * a[0] + n[1]! * a[1] + n[2]! * a[2]) / l, mm2: l / 2 });
      });
      const all = faces.reduce((q, g) => q + g.mm2, 0), large = [...faces].sort((p, q) => q.mm2 - p.mm2).slice(0, 40);
      return Math.max(...large.map((h) => faces.reduce((q, g) => q + (g.n[0] * h.n[0] + g.n[1] * h.n[1] + g.n[2] * h.n[2] > 0.999 && Math.abs(g.d - h.d) < 0.2 ? g.mm2 : 0), 0))) / all;
    };
    const film = cutPull(engine, m, hair, sizes), cut = cutPull(engine, m, hair, { ...sizes, flat: splitterDefaults.pullFlat }), volume = (c: PullCut): number => solidOf(c.parts.find((p) => p.chosen)!.mesh).volume();
    sound(cut);
    expect([film.flat, cut.flat]).toEqual([undefined, true]);
    expect(flatOf(film)).toBeLessThan(0.2);
    expect(flatOf(cut)).toBeGreaterThan(0.4);
    // The face behind the seam only ever takes from the hair.
    expect(volume(cut)).toBeLessThan(volume(film) + 1);
    // Nothing stands on it: it can lie on that face.
    expect([film.pegs.length > 0, cut.pegs]).toEqual([true, []]);
    expect(inTheWay(cut)).toBeLessThan(0.5);
    expect(astray(m, hair, cut)).toBeLessThan(0.05);
  });
  it('stays on the seam where a flat face would leave a long lock as a shell, and a peg is built as before where nothing became flat', () => {
    // Hair on a head of 40 mm, with a wide lock far down one side.
    const m = connect(sphere(20, 48)), hair = pick(m, ([x, y, z]) => z > 9 || (x > 0 && Math.abs(y) < 14 && z > -10));
    // Keep the original thin-shell counterexample fixed. The new fitter penalizes dents even when mostThin is disabled.
    const volume = (c: PullCut): number => solidOf(c.parts.find((p) => p.chosen)!.mesh).volume(), film = cutPull(engine, m, hair, sizes), cut = cutPull(engine, m, hair, { ...sizes, flat: splitterDefaults.pullFlat }), careless = cutPull(engine, m, hair, { ...sizes, flat: { ...splitterDefaults.pullFlat24, wallMm: 1.2, mostThin: 1 } });
    expect(careless.flat).toBe(true);
    expect(volume(careless)).toBeLessThan(0.75 * volume(film));
    expect(volume(cut)).toBeGreaterThan(0.9 * volume(film));
    sound(cut);
    if (!cut.flat) expect(cut.pegs.length).toBe(film.pegs.length);
  }, 240_000);
  it('a split saved before there were flat faces is cut again as it was', () => {
    // The numbers are those of the version before, with cleanup 23.
    const m = connect(sphere(15, 48)), cap = pick(m, ([x, y, z]) => z > 3 + 2 * Math.sin(3 * Math.atan2(y, x))), { leastAcrossMm, rimMm: gapMm, bevelMm: pegBevelMm } = splitterDefaults.jointRoom, cut = cutPull(engine, m, cap, { ...sizes, wide: { leastAcrossMm, gapMm, pegBevelMm } });
    expect([cut.flat, cut.pegs.length]).toEqual([undefined, 1]);
    expect(cut.parts.map((p) => [p.mesh.indices.length / 3, +solidOf(p.mesh).volume().toFixed(1)])).toEqual([[18618, 3985.0], [19942, 9943.8]]);
  });
  it('no peg stands on a flat face: a joint gets a loose one, with a hole in both parts', () => {
    const m = connect(sphere(15, 48)), hair = pick(m, ([x, y, z]) => z > 3 + 2 * Math.sin(3 * Math.atan2(y, x))), { parts } = cutPull(engine, m, hair, { ...sizes, flat: splitterDefaults.pullFlat });
    const meshes = parts.map((p) => p.mesh as Parameters<typeof pegParts>[1][number]), joint = (options: PegOptions): PegJoint & { less: number[] } => {
      const made = pegParts(engine, meshes, splitterDefaults.pegs, [], options);
      return { ...made.joints[0]!, less: made.parts.map((p, k) => solidOf(meshes[k]!).volume() - solidOf(p).volume()) };
    };
    // Nothing was asked for: it stays plain. Without the flat face to print on it gets a peg by itself: a loose one, and before peg layout 13 one built on one of the two.
    const flat = { loose: () => true }, bare = joint(flat);
    expect([bare.why, bare.pegs, bare.posts, joint({ layout: 12 }).posts?.length, joint({}).pegs.length, joint({}).posts]).toEqual(['plain', [], undefined, 1, 1, undefined]);
    // One to three holes, the same in both parts, and well apart from each other.
    for (const count of [1, 2, 3] as const) {
      const made = joint({ ...flat, joints: () => ({ mode: 'on', count }) }), apart = made.pegs.flatMap((p, i) => made.pegs.slice(i + 1).map((q) => Math.hypot(...p.at.map((v, k) => v - q.at[k]!))));
      expect([made.why, made.pegs.length, made.posts, made.smaller]).toEqual([null, count, undefined, undefined]);
      for (const mm of apart) expect(mm).toBeGreaterThan(8);
      for (const mm3 of made.less) expect(mm3).toBeGreaterThan(40 * count);
    }
    // Pegs for all joints: this one too, and loose as well.
    expect([joint({ ...flat, kind: 'peg' })].map((j) => [j.pegs.length, j.posts])).toEqual([[1, undefined]]);
  });
  it('a flat face that leans from the way its part comes off: the pegs go along that way', () => {
    // A plug with a flat end, in a hole that goes in 35 degrees aslant: square to the end its walls are in the way.
    const { Manifold: M } = engine, lean = Math.tan((35 * Math.PI) / 180), way: Vec3 = [Math.sin((35 * Math.PI) / 180), 0, Math.cos((35 * Math.PI) / 180)];
    const plate = (z: number, half: number) => M.cube([2 * half, 2 * half, 0.01], true).translate([z * lean, 0, z]), plug = M.hull([plate(0, 12), plate(8, 13)]);
    const under = M.cube([70, 50, 28], true).translate([0, 0, -6]).subtract(plug), over = plug.add(M.cube([50, 40, 14], true).translate([5, 0, 14.99]));
    const inPlug = (q: number[]): boolean => q[2]! > -0.1 && q[2]! < 7.9 && Math.abs(q[1]!) < 13.1 && Math.abs(q[0]! - q[2]! * lean) < 13.1;
    const meshes = [over, under].map((solid) => {
      const g = solid.getMesh(), positions = Float32Array.from({ length: (g.vertProperties.length / g.numProp) * 3 }, (_, i) => g.vertProperties[Math.floor(i / 3) * g.numProp + (i % 3)]!), indices = Uint32Array.from(g.triVerts);
      return { positions, indices, source: Int32Array.from({ length: indices.length / 3 }, (_, t) => (inPlug([0, 1, 2].map((a) => [0, 1, 2].reduce((q, e) => q + positions[3 * indices[3 * t + e]! + a]! / 3, 0))) ? -1 : t)) };
    }) as Parameters<typeof pegParts>[1];
    const joint = (loose: Vec3 | true, order = meshes): PegJoint => pegParts(engine, order, splitterDefaults.pegs, [], { loose: () => loose, joints: () => ({ mode: 'on', count: 2 }) }).joints[0]!;
    expect(joint(true).why).toBe('around');
    // Whichever way round it is told, and whichever part comes first.
    for (const made of [joint(way), joint(way.map((v) => -v) as Vec3), joint(way, [...meshes].reverse())]) {
      expect([made.why, made.pegs.length]).toEqual([null, 2]);
      for (const p of made.pegs) expect(Math.abs(p.way.reduce((q, v, k) => q + v * way[k]!, 0))).toBeGreaterThan(0.999);
    }
    // One peg, a half round one and pieces of filament go that way too.
    for (const o of [{ mode: 'on', count: 1 }, { mode: 'on', count: 2, shape: 'half' }, { mode: 'filament' }] as const) {
      const { pegs } = pegParts(engine, meshes, splitterDefaults.pegs, [], { loose: () => way, joints: () => o }).joints[0]!;
      expect(pegs.length, JSON.stringify(o)).toBeGreaterThanOrEqual('count' in o ? (o.count ?? 1) : 1);
      for (const p of pegs) { expect(Math.abs(p.way.reduce((q, v, k) => q + v * way[k]!, 0))).toBeGreaterThan(0.999); expect(!!p.filament).toBe(o.mode === 'filament'); }
    }
  });
  it('fits the sloping wavy hairline of a ball with an ear and a thin neck without moving any seam sample', () => {
    const { Manifold: M } = engine;
    const q = M.union([M.sphere(18, 64), M.sphere(4, 32).translate([17, 0, 0]), M.cylinder(16, 3, 3, 32).rotate([90, 0, 0]).translate([0, -15, 0])]).refineToLength(1).getMesh();
    const m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
    const hair = pick(m, ([x, y, z]) => z > 0.9 * y + 1.5 * Math.sin(3 * Math.atan2(y, x)));
    const { grid } = columnsOf(m, hair, frameOf([0, 0, 1]), 96, sizes.rootMm);
    const film = sheetOf(grid, sizes), old: { flat?: number } = {}, now: { flat?: number } = {};
    sheetOf(grid, { ...sizes, flat: splitterDefaults.pullFlat24 }, false, old);
    const flat = sheetOf(grid, { ...sizes, flat: splitterDefaults.pullFlat }, false, now);
    expect(now.flat).toBeGreaterThan(old.flat ?? 0);
    expect(grid.rim.some(Number.isFinite)).toBe(true);
    grid.rim.forEach((z, c) => { if (Number.isFinite(z)) expect(flat[c]).toBe(film[c]); });
    // The hair keeps its wall wherever the face was raised, square to its skin, but beside the seam.
    const { n, step, solid } = grid, many = n[0] * n[1], air = Float32Array.from(solid, (yes) => (yes ? 1e6 : 0)), off = Float32Array.from({ length: many }, (_, c) => (Number.isFinite(grid.rim[c]!) || !solid[Math.max(0, Math.round(film[c]!)) * many + c] ? 0 : 1e6)), { wallMm, wedge } = splitterDefaults.pullFlat;
    farFrom(n, air);
    farFrom([n[0], n[1], 1], off);
    const walls = [...flat.keys()].filter((c) => flat[c]! > film[c]! + 1 && off[c]! * step > wallMm / wedge).map((c) => air[Math.round(flat[c]!) * many + c]! * step);
    expect(walls.length).toBeGreaterThan(100);
    expect(Math.min(...walls)).toBeGreaterThan(wallMm - step);
  });
  it('one flat face also where a line of the grid was read as empty, and over the socket of an eye: neither leaves a dent', () => {
    // A round joint that slopes, 24 mm across, with a wavy seam.
    const n: Vec3 = [90, 90, 110], step = 0.3, many = n[0] * n[1], on = (h: number, j: number): boolean => Math.hypot(h - 45, j - 45) < 40;
    const face = (empty: (h: number, j: number, k: number) => boolean, flat: typeof splitterDefaults.pullFlat | typeof splitterDefaults.pullFlat24): Float32Array => {
      const solid = new Uint8Array(many * n[2]), rim = new Float32Array(many).fill(NaN);
      for (let j = 1; j < 89; j++) for (let h = 1; h < 89; h++) {
        if (!on(h, j)) continue;
        const c = j * n[0] + h;
        for (let k = 0; k < 108; k++) if (!empty(h, j, k)) solid[k * many + c] = 1;
        if (!on(h - 1, j) || !on(h + 1, j) || !on(h, j - 1) || !on(h, j + 1)) rim[c] = 45 + 0.6 * (h - 45) + 4 * Math.sin(3 * Math.atan2(j - 45, h - 45));
      }
      return sheetOf({ n, step, solid, skin: new Uint8Array(many * n[2]), rim }, { ...sizes, flat });
    };
    const now = splitterDefaults.pullFlat, whole = face(() => false, now), dent = (other: Float32Array, but = -1): number => whole.reduce((most, z, c) => (c === but ? most : Math.max(most, z - other[c]!)), 0);
    const line = (h: number, j: number): boolean => h === 40 && j === 50, socket = (h: number, j: number, k: number): boolean => Math.hypot(h - 50, j - 45) < 9 && k < 43;
    expect(dent(face(line, now), 50 * n[0] + 40)).toBeLessThan(0.01);
    expect(dent(face(socket, now))).toBeLessThan(0.01);
    // As it was before cleanup 26, a dent of more than a millimetre.
    const then = splitterDefaults.pullFlat24, was = face(() => false, then), at = (h: number, j: number): number => (was[j * n[0] + h]! - face(line, then)[j * n[0] + h]!) * step;
    expect(at(41, 50)).toBeGreaterThan(1);
  });

  it('the taper starts on every tooth of the seam and is even a millimeter further in', () => {
    const n: Vec3 = [90, 90, 130], step = 0.3, many = n[0] * n[1], on = (h: number, j: number): boolean => Math.hypot(h - 45, j - 45) < 40, edge = (h: number, j: number): boolean => on(h, j) && (!on(h - 1, j) || !on(h + 1, j) || !on(h, j - 1) || !on(h, j + 1));
    const off = Float32Array.from({ length: many }, (_, c) => (on(c % 90, Math.floor(c / 90)) && !edge(c % 90, Math.floor(c / 90)) ? 1e6 : 0)), solid = new Uint8Array(many * n[2]).map((_, i) => Number(on(i % 90, Math.floor(i / 90) % 90) && i < 128 * many));
    farFrom([n[0], n[1], 1], off);
    type Flat = typeof splitterDefaults.pullFlat | typeof splitterDefaults.pullFlat24;
    // The seam goes up and down by 12 mm, with teeth of 0.9 mm on it.
    const face = (teeth: number, flat?: Flat): Float32Array => {
      const rim = Float32Array.from({ length: many }, (_, c) => { const h = c % 90, j = Math.floor(c / 90), a = Math.atan2(j - 45, h - 45); return edge(h, j) ? 40 + 40 * Math.sin(a) ** 2 + teeth * Math.sin(60 * a) : NaN; });
      return sheetOf({ n, step, solid, skin: new Uint8Array(many * n[2]), rim }, { ...sizes, ...(flat && { flat }) });
    };
    // How unevenly the teeth change the taper from half a millimetre in on, mm; the flat face as a whole may lie a little higher over them.
    const ridges = (flat: Flat): number => {
      const [with_, without] = [face(1.5, flat), face(0, flat)], high = Math.max(...without.filter((_, c) => off[c]!)), by = [...off.keys()].filter((c) => off[c]! * step > 0.5 && without[c]! < high - 3).map((c) => (with_[c]! - without[c]!) * step), mean = by.reduce((q, v) => q + v, 0) / by.length;
      return Math.sqrt(by.reduce((q, v) => q + (v - mean) ** 2, 0) / by.length);
    };
    expect(ridges(splitterDefaults.pullFlat)).toBeLessThan(0.05);
    expect(ridges(splitterDefaults.pullFlat24)).toBeGreaterThan(0.15);
    const film = face(1.5), flat = face(1.5, splitterDefaults.pullFlat);
    for (let c = 0; c < many; c++) if (edge(c % 90, Math.floor(c / 90))) expect(flat[c]).toBe(film[c]);
  });
  it('a narrow tongue of the joint stays on the seam: raised, it would stand up as a thin blade', () => {
    // A round joint, the seam of which goes up and down, with a tongue 0.9 mm wide beside it.
    const n: Vec3 = [70, 41, 60], step = 0.3, many = n[0] * n[1], on = (h: number, j: number): boolean => Math.hypot(h - 20, j - 20) < 16 || (h >= 20 && h < 64 && Math.abs(j - 20) <= 1), solid = new Uint8Array(many * n[2]), rim = new Float32Array(many).fill(NaN);
    for (let j = 1; j < 40; j++) for (let h = 1; h < 69; h++) {
      if (!on(h, j)) continue;
      const c = j * n[0] + h;
      for (let k = 0; k < 55; k++) solid[k * many + c] = 1;
      if (!on(h - 1, j) || !on(h + 1, j) || !on(h, j - 1) || !on(h, j + 1)) rim[c] = 25 + 5 * Math.sin(3 * Math.atan2(j - 20, h - 20));
    }
    const grid = { n, step, solid, skin: new Uint8Array(many * n[2]), rim }, film = sheetOf(grid, sizes), told: { flat?: number } = {}, flat = sheetOf(grid, { ...sizes, flat: splitterDefaults.pullFlat }, false, told);
    const most = (yes: (h: number) => boolean): number => flat.reduce((q, z, c) => (yes(c % n[0]) && on(c % n[0], Math.floor(c / n[0])) ? Math.max(q, z - film[c]!) : q), 0);
    expect(told.flat).toBeGreaterThan(0.4);
    expect(most((h) => h < 34)).toBeGreaterThan(3);
    expect(most((h) => h > 42)).toBeLessThan(0.01);
  });

  it('past a thin shelf: nothing catches on it at any distance, also not on what was left standing for it', () => {
    // A block on a slab, in a pocket: a shelf thinner than the steps it is looked at in hangs over its edge, and walls all round keep it from going aside.
    const { Manifold: M } = engine, box = (x: number, y: number, z: number, at: Vec3): Manifold => M.cube([x, y, z], true).translate(at), q = M.union([box(50, 40, 10, [0, 0, -5]), box(20, 20, 12, [0, 0, 6]), ...[1, -1].flatMap((s) => [box(6, 32, 24, [17 * s, 0, 12]), box(40, 6, 24, [0, 17 * s, 12])]), box(8, 4, 0.8, [12.5, 0, 14])]).refineToLength(1).getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
    const cut = cutPull(engine, m, pick(m, ([x, y, z]) => z > 0.05 && z < 12.1 && Math.abs(x) < 10.05 && Math.abs(y) < 10.05), sizes);
    sound(cut);
    expect(inTheWay(cut)).toBeLessThan(0.1);
  });
  // A real figure, 2026-12-25: a lock of her hair goes round behind the ear. The cut left that bit behind, it hung on nothing but the hair, went with it, and caught.
  it.each([['shows more than the hook, the hook goes', 2, 4, 0], ['shows less, it gives way', 0.3, 0.8, 1]] as const)('a hook under an ear: where the ear %s, and the part comes off', (_, ear, hook, loses) => {
    const m = hooked(ear, hook);
    const on = pick(m, ([x, , z]) => z > 0.01 || x > 21.9 || (x > 20.4 && z < -8.9) || (x > 20.01 && z > -0.01));
    const cut = cutPull(engine, m, on, sizes), before = cutPull(engine, m, on, { ...sizes, givesMm3: 0 }), [part, rest] = [cut, before].map((c) => c.parts.map((p) => p.volumeMm3)) as [number[], number[]];
    sound(cut);
    expect(inTheWay(before)).toBeGreaterThan(0.6);
    expect(inTheWay(cut)).toBeLessThan(0.25);
    // Only one of the two loses a little.
    const less = [0, 1].map((k) => rest[k]! - part[k]!);
    expect(less[1 - loses]).toBeCloseTo(0, 1);
    expect(less[loses]).toBeGreaterThan(1);
    expect(less[loses]).toBeLessThan(40);
  });
  it('another way out is taken where the first one still catches, and the first one stays when none is free', () => {
    const m = sphere(20, 40), on = pick(m, (c) => c[2] > 8 && c[0] > 2), first = cutPull(engine, m, on, sizes), ways: Vec3[] = [], P = splitterDefaults.partsCheck, check = { ...P, thinMm: 0.4, thinReachMm: 1.5, flakeMm: 0.1, flakeReachMm: 0.6 };
    // It is free: the same comes out, whether it is looked at or not.
    expect(cutPull(engine, m, on, { ...sizes, comesOff: check }).parts.map((p) => p.volumeMm3)).toEqual(first.parts.map((p) => p.volumeMm3));
    // Nothing may touch at all: no way is good enough, all are tried, and the first one is what comes out.
    const strict = cutPull(engine, m, on, { ...sizes, comesOff: { ...check, snagMm: 0.001, snagLeastMm2: 0 } }, (stage, way) => { if (stage === 'shaping' && way > ways.length) ways.push(first.way); });
    expect(ways.length).toBeGreaterThan(1);
    expect(strict.way).toEqual(first.way);
    const catches = (cut: PullCut): boolean => lockedIn(cut.parts.map((p) => ({ mesh: p.mesh, ways: p.chosen ? [cut.way] : [] })), 0, check);
    expect(catches(first)).toBe(false);
    // A hook under an ear, with nothing taken off for it: the first way catches there, aside of it the part comes off.
    const h = hooked(0.3, 0.8), lid = pick(h, ([x, , z]) => z > 0.01 || x > 21.9 || (x > 20.4 && z < -8.9) || (x > 20.01 && z > -0.01)), [was, now] = [sizes, { ...sizes, comesOff: check }].map((s) => cutPull(engine, h, lid, { ...s, givesMm3: 0 })) as [PullCut, PullCut];
    expect([catches(was), catches(now)]).toEqual([true, false]);
    // The same asked of a cut as it is in the end (`comesOffWith`): who weighs cuts against each other never takes one that catches for one that comes off.
    expect([comesOffWith(was, was.parts, check, sizes.looseMm3), comesOffWith(now, now.parts, check, sizes.looseMm3)]).toEqual([false, true]);
    // And of the cut that came out though no way was free, by the check that found none: it says so, while the same cut passes the usual one.
    expect([comesOffWith(strict, strict.parts, { ...check, snagMm: 0.001, snagLeastMm2: 0 }, sizes.looseMm3), comesOffWith(first, first.parts, check, sizes.looseMm3)]).toEqual([false, true]);
    sound(now);
  }, 240_000);
  it('the tip of a lock that comes loose on the wrong side of the cut goes back to the part when that is asked for', () => {
    // The hook reaches so far in under two ears that its tip lies on the side of the block, where it hangs on nothing. Arms on the other sides keep the lid from going aside.
    const m = joinedBoxes([[[-20, -15, -20], [20, 15, 0]], [[-24, -19, 0], [30, 19, 4]], [[26, -3, -13], [30, 3, 1]], [[20.5, -3, -13], [27, 3, -9]], [[19, -4, -8], [24.5, 4, -6.5]], [[19, -4, -5], [24.5, 4, -3.5]], [[-24, -3, -13], [-21, 3, 1]], [[-3, 16, -13], [3, 19, 1]], [[-3, -19, -13], [3, -16, 1]]]);
    const on = pick(m, ([x, y, z]) => z > -0.01 || x > 25.9 || (x > 20.4 && z < -8.9) || x < -20.9 || Math.abs(y) > 15.9);
    expect(codeOf(() => cutPull(engine, m, on, sizes))).toBe('falls-apart');
    const cut = cutPull(engine, m, on, { ...sizes, backShare: splitterDefaults.byHand.backShare });
    sound(cut);
    expect(cut.parts.map((p) => p.chosen)).toEqual([true, false]);
    expect(astray(m, on, cut)).toBeLessThan(0.05);
  });
  it('what nobody sees holds a part back less when that is asked for', () => {
    // A tongue of the lid lies in a slot of the block and has a shelf of the block under and over it: only skin inside the slot is on the wrong side.
    const m = joinedBoxes([[[-20, -15, -30], [20, 15, -20]], [[-20, -15, -20], [-6, 15, 0]], [[6, -15, -20], [20, 15, 0]], [[-6, -15, -20], [6, -9, 0]], [[-6, 9, -20], [6, 15, 0]], [[-20, -15, 0], [20, 15, 4]], [[-2, -5, -16], [2, 5, 0]], [[-2, -5, -16], [5, 5, -13]], [[3, -5, -11], [6, 5, -8]]]);
    const on = pick(m, ([x, y, z]) => z > -0.01 || (Math.abs(y) < 5.01 && Math.abs(x) < 2.01 && z > -16.01) || (Math.abs(y) < 5.01 && x > 1.99 && x < 5.01 && z > -16.01 && z < -12.99));
    const [full, less] = [null, seenFrom(m, sizes.sight)].map((seen) => { const [w] = pullWays(m, on, { ...sizes, mostWrong: 1 }, seen); return w!.wrongMm2 / w!.areaMm2; }) as [number, number];
    expect(less).toBeLessThan(0.7 * full);
    const strict = { ...sizes, mostWrong: (full + less) / 2 };
    expect(codeOf(() => cutPull(engine, m, on, strict))).toBe('held');
    expect(cutPull(engine, m, on, { ...strict, unseenLess: true, backShare: splitterDefaults.byHand.backShare }, undefined, true).parts.map((p) => p.chosen)).toEqual([true, false]);
  });
  it('what hangs on the part alone but is of another color, as an earring, is never left out', () => {
    // The tip of the hook is not chosen.
    const m = hooked(0.8, 2), on = pick(m, ([x, , z]) => (z > 0.01 || x > 21.9 || (x > 20.01 && z > -0.01)) && !(x < 22.01 && z < -8.9));
    const [cut, before] = [sizes, { ...sizes, givesMm3: 0 }].map((s) => cutPull(engine, m, on, s)) as [PullCut, PullCut];
    expect(cut.parts.map((p) => p.volumeMm3)).toEqual(before.parts.map((p) => p.volumeMm3));
  }, 240_000);
  it('in the last try a large loose piece that shows becomes a part of its own, and does not go along', () => {
    const m = joinedBoxes([[[-20, -20, -20], [20, 20, 0]], [[-20, -20, 0], [42, 20, 8]], [[25, -7, -14], [39, 7, 0]]], 1.5), on = pick(m, ([x, , z]) => z > 0.01 || (x > 20 && z > -0.01));
    expect(codeOf(() => cutPull(engine, m, on, sizes, undefined, true, new Set()))).toBe('falls-apart');
    const cut = cutPull(engine, m, on, { ...sizes, own: true }, undefined, true, new Set());
    expect(cut.parts.map((p) => p.chosen)).toEqual([true, false, false]);
    sound(cut);
    expect(astray(m, on, cut)).toBeLessThan(0.05);
  });
  it('a large loose piece of which little shows stays on the part it hung on, and that comes off with it', () => {
    // A lump in a box, held by the lid alone; a slot in the front wall lets a little of it be seen.
    const m = joinedBoxes([[[-20, -20, -22], [20, 20, -20]], [[-20, 18, -20], [20, 20, 0]], [[-20, -20, -20], [-18, 18, 0]], [[18, -20, -20], [20, 18, 0]], [[-18, -20, -20], [18, -18, -3]], [[-20, -20, 0], [20, 20, 8]], [[-8, -8, -16], [8, 8, 0]]], 1.5);
    const on = pick(m, ([x, y, z]) => z > 0.01 || (z > -0.01 && Math.abs(x) < 17.9 && Math.abs(y) < 17.9)), [cut, before] = [sizes, { ...sizes, join: undefined! }].map((s) => cutPull(engine, m, on, { ...s, own: true }, undefined, true, new Set())) as [PullCut, PullCut];
    expect(before.parts.map((p) => p.chosen)).toEqual([true, false, false]);
    expect(cut.parts.map((p) => p.chosen)).toEqual([true, false]);
    sound(cut);
    expect(cut.parts[0]!.volumeMm3).toBeGreaterThan(before.parts[0]!.volumeMm3 + 3500);
    expect(inTheWay(cut)).toBeLessThan(0.1);
  }, 240_000);
  it('what was taken off just now and hangs on nothing is left out as well', () => {
    const m = joinedBoxes([[[-30, -10, -30], [-10, 10, 0]], [[10, -12, -30], [30, 12, 0]], [[-30, -8, 0], [30, 8, 6]], [[14, 8, 1], [22, 11, 3]], [[12, 11.5, 0], [26, 12, 6]], [[14, 9.5, 4.5], [22, 12, 6]]]);
    const on = pick(m, ([x, y, z]) => (z > 0.01 || (z > -0.01 && Math.abs(x) < 9.99)) && y < 11.2 && !(y > 8.05 && z > 3.2 && x > 11));
    const [cut, before] = [sizes, { ...sizes, givesMm3: 0 }].map((s) => cutPull(engine, m, on, { ...s, own: true }, undefined, true, new Set())) as [PullCut, PullCut];
    expect(inTheWay(before)).toBeGreaterThan(5);
    expect(inTheWay(cut)).toBeLessThan(0.1);
  });
  it('a cap on a ball gets a peg that stands on the ball, shorter than its hole and with room round it', () => {
    const m = sphere(20, 60), cap = pick(m, (c) => c[2] > 8), cut = cutPull(engine, m, cap, sizes), [part, rest] = cut.parts, [peg] = cut.pegs;
    sound(cut);
    expect(cut.way[2]).toBeGreaterThan(0.95);
    expect(inTheWay(cut)).toBeLessThan(0.1);
    // The two and the room between them are the ball: nothing else is lost.
    const all = solidOf(m).volume(), missing = all - part!.volumeMm3 - rest!.volumeMm3, w = peg!.widthMm + 2 * sizes.pegGapMm, room = cut.pegs.length * (w ** 2 * (peg!.deepMm + sizes.endGapMm) - peg!.widthMm ** 2 * peg!.deepMm);
    expect(missing).toBeGreaterThan(0.5 * room);
    expect(missing).toBeLessThan(1.5 * room + sizes.gapMm * Math.PI * 20 ** 2);
  });

  it('a small foot under a leg gets a peg as well: there is something for it to stand in, however fine it is looked at', () => {
    const { Manifold: M } = engine, q = M.union([M.cylinder(20, 4, 4, 48), M.cube([10, 14, 5], true).translate([0, 2, 0])]).refineToLength(0.8).getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
    const foot = pick(m, (c) => c[2] < 2.4), cut = cutPull(engine, m, foot, sizes);
    sound(cut);
    expect(cut.pegs[0]?.widthMm ?? 0).toBeGreaterThanOrEqual(3);
    expect(inTheWay(cut)).toBeLessThan(0.1);
  });

  it('a part that stands on the rest in two places gets a peg in each', () => {
    const { Manifold: M } = engine, box = (x: number, y: number, z: number, at: Vec3): Manifold => M.cube([x, y, z], true).translate(at), q = M.union([box(40, 12, 8, [0, 0, -4]), box(8, 8, 10, [-12, 0, 4.5]), box(8, 8, 10, [12, 0, 4.5]), box(32, 8, 5, [0, 0, 11])]).refineToLength(1).getMesh();
    const m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }), cut = cutPull(engine, m, pick(m, (c) => c[2] > 0.4), sizes);
    sound(cut);
    expect(cut.pegs.length).toBe(2);
    // One under each leg: 24 mm apart.
    expect(Math.hypot(cut.pegs[0]!.at[0] - cut.pegs[1]!.at[0], cut.pegs[0]!.at[1] - cut.pegs[1]!.at[1])).toBeGreaterThan(20);
    expect(inTheWay(cut)).toBeLessThan(0.1);
  });

  it('the hole of an eye that came off before keeps its floor: it goes with the face round it, not with what lies behind', () => {
    const m = sphere(20, 70), eye = cutPull(engine, m, pick(m, (c) => c[2] > 19.2), sizes), [off, head] = eye.parts, deep = solidOf(off!.mesh);
    const face = Uint8Array.from(head!.mesh.source, (s, t) => Number(s >= 0 && middle(head!.mesh, t)[2] > 14)), cut = cutPull(engine, head!.mesh, face, sizes);
    sound(cut);
    // The rest keeps clear of the eye: there is some of the face between.
    expect(solidOf(cut.parts.find((p) => !p.chosen)!.mesh).minGap(deep, 3)).toBeGreaterThan(0.5);
    expect(inTheWay(cut)).toBeLessThan(0.1);
  });

  it('skin with something further out hanging before it, and air between, stays with the rest', () => {
    // A face plate on a block, and two locks of the block that go round the edges of the plate and hang 4 to 6 mm before it: it cannot go aside, and walls close the other two sides.
    const { Manifold: M } = engine, box = (x: number, y: number, z: number, at: Vec3): Manifold => M.cube([x, y, z], true).translate(at), q = M.union([box(40, 30, 20, [0, 0, -10]), box(24, 20, 4, [0, 0, 2]), ...[1, -1].flatMap((s) => [box(4, 20, 12, [18 * s, 0, 4]), box(9, 20, 2, [15.5 * s, 0, 9]), box(40, 4, 6, [0, 12 * s, 3])])]).refineToLength(1).getMesh();
    const m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }), cut = cutPull(engine, m, pick(m, (c) => c[2] > 3.9 && c[2] < 4.2 && Math.abs(c[0]) < 12.2 && Math.abs(c[1]) < 9.9), sizes);
    sound(cut);
    expect(cut.way[2]).toBeGreaterThan(0.9);
    // The locks begin 11 mm from the middle: nothing of the plate that comes off reaches under them.
    const [mine] = cut.parts, most = mine!.mesh.positions.reduce((a, v, i) => (i % 3 ? a : Math.max(a, Math.abs(v))), 0);
    expect(most).toBeLessThan(11.4);
    expect(inTheWay(cut)).toBeLessThan(0.1);
  });

  it('comes out the same every time', () => {
    const m = sphere(20, 40), cap = pick(m, (c) => c[2] > 8), [a, b] = [cutPull(engine, m, cap, sizes), cutPull(engine, m, cap, sizes)];
    expect(b.way).toEqual(a.way);
    a.parts.forEach((p, i) => expect(Buffer.from(p.mesh.positions.buffer).equals(Buffer.from(b.parts[i]!.mesh.positions.buffer))).toBe(true));
  });

  it('a belt all round would cut the rest in two and is refused', () => {
    const m = sphere(20, 60), belt = pick(m, (c) => Math.abs(c[2]) < 8);
    expect(planPulls(m, belt, sizes).map((plan) => plan(false))).toEqual([null, null, null]);
    // Halves are no small pieces: they do not go along either.
    for (const along of [false, true]) expect(codeOf(() => cutPull(engine, m, belt, sizes, undefined, along))).toBe('falls-apart');
  });

  it('a piece of the rest that hangs on nothing but the part: refused, and taken along only when that is asked for', () => {
    // A plate on a post, and a knob under its edge that touches the post nowhere.
    const { Manifold: M } = engine, box = (x: number, y: number, z: number, at: Vec3): Manifold => M.cube([x, y, z], true).translate(at), q = M.union([box(12, 12, 20, [0, 0, -10]), box(40, 30, 6, [0, 0, 3]), box(5, 5, 6, [15, 0, -2.5])]).refineToLength(1).getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
    const knob = pick(m, (c) => c[2] < -0.1 && c[0] > 10), cap = pick(m, (c) => c[2] > -0.1);
    expect(codeOf(() => cutPull(engine, m, cap, sizes))).toBe('falls-apart');
    const cut = cutPull(engine, m, cap, sizes, undefined, true);
    sound(cut);
    expect(cut.parts.map((p) => p.chosen)).toEqual([true, false]);
    // All of the knob is on the part, and only that came along.
    const [mine, rest] = cut.parts.map((p) => p.mesh.source), has = (s: Int32Array): number => s.reduce((sum, i) => sum + Number(i >= 0 && knob[i] === 1), 0);
    expect(has(mine!)).toBeGreaterThan(0);
    expect(has(rest!)).toBe(0);
    expect(inTheWay(cut)).toBeLessThan(0.1);
  });

  it('says that it could not be cut when every way had failed before', () => {
    const box = joinedBoxes([[[-10, -10, -10], [10, 10, 10]]]), top = pick(box, ([, , z]) => z > 0);
    expect(codeOf(() => cutPull(engine, box, top, sizes, undefined, true, new Set(Array.from({ length: 200 }, (_, i) => i))))).toBe('cut-failed');
  });
  it('skin that looks every way at once has no way out, and says so', () => {
    const m = sphere(20, 60), some = pick(m, (c) => c.reduce((s, v) => s + Math.floor(v / 5), 0) % 2 !== 0);
    for (const along of [false, true]) expect(codeOf(() => cutPull(engine, m, some, sizes, undefined, along))).toBe('held');
  });

  it('nothing or everything chosen is refused', () => {
    const m = sphere(20, 20);
    for (const v of [0, 1]) expect(() => cutPull(engine, m, new Uint8Array(m.indices.length / 3).fill(v), sizes)).toThrow(MeshError);
  });
});

describe('where skin of the rest has to go along, because something of the part hangs before it on the way out', () => {
  // A slab whose upper half is chosen, and under it, with air between, a bar that is chosen as well and lies askew to the grid: pulled straight up, the bar takes the underside of the slab over it along.
  const scene = (): { m: TriMesh; on: Uint8Array } => {
    const { Manifold: M } = engine, q = M.union([M.cube([40, 30, 8], true).translate([0, 0, 10]), M.cube([16, 8, 3], true).rotate([0, 0, 30]).translate([0, 0, 1.5])]).refineToLength(1).getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
    return { m, on: pick(m, (c) => c[2] > 10 || c[2] < 3.5) };
  };
  // Places on the underside of the slab along one long edge of the bar, `off` mm outside that edge, as the plan sees them: across, across, up.
  const frame = frameOf([0, 0, 1]), along: Vec3 = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6), 0], out: Vec3 = [-along[1], along[0], 0];
  const places = (off: number): Vec3[] => Array.from({ length: 41 }, (_, i) => { const s = -5 + i / 4, at: Vec3 = [s * along[0] + (4 + off) * out[0], s * along[1] + (4 + off) * out[1], 6.05]; return frame.map((a) => a[0] * at[0] + a[1] * at[1] + a[2] * at[2]) as Vec3; });
  const coarse = { ...sizes, fineCells: 60 };

  it('the edge of what goes along lies on the edge of the bar, to a twentieth of a mm, and not on the squares of the grid', () => {
    const { m, on } = scene(), plan = planAlong(m, on, frame, 0, { ...coarse, jumpMm: splitterDefaults.byHand.jumpMm }, false), jump = plan.jump!;
    expect(plan.sheetMm).toBeGreaterThan(0.6);
    // Just inside the edge the slab's underside is of the part, and the edge itself has said so; just outside it stays with the rest.
    for (const [a, b, c] of places(-0.05)) expect([jump(a, b, c, 1.2) > 0, jump.sure]).toEqual([true, true]);
    for (const [a, b, c] of places(0.05)) expect(jump(a, b, c, 1.2)).toBeLessThan(0);
    // The distance is that to the edge: a cutter finds the edge between its own points.
    for (const [a, b, c] of places(-0.4)) expect(jump(a, b, c, 1.2)).toBeCloseTo(0.4, 1);
    // Beside the edge the rest keeps its skin, with a little under it.
    for (const [a, b, c] of places(0.3)) expect(jump(a, b, c + 0.1, 1.2)).toBeLessThan(0);
    // Far from any jump there is nothing to say.
    expect(jump(12, 17, 6.05, 1.2)).toBeNaN();
  });

  it('an edge that was looked for nearby and not found is found when it is looked for further off: what is remembered is for one reach', () => {
    const { m, on } = scene(), sized = { ...coarse, jumpMm: splitterDefaults.byHand.jumpMm }, fresh = planAlong(m, on, frame, 0, sized, false).jump!, plan = planAlong(m, on, frame, 0, sized, false), jump = plan.jump!;
    // 0.4 mm inside the edge: out of a reach of 0.2 mm, within one of 1.2 mm. Asked both, in both orders, the answers are those of a plan that was asked once.
    const near = places(-0.4).map(([a, b, c]) => jump(a, b, c, 0.2)), far = places(-0.4).map(([a, b, c]) => jump(a, b, c, 1.2)), again = places(-0.4).map(([a, b, c]) => jump(a, b, c, 0.2));
    expect(near.every((v) => v !== v)).toBe(true);
    expect(again).toEqual(near);
    far.forEach((v) => expect(v).toBeCloseTo(0.4, 1));
    expect(far).toEqual(places(-0.4).map(([a, b, c]) => fresh(a, b, c, 1.2)));
  });

  it('skin of the rest that goes along with the part is in nobody\'s way: what lies under it is not held by it', () => {
    const { m, on } = scene(), under: Vec3 = [0, 0, 1.5];
    // The bar lies 3 mm under the slab's underside, which is of the rest.
    expect(hangsOver(m, on, 1.5)(under)).toBe(true);
    expect(hangsOver(m, on, 1.5, (_a, _b, c) => c < 7)(under)).toBe(false);
    // Skin of the rest that stays is still in the way.
    expect(hangsOver(m, on, 1.5, () => false)(under)).toBe(true);
  });

  it('without that size the plan has no such edge, and the sheet alone is wrong by more than a tenth of a mm along the bar', () => {
    const { m, on } = scene(), plan = planAlong(m, on, frame, 0, coarse, false);
    expect(plan.jump).toBeUndefined();
    const wrong = [...places(-0.15).filter(([a, b, c]) => plan.above(a, b, c) <= 0), ...places(0.15).filter(([a, b, c]) => plan.above(a, b, c) > 0)];
    expect(wrong.length).toBeGreaterThan(8);
  });
});

describe('a surface that touches itself along an edge', () => {
  it('is closed once its points are a hair apart, and a sound one is left alone', () => {
    const { Manifold: M } = engine, box = M.cube([4, 4, 4]).getMesh(), one = Float32Array.from(box.vertProperties), two = one.map((v, i) => (i % 3 === 2 ? v : v + 4));
    // Two boxes that share the points of one upright edge.
    const both: TriMesh = { positions: Float32Array.from([...one, ...two]), indices: Uint32Array.from([...box.triVerts, ...Array.from(box.triVerts, (i) => i + one.length / 3)]) };
    expect(sealed(both)).toBe(false);
    const made = unpinched(both);
    expect(sealed(made)).toBe(true);
    expect(Math.max(...made.positions.map((v, i) => Math.abs(v - both.positions[i]!)))).toBeLessThan(0.005);
    const ball = sphere(5, 12);
    expect(unpinched(ball)).toBe(ball);
  });
});

describe('what comes loose only with the room between the parts', () => {
  // A block with a small lump on a thread; what cuts the rest takes the top of the block and the thread.
  const loose = (seen: number, other: number, takes: boolean, left = false): number => withSolids((own) => {
    const { Manifold: M } = engine, box = (a: Vec3, b: Vec3): Manifold => own(own(M.cube([b[0] - a[0], b[1] - a[1], b[2] - a[2]])).translate(a)), whole = own(M.union([box([0, 0, 0], [20, 20, 20]), box([19, 9, 4], [22, 9.2, 4.2]), box([21.5, 7, 2], [25, 11, 6])]));
    const rest = own(M.union([box([-1, -1, 15], [30, 21, 21]), box([20.1, 8, 3.9], [21.4, 10, 4.3])]));
    const found = looseWithRoom(own, whole, rest, left ? box([21, 6, 1], [26, 12, 7]) : undefined, { sizes: { ...sizes, backShare: splitterDefaults.byHand.backShare }, takes }, 200, () => ({ seenMm2: seen, otherMm2: other }));
    return found.reduce((sum, q) => sum + q.volume(), 0);
  });
  it('goes to the part when most of its skin was chosen', () => expect(loose(60, 5, false)).toBeCloseTo(56, 0));
  it('stays where it is when its skin is of the rest and nothing goes along', () => expect(loose(60, 50, false)).toBe(0));
  it('is not taken back when it is left out of both on purpose', () => expect(loose(60, 5, true, true)).toBe(0));
});

describe('a lump of skin on the wrong part', () => {
  // A ball: its upper half is chosen, with a flower of the rest in the middle of it.
  const m = sphere(20, 60), flower = pick(m, (c) => c[2] > 18), top = pick(m, (c) => c[2] > 0 && c[2] <= 18), all = new Uint8Array(top.length).fill(1);
  const part = (chosen: boolean, on: (t: number) => boolean) => { const list = [...top.keys()].filter(on); return { chosen, mesh: { positions: m.positions, indices: Uint32Array.from(list.flatMap((t) => [...m.indices.subarray(3 * t, 3 * t + 3)])), source: Int32Array.from(list) } }; };
  const spot = pick(m, (c) => Math.hypot(c[0] - 20, c[1]) < 6 && c[2] > 0), low = pick(m, (c) => Math.hypot(c[0] + 20, c[1]) < 6 && c[2] <= 0), size = (on: Uint8Array): number => on.reduce((sum, yes, t) => sum + (yes ? triangleArea(m.positions, m.indices, t) : 0), 0);
  const lump = (takes: (t: number) => boolean, seen = all): number => lumpOf(m, top, seen, (t) => t, [part(true, takes), part(false, (t) => !takes(t))]);
  it('is none when each has its own', () => expect(lump((t) => top[t] === 1)).toBe(0));
  it('is the tuft that was chosen and stays on the rest', () => expect(lump((t) => top[t] === 1 && !spot[t])).toBeCloseTo(size(spot), 3));
  it('is what was torn off the rest', () => expect(lump((t) => top[t] === 1 || low[t] === 1)).toBeCloseTo(size(low), 3));
  it('is not a flower that goes along whole', () => expect(lump((t) => top[t] === 1 || flower[t] === 1)).toBe(0));
  it('is nothing that nobody sees', () => expect(lump((t) => top[t] === 1 && !spot[t], Uint8Array.from(spot, (yes) => 1 - yes))).toBe(0));
  it('counts a triangle that the line divided once, not for each of its pieces', () => {
    // Two triangles beside each other are of the same one of the file, and only one of them is on the wrong part.
    const { indices: x } = m, a = [...spot.keys()].find((t) => spot[t] && top[t])!, b = [...top.keys()].find((t) => t !== a && top[t] && [0, 1, 2].filter((k) => [0, 1, 2].some((q) => x[3 * t + k] === x[3 * a + q])).length === 2)!, from = (t: number): number => (t === b ? a : t);
    const parts = [part(true, (t) => top[t] === 1 && t !== a), part(false, (t) => !top[t] || t === a)].map((q) => ({ ...q, mesh: { ...q.mesh, source: q.mesh.source.map(from) } }));
    expect(lumpOf(m, top, all, from, parts)).toBeCloseTo(triangleArea(m.positions, x, a), 1);
  });
  it('and too much missing skin: the next way is taken', () => {
    const ball = sphere(12, 24), half = pick(ball, (c) => c[2] > 0), ways: string[] = [];
    const second = cutPull(engine, ball, half, { ...sizes, tries: 2, ways: 40 }, undefined, false, undefined, ({ way }) => ways.push(way.join()) > 1);
    expect(new Set(ways).size).toBe(2);
    expect(second.way.join()).toBe(ways[1]);
  });
  it('and a way refused for missing skin is tried once more with the loose pieces going along', () => {
    const ball = sphere(12, 16), half = pick(ball, (c) => c[2] > 0), ways: string[] = [];
    expect(codeOf(() => cutPull(engine, ball, half, { ...sizes, tries: 2, ways: 40, againAlong: true }, undefined, true, undefined, ({ way }) => { ways.push(way.join()); return false; }))).toBe('cut-failed');
    // Both ways, each without and then with the pieces: before, a way refused once was never asked again.
    expect(ways.length).toBe(4);
    expect(ways.slice(2)).toEqual(ways.slice(0, 2));
  }, 240_000);
  it('but not with the sizes of a split kept before: a way refused once is not asked again, and no other cut comes out', () => {
    const ball = sphere(12, 16), half = pick(ball, (c) => c[2] > 0), ways: string[] = [];
    expect(codeOf(() => cutPull(engine, ball, half, { ...sizes, tries: 2, ways: 40 }, undefined, true, undefined, ({ way }) => { ways.push(way.join()); return false; }))).toBe('cut-failed');
    expect(ways.length).toBe(2);
    // Only the first cut refused, one way: with the older sizes there is no cut, with the new one the same way gives one.
    let looked = 0;
    expect(codeOf(() => cutPull(engine, ball, half, { ...sizes, tries: 1, ways: 40 }, undefined, true, undefined, () => ++looked > 1))).toBe('cut-failed');
    expect(looked).toBe(1);
    looked = 0;
    expect(cutPull(engine, ball, half, { ...sizes, tries: 1, ways: 40, againAlong: true }, undefined, true, undefined, () => ++looked > 1).parts.length).toBeGreaterThan(1);
    expect(looked).toBe(2);
  }, 240_000);
  it('builds only one pair of cutters for the same plan across both passes and the deferred fallback', () => {
    const ball = sphere(12, 24), half = pick(ball, (c) => c[2] > 0), one = { ...sizes, tries: 1, ways: 40, lumpMm2: -1 };
    const levels = vi.spyOn(engine.Manifold, 'levelSet');
    try {
      const cut = cutPull(engine, ball, half, one, undefined, true);
      expect(levels).toHaveBeenCalledTimes(2);
      expect(cut.gates.passed).toBe(true);
    } finally {
      levels.mockRestore();
    }
  });
  it('finishes a sole deferred way without repeating its first split or marking a rejected fallback as tried', () => {
    const ball = sphere(12, 24), half = pick(ball, (c) => c[2] > 0), one = { ...sizes, tries: 1, ways: 40, lumpMm2: -1 };
    const failed = new Set<number>();
    let splits = 0;
    expect(codeOf(() => cutPull(engine, ball, half, one, (stage) => { if (stage === 'cutting') splits++; }, false, failed, () => false))).toBe('cut-failed');
    expect(splits).toBe(2);
    expect(failed.size).toBe(0);
  });
  // Also when every way was put off because of a lump (-1).
  it.each([undefined, -1])('and when no way will do it says so (lump %s)', (lumpMm2) => {
    const ball = sphere(12, 16), half = pick(ball, (c) => c[2] > 0);
    expect(codeOf(() => cutPull(engine, ball, half, { ...sizes, tries: 2, ways: 40, lumpMm2 }, undefined, false, undefined, () => false))).toBe('cut-failed');
  }, 120_000);
  it('does not keep a part from coming off when every way has one', () => {
    const ball = sphere(12, 24), half = pick(ball, (c) => c[2] > 0), few = { ...sizes, tries: 2, ways: 40 }, usual = cutPull(engine, ball, half, few), none = cutPull(engine, ball, half, { ...few, lumpMm2: -1, leans: 1 });
    expect(none.parts.map((q) => q.chosen)).toEqual(usual.parts.map((q) => q.chosen));
    expect(none.wrongMm2).toBeLessThanOrEqual(usual.wrongMm2 + 1);
  });
});

describe('the edges of what stays behind, found between the points of the cutter', () => {
  // A block with a shelf over one half of it, 6 mm up; nothing of it is chosen.
  const shelf = (): TriMesh => joinedBoxes([[[-10, -10, -10], [10, 10, 0]], [[8, -10, 0], [10, 10, 6]], [[0, -10, 6], [10, 10, 8]]]);
  it('how far a place is from where the rest hangs over it, to a few hundredths and not in steps', () => {
    const m = shelf(), reach = 1.2, fine = splitterDefaults.byHand.sharp.sharpMm, shade = shadeOf(restOver(m, new Uint8Array(m.indices.length / 3)), 1, reach, fine);
    // The shelf begins at 0: beside it so far from it, under it as far in.
    for (const x of [-1.1, -0.7, -0.33, -0.1, 0.1, 0.33, 0.7, 1.1]) expect(Math.abs(shade([x, 0.3, 2]) + x)).toBeLessThanOrEqual(fine);
    expect([shade([-3, 0, 2]), shade([4, 0, 2])]).toEqual([reach, -reach]);
    // Just under the shelf the way up to where it no longer counts is the shorter one: the shelf top is at 8, and counts from 1 mm above a place.
    expect(shade([4, 0, 6.5])).toBeCloseTo(-0.5, 5);
    expect(shade([4, 0, 7.5])).toBeGreaterThan(0);
  });
  it('how deep a place lies in the model, by its skin where that is near', () => {
    const ball = sphere(10, 96), top = pick(ball, (c) => c[2] > 0), half = (yes: boolean): TriTree => new TriTree(ball.positions, Uint32Array.from(ball.indices.filter((_, i) => !!top[Math.floor(i / 3)] === yes)));
    const deep = depthOf(half(true), half(false), (a, b, c) => Math.hypot(a, b, c) < 10.4, 0.6), at = (r: number): number => deep([0.6 * r, 0, 0.8 * r]);
    // The grid of the plan says in at 10.2; the skin says out, and by how much.
    for (const r of [9.5, 9.8, 9.95, 10.05, 10.2, 10.5]) expect(Math.abs(at(r) - (10 - r))).toBeLessThan(0.03);
    expect([at(5), at(10.3) < 0, at(12)]).toEqual([0.6, true, -0.6]);
  });
  it('a head of hair round an ear comes off whole with these, and the ear stays on the head', () => {
    const { Manifold: M } = engine, q = M.union([M.sphere(20, 96), M.cylinder(26, 9, 9, 48).translate([0, 0, -40]), M.sphere(4, 32).scale([0.6, 1, 1.4]).translate([20, 0, 0])]).refineToLength(1).getMesh();
    const m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }), ear = (c: Vec3): boolean => Math.hypot((c[0] - 20) / 0.6, c[1], c[2] / 1.4) < 4.15 && Math.hypot(c[0], c[1], c[2]) > 20.02;
    const on = pick(m, (c) => !ear(c) && Math.hypot(c[0], c[1], c[2]) < 20.5 && (c[2] > 12 || (c[1] > -4 && c[2] > -10)));
    const cut = cutPull(engine, m, on, { ...sizes, ...splitterDefaults.byHand, ...splitterDefaults.byHand.sharp }, undefined, true, new Set()), earOn = (p: PullCut['parts'][number]['mesh']): number => p.source.reduce((s, src, t) => s + (src >= 0 && ear(middle(m, src)) ? triangleArea(p.positions, p.indices, t) : 0), 0);
    sound(cut);
    expect(cut.parts.map((p) => p.chosen)).toEqual([true, false]);
    expect(earOn(cut.parts[0]!.mesh)).toBeLessThan(0.03 * earOn(cut.parts[1]!.mesh));
    expect(inTheWay(cut)).toBeLessThan(0.1);
  }, 240_000);
});

describe('a whole part taken off by hand, weighed against other ways', () => {
  it('has squares of a size in mm under it, however long it is, and no more of them than there is room for', () => {
    // A cap on a rod 140 mm long: counted over its length, the squares are as wide as the teeth they leave.
    const { Manifold: M } = engine, q = M.cube([140, 12, 12], true).refineToLength(2).getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }), on = pick(m, ([, , z]) => z > 2);
    const frame = frameOf([0, 0, 1]), { fineCells, rootMm } = sizes, { squareMm } = splitterDefaults.byHand, step = (finest?: number): number => columnsOf(m, on, frame, fineCells, rootMm, false, finest).grid.step;
    expect(step()).toBeGreaterThan(1.5 * squareMm);
    expect(step(squareMm)).toBeCloseTo(squareMm, 6);
    // A short part has finer squares than that already, and keeps them.
    const s = M.cube([30, 12, 12], true).refineToLength(2).getMesh(), small = connect({ positions: Float32Array.from(s.vertProperties), indices: s.triVerts }), of = pick(small, ([, , z]) => z > 2);
    expect(columnsOf(small, of, frame, fineCells, rootMm, false, squareMm).grid.step).toBe(columnsOf(small, of, frame, fineCells, rootMm).grid.step);
    // What would take more squares than there is room for gets wider ones, but none wider than without the size.
    const b = M.cube([400, 300, 300], true).refineToLength(40).getMesh(), big = connect({ positions: Float32Array.from(b.vertProperties), indices: b.triVerts }), top = pick(big, ([, , z]) => z > 100), wide = columnsOf(big, top, frame, fineCells, rootMm, false, squareMm).grid;
    expect(wide.step).toBeGreaterThan(squareMm);
    expect(wide.step).toBeLessThan(columnsOf(big, top, frame, fineCells, rootMm).grid.step);
    expect(wide.n[0] * wide.n[1] * wide.n[2]).toBeLessThan(5e7);
  });

  it('is cut along the one way that is asked for, or along any but those that are known, and says which way it took', () => {
    const m = connect(sphere(15, 48)), cap = pick(m, ([x, y, z]) => z > 3 + 2 * Math.sin(3 * Math.atan2(y, x))), flat = { ...sizes, flat: splitterDefaults.pullFlat }, first = cutPull(engine, m, cap, flat);
    expect(first.at).toBe(0);
    // The same way once more: the same cut.
    const again = cutPull(engine, m, cap, { ...flat, onlyWay: first.at });
    expect(again.at).toBe(first.at);
    expect(again.way).toEqual(first.way);
    expect(solidOf(again.parts[0]!.mesh).volume()).toBeCloseTo(solidOf(first.parts[0]!.mesh).volume(), 6);
    // Without it: another way, or none at all, never the same.
    let other: PullCut | null = null;
    try { other = cutPull(engine, m, cap, { ...flat, notWays: [first.at] }); } catch (e) { expect((e as MeshError).code).toBe('cut-failed'); }
    if (other) { expect(other.at).not.toBe(first.at); expect(other.way).not.toEqual(first.way); sound(other); }
    // No way is left: nothing is cut.
    expect(() => cutPull(engine, m, cap, { ...flat, onlyWay: 0, notWays: [0] })).toThrow(MeshError);
  }, 600_000);
});

describe('a large piece of the rest that comes loose and shows little', () => {
  // A lid reaches out over the side of a block; under the reach hangs a box, on the lid alone. Faces of earlier cuts are all round the box,
  // as of a piece inside a figure: only a patch under it shows.
  const scene = (): { m: TriMesh; on: Uint8Array; source: Int32Array } => {
    const m = joinedBoxes([[[-20, -20, -20], [20, 20, 0]], [[-20, -20, 0], [46, 20, 8]], [[22, -11, -20], [44, 11, 0]]], 1.5), on = pick(m, ([x, , z]) => z > 0.01 || (x > 20 && z > -0.01));
    return { m, on, source: Int32Array.from(on, (_, t) => { const [x, y, z] = middle(m, t); return x > 21.99 && z < -0.01 && !(z < -19.99 && Math.abs(x - 33) < 8.5 && Math.abs(y) < 8.5) ? -1 : t; }) };
  };
  it('goes with the part it lies on and is no reason against the way, and the cut says which skin went along', () => {
    const { m, on, source } = scene(), hidden = { ...m, source }, cut = (more: object): PullCut => cutPull(engine, hidden, on, { ...sizes, own: true, ...more }, undefined, true, new Set());
    // As ever: the patch counts as skin on the wrong part, and there is no way.
    expect(codeOf(() => cut({}))).toBe('cut-failed');
    const made = cut({ looseAlong: true });
    expect(made.parts.map((p) => p.chosen)).toEqual([true, false]);
    sound(made);
    // The lid, 66 x 40 x 8 mm, has the box of 22 x 22 x 20 with it, and the block of 40 x 40 x 20 has nothing of it.
    expect(made.parts[0]!.volumeMm3).toBeGreaterThan(21120 + 0.9 * 9680);
    expect(made.parts[1]!.volumeMm3).toBeLessThan(32000 + 0.1 * 9680);
    // The patch is skin of the rest on the part. Told as gone along, it is not skin on the wrong side.
    const patch = [...source.keys()].filter((t) => source[t]! >= 0 && middle(m, t)[0] > 21.99 && middle(m, t)[2] < -19.99);
    expect([...made.along!].sort((a, b) => a - b)).toEqual(patch);
    expect(wrongSkin(hidden, on, made.parts)).toBeGreaterThan(250);
    expect(wrongSkin(hidden, on, made.parts, null, made.along)).toBeLessThan(60);
  }, 600_000);
  it('is not said to have gone along where it stays a piece of the rest: one larger than the part it hangs on', () => {
    // The same with a thin lid and a deep box, 22 x 22 x 40 mm under a lid of 2.5 mm: the box is larger than the lid, lies with nothing larger and
    // is kept as it is. Of its skin a band and the patch under it show (second reader, 2026-12-30: all 324 of them were told as gone along).
    const m = joinedBoxes([[[-20, -20, -40], [20, 20, 0]], [[-20, -20, 0], [46, 20, 2.5]], [[22, -11, -40], [44, 11, 0]]], 2), on = pick(m, ([x, , z]) => z > 0.01 || (x > 20 && z > -0.01));
    const shows = (t: number): boolean => { const [x, y, z] = middle(m, t); return !(x > 21.99 && z < -0.01) || (z < -3 && z > -5) || (z < -39.99 && Math.abs(x - 33) < 8.5 && Math.abs(y) < 8.5); };
    const source = Int32Array.from(on, (_, t) => (shows(t) ? t : -1)), hidden = { ...m, source }, patch = new Set([...source.keys()].filter((t) => source[t]! >= 0 && middle(m, t)[0] > 21.99 && middle(m, t)[2] < -0.01));
    const cut = cutPull(engine, hidden, on, { ...sizes, own: true, looseAlong: true, join: undefined }, undefined, true, new Set());
    expect(patch.size).toBeGreaterThan(100);
    // Three pieces: the lid, the block and the box, which has all of its own skin.
    expect(cut.parts.map((p) => p.chosen)).toEqual([true, false, false]);
    const box = cut.parts.find((p) => !p.chosen && p.mesh.source.some((s) => patch.has(s)))!;
    expect(new Set(box.mesh.source.filter((s) => patch.has(s))).size).toBe(patch.size);
    expect(box.volumeMm3).toBeGreaterThan(0.9 * 22 * 22 * 40);
    // None of it is told as gone along, and nothing of it is on the wrong side.
    expect((cut.along ?? []).filter((s) => patch.has(s))).toEqual([]);
    expect(wrongSkin(hidden, on, cut.parts)).toBeCloseTo(wrongSkin(hidden, on, cut.parts, null, cut.along), 6);
  }, 600_000);
  it('is a part of its own all the same when enough of it shows', () => {
    const { m, on } = scene(), cut = cutPull(engine, m, on, { ...sizes, own: true, looseAlong: true }, undefined, true, new Set());
    expect(cut.parts.map((p) => p.chosen)).toEqual([true, false, false]);
    expect(cut.along).toBeUndefined();
  }, 600_000);
});
