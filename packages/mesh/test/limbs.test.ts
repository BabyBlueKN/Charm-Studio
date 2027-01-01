import { beforeAll, describe, expect, it } from 'vitest';
import { connect, findLimbs, LIMB_SIZES, loadEngine, sideOf, type Engine, type Limb, type TriMesh, type Vec3 } from '../src/index';
import { FIGURES, makeFigure } from './figures';
import { sphere } from './shapes';

/** Distance fields, more than 0 inside. */
type Field = (p: Vec3) => number;
const ball = (c: Vec3, r: number): Field => (p) => r - Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
const egg = (c: Vec3, r: Vec3): Field => (p) => (1 - Math.hypot((p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2])) * Math.min(...r);
const rod = (a: Vec3, b: Vec3, r: number): Field => (p) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const t = Math.max(0, Math.min(1, (q[0]! * d[0]! + q[1]! * d[1]! + q[2]! * d[2]!) / (d[0]! * d[0]! + d[1]! * d[1]! + d[2]! * d[2]!)));
  return r - Math.hypot(q[0]! - t * d[0]!, q[1]! - t * d[1]!, q[2]! - t * d[2]!);
};
/** Joined: with `blend` (mm) they run into each other without any crease, as a thigh into a body. */
const joined = (blend: number, ...fields: Field[]): Field => (p) => fields.map((f) => f(p)).reduce((a, b) => {
  const h = blend ? Math.max(blend - Math.abs(a - b), 0) / blend : 0;
  return Math.max(a, b) + (h * h * blend) / 4;
});

const SHOULDER: Vec3 = [20, 0, 60], HAND: Vec3 = [50, 0, 50], HIP: Vec3 = [11, 0, 24], ANKLE: Vec3 = [13, 0, 6], TOE: Vec3 = [13, -13, 4], RUMP: Vec3 = [0, 15, 26], TAIL: Vec3 = [0, 50, 12];
const mirror = (p: Vec3): Vec3 => [-p[0], p[1], p[2]];

/** A figure of about 110 mm that faces -y: body, head, two arms with hands, two legs with feet, a tail. */
function figure(engine: Engine, blend: number, edge = 1.2, ears = false): TriMesh {
  const field = joined(
    blend,
    egg([0, 0, 45], [22, 18, 28]),
    ball([0, 0, 88], 20),
    ...[SHOULDER, mirror(SHOULDER)].map((s, i) => joined(blend / 2, rod(s, i ? mirror(HAND) : HAND, 5), ball(i ? mirror(HAND) : HAND, 7.5))),
    ...[HIP, mirror(HIP)].map((h, i) => joined(blend / 2, rod(h, i ? mirror(ANKLE) : ANKLE, 7), rod(i ? mirror(ANKLE) : ANKLE, i ? mirror(TOE) : TOE, 5.5))),
    rod(RUMP, TAIL, 5),
    ...(ears ? [rod([10, 0, 104], [17, 0, 124], 4), rod([-10, 0, 104], [-17, 0, 124], 4)] : []),
  );
  const solid = engine.Manifold.levelSet(field, { min: [-62, -24, -6], max: [62, 60, 132] }, edge);
  try {
    const m = solid.getMesh();
    return connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) });
  } finally {
    solid.delete();
  }
}

const middle = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const along = (n: Vec3, way: Vec3): number => (n[0] * way[0] + n[1] * way[1] + n[2] * way[2]) / Math.hypot(...way);

