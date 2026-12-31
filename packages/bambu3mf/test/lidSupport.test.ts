import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { belowDefaults as B, holdDefaults } from '@charm-studio/defaults';
import { buildFigureProject, lidCost, lidFor, type FigurePart, type LidMade, type LidRules, type Mesh } from '../src';

const R: LidRules = { ...B, stand: { ...B.stand, barFrom: holdDefaults.lever.brimFrom } };
const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
/** Boxes; the first two triangles of each are its underside. */
const boxes = (...all: [number[], number[]][]): Mesh => ({
  positions: all.flatMap(([[x, y, z], [u, v, w]]) => [x, y, z, u, y, z, u, v, z, x, v, z, x, y, w, u, y, w, u, v, w, x, v, w] as number[]),
  indices: all.flatMap((_, b) => quads.flatMap(([a, c, d, e]) => [a!, c!, d!, a!, d!, e!].map((i) => i + 8 * b))),
});
/** A plate on a leg: 30 by 24 mm hang `high` mm above the plate. */
const table = (high = 20): Mesh => boxes([[0, 0, 0], [10, 24, high]], [[10, 0, high], [40, 24, high + 4]]);
const lid = (part: Mesh, layerMm = 0.12, more = {}): LidMade => { const l = lidFor(part, { layerMm, firstMm: 0.2, ...more }, R); if (!l) throw new Error('No lid.'); return l; };
/** Every edge is gone round as often one way as the other. */
const closed = ({ indices: t }: Mesh): boolean => {
  const edges = new Map<string, number>();
  for (let q = 0; q < t.length; q += 3) [0, 1, 2].forEach((k) => { const i = t[q + k]!, j = t[q + ((k + 1) % 3)]!, key = i < j ? `${i} ${j}` : `${j} ${i}`; edges.set(key, (edges.get(key) ?? 0) + (i < j ? 1 : -1)); });
  return [...edges.values()].every((n) => n === 0);
};
/** The highest of a mesh over a place, and the layers that are printed between two heights: those whose middle lies there. */
const topAt = ({ positions: p }: Mesh, x: number, y: number): number => { let z = -Infinity; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]! - x) < 0.3 && Math.abs(p[i + 1]! - y) < 0.3) z = Math.max(z, p[i + 2]!); return z; };
const emptyLayers = (lidTop: number, skin: number, layerMm: number, firstMm: number): number => { let n = 0; for (let k = 0; k < 2000; k++) { const mid = firstMm + (k + 0.5) * layerMm; if (mid > skin) break; if (mid >= lidTop && mid < skin) n++; } return n; };

