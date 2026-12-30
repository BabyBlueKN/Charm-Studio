import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutAtPlane, joinsOf, loadEngine, PEG_LAYOUT, pegMesh, pegParts, pegsToPrint, pegTestPiece, PEG_SHAPES, volume, wayOf, type Engine, type PegJoint, type PegOverride, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';

/** Loose pegs, as before one of the parts carried them; that is in builtIn.test.ts. */
const sizes = { ...splitterDefaults.pegs, post: undefined };
/** As where the faces are not flat: small pegs, several where there is room. */
const { big: _big, ...small } = sizes;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => {
  const m = s.getMesh();
  return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts });
};
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const halves = (s: Manifold, z: number, normal: [number, number, number] = [0, 0, 1]): Local[] => cutAtPlane(engine, meshOf(s), { normal, point: [0, 0, z] }).parts.map((p) => p.mesh as Local);
/** With the large pegs with slanted ends, as models kept before layout 5 have them. */
const pegged = (parts: Local[], with_: typeof small = sizes): { parts: Local[]; joints: PegJoint[] } => pegParts(engine, parts, with_, [], { layout: 4 });
/** Room between a peg and a part, and that nothing overlaps. */
const gap = (peg: TriMesh, part: TriMesh): number => solidOf(peg).minGap(solidOf(part), 2);

