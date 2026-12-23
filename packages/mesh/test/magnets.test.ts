import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { magnetDefaults, splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, connectParts, cutAtPlane, loadEngine, magnetChoices, magnetHold, magnetMarks, magnetMeshes, magnetParts, magnetsToBuy, magnetTestPiece, pegMesh, pegParts, volume, type Engine, type Magnet, type MagnetAsk, type MagnetJoint, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';

const sizes = magnetDefaults, pegs = { ...splitterDefaults.pegs, post: undefined }, five: Magnet = { diameterMm: 5, thickMm: 2 };
const deep = (m: Magnet): number => sizes.belowMm + m.thickMm + sizes.glueMm;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => {
  const m = s.getMesh();
  return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts });
};
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const halves = (s: Manifold, z = 0, normal: Vec3 = [0, 0, 1]): Local[] => cutAtPlane(engine, meshOf(s), { normal, point: [0, 0, z] }).parts.map((p) => p.mesh as Local).sort((a, b) => lowest(a) - lowest(b));
const lowest = (m: TriMesh): number => m.positions.reduce((s, v, i) => (i % 3 === 2 ? Math.min(s, v) : s), Infinity);
/** A part cut again, with its first cut face still known as one. */
const again = (part: Local, z: number): Local[] => cutAtPlane(engine, part, { normal: [0, 0, 1], point: [0, 0, z] }).parts.map((p) => { const m = p.mesh as Local; return { ...m, source: m.source.map((s) => (s < 0 ? -1 : part.source[s]!)) }; }).sort((a, b) => lowest(a) - lowest(b));
const block = (x: number, y: number, z = 40): Local[] => halves(engine.Manifold.cube([x, y, z], true));
const make = (parts: Local[], magnet = five, hold?: MagnetAsk['hold'], withPegs = true): { parts: Local[]; joints: MagnetJoint[] } => magnetParts(engine, parts, sizes, () => ({ magnet, ...(hold && { hold }) }), withPegs ? pegs : null);
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const off = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const shared = (a: Manifold, b: Manifold): number => a.intersect(b).volume();
/** What was taken out of a part. */
const gone = (before: Local, after: Local): Manifold => solidOf(before).subtract(solidOf(after));
/** Room between a pocket and the outside of its part, or another hole: the whole part, less the pocket made `mm` larger, stays in one closed shell. */
const wallOf = (before: Local, after: Local): number => {
  // The pocket opens on the cut face, so that face is moved away first: what is left of the skin is what the wall is measured to.
  const hole = gone(before, after), big = solidOf(before), box = big.boundingBox(), up = box.min[2] > -1e-3;
  const inside = big.add(big.translate([0, 0, up ? -5 : 5])), hull = engine.Manifold.cube([200, 200, 200], true).subtract(inside);
  return hull.minGap(hole, 10);
};

