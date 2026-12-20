import { beforeAll, describe, expect, it } from 'vitest';
import { connect, loadEngine, type Engine, type TriMesh, type Vec3 } from '../src/index';
import { findRough } from '../src/rough';

type Solid = InstanceType<Engine['Manifold']>;
const mesh = (solid: Solid): TriMesh => {
  const m = solid.getMesh();
  return connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) });
};
/** The same numbers on every run. */
const dice = (seed: number) => (): number => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const at = (m: TriMesh, v: number): Vec3 => [m.positions[3 * v]!, m.positions[3 * v + 1]!, m.positions[3 * v + 2]!];
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Moves the points that `where` picks in or out from the middle of the model by `from` to `to` mm, either way. */
function roughen(m: TriMesh, where: (p: Vec3) => boolean, from: number, to: number, seed = 7): TriMesh {
  const positions = m.positions.slice(), random = dice(seed);
  for (let v = 0; v < positions.length / 3; v++) {
    const p = at(m, v);
    if (!where(p)) continue;
    const by = (random() < 0.5 ? -1 : 1) * (from + (to - from) * random()), l = Math.hypot(...p);
    for (let k = 0; k < 3; k++) positions[3 * v + k] = p[k]! * (1 + by / l);
  }
  return { positions, indices: m.indices };
}
/** Triangles with their middle where `where` says. */
function inside(m: TriMesh, where: (p: Vec3) => boolean): number[] {
  const all: number[] = [];
  for (let t = 0; t < m.indices.length / 3; t++) {
    const c = [0, 1, 2].map((k) => (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3) as Vec3;
    if (where(c)) all.push(t);
  }
  return all;
}
const on = (r: number, turn: number, up: number): Vec3 => [r * Math.cos(up) * Math.cos(turn), r * Math.cos(up) * Math.sin(turn), r * Math.sin(up)];

let engine: Engine;
beforeAll(async () => {
  engine = await loadEngine();
});

describe('Rough places', () => {
  it('finds none on a smooth ball', () => {
    expect(findRough(mesh(engine.Manifold.sphere(30, 128)))).toEqual([]);
  });

  it('finds one noisy patch, where it is', () => {
    const ball = mesh(engine.Manifold.sphere(30, 128)), spot = on(30, 0.6, 0.5);
    const m = roughen(ball, (p) => apart(p, spot) < 8, 0.3, 0.6);
    const places = findRough(m);
    expect(places).toHaveLength(1);
    const patch = inside(m, (p) => apart(p, spot) < 7), found = new Set(places[0]!.triangles);
    expect(patch.filter((t) => found.has(t)).length).toBeGreaterThan(0.9 * patch.length);
    // Not much more than the patch: 8 mm across the ball, and the faces just around it.
    expect(places[0]!.areaMm2).toBeGreaterThan(150);
    expect(places[0]!.areaMm2).toBeLessThan(400);
    expect(apart(places[0]!.centre, spot)).toBeLessThan(3);
    expect(places[0]!.roughMm).toBeGreaterThan(0.2);
    expect(places[0]!.roughMm).toBeLessThan(1.2);
  });

  it('gives the triangles of the file as it came, joined or not', () => {
    const ball = mesh(engine.Manifold.sphere(30, 128)), spot = on(30, 0.6, 0.5);
    const m = roughen(ball, (p) => apart(p, spot) < 8, 0.3, 0.6);
    // Each face with points of its own, as many files have them.
    const loose = { positions: new Float32Array(3 * m.indices.length), indices: Uint32Array.from(m.indices, (_, i) => i) };
    for (let i = 0; i < m.indices.length; i++) loose.positions.set(at(m, m.indices[i]!), 3 * i);
    expect(findRough(loose).map((q) => q.triangles)).toEqual(findRough(m).map((q) => q.triangles));
  });

  it('leaves sharp edges alone: a box, a drum, a ball of few faces', () => {
    expect(findRough(mesh(engine.Manifold.cube([40, 30, 20])))).toEqual([]);
    expect(findRough(mesh(engine.Manifold.cylinder(30, 12, 12, 64)))).toEqual([]);
    expect(findRough(mesh(engine.Manifold.sphere(30, 24)))).toEqual([]);
    // A box with rounded edges and a lid line cut into it.
    const ball = engine.Manifold.sphere(3, 24);
    const rounded = engine.Manifold.hull([-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [-1, 1].map((k) => ball.translate([20 * i, 15 * j, 10 * k])))));
    const line = engine.Manifold.cube([60, 60, 0.8], true).translate([0, 0, 4]).subtract(engine.Manifold.cube([44, 34, 2], true).translate([0, 0, 4]));
    expect(findRough(mesh(rounded.subtract(line)))).toEqual([]);
  });

  it('leaves detail drawn on purpose alone: a button, a groove, a hole, letters standing out', () => {
    const ball = engine.Manifold.sphere(30, 128);
    const button = engine.Manifold.sphere(3, 32).translate(on(30, 0.3, 0.4));
    const groove = engine.Manifold.revolve(engine.CrossSection.circle(1, 24).translate([30, 0]), 96).translate([0, 0, -8]);
    const hole = engine.Manifold.cylinder(40, 2, 2, 32).rotate([0, 90, 0]).translate([0, 0, 12]);
    const letter = engine.Manifold.cube([6, 1.2, 8], true).add(engine.Manifold.cube([6, 6, 1.2], true)).rotate([90, 0, 0]).translate([0, -30, -18]);
    expect(findRough(mesh(ball.add(button).subtract(groove).subtract(hole).add(letter)))).toEqual([]);
  });

  it('puts the rougher of two patches first', () => {
    const ball = mesh(engine.Manifold.sphere(30, 128)), mild = on(30, 0.6, 0.5), strong = on(30, 3.4, -0.4);
    const m = roughen(roughen(ball, (p) => apart(p, mild) < 8, 0.15, 0.3), (p) => apart(p, strong) < 8, 0.4, 0.8, 11);
    const places = findRough(m);
    expect(places).toHaveLength(2);
    expect(apart(places[0]!.centre, strong)).toBeLessThan(3);
    expect(apart(places[1]!.centre, mild)).toBeLessThan(3);
    expect(places[0]!.roughMm).toBeGreaterThan(1.5 * places[1]!.roughMm);
  });

  it('finds a rough join between two shapes, and none where the join is clean', () => {
    // An ear on a head: a long ball leaning out of a round one.
    const head = engine.Manifold.sphere(30, 128), ear = engine.Manifold.sphere(1, 64).scale([7, 4, 22]).rotate([0, 25, 0]).translate([14, 0, 38]);
    const clean = mesh(head.add(ear));
    expect(findRough(clean)).toEqual([]);
    // The join: the points of the ear nearest the head and of the head nearest the ear.
    const earAt = (p: Vec3): number => {
      // Where the point is in the ear before it was scaled, turned and moved: 1 on its skin.
      const a = (25 * Math.PI) / 180, q = [p[0] - 14, p[1], p[2] - 38], x = q[0]! * Math.cos(a) - q[2]! * Math.sin(a), z = q[0]! * Math.sin(a) + q[2]! * Math.cos(a);
      return Math.hypot(x / 7, q[1]! / 4, z / 22);
    };
    const join = (p: Vec3): boolean => Math.abs(Math.hypot(...p) - 30) < 2.5 && Math.abs(earAt(p) - 1) < 0.3;
    const places = findRough(roughen(clean, join, 0.25, 0.5));
    expect(places).toHaveLength(1);
    const ring = inside(clean, join), found = new Set(places[0]!.triangles);
    expect(ring.length).toBeGreaterThan(100);
    expect(ring.filter((t) => found.has(t)).length).toBeGreaterThan(0.7 * ring.length);
    // On the join, not in the air in the middle of it.
    expect(join(places[0]!.centre) || Math.abs(Math.hypot(...places[0]!.centre) - 30) < 3).toBe(true);
    expect(places[0]!.areaMm2).toBeLessThan(600);
  });

  it('takes a model of 400 000 triangles in a few seconds', () => {
    const ball = mesh(engine.Manifold.sphere(30, 896)), spot = on(30, 0.6, 0.5);
    expect(ball.indices.length / 3).toBeGreaterThan(380_000);
    const m = roughen(ball, (p) => apart(p, spot) < 8, 0.3, 0.6);
    const from = performance.now(), places = findRough(m), took = performance.now() - from;
    expect(places).toHaveLength(1);
    expect(apart(places[0]!.centre, spot)).toBeLessThan(3);
    expect(took).toBeLessThan(3000);
  }, 30_000);
});
