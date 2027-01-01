/** Where the cuts of a grid lie: where they show least, every piece within the printer, and never through a face that can stay whole. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults } from '@charm-studio/defaults';
import { connect, loadEngine, type Engine, type HealPaint, type TriMesh, type Vec3 } from '../src/index';
import { boxOf, countsOf, type GridCuts } from '../src/gridCut';
import { chooseCuts, faceBetween, lookFor, spanIn, spanOf, throughFace, type GridLook } from '../src/gridPlaces';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const SIZES = splitterDefaults.gridCut.places, ROOM: Vec3 = [250, 250, 250];
type Local = TriMesh & { source: Int32Array };
const meshOf = (s: Manifold): Local => { const q = s.getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }); return { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) }; };
const block = (x: number, y: number, z: number, at: Vec3 = [0, 0, 0]): Manifold => engine.Manifold.cube([x, y, z]).translate(at);
const middle = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
/** What a cut costs, by where a triangle lies; `face`: where a face is. */
const look = (m: TriMesh, cost: (at: Vec3) => number, face: (at: Vec3) => number = () => 0): GridLook => { const n = m.indices.length / 3; return { cost: Float32Array.from({ length: n }, (_, t) => cost(middle(m, t))), face: Uint8Array.from({ length: n }, (_, t) => face(middle(m, t))) }; };
const plain = (m: TriMesh): GridLook => look(m, () => 1);
/** Every piece of a layer fits, the plate either way round. */
function fits(m: TriMesh, { up, layers }: GridCuts, [w, d, h]: Vec3): boolean {
  const { min, max } = boxOf(m), span = spanOf(m), at = (k: number, v: number): number => min[k]! + v * (max[k]! - min[k]!), ends = [0, ...up, 1];
  return layers.every((l, i) => { const r = spanIn(span, ends[i]!, ends[i + 1]!), wide = [0, 1].map((k) => { const list = [r[2 * k]!, ...[l.x, l.y][k]!.map((v) => at(k, v)), r[2 * k + 1]!]; return Math.max(...list.slice(1).map((v, j) => v - list[j]!)); }) as [number, number]; return at(2, ends[i + 1]!) - at(2, ends[i]!) <= h + 1e-3 && ((wide[0] <= w + 1e-3 && wide[1] <= d + 1e-3) || (wide[0] <= d + 1e-3 && wide[1] <= w + 1e-3)); });
}

