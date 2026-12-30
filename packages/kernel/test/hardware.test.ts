/** Holes for hardware in exact parts (W-86): every size, on flat, slanted and round faces, measured on the solid that comes out. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Shape3D } from 'replicad';
import { INSERT_SIZES, mechanicalDefaults as D, THREAD_SIZES, type HardwareSize } from '@charm-studio/defaults';
import { chosen, commands, createProject, DocumentStore, firstChoice, HOLE_SIZES, HOLE_TYPES, holeNumbers, holeThread, matrixToTransform, sinkDeep, threadArea, threadMouth, type HardwareHole, type HoleChoice } from '@charm-studio/document';
import { exactBounds } from '../src/occt/bounds';
import { Evaluator } from '../src/occt/evaluator';
import { cutHardware, HOLE_BESIDE } from '../src/occt/hardware';
import { isSound, joined, volumeOf } from '../src/occt/joining';
import { buildPrimitive } from '../src/occt/primitives';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);
type V3 = [number, number, number];
const box = (w: number, d: number, h: number): Shape3D => buildPrimitive('box', { width: w, depth: d, height: h });
const hole = (c: Partial<HoleChoice> & { type: HoleChoice['type'] }, more: Partial<HardwareHole> = {}): HardwareHole => ({ ...chosen(firstChoice(c.type), c), own: false, point: [0, 0, 20], normal: [0, 0, 1], turnDeg: 0, ...more });
const cylinder = (r: number, h: number): number => Math.PI * r * r * h, cone = (R: number, r: number, h: number): number => (Math.PI * h * (R * R + R * r + r * r)) / 3;
/** What a hole takes out of a flat face, by the formulas for cylinders and cones. */
function takes(h: HardwareHole, thick: number): number {
  const r = h.holeMm / 2, deep = h.depthMm ?? thick, t = h.topMm / 2;
  if (h.type === 'countersunk') return cone(t, r, sinkDeep(h)) + cylinder(r, deep - sinkDeep(h));
  if (h.type === 'bearing') return cone(t + h.leadMm, t, h.leadMm) + cylinder(t, h.topDeepMm - h.leadMm) + cylinder(r, deep - h.topDeepMm);
  if (h.type === 'counterbored') return cylinder(t, h.topDeepMm) + cylinder(r, deep - h.topDeepMm);
  if (h.type === 'nut') return (h.nut === 'hex' ? 2 * Math.sqrt(3) * t * t : 4 * t * t) * h.topDeepMm + cylinder(r, deep - h.topDeepMm);
  return h.leadMm ? cone(r + h.leadMm, r, h.leadMm) + cylinder(r, deep - h.leadMm) : cylinder(r, deep);
}
const free = (...s: Shape3D[]) => s.forEach((x) => x.delete());
/** Exact sizes of the round walls of a part. */
const rounds = (s: Shape3D): string[] => s.faces.map((f) => { const g = f.geomType; f.delete(); return g; });