describe('magnet pockets', () => {
  it('makes two round pockets in both parts, on one line, as wide and deep as the magnet with its room', () => {
    const given = block(40, 20), { parts, joints } = make(given);
    expect(joints).toHaveLength(1);
    const [j] = joints;
    expect(j).toMatchObject({ hold: 'two', why: null, text: '' });
    expect(j!.pairs).toHaveLength(2);
    for (const { pockets: [p, q], gapMm } of j!.pairs) {
      expect(p.diameterMm).toBeCloseTo(5.2, 6);
      expect(p.depthMm).toBeCloseTo(2.3, 6);
      expect(dot(p.way, q.way)).toBeCloseTo(-1, 6);
      // One line: the way from one mouth to the other, and they touch.
      expect(Math.hypot(...off(p.at, q.at))).toBeLessThan(1e-4);
      expect(gapMm).toBeCloseTo(2 * sizes.belowMm, 4);
    }
    parts.forEach((p, i) => {
      expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
      const pieces = gone(given[i]!, p).decompose();
      expect(pieces).toHaveLength(2);
      for (const m of pieces) {
        const b = m.boundingBox();
        expect(b.max[2] - b.min[2]).toBeCloseTo(2.3, 3);
        // Flat sides at 2.6 from the middle, so the corners reach a little further: never narrower than asked.
        expect(b.max[0] - b.min[0]).toBeGreaterThan(5.2 - 1e-3);
        expect(b.max[0] - b.min[0]).toBeLessThan(5.22);
        // Straight walls: as wide at every depth.
        expect(m.volume()).toBeCloseTo(m.slice((b.min[2] + b.max[2]) / 2).area() * 2.3, 2);
      }
      expect(wallOf(given[i]!, p)).toBeGreaterThan(sizes.wallMm - 0.01);
    });
    // The magnets fit in with the room, below the face, and the parts pull straight apart with them in.
    const magnets = magnetMeshes(engine, j!).map(solidOf);
    expect(magnets).toHaveLength(4);
    for (const m of magnets) for (const p of parts) expect(shared(m, solidOf(p))).toBeLessThan(1e-6);
    const [low, high] = parts.map(solidOf).sort((a, b) => a.boundingBox().min[2] - b.boundingBox().min[2]);
    for (const by of [0, 0.5, 1, 3]) {
      const moved = high!.translate([0, 0, by]);
      expect(shared(low!, moved)).toBeLessThan(1e-3);
      for (const m of magnets) if (m.boundingBox().max[2] < 0) expect(shared(m, moved)).toBeLessThan(1e-6);
    }
    expect(magnets.map((m) => Math.min(Math.abs(m.boundingBox().min[2]), Math.abs(m.boundingBox().max[2]))).every((d) => Math.abs(d - sizes.belowMm) < 1e-3)).toBe(true);
  });

  it('takes the magnet that was chosen, common or not', () => {
    for (const magnet of [...sizes.common, { diameterMm: 7.5, thickMm: 1.5 }]) {
      const { joints: [j] } = make(block(60, 40), magnet);
      expect(j!.pairs).toHaveLength(2);
      expect(j!.pairs[0]!.pockets[0]).toMatchObject({ diameterMm: magnet.diameterMm + 2 * sizes.roomMm, depthMm: deep(magnet) });
    }
    for (const bad of [{ diameterMm: 0, thickMm: 2 }, { diameterMm: 5, thickMm: 50 }, { diameterMm: NaN, thickMm: 2 }]) expect(() => make(block(60, 40), bad)).toThrow(/magnet/);
  });

  it('never makes the pocket smaller: a face that is too small says so and names the largest that fits', () => {
    // 10 mm wide: 5.2 + 2 x 1.2 = 7.6 fits, 6.2 + 2.4 = 8.6 fits, 8.2 + 2.4 = 10.6 does not.
    const given = block(10, 10), { parts, joints: [j] } = make(given, { diameterMm: 8, thickMm: 3 });
    expect(j).toMatchObject({ pairs: [], hold: null, why: 'small-face', largest: { diameterMm: 6, thickMm: 3 } });
    expect(j!.text).toContain('too small for a magnet of 8 × 3 mm');
    expect(j!.text).toContain('10.6 mm');
    expect(j!.text).toContain('6 × 3 mm');
    expect(parts[0]).toBe(given[0]);
    expect(make(given, j!.largest!).joints[0]).toMatchObject({ why: null });
    // Just enough, and just not.
    expect(make(block(7.65, 7.65), five).joints[0]!.pairs).toHaveLength(1);
    expect(make(block(7.55, 7.55), five).joints[0]).toMatchObject({ why: 'small-face', largest: { diameterMm: 4, thickMm: 2 } });
    expect(make(block(4, 4), five).joints[0]).toMatchObject({ why: 'small-face' });
    expect(make(block(4, 4), five).joints[0]!.largest).toBeUndefined();
    expect(make(block(4, 4), five).joints[0]!.text).toContain('None of the common sizes');
  });

  it('keeps the wall behind and beside the pocket, and says which is too thin', () => {
    // A plate 3 mm thick on a block: 2.3 + 1.2 = 3.5 is too much, a magnet of 1 mm takes 1.3 + 1.2 = 2.5.
    const plate = halves(engine.Manifold.cube([40, 40, 40], true), 17);
    expect(make(plate).joints[0]).toMatchObject({ pairs: [], why: 'thin-behind', largest: { diameterMm: 3, thickMm: 1 } });
    expect(make(plate).joints[0]!.text).toContain('left behind');
    expect(make(halves(engine.Manifold.cube([40, 40, 40], true), 16.45)).joints[0]!.pairs).toHaveLength(2);
    // Two cones, tip to foot: the face is wide enough, but both get narrow at once.
    const cone = engine.Manifold.cylinder(10, 4.2, 0.2, 96).add(engine.Manifold.cylinder(10, 4.2, 0.2, 96).rotate([180, 0, 0]));
    expect(make(halves(cone)).joints[0]).toMatchObject({ pairs: [], why: 'thin-beside' });
  });

  it('puts one magnet in the middle where two do not fit, with a peg beside it if there is room, and says when the parts can turn', () => {
    const one = make(block(12, 12)).joints[0]!;
    expect(one).toMatchObject({ hold: 'one', why: null });
    expect(one.text).toContain('lets the parts turn');
    expect(Math.hypot(one.pairs[0]!.pockets[0].at[0], one.pairs[0]!.pockets[0].at[1])).toBeLessThan(0.1);
    // Two of a smaller size would fit, which is told; and they do.
    expect(one.largest).toBeDefined();
    expect(make(block(12, 12), one.largest).joints[0]!.hold).toBe('two');
    // Asked for one, or for a peg.
    expect(make(block(40, 40), five, 'one').joints[0]).toMatchObject({ hold: 'one' });
    expect(make(block(40, 40), five, 'one').joints[0]!.pairs).toHaveLength(1);
    const peg = make(block(40, 40), five, 'peg').joints[0]!;
    expect(peg).toMatchObject({ hold: 'peg', peg: { mode: 'on', widthMm: 5 } });
    // No pegs to be had: two magnets or one.
    expect(make(block(40, 40), five, 'peg', false).joints[0]).toMatchObject({ hold: 'one' });
  });

  it('makes the peg beside the magnet, and both fit together', () => {
    const given = block(24, 16), { parts, joints, magnets: [m] } = connectParts(engine, given, pegs, sizes, () => ({ magnet: five, hold: 'peg' }));
    expect(m).toMatchObject({ hold: 'peg', why: null });
    expect(joints[0]!.pegs).toHaveLength(1);
    const solid = solidOf(pegMesh(engine, joints[0]!.pegs[0]!, pegs)), mags = magnetMeshes(engine, m!).map(solidOf);
    for (const p of parts) {
      expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
      for (const s of [solid, ...mags]) expect(shared(s, solidOf(p))).toBeLessThan(1e-6);
    }
    // The pocket and the hole of the peg have the wall between them.
    for (const q of [0, 1]) {
      const [a, b] = gone(given[q]!, parts[q]!).decompose();
      expect(a!.minGap(b!, 20)).toBeGreaterThan(sizes.wallMm - 0.01);
    }
  });

  it('leaves the other joints their pegs, and gives a joint its peg back where the magnet does not fit', () => {
    // A bar in three: the pocket face at -10 and the peg at 10 share the middle part.
    const [low, rest] = halves(engine.Manifold.cube([30, 30, 60], true), -10), upper = again(rest!, 10);
    const given = [low!, ...upper], ask = (magnet: Magnet) => (a: number, b: number): MagnetAsk | undefined => (a === 0 && b === 1 ? { magnet } : undefined);
    const plain = pegParts(engine, given, pegs), { joints, magnets, parts } = connectParts(engine, given, pegs, sizes, ask(five));
    expect(plain.joints.map((j) => j.pegs.length)).toEqual([1, 1]);
    const at = (a: number, b: number) => joints.find((j) => j.parts.includes(a) && j.parts.includes(b))!;
    expect(magnets).toHaveLength(1);
    expect(at(0, 1)).toMatchObject({ pegs: [], why: 'off' });
    expect(at(1, 2).pegs).toHaveLength(1);
    for (const p of parts) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
    // The hole of the peg above, 8 mm into the middle part, keeps its wall to the pockets below.
    const pieces = gone(given[1]!, parts[1]!).decompose();
    expect(pieces).toHaveLength(3);
    for (const a of pieces) for (const b of pieces) if (a !== b) expect(a.minGap(b, 30)).toBeGreaterThan(sizes.wallMm - 0.01);
    const back = connectParts(engine, given, pegs, sizes, ask({ diameterMm: 29, thickMm: 3 }));
    expect(back.magnets[0]).toMatchObject({ pairs: [], why: 'small-face' });
    expect(back.joints.map((j) => j.pegs)).toEqual(plain.joints.map((j) => j.pegs));
    // And without any pegs.
    expect(connectParts(engine, given, null, sizes, ask(five))).toMatchObject({ joints: [], magnets: [{ hold: 'two' }] });
  });

  it('stays out of the holes that pegs have already, and says when one is in the way', () => {
    // The pegs first: the large one in the middle leaves a rim, where the pockets go.
    const pegged = pegParts(engine, block(60, 24), pegs), had = pegged.parts, { parts, joints: [j] } = make(had);
    expect(pegged.joints[0]!.pegs).toHaveLength(1);
    expect(j!.pairs).toHaveLength(2);
    const holes = block(60, 24).map((b, i) => gone(b, had[i]!));
    parts.forEach((p, i) => {
      for (const pocket of gone(had[i]!, p).decompose()) expect(pocket.minGap(holes[i]!, 30)).toBeGreaterThan(sizes.wallMm - 0.01);
      expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
    });
    // No rim left: the hole is named, not the size of the face.
    const full = pegParts(engine, block(24, 24), pegs).parts;
    expect(make(full, { diameterMm: 10, thickMm: 3 }).joints[0]).toMatchObject({ pairs: [], why: 'cut-near' });
  });

  it('stays out of the pockets of other joints', () => {
    // An L: a slab 6 mm thick between a part above it and one below, so that pockets from both sides would meet (2 x 2.3 + 1.2 > 5).
    const bar = engine.Manifold.cube([14, 14, 45], true), [low, rest] = halves(bar, -2.5), [slab, top] = again(rest!, 2.5);
    const { joints, parts } = magnetParts(engine, [low!, slab!, top!], sizes, (a, b) => (b - a === 1 ? { magnet: five, hold: 'one' } : undefined));
    expect(joints[0]!.pairs).toHaveLength(1);
    // The second one has no place left over the first (14 mm is too narrow to go beside it), a thin one still has.
    expect(joints[1]).toMatchObject({ pairs: [], why: 'cut-near', largest: { diameterMm: 3, thickMm: 1 } });
    for (const p of parts) expect(checkMesh(engine, p).ready).toBe(true);
    const wide = halves(engine.Manifold.cube([40, 14, 45], true), -2.5), cut = again(wide[1]!, 2.5);
    const both = magnetParts(engine, [wide[0]!, ...cut], sizes, (a, b) => (b - a === 1 ? { magnet: five, hold: 'one' } : undefined));
    expect(both.joints.map((j) => j.pairs.length)).toEqual([1, 1]);
    const [p, q] = gone(cut[0]!, both.parts[1]!).decompose();
    expect(p!.minGap(q!, 30)).toBeGreaterThan(sizes.wallMm - 0.01);
  });

  it('stands square to a slanted cut', () => {
    const normal: Vec3 = [Math.sin(0.6), 0, Math.cos(0.6)], given = halves(engine.Manifold.cube([40, 24, 60], true), 0, normal), { parts, joints: [j] } = make(given);
    expect(j!.pairs).toHaveLength(2);
    for (const { pockets, gapMm } of j!.pairs) {
      for (const p of pockets) expect(Math.abs(dot(p.way, normal))).toBeCloseTo(1, 5);
      expect(gapMm).toBeCloseTo(0.4, 3);
    }
    parts.forEach((p, i) => {
      expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
      expect(gone(given[i]!, p).volume()).toBeCloseTo(2 * 32 * Math.tan(Math.PI / 64) * 2 * 2.6 ** 2 * 2.3, 1);
    });
  });

  it('reaches across the room under a part, and takes a little curve but not a lot', () => {
    const [low, high] = block(30, 30), lifted = { ...high!, positions: high!.positions.map((v, i) => (i % 3 === 2 ? v + 0.4 : v)) } as Local;
    const { joints: [j] } = make([low!, lifted]);
    expect(j!.pairs[0]!.gapMm).toBeCloseTo(0.8, 3);
    const far = { ...high!, positions: high!.positions.map((v, i) => (i % 3 === 2 ? v + 2 : v)) } as Local;
    expect(make([low!, far]).joints[0]).toMatchObject({ pairs: [], why: 'apart' });
    // A block cut by a ball of radius `r`: over the mouth of 5.2 mm the face rises r - sqrt(r2 - 2.6^2), 0.06 mm at 60 and 0.75 mm at 5.
    const cut = (r: number): Local[] => {
      const cube = engine.Manifold.cube([24, 24, 30], true), ball = engine.Manifold.sphere(r, 256).translate([0, 0, -r]);
      const made = (s: Manifold): Local => { const m = meshOf(s); return { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => ([0, 1, 2].every((k) => Math.abs(Math.hypot(...([0, 1].map((a) => m.positions[3 * m.indices[3 * t + k]! + a]!) as [number, number]), m.positions[3 * m.indices[3 * t + k]! + 2]! + r) - r) < 0.02) ? -1 : t)) }; };
      return [made(cube.intersect(ball)), made(cube.subtract(ball))];
    };
    const flat = cut(60), bent = make(flat, five, 'one'), pair = bent.joints[0]!.pairs[0]!;
    expect(bent.joints[0]!.why).toBeNull();
    expect(pair.gapMm).toBeGreaterThan(0.4);
    expect(pair.gapMm).toBeLessThan(0.4 + 2 * sizes.flatMm);
    bent.parts.forEach((p) => expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 }));
    for (const m of magnetMeshes(engine, bent.joints[0]!)) for (const p of bent.parts) expect(shared(solidOf(m), solidOf(p))).toBeLessThan(1e-6);
    expect(make(cut(5), five).joints[0]).toMatchObject({ pairs: [], why: 'not-flat' });
  });

  it('stands square to the flat floor of a plug with slanted walls, and stays inside it', () => {
    // A plug 6 mm deep that gets narrower, more on one side than on the other, 0.4 mm above the floor of its recess and 0.15 mm from its walls.
    const { Manifold } = engine, plug = (by: number, low: number): Manifold => Manifold.hull([...[[-12, -9], [12, -9], [12, 9], [-12, 9]].map(([x, y]): Vec3 => [x! + Math.sign(x!) * by, y! + Math.sign(y!) * by, 0]), ...[[-10, -8], [7, -8], [7, 8], [-10, 8]].map(([x, y]): Vec3 => [x! + Math.sign(x!) * by, y! + Math.sign(y!) * by, low])]);
    const marked = (s: Manifold): Local => { const m = meshOf(s); return { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => ([0, 1, 2].every((k) => m.positions[3 * m.indices[3 * t + k]! + 2]! < 1e-4 && Math.abs(m.positions[3 * m.indices[3 * t + k]!]!) < 13 && m.positions[3 * m.indices[3 * t + k]! + 2]! > -7) ? -1 : t)) }; };
    const piece = marked(plug(0, -6).add(Manifold.cube([24, 18, 10]).translate([-12, -9, 0]))), body = marked(Manifold.cube([60, 50, 30], true).translate([0, 0, -15]).subtract(plug(0.15, -6.4))), given = [body, piece];
    const { parts, joints: [j] } = make(given);
    expect(j!.pairs).toHaveLength(2);
    for (const { pockets, gapMm } of j!.pairs) {
      for (const p of pockets) expect(Math.abs(p.way[2])).toBeCloseTo(1, 6);
      expect(pockets.map((p) => p.at[2]).sort()).toEqual([expect.closeTo(-6, 4), expect.closeTo(-6.4, 4)]);
      expect(gapMm).toBeCloseTo(0.8, 3);
    }
    const outside = Manifold.cube([80, 80, 80], true).subtract(solidOf(piece));
    for (const pocket of gone(piece, parts[1]!).translate([0, 0, 0.01]).decompose()) {
      // From its side walls to the slanted ones; its mouth is on the floor.
      const walls = outside.trimByPlane([0, 0, 1], -5.98);
      expect(walls.minGap(pocket.trimByPlane([0, 0, 1], -5.98), 10)).toBeGreaterThan(sizes.wallMm - 0.05);
    }
    for (const p of parts) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
  });

  it('puts one magnet in each of the two faces of a ring cut in half', () => {
    const { Manifold } = engine, given = halves(Manifold.cylinder(14, 40, 40, 96, true).subtract(Manifold.cylinder(20, 26, 26, 96, true)), 0, [1, 0, 0]), { joints: [j] } = make(given, { diameterMm: 8, thickMm: 3 });
    expect(j!.pairs.map((p) => Math.sign(p.pockets[0].at[1])).sort()).toEqual([-1, 1]);
  });

  it('says that the parts turn after all where the peg beside the magnet would lock them', () => {
    const { Manifold } = engine, cut = (s: Manifold): Local => { const m = meshOf(s); return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) }; };
    // As in the tests of the pegs: a frame with the middle of its upper bar in two halves.
    const frame = cut(Manifold.cube([100, 30, 100], true).subtract(Manifold.cube([60, 40, 60], true)).subtract(Manifold.cube([40, 40, 20], true).translate([0, 0, 40]))), left = cut(Manifold.cube([20, 30, 20], true).translate([-10, 0, 40])), right = cut(Manifold.cube([20, 30, 20], true).translate([10, 0, 40]));
    const { magnets, joints } = connectParts(engine, [frame, left, right], pegs, sizes, () => ({ magnet: five, hold: 'peg' }));
    expect(magnets.map((m) => m.pairs.length)).toEqual([1, 1, 1]);
    expect(joints.filter((j) => j.pegs.length)).toHaveLength(1);
    expect(magnets.filter((m) => m.hold === 'peg' && !m.text.includes('turn on each other'))).toHaveLength(1);
    expect(magnets.filter((m) => m.hold === 'one' && m.peg === undefined && m.text.includes('could not be made'))).toHaveLength(2);
  });

  it('gives the same pockets in whatever order the parts are given', () => {
    const given = halves(engine.Manifold.cube([40, 22, 50], true).add(engine.Manifold.cylinder(30, 9, 9, 64).translate([4, 0, 10])), 3, [0.2, 0.1, 1]);
    for (const hold of ['two', 'peg', 'one'] as const) {
      const [x, y] = [make(given, five, hold), make([given[1]!, given[0]!], five, hold)], at = (m: typeof x): number[][] => m.joints[0]!.pairs.flatMap((p) => p.pockets.map((q) => [...q.at, ...q.way]));
      expect(at(x).length).toBeGreaterThan(0);
      expect(at(y)).toEqual(at(x));
      expect(volume(y.parts[1]!)).toBeCloseTo(volume(x.parts[0]!), 6);
      expect(y.joints[0]!.pairs[0]!.pockets.map((p) => 1 - p.part)).toEqual(x.joints[0]!.pairs[0]!.pockets.map((p) => p.part));
    }
  });

  it('tells beforehand which common sizes fit, the same as when they are made', () => {
    for (const [parts, most] of [[block(12, 10), 2], [block(9, 30), 2], [halves(engine.Manifold.cube([30, 30, 40], true), 16), 2]] as const) {
      const choices = magnetChoices(parts, 1, 0, sizes);
      expect(choices.map((c) => c.magnet)).toEqual(sizes.common);
      expect(Math.max(...choices.map((c) => c.fit))).toBe(most);
      for (const { magnet, fit } of choices.filter((_, i) => i % 3 !== 1)) expect(make(parts, magnet, undefined, false).joints[0]!.pairs, JSON.stringify(magnet)).toHaveLength(fit);
    }
    expect(magnetChoices([block(9, 9)[0]!, { ...block(9, 9)[1]!, positions: block(9, 9)[1]!.positions.map((v) => v + 30) }], 0, 1, sizes).every((c) => c.fit === 0)).toBe(true);
  });

  it('counts what to buy, and marks the two pairs opposite ways so that turned by half the parts push off', () => {
    const { joints } = make(block(40, 20));
    expect(joints[0]!.pairs.map((p) => p.pockets.map((q) => q.mark))).toEqual([['seen', 'hidden'], ['hidden', 'seen']]);
    const other = make(block(60, 40), { diameterMm: 10, thickMm: 3 }, 'one').joints;
    expect(magnetsToBuy([...joints, ...other, ...joints])).toEqual([{ magnet: { diameterMm: 10, thickMm: 3 }, count: 2 }, { magnet: five, count: 8 }]);
    expect(magnetsToBuy([])).toEqual([]);
    expect(sizes.warning.text).toMatch(/children.*swallowed.*medical help/s);
  });

  it('estimates the hold: as a seller gives it for a thick iron plate, and less with more room between', () => {
    // supermagnete.de, product pages read 2026-12-22: across, thick, remanence of the grade, and the pull in newton.
    for (const [diameterMm, thickMm, remanence, newton] of [[5, 2, 1.445, 6.67], [5, 1, 1.345, 3.14], [5, 4, 1.345, 8.43], [5, 2, 1.27, 5.1]] as const) {
      // A pair 0.2 mm apart pulls as one magnet 0.1 mm from the plate. In contact the sum says more than the seller does.
      const f = magnetHold({ diameterMm, thickMm }, 0.2, remanence);
      expect(Math.abs(f / newton - 1), `${diameterMm} x ${thickMm}: ${f.toFixed(2)} N`).toBeLessThan(0.05);
      expect(magnetHold({ diameterMm, thickMm }, 0, remanence) / newton).toBeGreaterThan(1.2);
    }
    const at = [0, 0.2, 0.4, 0.8, 5].map((g) => magnetHold(five, g, sizes.remanenceT));
    expect([...at].sort((a, b) => b - a)).toEqual(at);
    // Far away, as two small bar magnets: 3 mu0 m^2 / (2 pi d^4).
    const m = (1.17 / (4e-7 * Math.PI)) * Math.PI * 0.0025 ** 2 * 0.002, d = 0.102;
    expect(magnetHold(five, 100, 1.17) / ((3 * 4e-7 * Math.PI * m * m) / (2 * Math.PI * d ** 4))).toBeCloseTo(1, 1);
  });

  it('adds no peg to a small joint because the parts beside it are held by magnets and not by pegs', () => {
    // A block cut level, its top cut in two: each half stands on the low part, and they meet in 200 mm² above it.
    const [low, top] = block(44, 20), upper = cutAtPlane(engine, top!, { normal: [1, 0, 0], point: [0, 0, 0] }).parts.map((p) => { const m = p.mesh as Local; return { ...m, source: m.source.map((s) => (s < 0 ? -1 : top!.source[s]!)) }; });
    const given = [low!, ...upper], whys = (joints: { parts: [number, number]; why: string | null; pegs: unknown[] }[]): string => joints.map((j) => `${[...j.parts].sort().join('')} ${j.pegs.length || j.why}`).sort().join(', ');
    expect(whys(pegParts(engine, given, { ...pegs, heldMm2: 500 }).joints)).toBe('01 1, 02 1, 12 held');
    const { joints, magnets } = connectParts(engine, given, { ...pegs, heldMm2: 500 }, sizes, (a) => (a === 0 ? { magnet: five } : undefined));
    expect(magnets.map((m) => m.hold)).toEqual(['two', 'two']);
    expect(whys(joints)).toBe('01 off, 02 off, 12 held');
    // Held by something else than a peg, said by hand; and nothing said is as before.
    expect(whys(pegParts(engine, given, { ...pegs, heldMm2: 500 }, [], { joints: (a, b) => (a + b < 3 ? { mode: 'off' } : undefined) }).joints)).toBe('01 off, 02 off, 12 1');
    expect(whys(pegParts(engine, given, { ...pegs, heldMm2: 500 }, [], { joints: (a, b) => (a + b < 3 ? { mode: 'off' } : undefined), held: [[0, 1], [2, 0]] }).joints)).toBe('01 off, 02 off, 12 held');
  });

  it('marks the magnets whose pen mark is seen in the pocket, on the side toward the other part', () => {
    const { parts, joints: [j] } = make(block(40, 20)), marks = magnetMarks(engine, j!, 0.35), pockets = j!.pairs.flatMap((p) => p.pockets);
    expect(marks.map((m) => !!m)).toEqual(pockets.map((p) => p.mark === 'seen'));
    expect(marks.filter(Boolean)).toHaveLength(2);
    marks.forEach((m, i) => {
      if (!m) return;
      const b = solidOf(m).boundingBox(), { at, way } = pockets[i]!, heights = [b.min[2], b.max[2]].map((z) => (z - at[2]) * way[2]);
      // On the magnet, below the face, and in the open: it is not in the part.
      expect(Math.max(...heights)).toBeCloseTo(sizes.belowMm, 3);
      expect(Math.min(...heights)).toBeGreaterThan(0);
      expect(b.max[0] - b.min[0]).toBeCloseTo(0.35 * 5, 1);
      for (const p of parts) expect(shared(solidOf(m), solidOf(p))).toBeLessThan(1e-6);
    });
  });

  it('makes a test piece with a pocket for each room, marked with dots', () => {
    for (const magnet of [five, { diameterMm: 10, thickMm: 3 }, { diameterMm: 3, thickMm: 1 }]) {
      const piece = magnetTestPiece(engine, magnet, sizes.testRoomsMm, sizes), solid = solidOf(piece), box = solid.boundingBox();
      expect(checkMesh(engine, { ...piece, source: new Int32Array(piece.indices.length / 3) })).toMatchObject({ ready: true, shells: 1 });
      expect(box.min[2]).toBeCloseTo(0, 6);
      expect(box.max[2]).toBeCloseTo(deep(magnet) + 2, 5);
      const holes = engine.Manifold.cube([box.max[0], box.max[1], box.max[2]]).subtract(solid).decompose(), pockets = holes.filter((h) => h.boundingBox().min[2] < 1).sort((a, b) => a.boundingBox().min[0] - b.boundingBox().min[0]);
      expect(pockets).toHaveLength(5);
      expect(holes).toHaveLength(5 + 15);
      pockets.forEach((p, i) => { const b = p.boundingBox(); expect(b.max[0] - b.min[0]).toBeCloseTo(magnet.diameterMm + 2 * sizes.testRoomsMm[i]!, 1); });
    }
  });
});
