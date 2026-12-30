/**
 * Whether gears run together (W-86, docs/design/MECHANICAL.md). The outline of one is turned through a whole tooth beside the other: they never
 * overlap, and what the second can turn while the first stands still is the room they were given, no more.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { gearFor, gearMeasures, gearOf, gearOutline, gearPair, gearTwist, outlinePoints, pairPlace, rackLean, type GearForm, type GearPart } from '@charm-studio/document';
import { loadEngine, type Engine } from '@charm-studio/mesh';

type Flat = InstanceType<Engine['CrossSection']>;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const DEG = 180 / Math.PI;
/** What is filled, of one gear; a ring gets its rim. */
function flat(p: GearPart): Flat {
  const c = new engine.CrossSection([outlinePoints(gearOutline(p), 14)], 'Positive');
  if (p.form !== 'ring') return c;
  const rim = engine.CrossSection.circle(gearMeasures(p).foot + p.rimMm, 200), out = rim.subtract(c);
  rim.delete(); c.delete();
  return out;
}
interface Run { most: number; least: number; overlap: number; worst: number }
/** Turns `a` through one tooth with `b` where the app puts it, at the height `z`. `worst`: the largest area where both are at once, mm²; `least` and `most`: the play, along the line on which they push. */
function run(a: GearPart, b: GearPart, z = 0, steps = 5, withPlay = true): Run {
  const pair = gearPair(a, b), at = pairPlace(a, b);
  if (typeof pair === 'string' || typeof at === 'string') throw new Error(String(pair));
  const A = flat(a), B = flat(b), g = gearMeasures(a), h = gearMeasures(b), near = engine.CrossSection.square([12 * a.moduleMm, 24 * a.moduleMm], true).translate([g.pitch, 0]);
  const spin = (c: Flat, deg: number, x: number, y: number): Flat => { const r = c.rotate(deg), t = r.translate([x, y]); r.delete(); return t; };
  /** The second gear when the first turned by `w` radians; `slip`: so much further, as a way along the base circle or the bar, mm. */
  const other = (w: number, slip: number): Flat => b.form === 'rack' ? spin(B, at.turnDeg, at.x, at.y + rackLean(b, z) + g.pitch * w + slip / Math.cos(g.alpha))
    : spin(B, at.turnDeg + (gearTwist(b, z) + ((b.form === 'ring' ? 1 : -1) * w * g.pitch) / h.pitch + slip / h.base) * DEG, at.x, at.y);
  const area = (w: number, slip: number): number => { const s = spin(A, (w + gearTwist(a, z)) * DEG, 0, 0), n = s.intersect(near), o = other(w, slip), c = n.intersect(o), v = c.area(); for (const q of [s, n, o, c]) q.delete(); return v; };
  let worst = 0, least = Infinity, most = 0;
  for (let i = 0; i < steps; i++) {
    const w = (2 * Math.PI * i) / steps / a.teeth, until = (way: 1 | -1): number => { let free = 0, held = a.moduleMm; for (let k = 0; k < 9; k++) { const mid = (free + held) / 2; if (area(w, way * mid) > 1e-5 * a.moduleMm ** 2) held = mid; else free = mid; } return (free + held) / 2; };
    worst = Math.max(worst, area(w, 0));
    if (!withPlay) continue;
    const play = until(1) + until(-1);
    least = Math.min(least, play); most = Math.max(most, play);
  }
  for (const q of [A, B, near]) q.delete();
  return { worst, least, most, overlap: pair.overlap };
}
/** Both sides of a tooth of both gears stand back; that lies square to the tooth, so with slanted teeth it is a little more across the shaft. */
const given = (a: GearPart): number => (4 * a.roomMm) / Math.sqrt(1 - (Math.sin(gearMeasures(a).beta) * Math.cos(a.angleDeg / DEG)) ** 2);
const PAIRS: [number, GearForm, number][] = [[20, 'wheel', 40], [8, 'wheel', 12], [8, 'wheel', 10], [8, 'wheel', 40], [10, 'wheel', 12], [12, 'wheel', 60], [17, 'wheel', 17], [30, 'wheel', 90], [20, 'ring', 48], [17, 'ring', 27], [12, 'ring', 48], [10, 'ring', 24], [38, 'ring', 48], [20, 'rack', 12], [8, 'rack', 5], [60, 'rack', 13]];

