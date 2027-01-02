import { beforeAll, expect, it, vi } from 'vitest';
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
  const bar = meshOf(engine.Manifold.cylinder(7, 5, 5, 64)), line = ring((a) => [5 * Math.cos(a), 5 * Math.sin(a), 3.2]);
  expect(cutTaper(engine, bar, line, [0, 0, 1], 'part', { ...SHAPE, deepMm: 3 }, SIZES).deepMm).toBe(1.5);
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
  // As it was made before the wall behind it was measured, of which there is none here.
  const { wallMm: _w, ...before } = SIZES, around = { ...splitterDefaults.edgeCut.groove, ...splitterDefaults.edgeCut.clean }, was = cutTaper(engine, model, line, [0, 0, 1], 'part', SHAPE, before), now = cutTaper(engine, model, line, [0, 0, 1], 'part', SHAPE, { ...before, around });
  expect(was.deepMm).toBeLessThan(D.deepMm);
  expect([now.deepMm, now.seamOffMm]).toEqual([was.deepMm, was.seamOffMm]);
  expect(now.seamOffMm).toBeLessThan(0.05);
  // A new cut has no joint that opens into the notch: the side that slides in is on the body.
  expect(() => cutTaper(engine, model, line, [0, 0, 1], 'part', SHAPE, { ...SIZES, around })).toThrow(/too thin behind this line/);
  expect(cutTaper(engine, model, line, [0, 0, 1], 'body', SHAPE, { ...SIZES, around }).deepMm).toBe(D.deepMm);
});

/** How much material lies under the flat face of the hollow side, straight down, where it is thinnest: 0 where it goes through. Read off the finished part. */
function floorLeft({ positions, indices }: TriMesh, reach: number, top: number, rim: number): number {
  const tree = new TriTree(positions, indices);
  let least = Infinity;
  for (let i = 0; i < 200; i++) {
    const r = rim * Math.sqrt((i + 0.5) / 200), a = 2.399963 * i, met: [number, number][] = [];
    tree.ray([r * Math.cos(a), r * Math.sin(a), top], [0, 0, -1], (_, mm, side) => { met.push([mm, side]); }, reach);
    met.sort((m, n) => m[0] - n[0]);
    least = Math.min(least, met.length ? met.slice(0, 2).reduce((mm, [d, side]) => mm + side * d, 0) : 0);
  }
  return least;
}
// A taper near the bottom of a figure went through it, or left a skin of 0.06 mm (found 2027-01-01): the room in the joint is taken away after the division was checked.
it.each([1.6, 2.16, 2.5, 3.25, 3.4, 4])('leaves a wall under the hollow side, or refuses: a line %s mm over the bottom', (low) => {
  const model = meshOf(engine.Manifold.cylinder(low + 12, 10, 10, 64)), line = ring((a) => [10 * Math.cos(a), 10 * Math.sin(a), low], 64), least = D.wallMm;
  let cut: ReturnType<typeof cutTaper> | null = null;
  try { cut = cutTaper(engine, model, line, [0, 0, 1], 'part', SHAPE, SIZES); } catch (e) { expect(String(e)).toContain('thin'); }
  // Less deep where that leaves enough; the full depth from 2 + 0.1 + 1.2 mm on.
  expect(cut?.deepMm ?? null).toBe(low < 2.3 ? null : low < 2.8 ? 1 : low < 3.3 ? 1.5 : 2);
  if (cut) expect(floorLeft(cut.parts[1].mesh, 50, low + 1, 7)).toBeGreaterThan(least - 1e-3);
  // The side that slides in on the body has all the room there is over the line.
  const other = cutTaper(engine, model, line, [0, 0, 1], 'body', SHAPE, SIZES), [part, body] = other.parts;
  expect(other.deepMm).toBe(D.deepMm);
  expect(checkMesh(engine, part.mesh).ready && checkMesh(engine, body.mesh).ready).toBe(true);
  expect(Math.min(...Array.from(body.mesh.positions).filter((_, i) => i % 3 === 2))).toBeCloseTo(0, 5);
});