describe('the closed lid below a part', () => {
  it('stands below all that hangs, is one closed body and touches the part nowhere', () => {
    const part = table(), l = lid(part);
    expect(closed(l.mesh)).toBe(true);
    expect(l.hangMm2).toBeGreaterThan(0.9 * 30 * 24);
    expect(l.heldMm2).toBeGreaterThan(0.93 * l.hangMm2);
    // Both triangles of the underside of the plate lie over it, and little is left.
    expect(l.held).toEqual([12, 13]);
    expect(l.leftMm2).toBeLessThan(0.07 * 30 * 24);
    // Below the skin by a layer, and away from the leg sideways.
    let high = -Infinity, nearest = Infinity;
    for (let i = 0; i < l.mesh.positions.length; i += 3) { high = Math.max(high, l.mesh.positions[i + 2]!); nearest = Math.min(nearest, l.mesh.positions[i]!); }
    expect(high).toBeCloseTo(20 - 0.12 - B.hairMm, 5);
    expect(nearest).toBeGreaterThanOrEqual(10 + B.sideMm - 1e-6);
    expect(l.mm3).toBeGreaterThan(0.85 * 30 * 24 * 19.8);
  });
  it('leaves exactly one layer empty, whatever the layer height and wherever the layers begin', () => {
    for (const layerMm of [0.08, 0.12, 0.16, 0.2]) for (const firstMm of [0.2, 0.25]) for (const high of [20, 20.03, 20.05, 20.09, 20.11, 7.777]) {
      const l = lid(table(high), layerMm, { firstMm }), top = topAt(l.mesh, 25, 12);
      expect(high - top).toBeCloseTo(layerMm + B.hairMm, 5);
      expect([layerMm, firstMm, high, emptyLayers(top, high, layerMm, firstMm)]).toEqual([layerMm, firstMm, high, 1]);
    }
    // Also a face that lies exactly on a layer: 0.2 and 165 layers of 0.12 mm.
    const on = 0.2 + 165 * 0.12, l = lid(table(on));
    expect(emptyLayers(topAt(l.mesh, 25, 12), on, 0.12, 0.2)).toBe(1);
  });
  it('makes none where nothing hangs, where it rises at 45 degrees, or too low for a layer to stay empty', () => {
    expect(lidFor(boxes([[0, 0, 0], [10, 10, 10]]), { layerMm: 0.12, firstMm: 0.2 }, R)).toBeNull();
    // A roof that rises at 45 degrees from a wall.
    const roof: Mesh = { positions: [0, 0, 0, 4, 0, 0, 4, 20, 0, 0, 20, 0, 0, 0, 10, 4, 0, 10, 4, 20, 10, 0, 20, 10, 14, 0, 20, 14, 20, 20, 4, 0, 14, 4, 20, 14], indices: [...Array.from(boxes([[0, 0, 0], [4, 20, 10]]).indices), 5, 9, 8, 5, 6, 9, 10, 9, 11, 10, 8, 9, 5, 8, 10, 6, 11, 9] };
    expect(lidFor(roof, { layerMm: 0.12, firstMm: 0.2 }, R)).toBeNull();
    expect(lidFor(table(0.5), { layerMm: 0.2, firstMm: 0.2 }, R)).toBeNull();
  });
  it('stands on the plate only: what hangs over the part itself is left, and said', () => {
    // A shelf over a wider shelf: the upper one hangs over the lower one.
    const part = boxes([[0, 0, 0], [6, 20, 30]], [[6, 0, 10], [30, 20, 13]], [[6, 0, 24], [26, 20, 27]]), l = lid(part);
    expect(l.held).toEqual([12, 13]);
    expect(l.leftMm2).toBeGreaterThan(0.9 * 20 * 20);
    expect(topAt(l.mesh, 16, 10)).toBeLessThan(10);
  });
  it('keeps away from what was painted against support', () => {
    const part = table(), all = lid(part), some = lid(part, 0.12, { red: (q: number) => q === 12 });
    expect(some.heldMm2).toBeLessThan(0.6 * all.heldMm2);
    expect(some.held).toEqual([13]);
    expect(lidFor(part, { layerMm: 0.12, firstMm: 0.2, red: (q) => q === 12 || q === 13 }, R)).toBeNull();
  });
  it('gives a tall narrow post a foot, so that it stands', () => {
    // A small plate 40 mm up, on a leg beside it.
    const part = boxes([[0, 0, 0], [10, 10, 44]], [[10, 3, 40], [14, 7, 44]]), l = lid(part);
    expect(l.feet + l.ties).toBeGreaterThan(0);
    expect(l.footMm2).toBeGreaterThan(l.heldMm2);
    expect(closed(l.mesh)).toBe(true);
  });
  it('costs more the larger it is, and more time the thinner the layers are', () => {
    const small = lidCost(lid(table(10)), 1.24, 0.12, B.cost), large = lidCost(lid(table(30)), 1.24, 0.12, B.cost), thin = lidCost(lid(table(30)), 1.24, 0.08, B.cost);
    expect(thin.minutes).toBeGreaterThan(1.3 * large.minutes);
    expect(thin.grams).toBeCloseTo(large.grams, 6);
    expect(small.grams).toBeGreaterThan(0);
    expect(large.grams).toBeGreaterThan(small.grams);
    expect(large.minutes).toBeGreaterThan(small.minutes);
  });
});