/** The edge of a limb on the skin: how many loops, how long, how far from the plane at most, and whether the limb and the rest are each one piece. */
function edgeOf({ positions: p, indices: x }: TriMesh, { triangles: on, plane }: Limb) {
  const sides = new Map<string, number[]>();
  for (let h = 0; h < x.length; h++) {
    const a = x[h]!, b = x[h - (h % 3) + ((h + 1) % 3)]!, key = a < b ? `${a},${b}` : `${b},${a}`;
    sides.set(key, [...(sides.get(key) ?? []), Math.floor(h / 3)]);
  }
  const group = Array.from(on, (_, t) => t), root = (t: number): number => (group[t] === t ? t : (group[t] = root(group[t]!)));
  const ends = new Map<number, number[]>();
  let length = 0, off = 0;
  for (const [key, [t, u]] of sides) {
    if (u === undefined) continue;
    if (on[t!] === on[u]) { group[root(t!)] = root(u); continue; }
    const [a, b] = key.split(',').map(Number) as [number, number];
    length += Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
    for (const v of [a, b]) off = Math.max(off, Math.abs((p[3 * v]! - plane.point[0]) * plane.normal[0] + (p[3 * v + 1]! - plane.point[1]) * plane.normal[1] + (p[3 * v + 2]! - plane.point[2]) * plane.normal[2]));
    ends.set(a, [...(ends.get(a) ?? []), b]);
    ends.set(b, [...(ends.get(b) ?? []), a]);
  }
  // Loops: every point of the edge has two sides of it, and walking them from any point comes back to it.
  const seen = new Set<number>();
  let loops = 0;
  for (const v of ends.keys()) {
    if (seen.has(v)) continue;
    loops++;
    for (const todo = [v]; todo.length; ) {
      const w = todo.pop()!;
      if (seen.has(w)) continue;
      seen.add(w);
      todo.push(...ends.get(w)!);
    }
  }
  return { loops, length, off, forked: [...ends.values()].filter((e) => e.length !== 2).length, pieces: new Set(Array.from(on, (_, t) => root(t))).size };
}