// The elbow of a figure: the skin leaned in nearly as the wall did, and a strip of the joint was seen on the outside of the arm (found 2027-01-01).
it('leans the wall in further where the joint would be seen from outside beside the seam', () => {
  const lean = Math.tan((43 * Math.PI) / 180), limb = meshOf(engine.Manifold.cylinder(40, 8, 8, 96, true).warp((q) => { q[0] = q[0]! + lean * q[2]!; })), line = ring((a) => [8 * Math.cos(a), 8 * Math.sin(a), 0]);
  // How far below the line skin of the lower part is gone.
  const gone = ({ parts }: ReturnType<typeof cutTaper>): number => {
    const tree = new TriTree(parts[1].mesh.positions, parts[1].mesh.indices);
    let low = 0;
    for (let a = 0; a < 2 * Math.PI; a += 0.05) for (let z = 0; z < 3; z += 0.05) if (tree.nearest(8 * Math.cos(a) - lean * z, 8 * Math.sin(a), -z) > 0.05) low = Math.max(low, z);
    return low;
  };
  const { openMm2: _, ...before } = SIZES;
  expect(gone(cutTaper(engine, limb, line, [0, 0, 1], 'part', SHAPE, before))).toBeGreaterThan(1.5);
  const now = cutTaper(engine, limb, line, [0, 0, 1], 'part', SHAPE, SIZES);
  expect(gone(now)).toBeLessThan(0.7);
  expect(now.gates.passed).toBe(true);
});
// The ankle of a figure: a line of 18 mm, and 2.8 mm2 of the joint to be seen on the front of the foot, as much as is let pass round a waist (2027-01-01).
it.each([[3, 28], [5, 32], [5, 35]])('lets less of the joint be seen on a short line: a limb of %s mm radius that slants by %s degrees', (r, deg) => {
  const lean = Math.tan((deg * Math.PI) / 180), limb = meshOf(engine.Manifold.cylinder(30, r, r, 96, true).warp((q) => { q[0] = q[0]! + lean * q[2]!; })), { parts } = cutTaper(engine, limb, ring((a) => [r * Math.cos(a), r * Math.sin(a), 0]), [0, 0, 1], 'part', SHAPE, SIZES);
  const tree = new TriTree(parts[1].mesh.positions, parts[1].mesh.indices);
  for (let a = 0; a < 2 * Math.PI; a += 0.05) expect(tree.nearest(r * Math.cos(a) - lean * 0.9, r * Math.sin(a), -0.9)).toBeLessThan(0.05);
});
// On a figure of 1.1 million triangles the engine ran out of memory, as every try that failed kept what it had made until the last one (found 2027-01-01).
it('gives back what a try made as soon as it fails', () => {
  const C = (h: number, r: number, z: number): Manifold => engine.Manifold.cylinder(h, r, r, 96).translate([0, 0, z]), lock = engine.Manifold.cube([3, 3, 4], true).translate([10, 0, 1.5]);
  const model = meshOf(C(20, 14, -20).add(C(20, 8, -1)).add(C(20, 14, 3)).add(lock)), line = ring((a) => [8 * Math.cos(a), 8 * Math.sin(a), 1]), made: Manifold[] = [], most: number[] = [];
  const all = Object.getPrototypeOf(engine.Manifold.cube()) as Manifold, { split } = all, spy = vi.spyOn(all, 'split').mockImplementation(function (this: Manifold, cutter: Manifold) {
    most.push(made.filter((m) => !(m as unknown as { isDeleted(): boolean }).isDeleted()).length);
    const halves = split.call(this, cutter);
    made.push(...halves);
    return halves;
  });
  try { expect(() => cutTaper(engine, model, line, [0, 0, 1], 'part', SHAPE, SIZES)).toThrow(); } finally { spy.mockRestore(); }
  expect(most.length).toBeGreaterThan(3);
  expect(Math.max(...most)).toBe(0);
});
/** The engine with every solid that it makes written down. */
function counted(): { engine: Engine; left: () => number; made: () => number; done: () => void } {
  const all: Manifold[] = [], Real = engine.Manifold, isOne = (v: unknown): v is Manifold => v instanceof Real, note = <T>(v: T): T => { for (const q of Array.isArray(v) ? v : [v]) if (isOne(q) && !all.includes(q)) all.push(q); return v; };
  const sample = Real.cube(), proto = Object.getPrototypeOf(sample) as Record<string, unknown>, was = new Map<string, unknown>();
  sample.delete();
  for (const name of Object.getOwnPropertyNames(proto)) {
    const f = proto[name];
    if (typeof f !== 'function' || ['constructor', 'delete', 'deleteLater', 'isDeleted', 'isAliasOf', 'clone'].includes(name)) continue;
    was.set(name, f);
    proto[name] = function (this: unknown, ...given: unknown[]): unknown { return note(f.apply(this, given)); };
  }
  const Manifold = new Proxy(Real, {
    construct: (to, given) => note(Reflect.construct(to, given) as object),
    get: (to, name) => { const f = Reflect.get(to, name) as unknown; return typeof f === 'function' && name !== 'prototype' ? (...given: unknown[]): unknown => note((f as (...g: unknown[]) => unknown).apply(to, given)) : f; },
  });
  return { engine: { ...engine, Manifold }, made: () => all.length, left: () => all.filter((q) => !(q as unknown as { isDeleted(): boolean }).isDeleted()).length, done: () => { for (const [name, f] of was) proto[name] = f; } };
}
it.each(['part', 'body'] as const)('a good cut leaves nothing behind in the engine, the raised side on the %s', (on) => {
  const model = meshOf(engine.Manifold.cylinder(60, 10, 10, 96, true)), line = ring((a) => [10 * Math.cos(a), 10 * Math.sin(a), 3]), count = counted();
  try { cutTaper(count.engine, model, line, [0, 0, 1], on, SHAPE, SIZES); } finally { count.done(); }
  expect(count.made()).toBeGreaterThan(20);
  expect(count.left()).toBe(0);
});
it.each([5, 3])('a step kept before walls were measured goes round a rod of %s corners the way it went then', (corners) => {
  const { wallMm: _w, openMm2: _o, ...kept } = SIZES, around = { ...splitterDefaults.edgeCut.groove, ...splitterDefaults.edgeCut.clean }, before = { ...kept, around }, { less: _l, leastDeepMm: _d, around: _a, ...rest } = before, few = ring((a): Vec3 => [14 * Math.cos(a), 14 * Math.sin(a), 15], corners);
  const model = meshOf(engine.Manifold.cylinder(27, 14, 14, corners)), line = few.flatMap((q, i) => Array.from({ length: 5 }, (_, k): Vec3 => { const r = few[(i + 1) % corners]!; return [q[0] + (k / 5) * (r[0] - q[0]), q[1] + (k / 5) * (r[1] - q[1]), 15]; }));
  const sizes = { ...rest, marginMm: SHAPE.deepMm, wallDeg: SHAPE.leanDeg, gapMm: SHAPE.gapMm }, now = cutTaper(engine, model, line, [0, 0, 1], 'part', SHAPE, before);
  // In even steps the two stay joined at a corner; the next way there was is the one outward from the line.
  expect(() => cutAlongLoop(engine, model, line, sizes, [0, 0, 1], true)).toThrow();
  const then = cutAlongLoop(engine, model, line, sizes, [0, 0, 1], true, around);
  for (const k of [0, 1] as const) expect([now.parts[k].mesh.positions, now.parts[k].mesh.indices]).toEqual([then.parts[k].mesh.positions, then.parts[k].mesh.indices]);
});
it('a cut kept before walls were measured is made again as it was', () => {
  const { wallMm: _w, ...before } = SIZES, model = meshOf(engine.Manifold.cylinder(14.16, 10, 10, 64)), line = ring((a) => [10 * Math.cos(a), 10 * Math.sin(a), 2.16], 64);
  expect(cutTaper(engine, model, line, [0, 0, 1], 'part', SHAPE, before).deepMm).toBe(D.deepMm);
});

