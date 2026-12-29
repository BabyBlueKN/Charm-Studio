/** Bolts, nuts, washers and rods (W-86): each one sound solid, its thread as wide as it says, and a pair that goes together with the room it was given. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Shape3D } from 'replicad';
import { BOLT_SIZES, boltDefaults as D } from '@charm-studio/defaults';
import { boltOf, HEADS, mechSize, NUT_SHAPES, nutOf, threadArea, threadShape, washerOf, type BoltHead, type MechanicalPart, type NutShape } from '@charm-studio/document';
import { exactBounds } from '../src/occt/bounds';
import { isSound, joined, volumeOf } from '../src/occt/joining';
import { buildMechanical, threadSolid } from '../src/occt/mechParts';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);
/** Built, looked at, and freed: one sound solid of the size that `mechSize` says, standing on the plate. */
function look(p: MechanicalPart, name: string): number {
  const s = buildMechanical(p), b = exactBounds(s.wrapped), v = volumeOf(s);
  expect(isSound(s), name).toBe(true);
  expect(s.solids.length, name).toBe(1);
  expect(b.min[2], name).toBeCloseTo(0, 4);
  mechSize(p).forEach((want, d) => { const is = b.max[d]! - b.min[d]!; expect(is, `${name} ${d}`).toBeLessThan(want + 0.02); expect(is, `${name} ${d}`).toBeGreaterThan(want * 0.9 - 0.5); });
  s.delete();
  return v;
}

describe('mechanical parts', () => {
  it('the thread is as wide as its size says, less the room', () => {
    for (const size of BOLT_SIZES) for (const out of [0, -0.1, 0.15]) {
      const t = threadShape(Number(size.slice(1)), D.pitch[size], out), s = threadSolid(t, D.pitch[size], 0, 3 * D.pitch[size]), b = exactBounds(s.wrapped);
      expect(isSound(s), size).toBe(true);
      expect(volumeOf(s) / (threadArea(t) * 3 * D.pitch[size]), size).toBeCloseTo(1, 3);
      expect((b.max[0] - b.min[0]) / 2, size).toBeCloseTo(t.outer, 1);
      if (!out) { expect(2 * t.outer).toBeCloseTo(Number(size.slice(1)), 9); expect(2 * t.inner).toBeCloseTo(Number(size.slice(1)) - 1.0825 * D.pitch[size], 3); }
      s.delete();
    }
  });
  it.each(Object.keys(HEADS) as BoltHead[])('a bolt with this head is one sound solid: %s', (head) => {
    for (const size of ['M3', 'M8', 'M12'] as const) for (const lying of [false, true]) look(boltOf(size, head, { lengthMm: size === 'M12' ? 16 : 12, lying, threadMm: lying ? 6 : null }), `${size} ${head} ${lying}`);
  }, 60_000);
  it('nuts and washers of every size', () => {
    for (const size of BOLT_SIZES) {
      for (const shape of Object.keys(NUT_SHAPES) as NutShape[]) look(nutOf(size, shape), `${size} ${shape}`);
      const w = washerOf(size);
      expect(look(w, size)).toBeCloseTo((Math.PI * (w.outerMm ** 2 - w.innerMm ** 2) * w.highMm) / 4, 4);
    }
  }, 60_000);
  it('a nut goes on its bolt with exactly the room of both, and no more', () => {
    for (const size of ['M6', 'M8', 'M12'] as const) {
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