describe('limbs of a figure, by its shape alone', () => {
  let engine: Engine;
  beforeAll(async () => { engine = await loadEngine(); });

  it.each([['runs smoothly into the body', 8], ['meets the body in a crease', 0]])('finds arms, legs, head and tail where each %s', (_, blend) => {
    const mesh = figure(engine, blend), limbs = findLimbs(mesh);
    expect(limbs.map((l) => l.kind).sort()).toEqual(['arm', 'arm', 'head', 'leg', 'leg', 'tail']);
    for (const l of limbs) {
      expect(Math.hypot(...l.plane.normal)).toBeCloseTo(1, 6);
      expect(l.clarity).toBeGreaterThan(0.3);
      expect(l.within).toBe(-1);
    }
    const one = (kind: Limb['kind'], right?: boolean): Limb => limbs.find((l) => l.kind === kind && (right === undefined || l.tip[0] > 0 === right))!;

    // Each joint is where the limb leaves the body, and faces out along the limb: square to it, or flush with the body there.
    for (const right of [true, false]) {
      const flip = (p: Vec3): Vec3 => (right ? p : mirror(p)), arm = one('arm', right), leg = one('leg', right);
      expect(apart(arm.plane.point, flip([22, 0, 59]))).toBeLessThan(7);
      expect(along(arm.plane.normal, flip([3, 0, -1]))).toBeGreaterThan(0.6);
      expect(apart(leg.plane.point, flip([11.5, 0, 20]))).toBeLessThan(8);
      expect(along(leg.plane.normal, [0, 0, -1])).toBeGreaterThan(0.75);
      // A hand stays on its arm and a foot on its leg: a wrist or an ankle is not the joint.
      mesh.indices.forEach((_, i) => {
        if (i % 3) return;
        const c = middle(mesh, i / 3);
        if (apart(c, flip(HAND)) < 8) expect(arm.triangles[i / 3]).toBe(1);
        if (apart(c, flip(TOE)) < 6 || apart(c, flip(ANKLE)) < 7.5) expect(leg.triangles[i / 3]).toBe(1);
      });
      expect(arm.neckMm).toBeGreaterThan(2 * Math.PI * 4.5);
      expect(arm.neckMm).toBeLessThan(2 * Math.PI * 8);
    }
    const head = one('head'), tail = one('tail');
    expect(head.plane.point[2]).toBeGreaterThan(63);
    expect(head.plane.point[2]).toBeLessThan(75);
    expect(along(head.plane.normal, [0, 0, 1])).toBeGreaterThan(0.85);
    expect(apart(tail.plane.point, [0, 19, 24.5])).toBeLessThan(8);
    expect(along(tail.plane.normal, [0, 35, -14])).toBeGreaterThan(0.8);

    // No limb shares a triangle with another one.
    const times = new Uint8Array(mesh.indices.length / 3);
    for (const l of limbs) l.triangles.forEach((yes, t) => { times[t]! += yes; });
    expect(Math.max(...times)).toBe(1);
  });

  it('gives each limb one clean edge that follows the plane of its joint', () => {
    const edge = 1.2, mesh = figure(engine, 8, edge), limbs = findLimbs(mesh);
    expect(limbs).toHaveLength(6);
    for (const l of limbs) {
      const e = edgeOf(mesh, l);
      // One closed loop without forks; the limb and the rest are each one piece, so there are no holes and no loose triangles.
      expect(e.loops).toBe(1);
      expect(e.forked).toBe(0);
      expect(e.pieces).toBe(2);
      // It stays within a triangle of the plane, and is hardly longer than the cut itself: no spikes, no staircase.
      expect(e.off).toBeLessThan(0.75 * edge);
      expect(e.length / l.neckMm).toBeLessThan(1.2);
      expect(e.length / l.neckMm).toBeGreaterThan(0.95);
      // The cut face is about as round as the limb is: its area fits how far around it is.
      expect((4 * Math.PI * l.neckMm2) / l.neckMm ** 2).toBeGreaterThan(0.9);
    }
  });

  it('finds the ears on a head, and the head with them', () => {
    const limbs = findLimbs(figure(engine, 4, 1.2, true)), head = limbs.findIndex((l) => l.kind === 'head');
    expect(limbs.map((l) => l.kind).sort()).toEqual(['arm', 'arm', 'ear', 'ear', 'head', 'leg', 'leg', 'tail']);
    for (const l of limbs) expect(l.within).toBe(l.kind === 'ear' ? head : -1);
    // An ear is all on its head.
    for (const ear of limbs.filter((l) => l.kind === 'ear')) expect(ear.triangles.every((yes, t) => !yes || limbs[head]!.triangles[t] === 1)).toBe(true);
  });

  it('never takes both legs with the lower body, cut through the waist, for a leg', () => {
    const { mesh } = makeFigure(engine, FIGURES.find((f) => f.id === 'astronaut')!), kinds = (sizes = {}): string[] => findLimbs(mesh, { front: [0, -1, 0], ...sizes }).map((l) => l.kind).sort();
    expect(kinds()).toEqual(['arm', 'arm', 'head', 'tail']);
    expect(kinds({ bothLegs: { side: 1, around: 0.5, levels: 8 } })).toEqual(['arm', 'arm', 'head', 'leg', 'tail']);
  });

  it('takes one stem as thick as both legs together for a limb', () => {
    const solid = engine.Manifold.levelSet(joined(4, egg([0, 0, 62], [34, 30, 20]), rod([0, 0, 12], [0, 0, 52], 13)), { min: [-40, -36, -4], max: [40, 36, 88] }, 1.2);
    try {
      const m = solid.getMesh(), limbs = findLimbs(connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }), { front: [0, -1, 0] });
      expect(limbs.map((l) => l.kind)).toEqual(['leg']);
      // Around and on both sides it is as much as both legs: only that it stands in one place tells it.
      expect(limbs[0]!.neckMm).toBeGreaterThan(LIMB_SIZES.bothLegs.around * 83);
    } finally { solid.delete(); }
  });

  it('finds none on a ball, an egg or two balls run together', () => {
    expect(findLimbs(connect(sphere(20)))).toHaveLength(0);
    const long = sphere(1, 48);
    for (let i = 0; i < long.positions.length; i += 3) long.positions.set([30 * long.positions[i]!, 18 * long.positions[i + 1]!, 22 * long.positions[i + 2]!], i);
    expect(findLimbs(connect(long))).toHaveLength(0);
    const solid = engine.Manifold.levelSet(joined(10, ball([-12, 0, 0], 20), ball([14, 0, 0], 18)), { min: [-36, -24, -24], max: [36, 24, 24] }, 1.5);
    const m = solid.getMesh();
    solid.delete();
    expect(findLimbs(connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }))).toHaveLength(0);
  });

  it('never offers the top of a head as a limb where the head has no narrow neck (a turtle)', () => {
    // A low wide shell, a big head sunk into its front with no neck, four short legs and a tail; at several blends and sizes.
    for (const [blend, sink] of [[0, 6], [6, 6], [10, 10], [6, 2]] as const) {
      const HEAD: Vec3 = [0, -44 + sink, 26], R = 16;
      const field = joined(blend, egg([0, 0, 22], [38, 34, 18]), ball(HEAD, R), rod([0, 30, 14], [0, 46, 8], 4),
        ...([[24, -20], [-24, -20], [24, 20], [-24, 20]] as const).map(([x, y]) => rod([x, y, 12], [x * 1.25, y * 1.25, 3], 6)));
      const solid = engine.Manifold.levelSet(field, { min: [-50, -66, -4], max: [50, 56, 46] }, 1.2), m = solid.getMesh();
      solid.delete();
      const mesh = connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) });
      const limbs = findLimbs(mesh);
      for (const l of limbs) {
        // A cap: a limb whose skin is all on the upper part of the head, cut across the head above its middle.
        let inHead = 0, all = 0, top = 0;
        l.triangles.forEach((yes, t) => {
          if (!yes) return;
          const c = middle(mesh, t);
          all++;
          if (apart(c, HEAD) < R + 1.5) inHead++;
          if (apart(c, HEAD) < R + 1.5 && c[2] > HEAD[2]) top++;
        });
        const cap = inHead > 0.8 * all && top > 0.8 * all;
        expect(cap, `blend ${blend}, sink ${sink}: ${l.kind} at ${l.plane.point.map((v) => v.toFixed(1)).join(', ')} is the top of the head`).toBe(false);
        // A head, where one is found, is the whole head: its cut lies behind the middle of the head, not across its top.
        if (l.kind === 'head' || apart(l.tip, HEAD) < R) expect(l.plane.point[1]).toBeGreaterThan(HEAD[1] - 2);
      }
    }
  });

  // Turned about z by quarters: (x, y) to (-y, x) each. The figure faces -y, so turned once it faces +x, twice +y and three times -x; its left (+x) turns with it.
  const turn = (v: Vec3, quarters: number): Vec3 => {
    let [a, b] = [v[0], v[1]];
    for (let q = 0; q < quarters; q++) [a, b] = [-b, a];
    return [a + 0, b + 0, v[2]];
  };
  it.each([[0, [0, -1, 0]], [1, [1, 0, 0]], [2, [0, 1, 0]], [3, [-1, 0, 0]]] as [number, Vec3][])('names the same limbs and their sides on a figure turned %i quarters, facing %j, its front given or found', (quarters, facing) => {
    const flat = figure(engine, 8), positions = Float32Array.from(flat.positions);
    for (let i = 0; i < positions.length; i += 3) positions.set(turn([positions[i]!, positions[i + 1]!, positions[i + 2]!], quarters).slice(0, 2), i);
    const mesh: TriMesh = { ...flat, positions };
    for (const front of [facing, undefined]) {
      const limbs = findLimbs(mesh, front ? { front } : {});
      expect(limbs.map((l) => l.kind).sort()).toEqual(['arm', 'arm', 'head', 'leg', 'leg', 'tail']);
      for (const l of limbs) expect(along(l.front, facing)).toBeGreaterThan(0.99);
      // The figure's left is +x before it is turned: the hand and the foot there are on its left.
      for (const [kind, end] of [['arm', HAND], ['leg', TOE]] as const) {
        const found = limbs.filter((l) => l.kind === kind);
        expect(found.map((l) => sideOf(l.tip, l.centre, l.front)).sort()).toEqual(['Left', 'Right']);
        for (const l of found) expect(sideOf(l.tip, l.centre, l.front)).toBe(apart(l.tip, turn(end, quarters)) < apart(l.tip, turn(mirror(end), quarters)) ? 'Left' : 'Right');
      }
      const tail = limbs.find((l) => l.kind === 'tail')!, head = limbs.find((l) => l.kind === 'head')!;
      expect(apart(tail.tip, turn(TAIL, quarters))).toBeLessThan(10);
      expect(head.plane.point[2]).toBeGreaterThan(63);
    }
  });

  it('finds none when only far longer limbs are asked for', () => {
    const mesh = figure(engine, 8);
    expect(findLimbs(mesh, { leastLength: 0.5 })).toHaveLength(0);
  });
});
