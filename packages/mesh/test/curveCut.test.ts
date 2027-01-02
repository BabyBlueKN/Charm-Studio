import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, CURVE_CUT_SIZES, cutAlongLoop, loadEngine, madeLike, MeshError, pegParts, planeOf, seamSkin, seamThrough, SEAM_SIZES, triangleArea, volume, wayOf, type CurveCut, type Engine, type TriMesh, type Vec3 } from '../src';
import { TriTree } from '../src/tree';
import { oneLoose, onePost } from './onePost';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (m: Manifold) => { const g = m.getMesh(); return connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); };

/** A round trunk of radius 14 along z with a round post of radius 12 standing out of it along x: where the post enters, the edge is a saddle. */
const TRUNK = 14, POST = 12, LONG = 45;
function trunkWithPost() {
  const M = engine.Manifold;
  return meshOf(M.union([M.cylinder(80, TRUNK, TRUNK, 96, true), M.cylinder(LONG, POST, POST, 64).rotate([0, 90, 0])]).refineToLength(1.5));
}
/** The edge where the post enters the trunk, a point every 6 degrees. */
const edge = (): Vec3[] => Array.from({ length: 60 }, (_, i): Vec3 => {
  const a = (2 * Math.PI * i) / 60, y = POST * Math.cos(a), z = POST * Math.sin(a);
  return [Math.sqrt(TRUNK * TRUNK - y * y), y, z];
});
/** Area of the faces a cut made that look along `way`, mm2. */
function flatArea({ positions: p, indices: x, source }: TriMesh & { source: Int32Array }, way: Vec3): number {
  let sum = 0;
  for (let t = 0; t < source.length; t++) {
    if (source[t]! >= 0) continue;
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], v = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
    const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n);
    if ((n[0]! * way[0] + n[1]! * way[1] + n[2]! * way[2]) / l > 0.9999) sum += triangleArea(p, x, t);
  }
  return sum;
}

const GAP = CURVE_CUT_SIZES.gapMm, END = Math.max(CURVE_CUT_SIZES.endGapMm, GAP), LEDGE = CURVE_CUT_SIZES.ledgeMm;
/**
 * How near the faces of the cut on the piece come to the rest, measured at their corners, the middles of their sides and their own
 * middles. `inOf`: how far in from the loop a point lies, seen along the cut. `floor`: on the edge of the floor, where the wall of
 * the recess is nearest. `wall`: on the wall, further in than the strip under the loop where the two touch, and than the gap beyond
 * it (nearer than that, the edge of the strip is what is nearest). `seam`: the furthest that the wall is from the rest right under
 * the loop. `under`: from points on the floor of the piece that lie further from its edge than the end gap, the least and the most.
 */
function roomOf(cut: CurveCut, inOf: (q: Vec3) => number, middle: readonly Vec3[]): { floor: number; wall: number; wallMost: number; seam: number; under: [number, number]; counts: number[] } {
  const [piece, rest] = cut.parts, { positions: p, indices: x, source } = piece.mesh, tree = new TriTree(rest.mesh.positions, rest.mesh.indices);
  let floor = Infinity, wall = Infinity, wallMost = 0, seam = 0;
  const counts = [0, 0, 0];
  for (let t = 0; t < source.length; t++) {
    if (source[t]! >= 0 || triangleArea(p, x, t) < 1e-6) continue;
    const q = [0, 1, 2].map((k): Vec3 => { const i = 3 * x[3 * t + k]!; return [p[i]!, p[i + 1]!, p[i + 2]!]; }) as [Vec3, Vec3, Vec3];
    const u = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], v = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]], n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    // On the floor, or a face of the wall: what else looks straight down is where the cut goes on outward through a groove.
    const down = (n[0]! * cut.down[0] + n[1]! * cut.down[1] + n[2]! * cut.down[2]) / Math.hypot(...n), low = q.every((c) => Math.abs((c[0] - cut.plane.point[0]) * cut.down[0] + (c[1] - cut.plane.point[1]) * cut.down[1] + (c[2] - cut.plane.point[2]) * cut.down[2]) < 1e-3);
    if (down > 0.9999 && !low) continue;
    for (const c of [...q, ...[0, 1, 2].map((k): Vec3 => [0, 1, 2].map((i) => (q[k]![i]! + q[(k + 1) % 3]![i]!) / 2) as Vec3), [0, 1, 2].map((i) => (q[0][i]! + q[1][i]! + q[2][i]!) / 3) as Vec3]) {
      const far = tree.nearest(c[0], c[1], c[2]), inMm = inOf(c);
      if (low) { floor = Math.min(floor, far); counts[0]!++; }
      else if (inMm > Math.max(LEDGE, 0.2) + GAP + 0.1) { wall = Math.min(wall, far); wallMost = Math.max(wallMost, far); counts[1]!++; }
      else if (inMm < 0.05) { seam = Math.max(seam, far); counts[2]!++; }
    }
  }
  const under = middle.map((c) => tree.nearest(c[0], c[1], c[2]));
  return { floor, wall, wallMost, seam, under: [Math.min(...under), Math.max(...under)], counts };
}

