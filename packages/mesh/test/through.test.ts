/** Where a surface passes through itself (CX-62): repaired, or left exactly as it is. Checked against rays through the model as it was. */
import { splitterDefaults } from '@charm-studio/defaults';
import { beforeAll, describe, expect, it } from 'vitest';
import { checkMesh, connect, loadEngine, lookOver, makeReady, mendThrough, passesThrough, volume, type Engine, type ReadySizes, type Through, type TriMesh, type Vec3 } from '../src/index';
import { crossings } from '../src/crossings';
import { alongLine, Grid, lookAt, turn } from '../src/exact';
import { divideFlat } from '../src/flatDivide';
import { roundingOf } from '../src/bodies';
import { TriTree } from '../src/tree';
import { box, invert, join, ring, sphere } from './shapes';
import { anyModel, curled, dentedEar, dice, fingerThroughLeg, foldedSheet } from './throughShapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Local = TriMesh & { source: Int32Array };
const { ready: D, enhance, colourLines, lighten, filaments } = splitterDefaults;
const SIZES: ReadySizes = { ...D, enhance, colourLines, mostColours: filaments.most, simplify: lighten };
const mended = (m: Local): Through | null => mendThrough(engine, m, D.through, checkMesh(engine, m));

/** Along slanted lines through the model: how much of each lies in one layer of material or more. It asks only for crossings, so it does not depend on what is tested. */
function depths(m: TriMesh, like: TriMesh, k = 16): number[] {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], tree = new TriTree(m.positions, m.indices), d = [0.23, 0.31, 0.92], out: number[] = [];
  like.positions.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3]!, v); hi[i % 3] = Math.max(hi[i % 3]!, v); });
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
    const o = [lo[0]! - 20 + ((i + 0.37) * (hi[0]! - lo[0]! + 20)) / k, lo[1]! - 20 + ((j + 0.61) * (hi[1]! - lo[1]! + 20)) / k, lo[2]! - 3], met: [number, number][] = [];
    tree.ray(o, d, (_, far, side) => met.push([far, -side]));
    let layers = 0, deep = 0, last = 0;
    for (const [far, more] of met.sort((a, b) => a[0] - b[0])) { if (layers >= 1) deep += far - last; layers += more; last = far; }
    expect(layers).toBe(0);
    out.push(deep);
  }
  return out;
}
/** Closed, sound, nothing left that passes through itself, and material exactly where it was. */
function right(was: Local, now: Local, withinMm = 0.1): void {
  const h = checkMesh(engine, now);
  expect(h.ready).toBe(true);
  expect(h.issues).toEqual([]);
  expect(crossings(now.positions, now.indices).filter((c) => c.depthMm > 4 * roundingOf(now.positions))).toEqual([]);
  const a = depths(was, was), b = depths(now, was);
  expect(Math.max(...a.map((v, i) => Math.abs(v - b[i]!)))).toBeLessThan(withinMm);
}
const corners = (m: Local, t: number): string => [0, 1, 2].map((k) => [...m.positions.subarray(3 * m.indices[3 * t + k]!, 3 * m.indices[3 * t + k]! + 3)].join()).sort().join(' ');
/** Every triangle that was not cut or taken out is there to the digit, and each piece looks like the triangle it lies on. */
function sameElsewhere(was: Local, now: Local): number {
  const before = new Map(Array.from({ length: was.source.length }, (_, t) => [was.source[t]!, corners(was, t)]));
  let same = 0;
  for (let t = 0; t < now.source.length; t++) { expect(before.has(now.source[t]!)).toBe(true); if (before.get(now.source[t]!) === corners(now, t)) same++; }
  return same;
}

const solidVolume = (...list: TriMesh[]): number => engine.Manifold.union(list.map((m) => new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: Float64Array.from(m.positions), triVerts: m.indices })))).volume();