describe('gears run together', () => {
  it.each(PAIRS)('%i teeth with a %s of %i: never in each other, and no more play than the room', (teeth, form, many) => {
    for (const slant of ['straight', 'slanted'] as const) {
      const a = gearOf('wheel', { teeth, slant, hole: 'none' }), b = gearFor(a, form, many), room = given(a), what = `${teeth} ${form} ${many} ${slant}`;
      // Slanted teeth lean the same way in both only when they still fit higher up.
      for (const z of slant === 'slanted' ? [0, 5.3] : [0]) {
        const r = run(a, b, z);
        expect(r.worst, what).toBe(0);
        expect(r.least, what).toBeGreaterThan(room - 0.05);
        expect(r.most, what).toBeLessThan(room + 0.02);
        expect(r.overlap, what).toBeGreaterThan(1);
      }
    }
  }, 60_000);
  it('other tooth sizes, pressure angles and rooms, and arrows', () => {
    for (const keep of [{ moduleMm: 1 }, { moduleMm: 4, roomMm: 0.1 }, { angleDeg: 25 }, { angleDeg: 14.5, teeth: 34 }, { slant: 'arrow' as const, slantDeg: 25, wideMm: 10 }]) {
      const a = gearOf('wheel', { ...keep, hole: 'none' }), r = run(a, gearFor(a, 'wheel', 35), 7);
      expect(r.worst).toBe(0);
      expect(Math.abs(r.most - given(a)), JSON.stringify(keep)).toBeLessThan(0.02);
    }
  }, 60_000);
  it('what is allowed never runs into each other, also with odd angles and teeth that stand out oddly', () => {
    let ran = 0, refused = 0;
    for (const angleDeg of [14.5, 20, 25, 30]) for (const [teeth, form, many] of [[8, 'wheel', 12], [9, 'wheel', 30], [16, 'wheel', 16], [14, 'ring', 24], [20, 'ring', 30], [60, 'ring', 70], [9, 'ring', 40], [9, 'rack', 5]] as const) for (const shift of [null, 0, -0.3, 0.3]) {
      const a = gearOf('wheel', { teeth, angleDeg, hole: 'none', roomMm: 0.02, ...(shift !== null && { shift }) }), b = gearFor(a, form, many);
      if (typeof gearPair(a, b) === 'string') { refused++; continue; }
      ran++;
      expect(run(a, b, 0, 7, false).worst, `${angleDeg} ${teeth} ${form} ${many} ${shift}`).toBeLessThan(1e-4);
    }
    expect(ran).toBeGreaterThan(40);
    expect(refused).toBeGreaterThan(5);
  }, 120_000);
  it('the way back gives the same place: a wheel for its ring and for its bar', () => {
    for (const form of ['ring', 'rack'] as const) {
      const wheel = gearOf('wheel', { teeth: 20 }), b = gearFor(wheel, form, form === 'ring' ? 48 : 12), there = pairPlace(wheel, b), back = pairPlace(b, gearFor(b, 'wheel', 20));
      if (typeof there === 'string' || typeof back === 'string') throw new Error('no pair');
      expect(back.turnDeg).toBe(-there.turnDeg || 0);
      const t = (-there.turnDeg / DEG), x = -(there.x * Math.cos(t) - there.y * Math.sin(t)), y = -(there.x * Math.sin(t) + there.y * Math.cos(t));
      expect([back.x, back.y]).toEqual([expect.closeTo(x, 9), expect.closeTo(y, 9)]);
    }
  });
});
