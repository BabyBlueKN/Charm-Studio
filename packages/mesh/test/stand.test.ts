/** Shapes whose answer is known by hand; the sizes are written out here, so a new default does not change what is checked. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { propDefaults, splitterDefaults, standDefaults } from '../../defaults/src/index';
import { connect, loadEngine, standing, standingWay, standWords, turnedTo, type Engine, type StandSizes, type TriMesh } from '../src';
import { growthOf, judge } from '../src/stand';
import { box, join, sphere, table } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (m: Manifold): TriMesh => { const g = m.getMesh(); return connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); };
const S: StandSizes = { firstLayerMm: 0.2, cellMm: 0.4, cells: 300, curlDeg: 50, curlMm2: 1, curlMm: 2, pushN: 0.1, knockN: 0.64, shakeMmS2: 10000, gripMPa: 0.05, stiffMPa: 2300, gramsPerCm3: 1.24, filled: 0.4, sure: 2, margin: 0.1, alone: 4, bendMm: 0.2 };
/** A square post, by hand: the grip gives grip x w3 / 3 round an edge, the weight w / 2; the nozzle turns it by push x h, the plate by shake x m x h / 2. */
const post = (w: number, h: number, s: StandSizes): number => {
  const grams = (w * w * h * s.gramsPerCm3 * s.filled) / 1000;
  return ((s.gripMPa * w ** 3) / 3 + (grams / 1000) * 9.81 * (w / 2)) / (s.pushN * h + ((s.shakeMmS2 / 1e6) * grams * h) / 2);
};
/** A post that leans over: its top is `over` further along x than its foot. */
const leaning = (w: number, h: number, over: number, x = 0): Manifold => engine.Manifold.cube([w, w, h]).transform([1, 0, 0, 0, 0, 1, 0, 0, over / h, 0, 1, 0, x, 0, 0, 1]);