describe('a cut along a loop that is not flat', () => {
  it('takes a post off a trunk along the edge where it enters, with a flat face to stand on', () => {
    const model = trunkWithPost(), loop = edge();
    expect(planeOf(loop).unevenMm).toBeGreaterThan(2.5);
    const cut = cutAlongLoop(engine, model, loop);
    expect(cut.gates.passed).toBe(true);
    // The seam is the edge that was given, to within the hair the tool is wider than it.
    expect(cut.seamOffMm).toBeLessThan(0.3);
    const [piece, rest] = cut.parts;
    expect(piece.side).toBe(1);
    // Nothing is lost but the room of the recess: under the floor of the piece by the end gap, beside its wall by the gap.
    const lost = volume(model) - piece.volumeMm3 - rest.volumeMm3;
    expect(lost).toBeGreaterThan(END * cut.floorMm2);
    expect(lost).toBeLessThan(1.1 * (END * cut.floorMm2 + GAP * cut.wallMm2));
    // The post, and a plug under it: more than the post beyond the ball, less than the whole post.
    expect(piece.volumeMm3).toBeGreaterThan(Math.PI * POST * POST * (LONG - TRUNK));
    expect(piece.volumeMm3).toBeLessThan(Math.PI * POST * POST * LONG);
    // Its skin is the post only: of the trunk beside the edge no more than a hair.
    const { positions: p, indices: x, source } = piece.mesh;
    for (let t = 0; t < source.length; t++) {
      if (source[t]! < 0) continue;
      for (let k = 0; k < 3; k++) {
        const v = 3 * x[3 * t + k]!;
        expect(Math.hypot(p[v + 1]!, p[v + 2]!)).toBeLessThan(POST + 0.15);
        expect(Math.hypot(p[v]!, p[v + 1]!)).toBeGreaterThan(TRUNK - 0.3);
      }
    }
    // The floor is flat, as large as said, and the piece stands on it without support.
    expect(cut.floorMm2).toBeGreaterThan(20);
    expect(flatArea(piece.mesh, cut.down)).toBeCloseTo(cut.floorMm2, 1);
    // The floor of the recess is flat too. It lies deeper by the end gap, and the wall of the recess goes on down to it, so it is a little smaller.
    expect(flatArea(rest.mesh, cut.plane.normal)).toBeGreaterThan(0.95 * cut.floorMm2);
    expect(flatArea(rest.mesh, cut.plane.normal)).toBeLessThan(cut.floorMm2);
    const way = wayOf(piece.mesh, cut.down, { overhangDeg: 50 });
    expect(way.supportMm3).toBeLessThan(1);
    expect(way.contactMm2).toBeGreaterThan(0.8 * cut.floorMm2);
    // No wall of the cut leans further than 45 degrees from upright: its faces look down by no more than sin 45. Slivers where the cut leaves the skin do not count.
    let leaning = 0;
    for (let t = 0; t < source.length; t++) {
      if (source[t]! >= 0) continue;
      const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], v = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n), down = (n[0]! * cut.down[0] + n[1]! * cut.down[1] + n[2]! * cut.down[2]) / (l || 1);
      if (down <= 0.9999 && down >= Math.SQRT1_2 + 0.02) leaning += l / 2;
    }
    expect(leaning).toBeLessThan(0.1);
  });

  it('cuts along a seam drawn dot by dot, and the same piece comes off whichever way round the dots were put', () => {
    const model = trunkWithPost(), skin = seamSkin(model), all = edge(), dots = [0, 10, 20, 30, 40, 50].map((i) => all[i]!);
    const there = cutAlongLoop(engine, model, seamThrough(skin, dots, true).points), back = cutAlongLoop(engine, model, seamThrough(skin, [...dots].reverse(), true).points);
    expect(there.gates.passed && back.gates.passed).toBe(true);
    expect(back.parts[0].volumeMm3 / there.parts[0].volumeMm3).toBeCloseTo(1, 1);
    expect(there.parts[0].volumeMm3).toBeLessThan(there.parts[1].volumeMm3);
  });

  it('takes the smaller end of a plain post along a loop that waves, or the end that is asked for', () => {
    const M = engine.Manifold, model = meshOf(M.cylinder(60, 10, 10, 64).refineToLength(1.5));
    const loop = Array.from({ length: 64 }, (_, i): Vec3 => { const a = (2 * Math.PI * i) / 64; return [10 * Math.cos(a), 10 * Math.sin(a), 44 + 4 * Math.sin(2 * a)]; });
    const skin = seamSkin(model, { ...SEAM_SIZES, groove: 0 }), onSkin = seamThrough(skin, loop, true, { ...SEAM_SIZES, groove: 0, rounds: 0 }).points;
    const cut = cutAlongLoop(engine, model, onSkin);
    expect(cut.gates.passed).toBe(true);
    expect(cut.plane.normal[2]).toBeGreaterThan(0.99);
    expect(cut.parts[0].volumeMm3).toBeLessThan(cut.parts[1].volumeMm3);
    expect(cut.depthMm).toBeGreaterThan(8);
    const other = cutAlongLoop(engine, model, onSkin, CURVE_CUT_SIZES, [0, 0, -1]);
    expect(other.plane.normal[2]).toBeLessThan(-0.99);
    expect(other.parts[0].volumeMm3).toBeGreaterThan(other.parts[1].volumeMm3);
    expect(wayOf(other.parts[0].mesh, other.down, { overhangDeg: 50 }).supportMm3).toBeLessThan(1);
  });

  it('lays the floor across another way when asked, so that the piece can stand as it prints best', () => {
    const model = trunkWithPost(), way: Vec3 = [Math.cos(0.35), 0, Math.sin(0.35)], cut = cutAlongLoop(engine, model, edge(), CURVE_CUT_SIZES, way, true);
    expect(cut.gates.passed).toBe(true);
    for (let k = 0; k < 3; k++) expect(cut.plane.normal[k]).toBeCloseTo(way[k]!, 6);
    expect(flatArea(cut.parts[0].mesh, cut.down)).toBeCloseTo(cut.floorMm2, 1);
    expect(cut.seamOffMm).toBeLessThan(0.3);
    expect(wayOf(cut.parts[0].mesh, cut.down, { overhangDeg: 50 }).contactMm2).toBeGreaterThan(0.8 * cut.floorMm2);
  });

  it('follows a loop that climbs straight up the skin, and one whose outline bends in', () => {
    // A step: half way round the post the loop is 5 mm higher, and climbs there straight up.
    const M = engine.Manifold, post = meshOf(M.cylinder(60, 10, 10, 64).refineToLength(1.5)), step: Vec3[] = [];
    for (let i = 0; i < 80; i++) { const a = (2 * Math.PI * i) / 80; step.push([10 * Math.cos(a), 10 * Math.sin(a), i < 40 ? 40 : 45]); }
    for (const [i, a] of [[40, Math.PI], [0, 0]] as const) for (let k = 1; k < 5; k++) step.splice(i === 40 ? 40 + k - 1 : step.length, 0, [10 * Math.cos(a), 10 * Math.sin(a), i === 40 ? 40 + k : 45 - k]);
    const stepped = cutAlongLoop(engine, post, step, CURVE_CUT_SIZES, [0, 0, 1]);
    expect(stepped.gates.passed).toBe(true);
    expect(stepped.seamOffMm).toBeLessThan(0.5);
    // A bean on a plate: the outline bends in on one side.
    const bean = (a: number): [number, number] => { const r = 14 + 9 * Math.cos(a); return [r * Math.cos(a) * 0.5 + 6 * Math.cos(2 * a), r * Math.sin(a)]; };
    const outline = Array.from({ length: 120 }, (_, i) => bean((2 * Math.PI * i) / 120)), shape = new engine.CrossSection([outline]);
    const model = meshOf(M.union([M.cube([80, 80, 20], true).translate([0, 0, -10]), shape.extrude(25)]).refineToLength(1.5));
    shape.delete();
    const cut = cutAlongLoop(engine, model, outline.map(([x, y]): Vec3 => [x, y, 0]), CURVE_CUT_SIZES, [0, 0, 1]);
    expect(cut.gates.passed).toBe(true);
    expect(cut.seamOffMm).toBeLessThan(0.3);
    expect(cut.parts[0].volumeMm3).toBeGreaterThan(25 * 0.95 * Math.abs(outline.reduce((s, q, i) => s + (q[0] * outline[(i + 1) % 120]![1] - q[1] * outline[(i + 1) % 120]![0]) / 2, 0)));
  });

  it('makes an even wall under a loop that climbs steeply: no bite in the edge of the floor, no comb of creases', () => {
    // Round a post at 30 mm, but over 60 degrees of the way round the loop climbs 12 mm and comes down again.
    const R = 12, M = engine.Manifold, post = meshOf(M.cylinder(70, R, R, 96).refineToLength(1.5));
    const loop = Array.from({ length: 180 }, (_, i): Vec3 => { const a = (Math.PI * i) / 90, t = Math.abs(2 * i - 180) / 30; return [R * Math.cos(a), R * Math.sin(a), 30 + (t < 1 ? 6 + 6 * Math.cos(Math.PI * t) : 0)]; });
    const cut = cutAlongLoop(engine, post, loop, CURVE_CUT_SIZES, [0, 0, 1], true), { positions: p, indices: x, source } = cut.parts[0].mesh;
    expect(cut.gates.passed).toBe(true);
    expect(cut.even).toBe(true);
    expect(cut.seamOffMm).toBeLessThan(0.3);
    expect(wayOf(cut.parts[0].mesh, cut.down, { overhangDeg: 50 }).supportMm3).toBeLessThan(1);
    const corner = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
    const faces = Array.from({ length: source.length }, (_, t) => {
      const [a, b, c] = [0, 1, 2].map((k) => corner(x[3 * t + k]!)) as [Vec3, Vec3, Vec3], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n);
      return { n: n.map((q) => q / (l || 1)), mm2: l / 2 };
    });
    const floor = (t: number): boolean => source[t]! < 0 && -faces[t]!.n[2]! > 0.9999;
    // The edge of the floor, as the corner of the floor furthest out in every 5 degrees round the post. Under the climb the cone of
    // the highest point used to reach 5.4 mm in where the wall beside it reached 1 mm: a round bite, the edge 6.6 mm from the middle.
    const edge = new Array<number>(72).fill(0);
    for (let t = 0; t < source.length; t++) if (floor(t)) for (let k = 0; k < 3; k++) { const q = corner(x[3 * t + k]!), at = Math.floor((Math.atan2(q[1], q[0]) / Math.PI + 2) * 36) % 72; edge[at] = Math.max(edge[at]!, Math.hypot(q[0], q[1])); }
    const filled = edge.filter((r) => r > 0);
    expect(filled.length).toBeGreaterThan(60);
    expect(Math.min(...filled)).toBeGreaterThan(9.5);
    expect(cut.floorMm2).toBeGreaterThan(365);
    // Creases of more than 10 degrees between two faces of the wall, 0.7 mm and more from the loop: there were 35 mm of them, where
    // the cones of one stretch of the loop were made to lean alike, stretch by stretch.
    const far = (q: Vec3): number => Math.min(...loop.map((a, i) => { const b = loop[(i + 1) % loop.length]!, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], r = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], f = Math.max(0, Math.min(1, (r[0]! * d[0]! + r[1]! * d[1]! + r[2]! * d[2]!) / (d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2))); return Math.hypot(r[0]! - f * d[0]!, r[1]! - f * d[1]!, r[2]! - f * d[2]!); }));
    const name = (q: Vec3): string => q.map((c) => Math.round(c * 1e4)).join(','), sides = new Map<string, { t: number[]; a: Vec3; b: Vec3 }>();
    for (let t = 0; t < source.length; t++) {
      if (source[t]! >= 0 || floor(t) || faces[t]!.mm2 < 1e-4) continue;
      for (let k = 0; k < 3; k++) {
        const a = corner(x[3 * t + k]!), b = corner(x[3 * t + ((k + 1) % 3)]!), key = [name(a), name(b)].sort().join(' ');
        if (!sides.has(key)) sides.set(key, { t: [], a, b });
        sides.get(key)!.t.push(t);
      }
    }
    let creased = 0;
    for (const { t, a, b } of sides.values()) {
      if (t.length !== 2 || Math.min(far(a), far(b)) < 0.7) continue;
      const m = faces[t[0]!]!.n, o = faces[t[1]!]!.n;
      if (m[0]! * o[0]! + m[1]! * o[1]! + m[2]! * o[2]! < Math.cos(Math.PI / 18)) creased += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    }
    expect(creased).toBeLessThan(5);
    // Where the floor lies askew under the climb, the skin under the loop leans in further than an even wall: the piece still comes
    // off, with the wall as it was.
    const askew = cutAlongLoop(engine, post, loop, CURVE_CUT_SIZES, [0, 0, 1]);
    expect(askew.gates.passed).toBe(true);
    expect(askew.even).toBe(false);
    expect(askew.seamOffMm).toBeLessThan(0.3);
  });

  it('hands back the edge of its floor, and how much of the lid the piece still shows', () => {
    const model = trunkWithPost(), cut = cutAlongLoop(engine, model, edge()), { normal: n, point } = cut.plane, ring = cut.floor;
    // The edge lies in the plane of the floor and goes round all of it.
    expect(ring.length).toBeGreaterThan(20);
    for (const q of ring) expect(Math.abs((q[0] - point[0]) * n[0] + (q[1] - point[1]) * n[1] + (q[2] - point[2]) * n[2])).toBeLessThan(1e-9);
    let twice = 0;
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]!; twice += n[0] * (a[1] * b[2] - a[2] * b[1]) + n[1] * (a[2] * b[0] - a[0] * b[2]) + n[2] * (a[0] * b[1] - a[1] * b[0]); });
    expect(Math.abs(twice) / 2).toBeCloseTo(cut.floorMm2, 6);
    // A piece that came off whole shows nothing of the lid.
    expect(cut.lidMm2).toBeLessThan(0.01 * cut.floorMm2);
    // A fin of 0.5 mm with a line that misses its two ends by a hair: only the layer between floor and lid is cut out of it, and
    // what is over the line stays on the block. The lid is nowhere far from the line, so the cut does not refuse it: its lid says so.
    const M = engine.Manifold, fin = meshOf(M.union([M.cube([40, 30, 10], true), M.cube([30, 0.5, 20], true).translate([0, 0, 15])]).refineToLength(1.5));
    const line = [...Array.from({ length: 30 }, (_, i): Vec3 => [i - 15, 0.25, 10]), [15, 0, 10] as Vec3, ...Array.from({ length: 30 }, (_, i): Vec3 => [15 - i, -0.25, 10]), [-15, 0, 10] as Vec3];
    const layer = cutAlongLoop(engine, fin, line, { ...CURVE_CUT_SIZES, madeIsSkin: true }, [0, 0, 1], true);
    expect(layer.parts[0].volumeMm3).toBeLessThan(0.1 * 30 * 0.5 * 15);
    expect(layer.lidMm2).toBeGreaterThan(layer.floorMm2);
  });

  it('refuses where the part is too thin behind the loop for a flat face', () => {
    // A post on a plate 0.6 mm thick: a floor 1 mm under the loop would lie under the plate.
    const M = engine.Manifold, model = meshOf(M.union([M.cube([60, 60, 0.6], true), M.cylinder(20, 8, 8, 64)]).refineToLength(1.5));
    const loop = Array.from({ length: 60 }, (_, i): Vec3 => { const a = (2 * Math.PI * i) / 60; return [8 * Math.cos(a), 8 * Math.sin(a), 0.3]; });
    expect(() => cutAlongLoop(engine, model, loop, CURVE_CUT_SIZES, [0, 0, 1])).toThrow(MeshError);
    expect(() => cutAlongLoop(engine, model, loop.slice(0, 2))).toThrow(/more dots/);
    expect(() => cutAlongLoop(engine, model, loop.slice(0, 3))).toThrow(/too small/);
  });
});

