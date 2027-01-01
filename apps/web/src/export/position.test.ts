/** "Position for me" on made-up shapes like those that failed and those that came out (owner, 2026-12-29). Nothing here is proven by a print. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { connect, loadEngine, type Engine } from '@charm-studio/mesh';
import { petalBowl } from '../../../../packages/bambu3mf/test/petalBowl';
import { better, finsOn, positionOf, spotsOf, standsAs, tooTall, wideFootHolds, worthTurning, type Lying } from './position';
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
    expect([5.9, 6.1].map((out) => standsAs(null, { heightMm: 20, footMm2: 100 }, 0, 12, out))).toEqual(['stands', 'held']);
    expect(as(30, 700, 0, 0, 'neck')).toBe('falls');
  });
  it('takes no foot for enough under a tall part', () => {
    expect(tooTall({ heightMm: 30, footMm2: 30 })).toBe(false);
    for (const [heightMm, footMm2] of [[97, 35], [62, 53], [36, 18], [25, 7]] as const) expect(tooTall({ heightMm, footMm2 }), `${heightMm} mm on ${footMm2} mm2`).toBe(true);
    expect(as(97, 35, 0, 0, 'top', true)).toBe('falls');
  });
  it('measures the joined foot that can be made, not the one that is hoped for', () => {
    // Posts 24 mm high. The round bottom has 4 mm² on the plate and 21 mm² half a millimeter up, as real arms had that were called good with a foot (2027-01-01).
    const { Manifold: M } = engine, at = (m: Manifold) => positionOf(shape(m), DOWN, [], false).now, round = M.sphere(6, 64).translate([0, 0, 6]).add(M.cylinder(18, 6, 6, 64).translate([0, 0, 6]));
    expect(at(round)).toMatchObject({ stands: 'falls', footMm2: expect.closeTo(21, -1) });
    expect(at(M.cylinder(24, 2.6, 2.6, 64)).stands).toBe('foot');
  });
  it('counts on a joined foot, usual or wide, only for the share there is room for', () => {
    // A post of 6 x 6 mm, free all round, and with a ledge 0.5 mm above the plate on one side, which the sheet stays clear of.
    const post = (high: number, ledge = false) => positionOf(shape(ledge ? box(6, 6, high).add(box(5.6, 10, 2, [5.9, -2, 0.5])) : box(6, 6, high)), DOWN, [], false).now;
    expect(post(28).stands).not.toBe('falls');
    expect(post(28, true).stands).toBe('falls');
    // Too tall for the usual foot: made 6 mm wide it holds, by the sums, where nothing is in its way.
    expect(post(50)).toMatchObject({ stands: 'falls', wideFoot: true });
    expect(post(50, true).stands).toBe('falls');
    expect(post(50, true).wideFoot).toBeUndefined();
  }, 60_000);
  it('sees a flat cut face as the file has it: on the plate, though a corner of its seam is a little lower', () => {
    // 20 x 20 mm of cut face 0.35 mm above the plate, and one corner down on it: it was said to fall over, with a wide ceiling.
    const part = box(20, 20, 30, [0, 0, 0.35]).add(box(1, 1, 1)), hides = ([, , z]: Vec3, [, , h]: Vec3): boolean => z < -0.9 && h < 0.5, lies = (hid: boolean) => positionOf(shape(part, hid ? hides : () => false), DOWN, [], false).now;
    expect(lies(true)).toMatchObject({ stands: 'stands', ceilingMm2: 0 });
    expect(lies(false).stands).not.toBe('stands');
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
  // Measured of a shirt whose hem and sleeves hang: tilted on a small foot more of it would hang, and nothing would hold that.
  const shirt = lying({ stands: 'held', seenMm2: 102, costMm3: 4342 });
  expect(worthTurning(lying({ stands: 'foot', why: 'top', seenMm2: 172, costMm3: 8878 }), shirt), 'much rougher, and only with a foot').toBe(false);
  expect(worthTurning(lying({ stands: 'foot', why: 'top', seenMm2: 110, costMm3: 5000 }), shirt), 'about as rough, without support').toBe(true);
  expect(worthTurning(lying({ stands: 'stands', seenMm2: 172, costMm3: 8878 }), shirt), 'it stands by itself there').toBe(true);
});

describe('the way that is found', () => {
  it('leaves alone what lies well', () => {
    const { now, best, turned } = positionOf(shape(box(20, 20, 12)));
    expect(turned).toBe(false);
    expect(best).toBe(now);
    expect(now).toMatchObject({ stands: 'stands', air: [], ceilingMm2: 0, outMm: 0, seenMm2: 0 });
  });
  it('takes the side that needs no support where it costs about the same, and tells that it did', () => {
    // A shelf 5 mm long and 2 mm wide, too small to speak against the side it lies on, yet support of ours would stand below it.
    const { now, best, turned } = positionOf(shape(box(22, 20, 24).add(box(6, 2, 3, [21, 9, 10]))));
    expect(now).toMatchObject({ stands: 'stands', propped: true });
    expect(turned).toBe(true);
    expect(best.stands).toBe('stands');
    expect(best.propped).toBeUndefined();
    expect(best.down[0]).toBeCloseTo(-1, 3);
    // Not for a side that is clearly worse, nor for one that also needs support.
    const was = lying({ propped: true, costMm3: 1000 });
    expect(worthTurning(lying({ costMm3: 1100 }), was)).toBe(true);
    expect(worthTurning(lying({ costMm3: 1400 }), was)).toBe(false);
    expect(worthTurning(lying({ costMm3: 990, propped: true }), was)).toBe(false);
    expect(worthTurning(lying({ stands: 'held', costMm3: 900 }), was)).toBe(false);
  });
  it('tells what of a ball touches the plate apart from how wide it is just above', () => {
    const { now } = positionOf(shape(engine.Manifold.sphere(12, 64)));
    expect(now.footMm2).toBeGreaterThan(35);
    expect(now.touchMm2).toBeGreaterThan(2);
    expect(now.touchMm2).toBeLessThan(10);
  });
  it('leaves a skirt on its wide flat hem, though a narrow strip hangs under the skirt over it', () => {
    const skirt = box(40, 30, 30).add(box(40, 2, 10, [0, 30, 20])).add(box(15, 1, 1, [5, 31, 19])).add(box(1, 1, 1, [5, 30, 19])).add(box(20, 15, 8, [10, 7, 30])), { now, best, turned } = positionOf(shape(skirt));
    expect(turned).toBe(false);
    expect(best.down).toEqual(DOWN);
    expect(now.footMm2).toBeGreaterThan(1100);
    expect(now.stands).toBe('stands');
  });
  it('lays the wide hem of a skirt level that stands a little tilted in its figure', () => {
    // 62 mm wide, its hem a shallow cone 0.5 mm high and not quite flat, the whole 3.5 degrees off: only its back edge would touch.
    const skirt = engine.Manifold.cylinder(0.5, 24, 31, 96).add(engine.Manifold.cylinder(50, 31, 12, 96).translate([0, 0, 0.5])).add(engine.Manifold.sphere(12, 64).translate([0, 0, 48])).rotate([3.5, 0, 0]), { now, best } = positionOf(shape(skirt));
    expect(now.footMm2).toBeLessThan(700);
    expect((Math.acos(-best.down[2]) * 180) / Math.PI).toBeCloseTo(3.5, 0);
    expect(best.footMm2).toBeGreaterThan(1700);
  });
  it('leaves a skirt upright whose whole underside bulges a little: what has to stand under it carries it', () => {
    // 60 mm wide and 55 high; the middle of its underside is 3 mm lower than the hem, so no joined foot has room.
    const skirt = engine.Manifold.cylinder(3, 1.5, 30, 96).add(engine.Manifold.cylinder(42, 30, 12, 96).translate([0, 0, 3])).add(engine.Manifold.sphere(12, 64).translate([0, 0, 43])), { now, best, turned } = positionOf(shape(skirt));
    expect(now.stands).toBe('held');
    expect(turned).toBe(false);
    expect(best.down).toEqual(DOWN);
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
  it('offers a wider foot to one that is too tall for the usual one, and no side wins by that', () => {
    const upright = (long: number) => positionOf(column(long), DOWN).now;
    expect(upright(61)).toMatchObject({ stands: 'falls', why: 'top', wideFoot: true });
    expect(upright(31).wideFoot).toBeUndefined();
    const tall = { stands: 'falls', why: 'top', heightMm: 70, footMm2: 40, ceilingMm2: 0, outMm: 0 } as const;
    // Too tall even for that, on a tip, a piece of it in the air, a ceiling over nothing.
    expect([wideFootHolds(tall, 0), wideFootHolds({ ...tall, heightMm: 80 }, 0), wideFootHolds({ ...tall, why: 'tip' }, 0), wideFootHolds(tall, 1), wideFootHolds({ ...tall, ceilingMm2: 61 }, 0)]).toEqual([true, false, false, false, false]);
    expect(better(lying({ stands: 'held', low: true }), lying({ stands: 'falls', wideFoot: true, low: true }))).toBe(true);
  }, 120_000);
  it('sees the same on a part of very many triangles, which is searched on a coarser copy', () => {
    const plain = shape(engine.Manifold.cylinder(20, 3.7, 3.7, 48).add(engine.Manifold.cylinder(3, 5, 5, 6)).add(engine.Manifold.cylinder(11, 1.5, 1.5, 32).translate([0, 0, 19])).refineToLength(0.15)), { now, best } = positionOf(plain, [0, 1, 0]);
    expect(plain.indices.length / 3).toBeGreaterThan(60_000);
    // Its one foot holds it at one end: lying, the whole shaft sticks out.
    expect(now.stands).toBe('held');
    expect(now.outMm).toBeGreaterThan(10);
    expect(now.ceilingMm2).toBeLessThan(60);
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

describe('a broad part with small spots that begin in the air', () => {
  // Lies on 600 mm2 and gets narrower to the top; on two sides a short sleeve whose cuff begins 0.9 mm below it.
  const sleeve = (x: number, mm = 0.9, wide = 5): Manifold => box(6, 8, 5, [x, 6, 5]).add(box(wide, wide, mm, [x + 3 - wide / 2, 10 - wide / 2, 5 - mm]));
  const shirt = (mm = 0.9, wide = 5): Manifold => box(30, 20, 11).add(engine.Manifold.cylinder(14, 9.5, 2, 48).translate([15, 10, 10])).add(sleeve(-6, mm, wide)).add(sleeve(30, mm, wide));
  it('stays on its broad side, and says what is rough there', () => {
    const { now, best, turned } = positionOf(shape(shirt()), DOWN);
    expect(now).toMatchObject({ stands: 'stands', footMm2: expect.closeTo(600, 0), spotsMm2: expect.closeTo(50, 0) });
    expect(now.air).toHaveLength(2);
    expect([turned, best.footMm2]).toEqual([false, now.footMm2]);
  });
  it('counts them as before where they are long', () => {
    const { now } = positionOf(shape(shirt(2.5)), DOWN);
    expect(now).toMatchObject({ stands: 'held', air: [{}, {}] });
    expect(now.spotsMm2).toBeUndefined();
  });
  it('weighs them together against what it stands on', () => {
    const spots = (foot: number, ...list: [number, number][]) => spotsOf(list.map(([aloneMm, mm2]) => ({ aloneMm, mm2 })), foot);
    expect(spots(600, [0.9, 25], [0.8, 25])).toBe(50);
    // On little, one long one among them, too much of them together, or a piece that joins nothing.
    expect([spots(200, [0.9, 25], [0.8, 25]), spots(600, [0.9, 25], [4, 1]), spots(6000, ...Array.from({ length: 6 }, (): [number, number] => [0.9, 25])), spots(600, [Infinity, Infinity])]).toEqual([0, 0, 0, 0]);
    expect(spots(600)).toBe(0);
  });
  it('takes a side without them where that prints as well', () => {
    const spotted = lying({ spotsMm2: 50, costMm3: 400 });
    expect(better(lying({ costMm3: 600 }), spotted)).toBe(true);
    expect(better(spotted, lying({ stands: 'foot', costMm3: 600 }))).toBe(true);
  });
});
describe('a thin part on its edge, held by fins', () => {
  /** A shallow bowl like a dome: about 87 mm across, 15 deep, its wall 2 mm, its rim on the plate. */
  const dome = (): Manifold => { const { Manifold: M } = engine; return M.sphere(70, 160).subtract(M.sphere(68, 160)).intersect(box(200, 200, 15, [-100, -100, 55])).translate([0, 0, -55]); };
  it('stands a bowl on its edge rather than let its whole inside hang, and counts on fins for it', () => {
    const { now, best, turned } = positionOf(shape(dome()), undefined, undefined, true);
    // As it lies, its whole inside is a ceiling over nothing.
    expect(now.stands).toBe('held');
    expect(now.ceilingMm2).toBeGreaterThan(1000);
    expect(turned).toBe(true);
    expect(best.stands).toBe('fins');
    expect(Math.abs(best.down[2])).toBeLessThan(0.25);
    expect(best.heightMm).toBeGreaterThan(80);
    expect(best.fins!.count).toBeGreaterThanOrEqual(2);
    expect(best.fins!.mm3).toBeGreaterThan(500);
    expect(best.air).toEqual([]);
    expect(better(best, now)).toBe(true);
    // Fins cost their plastic: of two ways on fins the one with less wins, and one that stands by itself wins over both.
    expect(better({ ...best, fins: { count: 2, mm3: 1000, seen: 0 } }, { ...best, fins: { count: 3, mm3: 3000, seen: 0 } })).toBe(true);
    // And the marks of their tines, where they are seen: 30 of them outweigh a gram of plastic.
    expect(better({ ...best, fins: { count: 2, mm3: 1800, seen: 0 } }, { ...best, fins: { count: 2, mm3: 1000, seen: 30 } })).toBe(true);
    expect(better(lying({ stands: 'stands', costMm3: 1e6 }), best)).toBe(true);
    expect(better(best, lying({ stands: 'falls' }))).toBe(true);
  }, 120_000);
  it('does so too for a bowl whose own thin edge counts as a thin neck, and does not use up its looks on it', () => {
    // Shaped like a dish (a parabola turned round), 87 mm across, 15 deep, its wall 2 mm, rim down. On its edge the 2 mm of its wall carry it from the first layer: "a thin neck".
    const R = 43.5, deep = 15, thick = 2, round = 96, rings = 24, profile: [number, number][] = [], v: number[] = [], f: number[] = [];
    for (let j = 0; j <= rings; j++) { const r = (R * j) / rings; profile.push([r, deep * (1 - (r / R) ** 2)]); }
    for (let j = rings; j >= 0; j--) { const r = (R * j) / rings; profile.push([r, deep * (1 - (r / R) ** 2) - thick]); }
    const m = profile.length, at = (i: number, j: number): number => (i % round) * m + j;
    for (let i = 0; i < round; i++) { const w = (2 * Math.PI * i) / round; for (const [r, y] of profile) v.push(r * Math.cos(w), -(r * Math.sin(w)), y + thick); }
    for (let i = 0; i < round; i++) for (let j = 0; j + 1 < m; j++) {
      if (profile[j]![0] || profile[j + 1]![0]) f.push(at(i, j), at(i + 1, j + 1), at(i, j + 1));
      if (profile[j]![0]) f.push(at(i, j), at(i + 1, j), at(i + 1, j + 1));
    }
    const dish = connect({ positions: Float32Array.from(v), indices: Uint32Array.from(f) }), { now, best, turned, looked } = positionOf({ ...dish, hidden: new Uint8Array(dish.indices.length / 3) }, undefined, undefined, true);
    expect(now.stands).toBe('held');
    expect(turned).toBe(true);
    expect(best).toMatchObject({ stands: 'fins', why: 'neck', air: [], fins: { count: 2 } });
    expect(Math.abs(best.down[2])).toBeLessThan(0.25);
    expect(looked).toBeLessThan(10);
  }, 120_000);
  it('does not stand it there for a page that gives no fins', () => {
    const { best } = positionOf(shape(dome()));
    expect(best.stands).not.toBe('fins');
    expect(best.stands).not.toBe('falls');
    expect(best.fins).toBeUndefined();
    expect(best.heightMm).toBeLessThan(20);
  }, 60_000);
  it('gives no fins to what is not thin, to what lies, or to what they would not hold', () => {
    const flat = (m: Manifold) => { const { positions, indices } = shape(m); return { positions, indices }; };
    // A post: tall on little, but no thin part on its edge.
    expect(finsOn(flat(box(5, 5, 60)), null)).toBeNull();
    // The bowl as it lies.
    expect(finsOn(flat(dome()), null)).toBeNull();
    // A thin board on its edge gets them, also with a thin neck low down; not with one above where the tines reach.
    expect(finsOn(flat(box(60, 2, 50)), null)).toMatchObject({ count: 2 });
    expect(finsOn(flat(box(60, 2, 50)), null, 5)).toMatchObject({ count: 2 });
    expect(finsOn(flat(box(60, 2, 50)), null, 45)).toBeNull();
    // A post is never laid for fins: it is laid down.
    const { best } = positionOf(shape(box(5, 5, 60)), undefined, undefined, true);
    expect(best.stands).toBe('stands');
    expect(best.fins).toBeUndefined();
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
  it('is stood on its edge where the page gives it fins: two hold it, and nothing begins in the air there', () => {
    const { positions, indices } = petalBowl({ dropMm: 0.7 }), { best, turned } = positionOf(connect({ positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }), undefined, undefined, true);
    expect(turned).toBe(true);
    expect(best.stands).toBe('fins');
    expect(best.fins?.count).toBe(2);
    expect(best.air).toHaveLength(0);
    expect(best.heightMm).toBeGreaterThan(60);
  }, 60_000);
});
