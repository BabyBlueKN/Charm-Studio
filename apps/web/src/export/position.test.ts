/** "Position for me" on made-up shapes like those that failed and those that came out (owner, 2026-12-29). Nothing here is proven by a print. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { connect, loadEngine, type Engine } from '@charm-studio/mesh';
import { petalBowl } from '../../../../packages/bambu3mf/test/petalBowl';
import { better, positionOf, standsAs, tooTall, worthTurning, type Lying } from './position';
import type { Shape, Vec3 } from './saferWay';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const DOWN: Vec3 = [0, 0, -1];
const box = (x: number, y: number, z: number, at: Vec3 = [0, 0, 0]): Manifold => engine.Manifold.cube([x, y, z]).translate(at);
/** `hides`: which faces are hidden in the finished figure, by where they look and lie. */
function shape(m: Manifold, hides: (n: Vec3, at: Vec3) => boolean = () => false): Shape {
  const g = m.getMesh(), { positions: p, indices: x } = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }), hidden = new Uint8Array(x.length / 3);
  for (let t = 0; t < hidden.length; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((i) => p[3 * x[3 * t + k]! + i]!)) as [Vec3, Vec3, Vec3], u = b.map((v, i) => v - a[i]!), w = c.map((v, i) => v - a[i]!), n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l = Math.hypot(...n) || 1;
    hidden[t] = Number(hides(n.map((v) => v / l) as Vec3, a.map((v, i) => (v + b[i]! + c[i]!) / 3) as Vec3));
  }
  return { positions: p, indices: x, hidden };
}
const lying = (l: Partial<Lying>): Lying => ({ down: DOWN, stands: 'stands', why: null, air: [], ceilingMm2: 0, outMm: 0, footMm2: 100, heightMm: 20, low: true, seenMm2: 0, hiddenMm2: 0, costMm3: 100, ...l });

describe('whether it prints that way', () => {
  const as = (heightMm: number, footMm2: number, air = 0, ceiling = 0, why?: 'tip' | 'neck' | 'top', footHelps = false) => standsAs(why ? { why, heightMm, footMm2, ...(footHelps && { footHelps: true as const }) } : null, { heightMm, footMm2 }, air, ceiling);
  it('calls the three that failed red as they stood', () => {
    expect(as(99, 7, 0, 9, 'tip', true)).toBe('falls');
    expect(as(23, 12, 3, 2, 'tip', true)).toBe('falls');
    expect(as(40, 3, 2, 102, 'tip')).toBe('falls');
  });
  it('leaves those that came out as they lay', () => {
    for (const [height, foot] of [[10, 41], [8, 45], [11, 48], [12, 107], [39, 3819], [4, 25], [3, 7]] as const) expect(as(height, foot), `${height} mm on ${foot} mm2`).toBe('stands');
  });
  it('wants a foot under what is slim, and something under what hangs', () => {
    expect(as(26, 20)).toBe('foot');
    expect(as(7, 12)).toBe('foot');
    expect(as(20, 100, 1)).toBe('held');
    expect(as(20, 100, 0, 61)).toBe('held');
    expect(as(20, 100, 0, 59)).toBe('stands');
    // Small, but held on one side only.
    expect([2.9, 3.1].map((out) => standsAs(null, { heightMm: 20, footMm2: 100 }, 0, 12, out))).toEqual(['stands', 'held']);
    expect(as(30, 700, 0, 0, 'neck')).toBe('falls');
  });
  it('takes no foot for enough under a tall part', () => {
    expect(tooTall({ heightMm: 30, footMm2: 30 })).toBe(false);
    for (const [heightMm, footMm2] of [[97, 35], [62, 53], [36, 18], [25, 7]] as const) expect(tooTall({ heightMm, footMm2 }), `${heightMm} mm on ${footMm2} mm2`).toBe(true);
    expect(as(97, 35, 0, 0, 'top', true)).toBe('falls');
  });
});