describe('a part that stands by itself, or not', () => {
  it.each([[10, 50], [8, 20], [15, 90]])('reads a post %i wide and %i high as it is by hand', (w, h) => {
    const s = standing(box(w, w, h, 3, -7, 2), S);
    expect(s.safety / post(w, h, S)).toBeCloseTo(1, 1);
    expect(s.foot.areaMm2 / (w * w)).toBeCloseTo(1, 1);
    expect(s.foot.widthMm).toBeCloseTo(w, 0);
    expect(s.insideMm).toBeCloseTo(w / 2, 0);
    expect(s.grams).toBeCloseTo((w * w * h * 1.24 * 0.4) / 1000, 1);
    expect(s).toMatchObject({ verdict: 'stands', why: null, atMm: null, fromMm: null, toward: null, balanced: true, hanging: 0, heightMm: h });
  });
  it('goes by the sizes it is given: a plate that does not move, a better grip', () => {
    const still = { ...S, shakeMmS2: 0 }, sticky = { ...S, gripMPa: 0.2 };
    expect(standing(box(10, 10, 50), still).safety / post(10, 50, still)).toBeCloseTo(1, 1);
    expect(standing(box(10, 10, 50), sticky).safety / post(10, 50, sticky)).toBeCloseTo(1, 1);
    expect(standing(box(4, 4, 60), S).verdict).toBe('falls');
    expect(standing(box(4, 4, 60), { ...S, gripMPa: 1 }).verdict).toBe('stands');
  });
  it('says from what height a thin post goes over', () => {
    const s = standing(box(4, 4, 60), S), at = (safety: number): number => { let h = 0.4; while (post(4, h, S) > safety) h += 0.1; return h; };
    expect(s).toMatchObject({ verdict: 'falls', why: 'push' });
    expect(Math.abs(s.atMm! - at(1))).toBeLessThan(1);
    expect(Math.abs(s.fromMm! - at(2))).toBeLessThan(1);
    expect(standWords(s)).toMatch(/^Small foot for its height \(4 mm across, 60 mm high\): from \d+ mm up the nozzle would push it over\.$/);
  });
  it('a thin blade that holds well on the plate is bent aside', () => {
    // By hand: push x h3 / (3 E I), I = 30 x 0.8^3 / 12 = 1.28 mm4: 0.2 mm at 26.0 mm, 0.4 mm at 32.8 mm.
    const s = standing(box(30, 0.8, 50), { ...S, gripMPa: 50, cellMm: 0.1, cells: 1000 });
    expect(s).toMatchObject({ verdict: 'falls', why: 'bend', toward: null });
    expect(Math.abs(s.atMm! - 32.8)).toBeLessThan(1);
    expect(Math.abs(s.fromMm! - 26)).toBeLessThan(1);
  });
  it('a leaning post goes over to the side it leans to, once its weight is beyond its foot', () => {
    // By hand for the finished one: grip 0.05 x 12^3 / 3 = 28.8 N mm, against 6 of the nozzle, 1.3 of the plate and 0.8 of its own weight, 19 mm out: 3.6.
    const s = standing(meshOf(leaning(12, 60, 50)), S);
    expect(s).toMatchObject({ verdict: 'wobbly', why: 'weight', balanced: false });
    expect(s.safety).toBeCloseTo(3.6, 0);
    expect(s.toward![0]).toBeGreaterThan(0.95);
    expect(s.insideMm).toBeCloseTo(-19, 0);
    expect(standWords(s)).toMatch(/^It leans out: from \d+ mm up its weight lies at the edge of its foot or beyond/);
    // Thinner and taller: 8.5 against 8 and 1.7.
    const t = standing(meshOf(leaning(8, 80, 60)), S);
    expect(t.verdict).toBe('falls');
    expect(t.toward![0]).toBeGreaterThan(0.95);
    expect(standing(meshOf(leaning(12, 60, 6)), S).verdict).toBe('stands');
  });
  it('a T stands on its bar, not on its stem', () => {
    const t = meshOf(engine.Manifold.union([engine.Manifold.cube([5, 5, 40]).translate([-2.5, -2.5, 0]), engine.Manifold.cube([50, 12, 5]).translate([-25, -6, 40])]));
    expect(standing(t, S).verdict).toBe('falls');
    expect(standing(turnedTo(t, [0, 0, 1]), S).verdict).toBe('stands');
  });
  it('a ball on a small foot falls, on a wide one it stands', () => {
    const ball = (r: number): TriMesh => meshOf(engine.Manifold.union([engine.Manifold.sphere(15, 64).translate([0, 0, 17]), engine.Manifold.cylinder(4, r, r, 48)]));
    expect(standing(ball(2), S)).toMatchObject({ verdict: 'falls', why: 'push' });
    expect(standing(ball(12), S).verdict).toBe('stands');
    expect(standing(sphere(15), S).verdict).toBe('falls');
    expect(standWords({ verdict: 'falls', why: 'push', atMm: 0.4, heightMm: 30, foot: { areaMm2: 0.2, widthMm: 0.5 } })).toBe('Small foot for its height (a point, 30 mm high): from the first layers on the nozzle would push it over.');
  });
  it('sees a part that would stand only once it is finished', () => {
    // Two posts that lean together: each goes over before the beam joins them, 40 mm up; the whole stands well.
    const lean = 26, a = leaning(5, 40, lean), b = a.mirror([1, 0, 0]).translate([2 * lean + 8, 0, 0]), arch = meshOf(engine.Manifold.union([a, b, engine.Manifold.cube([18, 5, 5]).translate([lean - 5, 0, 38])]));
    const s = standing(arch, S);
    expect(s.verdict).toBe('falls');
    expect(s.atMm!).toBeLessThan(38);
    expect(s.insideMm).toBeGreaterThan(2);
    // The same legs upright are two posts, and each stands.
    expect(standing(table(), S).verdict).toBe('stands');
    // Of two posts, the thin one goes over: it is its foot that is told, and not all there is on the plate.
    const two = standing(join(box(20, 20, 60), box(4, 4, 60, 40)), S);
    expect(two.verdict).toBe('falls');
    expect(two.foot.widthMm).toBeCloseTo(4, 0);
  });
  it('counts what begins in the air', () => {
    const hook = meshOf(engine.Manifold.union([engine.Manifold.cube([15, 15, 40]), engine.Manifold.cube([30, 15, 5]).translate([10, 0, 35]), engine.Manifold.cube([5, 15, 20]).translate([35, 0, 18])]));
    expect(standing(hook, S).hanging).toBe(1);
    expect(standing(box(15, 15, 40), S).hanging).toBe(0);
  });
  it('a crumb that touches the plate beside a wide foot and is one with it right above does not fall on its own', () => {
    // A block 20 mm wide; beside it a speck 0.6 mm wide, which a shelf of the block joins at 0.6 mm, or a leg as thin that it joins at 6 mm.
    const beside = (joins: number): TriMesh => meshOf(engine.Manifold.union([engine.Manifold.cube([20, 20, 20]), engine.Manifold.cube([0.6, 0.6, joins + 0.5]).translate([22, 10, 0]), engine.Manifold.cube([4, 2, 2]).translate([19, 9.3, joins])]));
    const told = (joins: number, crumbMm?: number) => { const s = { ...S, ...(crumbMm && { crumbMm }) }; return judge(growthOf(beside(joins), s), s).verdict; };
    expect(told(0.6), 'judged by itself').toBe('falls');
    expect(told(0.6, 1)).toBe('stands');
    expect(told(6, 1), 'a thin leg').toBe('falls');
    // One that ends at 0.4 mm and joins nothing.
    const ends = meshOf(engine.Manifold.union([engine.Manifold.cube([20, 20, 20]), engine.Manifold.cube([0.6, 0.6, 0.4]).translate([22, 10, 0])]));
    expect(judge(growthOf(ends, S), S).verdict, 'ends low, judged by itself').toBe('falls');
    expect(judge(growthOf(ends, S), { ...S, crumbMm: 1 }).verdict, 'ends low').toBe('stands');
    const alone = { ...S, crumbMm: 1 };
    expect(judge(growthOf(meshOf(engine.Manifold.cube([0.6, 0.6, 0.8])), alone), alone).verdict, 'a part no taller than that').toBe(judge(growthOf(meshOf(engine.Manifold.cube([0.6, 0.6, 0.8])), S), S).verdict);
  });
  it('a brim holds a low part with little foot, and is only counted when asked for', () => {
    const g = growthOf(box(4, 4, 15), S);
    expect(judge(g, S).verdict).not.toBe('stands');
    expect(judge(g, S, [], 3).verdict).toBe('stands');
    expect(judge(g, S, [], 3).foot.areaMm2).toBeCloseTo(16 + 4 * 4 * 3 + Math.PI * 9, 0);
  });
  it('refuses an empty part', () => {
    expect(() => standing({ positions: new Float32Array(), indices: new Uint32Array() }, S)).toThrow('This part is empty.');
  });
});

