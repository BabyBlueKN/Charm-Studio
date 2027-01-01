import { beforeAll, describe, expect, it } from 'vitest';
import { partHandsDefaults as D, poseDefaults } from '@charm-studio/defaults';
import { checkMesh, findHands, likeOf, loadEngine, partTwoHands, TriTree, type Engine, type FoundHands, type TriMesh, type TwoHands, type Vec3 } from '../src/index';
import { openArms } from '../src/openArms';
import { mirrored, partHands, type PartedHands } from '../src/partHands';
import { plus } from '../src/vectors';
import { claspedFigure, CLICKS, type Clasped } from './claspedFigure';

/** Coarser than the app makes it, so that it is quick. */
const SIZES = { ...D.sizes, cell: 0.05, step: 0.08 };
let engine: Engine, figure: Clasped, gloves: Clasped;
const treeOf = (m: TriMesh): TriTree => new TriTree(m.positions as Float32Array, m.indices as Uint32Array), corner = (m: TriMesh, v: number): Vec3 => [m.positions[3 * v]!, m.positions[3 * v + 1]!, m.positions[3 * v + 2]!];
const click = (m: TriMesh, name: keyof typeof CLICKS): number => treeOf(m).nearestTriangle(...CLICKS[name]);
const find = (m: TriMesh, name: keyof typeof CLICKS): FoundHands => { const f = findHands(m, click(m, name), D.sizes); if ('why' in f) throw new Error(f.why); return f; };
const middles = (m: TriMesh): Vec3[] => Array.from({ length: m.indices.length / 3 }, (_, t) => { const [a, b, c] = [0, 1, 2].map((k) => corner(m, m.indices[3 * t + k]!)) as [Vec3, Vec3, Vec3]; return a.map((v, d) => (v + b[d]! + c[d]!) / 3) as Vec3; });
beforeAll(async () => { engine = await loadEngine(); figure = claspedFigure(engine); gloves = claspedFigure(engine, true); }, 60_000);

describe('two hands that have grown together', () => {
  it('one click anywhere on them finds both arms, and the hand that was clicked is the one to keep', () => {
    for (const [name, good] of [['back', 1], ['finger', 1], ['under', -1], ['edge', -1]] as const) {
      const f = find(figure, name);
      expect(Math.sign(-f.wrists[f.good - 1]!.centre[0]), name).toBe(good);
      for (const w of f.wrists) {
        const true_ = figure.wrists[w.centre[0] < 0 ? 0 : 1]!, off = w.centre.map((v, d) => v - true_.centre[d]!), along = off.reduce((s, v, d) => s + v * true_.up[d]!, 0);
        expect(Math.hypot(...off.map((v, d) => v - along * true_.up[d]!)), name).toBeLessThan(0.25);
        expect(Math.abs(along), name).toBeLessThan(1);
        expect(w.up.reduce((s, v, d) => s + v * true_.up[d]!, 0), name).toBeGreaterThan(0.998);
      }
    }
  }, 60_000);
  it('gives the skin of every finger to its own hand', () => {
    const f = find(figure, 'back'), own = figure.alone.map(treeOf), first = f.wrists[0].centre[0] < 0 ? 0 : 1;
    let wrong = 0, all = 0;
    middles(figure).forEach((c, t) => { const o = f.of[t]!; if (o !== 1 && o !== 2) return; const [a, b] = own.map((tree) => tree.nearest(...c)) as [number, number]; all++; if (Math.abs(a - b) > 0.1 && (a < b ? 0 : 1) !== (o === 1 ? first : 1 - first)) wrong++; });
    expect(all).toBeGreaterThan(5000);
    expect(wrong / all).toBeLessThan(0.01);
    expect(f.of.includes(3)).toBe(false);
  }, 60_000);
  it('says so when there is only one arm, or none', () => {
    const lone = figure.alone[0], ball = engine.Manifold.sphere(10, 64).getMesh(), round = { positions: Float32Array.from(ball.vertProperties), indices: Uint32Array.from(ball.triVerts) };
    for (const name of ['back', 'finger', 'edge'] as const) expect(findHands(lone, click(lone, name), D.sizes), name).toEqual({ why: 'one' });
    expect(findHands(round, 0, D.sizes)).toEqual({ why: 'one' });
  }, 60_000);
});

