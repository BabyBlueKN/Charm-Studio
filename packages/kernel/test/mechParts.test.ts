/** Bolts, nuts, washers and rods (W-86): each one sound solid, its thread as wide as it says, and a pair that goes together with the room it was given. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Shape3D } from 'replicad';
import { BOLT_SIZES, boltDefaults as D, THREAD_SIZES } from '@charm-studio/defaults';
import { boltOf, HEADS, mechPoints, NUT_SHAPES, nutOf, threadArea, threadShape, washerOf, type BoltHead, type MechanicalPart, type NutShape } from '@charm-studio/document';
import { isSound, joined, volumeOf } from '../src/occt/joining';
import { buildMechanical, threadSolid } from '../src/occt/mechParts';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);
const corners = (s: Shape3D): number[] => s.mesh({ tolerance: 0.02, angularTolerance: 0.3 }).vertices;
/** The furthest corner of its triangles from the middle line. */
const widest = (s: Shape3D): number => { const v = corners(s); let r = 0; for (let i = 0; i < v.length; i += 3) r = Math.max(r, Math.hypot(v[i]!, v[i + 1]!)); return r; };
/** Built, looked at, and freed: one sound solid as large as `mechPoints` says, standing on the plate. */
function look(p: MechanicalPart, name: string): number {
  const s = buildMechanical(p), v = volumeOf(s), all = corners(s), says = mechPoints(p);
  expect(isSound(s), name).toBe(true);
  expect(s.solids.length, name).toBe(1);
  for (const d of [0, 1, 2]) {
    const is = all.filter((_, i) => i % 3 === d), want = says.map((q) => q[d]!);
    let [lo, hi, low, high] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const x of is) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    for (const x of want) { low = Math.min(low, x); high = Math.max(high, x); }
    // The triangles lie on the solid, so they never reach further than it, and their corners come within their own coarseness.
    expect([lo > low - 2e-3, hi < high + 2e-3, lo < low + 0.03, hi > high - 0.03], `${name} ${d}: ${lo} to ${hi}, not ${low} to ${high}`).toEqual([true, true, true, true]);
    if (d === 2) expect(lo, name).toBeCloseTo(0, 6);
  }
  s.delete();
  return v;
}

describe('mechanical parts', () => {
  it('the thread is as wide as its size says, less the room', () => {
    for (const size of THREAD_SIZES) for (const out of size === 'M8' ? [0, -0.1, 0.15] : [0]) {
      const t = threadShape(Number(size.slice(1)), D.pitch[size], out), s = threadSolid(t, D.pitch[size], 0, 3 * D.pitch[size]);
      expect(isSound(s), size).toBe(true);
      expect(volumeOf(s) / (threadArea(t) * 3 * D.pitch[size]), size).toBeCloseTo(1, 3);
      expect(widest(s), size).toBeCloseTo(t.outer, 4);
      if (!out) { expect(2 * t.outer).toBeCloseTo(Number(size.slice(1)), 9); expect(2 * t.inner).toBeCloseTo(Number(size.slice(1)) - 1.0825 * D.pitch[size], 3); }
      s.delete();
    }
  });
  it('a thread of any length closes, just over and just under whole turns too', () => {
    const t = threadShape(8, 1.25, -0.1);
    for (const turns of [0.4, 1, 1.02, 1.98, 2, 2.0001, 2.04, 2.3, 2.96, 4.5]) {
      const s = threadSolid(t, 1.25, 1, 1 + turns * 1.25), z = corners(s).filter((_, i) => i % 3 === 2);
      expect(isSound(s), `${turns}`).toBe(true);
      expect(volumeOf(s) / (threadArea(t) * turns * 1.25), `${turns}`).toBeCloseTo(1, 3);
      expect(Math.max(...z) - Math.min(...z), `${turns}`).toBeCloseTo(turns * 1.25, 4);
      s.delete();
    }
  });
  // Each head in two sizes, once standing and once lying: all 30 were run when this was written, which takes four minutes.
  it.each((Object.keys(HEADS) as BoltHead[]).flatMap((head, i) => ([[THREAD_SIZES[i % 4]!, head, true], [THREAD_SIZES[(i + 2) % 4]!, head, false]] as const)))('a bolt is one sound solid: %s, %s, lying: %s', (size, head, lying) => {
    look(boltOf(size, head, { lengthMm: size === 'M12' ? 16 : 12, lying, threadMm: size === 'M8' ? 6 : null }), `${size} ${head}`);
  }, 60_000);
  it.each((Object.keys(NUT_SHAPES) as NutShape[]).flatMap((shape, i) => [[THREAD_SIZES[i]!, shape], [THREAD_SIZES[(i + 2) % 4]!, shape]] as const))('a nut is one sound solid: %s, %s', (size, shape) => { look(nutOf(size, shape), `${size} ${shape}`); }, 60_000);
  it('washers of every size', () => {
    for (const size of BOLT_SIZES) { const w = washerOf(size); expect(look(w, size)).toBeCloseTo((Math.PI * (w.outerMm ** 2 - w.innerMm ** 2) * w.highMm) / 4, 4); }
  });
  it('a nut goes on its bolt with exactly the room of both, and no more', () => {
    for (const size of ['M6', 'M12'] as const) {
      const n = nutOf(size, 'hex'), b = boltOf(size, 'none', { lengthMm: 30, lying: false }), pitch = D.pitch[size], bolt = threadSolid(threadShape(b.wideMm, pitch, -b.roomMm), pitch, -10, 20), nut = buildMechanical(n);
      // Moved along by what the room leaves (square to the flank, so more along the bolt), it just does not touch; a little more and it does.
      const free = (b.roomMm + n.roomMm) / Math.cos(Math.PI / 6);
      const meets = (up: number): number => { const s = bolt.clone().translate([0, 0, up]) as Shape3D, c = joined(s, nut, 'common', false), v = volumeOf(c); s.delete(); c.delete(); return v; };
      expect(meets(0), size).toBeCloseTo(0, 6);
      expect(meets(free - 0.02), size).toBeCloseTo(0, 4);
      expect(meets(-free + 0.02), size).toBeCloseTo(0, 4);
      expect(meets(free + 0.03), size).toBeGreaterThan(0.01);
      bolt.delete(); nut.delete();
    }
  }, 60_000);
});