it.each([[4, 'part'], [4, 'body'], [3, 'part'], [5, 'part']] as const)('follows a line of %s corners, as the same line with many points, the raised side on the %s', (corners, on) => {
  const model = meshOf(engine.Manifold.cylinder(27, 14, 14, corners)), at = (a: number): Vec3 => [14 * Math.cos(a), 14 * Math.sin(a), 15], few = ring(at, corners);
  const many = few.flatMap((q, i) => Array.from({ length: 5 }, (_, k): Vec3 => { const r = few[(i + 1) % corners]!; return [q[0] + (k / 5) * (r[0] - q[0]), q[1] + (k / 5) * (r[1] - q[1]), 15]; }));
  const a = cutTaper(engine, model, few, [0, 0, 1], on, SHAPE, SIZES), b = cutTaper(engine, model, many, [0, 0, 1], on, SHAPE, SIZES);
  expect(a.deepMm).toBe(D.deepMm);
  expect(a.floorMm2).toBeCloseTo(b.floorMm2, 3);
  expect(a.parts.every((p) => checkMesh(engine, p.mesh).ready && checkMesh(engine, p.mesh).shells === 1)).toBe(true);
  // The seam goes into every corner of the figure.
  for (const part of a.parts) { const tree = new TriTree(part.mesh.positions, part.mesh.indices); for (const q of few) expect(tree.nearest(...q)).toBeLessThan(0.15); }
});

