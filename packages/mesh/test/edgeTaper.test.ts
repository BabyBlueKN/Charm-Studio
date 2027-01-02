import { beforeAll, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutAlongLoop, cutTaper, loadEngine, taperShown, volume, type EdgeTaperSizes, type Engine, type TriMesh, type Vec3 } from '../src';
import { TriTree } from '../src/tree';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const D = splitterDefaults.taperCut, SHAPE = { deepMm: D.deepMm, leanDeg: D.leanDeg, gapMm: D.gapMm };
const { deepMm: _, leanDeg: _1, gapMm: _2, range: _3, ...own } = D, SIZES: EdgeTaperSizes = { ...splitterDefaults.curveCut, ...own, madeIsSkin: true, beadMm: splitterDefaults.seamBeadMm };
const meshOf = (m: Manifold) => { const g = m.getMesh(); return connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); };
const ring = (at: (a: number) => Vec3, n = 120): Vec3[] => Array.from({ length: n }, (_, i) => at((2 * Math.PI * i) / n));
/** The corners of the faces a cut made. */
const cutAt = ({ positions: p, indices: x, source }: TriMesh & { source: Int32Array }): Vec3[] => Array.from(source).flatMap((s, t) => (s < 0 ? [0, 1, 2].map((k): Vec3 => { const i = 3 * x[3 * t + k]!; return [p[i]!, p[i + 1]!, p[i + 2]!]; }) : []));

it.each(['part', 'body'] as const)('goes in from the seam at once and then is flat, the raised side on the %s', (on) => {
  const model = meshOf(engine.Manifold.cylinder(60, 10, 10, 96, true)), line = ring((a) => [10 * Math.cos(a), 10 * Math.sin(a), 3]), cut = cutTaper(engine, model, line, [0, 0, 1], on, SHAPE, SIZES);
  expect(cut.gates.passed).toBe(true);
  const [part, body] = cut.parts, raised = on === 'part' ? part : body, hollow = on === 'part' ? body : part, sign = on === 'part' ? -1 : 1;
  // The part that comes off is the first, whichever has the raised side.
  expect([part.side, body.side]).toEqual([1, -1]);
  expect(Math.max(...Array.from(part.mesh.positions).filter((_, i) => i % 3 === 2))).toBeCloseTo(30, 3);
  expect(checkMesh(engine, part.mesh).ready && checkMesh(engine, body.mesh).ready).toBe(true);
  for (const [x, y, z] of cutAt(raised.mesh)) {
    const deep = sign * (z - 3), inMm = 10 - Math.hypot(x, y);
    // Never outside the slope from the seam, and nothing deeper than the flat face.
    expect(deep).toBeLessThan(D.deepMm + 0.001);
    expect(inMm).toBeGreaterThan(Math.max(0, deep) * Math.tan((D.leanDeg * Math.PI) / 180) - 0.15);
  }
  // Most of it is flat, and the two flat faces lie nearly on each other, with more room beside the taper.
  expect(cut.floorMm2 / (Math.PI * 100)).toBeGreaterThan(0.6);
  const tree = new TriTree(hollow.mesh.positions, hollow.mesh.indices), flat = 3 + sign * D.deepMm;
  expect(tree.nearest(0, 0, flat)).toBeCloseTo(D.flatGapMm, 3);
  expect(tree.nearest(9, 0, 3 + sign * 1)).toBeCloseTo(D.gapMm, 1);
  // At the seam they touch, but for the hair the tool is wider than the line.
  expect(tree.nearest(10, 0, 3)).toBeLessThan(0.1);
  // What is shown before the cut is that, but for the hair the tool is wider.
  const shown = taperShown(line, [0, 0, 1], on, SHAPE, SIZES);
  expect(shown.point[2]).toBeCloseTo(flat, 5);
  expect(shown.flatMm2 / cut.floorMm2).toBeCloseTo(1, 1);
});

it('makes the gap beside the taper less where the skin leans in like the wall, not no cut', () => {
  const model = meshOf(engine.Manifold.sphere(20, 64).refineToLength(2)), z = -6, r = Math.sqrt(400 - 36), line = ring((a) => [r * Math.cos(a), r * Math.sin(a), z]);
  const cut = cutTaper(engine, model, line, [0, 0, 1], 'part', SHAPE, SIZES);
  expect(cut.gates.passed).toBe(true);
  expect(cut.floorGapMm).toBe(D.flatGapMm);
  expect(checkMesh(engine, cut.parts[1].mesh).shells).toBe(1);
  expect(volume(model) - cut.parts[0].volumeMm3 - cut.parts[1].volumeMm3).toBeGreaterThan(0);
});

