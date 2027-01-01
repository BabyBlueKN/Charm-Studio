import { describe, expect, it } from 'vitest';
import { finDefaults as F } from '@charm-studio/defaults';
import { finFor, type Fin, type FinAt } from '../src';

const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
const INDICES = Uint32Array.from(quads.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]));
/** A post that stands on the plate from (0, 0) to (wide, wide). */
const post = (wide = 6, high = 60) => ({ positions: Float64Array.from([[0, 0, 0], [wide, 0, 0], [wide, wide, 0], [0, wide, 0], [0, 0, high], [wide, 0, high], [wide, wide, high], [0, wide, high]].flat()), indices: INDICES });
/** A block 10 mm deep whose face at x = `wide` leans over by `by` on its way up: outward when above 0, back when below. */
const leaning = (by: number, high = 40, wide = 12) => ({ positions: Float64Array.from([[0, -5, 0], [wide, -5, 0], [wide, 5, 0], [0, 5, 0], [by, -5, high], [wide + by, -5, high], [wide + by, 5, high], [by, 5, high]].flat()), indices: INDICES });
const LAYERS = { firstMm: 0.2, layerMm: 0.2 };

/** Every corner of the fin as: along `out` from `at`, across, and up. */
function seen(fin: Fin, at: FinAt): [number, number, number][] {
  const p = fin.mesh.positions, long = Math.hypot(at.out[0], at.out[1]), ox = at.out[0] / long, oy = at.out[1] / long, all: [number, number, number][] = [];
  for (let i = 0; i < p.length; i += 3) { const dx = p[i]! - at.x, dy = p[i + 1]! - at.y; all.push([dx * ox + dy * oy, dy * ox - dx * oy, p[i + 2]!]); }
  return all;
}