describe('a surface that passes through itself', () => {
  it('two balls in one file become one, and all that was not met stays to the digit', () => {
    const a = sphere(10, 40), b = sphere(8, 40, [9, 3, 2]), m = connect(join(a, b)), r = mended(m)!;
    expect(r).toMatchObject({ places: 0, joined: 1, left: 0 });
    expect(r.health.shells).toBe(1);
    expect(volume(r.mesh!)).toBeCloseTo(solidVolume(a, b), 1);
    right(m, r.mesh!);
    expect(sameElsewhere(m, r.mesh!)).toBeGreaterThan(0.9 * r.mesh!.source.length);
  });
  it('a finger through its own leg: the library leaves a hole there, this does not', () => {
    const m = connect(fingerThroughLeg()), r = mended(m)!, own = new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: Float64Array.from(m.positions), triVerts: m.indices })), twice = own.volume() - volume(r.mesh!);
    expect(r).toMatchObject({ places: 1, joined: 0, left: 0 });
    // The finger is 2 mm in radius and the leg 12 mm thick: so much was there twice.
    expect(twice).toBeGreaterThan(140);
    expect(twice).toBeLessThan(150);
    // Each with itself: it stays doubled in the one way and is taken out twice in the other.
    expect(engine.Manifold.union(own.decompose()).volume()).toBeCloseTo(own.volume(), 2);
    expect(engine.Manifold.union(own, own).volume()).toBeCloseTo(own.volume() - 2 * twice, 1);
    right(m, r.mesh!);
    sameElsewhere(m, r.mesh!);
  });
  it('a ring through a ring, and a sheet bent through itself', () => {
    const rings = connect(join(ring(20, 5, 96, 48), ring(14, 4, 96, 48, 18))), r = mended(rings)!;
    expect(r).toMatchObject({ joined: 1, left: 0 });
    right(rings, r.mesh!);
    const sheet = connect(foldedSheet()), s = mended(sheet)!;
    expect(s).toMatchObject({ places: 1, joined: 0, left: 0 });
    right(sheet, s.mesh!);
  });
  it.each([1, -1] as const)('a curl of the skin goes, way %i, and nothing gets a hole', (way) => {
    const m = connect(curled(way)), r = mended(m)!;
    expect(r).toMatchObject({ places: 1, left: 0 });
    right(m, r.mesh!);
    // A closed surface without a way through it: corners less half the triangles is 2.
    expect(new Set(r.mesh!.indices).size - r.mesh!.source.length / 2).toBe(2);
    // Two times the same: the very same.
    expect(mended(m)!.mesh).toEqual(r.mesh);
    expect(passesThrough(r.health)).toBe(false);
  });
  it('keeps a hollow that is meant, also where something goes through its wall', () => {
    const outer = sphere(20, 60), hollow = invert(sphere(16, 60)), ball = sphere(6, 40, [19, 0, 3]), m = connect(join(outer, hollow, ball)), r = mended(m)!;
    expect(r).toMatchObject({ joined: 1, left: 0 });
    expect(r.health.shells).toBe(2);
    right(m, r.mesh!);
    expect(volume(r.mesh!)).toBeLessThan(0.7 * volume(outer));
    // Alone there is nothing to do.
    expect(mended(connect(join(outer, hollow)))).toBeNull();
  });
  it('leaves parts that only touch, also beside a place that is repaired', () => {
    expect(mended(connect(join(box(10, 10, 10), box(10, 10, 10, 10, 2, 3))))).toBeNull();
    const m = connect(join(box(10, 10, 10), box(6, 6, 6, 10, 2, 2), sphere(4, 20, [0, 5, 5]))), r = mended(m)!;
    expect(r).toMatchObject({ joined: 1, left: 0 });
    expect(r.health.shells).toBe(2);
    // The box that touches is there with all of its triangles.
    const now = new Set(Array.from({ length: r.mesh!.source.length }, (_, t) => corners(r.mesh!, t)));
    for (let t = 12; t < 24; t++) expect(now.has(corners(m, t))).toBe(true);
  });
  it('joins boxes whose faces lie in one plane', () => {
    for (const [boxes, mm3] of [[[box(10, 10, 10), box(10, 10, 10, 5, 0, 0)], 1500], [[box(30, 10, 10), box(6, 30, 10, 12, -10, 0)], 4200], [[box(10, 10, 10), box(10, 10, 10, 5, 0, 0), box(10, 10, 10, 2, 5, 0)], 2000]] as const) {
      const r = mended(connect(join(...boxes)))!;
      expect(r).toMatchObject({ joined: boxes.length - 1, left: 0 });
      expect(volume(r.mesh!)).toBeCloseTo(mm3, 1);
      expect(r.health).toMatchObject({ ready: true, shells: 1, issues: [] });
    }
  });
  it('leaves a thin wall whose two sides went through each other, and says so', () => {
    const ear = connect(dentedEar(5)), r = mended(ear)!;
    expect(r).toMatchObject({ mesh: null, places: 0, left: 1 });
    expect(r.leftAt.length).toBeGreaterThan(0);
    // Beside one that can be repaired: that one is, and the ear stays to the digit.
    const m = connect(join(dentedEar(5), sphere(6, 24, [40, 0, 0]), sphere(5, 24, [46, 1, 1]))), two = mended(m)!, now = new Set(Array.from({ length: two.mesh!.source.length }, (_, t) => corners(two.mesh!, t)));
    expect(two).toMatchObject({ joined: 1, left: 1 });
    expect(two.health.ready).toBe(true);
    for (let t = 0; t < ear.source.length; t++) if (!now.has(corners(m, t))) throw new Error(`triangle ${t} of the ear changed`);
  });
  it('has nothing to do on a good model, a thin sheet, or one with holes', () => {
    for (const m of [sphere(20, 40), box(40, 40, 0.4), ring()]) expect(mended(connect(m))).toBeNull();
    expect(passesThrough(checkMesh(engine, connect({ ...sphere(20, 40), indices: sphere(20, 40).indices.slice(3) })))).toBe(false);
  });
  it('100 random models come out closed, with the same material and no crossing left', () => {
    let done = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const m = connect(anyModel(seed)), h = checkMesh(engine, m);
      if (!passesThrough(h)) continue;
      const r = mendThrough(engine, m, D.through, h)!;
      expect(r, `model ${seed}`).not.toBeNull();
      if (!r.mesh || r.left) { expect(r.left).toBeGreaterThan(0); continue; }
      right(m, r.mesh);
      done++;
    }
    expect(done).toBeGreaterThan(85);
  }, 300_000);
});

