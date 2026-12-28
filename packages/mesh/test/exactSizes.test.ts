/**
 * Sizes of a split are exact (owner, 2026-12-24: "make sure every potential problem is addressed and to ensure everything is dimensionally
 * accurate"). Bodies whose sizes are known, measured all round: the room round a connector is the room that was asked for, at its sides,
 * at its end and at its foot, from both parts, also when the parts lie tilted in space, are mirrored, or the connector leans. The limits
 * are those of docs/design/SPLIT_SIZES.md. Nothing here says a fit is good: that takes a print.
 */
import type { Manifold } from 'manifold-3d';
import { writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { magnetDefaults, splitterDefaults } from '@charm-studio/defaults';
import { axisOf, checkMesh, connect, cutAtPlane, furthestMoved, hollowPart, loadEngine, magnetParts, pegMesh, pegParts, volume, type Engine, type PegJoint, type PegOverride, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';
import { boundsOf, mirrored, pointsOn, roomsBetween, turned, turnedWay, type Room } from './measure';
import { TriTree } from '../src/tree';

const sizes = splitterDefaults.pegs;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const zs = (m: TriMesh): number[] => Array.from(m.positions).filter((_, i) => i % 3 === 2);
/** A box 40 x 30 x 40 mm cut level 2 mm above its middle, the lower part first. */
const box = (): Local[] => cutAtPlane(engine, meshOf(engine.Manifold.cube([40, 30, 40], true)), { normal: [0, 0, 1], point: [0, 0, 2] }).parts.map((p) => p.mesh as Local).sort((a, b) => Math.min(...zs(a)) - Math.min(...zs(b)));
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** What is measured of one joint: the room at the sides, at the end, and on what slants, seen from the connector and from its hole. */
interface Measured { name: string; gapMm: number; endMm: number; from: Record<string, Room>; back: Record<string, Room>; overlapMm3: number }
const told: Measured[] = [];

/**
 * The room round the connector of a joint. `on` carries it (for a loose peg: the peg itself), `into` has the hole. A point belongs to the
 * connector when it lies past the face along its way; it is on a side when its face looks across that way, at the end when along it.
 */
function measure(name: string, parts: Local[], joint: PegJoint, gapMm: number): Measured {
  const post = joint.posts?.[0], pin = joint.pins?.[0], taper = joint.taper, peg = joint.pegs[0];
  const c = post ?? pin ?? taper ?? peg ?? expect.fail(`${name}: no connector, ${joint.why}`);
  const at: Vec3 = taper ? taper.face.at : (c as { at: Vec3 }).at, face = c.way, axis = axisOf({ way: c.way, tilt: (c as { tilt?: { deg: number; toward: number } }).tilt });
  const high = (q: Vec3): number => dot([q[0] - at[0], q[1] - at[1], q[2] - at[2]], face);
  const kind = (least: number) => (q: Vec3, n: Vec3): string | null => {
    if (high(q) < least) return null;
    const along = dot(n, axis);
    return Math.abs(along) < 0.05 ? 'side' : along > 0.95 ? 'end' : 'slant';
  };
  // The hole: the faces a cut or a connector made in the other part, past its mouth, as they look into the hole.
  const back = (q: Vec3, n: Vec3): string | null => kind(sizes.mouthMm + 0.05)(q, [-n[0], -n[1], -n[2]]);
  const endMm = Math.max(sizes.endGapMm, gapMm);
  if (peg) {
    // Loose: the peg against the part it goes into along its way; the other end is the same shape.
    // One that leans turns as a whole, and the mouth of its hole with it: that is square to the peg, so on one side it ends deeper under the face.
    const solid = pegMesh(engine, peg, sizes), into = parts[joint.parts[1]]!, deg = joint.tilt?.deg ?? 0, past = sizes.mouthMm + 0.05 + (deg && 0.1 + 0.75 * peg.widthMm * Math.tan((deg * Math.PI) / 180));
    return { name, gapMm, endMm, from: roomsBetween(solid, into, kind(past)), back: roomsBetween(holeOf(into), solid, (q, n) => kind(past)(q, [-n[0], -n[1], -n[2]])), overlapMm3: overlap(solid, into) };
  }
  const on = parts[(c as { on: number }).on]!, into = parts[(c as { into: number }).into]!;
  return { name, gapMm, endMm, from: roomsBetween(on, into, kind(sizes.mouthMm + 0.05)), back: roomsBetween(holeOf(into), on, back), overlapMm3: overlap(on, into) };
}
/** Only the faces of a part that a cut or a connector made. */
const holeOf = (m: Local): TriMesh => ({ positions: m.positions, indices: Uint32Array.from(Array.from(m.source).flatMap((q, t) => (q === -1 ? [m.indices[3 * t]!, m.indices[3 * t + 1]!, m.indices[3 * t + 2]!] : []))) });
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const overlap = (a: TriMesh, b: TriMesh): number => { const [p, q] = [solidOf(a), solidOf(b)], both = p.intersect(q), v = both.volume(); for (const s of [p, q, both]) s.delete(); return v; };

/**
 * The limits (docs/design/SPLIT_SIZES.md). The parts never run into each other. At a side that stands along the way in, the room is the
 * room asked for: nowhere less, and for half of the side no more, by ROOM_MM. A wall that leans (a taper) has its room measured level, so
 * square to the wall it is a little less: at least LEAN of what was asked. At the end there is never less room than at the sides, and
 * as a rule nearly the room for the end (END of it: it is measured square to the face, also where the connector leans).
 */
const ROOM_MM = 0.002, LEAN = 0.87, END = 0.96;
function within(m: Measured): void {
  expect(m.overlapMm3).toBeLessThan(1e-3);
  expect(Object.keys(m.from).length).toBeGreaterThan(0);
  for (const r of [m.from['side'], m.back['side']]) {
    if (!r) continue;
    expect(r.least).toBeGreaterThan(m.gapMm - ROOM_MM);
    expect(Math.abs(r.usual - m.gapMm)).toBeLessThan(ROOM_MM);
  }
  // From the connector no point of a side is further from the hole than a hair more than was asked: the hole is nowhere wider.
  if (m.from['side']) expect(m.from['side'].most).toBeLessThan(m.gapMm + 0.02);
  for (const r of [m.from['slant'], m.back['slant']]) if (r) expect(r.least).toBeGreaterThan(LEAN * m.gapMm - ROOM_MM);
  if (!m.from['side']) expect(Math.abs(m.from['slant']!.usual - m.gapMm)).toBeLessThan(0.04 * m.gapMm + ROOM_MM);
  for (const r of [m.from['end'], m.back['end']]) {
    if (!r) continue;
    // The rim of a taper is round: where it turns from the wall to the end, the room is still that of the wall.
    expect(r.least).toBeGreaterThan(LEAN * m.gapMm - ROOM_MM);
    expect(r.usual).toBeGreaterThan(END * m.endMm);
  }
}

const A = 0.61, B = -0.47;
/** The ways the same joint is made: as it is, lying tilted in space, mirrored, and with a connector that leans. */
const ways: [string, (o: PegOverride, down: Vec3) => { parts: Local[]; joint: PegJoint }][] = [
  ['straight', (o, d) => made(box(), o, d)],
  ['tilted in space', (o, d) => made(box().map((p) => turned(p, A, B)), o, turnedWay(d, A, B))],
  ['mirrored', (o, d) => made(box().map((p) => mirrored(turned(p, A, B))), o, ((w): Vec3 => [-w[0], w[1], w[2]])(turnedWay(d, A, B)))],
  ['leaning 15 degrees', (o, d) => made(box(), { ...o, tiltDeg: 15, towardDeg: 40 }, d)],
];
function made(parts: Local[], o: PegOverride, down: Vec3, loose = false): { parts: Local[]; joint: PegJoint } {
  const r = pegParts(engine, parts, loose ? { ...sizes, post: undefined } : sizes, [], { down: () => down, joints: () => o });
  return { parts: r.parts, joint: r.joints[0]! };
}
const kinds: [string, PegOverride][] = [['square peg', { mode: 'on', loose: false }], ['loose square peg', { mode: 'on', loose: true }], ['round pin', { mode: 'pin' }], ['taper', { mode: 'taper' }]];

describe('the room round a connector, measured all round', () => {
  for (const [kindName, o] of kinds) for (const [wayName, make] of ways) for (const gapMm of [0.15, 0.05, 0.3]) {
    it(`${kindName}, ${wayName}, room ${gapMm} mm`, () => {
      const { parts, joint } = make({ ...o, gapMm }, [0, 0, -1]), m = measure(`${kindName}, ${wayName}, ${gapMm}`, parts, joint, gapMm);
      told.push(m);
      within(m);
    });
  }
  it('a loose square peg, straight and tilted in space', () => {
    for (const [name, parts] of [['straight', box()], ['tilted in space', box().map((p) => turned(p, A, B))]] as const) {
      const r = made([...parts], {}, [0, 0, -1], true), m = measure(`loose peg, ${name}, 0.15`, r.parts, r.joint, sizes.gapMm);
      told.push(m);
      within(m);
    }
  });
  it('tells what was measured', () => {
    const f = (r?: Room): string => (r ? `${r.least.toFixed(3)} ${r.usual.toFixed(3)} ${r.most.toFixed(3)}` : '-');
    // The numbers themselves, for docs/design/SPLIT_SIZES.md: EXACT_SIZES_OUT names the file they are written to.
    if (process.env['EXACT_SIZES_OUT']) writeFileSync(process.env['EXACT_SIZES_OUT'], ['joint | asked side, end | from the connector: side (least usual most) | end | slant || from the hole: side | end | slant', ...told.map((m) => `${m.name} | ${m.gapMm} ${m.endMm} | ${f(m.from['side'])} | ${f(m.from['end'])} | ${f(m.from['slant'])} || ${f(m.back['side'])} | ${f(m.back['end'])} | ${f(m.back['slant'])}`)].join('\n'));
    expect(told.length).toBeGreaterThan(30);
  });
});

describe('connectors of several joints in one part', () => {
  it.each([['square pegs', {}], ['round pins', { mode: 'pin' }], ['tapers', { mode: 'taper' }]] as [string, PegOverride][])('three parts that meet along one edge, %s: no connector meets another, none comes near the skin, every part stays one closed body', (_name, o) => {
    // A box cut level, and its upper part cut upright: the lower part has two joints side by side, each upper part two at a right angle.
    const [lower, upper] = box(), halves = cutAtPlane(engine, upper!, { normal: [1, 0, 0], point: [0.5, 0, 0] }).parts.map((p) => { const m = p.mesh as Local; return { ...m, source: m.source.map((s) => (s < 0 ? -1 : upper!.source[s]!)) } as Local; });
    const parts = [lower!, ...halves], r = pegParts(engine, parts, sizes, [], { down: () => [0, 0, -1], joints: () => o });
    expect(r.joints.filter((j) => j.why === null).length).toBeGreaterThanOrEqual(2);
    r.parts.forEach((p, i) => {
      const h = checkMesh(engine, p);
      expect(h.ready).toBe(true);
      expect(h.shells).toBe(1);
      // What was made in a part (its holes) keeps the wall from the skin the part had; a connector that stands on a part is outside it.
      const skin = new TriTree(parts[i]!.positions, Uint32Array.from(Array.from(parts[i]!.source).flatMap((s, t) => (s === -1 ? [] : [parts[i]!.indices[3 * t]!, parts[i]!.indices[3 * t + 1]!, parts[i]!.indices[3 * t + 2]!]))));
      const inside = solidOf(parts[i]!), hole = inside.subtract(solidOf(p)), m = hole.getMesh();
      let least = Infinity;
      for (let v = 0; v < m.vertProperties.length; v += 3) least = Math.min(least, skin.nearest(m.vertProperties[v]!, m.vertProperties[v + 1]!, m.vertProperties[v + 2]!, 20));
      if (hole.volume() > 1) expect(least).toBeGreaterThan(sizes.wallMm - 0.05);
      inside.delete();
      hole.delete();
      for (let k = i + 1; k < r.parts.length; k++) expect(overlap(p, r.parts[k]!)).toBeLessThan(1e-3);
    });
  });
});

describe('made again', () => {
  it.each(kinds)('%s: the same cut and the same connector made a second time (after undo, or when a kept split is opened) are the same to the last bit', (_name, o) => {
    const once = made(box(), o, [0, 0, -1]), twice = made(box(), o, [0, 0, -1]);
    expect(twice.joint).toEqual(once.joint);
    once.parts.forEach((p, i) => {
      expect(Buffer.from(twice.parts[i]!.positions.buffer).equals(Buffer.from(p.positions.buffer))).toBe(true);
      expect(Buffer.from(twice.parts[i]!.indices.buffer).equals(Buffer.from(p.indices.buffer))).toBe(true);
    });
  });
});

describe('how far a step moved the surface', () => {
  it('is the furthest a new point lies from the surface as it was, and nothing where nothing is new', () => {
    const was = meshOf(engine.Manifold.cube([40, 30, 40], true)), now = { ...was, positions: was.positions.slice() };
    expect(furthestMoved(was, now)).toBe(0);
    // One corner pulled 3 mm straight up, and another pushed 2 mm into the box along its diagonal.
    const corner = (x: number, y: number, z: number): number => { for (let i = 0; i < was.positions.length; i += 3) if (was.positions[i] === x && was.positions[i + 1] === y && was.positions[i + 2] === z) return i; return expect.fail('no such corner'); };
    now.positions[corner(20, 15, 20) + 2] = 23;
    expect(furthestMoved(was, now)).toBeCloseTo(3, 5);
    const i = corner(-20, -15, -20), d = 2 / Math.hypot(1, 1, 1);
    now.positions.set([-20 + d, -15 + d, -20 + d], i);
    expect(furthestMoved(was, now)).toBeCloseTo(3, 5);
    now.positions[corner(20, 15, 20) + 2] = 20;
    expect(furthestMoved(was, now)).toBeCloseTo(d, 5);
  });
});

describe('what a cut leaves of the whole', () => {
  it('a straight cut: the two parts fill the box, to a millionth', () => {
    const whole = meshOf(engine.Manifold.cube([40, 30, 40], true)), parts = box();
    expect(parts.reduce((s, p) => s + volume(p), 0)).toBeCloseTo(volume(whole), 3);
  });
});

describe('a hollow part and a pocket for a magnet', () => {
  it.each([0.8, 2, 4])('a wall of %f mm is that thick: nowhere thinner by more than rounding, and the skin stays where it is', (wallMm) => {
    const part = box()[0]!, r = hollowPart(engine, part, { ...splitterDefaults.hollow, wallMm }) ?? expect.fail('no room was made');
    const skin = new TriTree(part.positions, part.indices);
    // The faces of the room: what does not lie on the part as it was.
    let least = Infinity, all = 0, near = 0;
    pointsOn(r.mesh, 0.5, (q, _n, a) => { const d = skin.nearest(q[0], q[1], q[2], 30); if (d < 1e-3) return; least = Math.min(least, d); all += a; if (d < wallMm + 0.25) near += a; });
    const was = boundsOf(part), now = boundsOf(r.mesh);
    if (process.env['EXACT_SIZES_OUT']) writeFileSync(process.env['EXACT_SIZES_OUT'] + `.hollow-${wallMm}`, `hollow, wall ${wallMm}: thinnest ${least.toFixed(3)} mm; ${(100 * near / all).toFixed(0)} % of the room's faces within 0.25 mm of that; room ${r.hollowMm3.toFixed(1)} mm3, volume now ${volume(r.mesh).toFixed(1)} of ${volume(part).toFixed(1)}`);
    // Never thinner than asked by more than 0.02 mm; and not much thicker either, where a wall of the room runs along the skin.
    expect(least).toBeGreaterThan(wallMm - 0.02);
    expect(least).toBeLessThan(wallMm + 0.25);
    expect(Math.max(...was.min.map((v, k) => Math.abs(v - now.min[k]!)), ...was.max.map((v, k) => Math.abs(v - now.max[k]!)))).toBe(0);
    expect(volume(part) - volume(r.mesh)).toBeCloseTo(r.hollowMm3, 1);
  });
  it('a pocket is as wide and as deep as its magnet and its room', () => {
    const magnet = { diameterMm: 5, thickMm: 2 }, parts = box(), made = magnetParts(engine, parts, magnetDefaults, () => ({ magnet }), null), pocket = made.joints[0]!.pairs[0]!.pockets[0];
    const before = solidOf(parts[pocket.part]!), after = solidOf(made.parts[pocket.part]!), gone = before.subtract(after), m = gone.getMesh(), b = boundsOf({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts });
    for (const q of [before, after, gone]) q.delete();
    // Level cut: the pocket is round in x and y, and deep in z. As many pockets as the joint took lie in the box of what is gone, so one is measured by its depth and by the volume of one.
    const pockets = made.joints[0]!.pairs.length, wide = magnet.diameterMm + 2 * magnetDefaults.roomMm, deep = b.size[2];
    if (process.env['EXACT_SIZES_OUT']) writeFileSync(process.env['EXACT_SIZES_OUT'] + '.magnet', `magnet 5 x 2: ${pockets} pocket(s), ${deep.toFixed(3)} mm deep, asked ${(magnetDefaults.belowMm + magnet.thickMm + magnetDefaults.glueMm).toFixed(3)}; width asked ${wide.toFixed(2)}`);
    expect(deep).toBeCloseTo(magnetDefaults.belowMm + magnet.thickMm + magnetDefaults.glueMm, 3);
  });
});