it('puts printing before what it costs, and a joined foot costs something', () => {
  const smooth = lying({ stands: 'held', costMm3: 10 }), rough = lying({ stands: 'foot', seenMm2: 200, costMm3: 5000 });
  expect(better(lying({ costMm3: 400 }), lying({ stands: 'foot', costMm3: 100 }))).toBe(true);
  expect(better(lying({ costMm3: 700 }), lying({ stands: 'foot', costMm3: 100 }))).toBe(false);
  expect(better(rough, smooth)).toBe(true);
  // On a tip with a foot is worse than on a proper foot, whatever it saves: so small sleeves that came out well would have been moved.
  expect(better(lying({ stands: 'foot', why: 'tip', costMm3: 10 }), lying({ stands: 'foot', why: 'top', costMm3: 900 }))).toBe(false);
  expect(better(lying({ stands: 'foot', why: 'tip', costMm3: 10 }), lying({ stands: 'held', costMm3: 10 }))).toBe(true);
  expect(better(lying({ costMm3: 90 }), lying({ costMm3: 100 }))).toBe(true);
  for (const l of [smooth, rough]) expect(better(l, l)).toBe(false);
});

it('takes the cheaper of two ways that both need support of ours, but no tip, no thin neck and nothing tall', () => {
  const held = lying({ stands: 'held', costMm3: 900 }), falls = (l: Partial<Lying>) => lying({ stands: 'falls', why: 'top', costMm3: 100, ...l });
  expect(better(falls({}), held)).toBe(true);
  for (const l of [{ low: false }, { why: 'tip' }, { why: 'neck' }] as const) expect(better(falls(l), held), JSON.stringify(l)).toBe(false);
});

it('does not turn a part that needs support of ours anyway onto a much rougher side', () => {
  const was = lying({ stands: 'falls', why: 'tip', low: false, seenMm2: 83, costMm3: 13300 }), on = (l: Partial<Lying>) => lying({ stands: 'held', seenMm2: 542, costMm3: 22400, ...l });
  expect(worthTurning(on({}), was), 'rough all over the back').toBe(false);
  expect(worthTurning(on({ costMm3: 16000 }), was), 'not much rougher, and held').toBe(true);
  expect(worthTurning(on({ stands: 'foot', why: 'top' }), was), 'it prints by itself there').toBe(true);
  expect(worthTurning(on({ stands: 'falls', why: 'top', costMm3: 100 }), lying({ stands: 'held', costMm3: 9000 })), 'nor from held to falling').toBe(false);
});

