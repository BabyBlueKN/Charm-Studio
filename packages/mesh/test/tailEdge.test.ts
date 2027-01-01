import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { checkMesh, connect, CURVE_CUT_SIZES, cutAlongLoop, cutObject, edgeLoop, findLimbs, footAbove, limbAtColour, limbLoop, loadEngine, neighboursOf, pegMesh, pegParts, smoothOutline, triangleArea, wayOffLoop, wholeTail, type CurveCut, type Engine, type Limb, type LimbLoop, type TriMesh, type Vec3 } from '../src/index';
import { oneLoose, onePost } from './onePost';

/** Distance fields, more than 0 inside. */
type Field = (p: Vec3) => number;
const ball = (c: Vec3, r: number): Field => (p) => r - Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
const egg = (c: Vec3, r: Vec3): Field => (p) => (1 - Math.hypot((p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2])) * Math.min(...r);
const rod = (a: Vec3, b: Vec3, r: number): Field => (p) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const t = Math.max(0, Math.min(1, (q[0]! * d[0]! + q[1]! * d[1]! + q[2]! * d[2]!) / (d[0]! * d[0]! + d[1]! * d[1]! + d[2]! * d[2]!)));
  return r - Math.hypot(q[0]! - t * d[0]!, q[1]! - t * d[1]!, q[2]! - t * d[2]!);
};
const joined = (blend: number, ...fields: Field[]): Field => (p) => fields.map((f) => f(p)).reduce((a, b) => {
  const h = blend ? Math.max(blend - Math.abs(a - b), 0) / blend : 0;
  return Math.max(a, b) + (h * h * blend) / 4;
});

const SHOULDER: Vec3 = [20, 0, 60], HAND: Vec3 = [50, 0, 50], HIP: Vec3 = [11, 0, 24], ANKLE: Vec3 = [13, 0, 6], TOE: Vec3 = [13, -13, 4], RUMP: Vec3 = [0, 15, 26], TAIL: Vec3 = [0, 50, 12], THICK = 5;
const mirror = (p: Vec3): Vec3 => [-p[0], p[1], p[2]];
const BODY = 0, SHELL = 1;
const body = joined(
  8,
  egg([0, 0, 45], [22, 18, 28]),
  ball([0, 0, 88], 20),
  ...[SHOULDER, mirror(SHOULDER)].map((s, i) => joined(4, rod(s, i ? mirror(HAND) : HAND, 5), ball(i ? mirror(HAND) : HAND, 7.5))),
  ...[HIP, mirror(HIP)].map((h, i) => joined(4, rod(h, i ? mirror(ANKLE) : ANKLE, 7), rod(i ? mirror(ANKLE) : ANKLE, i ? mirror(TOE) : TOE, 5.5))),
  rod(RUMP, TAIL, THICK),
);
const shell = egg([0, 9, 47], [25, 16, 25]);

/** About z, by degrees: (x, y) to (-y, x) at 90. The figure faces -y, so turned by 90 it faces +x. */
const turned = (v: Vec3, deg: number): Vec3 => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]]; };

type Model = TriMesh & { source: Int32Array };
/**
 * A figure of about 110 mm that faces -y, of one colour: body, head, two arms, two legs and a tail out of its back, low down. On its
 * back a shell of another colour, an egg that stands out of the body all round, so that its rim lies in a crease. The rim runs over
 * the root of the tail: above, the tail goes in under the shell; below, into the body, whose colour it has. Turned about z by `deg`.
 */
function figure(engine: Engine, deg: number): { mesh: Model; paint: Uint8Array } {
  const solid = engine.Manifold.levelSet((p) => Math.max(body(p), shell(p)), { min: [-62, -24, -6], max: [62, 60, 132] }, 1.2);
  try {
    const m = solid.getMesh(), flat = connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }), n = flat.indices.length / 3;
    const paint = Uint8Array.from({ length: n }, (_, t) => { const c = middle(flat, t); return shell(c) > body(c) ? SHELL : BODY; });
    const positions = Float32Array.from(flat.positions);
    for (let i = 0; i < positions.length; i += 3) positions.set(turned([positions[i]!, positions[i + 1]!, positions[i + 2]!], deg), i);
    return { mesh: { ...flat, positions, source: Int32Array.from({ length: n }, (_, t) => t) }, paint };
  } finally {
    solid.delete();
  }
}
/**
 * A body and a shell with nothing else: two balls of radius 30 that overlap, the body's 8 mm in front of the middle and the shell's
 * 8 mm behind it, so that the rim of the shell is a groove round the figure. A tail of the body's colour comes out of the groove at
 * the bottom, backward and down: the rim lies over its root, the shell behind it and the body in front.
 */
const BALL = 30, HALF = 8, MID = 40, ROOT: Vec3 = [0, 0, 15], END: Vec3 = [0, 32, -14];
function shelled(engine: Engine): { mesh: Model; paint: Uint8Array } {
  const M = engine.Manifold, solid = M.union([M.sphere(BALL, 96).translate([0, -HALF, MID]), M.sphere(BALL, 96).translate([0, HALF, MID]), M.hull([M.sphere(THICK, 32).translate(ROOT), M.sphere(THICK, 32).translate(END)])]).refineToLength(1.5);
  const m = solid.getMesh(), flat = connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }), n = flat.indices.length / 3;
  const paint = Uint8Array.from({ length: n }, (_, t) => { const c = middle(flat, t); return c[1] > 0 && Math.abs(apart(c, [0, HALF, MID]) - BALL) < 0.3 ? SHELL : BODY; });
  return { mesh: { ...flat, source: Int32Array.from({ length: n }, (_, t) => t) }, paint };
}
/**
 * The same two balls, with a tail of a colour of its own that lies along the bottom of the figure: it comes out backward and down
 * from under the shell, and its root runs on forward under the rim and under the body, where it ends in a round cap. The line the
 * tail is cut along is closed across the tail's own colour, and the root lies beyond it.
 */