describe('the places of the cuts', () => {
  it('are as few as the printer needs, and every piece fits', () => {
    const one = meshOf(block(200, 100, 200)), long = meshOf(block(600, 100, 300).refine(8)), cuts = chooseCuts(long, plain(long), null, ROOM, 6, SIZES)!;
    expect(chooseCuts(one, plain(one), null, ROOM, 6, SIZES)).toEqual({ up: [], layers: [{ x: [], y: [] }] });
    expect(countsOf(cuts)).toEqual([3, 1, 2]);
    // With room left for the rail and the slivers a piece takes in; what fits whole is not divided for that.
    expect(fits(long, cuts, ROOM.map((v, k) => v - (k === 2 ? SIZES.spareMm.up : SIZES.spareMm.side)) as Vec3)).toBe(true);
    const full = meshOf(block(250, 100, 400).refine(8));
    expect(countsOf(chooseCuts(full, plain(full), null, ROOM, 6, SIZES)!)).toEqual([1, 1, 2]);
    expect(chooseCuts(long, plain(long), null, [90, 90, 250], 6, SIZES)).toBeNull();
  });
  it('lie at a waist, and in a line that costs less', () => {
    const waist = meshOf(block(100, 100, 120).add(block(40, 40, 60, [30, 30, 110])).add(block(100, 100, 180, [0, 0, 160]))), at = chooseCuts(waist, plain(waist), null, ROOM, 6, SIZES)!.up;
    expect(at).toHaveLength(1);
    expect(at[0]! * 340).toBeGreaterThan(119);
    expect(at[0]! * 340).toBeLessThan(161);
    const bar = meshOf(block(400, 60, 60).refine(80)), line = chooseCuts(bar, look(bar, ([x]) => (Math.abs(x - 172) < 4 ? 0.2 : 1)), null, ROOM, 6, SIZES)!.layers[0]!.x;
    expect(line).toHaveLength(1);
    expect(Math.abs(line[0]! * 400 - 172)).toBeLessThan(4);
  });
  it('leave a head whole that fits, and divide only what is below it', () => {
    // A wide body with a narrow head; the face is on the front of the head.
    const m = meshOf(block(400, 100, 200).add(block(120, 100, 130, [140, 0, 199])).refine(12)), face = ([x, y, z]: Vec3): number => Number(y < 1 && z > 215 && x > 145 && x < 255), cuts = chooseCuts(m, look(m, (q) => (face(q) ? 1000 : 1), face), null, ROOM, 6, SIZES)!;
    expect([cuts.layers.length, cuts.layers[0]!.x.length, cuts.layers.at(-1)!.x]).toEqual([2, 1, []]);
    expect(fits(m, cuts, ROOM)).toBe(true);
    // Also when more pieces are asked for by hand.
    const hand = chooseCuts(m, look(m, (q) => (face(q) ? 1000 : 1), face), [2, 1, 2], ROOM, 6, SIZES)!;
    expect([hand.layers[0]!.x.length, hand.layers[1]!.x]).toEqual([1, []]);
  });
  it('come in the number asked for, about as far from each other', () => {
    const m = meshOf(block(120, 80, 100).refine(10)), cuts = chooseCuts(m, plain(m), [3, 2, 2], ROOM, 6, SIZES)!;
    expect([countsOf(cuts), cuts.layers.every((l) => l.x.length === 2 && l.y.length === 1)]).toEqual([[3, 2, 2], true]);
    // Where no place is better than another, two halves.
    const plainBox = meshOf(block(20, 20, 40)), half = chooseCuts(plainBox, plain(plainBox), [2, 1, 2], ROOM, 6, SIZES)!;
    for (const v of [half.up[0]!, ...half.layers.map((l) => l.x[0]!)]) expect(Math.abs(v - 0.5)).toBeLessThan(0.1);
    for (const { x } of cuts.layers) for (const [a, b] of [[0, x[0]!], [x[0]!, x[1]!], [x[1]!, 1]] as const) expect(b - a).toBeGreaterThan(0.16);
  });
  it('are told when they go through a face: how far through it, and through the eyes', () => {
    const m = meshOf(block(100, 100, 100).refine(20)), l = look(m, () => 1, ([x, y, z]) => (y > 1 || z < 50 ? 0 : x > 40 && x < 60 && z > 70 && z < 80 ? 2 : 1)), [face, eyes] = throughFace(m, l, 0, 50.1, [-Infinity, Infinity]);
    expect([face / 10, eyes / 10].map(Math.round)).toEqual([4, 1]);
    expect(throughFace(m, l, 0, 50.1, [0, 45])).toEqual([0, 0]);
  });
  it('are shown only as high as their layer', () => {
    const m = meshOf(block(100, 60, 80)), f = faceBetween(m, 0, 30, [20, 50])!;
    expect(f.areaMm2).toBeCloseTo(60 * 30, 3);
    expect(f.centre.map((v) => Math.round(v))).toEqual([30, 30, 35]);
    const z = Array.from(f.face.positions).filter((_, i) => i % 3 === 2);
    expect([Math.min(...z), Math.max(...z)]).toEqual([20, 50]);
    expect(faceBetween(m, 0, 130, [20, 50])).toBeNull();
  });
});