describe('the recess a cut along a loop leaves is deeper and wider than the piece that goes into it', () => {
  it('has the numbers of the pegs, from the defaults', () => {
    const D = splitterDefaults;
    expect(D.curveCut.gapMm).toBe(D.pegs.gapMm);
    expect(D.curveCut.endGapMm).toBe(D.pegs.endGapMm);
    expect(D.curveCut.ledgeMm).toBe(D.clean.sizes.ledgeMm);
    expect(D.inlay.endGapMm).toBe(D.pegs.endGapMm);
    expect(CURVE_CUT_SIZES).toEqual(D.curveCut);
  });

  it('leaves the end gap under the floor of a post and the gap beside its wall, and the seam as tight as it was', () => {
    const model = trunkWithPost(), cut = cutAlongLoop(engine, model, edge()), [piece, rest] = cut.parts, solid = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
    expect(cut.gates.passed).toBe(true);
    expect(cut.floorGapMm).toBe(END);
    for (const m of [piece.mesh, rest.mesh]) expect(checkMesh(engine, m)).toMatchObject({ ready: true, shells: 1 });
    expect(solid(piece.mesh).intersect(solid(rest.mesh)).volume()).toBeLessThan(1e-3);
    // The floor lies across x, 1 mm under the lowest point of the edge; points on it within 3 mm of its middle.
    const at = Math.sqrt(TRUNK * TRUNK - POST * POST) - CURVE_CUT_SIZES.marginMm, middle: Vec3[] = [];
    for (let y = -3; y <= 3; y += 0.5) for (let z = -3; z <= 3; z += 0.5) middle.push([at, y, z]);
    const room = roomOf(cut, (q) => POST - Math.hypot(q[1], q[2]), middle);
    expect(Math.min(...room.counts)).toBeGreaterThan(50);
    expect(room.under[0]).toBeGreaterThan(END - 0.005);
    expect(room.under[1]).toBeLessThan(END + 0.005);
    expect(room.floor).toBeGreaterThan(GAP - 0.01);
    expect(room.wall).toBeGreaterThan(GAP - 0.01);
    expect(room.wallMost).toBeLessThan(END + 0.05);
    expect(room.seam).toBeLessThan(0.02);
    // Pushed in along the way it goes on, nothing stops it for less than the room beside its wall seen along that way; the floor
    // is only reached after the end gap.
    const back = (mm: number): number => solid(piece.mesh).translate(cut.down.map((d) => d * mm) as Vec3).intersect(solid(rest.mesh)).volume();
    expect(back(END + 0.2)).toBeGreaterThan(0.15 * cut.floorMm2);
    // With no room asked for, the two fill the model as before.
    const tight = cutAlongLoop(engine, model, edge(), { ...CURVE_CUT_SIZES, gapMm: 0, endGapMm: 0 });
    expect(tight.floorGapMm).toBe(0);
    expect(tight.parts[0].volumeMm3 + tight.parts[1].volumeMm3).toBeCloseTo(volume(model), 0);
    expect(tight.parts[0].volumeMm3).toBeCloseTo(piece.volumeMm3, 3);
    // The end gap is never less than the gap beside the wall.
    expect(cutAlongLoop(engine, model, edge(), { ...CURVE_CUT_SIZES, gapMm: 0.3, endGapMm: 0.1 }).floorGapMm).toBe(0.3);
    // As the two fit exactly, the floor takes one large peg.
    const { joints } = pegParts(engine, tight.parts.map((q) => q.mesh), splitterDefaults.pegs, [], { layout: 4 });
    expect(joints).toHaveLength(1);
    expect(joints[0]!.why).toBeNull();
    expect(joints[0]!.pegs).toHaveLength(1);
    onePost(pegParts(engine, tight.parts.map((q) => q.mesh), splitterDefaults.pegs, [], { layout: 12 }), 0);
    oneLoose(pegParts(engine, tight.parts.map((q) => q.mesh), splitterDefaults.pegs), 0);
  });

  // Pegs (layout 2) look across the end gap: the joint is the floor with its slanted wall, as when the two fit exactly, and the peg
  // goes as deep into each part from that part's own floor, so it is longer by the end gap.
  it('still takes one large peg across the floor of its recess', () => {
    const model = trunkWithPost(), cut = cutAlongLoop(engine, model, edge()), { joints } = pegParts(engine, cut.parts.map((q) => q.mesh), splitterDefaults.pegs, [], { layout: 4 });
    expect(joints).toHaveLength(1);
    onePost(pegParts(engine, cut.parts.map((q) => q.mesh), splitterDefaults.pegs, [], { layout: 12 }), END);
    oneLoose(pegParts(engine, cut.parts.map((q) => q.mesh), splitterDefaults.pegs), END);
    expect(joints[0]!.why).toBeNull();
    expect(joints[0]!.pegs).toHaveLength(1);
    const exact = pegParts(engine, cutAlongLoop(engine, model, edge(), { ...CURVE_CUT_SIZES, gapMm: 0, endGapMm: 0 }).parts.map((q) => q.mesh), splitterDefaults.pegs, [], { layout: 4 }).joints[0]!, peg = joints[0]!.pegs[0]!;
    expect(joints[0]!.areaMm2).toBeCloseTo(exact.areaMm2, 0);
    expect(peg.widthMm).toBe(exact.pegs[0]!.widthMm);
    expect(peg.widthMm).toBeGreaterThanOrEqual(12);
    expect(peg.apartMm).toBeCloseTo(END, 3);
    expect(peg.lengthMm).toBeCloseTo(exact.pegs[0]!.lengthMm + END, 3);
    // A model kept before layout 2 is laid out as it was: nothing across the gap.
    expect(pegParts(engine, cut.parts.map((q) => q.mesh), splitterDefaults.pegs, [], { layout: 1 }).joints.every((q) => !q.pegs.length)).toBe(true);
  });

  it('does so for a rim cut on outward through its groove, and for a floor laid across another way', () => {
    const cut = cutAlongLoop(engine, twoBalls(false), rim(), CURVE_CUT_SIZES, [0, 0, 1], true, GROOVE), middle: Vec3[] = [];
    for (let x = -24; x <= 24; x += 4) for (let y = -24; y <= 24; y += 4) if (Math.hypot(x, y) < 25) middle.push([x, y, -CURVE_CUT_SIZES.marginMm]);
    for (const q of cut.parts) expect(checkMesh(engine, q.mesh)).toMatchObject({ ready: true, shells: 1 });
    const room = roomOf(cut, (q) => RIM - Math.hypot(q[0], q[1]), middle);
    expect(room.under[0]).toBeGreaterThan(END - 0.005);
    expect(room.under[1]).toBeLessThan(END + 0.005);
    expect(room.floor).toBeGreaterThan(GAP - 0.01);
    expect(room.wall).toBeGreaterThan(GAP - 0.01);
    expect(room.seam).toBeLessThan(0.02);
    // The post, its floor askew.
    const way: Vec3 = [Math.cos(0.35), 0, Math.sin(0.35)], askew = cutAlongLoop(engine, trunkWithPost(), edge(), CURVE_CUT_SIZES, way, true);
    for (const q of askew.parts) expect(checkMesh(engine, q.mesh)).toMatchObject({ ready: true, shells: 1 });
    const lost = volume(trunkWithPost()) - askew.parts[0].volumeMm3 - askew.parts[1].volumeMm3;
    expect(lost).toBeGreaterThan(END * askew.floorMm2);
    expect(lost).toBeLessThan(1.1 * (END * askew.floorMm2 + GAP * askew.wallMm2));
  });
});