describe('pegs', () => {
  it('holes for loose pegs go the way a part comes off, also where its flat face leans 45 degrees from that', () => {
    const parts = halves(engine.Manifold.cube([48, 48, 48], true), 0);
    const way = Math.SQRT1_2;
    const made = pegParts(engine, parts, sizes, [], { loose: () => [way, 0, way], pulled: () => true, joints: () => ({ mode: 'on', count: 2 }) });
    expect(made.joints[0]!.pegs).toHaveLength(2);
    for (const peg of made.joints[0]!.pegs) expect(Math.abs(peg.way[0])).toBeCloseTo(way, 6);
    for (const [i, m] of made.parts.entries()) expect(volume(m)).toBeLessThan(volume(parts[i]!));
  });

  it('loose pegs go the way beside that of the cut where a part comes off so only, but not where a wall of the joint stands against it', () => {
    const lean = (9 * Math.PI) / 180, aside: Vec3 = [Math.sin(lean), 0, Math.cos(lean)], { Manifold: M } = engine;
    const local = (q: Manifold): Local => { const m = meshOf(q); return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) }; };
    const made = (parts: Local[], count: 1 | 2, w?: Vec3) => { const [j] = pegParts(engine, parts, sizes, [], { loose: () => [0, 0, 1], pulled: () => true, ...(w && { aside: () => w }), joints: () => ({ mode: 'on', count }) }).joints; expect(j!.pegs).toHaveLength(count); return j!.pegs.map((p) => Math.abs(p.way[0] * aside[0] + p.way[2] * aside[2])); };
    const level = halves(M.cube([48, 48, 48], true), 2);
    for (const count of [1, 2] as const) {
      for (const c of made(level, count, aside)) expect(c).toBeCloseTo(1, 6);
      for (const c of made(level, count)) expect(c).toBeCloseTo(Math.cos(lean), 6);
    }
    // An upright boss in a hollow of the same size.
    const boss = M.cube([24, 24, 5], true).translate([0, 0, -2.5]), stepped = [local(M.cube([48, 48, 24], true).translate([0, 0, 12]).add(boss)), local(M.cube([48, 48, 24], true).translate([0, 0, -12]).subtract(boss))];
    for (const c of made(stepped, 1, aside)) expect(c).toBeCloseTo(Math.cos(lean), 6);
  });

  it('an eye in its seat goes with the half it sits in, so that loose pegs between the halves lock nothing', () => {
    const { Manifold: M } = engine;
    const local = (q: Manifold): Local => {
      const m = meshOf(q);
      return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) };
    };
    const pair = [-1, 1].map((side) => {
      const box = (width: number, height: number, z: number): Manifold => M.cube([width, width, height], true).translate([0, 0, side * z]);
      return [local(box(44, 24, 12).subtract(box(28.3, 12.8, 20))), local(box(28, 10, 19).add(box(40, 6, 27)))];
    });
    const parts = [pair[0]![0]!, pair[1]![0]!, pair[0]![1]!, pair[1]![1]!];
    const joint = (pulled: boolean, count: 1 | 2 | 3, layout?: number) => pegParts(engine, parts, sizes, [], {
      ...(layout && { layout }),
      loose: () => [0, 0, 1], pulled: () => pulled,
      joints: (a, b) => a + b === 1 ? { mode: 'on', count } : undefined,
    }).joints.find((j) => j.parts[0] + j.parts[1] === 1)!;
    expect(joint(false, 2, 12).why).toBe('lock');
    // From layout 13 all that stands in the way goes along, with a flat back of before cleanup 26 too.
    expect(joint(false, 2).pegs).toHaveLength(2);
    for (const layout of [12, undefined]) for (const count of [1, 2, 3] as const) expect(joint(true, count, layout).pegs).toHaveLength(count);
  });

  it('counts parts cut apart with room between them as joined only when asked to look that far (a part in its seat)', () => {
    const [lower, upper] = halves(engine.Manifold.cube([40, 30, 40], true), 2);
    // The upper part 0.3 mm higher: room as under a part in its seat (the end gap is 0.4 mm).
    const lifted = { ...upper!, positions: upper!.positions.map((v, i) => (i % 3 === 2 ? v + 0.3 : v)) } as Local;
    expect(joinsOf([lower!, upper!]).map((j) => j.parts)).toEqual([[0, 1]]);
    expect(joinsOf([lower!, lifted])).toEqual([]);
    expect(joinsOf([lower!, lifted], 0.45).map((j) => j.parts)).toEqual([[0, 1]]);
    expect(joinsOf([lower!, lifted], 0.25)).toEqual([]);
  });

  it('puts a peg across the room between a piece and the floor of its recess, as deep into each from its own face, and only from layout 2 on', () => {
    const [lower, upper] = halves(engine.Manifold.cube([40, 30, 40], true), 2), up = (m: Local, by: number): Local => ({ ...m, positions: m.positions.map((v, i) => (i % 3 === 2 ? v + by : v)) }) as Local, lift = (by: number): Local[] => [lower!, up(upper!, by)];
    const tight = pegged([lower!, upper!]).joints[0]!.pegs[0]!, parts = lift(0.3), { parts: out, joints } = pegged(parts);
    expect(tight.apartMm).toBeUndefined();
    expect(joints).toHaveLength(1);
    expect(joints[0]!.pegs).toHaveLength(1);
    const peg = joints[0]!.pegs[0]!, depth = tight.lengthMm / 2;
    // The same peg as between parts that touch, in the middle between the two faces, and longer by what they lie apart.
    expect(peg).toMatchObject({ widthMm: tight.widthMm, roofMm: tight.roofMm });
    expect(peg.apartMm).toBeCloseTo(0.3, 4);
    expect(peg.lengthMm).toBeCloseTo(tight.lengthMm + 0.3, 4);
    expect(peg.at[2]).toBeCloseTo(2.15, 4);
    expect(joints[0]!.areaMm2).toBeCloseTo(1200, -1);
    // As much of it in each part, the gap beside it in both, and each hole deeper than it by the end gap, from the face of its own part.
    const solid = solidOf(pegMesh(engine, peg, sizes)), inside = parts.map((p) => solid.intersect(solidOf(p)).volume());
    expect(inside[0]).toBeCloseTo(inside[1]!, 2);
    expect(inside[0]).toBeCloseTo(volume(pegMesh(engine, tight, sizes)) / 2, 2);
    for (const p of out) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
    for (const p of out) expect(gap(pegMesh(engine, peg, sizes), p)).toBeCloseTo(sizes.gapMm, 2);
    const ends = parts.map((p, i) => { const box = solidOf(p).subtract(solidOf(out[i]!)).boundingBox(); return [box.min[2]!, box.max[2]!]; });
    expect(ends[0]![0]).toBeCloseTo(2 - depth - sizes.endGapMm, 2);
    expect(ends[1]![1]).toBeCloseTo(2.3 + depth + sizes.endGapMm, 2);
    // The pegs to print are that long.
    const xs = Array.from(pegsToPrint(engine, [peg], sizes).positions).filter((_, k) => k % 3 === 0);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(peg.lengthMm, 4);
    // A depth chosen by hand counts from each face too.
    const hand = pegParts(engine, parts, sizes, [], { joints: () => ({ widthMm: 8, depthMm: 5 }) }).joints[0]!;
    expect(hand.pegs[0]).toMatchObject({ widthMm: 8 });
    expect(hand.pegs[0]!.lengthMm).toBeCloseTo(10.3, 4);
    expect(hand.smaller).toBeUndefined();
    // Small pegs, and other shapes.
    const two = pegged(parts, small);
    expect(two.joints[0]!.pegs).toHaveLength(2);
    for (const q of two.joints[0]!.pegs) for (const p of two.parts) expect(gap(pegMesh(engine, q, sizes), p)).toBeCloseTo(sizes.gapMm, 2);
    const round = pegParts(engine, parts, sizes, [], { shape: 'round' });
    expect(round.joints[0]!.pegs[0]).toMatchObject({ shape: 'round' });
    expect(round.joints[0]!.pegs[0]!.apartMm).toBeCloseTo(0.3, 4);
    for (const p of round.parts) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
    // A model kept before layout 2 gets what it had: no joint there. Nor do parts further apart than the end gap, until that is wider.
    expect(pegParts(engine, parts, sizes, [], { layout: 1 }).joints).toEqual([]);
    expect(pegged(lift(0.5)).joints).toEqual([]);
    expect(pegParts(engine, lift(0.5), { ...sizes, endGapMm: 0.6 }).joints[0]!.pegs[0]!.apartMm).toBeCloseTo(0.5, 4);
    // No hole through a thin part across the room: the wall around a hole has to be whole.
    const [block, plate] = halves(engine.Manifold.cube([40, 40, 40], true), 18);
    expect(pegged([block!, up(plate!, 0.3)]).joints[0]).toMatchObject({ pegs: [], why: 'no-room' });
    // And as wide a peg in a narrow face as when the two touch.
    const narrow = halves(engine.Manifold.cube([40, 12, 40], true), 2);
    expect(pegged([narrow[0]!, up(narrow[1]!, 0.3)]).joints[0]!.pegs[0]!.widthMm).toBe(pegged(narrow).joints[0]!.pegs[0]!.widthMm);
  });

  it('gives a flat joint one large square peg in the middle of its face, with slanted ends and a hole to match', () => {
    const parts = halves(engine.Manifold.cube([40, 30, 40], true), 2), { parts: out, joints } = pegged(parts);
    expect(joints).toHaveLength(1);
    const [peg, ...more] = joints[0]!.pegs;
    expect(more).toHaveLength(0);
    // The widest that leaves the wall around its hole, also at its corners and around its wider mouth, in whole millimetres.
    expect(peg!.widthMm).toBeGreaterThanOrEqual(17);
    expect(peg!.widthMm).toBeLessThanOrEqual(30 - 2 * sizes.wallMm - 2 * sizes.gapMm);
    expect(Math.hypot(peg!.at[0], peg!.at[1])).toBeLessThan(0.6);
    expect(peg!.at[2]).toBeCloseTo(2, 6);
    // As deep into each part as the defaults say, and never deeper than the longest.
    expect(peg!.lengthMm / 2).toBeLessThanOrEqual(sizes.big.mostDeepMm);
    expect(peg!.lengthMm / 2).toBeGreaterThanOrEqual(Math.min(sizes.big.mostDeepMm, sizes.big.deep.at(-1)! * peg!.widthMm));
    expect(peg!.roofMm).toBeCloseTo(Math.min(sizes.big.roof * peg!.widthMm, peg!.lengthMm / 2 - sizes.big.straightMm), 6);
    for (const p of out) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
    for (const p of out) expect(gap(pegMesh(engine, peg!, sizes), p)).toBeCloseTo(sizes.gapMm, 2);
    // The ends of the peg and of its holes are slanted to a point, so a part that stands on its cut face needs no support for
    // the roof of its hole: as little as before it had one. A level roof would.
    const up = (p: TriMesh, i: number): number => wayOf(p, [0, 0, i ? -1 : 1], splitterDefaults.wayUp).supportMm3;
    const order = out.map((p) => Math.max(...Array.from(p.positions).filter((_, k) => k % 3 === 2)) > 10 ? 1 : 0);
    out.forEach((p, i) => expect(up(p, order[i]!)).toBeLessThan(1));
    const level = pegParts(engine, parts, { ...sizes, big: { ...sizes.big, roof: 0 } }, [], { layout: 4 });
    level.parts.forEach((p, i) => expect(up(p, order[i]!)).toBeGreaterThan(1000));
    const solid = pegMesh(engine, peg!, sizes);
    let low = Infinity, high = -Infinity;
    for (let i = 2; i < solid.positions.length; i += 3) { low = Math.min(low, solid.positions[i]!); high = Math.max(high, solid.positions[i]!); }
    expect(high - low).toBeCloseTo(peg!.lengthMm, 6);
  });
  it('says there is no room where a flat face is too narrow for any peg, and never leaves a wide one without', () => {
    expect(pegged(halves(engine.Manifold.cube([40, 4, 40], true), 2)).joints[0]).toMatchObject({ pegs: [], why: 'no-room' });
    for (const [x, y, least] of [[8, 8, 3], [12, 30, 6], [25, 25, 16], [60, 45, 20]] as const) {
      const [joint] = pegged(halves(engine.Manifold.cube([x, y, 40], true), 2)).joints;
      expect(joint!.pegs).toHaveLength(1);
      // A part that is not much higher than the peg is deep still gets the widest: what lies beyond its end is not what lies beside it.
      if (x === 60) expect(joint!.pegs[0]).toMatchObject({ widthMm: sizes.big.mostMm, lengthMm: 2 * sizes.big.mostDeepMm });
      expect(joint!.pegs[0]!.widthMm).toBeGreaterThanOrEqual(least);
      expect(joint!.pegs[0]!.widthMm).toBeLessThanOrEqual(Math.min(x, y) - 2 * sizes.wallMm);
    }
  });
  it('gives the halves of a ring one large peg in each of the two faces they meet in', () => {
    const ring = engine.Manifold.cylinder(16, 40, 40, 96, true).subtract(engine.Manifold.cylinder(20, 24, 24, 96, true)), parts = halves(ring, 0, [1, 0, 0]), { parts: out, joints } = pegged(parts);
    expect(joints).toHaveLength(1);
    expect(joints[0]!.pegs).toHaveLength(2);
    // One on each side of the hole of the ring, in the middle of its face of 16 x 16 mm.
    expect(joints[0]!.pegs.map((p) => Math.sign(p.at[1])).sort()).toEqual([-1, 1]);
    for (const p of joints[0]!.pegs) {
      expect(Math.hypot(Math.abs(p.at[1]) - 32, p.at[2])).toBeLessThan(1);
      expect(p.widthMm).toBeGreaterThanOrEqual(8);
    }
    for (const p of out) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
  });
  it('gives a wide cut two small pegs where faces are not flat, with the gap asked for and a whole wall around them', () => {
    const parts = halves(engine.Manifold.cube([40, 20, 40], true), 2), { parts: out, joints } = pegged(parts, small);
    expect(joints).toHaveLength(1);
    const pegs = joints[0]!.pegs;
    expect(pegs).toHaveLength(2);
    expect(pegs[0]!.widthMm).toBe(6);
    for (const p of out) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
    for (const peg of pegs) for (const p of out) expect(gap(pegMesh(engine, peg, sizes), p)).toBeCloseTo(sizes.gapMm, 2);
    // Nothing but the holes is gone.
    const gone = parts.reduce((s, p) => s + volume(p), 0) - out.reduce((s, p) => s + volume(p), 0), solid = pegs.reduce((s, p) => s + volume(pegMesh(engine, p, sizes)), 0);
    expect(gone).toBeGreaterThan(solid);
    expect(gone).toBeLessThan(1.35 * solid);
  });
  it('uses one thinner peg where there is room for no more', () => {
    const [joint] = pegged(halves(engine.Manifold.cylinder(60, 5, 5, 48, true), 0), small).joints;
    expect(joint!.pegs).toHaveLength(1);
    expect(joint!.pegs[0]!.widthMm).toBeLessThan(6);
    expect(Math.hypot(joint!.pegs[0]!.at[0], joint!.pegs[0]!.at[1])).toBeLessThan(0.6);
  });
  it('makes no hole through a thin wall, and says there is no room', () => {
    const { Manifold } = engine, shell = Manifold.cylinder(40, 20, 20, 64, true).subtract(Manifold.cylinder(41, 18, 18, 64, true)), parts = halves(shell, 0), r = pegged(parts);
    expect(r.joints[0]).toMatchObject({ pegs: [], why: 'no-room' });
    expect(r.parts[0]).toBe(parts[0]);
    // A thin plate on a block: wide, but not deep enough.
    expect(pegged(halves(Manifold.cube([40, 40, 40], true), 18)).joints[0]!.pegs).toHaveLength(0);
  });
  const cutAll = (parts: Local[], normal: [number, number, number], point: [number, number, number]): Local[] => parts.flatMap((p) => cutAtPlane(engine, p, { normal, point }).parts.map((q) => q.mesh as Local));
  /** Every peg has a hole of its own in both parts, with a wall between any two. */
  const apartInside = (parts: Local[], r: { parts: Local[]; joints: PegJoint[] }): void => parts.forEach((p, i) => {
    const holes = solidOf(p).subtract(solidOf(r.parts[i]!)).decompose().filter((h) => h.volume() > 0.05);
    expect(holes).toHaveLength(r.joints.filter((j) => j.parts.includes(i)).reduce((n, j) => n + j.pegs.length, 0));
    holes.forEach((h, a) => holes.slice(a + 1).forEach((q) => expect(h.minGap(q, 2)).toBeGreaterThan(1.19)));
    expect(checkMesh(engine, r.parts[i]!)).toMatchObject({ ready: true, shells: 1 });
  });
  it('keeps holes of crossing cuts apart, and parts in a ring without pegs that lock them', () => {
    const parts = cutAll(halves(engine.Manifold.cube([40, 40, 40], true), 0), [1, 0, 0], [0, 0, 0]), r = pegged(parts);
    expect(r.joints).toHaveLength(4);
    expect(r.joints.filter((j) => j.why === 'held')).toHaveLength(1);
    expect(r.joints.filter((j) => j.pegs.length)).toHaveLength(3);
    apartInside(parts, r);
  });
  it('gives a joint held by other pegs a peg of its own where the faces are large and the parts still go together, and none to a seated part', () => {
    // A ring of three: a slab on the side touches both a body and the head on it (as a shell touches a body and a head).
    const [main, slab] = halves(engine.Manifold.cube([40, 40, 60], true), 10, [-1, 0, 0]);
    const parts = [...cutAll([main!], [0, 0, 1], [0, 0, 0]), slab!];
    expect(parts).toHaveLength(3);
    const ring = (r: { joints: PegJoint[] }): number => r.joints.filter((j) => j.pegs.length).length;
    const all = pegged(parts), tree = pegParts(engine, parts, { ...sizes, heldMm2: undefined }), seated = pegParts(engine, parts, sizes, [2]);
    expect(all.joints).toHaveLength(3);
    expect(ring(tree)).toBe(2);
    expect(tree.joints.filter((j) => j.why === 'held')).toHaveLength(1);
    expect(ring(all)).toBe(3);
    apartInside(parts, all);
    expect(seated.joints.filter((j) => j.parts.includes(2)).every((j) => j.why === 'seated' && !j.pegs.length)).toBe(true);
    expect(ring(seated)).toBe(1);
  });
  // CX-55: the belly of a figure on its plug, and the yellow strip under its tail, which touches belly and body. A loose peg from the
  // belly to the strip went another way than the plug, and the belly could not be put in.
  it('gives a part on its own plug no loose peg to a third part joined to the same body, and from layout 4 on only', () => {
    const box = (from: number[], to: number[]): Manifold => engine.Manifold.cube([0, 1, 2].map((k) => to[k]! - from[k]!) as [number, number, number]).translate(from as [number, number, number]);
    const local = (s: Manifold): Local => { const m = meshOf(s); return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) }; };
    const g = 0.15, body = local(box([0, 0, 0], [40, 60, 60]).subtract(box([5 - g, -1, 8 - g], [35 + g, 10.4, 52 + g])));
    const belly = local(box([0, -14, 0], [40, 0, 60]).add(box([5, -0.01, 8], [35, 10, 52]))), strip = local(box([0, -14, -16], [40, 60, 0]));
    const between = (r: { joints: PegJoint[] }, a: number, b: number): PegJoint => r.joints.find((j) => j.parts.includes(a) && j.parts.includes(b))!;
    for (const [parts, at] of [[[body, belly, strip], [0, 1, 2]], [[strip, belly, body], [2, 1, 0]]] as const) {
      const [b, f, s] = at, before = pegParts(engine, parts, sizes, [], { layout: 3 }), now = pegParts(engine, parts, sizes, [], { layout: 4 });
      expect(between(before, f, s).pegs.length).toBeGreaterThan(0);
      expect(between(now, f, s)).toMatchObject({ pegs: [], why: 'held' });
      expect(between(now, b, f)).toMatchObject({ pegs: [], why: 'seated' });
      expect(between(now, b, s).pegs).toEqual(between(before, b, s).pegs);
      expect(between(now, b, s).pegs.length).toBeGreaterThan(0);
      // The joints come in the order they came in, the largest first.
      expect(now.joints.map((j) => j.parts)).toEqual(before.joints.map((j) => j.parts));
      // And the plug goes in: 3 mm out along its way it meets nothing.
      const out = solidOf(now.parts[f]!).translate([0, -3, 0]);
      expect(out.intersect(solidOf(now.parts[b]!)).volume()).toBeLessThan(1e-3);
      expect(out.intersect(solidOf(now.parts[s]!)).volume()).toBeLessThan(1e-3);
      // A peg wanted there by hand is still made.
      expect(between(pegParts(engine, parts, sizes, [], { joints: (x, y) => ((x === f && y === s) || (x === s && y === f) ? { mode: 'on' } : undefined) }), f, s).why).not.toBe('held');
    }
  });
  // Lead review of CX-37, finding 2: the large peg and pegs in rings changed the pegs of every model kept before, with nothing to say so.
  it('lays out pegs as before for a model kept before layout 2: small pegs on a flat face, none in a ring that holds', () => {
    expect(PEG_LAYOUT).toBe(13);
    const flat = halves(engine.Manifold.cube([40, 20, 40], true), 2), before = pegParts(engine, flat, sizes, [], { layout: 1 }), now = pegParts(engine, flat, sizes, [], { layout: 2 });
    // As `small` gives them, the pegs of before.
    expect(before.joints[0]!.pegs.map((p) => p.widthMm)).toEqual(pegged(flat, small).joints[0]!.pegs.map((p) => p.widthMm));
    expect(before.joints[0]!.pegs).toHaveLength(2);
    expect(now.joints[0]!.pegs).toHaveLength(1);
    expect(now.joints[0]!.pegs[0]!.widthMm).toBeGreaterThan(6);
    const [main, slab] = halves(engine.Manifold.cube([40, 40, 60], true), 10, [-1, 0, 0]), ring = [...cutAll([main!], [0, 0, 1], [0, 0, 0]), slab!];
    const old = pegParts(engine, ring, sizes, [], { layout: 1 });
    expect(old.joints.filter((j) => j.pegs.length)).toHaveLength(2);
    expect(old.joints.filter((j) => j.why === 'held' || j.why === 'lock')).toHaveLength(1);
    expect(pegParts(engine, ring, sizes).joints.filter((j) => j.pegs.length)).toHaveLength(3);
  });
  it('keeps holes apart that come from both sides of a slice', () => {
    for (const thick of [12, 15]) {
      const parts = cutAll(halves(engine.Manifold.cube([40, 40, 60], true), 0).sort((a, b) => a.positions[2]! - b.positions[2]!).slice(-1), [0, 0, 1], [0, 0, thick]).concat(halves(engine.Manifold.cube([40, 40, 60], true), 0).filter((p) => Math.min(...p.positions.filter((_, i) => i % 3 === 2)) < -1));
      const r = pegged(parts);
      expect(r.joints.filter((j) => j.pegs.length)).toHaveLength(2);
      apartInside(parts, r);
    }
  });
  it('finds another place or size when the first one does not fit exactly', () => {
    const parts = halves(engine.Manifold.cube([24.8, 20.6, 60], true).rotate([0, 0, 22]), 0);
    expect(pegged(parts).joints[0]!.pegs.length).toBeGreaterThan(0);
    for (const r of [4.2, 5.15, 6, 8]) {
      const rod = halves(engine.Manifold.cylinder(60, r, r, 96, true), 0), out = pegged(rod), skin = engine.Manifold.cylinder(80, r + 5, r + 5, 96, true).subtract(engine.Manifold.cylinder(90, r, r, 96, true));
      // The mouth of the hole, which is wider, keeps the wall too.
      rod.forEach((p, i) => { if (out.joints[0]!.pegs.length) expect(solidOf(p).subtract(solidOf(out.parts[i]!)).minGap(skin, 3)).toBeGreaterThan(sizes.wallMm - 0.01); });
    }
  });
  it('finds the room where a large face lies against several parts', () => {
    const [top, low] = halves(engine.Manifold.cube([60, 60, 44], true).translate([0, 0, -8]), 0).sort((a, b) => volume(a) - volume(b)) as [Local, Local], parts = [low, ...cutAll(cutAll([top], [1, 0, 0], [12, 0, 0]), [0, 1, 0], [0, 12, 0])], r = pegged(parts);
    expect(r.joints.filter((j) => j.parts[0] === 0 && j.areaMm2 > 700 && !j.pegs.length && j.why !== 'held')).toEqual([]);
    apartInside(parts, r);
  });
  it('uses the room there is in a slab, also right above the floor', () => {
    const parts = cutAll([meshOf(engine.Manifold.cube([40, 40, 40], true).translate([0, 0, 20])) as Local], [0, 0, 1], [0, 0, 8]), r = pegged(parts, small);
    expect(r.joints[0]!.pegs).toHaveLength(2);
    parts.forEach((p, i) => expect(checkMesh(engine, r.parts[i]!)).toMatchObject({ ready: true, shells: 1 }));
  });
  it('gives no peg that would keep the parts from going together', () => {
    const { Manifold } = engine, cut = (s: Manifold): Local => { const m = meshOf(s); return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) }; };
    // A frame with the middle of its upper bar in two halves: pushed in from the side, the second half has no way left.
    const frame = cut(Manifold.cube([100, 30, 100], true).subtract(Manifold.cube([60, 40, 60], true)).subtract(Manifold.cube([40, 40, 20], true).translate([0, 0, 40]))), left = cut(Manifold.cube([20, 30, 20], true).translate([-10, 0, 40])), right = cut(Manifold.cube([20, 30, 20], true).translate([10, 0, 40]));
    const r = pegged([frame, left, right]);
    expect(r.joints.filter((j) => j.pegs.length)).toHaveLength(1);
    expect(r.joints.filter((j) => j.why === 'lock')).toHaveLength(2);
  });
  it('leaves a part that lies around another without pegs', () => {
    const ball = engine.Manifold.sphere(15, 64), skin = (s: Manifold): Local => { const m = meshOf(s); return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) }; };
    expect(pegged([skin(engine.Manifold.sphere(20, 64).subtract(ball)), skin(ball)]).joints[0]).toMatchObject({ why: 'around', pegs: [] });
  });
  it('lays the pegs flat on the plate, apart', () => {
    const pegs = pegged(halves(engine.Manifold.cube([40, 20, 40], true), 2), small).joints[0]!.pegs, m = pegsToPrint(engine, pegs, sizes);
    expect(checkMesh(engine, m)).toMatchObject({ ready: true, shells: 2 });
    let low = Infinity, high = -Infinity;
    for (let i = 2; i < m.positions.length; i += 3) { low = Math.min(low, m.positions[i]!); high = Math.max(high, m.positions[i]!); }
    expect([low, high]).toEqual([0, 6]);
  });
  it('makes a test piece: a block with a marked hole for each gap, and two pegs beside it', () => {
    const m = pegTestPiece(engine, sizes.testGapsMm, sizes);
    expect(checkMesh(engine, m)).toMatchObject({ ready: true, shells: 3 });
    let low = Infinity;
    for (let i = 2; i < m.positions.length; i += 3) low = Math.min(low, m.positions[i]!);
    expect(low).toBe(0);
    // A peg of 5 mm in the hole with the widest gap.
    const peg = { at: [5.5 * 14, 7, 6] as [number, number, number], way: [0, 0, 1] as [number, number, number], side: [1, 0, 0] as [number, number, number], widthMm: 5, lengthMm: 20 };
    expect(gap(pegMesh(engine, peg, sizes), m)).toBeCloseTo(0.3, 2);
  });
});