const TAILC = 2, CAP: Vec3 = [0, -12, 7], BEND: Vec3 = [0, 10, 7], FAR: Vec3 = [0, 52, -32];
function rooted(engine: Engine): { mesh: Model; paint: Uint8Array } {
  const M = engine.Manifold, at = (c: Vec3) => M.sphere(THICK, 32).translate(c);
  const solid = M.union([M.sphere(BALL, 96).translate([0, -HALF, MID]), M.sphere(BALL, 96).translate([0, HALF, MID]), M.hull([at(CAP), at(BEND)]), M.hull([at(BEND), at(FAR)])]).refineToLength(1.5);
  const m = solid.getMesh(), flat = connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }), n = flat.indices.length / 3;
  const paint = Uint8Array.from({ length: n }, (_, t) => { const c = middle(flat, t); return Math.max(rod(CAP, BEND, THICK)(c), rod(BEND, FAR, THICK)(c)) > -0.3 ? TAILC : c[1] > 0 && Math.abs(apart(c, [0, HALF, MID]) - BALL) < 0.3 ? SHELL : BODY; });
  return { mesh: { ...flat, source: Int32Array.from({ length: n }, (_, t) => t) }, paint };
}
const middle = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const normalOf = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => {
  const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], v = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
  const n: Vec3 = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
};
/** The flat faces a cut left on a part that look along `way`: their area, and how high they lie along `way`, from and to. */
function flatFaces(part: Model, way: Vec3): { areaMm2: number; low: number; high: number } {
  let areaMm2 = 0, low = Infinity, high = -Infinity;
  for (let t = 0; t < part.source.length; t++) {
    if (part.source[t]! >= 0 || dot(normalOf(part, t), way) < 0.9999) continue;
    const a = triangleArea(part.positions, part.indices, t), h = dot(middle(part, t), way);
    if (a < 1e-6) continue;
    areaMm2 += a;
    low = Math.min(low, h);
    high = Math.max(high, h);
  }
  return { areaMm2, low, high };
}
/** The corners of a part where a face made by a cut meets its skin: its seam. */
function seamOf(part: Model): Vec3[] {
  const n = part.positions.length / 3, skin = new Uint8Array(n), cut = new Uint8Array(n), out: Vec3[] = [];
  part.source.forEach((s, t) => { for (let k = 0; k < 3; k++) (s < 0 ? cut : skin)[part.indices[3 * t + k]!] = 1; });
  for (let v = 0; v < n; v++) if (skin[v] && cut[v]) out.push([part.positions[3 * v]!, part.positions[3 * v + 1]!, part.positions[3 * v + 2]!]);
  return out;
}

const LIMB_LOOP = { ...D.limbEdge, outlineMm: D.partPlan.outlineMm, loop: D.edgeCut, grooveShare: D.edgeCut.grooveShare };
const SIZES = { ...CURVE_CUT_SIZES, ...D.curveCut };
/** As Split it for me does: the tail found by the shape of the figure, its line where it goes in, and the cut along it. */
function tailOff(engine: Engine, mesh: Model, paint: Uint8Array, front?: Vec3): { tail: Limb; found: LimbLoop; cut: CurveCut } {
  const near = neighboursOf(mesh.indices, mesh.positions.length / 3), limbs = findLimbs(mesh, { ...D.limbs, ...(front && { front }) });
  const tail = limbs.find((l) => l.kind === 'tail')!;
  expect(tail).toBeDefined();
  expect(D.edgeCut.kinds).toContain('tail');
  const found = limbLoop(mesh, paint, tail, LIMB_LOOP, near)!;
  expect(found).not.toBeNull();
  return { tail, found, cut: cutAlongLoop(engine, mesh, found.loop.points, SIZES, found.way, true, found.groove ? D.edgeCut.groove : null) };
}

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