describe('what a cut costs', () => {
  const COLOURS: Vec3[] = [[240, 200, 170], [20, 20, 20], [250, 250, 250], [60, 90, 200]];
  const painted = (m: Local, of: (at: Vec3) => number): HealPaint => { const rgb = new Uint8Array(3 * m.source.length); for (let t = 0; t < m.source.length; t++) rgb.set(COLOURS[of(middle(m, t))]!, 3 * t); return { rgb, mixed: null, kind: (r, g, b) => COLOURS.findIndex((c) => c[0] === r && c[1] === g && c[2] === b), colours: COLOURS.map((q, triangle) => ({ rgb: q, triangle })) }; };
  it('most in an eye, much in the face, more on skin than on cloth, less at the back', () => {
    // 100 mm tall: skin above, cloth below; two eyes, each white with a dark ring, look to the front at y 0. A hand of skin lower down.
    const m = meshOf(block(40, 40, 100).refine(50)), eye = ([x, y, z]: Vec3): number => (y > 0.01 ? 9 : Math.min(Math.hypot(x - 13, z - 80), Math.hypot(x - 27, z - 80)));
    const paint = painted(m, (q) => (eye(q) < 2.5 ? 2 : eye(q) < 4 ? 1 : q[2] > 60 || (q[2] < 20 && q[0] < 1) ? 0 : 3)), { cost, face } = lookFor(m, paint, SIZES);
    const at = (x: number, y: number, z: number): number => { let best = 0, far = Infinity; for (let t = 0; t < face.length; t++) { const q = middle(m, t), d = Math.hypot(q[0] - x, q[1] - y, q[2] - z); if (d < far) { far = d; best = t; } } return best; };
    expect([at(13, 0, 80), at(20, 0, 78), at(20, 0, 40), at(0, 20, 10)].map((t) => face[t])).toEqual([2, 1, 0, 0]);
    const [inEye, cheek, cloth, hand, back] = [at(13, 0, 80), at(20, 0, 74), at(20, 0, 40), at(0, 20, 10), at(20, 40, 40)].map((t) => cost[t]!) as [number, number, number, number, number];
    expect(inEye).toBe(SIZES.feature);
    expect(inEye > cheek && cheek > hand && hand > cloth && cloth > back).toBe(true);
  });
  it('little under the chin: the neck is no face', () => {
    // A head of skin, 40 mm deep and high, on a neck of skin; the eyes on the front of it.
    const m = meshOf(block(40, 40, 40, [0, 0, 60]).add(block(16, 16, 61, [12, 12, 0])).refine(40)), eye = ([x, y, z]: Vec3): boolean => y < 0.01 && Math.min(Math.hypot(x - 10, z - 80), Math.hypot(x - 30, z - 80)) < 4;
    const { cost, face } = lookFor(m, painted(m, (q) => (eye(q) ? 1 : 0)), SIZES), at = (test: (q: Vec3) => boolean): number[] => { const list: number[] = []; for (let t = 0; t < face.length; t++) if (test(middle(m, t))) list.push(t); return list; };
    const chin = at(([x, y, z]) => y < 0.01 && z > 61 && z < 64 && x > 15 && x < 25), neck = at(([, y, z]) => z < 59 && z > 50 && y < 13);
    expect([chin.length > 0 && chin.every((t) => face[t] === 1), neck.length > 0 && neck.every((t) => face[t] === 0)]).toEqual([true, true]);
    expect(Math.max(...neck.map((t) => cost[t]!))).toBeLessThan(Math.min(...chin.map((t) => cost[t]!)));
  });
  it('less where a color ends, and in a model without colors by its shape alone', () => {
    const m = meshOf(block(40, 40, 100).refine(50)), { cost, face } = lookFor(m, painted(m, (q) => (q[2] > 51 ? 0 : 3)), SIZES), bare = lookFor(m, null, SIZES);
    const row = (c: Float32Array, z: number): number => { const list = Array.from(c).filter((_, t) => { const q = middle(m, t); return q[1] < 0.01 && Math.abs(q[2] - z) < 1; }); return Math.min(...list); };
    expect(row(cost, 51)).toBeLessThan(0.6 * row(cost, 40));
    expect([face.some(Boolean), bare.face.some(Boolean)]).toEqual([false, false]);
    expect(row(bare.cost, 51)).toBeCloseTo(row(bare.cost, 30), 5);
  });
});