describe('pegs chosen by hand', () => {
  const box = (): Local[] => halves(engine.Manifold.cube([40, 30, 40], true), 2);
  const zOf = (m: TriMesh): [number, number] => {
    let low = Infinity, high = -Infinity;
    for (let i = 2; i < m.positions.length; i += 3) { low = Math.min(low, m.positions[i]!); high = Math.max(high, m.positions[i]!); }
    return [low, high];
  };
  const by = (o: PegOverride) => pegParts(engine, box(), sizes, [], { layout: 4, joints: () => o });
  for (const shape of PEG_SHAPES) it(`makes a ${shape} peg that fits its hole with the gap all round, inside the walls, and lies flat to print`, () => {
    const parts = box(), r = pegParts(engine, parts, sizes, [], { shape, layout: 4 }), [peg, ...more] = r.joints[0]!.pegs;
    expect(more).toHaveLength(0);
    expect(peg!.shape ?? 'square').toBe(shape);
    expect(peg!.widthMm).toBeGreaterThanOrEqual(12);
    for (const p of r.parts) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
    // The peg fills its hole but for the gap: never closer, and no wider than its flat or the slant of its ends leave.
    for (const p of r.parts) {
      const g = gap(pegMesh(engine, peg!, sizes), p);
      expect(g).toBeGreaterThan(sizes.gapMm - 0.01);
      expect(g).toBeLessThan(sizes.gapMm + 0.05);
    }
    // The hole stays inside the part, with the wall around it: the outside is as it was.
    const skin = engine.Manifold.cube([40.02, 30.02, 40.02], true).subtract(engine.Manifold.cube([40, 30, 40], true));
    parts.forEach((p, i) => expect(solidOf(p).subtract(solidOf(r.parts[i]!)).minGap(skin, 3)).toBeGreaterThan(sizes.wallMm - 0.05));
    // The part that stands on its cut face prints the roof of its hole without support, as with a square peg.
    const order = r.parts.map((p) => (zOf(p)[1] > 10 ? 1 : 0));
    r.parts.forEach((p, i) => expect(wayOf(p, [0, 0, order[i] ? -1 : 1], splitterDefaults.wayUp).supportMm3).toBeLessThan(1));
    // Lying on the plate on a flat side, and nothing of it hangs out more than 45 degrees: no support.
    const laid = pegsToPrint(engine, [peg!], sizes);
    expect(checkMesh(engine, laid)).toMatchObject({ ready: true, shells: 1 });
    expect(zOf(laid)[0]).toBeCloseTo(0, 4);
    expect(wayOf(laid, [0, 0, -1], splitterDefaults.wayUp).supportMm3).toBeLessThan(1);
  });
  it('keeps a width and a depth chosen by hand, also with another shape', () => {
    const [peg] = by({ shape: 'hex', widthMm: 10, depthMm: 6 }).joints[0]!.pegs;
    expect(peg).toMatchObject({ shape: 'hex', widthMm: 10, lengthMm: 12 });
    expect(by({ shape: 'hex', widthMm: 10, depthMm: 6 }).joints[0]!.smaller).toBeUndefined();
  });
  it('makes a peg too wide or too deep for the place the largest that fits, and says what did not fit', () => {
    const wide = by({ widthMm: 40 }).joints[0]!, auto = pegged(box()).joints[0]!;
    expect(wide.pegs).toHaveLength(1);
    expect(wide.pegs[0]!.widthMm).toBeLessThanOrEqual(30 - 2 * sizes.wallMm - 2 * sizes.gapMm);
    expect(wide.pegs[0]!.widthMm).toBeGreaterThanOrEqual(auto.pegs[0]!.widthMm);
    expect(wide.smaller).toEqual({ widthMm: 40 });
    // The lower part is 22 mm high: a peg 30 mm into it leaves no wall below.
    const deep = by({ widthMm: 8, depthMm: 30 }).joints[0]!;
    expect(deep.pegs[0]!.widthMm).toBe(8);
    expect(deep.pegs[0]!.lengthMm / 2).toBeLessThan(18);
    expect(deep.smaller).toEqual({ depthMm: 30 });
  });
  it('leaves out a peg turned off by hand, and adds one where the parts would need none', () => {
    expect(by({ mode: 'off' }).joints[0]).toMatchObject({ pegs: [], why: 'off' });
    const seated = pegParts(engine, box(), sizes, [1]);
    expect(seated.joints[0]).toMatchObject({ pegs: [], why: 'seated' });
    // Its seat is in another part than this one: here it needs a peg. A model kept before goes on without.
    expect(pegParts(engine, box(), sizes, [1], { seats: [], layout: 11 }).joints[0]!.why).toBeNull();
    expect(pegParts(engine, box(), sizes, [1], { seats: [[1, 0]], layout: 11 }).joints[0]).toMatchObject({ pegs: [], why: 'seated' });
    expect(pegParts(engine, box(), sizes, [1], { seats: [], layout: 8 }).joints[0]).toMatchObject({ pegs: [], why: 'seated' });
    expect(pegParts(engine, box(), sizes, [1], { joints: () => ({ mode: 'on' }) }).joints[0]!.pegs).toHaveLength(1);
    // Too little room is still too little room.
    expect(pegParts(engine, halves(engine.Manifold.cube([40, 4, 40], true), 2), sizes, [], { joints: () => ({ mode: 'on', widthMm: 10 }) }).joints[0]).toMatchObject({ pegs: [], why: 'no-room' });
  });
  it('gives small pegs where faces are not flat the shape and width chosen', () => {
    const r = pegParts(engine, halves(engine.Manifold.cube([40, 20, 40], true), 2), small, [], { joints: () => ({ shape: 'round', widthMm: 5 }) });
    expect(r.joints[0]!.pegs.length).toBeGreaterThan(0);
    for (const p of r.joints[0]!.pegs) expect(p).toMatchObject({ shape: 'round', widthMm: 5 });
    for (const p of r.parts) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
  });
});