/**
 * Two balls of radius 30 that overlap, their middles 16 mm apart along z: where they meet is a groove round the figure, a circle at
 * z = 0, as a shell meets a body along its rim. `handle`: a round bar of radius 3 that stands 6 mm outside the groove and is joined to
 * both balls, above and below it, so that the groove goes through under it, as under the root of a tail left on a turtle.
 */
const BALL = 30, APART = 8, RIM = Math.sqrt(BALL * BALL - APART * APART);
function twoBalls(handle: boolean) {
  const M = engine.Manifold, ball = (z: number) => M.sphere(BALL, 96).translate([0, 0, z]);
  const bar = [M.cylinder(24, 3, 3, 32, true).translate([RIM + 6, 0, 0]), ...[9, -9].map((z) => M.cube([14, 6, 6], true).translate([RIM, 0, z]))];
  return meshOf(M.union([ball(APART), ball(-APART), ...(handle ? bar : [])]).refineToLength(1.5));
}
const rim = (): Vec3[] => Array.from({ length: 180 }, (_, i): Vec3 => [RIM * Math.cos((2 * Math.PI * i) / 180), RIM * Math.sin((2 * Math.PI * i) / 180), 0]);
const GROOVE = { reachMm: 12, bandMm: 2, riseDeg: 75, fallDeg: 45, evenMm: 3, farShare: 0.2 };
const reach = (m: TriMesh, k: number): [number, number] => { let lo = Infinity, hi = -Infinity; for (let i = k; i < m.positions.length; i += 3) { lo = Math.min(lo, m.positions[i]!); hi = Math.max(hi, m.positions[i]!); } return [lo, hi]; };