describe('the fin with level tines', () => {
  it('stands beside a post with its room, and only the tines reach the post', () => {
    const at = { x: 3, y: 6, out: [0, 1] as const }, fin = finFor(post(), at, LAYERS, F)!, all = seen(fin, at);
    // The first tine has its top at 2 mm, then one every 4 mm up to 0.8 of the height.
    expect(fin.tines.map((t) => +t.at[2].toFixed(3))).toEqual([2, 6, 10, 14, 18, 22, 26, 30, 34, 38, 42, 46]);
    for (const t of fin.tines) { expect(t.at[0]).toBeCloseTo(3); expect(t.at[1]).toBeCloseTo(6); expect(t.from[1]).toBeCloseTo(6 + F.gapMm); expect(t.spanMm).toBeCloseTo(F.gapMm); expect(t.layers).toBe(2); }
    expect(fin.highMm).toBeCloseTo(46 + F.overMm);
    expect(Math.max(...all.map((v) => v[2]))).toBeCloseTo(fin.highMm);
    expect(Math.min(...all.map((v) => v[2]))).toBeCloseTo(0);
    // Nearer to the post than the room there is nothing but the tines: as wide as a tine, in the two layers below each top, and 0.6 mm into the post.
    const near = all.filter((v) => v[0] < F.gapMm - 1e-6);
    expect(near.length).toBeGreaterThan(0);
    for (const [, across, up] of near) { expect(Math.abs(across)).toBeLessThanOrEqual(F.tine.wideMm / 2 + 1e-9); expect(fin.tines.some((t) => up <= t.at[2] + 1e-9 && up >= t.at[2] - F.tine.highMm - 1e-9)).toBe(true); }
    expect(Math.min(...all.map((v) => v[0]))).toBeCloseTo(-F.tine.intoMm);
    // Two lines thick, apart from its foot.
    for (const [, across, up] of all) if (up > F.base.highMm + 1e-9 && Math.abs(across) > F.tine.wideMm / 2 + 1e-9) expect(Math.abs(across)).toBeCloseTo(F.thickMm / 2);
    expect(fin.touchMm2).toBeCloseTo(12 * F.tine.wideMm * F.tine.highMm);
  });
  it('has a flat foot that is wide, low and clear of the part', () => {
    const at = { x: 3, y: 6, out: [0, 1] as const }, fin = finFor(post(), at, LAYERS, F)!, all = seen(fin, at);
    const foot = all.filter((v) => Math.abs(v[1]) > F.thickMm / 2 + 1e-6);
    expect(Math.max(...foot.map((v) => v[2]))).toBeCloseTo(F.base.highMm);
    expect(Math.max(...foot.map((v) => Math.abs(v[1])))).toBeCloseTo(F.base.wideMm / 2, 1);
    expect(Math.min(...foot.map((v) => v[0]))).toBeGreaterThanOrEqual(F.base.clearMm - 1e-9);
    // Longer at the plate than at its top, and far more foot than the post has.
    expect(fin.longMm).toBeCloseTo(F.topMm + F.spread * fin.highMm, 0);
    expect(fin.footMm2).toBeGreaterThan(3 * 36);
    expect(fin.mm3).toBeLessThan(0.25 * 6 * 6 * 60);
  });
  it('follows a face that leans outward, with tines that stay level', () => {
    const at = { x: 12, y: 0, out: [1, 0] as const }, part = leaning(20), fin = finFor(part, at, LAYERS, F)!, all = seen(fin, at);
    expect(fin.tines.map((t) => +t.at[2].toFixed(3))).toEqual([2, 6, 10, 14, 18, 22, 26, 30]);
    // Each meets the face where its top layer has it, half a layer below its top, and is no longer than the room.
    for (const t of fin.tines) { expect(t.at[0]).toBeCloseTo(12 + 0.5 * (t.at[2] - 0.1)); expect(t.spanMm).toBeCloseTo(F.gapMm); expect(t.from[0] - t.at[0]).toBeCloseTo(F.gapMm); }
    // Nothing of the fin itself goes into the face or comes nearer than half its room.
    for (const [along, across, up] of all) if (Math.abs(across) > F.tine.wideMm / 2 + 1e-9) expect(along - 0.5 * up).toBeGreaterThan(F.gapMm / 2);
    // Every corner of a tine lies on a layer.
    for (const [along, across, up] of all) if (along - 0.5 * up < F.gapMm / 2 && Math.abs(across) <= F.tine.wideMm / 2 + 1e-9) expect(Math.abs(up / 0.2 - Math.round(up / 0.2))).toBeLessThan(1e-6);
  });
  it('never comes back toward a face that leans away, and leaves out a tine that would be too long', () => {
    const at = { x: 12, y: 0, out: [1, 0] as const }, fin = finFor(leaning(-20), at, LAYERS, F)!, all = seen(fin, at);
    // At 2 mm the face is 0.95 mm further back than at the plate; at 6 mm it is out of reach.
    expect(fin.tines).toHaveLength(1);
    expect(fin.tines[0]!.spanMm).toBeCloseTo(F.gapMm - 0.05 + 0.95);
    expect(fin.tines[0]!.spanMm).toBeLessThanOrEqual(F.tine.spanMm);
    expect(fin.highMm).toBeCloseTo(2 + F.overMm);
    for (const [along, across] of all) if (Math.abs(across) > F.tine.wideMm / 2 + 1e-9) expect(along).toBeGreaterThan(F.gapMm - 0.06);
  });
  it('is the same fin when part and place are turned, and at a corner', () => {
    const at = { x: 3, y: 6, out: [0, 1] as const }, part = post(), fin = finFor(part, at, LAYERS, F)!;
    const turned = { ...part, positions: part.positions.map((_, i) => (i % 3 === 0 ? -part.positions[i + 1]! : i % 3 === 1 ? part.positions[i - 1]! : part.positions[i]!)) };
    const other = finFor(turned, { x: -6, y: 3, out: [-1, 0] }, LAYERS, F)!;
    expect(other.mm3).toBeCloseTo(fin.mm3);
    expect(other.footMm2).toBeCloseTo(fin.footMm2);
    expect(other.tines.map((t) => [+t.at[0].toFixed(3), +t.at[1].toFixed(3), +t.at[2].toFixed(3)])).toEqual(fin.tines.map((t) => [+(-t.at[1]).toFixed(3), +t.at[0].toFixed(3), +t.at[2].toFixed(3)]));
    // At a corner, along the diagonal: the tines meet the corner itself.
    const corner = finFor(part, { x: 6, y: 6, out: [1, 1] }, LAYERS, F)!;
    expect(corner.tines).toHaveLength(12);
    for (const t of corner.tines) { expect(t.at[0]).toBeCloseTo(6, 1); expect(t.at[1]).toBeCloseTo(6, 1); expect(t.spanMm).toBeLessThan(F.gapMm + 0.5); }
  });
  it('takes other tines: one layer high, or ending at the face', () => {
    const at = { x: 3, y: 6, out: [0, 1] as const }, thin = finFor(post(), at, LAYERS, F, F.thinTine)!, touch = finFor(post(), at, LAYERS, F, F.touchTine)!;
    expect(thin.tines.every((t) => t.layers === 1)).toBe(true);
    expect(thin.touchMm2).toBeCloseTo(12 * F.thinTine.wideMm * F.thinTine.highMm);
    expect(Math.min(...seen(touch, at).map((v) => v[0]))).toBeCloseTo(-F.touchTine.intoMm);
    expect(F.touchTine.intoMm).toBeLessThan(F.tine.intoMm);
  });
  it('is not made where no tine finds the part', () => {
    expect(finFor(post(), { x: 30, y: 6, out: [0, 1] }, LAYERS, F)).toBeNull();
    expect(finFor(post(), { x: 3, y: 6, out: [0, 0] }, LAYERS, F)).toBeNull();
    expect(finFor({ positions: new Float64Array(0), indices: new Uint32Array(0) }, { x: 0, y: 0, out: [1, 0] }, LAYERS, F)).toBeNull();
    // A part lower than the first tine.
    expect(finFor(post(6, 1.5), { x: 3, y: 6, out: [0, 1] }, LAYERS, F)).toBeNull();
  });
});