describe('a tail of the color of the body that comes out from under the rim of a shell', () => {
  it('has too little of its edge at a change of color for a limb, and enough for a tail', () => {
    const { mesh, paint } = figure(engine, 0), tail = findLimbs(mesh, D.limbs).find((l) => l.kind === 'tail')!;
    const sizes = { ...D.limbEdge, outlineMm: D.partPlan.outlineMm };
    // As an arm or a leg it would be cut flat, out along itself, and its root would stay under the shell.
    expect(limbAtColour(mesh, paint, tail, sizes)).toBeNull();
    const edge = limbAtColour(mesh, paint, tail, { ...sizes, leastColourShare: D.limbEdge.tailColourShare })!;
    expect(edge).not.toBeNull();
    // Under the rim the edge lies where the colours meet; under the tail it goes the short way across the colour of the body.
    const share = edge.colourMm / (edge.colourMm + edge.openMm);
    expect(share).toBeGreaterThan(D.limbEdge.tailColourShare);
    expect(share).toBeLessThan(D.limbEdge.leastColourShare);
    expect(edge.openMm).toBeLessThan(Math.PI * 2 * THICK);
    // The same limb called an arm stays flat: only a tail is let off with less.
    expect(limbLoop(mesh, paint, { ...tail, kind: 'arm' }, LIMB_LOOP)).toBeNull();
    expect(limbLoop(mesh, paint, tail, LIMB_LOOP)).not.toBeNull();
  });

  it('comes off as a part of its own where it goes in under the rim: tapered to a flat face, the recess deeper by the end gap, one peg', () => {
    const { mesh, paint } = figure(engine, 0), { tail, found, cut } = tailOff(engine, mesh, paint), [piece, rest] = cut.parts;
    expect(cut.gates.passed).toBe(true);
    for (const m of [piece.mesh, rest.mesh]) expect(checkMesh(engine, m)).toMatchObject({ ready: true, shells: 1 });
    // The whole tail, and little else: a rod of 5 mm radius, some 38 mm long from the rim to its round end.
    const rodMm3 = Math.PI * THICK * THICK * apart(RUMP, TAIL);
    expect(piece.volumeMm3).toBeGreaterThan(0.85 * rodMm3);
    expect(piece.volumeMm3).toBeLessThan(1.4 * rodMm3);
    const skinOf = new Set<number>();
    piece.mesh.source.forEach((s) => { if (s >= 0) skinOf.add(s); });
    tail.triangles.forEach((v, t) => { if (v) expect(skinOf.has(t)).toBe(true); });
    // It comes off backward and down, along itself, not through a groove: it stands clear of the shell.
    expect(found.groove).toBe(false);
    expect(dot(found.way, [0, 1, 0])).toBeGreaterThan(0.5);
    // Behind the seam the cut runs inward to one flat floor across the way it comes off, smaller than what the seam goes round.
    const floor = flatFaces(piece.mesh, cut.down), recess = flatFaces(rest.mesh, found.way);
    expect(cut.floorMm2).toBeGreaterThan(Math.PI * THICK * THICK);
    expect(floor.areaMm2).toBeCloseTo(cut.floorMm2, 0);
    expect(floor.high - floor.low).toBeLessThan(1e-3);
    expect(cut.wallMm2).toBeGreaterThan(20);
    expect(cut.depthMm).toBeGreaterThan(D.curveCut.marginMm);
    let roundMm2 = 0;
    const q = found.loop.points, c = q.reduce((m, r) => m.map((v, k) => v + r[k]! / q.length) as Vec3, [0, 0, 0] as Vec3);
    q.forEach((a, i) => { const b = q[(i + 1) % q.length]!, u: Vec3 = [a[0] - c[0], a[1] - c[1], a[2] - c[2]], v: Vec3 = [b[0] - c[0], b[1] - c[1], b[2] - c[2]]; roundMm2 += dot([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], found.way) / 2; });
    expect(cut.floorMm2).toBeLessThan(0.9 * Math.abs(roundMm2));
    // The floor of the recess lies the end gap under the floor of the tail: 0.4 mm, never less than the gap beside the wall.
    expect(cut.floorGapMm).toBe(Math.max(D.curveCut.endGapMm, D.curveCut.gapMm));
    expect(cut.floorGapMm).toBe(0.4);
    expect(recess.high - recess.low).toBeLessThan(1e-3);
    expect(recess.areaMm2).toBeGreaterThan(0.9 * cut.floorMm2);
    expect(-floor.low - recess.low).toBeCloseTo(0.4, 2);
    // The seam: on the line that was found, and over the tail that line is the rim of the shell.
    expect(cut.seamOffMm).toBeLessThan(D.curveCut.nearMm);
    const near = neighboursOf(mesh.indices, mesh.positions.length / 3), seam = seamOf(piece.mesh), rim: Vec3[] = [];
    let rimMm = 0;
    for (let t = 0; t < paint.length; t++) {
      if (paint[t] !== SHELL) continue;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        // Where the rim lies on the tail: the shell's colour beside what comes off.
        if (o < 0 || !found.edge.triangles[o]) continue;
        const a = mesh.indices[3 * t + k]!, b = mesh.indices[3 * t + ((k + 1) % 3)]!, from = [0, 1, 2].map((j) => mesh.positions[3 * a + j]!) as Vec3, to = [0, 1, 2].map((j) => mesh.positions[3 * b + j]!) as Vec3;
        rim.push([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2]);
        rimMm += apart(from, to);
      }
    }
    // A good third of the way round, over the top of the root, and the seam lies within 1.5 mm of all of it.
    expect(rimMm).toBeGreaterThan(0.3 * found.loop.lengthMm);
    for (const at of rim) expect(Math.min(...seam.map((q) => apart(q, at)))).toBeLessThan(1.5);
    // One peg, across the gap under the floor.
    const { joints } = pegParts(engine, [piece.mesh, rest.mesh], D.pegs, [], { layout: 4 });
    onePost(pegParts(engine, [piece.mesh, rest.mesh], D.pegs, [], { layout: 12 }), 0.4);
    oneLoose(pegParts(engine, [piece.mesh, rest.mesh], D.pegs), 0.4);
    expect(joints).toHaveLength(1);
    expect(joints[0]!.why).toBeNull();
    expect(joints[0]!.pegs).toHaveLength(1);
    expect(joints[0]!.pegs[0]!.apartMm).toBeCloseTo(0.4, 3);
  });

  it('leaves none of its skin on the shell, which is cut along its rim after it, straight across where the tail sat', () => {
    const { mesh, paint } = shelled(engine), near = neighboursOf(mesh.indices, mesh.positions.length / 3), E = D.edgeCut;
    // The front is given, as the eyes of a figure give it: a ball has none of its own.
    const { tail, found, cut } = tailOff(engine, mesh, paint, [0, -1, 0]);
    expect(cut.gates.passed).toBe(true);
    expect(cut.floorGapMm).toBe(0.4);
    // As the plan does: the tail with its stub is gone and leaves a hollow; the rim is the edge of the shell's colour, smoothed.
    const gone = found.edge.triangles, rim = Uint8Array.from(paint, (c, t) => Number(c === SHELL && !gone[t]));
    const even = smoothOutline(mesh, Uint8Array.from(rim, (v, t) => (v || gone[t] ? 1 : 0)), E.smoothMm, near);
    even.forEach((v, t) => { rim[t] = v && !gone[t] ? 1 : 0; });
    const loop = edgeLoop(mesh, rim, { ...E, outMm: -E.outMm }, gone, gone, near)!;
    expect(loop).not.toBeNull();
    expect(loop.acrossMm).toBeGreaterThan(THICK);
    const front = Uint8Array.from(rim, (v, t) => (v || gone[t] ? 0 : 1)), off = wayOffLoop(mesh, loop, front, [0, -1, 0], E);
    const shellCut = cutAlongLoop(engine, cut.parts[1].mesh, loop.points, SIZES, off.way, true, E.groove), [bodyPart, shellPart] = shellCut.parts;
    expect(shellCut.gates.passed).toBe(true);
    const skin = (part: Model, yes: (t: number) => boolean): number => { let a = 0; part.source.forEach((q, t) => { if (q >= 0 && yes(q)) a += triangleArea(part.positions, part.indices, t); }); return a; };
    const all = skin(mesh, (t) => paint[t] === SHELL), tailMm2 = skin(mesh, (t) => !!gone[t]);
    // The tail has all of its own skin, and the shell nearly all of its colour.
    expect(skin(cut.parts[0].mesh, (t) => !!tail.triangles[t])).toBeCloseTo(skin(mesh, (t) => !!tail.triangles[t]), 3);
    expect(skin(cut.parts[0].mesh, (t) => !!gone[t])).toBeGreaterThan(0.97 * tailMm2);
    expect(skin(shellPart.mesh, (t) => paint[t] === SHELL)).toBeGreaterThan(0.97 * all);
    // The shell has none of the tail, and of what came off with the tail only slivers beside the seam; the body likewise.
    for (const part of [shellPart, bodyPart]) {
      expect(skin(part.mesh, (t) => !!tail.triangles[t])).toBe(0);
      expect(skin(part.mesh, (t) => !!gone[t])).toBeLessThan(0.03 * tailMm2);
    }
    expect(skin(shellPart.mesh, (t) => paint[t] === BODY)).toBeLessThan(0.01 * all);
    // Three parts, the tail held by one peg in the floor of its recess.
    const { joints } = pegParts(engine, [cut.parts[0].mesh, bodyPart.mesh, shellPart.mesh], D.pegs, [], { layout: 4 }), ofTail = joints.filter((q) => q.parts.includes(0));
    expect(ofTail.flatMap((q) => q.pegs)).toHaveLength(1);
    expect(joints.find((q) => !q.parts.includes(0))!.pegs).toHaveLength(1);
    const loose = pegParts(engine, [cut.parts[0].mesh, bodyPart.mesh, shellPart.mesh], D.pegs);
    expect(loose.joints.flatMap((q) => q.posts ?? [])).toHaveLength(0);
    expect(loose.joints.filter((q) => q.parts.includes(0)).flatMap((q) => q.pegs)).toHaveLength(1);
    expect(loose.joints.find((q) => !q.parts.includes(0))!.pegs).toHaveLength(1);
    for (const part of loose.parts) expect(checkMesh(engine, part)).toMatchObject({ ready: true, shells: 1 });
    // As splits kept before have them, each is part of a part.
    const carried = pegParts(engine, [cut.parts[0].mesh, bodyPart.mesh, shellPart.mesh], D.pegs, [], { layout: 12 });
    expect(carried.joints.flatMap((q) => q.pegs)).toHaveLength(0);
    expect(carried.joints.filter((q) => q.parts.includes(0)).flatMap((q) => q.posts ?? [])).toHaveLength(1);
    expect(carried.joints.find((q) => !q.parts.includes(0))!.posts).toHaveLength(1);
    for (const part of carried.parts) expect(checkMesh(engine, part)).toMatchObject({ ready: true, shells: 1 });
  }, 90_000);

  it('is cut on outward through the groove it lies in when its skin leans out over more of the line than allowed', () => {
    const { mesh, paint } = figure(engine, 0), tail = findLimbs(mesh, D.limbs).find((l) => l.kind === 'tail')!, plain = limbLoop(mesh, paint, tail, LIMB_LOOP)!;
    // This tail stands clear of the shell: its skin leans out over little of the line.
    expect(plain.awayShare).toBeLessThan(D.edgeCut.grooveShare);
    expect(plain.groove).toBe(false);
    const leaning = limbLoop(mesh, paint, tail, { ...LIMB_LOOP, grooveShare: -1 })!;
    expect(leaning.groove).toBe(true);
    expect(leaning.loop.points).toEqual(plain.loop.points);
    // Through the groove the same tail comes off, on the same floor.
    const closed = cutAlongLoop(engine, mesh, plain.loop.points, SIZES, plain.way, true), open = cutAlongLoop(engine, mesh, plain.loop.points, SIZES, plain.way, true, D.edgeCut.groove);
    expect(open.gates.passed).toBe(true);
    expect(open.floorMm2).toBeCloseTo(closed.floorMm2, 3);
    expect(open.parts[0].volumeMm3).toBeGreaterThan(0.98 * closed.parts[0].volumeMm3);
    expect(open.parts[0].volumeMm3).toBeLessThan(1.02 * closed.parts[0].volumeMm3);
  }, 60_000);

  it('finds the root of a tail whose own color runs on beyond the line, with points round all of it, and none where the color goes on over the body', () => {
    const { mesh, paint } = rooted(engine), near = neighboursOf(mesh.indices, mesh.positions.length / 3);
    const tail = findLimbs(mesh, { ...D.limbs, front: [0, -1, 0] }).find((l) => l.kind === 'tail')!, found = limbLoop(mesh, paint, tail, LIMB_LOOP, near)!;
    expect(found).not.toBeNull();
    const skin = (yes: (t: number) => boolean): number => { let a = 0; for (let t = 0; t < paint.length; t++) if (yes(t)) a += triangleArea(mesh.positions, mesh.indices, t); return a; };
    const own = skin((t) => paint[t] === TAILC);
    // The line is closed across the tail's own colour, and what of that colour lies beyond it is the root: all of it, and nothing else.
    expect(found.edge.openMm).toBeGreaterThan(THICK);
    expect(found.root).not.toBeNull();
    expect(found.rootMm2).toBeGreaterThan(0.15 * own);
    expect(found.rootMm2).toBeLessThan(D.limbEdge.rootMost * skin((t) => !!tail.triangles[t]));
    expect(found.rootMm2 + skin((t) => paint[t] === TAILC && !!found.edge.triangles[t])).toBeCloseTo(own, 3);
    found.root!.forEach((v, t) => { if (v) { expect(paint[t]).toBe(TAILC); expect(found.edge.triangles[t]).toBe(0); } });
    // Points round it: few enough to keep with a cut, and the root reaches beyond them no way but toward the line, where it is cut off.
    const foot = found.foot!;
    expect(foot.length).toBeGreaterThanOrEqual(4);
    expect(foot.length).toBeLessThanOrEqual(D.limbEdge.rootPoints + 48);
    for (const way of [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, -1]] as Vec3[]) {
      let far = -Infinity;
      found.root!.forEach((v, t) => { if (v) far = Math.max(far, dot(middle(mesh, t), way)); });
      expect(Math.max(...foot.map((q) => dot(q, way)))).toBeGreaterThan(far);
    }
    // This root lies straight behind the flat floor of the tail's plug: taking it would leave no floor for the peg, so the cut is made
    // without it, the very same as when no foot is asked for (which is how a cut kept before there was a foot is made again).
    const cutWith = (...foot: [] | [Vec3[] | null]): CurveCut => cutAlongLoop(engine, mesh, found.loop.points, SIZES, found.way, true, found.groove ? D.edgeCut.groove : null, ...foot);
    const before = cutWith(), bare = cutWith(null), cut = cutWith(foot);
    expect(before.footMm3).toBe(0);
    expect(cut.footMm3).toBe(0);
    for (const other of [bare, cut]) for (const k of [0, 1] as const) {
      expect(other.parts[k].mesh.positions).toEqual(before.parts[k].mesh.positions);
      expect(other.parts[k].mesh.indices).toEqual(before.parts[k].mesh.indices);
    }
    // The tail of the figure whose tail has the colour of its body: that colour goes on over all of the body, which is no root.
    const whole = figure(engine, 0), its = limbLoop(whole.mesh, whole.paint, findLimbs(whole.mesh, D.limbs).find((l) => l.kind === 'tail')!, LIMB_LOOP)!;
    expect(its.edge.openMm).toBeGreaterThan(0);
    expect(its.root).toBeNull();
    expect(its.foot).toBeNull();
  }, 120_000);

  it('ends the foot before skin of another color that lies inside it, when that costs little of the root, and not when it costs much', () => {
    // A round patch of another colour on the side of the root: the root's own skin goes round it, so it lies inside what the root spans.
    const { mesh, paint: plain } = rooted(engine), near = neighboursOf(mesh.indices, mesh.positions.length / 3), PATCH = 3, AT: Vec3 = [THICK, -6, 7];
    const paint = Uint8Array.from(plain, (c, t) => (c === TAILC && apart(middle(mesh, t), AT) < 2.2 ? PATCH : c));
    const patch = [...paint.keys()].filter((t) => paint[t] === PATCH), patchMm2 = patch.reduce((a, t) => a + triangleArea(mesh.positions, mesh.indices, t), 0);
    expect(patchMm2).toBeGreaterThan(8);
    const tail = findLimbs(mesh, { ...D.limbs, front: [0, -1, 0] }).find((l) => l.kind === 'tail')!;
    /** How much of the patch lies inside what the points of a foot span, mm2. */
    const within = (foot: Vec3[]): number => {
      const hull = engine.Manifold.hull(foot.map((q) => [...q] as Vec3));
      let a = 0;
      for (const t of patch) {
        const dice = engine.Manifold.cube([0.02, 0.02, 0.02], true).translate(middle(mesh, t)), both = dice.intersect(hull);
        if (both.volume() > 0) a += triangleArea(mesh.positions, mesh.indices, t);
        dice.delete();
        both.delete();
      }
      hull.delete();
      return a;
    };
    // Leaving it out would cost a strip of the root all along it, more than may be spared: the foot is as without the patch's colour.
    const kept = limbLoop(mesh, paint, tail, { ...LIMB_LOOP, rootOtherMm2: 3 }, near)!;
    expect(kept.root).not.toBeNull();
    expect(kept.root![patch[0]!]).toBe(0);
    expect(within(kept.foot!)).toBeGreaterThan(0.8 * patchMm2);
    // With more of the root to spare, the foot ends at a plane before the patch; and a patch too small to matter is let be.
    const spared = limbLoop(mesh, paint, tail, { ...LIMB_LOOP, rootOtherMm2: 3, rootSpare: 0.4 }, near)!;
    expect(spared.rootMm2).toBeCloseTo(kept.rootMm2, 6);
    expect(spared.foot!.length).toBeGreaterThanOrEqual(4);
    expect(within(spared.foot!)).toBeLessThan(0.1 * patchMm2);
    const small = limbLoop(mesh, paint, tail, { ...LIMB_LOOP, rootOtherMm2: 2 * patchMm2, rootSpare: 0.4 }, near)!;
    expect(small.foot).toEqual(kept.foot);
  }, 120_000);

  it('ends the foot along the line of color where the plane through all of its ends would run askew and leave a strip of the root', () => {
    // The body lies flat on the top of the root in front, and behind it a rim comes down over more than half of its height: the root ends at two heights.
    const M = engine.Manifold, at = (c: Vec3) => M.sphere(THICK, 32).translate(c), block = (y0: number, y1: number, z: number) => M.cube([40, y1 - y0, 60]).translate([-20, y0, z]);
    const solid = M.union([block(-30, -2, 11), block(-2, 9, 4), M.hull([at([0, -12, 7]), at([0, 10, 7])]), M.hull([at([0, 10, 7]), at([0, 52, -32])])]).refineToLength(1.2), m = solid.getMesh();
    const flat = connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }), n = flat.indices.length / 3, mesh: Model = { ...flat, source: Int32Array.from({ length: n }, (_, t) => t) };
    const paint = Uint8Array.from({ length: n }, (_, t) => { const c = middle(flat, t); return Math.max(rod(CAP, BEND, THICK)(c), rod(BEND, FAR, THICK)(c)) > -0.3 ? TAILC : c[1] > -2.01 ? SHELL : BODY; });
    const near = neighboursOf(mesh.indices, mesh.positions.length / 3), tail = findLimbs(mesh, { ...D.limbs, front: [0, -1, 0] }).find((l) => l.kind === 'tail')!;
    const askew = limbLoop(mesh, paint, tail, { ...LIMB_LOOP, rootBetter: 0 }, near)!, found = limbLoop(mesh, paint, tail, LIMB_LOOP, near)!;
    expect(found.rootMm2).toBeCloseTo(askew.rootMm2, 6);
    /** How much of the root lies outside what the points span, mm2. */
    const left = (foot: Vec3[]): number => { const hull = engine.Manifold.hull(foot.map((q) => [...q] as Vec3)); let a = 0; found.root!.forEach((v, t) => { if (!v) return; const dice = engine.Manifold.cube([0.02, 0.02, 0.02], true).translate(middle(mesh, t)), both = dice.intersect(hull); if (both.volume() === 0) a += triangleArea(mesh.positions, mesh.indices, t); dice.delete(); both.delete(); }); hull.delete(); return a; };
    expect(left(askew.foot!)).toBeGreaterThan(20);
    expect(left(found.foot!)).toBeLessThan(5);
  }, 120_000);

  describe('a piece cut along a loop with a foot', () => {
    // A block with a round post on it; the post is cut off along the line where it stands on the block. Under it a part of the block
    // is its root: a square column down through the block to its underside, where its end shows.
    const POST = 10, DEEP = 20, HALFW = 3, MIDX = 3;
    const model = (): Model => {
      const M = engine.Manifold, solid = M.union([M.cube([60, 60, DEEP], true).translate([0, 0, -DEEP / 2]), M.cylinder(20, POST, POST, 96)]).refineToLength(1.5);
      const m = solid.getMesh(), flat = connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) });
      return { ...flat, source: Int32Array.from({ length: flat.indices.length / 3 }, (_, t) => t) };
    };
    const ring: Vec3[] = Array.from({ length: 72 }, (_, i): Vec3 => [POST * Math.cos((i * Math.PI) / 36), POST * Math.sin((i * Math.PI) / 36), 0]);
    /** Points round a column under the post: from `top` down to under the block, its middle moved by `lean` at the bottom. */
    const column = (half: number, top: number, lean = 0, x = MIDX): Vec3[] => [-1, 1].flatMap((i) => [-1, 1].flatMap((j): Vec3[] => [[x + i * half, j * half, top], [x + lean + i * half, j * half, -DEEP - 0.3]]));
    const cutWith = (mesh: Model, foot: Vec3[] | null, stop: { normal: Vec3; point: Vec3 } | null = null): CurveCut => cutAlongLoop(engine, mesh, ring, SIZES, [0, 0, 1], true, null, foot, stop);
    /** Skin of the underside of the block within the column's end, mm2. */
    const under = (part: Model, mesh: Model): number => {
      let a = 0;
      part.source.forEach((s, t) => { if (s < 0) return; const c = middle(mesh, s); if (c[2] < -DEEP + 1e-6 && Math.abs(c[0] - MIDX) < HALFW - 0.8 && Math.abs(c[1]) < HALFW - 0.8) a += triangleArea(part.positions, part.indices, t); });
      return a;
    };

    it('takes the foot with the piece: the rest keeps none of its skin, has a pocket round it, and the flat floor still carries one peg', () => {
      const mesh = model(), bare = cutWith(mesh, null), cut = cutWith(mesh, column(HALFW, 0)), columnMm3 = 4 * HALFW * HALFW * (DEEP - bare.depthMm);
      expect(bare.footMm3).toBe(0);
      expect(under(bare.parts[1].mesh, mesh)).toBeGreaterThan(5);
      expect(under(bare.parts[0].mesh, mesh)).toBe(0);
      // The column from the floor of the plug down, and nothing more.
      expect(cut.footMm3).toBeGreaterThan(0.97 * columnMm3);
      expect(cut.footMm3).toBeLessThan(1.03 * columnMm3);
      expect(cut.parts[0].volumeMm3).toBeCloseTo(bare.parts[0].volumeMm3 + cut.footMm3, 0);
      expect(cut.gates.passed).toBe(true);
      for (const part of cut.parts) expect(checkMesh(engine, part.mesh)).toMatchObject({ ready: true, shells: 1 });
      // Its end on the underside is the piece's now.
      expect(under(cut.parts[1].mesh, mesh)).toBe(0);
      expect(under(cut.parts[0].mesh, mesh)).toBeCloseTo(under(bare.parts[1].mesh, mesh), 0);
      // The pocket: wider than the foot all round by the foot's gap, which is more than pegs are looked for across.
      expect(D.curveCut.footGapMm).toBeGreaterThan(Math.max(D.curveCut.gapMm, D.curveCut.endGapMm) + 0.05);
      const wide = 2 * (HALFW + D.curveCut.footGapMm), pocketMm3 = bare.parts[1].volumeMm3 - cut.parts[1].volumeMm3;
      expect(pocketMm3).toBeGreaterThan(0.95 * wide * wide * (DEEP - bare.depthMm - D.curveCut.endGapMm));
      expect(pocketMm3).toBeLessThan(1.25 * wide * wide * (DEEP - bare.depthMm - D.curveCut.endGapMm));
      // The plug is as it was, and its floor, less where the foot goes down through it, carries the one peg across the end gap. The
      // floor that is told is what is left of it: without the column's 6 x 6 mm.
      expect(cut.floorMm2).toBeGreaterThan(bare.floorMm2 - 4 * HALFW * HALFW - 1);
      expect(cut.floorMm2).toBeLessThan(bare.floorMm2 - 4 * HALFW * HALFW + 1);
      expect(cut.floorGapMm).toBe(0.4);
      expect(cut.seamOffMm).toBeCloseTo(bare.seamOffMm, 6);
      const { joints } = pegParts(engine, cut.parts.map((q) => q.mesh), D.pegs, [], { layout: 4 });
      for (const post of [onePost(pegParts(engine, cut.parts.map((q) => q.mesh), D.pegs, [], { layout: 12 }), 0.4), oneLoose(pegParts(engine, cut.parts.map((q) => q.mesh), D.pegs), 0.4)]) {
        expect(Math.abs(post.way[2])).toBeGreaterThan(0.999);
        expect(Math.max(Math.abs(post.at[0] - MIDX), Math.abs(post.at[1]))).toBeGreaterThan(HALFW + post.widthMm / 2);
      }
      expect(joints).toHaveLength(1);
      expect(joints[0]!.why).toBeNull();
      expect(joints[0]!.pegs).toHaveLength(1);
      expect(joints[0]!.pegs[0]!.apartMm).toBeCloseTo(0.4, 3);
      expect(Math.abs(joints[0]!.pegs[0]!.way[2])).toBeGreaterThan(0.999);
      // The peg stands beside the foot, not in it.
      const at = joints[0]!.pegs[0]!.at, w = joints[0]!.pegs[0]!.widthMm / 2;
      expect(Math.max(Math.abs(at[0] - MIDX), Math.abs(at[1]))).toBeGreaterThan(HALFW + w);
    }, 60_000);

    it('ends the pocket at the plane it is told to stop at, and the foot is whole all the same', () => {
      const mesh = model(), free = cutWith(mesh, column(HALFW, 0)), stopped = cutWith(mesh, column(HALFW, 0), { normal: [0, 0, 1], point: [0, 0, -DEEP / 2] });
      expect(stopped.footMm3).toBeCloseTo(free.footMm3, 3);
      expect(stopped.parts[0].volumeMm3).toBeCloseTo(free.parts[0].volumeMm3, 3);
      // Below the plane the rest lies against the foot; above it, it has the pocket.
      const ringMm2 = (2 * (HALFW + D.curveCut.footGapMm)) ** 2 - (2 * HALFW) ** 2, more = stopped.parts[1].volumeMm3 - free.parts[1].volumeMm3;
      expect(more).toBeGreaterThan(0.8 * ringMm2 * (DEEP / 2));
      expect(more).toBeLessThan(1.3 * ringMm2 * (DEEP / 2));
      for (const part of stopped.parts) expect(checkMesh(engine, part.mesh)).toMatchObject({ ready: true, shells: 1 });
    }, 60_000);

    it('is cut without the foot, as if none was asked for, when the foot would take the floor, would not come free, or is no part of it', () => {
      const mesh = model(), bare = cutWith(mesh, null);
      const none: [string, Vec3[]][] = [
        ['all of the floor', column(POST + 2, 0, 0, 0)],
        ['leans away under the block, and would catch', column(HALFW, 0, 14)],
        ['beside the post, joined to nothing of it', column(HALFW, 0, 0, 22)],
        ['too few points', column(HALFW, 0).slice(0, 3)],
      ];
      for (const [why, foot] of none) {
        const cut = cutWith(mesh, foot);
        expect(cut.footMm3, why).toBe(0);
        for (const k of [0, 1] as const) { expect(cut.parts[k].mesh.positions, why).toEqual(bare.parts[k].mesh.positions); expect(cut.parts[k].mesh.indices, why).toEqual(bare.parts[k].mesh.indices); }
      }
    }, 90_000);

    /** Points round a root beside the post: a box in the block from `x0` to `x1`, up through its top face, so it leaves the plug through its wall. */
    const beside = (x0: number, x1: number, half: number, low: number): Vec3[] => [x0, x1].flatMap((x) => [-half, half].flatMap((y) => [low, 0.3].map((z): Vec3 => [x, y, z])));
    const solidOf = (m: TriMesh) => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }));

    it('stands the peg along the way the piece comes off when the foot leaves the plug through its wall, and the piece slides out along its peg', () => {
      const mesh = model();
      for (const foot of [beside(5, 16, 3, -9), beside(4, 20, 6, -10)]) {
        const cut = cutWith(mesh, foot);
        expect(cut.footMm3).toBeGreaterThan(300);
        // Where the foot goes out, the ring of slanted walls round the floor is open: the face as a whole leans. The peg does not.
        expect(Math.abs(dot(onePost(pegParts(engine, cut.parts.map((q) => q.mesh), D.pegs, [], { layout: 12 })).way, cut.plane.normal))).toBeGreaterThan(1 - 1e-9);
        expect(Math.abs(dot(oneLoose(pegParts(engine, cut.parts.map((q) => q.mesh), D.pegs)).way, cut.plane.normal))).toBeGreaterThan(1 - 1e-9);
        const made = pegParts(engine, cut.parts.map((q) => q.mesh), D.pegs, [], { layout: 4 }), joint = made.joints[0]!;
        expect(made.joints).toHaveLength(1);
        expect(joint.why).toBeNull();
        expect(joint.pegs).toHaveLength(1);
        const peg = joint.pegs[0]!, way: Vec3 = peg.way[2] < 0 ? [-peg.way[0], -peg.way[1], -peg.way[2]] : peg.way;
        expect(dot(way, cut.plane.normal)).toBeGreaterThan(1 - 1e-9);
        // Given the other way round, the same joint: it is seen from the smaller part (one figure's tail had 8 mm one way and 6 to 7 the other).
        const meshes = cut.parts.map((q) => q.mesh), [one] = pegParts(engine, meshes, D.pegs, [], { layout: 4 }).joints, [turnedRound] = pegParts(engine, [...meshes].reverse(), D.pegs, [], { layout: 4 }).joints;
        expect(turnedRound).toEqual({ ...one!, parts: [1 - one!.parts[0], 1 - one!.parts[1]] });
        // A model kept with peg layout 2 keeps the peg it had, which leans.
        const kept = pegParts(engine, cut.parts.map((q) => q.mesh), D.pegs, [], { layout: 2 }).joints[0]!.pegs[0]!;
        expect(Math.abs(dot(kept.way, cut.plane.normal))).toBeLessThan(1 - 1e-4);
        expect(peg.apartMm).toBeCloseTo(0.4, 3);
        // Put together and taken apart: the piece with its peg in it, moved out along the peg in small steps, goes into nothing of
        // the rest with its hole and its pocket. (Moved sideways instead, it does.)
        const piece = solidOf(made.parts[0]!), stick = solidOf(pegMesh(engine, peg, D.pegs)), mover = engine.Manifold.union([piece, stick]), rest = solidOf(made.parts[1]!);
        try {
          let most = 0;
          for (let step = 0; step <= 120; step++) {
            const moved = mover.translate(way.map((w) => w * 0.25 * step) as Vec3), both = moved.intersect(rest);
            most = Math.max(most, both.volume());
            moved.delete();
            both.delete();
          }
          expect(most).toBeLessThan(1e-3);
          const aside = mover.translate([0.5, 0, 0]), caught = aside.intersect(rest);
          expect(caught.volume()).toBeGreaterThan(1);
          aside.delete();
          caught.delete();
        } finally {
          for (const q of [piece, stick, mover, rest]) q.delete();
        }
      }
    }, 120_000);

    it('leaves the pegs of a joint without a foot as they were before a foot was looked for', () => {
      // What the pegs code of before the pocket of a foot gave for this cut (2026-12-21, commit f00b5623), to the last digit kept.
      const cut = cutWith(model(), null), parts = cut.parts.map((q) => q.mesh);
      const [joint] = pegParts(engine, parts, D.pegs, [], { layout: 4 }).joints, peg = joint!.pegs[0]!, near = (got: readonly number[], want: readonly number[]): void => got.forEach((v, k) => expect(v).toBeCloseTo(want[k]!, 4));
      expect(joint!.why).toBeNull();
      expect(joint!.pegs).toHaveLength(1);
      expect(joint!.areaMm2).toBeCloseTo(352.696362, 3);
      near(joint!.centre, [-0.062992, -0.08783, -0.842428]);
      near(peg.at, [0.15691, 0.015162, -1.2]);
      near(peg.way, [0, 0, -1]);
      near(peg.side, [0.99832, -0.057944, 0]);
      expect([peg.widthMm, peg.lengthMm, peg.apartMm]).toEqual([11, 16.9, 0.4]);
      // The floor it stands square to (layout 3) is level, so layout 2 gives the same but for rounding.
      const [second] = pegParts(engine, parts, D.pegs, [], { layout: 2 }).joints, was = second!.pegs[0]!;
      near(was.at, peg.at);
      near(was.way, peg.way);
      near(was.side, peg.side);
      expect([was.widthMm, was.lengthMm]).toEqual([peg.widthMm, peg.lengthMm]);
      // Pegs laid out the way of before layout 2 look across no room, and so for no pocket: no room for one here, as it was.
      const [older] = pegParts(engine, parts, D.pegs, [], { layout: 1 }).joints;
      expect(older!.areaMm2).toBeCloseTo(36.628998, 3);
      expect(older!.why).toBe('no-room');
    }, 60_000);
  });

  it('ends a foot at a plane: the points on the side asked for, and those where it goes through the plane', () => {
    const cube: Vec3[] = [-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [-1, 1].map((k): Vec3 => [i, j, k])));
    // All of it on the side asked for: as it was.
    expect(footAbove(cube, [0, 0, 1], -2)).toEqual(cube);
    const half = footAbove(cube, [0, 0, 1], 0)!;
    expect(half.every((q) => q[2] >= -1e-9)).toBe(true);
    expect(half.filter((q) => q[2] === 1)).toHaveLength(4);
    // The corners of the square it is cut off at.
    for (const corner of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) expect(half.some((q) => Math.abs(q[2]) < 1e-9 && Math.abs(q[0] - corner[0]!) < 1e-9 && Math.abs(q[1] - corner[1]!) < 1e-9)).toBe(true);
    expect(footAbove(cube, [0, 0, 1], 2)).toBeNull();
  });

  let base: ReturnType<typeof tailOff> | null = null;
  // Facing -y, +x, +y, and askew: the front found from the shape each time, as the plan finds it without eyes.
  it.each([[90], [180], [33]])('is found and cut the same on the figure turned by %i degrees', (deg) => {
    base ??= (() => { const straight = figure(engine, 0); return tailOff(engine, straight.mesh, straight.paint); })();
    const { mesh, paint } = figure(engine, deg), { tail, found, cut } = tailOff(engine, mesh, paint);
    expect(apart(tail.tip, turned(base.tail.tip, deg))).toBeLessThan(3);
    expect(dot(found.way, turned(base.found.way, deg))).toBeGreaterThan(0.98);
    expect(found.groove).toBe(base.found.groove);
    expect(found.loop.lengthMm).toBeGreaterThan(0.85 * base.found.loop.lengthMm);
    expect(found.loop.lengthMm).toBeLessThan(1.15 * base.found.loop.lengthMm);
    expect(cut.gates.passed).toBe(true);
    expect(cut.parts[0].volumeMm3).toBeGreaterThan(0.95 * base.cut.parts[0].volumeMm3);
    expect(cut.parts[0].volumeMm3).toBeLessThan(1.05 * base.cut.parts[0].volumeMm3);
    expect(cut.floorMm2).toBeGreaterThan(0.8 * base.cut.floorMm2);
    expect(cut.floorMm2).toBeLessThan(1.2 * base.cut.floorMm2);
    expect(cut.floorGapMm).toBe(0.4);
    expect(cut.seamOffMm).toBeLessThan(D.curveCut.nearMm);
    const { joints } = pegParts(engine, cut.parts.map((p) => p.mesh), D.pegs, [], { layout: 4 });
    onePost(pegParts(engine, cut.parts.map((p) => p.mesh), D.pegs, [], { layout: 12 }), 0.4);
    oneLoose(pegParts(engine, cut.parts.map((p) => p.mesh), D.pegs), 0.4);
    expect(joints).toHaveLength(1);
    expect(joints[0]!.pegs).toHaveLength(1);
  }, 60_000);

  it('is lit up with its root under the rim by one click, and comes off whole along its edge', () => {
    const { mesh, paint } = rooted(engine), near = neighboursOf(mesh.indices, mesh.positions.length / 3), tail = findLimbs(mesh, { ...D.limbs, front: [0, -1, 0] }).find((l) => l.kind === 'tail')!;
    const edge = limbAtColour(mesh, paint, tail, { ...D.limbEdge, outlineMm: D.partPlan.outlineMm, leastColourShare: D.limbEdge.tailColourShare }, near)!, on = wholeTail(mesh, paint, tail, { ...D.limbEdge, outlineMm: D.partPlan.outlineMm }, near)!;
    const area = (yes: (t: number) => boolean): number => { let a = 0; for (let t = 0; t < paint.length; t++) if (yes(t)) a += triangleArea(mesh.positions, mesh.indices, t); return a; };
    // The root was left on the shell before: skin of the tail's colour, joined to it.
    expect(area((t) => !!on[t] && !edge.triangles[t])).toBeGreaterThan(20);
    for (let t = 0; t < paint.length; t++) if (on[t]) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !on[o] && edge.triangles[t] === 0) expect(paint[o]).not.toBe(paint[t]); }
    const { parts } = cutObject(engine, mesh, on), piece = parts.filter((p) => p.chosen);
    expect(piece).toHaveLength(1);
    for (const p of parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
  }, 90_000);
  it('is left as it was where its color goes on over the body', () => {
    const { mesh, paint } = figure(engine, 0), near = neighboursOf(mesh.indices, mesh.positions.length / 3), tail = findLimbs(mesh, D.limbs).find((l) => l.kind === 'tail')!, sizes = { ...D.limbEdge, outlineMm: D.partPlan.outlineMm };
    expect(wholeTail(mesh, paint, tail, sizes, near)).toEqual(limbAtColour(mesh, paint, tail, { ...sizes, leastColourShare: sizes.tailColourShare }, near)!.triangles);
  }, 60_000);
});