describe('in the step that makes a model ready', () => {
  it('is one of its jobs, only where needed, and is made again the same', () => {
    const m = connect(fingerThroughLeg()), l = lookOver(engine, m, null, SIZES);
    expect(l).toMatchObject({ sound: true, through: { places: 1, joined: 0, left: 0 } });
    expect(l.places.through!.length).toBeGreaterThan(3);
    const stages: string[] = [], r = makeReady(engine, m, null, ['repair', 'through'], SIZES, { onStage: (j, _, s) => stages.push(`${j} ${s ?? ''}`.trim()) });
    expect(stages).toEqual(['through', 'through looking', 'through cutting', 'through checking']);
    expect(r.done).toEqual({ through: { places: 1, joined: 0, left: 0 } });
    expect(lookOver(engine, r.mesh!, null, SIZES).through).toBeUndefined();
    expect(makeReady(engine, m, null, ['repair', 'through'], SIZES, { again: r.done }).mesh).toEqual(r.mesh);
  });
  it('comes after holes are filled, and joins bodies in place of the library', () => {
    const ball = sphere(10, 40), m = connect(join({ ...ball, indices: ball.indices.slice(0, -3) }, sphere(8, 40, [9, 3, 2]))), r = makeReady(engine, m, null, ['repair', 'through'], SIZES);
    expect(r.done).toEqual({ repair: { holes: 1, doubled: 0, turned: 0, joined: 0 }, through: { places: 0, joined: 1, left: 0 } });
    expect(r.health).toMatchObject({ ready: true, shells: 1, issues: [] });
    expect(makeReady(engine, m, null, ['repair', 'through'], SIZES, { again: r.done }).mesh).toEqual(r.mesh);
  });
  it('a step from before comes out as it did: without the job, bodies are joined by the library and the surface stays', () => {
    const { through: _, ...before } = SIZES, m = connect(join(box(10, 10, 10), box(10, 10, 10, 5, 3, 2))), old = makeReady(engine, m, null, ['repair', 'smooth'], before, { again: { repair: { holes: 0, doubled: 0, turned: 0, joined: 1 } } });
    expect(old.done).toEqual({ repair: { holes: 0, doubled: 0, turned: 0, joined: 1 } });
    expect(makeReady(engine, m, null, ['repair'], SIZES).mesh).toEqual(old.mesh);
    expect(makeReady(engine, connect(fingerThroughLeg()), null, ['repair', 'smooth'], before).done.through).toBeUndefined();
  });
  it('says when a place stays as it is', () => {
    const ear = connect(dentedEar(5)), l = lookOver(engine, ear, null, SIZES);
    expect(l).toMatchObject({ sound: true, stays: 1 });
    expect(l.through).toBeUndefined();
    expect(makeReady(engine, ear, null, ['through'], SIZES)).toMatchObject({ mesh: null, done: { left: ['through'] } });
  });
});