describe('another way up', () => {
  const way = { ...splitterDefaults.wayUp, supportShare: 0.15, visibleTimes: 8 }, sizes = propDefaults.way;
  it('turns a T over on its bar, and leaves alone what stands', () => {
    const t = meshOf(engine.Manifold.union([engine.Manifold.cube([5, 5, 40]).translate([-2.5, -2.5, 0]), engine.Manifold.cube([50, 12, 5]).translate([-25, -6, 40])])), r = standingWay(t, null, S, way, sizes);
    expect(r.now.stands.verdict).toBe('falls');
    expect(r.better!.stands.verdict).toBe('stands');
    expect(r.better!.down[2]).toBeCloseTo(1, 3);
    expect(r.better!.way.costMm3).toBeLessThanOrEqual(r.now.way.costMm3);
    expect(standingWay(box(20, 20, 20), null, S, way, sizes)).toMatchObject({ better: null, tried: [] });
  });
  it('finds none for a ball, and does not take one that needs much more support', () => {
    expect(standingWay(sphere(15), null, S, way, sizes).better).toBeNull();
    // A mushroom: upside down it stands and needs nothing. With a second cap below, either end down, its caps are held up by support.
    const pin = (r: number): TriMesh => meshOf(engine.Manifold.union([engine.Manifold.cylinder(60, 1.5, 1.5, 32), engine.Manifold.cylinder(4, r, r, 64).translate([0, 0, 30])]));
    const r = standingWay(pin(25), null, S, way, { ...sizes, moreMm3: 0 });
    expect(r.now.stands.verdict).toBe('falls');
    for (const w of r.better ? [r.better] : []) expect(w.way.costMm3).toBeLessThanOrEqual(r.now.way.costMm3);
  });
  it('turns without changing the shape', () => {
    const m = box(10, 20, 30, 5, 5, 5), t = turnedTo(m, [1, 0, 0]), size = (k: number): number => { const v = [...t.positions].filter((_, i) => i % 3 === k); return Math.max(...v) - Math.min(...v); };
    expect([size(0), size(1), size(2)].map(Math.round).sort((a, b) => a - b)).toEqual([10, 20, 30]);
    expect(size(2)).toBeCloseTo(10, 4);
    expect(Math.min(...[...t.positions].filter((_, i) => i % 3 === 2))).toBe(0);
  });
});

it('the defaults are complete, and a part of 200 000 triangles is read within seconds', () => {
  const big = sphere(40, 226), sizes: StandSizes = { ...standDefaults.sizes, ...standDefaults.filaments.PETG };
  expect(big.indices.length / 3).toBeGreaterThan(200_000);
  const t = performance.now(), s = standing(big, sizes), ms = performance.now() - t;
  expect(s.verdict).toBe('falls');
  console.log(`stand: ${big.indices.length / 3} triangles in ${ms.toFixed(0)} ms`);
  expect(ms).toBeLessThan(15_000); // under 1 s on a busy PC
});