describe('a cut along a rim that goes on outward through its groove', () => {
  it('takes the upper ball off along the groove, the seam on the rim, a flat floor behind it', () => {
    const cut = cutAlongLoop(engine, twoBalls(false), rim(), CURVE_CUT_SIZES, [0, 0, 1], true, GROOVE), [piece, rest] = cut.parts;
    expect(cut.gates.passed).toBe(true);
    expect(cut.seamOffMm).toBeLessThan(1);
    expect(cut.seamFarShare).toBe(0);
    expect(cut.floorMm2).toBeGreaterThan(0.8 * Math.PI * RIM * RIM);
    expect(cut.plane.normal[2]).toBeGreaterThan(0.999);
    // Each ball whole on its side of the rim: the piece above it but for its plug, the rest below it.
    expect(reach(piece.mesh, 2)[0]).toBeGreaterThan(-CURVE_CUT_SIZES.marginMm - 0.1);
    expect(reach(rest.mesh, 2)[1]).toBeLessThan(0.6);
    // Nothing is lost but the room of the recess.
    const lost = volume(twoBalls(false)) - piece.volumeMm3 - rest.volumeMm3;
    expect(lost).toBeGreaterThan(END * cut.floorMm2 - 5);
    expect(lost).toBeLessThan(1.1 * (END * cut.floorMm2 + GAP * cut.wallMm2) + 5);
  });

  it('cuts a figure that was repainted or simplified as it cuts the same figure before, and as it did for a cut saved without the mark', () => {
    const model = twoBalls(true), made: TriMesh = { ...model, source: Int32Array.from(model.source, (_, t) => madeLike(t)) }, cut = (m: TriMesh, madeIsSkin: boolean) => cutAlongLoop(engine, m, rim(), { ...CURVE_CUT_SIZES, madeIsSkin }, [0, 0, 1], true, GROOVE);
    const was = cut(model, false), now = cut(made, true);
    for (const r of [now, cut(model, true)]) {
      expect(r.parts.map((p) => p.volumeMm3)).toEqual(was.parts.map((p) => p.volumeMm3));
      expect(r.seamFarShare).toBe(was.seamFarShare);
    }
    // Without the mark all of it is taken for the face of an earlier cut, where no seam is seen.
    expect(cut(made, false).seamFarShare).toBe(0);
  });

  it('cuts through what is joined to both sides across the groove, where a cut closed over the rim is refused', () => {
    const model = twoBalls(true);
    // Closed straight above the rim: the bar holds the piece to the rest, and nothing cuts it.
    expect(() => cutAlongLoop(engine, model, rim(), CURVE_CUT_SIZES, [0, 0, 1], true)).toThrow(MeshError);
    const cut = cutAlongLoop(engine, model, rim(), CURVE_CUT_SIZES, [0, 0, 1], true, GROOVE), [piece, rest] = cut.parts;
    expect(cut.gates.passed).toBe(true);
    // The bar is cut where the sheet meets it, 3 to 9 mm outside the rim: that much of the seam lies off the rim, and no more.
    expect(cut.seamOffMm).toBeGreaterThan(3);
    expect(cut.seamOffMm).toBeLessThan(10);
    expect(cut.seamFarShare).toBeGreaterThan(0.01);
    expect(cut.seamFarShare).toBeLessThan(GROOVE.farShare);
    // Each part keeps its half of the bar.
    expect(reach(piece.mesh, 0)[1]).toBeGreaterThan(RIM + 8.5);
    expect(reach(rest.mesh, 0)[1]).toBeGreaterThan(RIM + 8.5);
    expect(reach(piece.mesh, 2)[0]).toBeGreaterThan(-CURVE_CUT_SIZES.marginMm - 0.1);
    expect(reach(rest.mesh, 2)[1]).toBeLessThan(0.6);
    // Refused when no more of the seam may lie off the rim than a hundredth.
    expect(() => cutAlongLoop(engine, model, rim(), CURVE_CUT_SIZES, [0, 0, 1], true, { ...GROOVE, farShare: 0.01 })).toThrow(/cannot follow/);
  });
});