describe('parted', () => {
  let f: FoundHands, parted: PartedHands, two: TwoHands;
  beforeAll(() => { f = find(figure, 'back'); parted = partHands(engine, figure, f, f.good, SIZES); two = partTwoHands(engine, figure, f, f.good, SIZES, D.open, poseDefaults.sizes); }, 240_000);
  it('the good hand is whole: its own skin stays exactly, the palm is closed, nothing of the other is left on it', () => {
    const { hand, rest, from } = parted, below = (c: Vec3): boolean => c.reduce((s, v, d) => s + (v - from.centre[d]!) * from.up[d]!, 0) < -0.3 * from.wide, real = treeOf(figure.alone[0]), made = treeOf(hand);
    expect(checkMesh(engine, hand)).toMatchObject({ ready: true, shells: 1, issues: [] });
    expect(checkMesh(engine, rest)).toMatchObject({ ready: true, shells: 1, issues: [] });
    // The skin that shows, away from the crease and below the join.
    const other = treeOf(figure.alone[1]);
    let far = 0;
    middles(figure).forEach((c, t) => { if (f.of[t] === f.good && below(c) && other.nearest(...c) > 0.8) far = Math.max(far, made.nearest(...c)); });
    expect(far).toBeLessThan(0.1);
    // The palm was never seen, so it is a guess: near the real one, and never further out than that.
    let out = 0;
    for (const c of middles(hand)) if (below(c)) out = Math.max(out, real.nearest(...c));
    expect(out).toBeLessThan(1.3);
    // As much as the real hand, give or take a quarter.
    const box = engine.Manifold.cube([60, 60, 60], true).translate([0, 0, from.centre[2] - 32]), mm3 = (m: TriMesh): number => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) })).intersect(box).volume();
    expect(mm3(hand) / mm3(figure.alone[0])).toBeGreaterThan(0.75);
    expect(mm3(hand) / mm3(figure.alone[0])).toBeLessThan(1.25);
  }, 60_000);
  it('the other arm gets its mirror image, and both are free of each other', () => {
    expect(checkMesh(engine, two.mesh)).toMatchObject({ ready: true, shells: 1, issues: [] });
    expect(two.deg).toBeGreaterThan(0);
    expect(two.deg).toBeLessThan(D.open.mostDeg);
    expect(two.touches).toBe(false);
    expect(two.seam).toBe(false);
    // Each place of the good hand is there again on the other arm, as a mirror shows it, and turned aside with the arm.
    const { from, to, rest, hand } = parted, mirror = mirrored(from, to), arms = openArms(rest, from, to, hand, mirror, D.open, poseDefaults.sizes), made = treeOf(two.mesh), high = (c: Vec3, w: typeof from): number => c.reduce((s, v, d) => s + (v - w.centre[d]!) * w.up[d]!, 0);
    expect(arms.deg).toBe(two.deg);
    from.up.forEach((_, d) => expect(mirror(plus(from.centre, from.up))[d]! - to.centre[d]!).toBeCloseTo(to.up[d]!, 6));
    let good = 0, copy = 0;
    for (const c of middles(hand)) if (high(c, from) < -0.7 * from.wide) { good = Math.max(good, made.nearest(...arms.from(c))); copy = Math.max(copy, made.nearest(...arms.to(mirror(c)))); }
    expect(good).toBeLessThan(0.02);
    expect(copy).toBeLessThan(0.05);
  }, 120_000);
  it('every triangle has a color to take: its own, that of the good hand on the copy, and beside new skin that of the skin there', () => {
    const { source, indices } = two.mesh, count = figure.indices.length / 3, there = middles(two.mesh), was = middles(figure);
    expect(source.length).toBe(indices.length / 3);
    let kept = 0, most = 0;
    source.forEach((t, i) => {
      const from = t >= 0 ? t : likeOf(t);
      expect(from).toBeGreaterThanOrEqual(0);
      expect(from).toBeLessThan(count);
      if (t < 0) return;
      kept++;
      // The body did not move: what came from it lies where it was.
      if (there[i]![2] > 60) most = Math.max(most, Math.hypot(...there[i]!.map((v, d) => v - was[t]![d]!)));
    });
    expect(kept / source.length).toBeGreaterThan(0.5);
    expect(most).toBeLessThan(1);
    // With the good hand red, the other one is red as well, and the arms are not.
    const red = (i: number): boolean => { const t = Math.max(source[i]!, likeOf(source[i]!)); return f.of[t] === f.good; }, low = there.map((c, i) => [c, i] as const).filter(([c]) => c[2] < 23);
    expect(low.length).toBeGreaterThan(500);
    expect(low.filter(([, i]) => red(i)).length / low.length).toBeGreaterThan(0.97);
    expect(there.every((c, i) => c[2] < 40 || !red(i))).toBe(true);
  }, 60_000);
  it('with a skirt right behind the hands the arms go forward instead of into it, and it says so when there is no room at all', () => {
    const { from, to, rest, hand } = parted, mirror = mirrored(from, to), M = engine.Manifold, box = (size: Vec3, at: Vec3): TriMesh => { const g = M.cube(size, true).translate(at).refineToLength(1).getMesh(); return { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }; };
    /** How far forward the middle of the good hand went. */
    const open = (others: TriMesh[]) => { const o = openArms(rest, from, to, hand, mirror, D.open, poseDefaults.sizes, others), low = plus(from.centre, from.up, -4), other = plus(to.centre, to.up, -4); return { ...o, front: (low[1] - o.from(low)[1] + other[1] - o.to(other)[1]) / 2 }; };
    const free = open([]), skirt = open([box([60, 10, 40], [0, -7.2, 18])]), none = open([box([60, 10, 40], [0, -7.2, 18]), box([60, 10, 40], [0, -25, 18]), box([10, 40, 34], [-12, -16, 9]), box([10, 40, 34], [12, -16, 9])]);
    expect(free.touches).toBe(false);
    // Straight to the side where nothing is in the way, so that they are seen apart from the front.
    expect(Math.abs(free.front)).toBeLessThan(1);
    const across = plus(to.centre, from.centre, -1), along = (v: Vec3): number => v[0] * across[0] + v[1] * across[1] + v[2] * across[2], points = (m: TriMesh, by: (v: Vec3) => Vec3): number[] => Array.from({ length: m.positions.length / 3 }, (_, i) => by([m.positions[3 * i]!, m.positions[3 * i + 1]!, m.positions[3 * i + 2]!])).map(along);
    const near = points(hand, free.from), far = points(hand, (v) => free.to(mirror(v)));
    expect(Math.min(...far)).toBeGreaterThan(Math.max(...near) - 1);
    expect(skirt.touches).toBe(false);
    expect(skirt.front).toBeGreaterThan(free.front + 0.5);
    // Nothing of the two hands is in the skirt, which has small triangles as a figure has.
    const solid = (m: TriMesh, by: (v: Vec3) => Vec3, flip = false) => { const p = m.positions.length / 3, out = new Float32Array(3 * p); for (let i = 0; i < p; i++) out.set(by([m.positions[3 * i]!, m.positions[3 * i + 1]!, m.positions[3 * i + 2]!]), 3 * i); const t = Uint32Array.from(m.indices); if (flip) for (let i = 0; i < t.length; i += 3) [t[i], t[i + 1]] = [t[i + 1]!, t[i]!]; return new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: out, triVerts: t })); };
    const wall = M.cube([60, 10, 40], true).translate([0, -7.2, 18]), share = (o: typeof skirt): number => solid(hand, o.from).intersect(wall).volume() + solid(hand, (v) => o.to(mirror(v)), true).intersect(wall).volume();
    expect(share(skirt)).toBeLessThan(0.1 * share(free));
    expect(none.touches).toBe(true);
  }, 120_000);
  it('gloves without a body come off as two pieces, each with its hand', () => {
    const g = find(gloves, 'back'), r = partTwoHands(engine, gloves, g, g.good, SIZES, D.open, poseDefaults.sizes);
    expect(checkMesh(engine, r.mesh)).toMatchObject({ ready: true, shells: 2, issues: [] });
    // Turned where they lay against the arms.
    expect(r.seam).toBe(true);
  }, 120_000);
  it('a small thing of its own far from the hands stays', () => {
    const ball = engine.Manifold.sphere(0.6, 24).translate([20, 0, 56]).getMesh(), n = figure.positions.length / 3, worn: TriMesh = { positions: Float32Array.from([...figure.positions, ...ball.vertProperties]), indices: Uint32Array.from([...figure.indices, ...[...ball.triVerts].map((v) => v + n)]) };
    const g = find(worn, 'back'), { rest } = partHands(engine, worn, g, g.good, SIZES);
    expect(checkMesh(engine, rest).shells).toBe(2);
    expect(treeOf(rest).nearest(20, 0, 56.6)).toBeLessThan(0.05);
  }, 120_000);
});
