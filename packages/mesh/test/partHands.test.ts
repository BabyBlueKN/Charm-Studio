import { beforeAll, describe, expect, it } from 'vitest';
import { partHandsDefaults as D, poseDefaults } from '@charm-studio/defaults';
import { checkMesh, findHands, loadEngine, partTwoHands, TriTree, type Engine, type FoundHands, type TriMesh, type TwoHands, type Vec3 } from '../src/index';
import { partHands, type PartedHands } from '../src/partHands';
import { claspedFigure, CLICKS, type Clasped } from './claspedFigure';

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
        expect(Math.abs(along), name).toBeLessThan(0.8);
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
  });
  it('says so when there is only one arm, or none', () => {
    const lone = figure.alone[0], ball = engine.Manifold.sphere(10, 64).getMesh(), round = { positions: Float32Array.from(ball.vertProperties), indices: Uint32Array.from(ball.triVerts) };
    expect(findHands(lone, click(lone, 'back'), D.sizes)).toEqual({ why: 'one' });
    expect(findHands(round, 0, D.sizes)).toEqual({ why: 'one' });
  }, 60_000);
});

describe('parted', () => {
  let f: FoundHands, parted: PartedHands, two: TwoHands;
  beforeAll(() => { f = find(figure, 'back'); parted = partHands(engine, figure, f, f.good, D.sizes); two = partTwoHands(engine, figure, f, f.good, D.sizes, D.open, poseDefaults.sizes); }, 240_000);
  it('the good hand is whole: its own skin stays exactly, the palm is closed, nothing of the other is left on it', () => {
    const { hand, rest } = parted, real = treeOf(figure.alone[0]), made = treeOf(hand);
    expect(checkMesh(engine, hand)).toMatchObject({ ready: true, shells: 1, issues: [] });
    expect(checkMesh(engine, rest)).toMatchObject({ ready: true, shells: 1, issues: [] });
    // The skin that shows, away from the crease.
    const other = treeOf(figure.alone[1]);
    let far = 0;
    middles(figure).forEach((c, t) => { if (f.of[t] === f.good && c[2] < parted.from.centre[2] && other.nearest(...c) > 0.8) far = Math.max(far, made.nearest(...c)); });
    expect(far).toBeLessThan(0.02);
    // The palm was never seen, so it is a guess: near the real one, and never further out than that.
    let out = 0;
    for (const c of middles(hand)) if (c[2] < parted.from.centre[2]) out = Math.max(out, real.nearest(...c));
    expect(out).toBeLessThan(1.3);
    // As much as the real hand, give or take a quarter.
    const below = engine.Manifold.cube([60, 60, 60], true).translate([0, 0, parted.from.centre[2] - 30]), mm3 = (m: TriMesh): number => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) })).intersect(below).volume();
    expect(mm3(hand) / mm3(figure.alone[0])).toBeGreaterThan(0.75);
    expect(mm3(hand) / mm3(figure.alone[0])).toBeLessThan(1.25);
  });
  it('the other arm gets its mirror image, and both are free of each other', () => {
    expect(checkMesh(engine, two.mesh)).toMatchObject({ ready: true, shells: 1, issues: [] });
    expect(two.deg).toBeGreaterThan(0);
    expect(two.deg).toBeLessThan(45);
    // Alike on both sides: as low, as far out, and as large.
    const low = [Infinity, Infinity], front = [Infinity, Infinity], { positions: p } = two.mesh;
    for (let i = 0; i < p.length; i += 3) if (p[i + 2]! < 26) { const s = p[i]! < 0 ? 0 : 1; low[s] = Math.min(low[s]!, p[i + 2]!); front[s] = Math.min(front[s]!, p[i + 1]!); }
    // The left arm hangs 1 mm lower, and lies 2.6 mm further back.
    expect(low[0]! - low[1]!).toBeGreaterThan(0.2);
    expect(low[0]! - low[1]!).toBeLessThan(1.8);
    expect(front[1]! - front[0]!).toBeGreaterThan(1.8);
    expect(front[1]! - front[0]!).toBeLessThan(3.4);
  });
  it('knows where each triangle came from, and new skin as new', () => {
    const { source, indices } = two.mesh;
    expect(source.length).toBe(indices.length / 3);
    let kept = 0;
    source.forEach((t) => { if (t >= 0) { kept++; expect(t).toBeLessThan(figure.indices.length / 3); } });
    expect(kept / source.length).toBeGreaterThan(0.6);
    // The body did not move: what came from it lies where it was.
    const there = middles(two.mesh), was = treeOf(figure);
    let most = 0;
    source.forEach((t, i) => { if (t >= 0 && there[i]![2] > 60) most = Math.max(most, was.nearest(...there[i]!)); });
    expect(most).toBeLessThan(0.02);
  });
  it('gloves without a body come off as two pieces, each with its hand', () => {
    const g = find(gloves, 'back'), r = partTwoHands(engine, gloves, g, g.good, D.sizes, D.open, poseDefaults.sizes);
    expect(checkMesh(engine, r.mesh)).toMatchObject({ ready: true, shells: 2, issues: [] });
  }, 120_000);
});