describe('what a cut along a loop no longer gives up for', () => {
  it('leaves a speck away that the wider recess cuts loose, and refuses a larger piece', () => {
    // A round post on a block. From below a bore ends just under the floor of the post's plug, with a stub hanging in it from its end:
    // the recess, 1 mm deeper than the plug, takes the end of the bore away and leaves the tip of the stub on nothing.
    const sizes = { ...CURVE_CUT_SIZES, gapMm: 1, endGapMm: 1 }, loop = Array.from({ length: 72 }, (_, i): Vec3 => [10 * Math.cos((i * Math.PI) / 36), 10 * Math.sin((i * Math.PI) / 36), 0]);
    const model = (stub: number, floor: number) => {
      const M = engine.Manifold, solid = M.union([M.cube([60, 60, 20], true).translate([0, 0, -10]), M.cylinder(20, 10, 10, 96)]);
      if (!stub) return meshOf(solid.refineToLength(1.5));
      const bore = M.cylinder(floor - 0.5 + 25, 1.5, 1.5, 32).translate([0, 0, -25]).subtract(M.cube([stub, stub, 0.8], true).translate([0, 0, floor - 0.5 - 0.4]));
      return meshOf(solid.subtract(bore).refineToLength(1.5));
    };
    const cut = (mesh: ReturnType<typeof model>) => cutAlongLoop(engine, mesh, loop, sizes, [0, 0, 1], true), floor = cut(model(0, 0)).plane.point[2];
    const made = cut(model(0.3, floor));
    expect(made.gates.passed).toBe(true);
    for (const part of made.parts) expect(checkMesh(engine, part.mesh)).toMatchObject({ ready: true, shells: 1 });
    expect(() => cut(model(0.8, floor))).toThrow('could not be made deeper');
  }, 60_000);

  it('cuts a shell off along its rim where a part cut off before left a small hole in the floor, and refuses a large one', () => {
    const whole = cutAlongLoop(engine, twoBalls(false), rim(), CURVE_CUT_SIZES, [0, 0, 1], true, GROOVE), floor = whole.plane.point[2];
    const bored = (radius: number) => {
      const M = engine.Manifold, m = twoBalls(false), solid = new M(new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }));
      const made = meshOf(solid.subtract(M.cylinder(floor + 1 + 60, radius, radius, 48).translate([5, 0, -60]))), { positions: p, indices: x } = made;
      // Its walls are the face of an earlier cut, as those of the pocket of a tail are, and no skin.
      const inBore = (t: number): boolean => [0, 1, 2].every((k) => Math.hypot(p[3 * x[3 * t + k]!]! - 5, p[3 * x[3 * t + k]! + 1]!) < radius + 1e-3);
      return { ...made, source: made.source.map((v, t) => (inBore(t) ? -1 : v)) };
    };
    // 2 mm: about 0.5 % of the floor. 5 mm: about 3 %.
    const cut = cutAlongLoop(engine, bored(2), rim(), CURVE_CUT_SIZES, [0, 0, 1], true, GROOVE);
    expect(cut.gates.passed).toBe(true);
    expect(cut.seamOffMm).toBeLessThan(1);
    for (const part of cut.parts) expect(checkMesh(engine, part.mesh)).toMatchObject({ ready: true, shells: 1 });
    expect(() => cutAlongLoop(engine, bored(5), rim(), CURVE_CUT_SIZES, [0, 0, 1], true, GROOVE)).toThrow('too thin behind this loop');
  }, 60_000);

  it('gives a piece behind an uneven edge a peg square to its flat floor, whichever part comes first', () => {
    // Round a post, the loop runs level but for one side, where it climbs: the wall is higher there and leans the face as a whole.
    const post = meshOf(engine.Manifold.cylinder(60, 14, 14, 96, true).refineToLength(1.5));
    const loop = Array.from({ length: 120 }, (_, i): Vec3 => { const a = (2 * Math.PI * i) / 120; return [14 * Math.cos(a), 14 * Math.sin(a), 6 * Math.max(0, Math.cos(a)) ** 2]; });
    const cut = cutAlongLoop(engine, post, loop, CURVE_CUT_SIZES, [0, 0, 1], true), parts = cut.parts.map((q) => q.mesh), off = (way: Vec3): number => 1 - Math.abs(way[2]);
    const [now] = pegParts(engine, parts, splitterDefaults.pegs, [], { layout: 4 }).joints, [turned] = pegParts(engine, [...parts].reverse(), splitterDefaults.pegs, [], { layout: 4 }).joints, [before] = pegParts(engine, parts, splitterDefaults.pegs, [], { layout: 2 }).joints;
    expect(now!.pegs).toHaveLength(1);
    expect(off(now!.pegs[0]!.way)).toBeLessThan(1e-6);
    expect(turned!.pegs[0]!.widthMm).toBe(now!.pegs[0]!.widthMm);
    expect(off(turned!.pegs[0]!.way)).toBeLessThan(1e-6);
    // Nor does the peg that is part of one of the two lean, nor a loose one.
    for (const list of [parts, [...parts].reverse()]) {
      expect(off(onePost(pegParts(engine, list, splitterDefaults.pegs, [], { layout: 12 })).way)).toBeLessThan(1e-6);
      expect(off(oneLoose(pegParts(engine, list, splitterDefaults.pegs)).way)).toBeLessThan(1e-6);
    }
    // A model kept with layout 2 keeps the peg it had.
    expect(off(before!.pegs[0]!.way)).toBeGreaterThan(1e-4);
  }, 60_000);
});