describe('the way that is found', () => {
  it('leaves alone what lies well', () => {
    const { now, best, turned } = positionOf(shape(box(20, 20, 12)));
    expect(turned).toBe(false);
    expect(best).toBe(now);
    expect(now).toMatchObject({ stands: 'stands', air: [], ceilingMm2: 0, outMm: 0, seenMm2: 0 });
  });
  it('turns a tail off its tip, and tells how it stood', () => {
    const { Manifold: M } = engine, tail = shape(M.hull([M.cylinder(1, 1, 1, 24), M.cylinder(1, 5, 5, 24).translate([0, 0, 25])]).add(M.cylinder(20, 5, 12, 48).translate([0, 0, 25])));
    const { now, best, turned } = positionOf(tail);
    expect(now.stands).toBe('falls');
    expect(now.why).toBe('tip');
    expect(turned).toBe(true);
    expect(best.stands).toBe('stands');
    // On the wide flat top.
    expect(best.down[2]).toBeCloseTo(1, 1);
    expect(best.footMm2).toBeGreaterThan(300);
  }, 60_000);
  it('does not leave the end of a lock to begin in the air where another side does without', () => {
    /** A block with an arm, and at its end a hook that hangs down so far. */
    const lock = (hook: number) => positionOf(shape(box(20, 20, 30).add(box(20, 6, 4, [18, 7, 20])).add(box(4, 6, hook + 2, [34, 7, 20 - hook])))), short = lock(2.5), long = lock(8);
    expect(short.now).toMatchObject({ stands: 'held', air: [{ atMm: expect.closeTo(17.5, 1), aloneMm: expect.closeTo(2.5, 1) }] });
    expect(short.turned).toBe(true);
    expect(short.best.stands).toBe('stands');
    expect(short.best.air).toEqual([]);
    // On the side where the arm points up a long hook sticks out level, held on one side only.
    expect(long.now).toMatchObject({ stands: 'held', air: [{ atMm: expect.closeTo(12, 1), aloneMm: expect.closeTo(8, 1) }] });
    expect(long.best).toMatchObject({ stands: 'held', air: [], outMm: expect.closeTo(8, 1) });
  }, 60_000);
  it('turns a cup over, whose ceiling would hang, though its rim is hidden and its bottom is seen', () => {
    const cup = shape(box(30, 30, 20).subtract(box(20, 20, 10, [5, 5, 0])), ([, , z], [, , h]) => z < -0.9 && h < 11);
    const { now, best, turned } = positionOf(cup);
    expect(now).toMatchObject({ stands: 'held', air: [], ceilingMm2: expect.closeTo(400, 0) });
    expect(turned).toBe(true);
    expect(best.stands).toBe('stands');
    expect(best.ceilingMm2).toBe(0);
  }, 60_000);
  it('lets what is hidden hang rather than what is seen, when both print', () => {
    // A bar over a post on each side: 7 mm to each side hang, seen on one, hidden on the other.
    const post = box(20, 20, 10).add(box(34, 1.6, 10, [-7, 9.2, 10])), seen = positionOf(shape(post)), under = positionOf(shape(post, ([, , z], [, , h]) => z < -0.9 && h > 9));
    expect(seen.now.seenMm2).toBeGreaterThan(10);
    expect(under.now.seenMm2).toBeLessThan(3);
    expect(under.now.hiddenMm2).toBeGreaterThan(10);
    expect(under.now.costMm3).toBeLessThan(seen.now.costMm3);
  }, 60_000);
  /** A column with a wide foot and head of six sides, and a peg on top for the next part. */
  const column = (long: number): Shape => { const { Manifold: M } = engine; return shape(M.cylinder(3, 4.5, 4.5, 6).add(M.cylinder(long - 13, 3.7, 3.7, 48).translate([0, 0, 2])).add(M.cylinder(3, 4.5, 4.5, 6).translate([0, 0, long - 13])).add(M.cylinder(11, 1.5, 1.5, 32).translate([0, 0, long - 11]))); };
  it('sees the peg of a lying column hang in the air', () => {
    const lies = positionOf(column(31), [0, 1, 0]).now;
    expect(lies).toMatchObject({ stands: 'held', air: [], outMm: expect.closeTo(10, 0) });
    expect(lies.ceilingMm2).toBeLessThan(60);
  }, 60_000);
  it('leaves the short ones upright, and does not call a longer one fine on its side while its peg hangs', () => {
    for (const long of [31, 41]) expect(positionOf(column(long)).best.down[2], `${long} mm`).toBeCloseTo(-1, 2);
    // Too tall for its foot: on its side it has to be held, and says so.
    for (const long of [51, 61]) expect(positionOf(column(long)).best, `${long} mm`).toMatchObject({ stands: 'held', outMm: expect.closeTo(10, 0) });
  }, 120_000);
  it('sees the same on a part of very many triangles, which is searched on a coarser copy', () => {
    const plain = shape(engine.Manifold.cylinder(28, 3.7, 3.7, 48).add(engine.Manifold.cylinder(3, 5, 5, 6)).add(engine.Manifold.cylinder(11, 1.5, 1.5, 32).translate([0, 0, 27])).refineToLength(0.17)), { now, best } = positionOf(plain, [0, 1, 0]);
    expect(plain.indices.length / 3).toBeGreaterThan(60_000);
    expect(now).toMatchObject({ stands: 'held', outMm: expect.closeTo(10, 0) });
    expect(best.down[2]).toBeCloseTo(-1, 2);
    expect(best.outMm).toBeLessThan(3);
  }, 120_000);
  it('says so when no side will do, and never lays it down as if it did', () => {
    // A barbell: two balls on a thin rod, lying it touches with two points and the rod hangs.
    const { Manifold: M } = engine, ball = M.sphere(9, 48), dumb = shape(ball.add(ball.translate([0, 0, 60])).add(M.cylinder(60, 1.5, 1.5, 24)));
    const { best } = positionOf(dumb);
    expect(best.stands).not.toBe('stands');
  }, 60_000);
});

describe('a bowl with six petals that hang a little', () => {
  it('has something begin in the air at each petal, and is not stood on its edge for that', () => {
    const { positions, indices } = petalBowl({ dropMm: 0.7 }), { now, best } = positionOf(connect({ positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }));
    expect(now.air).toHaveLength(6);
    expect(now.stands).toBe('held');
    // On its rim it would be five times as high, on next to nothing.
    expect(best.footMm2).toBeGreaterThan(100);
    expect(best.stands).not.toBe('falls');
  });
});