describe('the questions it asks', () => {
  it('sides and meeting points are told exactly', () => {
    const roll = dice(3), p = Float32Array.from({ length: 300 }, () => 60 * (roll() - 0.5)), g = new Grid(p, 1);
    for (let i = 0; i < 90; i++) {
      const s = g.side(i, i + 1, i + 2, i + 3);
      // Two corners changed places: the other side. Three moved on: the same.
      expect(g.side(i + 1, i, i + 2, i + 3)).toBe(-s);
      expect(g.side(i + 1, i + 2, i, i + 3)).toBe(s);
      expect(Math.sign(Number(g.six(i, i + 1, i + 2, i + 3)))).toBe(s);
      const { point, along } = g.through(i + 3, i + 4, i, i + 1, i + 2);
      expect(g.sideOf(i, i + 1, i + 2, point)).toBe(0);
      if (g.side(i, i + 1, i + 2, i + 3) !== g.side(i, i + 1, i + 2, i + 4)) { expect(along).toBeGreaterThan(0); expect(along).toBeLessThan(1); }
    }
    const three = [[0, 1, 2], [3, 4, 5], [6, 7, 8]] as const, at = g.meet(three);
    for (const [a, b, c] of three) expect(g.sideOf(a, b, c, at)).toBe(0);
  });
  it('a triangle is divided along its lines without a gap', () => {
    const g = new Grid(Float32Array.from([0, 0, 0, 30, 4, 2, 5, 28, -6]), 7), look = lookAt(g, 0, 1, 2), c = [0, 1, 2].map((v) => g.corner(v)), mix = (w: readonly number[]) => {
      const b = w.map((v) => BigInt(Math.round(v * 1e6))), sum = b[0]! + b[1]! + b[2]!, of = (k: 'x' | 'y' | 'z'): bigint => c.reduce((s, q, i) => s + q[k] * b[i]!, 0n), q = { x: of('x'), y: of('y'), z: of('z'), w: sum };
      return { ...q, near: [q.x, q.y, q.z].map((v) => Number((v << 20n) / sum) / 2 ** 20) as Vec3 };
    };
    // A ring of lines inside, and a line across a corner.
    const n = 24, points = [...c, ...Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n, u = 0.3 + 0.1 * Math.cos(a), v = 0.3 + 0.1 * Math.sin(a); return mix([1 - u - v, u, v]); }), mix([0.1, 0.9, 0]), mix([0, 0.8, 0.2])], lines = [...Array.from({ length: n }, (_, i): [number, number] => [3 + i, 3 + ((i + 1) % n)]), [n + 3, n + 4] as [number, number]];
    const made = divideFlat({ look, points, sides: [[n + 3], [n + 4], []], inside: Array.from({ length: n }, (_, i) => 3 + i), lines }), sides = new Set(made.flatMap(([a, b, d]) => [[a, b], [b, d], [d, a]].map((q) => q.sort((e, f) => e - f).join())));
    expect(made).toHaveLength(2 * n + 1 + 2);
    for (const l of lines) expect(sides.has([...l].sort((a, b) => a - b).join())).toBe(true);
    for (const [a, b, d] of made) expect(turn(look, points[a]!, points[b]!, points[d]!)).toBe(1);
    const row = [mix([0.2, 0.8, 0]), mix([0.7, 0.3, 0]), mix([0.5, 0.5, 0])];
    expect(alongLine([0, 1, 2], (i) => row[i]!, c[0]!, c[1]!)).toEqual([1, 2, 0]);
  });
});
