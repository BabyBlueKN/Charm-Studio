import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults } from '@charm-studio/defaults';
import { connect, cutAtPlane, fitsPlate, loadEngine, suggestCut, type Engine } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const partOf = (m: Manifold) => { const g = m.getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); return { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) }; };
const sizes = { ...splitterDefaults.wayUp, ...splitterDefaults.autoSplit }, plate = { widthMm: 256, depthMm: 256, heightMm: 256 };
const sizeOf = (p: Float32Array): [number, number, number] => [0, 1, 2].map((k) => p.reduce((h, v, i) => (i % 3 === k ? Math.max(h, v) : h), -Infinity) - p.reduce((h, v, i) => (i % 3 === k ? Math.min(h, v) : h), Infinity)) as [number, number, number];

describe('the automatic split', () => {
  it('leaves a part alone that fits and needs no support', () => {
    expect(suggestCut(engine, partOf(engine.Manifold.cube([60, 60, 60])), plate, sizes)).toEqual({ idea: null, fits: true });
  });
  it('cuts what is too big so that both pieces fit', () => {
    const bar = partOf(engine.Manifold.cube([400, 60, 50])), { idea, fits } = suggestCut(engine, bar, plate, sizes);
    expect(fits).toBe(false);
    expect(idea).toMatchObject({ why: 'size', plane: { normal: [1, 0, 0] } });
    for (const p of cutAtPlane(engine, bar, idea!.plane).parts) expect(fitsPlate(sizeOf(p.mesh.positions), plate)).toBe(true);
  });
  it('goes for the fewest pieces when one cut is not enough', () => {
    // Two halves of 250 would need four.
    const bar = partOf(engine.Manifold.cube([500, 60, 50])), small = { widthMm: 180, depthMm: 180, heightMm: 180 }, { idea } = suggestCut(engine, bar, small, sizes);
    expect(cutAtPlane(engine, bar, idea!.plane).parts.map((p) => Math.ceil(sizeOf(p.mesh.positions)[0] / 180)).sort()).toEqual([1, 2]);
  });
  // A ball needs support under it whichever way it lies; two pieces on their flat sides need none.
  const ball = (): Manifold => engine.Manifold.sphere(40, 96);
  it('cuts a ball to save its support, from front to back and not through the front', () => {
    const { idea, fits } = suggestCut(engine, partOf(ball()), plate, sizes);
    expect(fits).toBe(true);
    expect(idea).toMatchObject({ why: 'support', plane: { normal: [0, 1, 0] } });
    // A cap is enough: what is left leans over by less than 50 degrees everywhere (40 * sin 50 = 31).
    expect(Math.abs(idea!.plane.point[1])).toBeLessThan(31);
    expect(idea!.beforeMm3).toBeGreaterThan(5000);
    expect(idea!.afterMm3).toBeLessThan(0.2 * idea!.beforeMm3);
  });
  it('makes no seam that costs more than it saves', () => {
    expect(suggestCut(engine, partOf(ball()), plate, { ...sizes, seamMm3: 1000 }).idea).toBeNull();
  });
  it('keeps away from painted details', () => {
    // The sides of the ball are full of fine stripes, so that a cut from side to side would go through them.
    const m = partOf(ball().refineToLength(3)), n = m.source.length, colours = new Uint8Array(3 * n);
    for (let t = 0; t < n; t++) colours.fill(Math.abs(m.positions[3 * m.indices[3 * t]!]!) > 15 && t % 2 ? 255 : 30, 3 * t, 3 * t + 3);
    const { idea } = suggestCut(engine, m, plate, { ...sizes, detailTimes: 100, frontTimes: 1 }, colours);
    expect(idea === null || idea.plane.normal[0] === 1).toBe(true);
  });
});