describe('holes for hardware', () => {
  it('every kind in every size takes out exactly its own shape and leaves one sound solid', () => {
    for (const type of HOLE_TYPES) if (type !== 'threaded') for (const size of HOLE_SIZES[type]) for (const fit of ['close', 'normal'] as const) for (const nut of type === 'nut' ? (['hex', 'square'] as const) : (['hex'] as const)) {
      if ((fit === 'close' && (type === 'insert' || type === 'tapped')) || (nut === 'square' && !D.nuts[size as HardwareSize].square)) continue;
      const part = box(40, 40, 20), h = hole({ type, size, fit, nut }), out = cutHardware(part, h), name = `${type} ${size} ${fit} ${nut}`;
      expect(volumeOf(part) - volumeOf(out), name).toBeCloseTo(takes(h, 20), 3);
      expect(isSound(out), name).toBe(true);
      expect(out.solids.length, name).toBe(1);
      free(part, out);
    }
  });
  it('a hole is as wide as its table says, measured across the solid, with a true cylinder for a wall', () => {
    for (const size of INSERT_SIZES) {
      const part = box(40, 40, 20), out = cutHardware(part, hole({ type: 'insert', size })), slab = box(40, 40, 1).translate([0, 0, 18]) as Shape3D, tall = box(40, 40, 1).translate([0, 0, 18]) as Shape3D, cut = joined(slab, out, 'common', false), inside = joined(tall, cut, 'cut'), b = exactBounds(inside.wrapped);
      expect(b.max[0] - b.min[0], size).toBeCloseTo(D.inserts[size].hole, 5);
      expect(rounds(out)).toContain('CYLINDRE');
      free(part, out, slab, tall, cut, inside);
    }
  });
  it.each(THREAD_SIZES)('a threaded hole is one sound solid with a whole thread in it, through and with a floor, upright and to every side: %s', (size) => {
    for (const [depthMm, normal, point] of [[null, [0, 0, 1], [0, 0, 20]], [12, [0, 0, 1], [0, 0, 20]], [12, [1, 0, 0], [20, 0, 10]], [12, [0, 0, -1], [0, 0, 0]]] as [number | null, V3, V3][]) {
      const part = box(40, 40, 20), h = hole({ type: 'threaded', size }, { depthMm, normal, point }), out = cutHardware(part, h), t = holeThread(h)!, name = `${size} ${depthMm} ${normal}`, m = threadMouth(h)!, deep = depthMm ?? 20;
      expect(isSound(out), name).toBe(true);
      expect(out.solids.length, name).toBe(1);
      // The thread cut across, times its length, and the mouth over it.
      expect((volumeOf(part) - volumeOf(out)) / (threadArea(t) * (deep - m.stepDeep) + cone(m.wide, m.step, m.stepDeep)), name).toBeCloseTo(1, 3);
      free(part, out);
    }
  });
  it('sits square to a slanted face and to a round one, whole all round', () => {
    const tilt = (30 * Math.PI) / 180, slab = box(40, 40, 20).rotate(30, [0, 0, 0], [0, 1, 0]) as Shape3D, n: V3 = [Math.sin(tilt), 0, Math.cos(tilt)], at: V3 = [20 * n[0], 0, 20 * n[2]];
    const h = hole({ type: 'counterbored' }, { point: at, normal: n }), out = cutHardware(slab, h);
    expect(volumeOf(slab) - volumeOf(out)).toBeCloseTo(takes(h, 20), 3);
    expect(isSound(out)).toBe(true);
    const rod = buildPrimitive('cylinder', { width: 30, depth: 30, height: 40 }), side = hole({ type: 'insert' }, { point: [15, 0, 20], normal: [1, 0, 0] }), bored = cutHardware(rod, side);
    // Less than on a flat face: the round one falls away beside the point. Never more.
    const took = volumeOf(rod) - volumeOf(bored);
    expect(took).toBeLessThan(takes(side, 30));
    expect(took).toBeGreaterThan(takes(side, 30) - 3);
    expect(isSound(bored)).toBe(true);
    free(slab, out, rod, bored);
  });
  it('inside a hollow it clears the rise beside it and leaves the wall across alone', () => {
    const outer = buildPrimitive('cylinder', { width: 40, depth: 40, height: 40 }), inner = buildPrimitive('cylinder', { width: 24, depth: 24, height: 40 }), pipe = joined(outer, inner, 'cut');
    const h = hole({ type: 'counterbored' }, { point: [12, 0, 20], normal: [-1, 0, 0] }), out = cutHardware(pipe, h), across = box(10, 40, 40).translate([-17, 0, 0]) as Shape3D, a = joined(pipe, across, 'common', false), b = joined(out, across, 'common', false);
    expect(volumeOf(pipe) - volumeOf(out)).toBeGreaterThan(takes(h, 8));
    expect(volumeOf(b)).toBeCloseTo(volumeOf(a), 6);
    expect(isSound(out)).toBe(true);
    free(outer, inner, pipe, out, across, a, b);
  });
  it('a nut slides in from the nearest outside and what is beyond a gap stays whole', () => {
    // Two walls of 20 mm, 10 mm apart.
    const a = box(20, 40, 20), b = box(20, 40, 20).translate([30, 0, 0]) as Shape3D, base = box(50, 40, 2).translate([15, 0, -1]) as Shape3D, two = joined(a, b, 'fuse'), part = joined(two, base, 'fuse');
    for (const nut of ['hex', 'square'] as const) {
      const h = hole({ type: 'nut', nut, nutFrom: 'side' }, { depthMm: 12 }), out = cutHardware(part, h), far = joined(out, b, 'common', false), s = h.topMm / 2;
      expect(volumeOf(far)).toBeCloseTo(volumeOf(b), 6);
      expect(isSound(out)).toBe(true);
      const nutArea = (nut === 'hex' ? (2 * Math.sqrt(3) * s * s) / 2 : 2 * s * s) + 2 * s * 10;
      expect(volumeOf(part) - volumeOf(out)).toBeCloseTo(nutArea * h.topDeepMm + cylinder(h.holeMm / 2, 12 - h.topDeepMm), 2);
      const back = cutHardware(part, { ...h, turnDeg: 180 }), other = joined(back, b, 'common', false);
      expect(volumeOf(other)).toBeCloseTo(volumeOf(b), 6);
      free(out, far, back, other);
    }
    free(a, b, base, two, part);
  });
  it('stays on its face when the part is made taller or lower, and says when it is beside the part', () => {
    for (const tall of [12, 20, 35]) {
      const part = box(40, 40, tall), h = hole({ type: 'insert', size: 'M4' }), out = cutHardware(part, h);
      expect(volumeOf(part) - volumeOf(out)).toBeCloseTo(takes(h, tall), 3);
      free(part, out);
    }
    const part = box(40, 40, 20);
    expect(() => cutHardware(part, hole({ type: 'through' }, { point: [50, 0, 20] }))).toThrow(HOLE_BESIDE);
    part.delete();
  });
  it('a tapered hole gets narrower by its angle', () => {
    const part = box(40, 40, 20), h = hole({ type: 'insert' }, { own: true, taperDeg: 8 }), out = cutHardware(part, h), r = h.holeMm / 2, end = r - Math.tan((4 * Math.PI) / 180) * (h.depthMm! - h.leadMm);
    expect(volumeOf(part) - volumeOf(out)).toBeCloseTo(cone(r + h.leadMm, r, h.leadMm) + cone(r, end, h.depthMm! - h.leadMm), 3);
    free(part, out);
  });
  it('goes through the evaluator as a step of the part: changed, turned off, undone', async () => {
    const store = new DocumentStore(createProject()), id = commands.addPrimitive(store, 'box', { params: { width: 40, depth: 40, height: 20 }, transform: matrixToTransform([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) }), ev = new Evaluator();
    let generation = 0;
    const volume = async (): Promise<number> => { const r = await ev.evaluate({ generation: ++generation, nodes: store.project.nodes, rootIds: store.project.rootIds, quality: 'quality', knownMeshKeys: [] } as unknown as Parameters<Evaluator['evaluate']>[0]); expect(r.results[0]!.error).toBeUndefined(); return r.results[0]!.volume!; };
    const h = hole({ type: 'insert' }), f = commands.addFeature(store, id, { kind: 'hardware', ...h });
    expect(32000 - (await volume())).toBeCloseTo(takes(h, 20), 3);
    const next = { ...h, ...chosen(h, { size: 'M5' }) };
    commands.updateFeature(store, id, f, next);
    expect(32000 - (await volume())).toBeCloseTo(takes(next, 20), 3);
    commands.updateFeature(store, id, f, { suppressed: true });
    expect(await volume()).toBeCloseTo(32000, 6);
    store.undo(); store.undo();
    expect(32000 - (await volume())).toBeCloseTo(takes(h, 20), 3);
    store.undo();
    expect(await volume()).toBeCloseTo(32000, 6);
    expect(holeNumbers(h)).toMatchObject({ holeMm: 4, depthMm: 6.7 });
  });
});
