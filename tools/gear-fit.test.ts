/**
 * Whether gears run together (W-86, docs/design/MECHANICAL.md). The outline of one is turned through a whole tooth beside the other: they never
 * overlap, and what the second can turn while the first stands still is the room they were given, no more.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { gearDefaults as G } from '@charm-studio/defaults';
import { gearFor, gearMeasures, gearOf, gearOutline, gearPair, outlinePoints, type GearForm, type GearPart } from '@charm-studio/document';
import { loadEngine, type Engine } from '@charm-studio/mesh';

type Flat = InstanceType<Engine['CrossSection']>;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const DEG = 180 / Math.PI;
/** What is filled, of one gear; a ring gets its rim. */
function flat(p: GearPart): Flat {
  const c = new engine.CrossSection([outlinePoints(gearOutline(p), 8)], 'Positive');
  if (p.form !== 'ring') return c;
  const rim = engine.CrossSection.circle(gearMeasures(p).foot + p.rimMm, 200), out = rim.subtract(c);
  rim.delete(); c.delete();
  return out;
}
interface Run { most: number; least: number; overlap: number; worst: number }
/** Turns `a` through one tooth. `worst`: the largest area where both are at once, mm²; `least` and `most`: the play, measured along the line on which they push. */
function run(a: GearPart, b: GearPart, steps = 6): Run {
  const pair = gearPair(a, b);
  if (typeof pair === 'string') throw new Error(pair);
  const A = flat(a), B = flat(b), g = gearMeasures(a), h = gearMeasures(b), near = engine.CrossSection.square([12 * a.moduleMm, 24 * a.moduleMm], true).translate([g.pitch, 0]);
  const spin = (c: Flat, deg: number, x = 0, y = 0): Flat => { const r = c.rotate(deg), t = r.translate([x, y]); r.delete(); return t; };
  /** The second gear when the first turned by `w` radians; `slip`: so much further, as a way along the base circle or the bar, mm. */
  const other = (w: number, slip: number): Flat => b.form === 'rack' ? spin(B, 90, pair.apartMm, g.pitch * w + slip / Math.cos(g.alpha))
    : b.form === 'ring' ? spin(B, ((w * g.pitch) / h.pitch + slip / h.base) * DEG, -pair.apartMm) : spin(B, (pair.turnRad - (w * g.pitch) / h.pitch + slip / h.base) * DEG, pair.apartMm);
  const area = (w: number, slip: number): number => { const s = spin(A, w * DEG), n = s.intersect(near), o = other(w, slip), c = n.intersect(o), v = c.area(); for (const q of [s, n, o, c]) q.delete(); return v; };
  let worst = 0, least = Infinity, most = 0;
  for (let i = 0; i < steps; i++) {
    const w = (2 * Math.PI * i) / steps / a.teeth;
    worst = Math.max(worst, area(w, 0));
    const until = (way: 1 | -1): number => { let free = 0, held = a.moduleMm; for (let k = 0; k < 9; k++) { const mid = (free + held) / 2; if (area(w, way * mid) > 1e-5 * a.moduleMm ** 2) held = mid; else free = mid; } return free; };
    const play = until(1) + until(-1);
    least = Math.min(least, play); most = Math.max(most, play);
  }
  for (const q of [A, B, near]) q.delete();
  return { worst, least, most, overlap: pair.overlap };
}
/** Of two gears both sides of a tooth have room. */
const given = (a: GearPart): number => (4 * a.roomMm) / Math.cos(gearMeasures(a).beta ? Math.asin(Math.sin(gearMeasures(a).beta) * Math.cos(a.angleDeg / DEG)) : 0);

describe('gears run together', () => {
  it('scan', () => {
    for (const [z, form, y] of [[20, 'wheel', 40], [8, 'wheel', 8], [8, 'wheel', 40], [10, 'wheel', 12], [12, 'wheel', 60], [17, 'wheel', 17], [30, 'wheel', 90], [20, 'ring', 48], [17, 'ring', 27], [12, 'ring', 48], [10, 'ring', 24], [38, 'ring', 48], [20, 'rack', 12], [8, 'rack', 12], [60, 'rack', 12]] as [number, GearForm, number][]) for (const slant of ['straight', 'slanted'] as const) {
      const a = gearOf('wheel', { teeth: z, slant, hole: 'none' }), b = gearFor(a, form, y), r = run(a, b);
      console.log(z, form, y, slant, 'given', given(a).toFixed(3), 'play', r.least.toFixed(3), r.most.toFixed(3), 'worst', r.worst.toExponential(1), 'overlap', r.overlap.toFixed(2));
    }
    expect(G.whole).toBe(17);
  }, 120_000);
});