it('cuts a thin top off along the edges of the model itself, whichever way round the line is given', () => {
  // A rod of 24 sides in rings of 1 mm, its ends in triangles from one corner: one way round, a skin without thickness was left at the line, and the cut refused.
  const n = 24, at = (i: number, z: number): Vec3 => [10 * Math.cos((2 * Math.PI * (i % n)) / n), 10 * Math.sin((2 * Math.PI * (i % n)) / n), z], v = (r: number, i: number): number => r * n + (i % n), p: number[] = [], x: number[] = [];
  for (let z = 0; z <= 24; z++) for (let i = 0; i < n; i++) p.push(...at(i, z));
  for (let i = 1; i + 1 < n; i++) x.push(v(0, 0), v(0, i + 1), v(0, i), v(24, 0), v(24, i), v(24, i + 1));
  for (let r = 0; r < 24; r++) for (let i = 0; i < n; i++) x.push(v(r, i), v(r, i + 1), v(r + 1, i + 1), v(r, i), v(r + 1, i + 1), v(r + 1, i));
  const model = connect({ positions: Float32Array.from(p), indices: Uint32Array.from(x) }), whole = volume(model);
  for (const back of [false, true]) {
    const cut = cutTaper(engine, model, Array.from({ length: n }, (_, i) => at(back ? n - i : i, 22).map((q) => +q.toFixed(3)) as unknown as Vec3), [0, 0, 1], 'part', SHAPE, SIZES), [part, body] = cut.parts;
    expect([cut.deepMm, cut.gates.passed, checkMesh(engine, part.mesh).ready, checkMesh(engine, body.mesh).ready]).toEqual([2, true, true, true]);
    expect((part.volumeMm3 + body.volumeMm3) / whole).toBeGreaterThan(0.98);
  }
});

it('keeps three lines of the nozzle behind a joint', () => { expect(D.wallMm).toBeCloseTo(3 * splitterDefaults.project.nozzleMm, 9); });

it.each([[0.45, 7.95], [0.03, 7]])('protects the wall over a bore of radius %s mm ending at %s mm', (radius, top) => {
  const rod = engine.Manifold.cylinder(20, 40, 40, 120), bore = engine.Manifold.cylinder(top, radius, radius, 32), shifted = bore.translate([2, 0, 0]), drilled = rod.subtract(shifted);
  const model = meshOf(drilled), line = ring((a) => [40 * Math.cos(a), 40 * Math.sin(a), 10]);
  for (const solid of [drilled, shifted, bore, rod]) solid.delete();
  const make = () => cutTaper(engine, model, line, [0, 0, 1], 'part', SHAPE, SIZES);
  if (top === 7.95) {
    expect(make).toThrow(/too thin behind this line/);
    // A saved cut that used point samples must still open at its original depth.
    const { wallCheck: _version, ...saved } = SIZES;
    expect(cutTaper(engine, model, line, [0, 0, 1], 'part', SHAPE, saved).deepMm).toBe(D.deepMm);
    return;
  }
  const cut = make();
  const { positions, indices } = cut.parts[1].mesh, hits: number[] = [];
  new TriTree(positions, indices).ray([2, 0, 10], [0, 0, -1], (_, mm) => { hits.push(mm); }, 10);
  hits.sort((a, b) => a - b);
  expect(hits[0]).toBeCloseTo(cut.deepMm + cut.floorGapMm, 4);
  expect(hits.at(-1)).toBeCloseTo(10 - top, 4);
  expect(hits.at(-1)! - hits[0]!).toBeGreaterThanOrEqual(D.wallMm);
});

it('frees every solid when split throws an ordinary error', () => {
  const rod = engine.Manifold.cylinder(20, 10, 10, 64), model = meshOf(rod), proto = Object.getPrototypeOf(rod) as Manifold;
  rod.delete();
  const line = ring((a) => [10 * Math.cos(a), 10 * Math.sin(a), 10], 64), count = counted();
  const freed = vi.spyOn(proto, 'delete');
  const error = new Error('split failed'), spy = vi.spyOn(proto, 'split').mockImplementation(() => { throw error; });
  try {
    expect(() => cutTaper(count.engine, model, line, [0, 0, 1], 'part', SHAPE, SIZES)).toThrow(error);
    expect(count.made()).toBeGreaterThan(0);
    expect(count.left()).toBe(0);
    expect(new Set(freed.mock.contexts).size).toBe(freed.mock.calls.length);
  } finally { spy.mockRestore(); freed.mockRestore(); count.done(); }
});

it.each([0.5, 0.8, 1])('explains a ring %s mm above the bottom', (height) => {
  const rod = engine.Manifold.cylinder(20, 10, 10, 64), model = meshOf(rod), line = ring((a) => [10 * Math.cos(a), 10 * Math.sin(a), height], 64);
  rod.delete();
  expect(() => cutTaper(engine, model, line, [0, 0, 1], 'part', SHAPE, SIZES)).toThrow(/too thin behind this line.*Make it less deep, put it on the other side, or choose another connector/);
});