it('is less deep where there is no room for more, and refuses where no flat face is left', () => {
  const bar = meshOf(engine.Manifold.cylinder(6, 5, 5, 64)), line = ring((a) => [5 * Math.cos(a), 5 * Math.sin(a), 2.2]);
  expect(cutTaper(engine, bar, line, [0, 0, 1], 'part', { ...SHAPE, deepMm: 3 }, SIZES).deepMm).toBeLessThan(2.2);
  const rod = meshOf(engine.Manifold.cylinder(20, 0.8, 0.8, 32));
  expect(() => cutTaper(engine, rod, ring((a) => [0.8 * Math.cos(a), 0.8 * Math.sin(a), 10]), [0, 0, 1], 'part', SHAPE, SIZES)).toThrow();
});

// A lock of hair beside the neck holds head and shoulders together outside the line (owner, 2026-12-31: "A taper has no room here").
it.each(['part', 'body'] as const)('goes outward through the groove where something beside the line holds the two together, the raised side on the %s', (on) => {
  const C = (h: number, r: number, z: number): Manifold => engine.Manifold.cylinder(h, r, r, 96).translate([0, 0, z]), lock = engine.Manifold.cube([0.8, 3, 4], true).translate([8.9, 0, 1.5]);
  const model = meshOf(C(20, 14, -20).add(C(20, 8, -1)).add(C(20, 14, 3)).add(lock)), line = ring((a) => [8 * Math.cos(a), 8 * Math.sin(a), 1]), around = { ...splitterDefaults.edgeCut.groove, ...splitterDefaults.edgeCut.clean };
  // Cuts from before, which have no way round it, are refused as they were.
  expect(() => cutTaper(engine, model, line, [0, 0, 1], on, SHAPE, SIZES)).toThrow(/does not come free/);
  const cut = cutTaper(engine, model, line, [0, 0, 1], on, SHAPE, { ...SIZES, around });
  expect(cut.gates.passed).toBe(true);
  expect(cut.deepMm).toBe(D.deepMm);
  // Two parts in one piece each, as tall as they should be, with nothing between them but the room of the taper.
  const high = (m: TriMesh): number[] => Array.from(m.positions).filter((_, i) => i % 3 === 2), [head, body] = cut.parts;
  for (const q of [head, body]) { const c = checkMesh(engine, q.mesh); expect([c.ready, c.shells]).toEqual([true, 1]); }
  expect(Math.max(...high(head.mesh))).toBeCloseTo(23, 2);
  expect(Math.min(...high(body.mesh))).toBeCloseTo(-20, 2);
  expect(volume(model) - head.volumeMm3 - body.volumeMm3).toBeLessThan(0.03 * volume(model));
  expect(volume(model) - head.volumeMm3 - body.volumeMm3).toBeGreaterThan(0);
});

it('stays on the line beside a notch, less deep, and does not go outward there', () => {
  const post = engine.Manifold.cylinder(40, 8, 8, 96, true), model = meshOf(post.subtract(engine.Manifold.cube([2, 3, 1.5], true).translate([7.1, 0, -0.85]))), line = ring((a) => [8 * Math.cos(a), 8 * Math.sin(a), 1]);
  const around = { ...splitterDefaults.edgeCut.groove, ...splitterDefaults.edgeCut.clean }, was = cutTaper(engine, model, line, [0, 0, 1], 'part', SHAPE, SIZES), now = cutTaper(engine, model, line, [0, 0, 1], 'part', SHAPE, { ...SIZES, around });
  expect(was.deepMm).toBeLessThan(D.deepMm);
  expect([now.deepMm, now.seamOffMm]).toEqual([was.deepMm, was.seamOffMm]);
  expect(now.seamOffMm).toBeLessThan(0.05);
});

it('checks each groove wall once when neither leaves enough floor', () => {
  const model = meshOf(engine.Manifold.cylinder(20, 5, 5, 32, true)), line = ring((a) => [5 * Math.cos(a), 5 * Math.sin(a), 0], 32);
  let floors = 0, sheets = 0;
  const sizes = { ...SIZES, get leastFloorMm2() { floors++; return 1000; } };
  const groove = { ...splitterDefaults.edgeCut.groove, get riseDeg() { sheets++; return splitterDefaults.edgeCut.groove.riseDeg; } };
  expect(() => cutAlongLoop(engine, model, line, sizes, [0, 0, 1], true, groove)).toThrow(/too small/);
  expect(floors).toBe(2);
  expect(sheets).toBe(1);
});
it('rejects a crossing before computing wall slopes or trying more depths', () => {
  const model = meshOf(engine.Manifold.cylinder(20, 5, 5, 32, true)), line = ring((a) => [5 * Math.cos(a), 5 * Math.sin(2 * a), 0], 32);
  let projections = 0;
  const counted = { ...engine, get CrossSection() { projections++; return engine.CrossSection; } };
  expect(() => cutTaper(counted, model, line, [0, 0, 1], 'body', SHAPE, SIZES)).toThrow(/crosses itself/);
  expect(projections).toBe(1);
});
