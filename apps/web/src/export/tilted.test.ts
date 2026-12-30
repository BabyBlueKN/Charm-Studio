/** A figure tilted so that less of it hangs: the way that helps, how far, and none where it does not stand or nothing is won. */
import { describe, expect, it } from 'vitest';
import { tiltDefaults } from '@charm-studio/defaults';
import { tiltOf, tiltedDown, type TiltLayers } from './tilted';

/** A made-up figure as broad as `wide` all the way up: a skirt, `deep` to the front and to the back where it stands, a body, and a head with a chin that leans out to the front (-Y) by `chin`, and to the back by `back`. `steep`: so much it goes out behind over all its height. */
function figure(chin: number, back = 0, deep = 33, steep = 0, wide = 40): { positions: Float32Array; indices: Uint32Array } {
  const p: number[] = [], t: number[] = [], up = [[0, -deep, deep], [50, -12, 12], [72, -12, 12], [72 + 0.36 * Math.max(chin, back, 1), -12 - chin, 12 + back], [100, -12 - chin, 12 + back + steep]] as const;
  // Of each height four corners: left and right in front, left and right behind.
  const at = up.map(([z, a, b]) => [[-1, a], [1, a], [-1, b], [1, b]].map(([x, y]) => p.push((x! * wide) / 2, y!, z) / 3 - 1)), quad = (a: number, b: number, c: number, d: number): void => void t.push(a, b, c, a, c, d);
  at.slice(1).forEach((o, k) => { const u = at[k]!; quad(u[0]!, u[1]!, o[1]!, o[0]!); quad(u[3]!, u[2]!, o[2]!, o[3]!); quad(u[2]!, u[0]!, o[0]!, o[2]!); quad(u[1]!, u[3]!, o[3]!, o[1]!); });
  quad(at[0]![2]!, at[0]![3]!, at[0]![1]!, at[0]![0]!);
  quad(at[4]![0]!, at[4]![1]!, at[4]![3]!, at[4]![2]!);
  return { positions: Float32Array.from(p), indices: Uint32Array.from(t) };
}
const usual: TiltLayers = { usualMm: 0.2, nozzleMm: 0.4, gapMm: 0.2 }, upright: [number, number, number] = [0, 0, -1];

describe('a tilt for a whole figure', () => {
  it('leans a figure back when its chin leans out, as far as that helps, and says how much hangs then', () => {
    const t = tiltOf(figure(14), upright, usual)!;
    expect(t).toMatchObject({ way: 'back', deg: 25 });
    expect(t.down).toEqual(tiltedDown(25));
    // Its face is the middle of it, not all of its breadth. The two triangles of the chin are cut by that in the middle of each.
    expect(t.now.all).toBeCloseTo(40 * 14 * Math.hypot(1, 0.36), 0);
    expect(t.now.face).toBeGreaterThan(tiltDefaults.gainMm2);
    expect(t.then).toEqual({ face: 0, all: 0 });
    expect(t.lever).toBeLessThanOrEqual(tiltDefaults.foot.lever);
    expect(t.reachMm).toBeGreaterThan(0);
  });
  it('leans it forward when what hangs is behind', () => expect(tiltOf(figure(0, 14), upright, usual)).toMatchObject({ way: 'forward', deg: 25, now: { face: 0 }, then: { all: 0 } }));
  it('needs less of a tilt with fine layers there', () => {
    expect(tiltOf(figure(14), upright, { ...usual, fine: { fromMm: 60, mm: 0.08 } })).toMatchObject({ way: 'back', deg: 5, then: { all: 0 } });
    // Fine layers that begin above the chin are of no use to it.
    expect(tiltOf(figure(14), upright, { ...usual, fine: { fromMm: 90, mm: 0.08 } })!.deg).toBe(25);
  });
  it('is not offered where little is won: nothing hangs, or more hangs behind then than is won at the face', () => {
    expect(tiltOf(figure(0), upright, usual)).toBeNull();
    expect(tiltOf(figure(14, 0, 33, 20), upright, usual)).toBeNull();
  });
  it('is not offered where it would not stand: on a narrow foot only the tilt that stands is', () => {
    const slim = tiltOf(figure(14, 0, 14), upright, usual);
    expect(slim === null || slim.deg < 25).toBe(true);
    if (slim) expect(slim.lever).toBeLessThanOrEqual(tiltDefaults.foot.lever);
  });
  it('is not offered for one that lies, or has nothing flat to stand on', () => {
    expect(tiltOf(figure(14), [0, 1, 0], usual)).toBeNull();
    const { positions, indices } = figure(14);
    expect(tiltOf({ positions: Float32Array.from(positions, (v, i) => (i % 3 === 2 && v === 0 ? positions[i - 1]! / 3 : v)), indices }, upright, usual)).toBeNull();
  });
});