describe('the closed lid in the file', () => {
  const basic = cat.filaments[0]!, part = table();
  const make = (more: Partial<FigurePart>, layoutOnly = true) => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], layoutOnly, parts: [{ name: 'table', filament: 1, positions: Float64Array.from(part.positions), indices: Uint32Array.from(part.indices), ...more }] }); if (!r.ok) throw new Error(r.issues[0]!.message); return r; };
  it('is the kind that is chosen', () => { expect(B.kind).toBe('lid'); });
  it('is made by itself where the slicer makes no support, also for a model without hidden faces', () => {
    const said = make({ noSlicer: true }).cradles![0]!;
    expect(said).toMatchObject({ can: true, asked: false, made: null, lid: { self: true } });
    expect(said.lid!.grams).toBeGreaterThan(0);
    expect(said.lid!.heldMm2).toBeGreaterThan(0.9 * said.lid!.hangMm2);
    expect(make({ noSlicer: true, hidden: new Uint8Array(24) }).cradles![0]!.lid).toMatchObject({ self: true });
  });
  it('is not made by itself where Bambu Studio makes the support, nor where it was switched off', () => {
    expect(make({}).cradles![0]!.lid).toBeUndefined();
    expect(make({ noSlicer: true, own: { own_cradle: '0' } }).cradles![0]!.lid).toBeUndefined();
    // Tilted onto a foot of ours by someone: the foot stays, the lid does not come by itself.
    expect(make({ noSlicer: true, own: { tilt_foot: '1' } }).cradles![0]!.lid).toBeUndefined();
    expect(make({ noSlicer: true, hidden: new Uint8Array(24), own: { own_cradle: '0' } }).cradles![0]!.lid).toBeUndefined();
  });
  it('is made where it was asked for, and then the slicer makes none', () => {
    const said = make({ own: { own_cradle: '1' } }).cradles![0]!;
    expect(said).toMatchObject({ can: true, asked: true });
    expect(said.lid!.self).toBeUndefined();
    const config = strFromU8(unzipSync(make({ own: { own_cradle: '1' } }, false).bytes)['Metadata/model_settings.config']!), object = config.split('<object ')[1]!, parts = object.split('<part ').slice(1), lidPart = parts.find((p) => p.includes('value="table, support"'))!;
    expect(object).toContain('key="enable_support" value="0"');
    expect(lidPart).toContain('value="table, support"');
    // Ironed, and only the lid: the part before it has no such line.
    expect(lidPart).toContain('key="ironing_type" value="top"');
    expect(lidPart).toContain('key="top_shell_layers" value="3"');
    expect(object.split('<part ')[1]).not.toContain('ironing_type');
    expect(config).not.toContain('own_cradle');
  });
  it('says so where it was asked for and nothing can stand', () => {
    const cube = boxes([[0, 0, 0], [20, 20, 20]]), r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], layoutOnly: true, parts: [{ name: 'cube', filament: 1, positions: Float64Array.from(cube.positions), indices: Uint32Array.from(cube.indices), own: { own_cradle: '1' } }] });
    if (!r.ok) throw new Error(r.issues[0]!.message);
    expect(r.cradles![0]!.lid).toMatchObject({ not: 'no-room' });
  });
  it('takes the layer height that is printed', () => {
    const top = (own: Record<string, string>): number => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], layoutOnly: true, own, parts: [{ name: 'table', filament: 1, positions: Float64Array.from(part.positions), indices: Uint32Array.from(part.indices), noSlicer: true }] }); if (!r.ok) throw new Error(r.issues[0]!.message); return r.cradles![0]!.lid!.grams; };
    // A lower lid under thicker layers: a little less of it.
    expect(top({ layer_height: '0.2' })).toBeLessThan(top({ layer_height: '0.08' }));
  });
});
