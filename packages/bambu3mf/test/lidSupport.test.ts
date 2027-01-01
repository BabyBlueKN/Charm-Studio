import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { belowDefaults as B, holdDefaults, splitterDefaults } from '@charm-studio/defaults';
import type { OwnValues } from '@charm-studio/printopt';
import { buildFigureProject, lidCost, lidFor, lidKind, type FigureInput, type FigurePart, type LidMade, type LidRules, type Mesh } from '../src';
import { joinedFoot } from '../src/hold';
import { legsBelow } from '../src/lidSupport';
import { topsOfProfile } from '../src/shapeLayers';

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
const emptyLayers = (lidTop: number, skin: number, layerMm: number, firstMm: number): number => { let n = 0; for (let k = 0; k < 2000; k++) { const mid = firstMm + (k + 0.5) * layerMm; if (mid > skin - 1e-6) break; if (mid >= lidTop && mid < skin) n++; } return n; };

describe('the closed lid below a part', () => {
  it('stands below all that hangs, is one closed body and touches the part nowhere', () => {
    const part = table(), l = lid(part);
    expect(closed(l.mesh)).toBe(true);
    expect(l.hangMm2).toBeGreaterThan(0.9 * 30 * 24);
    expect(l.heldMm2).toBeGreaterThan(0.93 * l.hangMm2);
    // Both triangles of the underside of the plate lie over it, and little is left.
    expect(l.held).toEqual([12, 13]);
    expect(l.leftMm2).toBeLessThan(0.07 * 30 * 24);
    // It ends where a layer ends, one whole layer below the skin (which lies on the end of a layer here), and away from the leg sideways.
    let high = -Infinity, nearest = Infinity;
    for (let i = 0; i < l.mesh.positions.length; i += 3) { high = Math.max(high, l.mesh.positions[i + 2]!); nearest = Math.min(nearest, l.mesh.positions[i]!); }
    expect(high).toBeCloseTo(20 - 0.12, 4);
    expect(nearest).toBeGreaterThanOrEqual(10 + B.sideMm - 1e-6);
    expect(l.mm3).toBeGreaterThan(0.85 * 30 * 24 * 19.8);
  });
  it('leaves exactly one layer empty, whatever the layer height and wherever the layers begin', () => {
    for (const layerMm of [0.08, 0.12, 0.16, 0.2]) for (const firstMm of [0.2, 0.25]) for (const high of [20, 20.03, 20.05, 20.09, 20.11, 7.777]) {
      const l = lid(table(high), layerMm, { firstMm }), top = topAt(l.mesh, 25, 12);
      // It ends where a layer ends. The part is printed from the layer whose middle is the first not below the skin, so from the skin down to the lid it is half a layer to one and a half.
      expect(Math.abs((top - firstMm) / layerMm - Math.round((top - firstMm) / layerMm))).toBeLessThan(1e-3);
      expect(high - top).toBeGreaterThan(layerMm / 2 - 1e-4);
      expect(high - top).toBeLessThan(1.5 * layerMm + 1e-3);
      expect([layerMm, firstMm, high, emptyLayers(top, high, layerMm, firstMm)]).toEqual([layerMm, firstMm, high, 1]);
    }
    // Also a face that lies exactly on a layer: 0.2 and 165 layers of 0.12 mm.
    const on = 0.2 + 165 * 0.12, l = lid(table(on));
    expect(emptyLayers(topAt(l.mesh, 25, 12), on, 0.12, 0.2)).toBe(1);
  });
  it('counts a strand that lies between the middles of two cells: the lid ends below it, not below the skin beside it', () => {
    // A plate with a thin strand 0.1 mm wide below it, 0.6 mm deep, between two middles of cells (a cell is 0.25 mm).
    const plain = table(20), strand = boxes([[0, 0, 0], [10, 24, 20]], [[10, 0, 20], [40, 24, 24]], [[25.33, 0, 19.4], [25.43, 24, 20]]);
    const over = (m: Mesh): number => topAt(lid(m).mesh, 25.375, 12);
    expect(over(plain)).toBeCloseTo(20 - 0.12, 4);
    expect(over(strand)).toBeLessThan(19.4 - 0.12 + 1e-4);
    expect(emptyLayers(over(strand), 19.4, 0.12, 0.2)).toBeGreaterThanOrEqual(1);
  });
  it('keeps the thickest layer the part may get below a part whose layers change in height, since its layers are not known', () => {
    const room = (more: object): number => 20.05 - topAt(lid(table(20.05), 0.12, { vary: true, ...more }).mesh, 25, 12);
    // A little more than that layer: a layer whose middle is at the top of the lid or at the skin may go either way.
    expect(room({ thickMm: 0.2 })).toBeCloseTo(0.202, 4);
    expect(room({ thickMm: 0.28 })).toBeCloseTo(0.282, 4);
    // Never less than the usual layer.
    expect(room({})).toBeCloseTo(0.122, 4);
    expect(room({ thickMm: 0.08 })).toBeCloseTo(0.122, 4);
  });
  it('stands below a point that begins in the air, though its sides are too steep to hang, also low over the plate, but not where that was not asked for', () => {
    // Beside a table, one shape with it: a pyramid that stands on its point, 3 mm wide at 3 mm above the point, so that its sides rise at 63 degrees.
    const pointed = (z: number): Mesh => { const t = table(), n = t.positions.length / 3, at = [50, 12], ring = [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]; return { positions: [...Array.from(t.positions), at[0]!, at[1]!, z, ...ring.flatMap(([x, y]) => [at[0]! + x!, at[1]! + y!, z + 3]), at[0]!, at[1]!, z + 6], indices: [...Array.from(t.indices), ...[0, 1, 2, 3].flatMap((i) => { const a = n + 1 + i, b = n + 1 + ((i + 1) % 4); return [n, b, a, n + 5, a, b]; })] }; };
    for (const z of [0.65, 1, 5, 12.3]) { const top = topAt(lid(pointed(z), 0.2).mesh, 50, 12); expect(top, `${z} mm up`).toBeGreaterThan(z - 0.41); expect(top, `${z} mm up`).toBeLessThan(z - 0.15); }
    expect(topAt(lid(pointed(5), 0.2, { wanted: (q: number) => q < 24 }).mesh, 50, 12)).toBe(-Infinity);
    // One that stands on the plate, and one too low for a lid: nothing grows round them.
    for (const z of [0, 0.3]) expect(topAt(lid(pointed(z), 0.2).mesh, 50, 12), `${z} mm up`).toBe(-Infinity);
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

describe('the thin lid on thin walls', () => {
  const L = B.legs, c = 0.25;
  /** A top that rises and falls, with a hole in it and a small post apart. */
  const hills = (): { top: Float32Array; nx: number; ny: number } => {
    const nx = 160, ny = 120, top = new Float32Array(nx * ny).fill(-1);
    for (let j = 4; j < 100; j++) for (let i = 4; i < 120; i++) if (Math.hypot(i - 60, j - 50) > 9) top[j * nx + i] = 14 + 6 * Math.sin(i / 9) + 5 * Math.cos(j / 7) + (i > 90 ? (i - 90) * 0.6 : 0);
    for (let j = 106; j < 114; j++) for (let i = 140; i < 148; i++) top[j * nx + i] = 12;
    return { top, nx, ny };
  };
  it('begins nowhere in the air: every cell of it goes on, in its lowest layer, into a neighbor that is nearer to a wall', () => {
    const { top, nx, ny } = hills(), from = legsBelow(top, nx, ny, c, L);
    let thin = 0, walls = 0, block = 0, kept = 0;
    for (let k = 0; k < nx * ny; k++) {
      if (!(top[k]! > 0)) continue;
      block += top[k]!; kept += top[k]! - from[k]!;
      if (from[k] === 0) { walls++; continue; }
      thin++;
      expect(top[k]! - from[k]!).toBeGreaterThanOrEqual(L.leastMm - 1e-4);
      const i = k % nx, near = [k - nx, k + nx, i ? k - 1 : -1, i < nx - 1 ? k + 1 : -1].filter((q) => q >= 0 && q < nx * ny && top[q]! > 0);
      // The same layer is there beside it, and that neighbour begins no higher.
      expect(near.some((q) => from[q]! <= from[k]! + 1e-6 && top[q]! > from[k]!)).toBe(true);
    }
    expect(thin).toBeGreaterThan(2 * walls);
    // Much less of it than of the block.
    expect(kept).toBeLessThan(0.45 * block);
  });
  it('is the thickness asked for below a flat skin, and deeper below a steep one, so that every layer of it is wide enough to print', () => {
    const nx = 80, ny = 80, flat = new Float32Array(nx * ny).fill(20), steep = Float32Array.from({ length: nx * ny }, (_, k) => 10 + (k % nx) * 0.6);
    const thick = (top: Float32Array): number => { const from = legsBelow(top, nx, ny, c, L); let most = 0; for (let k = 0; k < nx * ny; k++) if (from[k]! > 0) most = Math.max(most, top[k]! - from[k]!); return most; };
    expect(thick(flat)).toBeCloseTo(L.thickMm, 4);
    // It rises 0.6 mm in a cell: over the width that every layer must have, that is 2.4 mm more.
    expect(thick(steep)).toBeGreaterThan(L.thickMm + 2);
  });
  it('leaves a small post a block, and what stands low', () => {
    const { top, nx, ny } = hills(), from = legsBelow(top, nx, ny, c, L);
    for (let j = 106; j < 114; j++) for (let i = 140; i < 148; i++) expect(from[j * nx + i]).toBe(0);
    const low = new Float32Array(80 * 80).fill(L.solidMm);
    expect(legsBelow(low, 80, 80, c, L).every((z) => z === 0)).toBe(true);
  });
  it('comes with every lid as a second closed body with the same top, lighter than the block', () => {
    const l = lid(table());
    expect(l.legs).not.toBeNull();
    expect(closed(l.legs!.mesh)).toBe(true);
    expect(topAt(l.legs!.mesh, 25, 12)).toBeCloseTo(topAt(l.mesh, 25, 12), 6);
    expect(l.legs!.mm3).toBeLessThan(0.4 * l.mm3);
    // Its walls stand on the plate.
    let lowest = Infinity;
    for (let i = 2; i < l.legs!.mesh.positions.length; i += 3) lowest = Math.min(lowest, l.legs!.mesh.positions[i]!);
    expect(lowest).toBeCloseTo(0, 6);
    // A lid that stands low has none.
    expect(lid(table(2)).legs).toBeNull();
  });
  it('is taken by itself only where the block takes long or stands tall, and where it is clearly quicker', () => {
    expect(lidKind(30, 10, 10, false, L)).toBe('lid');
    expect(lidKind(125, 85, 36, false, L)).toBe('legs');
    // Tall, but hardly quicker: the block, which came off more easily.
    expect(lidKind(16, 11, 17, false, L)).toBe('lid');
    expect(lidKind(28, 35, 14, false, L)).toBe('lid');
    expect(lidKind(60, 60 - L.gainMin, 5, false, L)).toBe('legs');
    // What was asked for, where there is one.
    expect(lidKind(125, 85, 36, 'lid', L)).toBe('lid');
    expect(lidKind(28, 35, 14, 'legs', L)).toBe('legs');
    expect(lidKind(125, null, 36, 'legs', L)).toBe('lid');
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
  it('says how thick its closed top is at the support itself: as the rest of the print, until a print has shown better', () => {
    const files = (own: OwnValues, all: OwnValues = {}) => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], own: all, parts: [{ name: 'table', filament: 1, positions: Float64Array.from(part.positions), indices: Uint32Array.from(part.indices), own: { own_cradle: '1', ...own } }] }); if (!r.ok) throw new Error(r.issues[0]!.message); return unzipSync(r.bytes); };
    const top = (z: ReturnType<typeof files>): string | undefined => /key="top_shell_thickness" value="([^"]*)"/.exec(strFromU8(z['Metadata/model_settings.config']!).split('<part ').find((p) => p.includes('value="table, support"'))!)?.[1];
    const usual = files({}), profile = [(JSON.parse(strFromU8(usual['Metadata/project_settings.config']!)) as Record<string, string | string[]>).top_shell_thickness].flat()[0];
    expect(B.lid.topMm).toBeNull();
    expect(Number(profile)).toBeGreaterThan(0);
    expect(top(usual)).toBe(profile);
    // Solid layers that were chosen, for the part or for all, count alone: their thickness is off, for the support too.
    expect([top(files({ top_shell_layers: '4' })), top(files({}, { top_shell_layers: '4' }))]).toEqual(['0', '0']);
  });
  it('says so where it was asked for and nothing can stand', () => {
    const cube = boxes([[0, 0, 0], [20, 20, 20]]), r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], layoutOnly: true, parts: [{ name: 'cube', filament: 1, positions: Float64Array.from(cube.positions), indices: Uint32Array.from(cube.indices), own: { own_cradle: '1' } }] });
    if (!r.ok) throw new Error(r.issues[0]!.message);
    expect(r.cradles![0]!.lid).toMatchObject({ not: 'no-room' });
  });
  it('says which kind it is and what the other would cost, and makes the thin lid on walls where that was asked for', () => {
    const block = make({ own: { own_cradle: '1' } }).cradles![0]!.lid!, thin = make({ own: { own_cradle: '6' } }).cradles![0]!;
    expect(block.kind).toBe('lid');
    expect(thin).toMatchObject({ asked: true, lid: { kind: 'legs' } });
    expect(block.other).toEqual({ grams: thin.lid!.grams, minutes: thin.lid!.minutes });
    expect(thin.lid!.other).toEqual({ grams: block.grams, minutes: block.minutes });
    // In the file the support is then the lighter body.
    const size = (choice: string): number => Object.values(unzipSync(make({ own: { own_cradle: choice } }, false).bytes)).reduce((n, b) => n + b.length, 0);
    expect(size('6')).not.toBe(size('1'));
    // By itself this small one is the block.
    expect(make({ noSlicer: true }).cradles![0]!.lid).toMatchObject({ kind: 'lid', self: true });
  });
  it('costs what the plate takes with it less what it takes without it, each part its own, also joined by color', () => {
    const body = { filament: 1, positions: Float64Array.from(part.positions), indices: Uint32Array.from(part.indices), noSlicer: true as const }, lidOff = { own: { own_cradle: '0' } }, tall = boxes([[0, 0, 0], [12, 12, 24]], [[12, 0, 20], [26, 12, 24]]);
    const other = { ...body, positions: Float64Array.from(tall.positions), indices: Uint32Array.from(tall.indices) };
    const of = (on: readonly boolean[], more: Partial<FigureInput> = {}) => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], layoutOnly: true, estimate: true, parts: [{ ...body, name: 'table', ...(!on[0] && lidOff) }, { ...other, name: 'arm', ...(!on[1] && lidOff) }], own: { brim_type: 'no_brim' }, ...more }); if (!r.ok) throw new Error(r.issues[0]!.message); return { lids: r.cradles!.map((c) => c.lid), seconds: r.estimate!.reduce((n, e) => n + e.seconds, 0), grams: r.estimate!.reduce((n, e) => n + e.grams, 0) }; };
    for (const way of [{}, { byColour: true }]) {
      const both = of([true, true], way);
      for (const i of [0, 1]) {
        const without = of([i !== 0, i !== 1], way), lid = both.lids[i]!;
        expect(lid.minutes).toBeGreaterThan(0.5);
        expect(lid.minutes, `time of part ${i}`).toBeCloseTo((both.seconds - without.seconds) / 60, 1);
        expect(lid.grams, `grams of part ${i}`).toBeCloseTo(both.grams - without.grams, 1);
      }
    }
  });
  it('is not made by itself where it would add hours: it is offered with its time, and the part stays as it is', () => {
    // A plate 60 mm square, 120 mm up: the line round its block is 240 mm long in each of 600 layers of 0.2 mm.
    const big = boxes([[0, 0, 0], [10, 60, 120]], [[10, 0, 120], [70, 60, 124]]);
    const ask = (own?: Record<string, string>) => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], layoutOnly: true, parts: [{ name: 'big', filament: 1, positions: Float64Array.from(big.positions), indices: Uint32Array.from(big.indices), noSlicer: true, ...(own && { own }) }] }); if (!r.ok) throw new Error(r.issues[0]!.message); return r.cradles![0]!; };
    const said = ask();
    expect(said).toMatchObject({ can: true, asked: false, lid: { offered: true } });
    expect(said.lid!.minutes).toBeGreaterThan(B.offerFromMin);
    expect(said.lid!.self).toBeUndefined();
    // Asked for, it is made.
    const asked = ask({ own_cradle: '1' });
    expect(asked.lid!.offered).toBeUndefined();
    expect(asked).toMatchObject({ asked: true, lid: { kind: 'lid' } });
  });
  it('holds nothing up: a plate on a thin leg is named with the lid as without it, and gets the same advice for a brim or a foot', () => {
    // 40 by 20 mm on a leg of 4 by 4 mm, 46 mm high: without anything it has a thin neck and needs a foot.
    const thin = boxes([[18, 8, 0], [22, 12, 42]], [[0, 0, 42], [40, 20, 46]]), of = (own?: FigurePart['own']) => make({ positions: Float64Array.from(thin.positions), indices: Uint32Array.from(thin.indices), noSlicer: true, ...(own && { own }) });
    const bare = of({ own_cradle: '0' }), self = of(), asked = of({ own_cradle: '1' }), walls = of({ own_cradle: '6' });
    expect(self.cradles![0]!.lid).toMatchObject({ self: true });
    expect(asked.cradles![0]!.lid!.grams).toBeGreaterThan(0);
    expect(bare.risks![0]).not.toBeNull();
    expect(bare.holds![0]).toMatchObject({ need: 'foot', fine: false });
    expect(bare.holds![0]!.lever).toBeGreaterThan(10);
    for (const r of [self, asked, walls]) {
      expect(r.risks![0]).toEqual(bare.risks![0]);
      expect(r.holds![0]).toEqual(bare.holds![0]);
    }
  });
  it('keeps clear of a joined foot, which is one with the part, and the foot still counts for how the part holds', () => {
    const thin = boxes([[18, 8, 0], [22, 12, 42]], [[0, 0, 42], [40, 20, 46]]), of = (own: FigurePart['own']) => make({ positions: Float64Array.from(thin.positions), indices: Uint32Array.from(thin.indices), noSlicer: true, own });
    // Without a brim, to which the support would give way as well.
    const alone = of({ own_cradle: '1', brim_type: 'no_brim' }), footed = of({ own_cradle: '1', joined_foot: '1', brim_type: 'no_brim' }), foot = joinedFoot({ ...thin, filament: 1 }, holdDefaults)!;
    // The lid stands on less of the plate by the foot, but for the leg it went round before; what hangs over the foot has nothing below it.
    expect(foot.areaMm2).toBeGreaterThan(60);
    expect(alone.cradles![0]!.lid!.footMm2 - footed.cradles![0]!.lid!.footMm2).toBeGreaterThan(0.8 * (foot.areaMm2 - 16) - 10);
    expect(footed.cradles![0]!.lid!.leftMm2).toBeGreaterThan(alone.cradles![0]!.lid!.leftMm2 + 0.5 * (foot.areaMm2 - 16));
    expect(footed.holds![0]!.has.foot).toBe(true);
    expect(footed.holds![0]!.fine).toBe(true);
    // Drawn alone: no cell of the lid lies over the foot or closer to it than its room sideways.
    const both = { positions: [...Array.from(thin.positions), ...Array.from(foot.part.mesh.positions)], indices: [...Array.from(thin.indices), ...Array.from(foot.part.mesh.indices, (v) => v + thin.positions.length / 3)] }, { drawn } = lid(both, 0.2), F = foot.part.mesh.positions, T = foot.part.mesh.indices;
    // Seen from above, the point lies in a triangle of the foot.
    const over = (x: number, y: number): boolean => { for (let q = 0; q < T.length; q += 3) { const [a, b, c] = [3 * T[q]!, 3 * T[q + 1]!, 3 * T[q + 2]!], d = (F[b]! - F[a]!) * (F[c + 1]! - F[a + 1]!) - (F[c]! - F[a]!) * (F[b + 1]! - F[a + 1]!); if (Math.abs(d) < 1e-9) continue; const u = ((x - F[a]!) * (F[c + 1]! - F[a + 1]!) - (F[c]! - F[a]!) * (y - F[a + 1]!)) / d, v = ((F[b]! - F[a]!) * (y - F[a + 1]!) - (x - F[a]!) * (F[b + 1]! - F[a + 1]!)) / d; if (u >= 0 && v >= 0 && u + v <= 1) return true; } return false; };
    expect([over(15, 10), over(20, 10), over(30, 10)]).toEqual([true, false, false]);
    let near = 0, cells = 0;
    for (let j = 0; j < drawn.ny; j++) for (let i = 0; i < drawn.nx; i++) if (drawn.top[j * drawn.nx + i]! > 0) { const x = drawn.x0 + i * drawn.cellMm, y = drawn.y0 + j * drawn.cellMm; cells++; if ([[0, 0], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]].some(([dx, dy]) => over(x + dx!, y + dy!))) near++; }
    expect(cells).toBeGreaterThan(5000);
    expect(near).toBe(0);
  });
  it('can be switched on again after it was switched off: the row stays wherever a lid is possible', () => {
    const off = { own_cradle: '0' };
    // A model that is not cut.
    expect(make({ noSlicer: true, own: off }).cradles![0]).toEqual({ can: true, alone: true, asked: false, made: null });
    // A cut part of which only faces that show hang.
    expect(make({ noSlicer: true, hidden: new Uint8Array(24), own: off }).cradles![0]).toEqual({ can: true, alone: true, asked: false, made: null });
    // Where Bambu Studio makes the support it can be chosen in its place.
    expect(make({}).cradles![0]).toEqual({ can: true, asked: false, made: null });
    // Switched on again, it is there.
    expect(make({ noSlicer: true, own: { own_cradle: '1' } }).cradles![0]!.lid!.grams).toBeGreaterThan(0);
    // Nothing hangs: no row. On a page without a row for it, none comes by itself, but it is made where it was asked for.
    const block = boxes([[0, 0, 0], [20, 20, 20]]);
    expect(make({ positions: Float64Array.from(block.positions), indices: Uint32Array.from(block.indices), noSlicer: true }).cradles![0]).toEqual({ can: false, alone: true, asked: false, made: null });
    expect(make({ noSlicer: true, lidAsked: true }).cradles![0]).toEqual({ can: true, alone: true, asked: false, made: null });
    expect(make({ noSlicer: true, lidAsked: true, own: { own_cradle: '6' } }).cradles![0]!.lid).toMatchObject({ kind: 'legs' });
  });
  describe('and the brim', () => {
    const ring = { brim_type: 'outer_only', brim_width: '6' };
    /** The object of the saved file: its own settings, and its parts by their names with their corners as x and y. */
    const saved = (more: Partial<FigurePart>) => {
      const z = unzipSync(make(more, false).bytes), config = strFromU8(z['Metadata/model_settings.config']!), object = config.split('<object ')[1]!, names = new Map([...object.matchAll(/<part id="(\d+)"[^>]*>\s*<metadata key="name" value="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
      const models = Object.keys(z).filter((k) => /^3D\/Objects\/.*\.model$/.test(k)).map((k) => strFromU8(z[k]!)), shapes = new Map(models.flatMap((model) => model.split('<object ').slice(1)).map((o) => [names.get(/^id="(\d+)"/.exec(o)![1]!) ?? '', [...o.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])] as [number, number, number])]));
      return { object: object.split('<part ')[0]!, parts: object.split('<part ').slice(1), shapes };
    };
    const least = (a: readonly (readonly number[])[], b: readonly (readonly number[])[]): number => a.reduce((d, p) => b.reduce((e, q) => Math.min(e, Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!)), d), Infinity);
    // A low bridge on two small feet, 6 by 10 mm each, with the support between them: it stands by itself, and apart from its support no less wide than joined.
    const low = boxes([[0, 0, 0], [6, 10, 5]], [[26, 0, 0], [32, 10, 5]], [[0, 0, 5], [32, 10, 8]]), bridge = (own: Record<string, string> = {}) => ({ positions: Float64Array.from(low.positions), indices: Uint32Array.from(low.indices), noSlicer: true as const, own: { own_cradle: '1', ...own } });
    it('is not the slicer\'s where the part stands by itself: a brim that was chosen is drawn round the feet alone', () => {
      const drawn = saved(bridge(ring)), ours = drawn.parts.find((p) => p.includes('value="table, brim"'))!;
      expect(drawn.object).toContain('key="brim_type" value="no_brim"');
      expect(drawn.object).not.toContain('brim_width');
      expect(drawn.parts.some((p) => p.includes('value="table, support"'))).toBe(true);
      // One layer, laid in rings as a brim is.
      expect(ours).toContain('key="bottom_surface_pattern" value="concentric"');
      expect(ours).toContain('key="bottom_shell_layers" value="1"');
      const brim = drawn.shapes.get('table, brim')!, zs = [...new Set(brim.map((p) => p[2]))].sort((a, b) => a - b);
      expect(zs).toHaveLength(2);
      expect(zs[1]! - zs[0]!).toBeCloseTo(0.2, 6);
      // It counts as the brim the part has; that it is ours is said beside it, so that no brim of the slicer is looked for in the sliced file.
      const look = make(bridge(ring));
      expect(look.holds![0]!.has).toEqual({ brimMm: 6, foot: false });
      expect(look.ownBrims).toEqual([true]);
      expect(look.cradles![0]!.lid!.brim).toMatchObject({ how: 'apart', own: true });
    });
    it('touches a small foot on every side, also where the support stands: the support gives way to its first lines, and the two stay apart', () => {
      const drawn = saved(bridge(ring)), brim = drawn.shapes.get('table, brim')!, table = drawn.shapes.get('table')!, support = drawn.shapes.get('table, support')!;
      const x0 = Math.min(...table.map((p) => p[0])), y0 = Math.min(...table.map((p) => p[1])), floor = Math.min(...support.map((p) => p[2])), on = support.filter((p) => p[2] < floor + 0.01);
      for (const side of [[0, 5], [3, 0], [3, 10], [6, 5], [6, 2], [6, 8], [26, 5], [32, 5]]) expect(least([[x0 + side[0]!, y0 + side[1]!]], brim)).toBeLessThan(0.5);
      expect(Math.max(...on.map((p) => p[0])) - x0).toBeGreaterThan(20);
      expect(least(on, brim)).toBeGreaterThan(B.brim.clearMm - 2 * B.brim.cellMm);
      // On that side the brim is as wide as the support gives way; on the others it is as wide as chosen.
      const beside = brim.filter((p) => p[1] > y0 + 3 && p[1] < y0 + 7 && p[0] > x0 + 6 && p[0] < x0 + 16), far = brim.filter((p) => p[1] > y0 + 3 && p[1] < y0 + 7 && p[0] < x0);
      expect(Math.max(...beside.map((p) => p[0])) - (x0 + 6)).toBeGreaterThan(B.brim.besideMm - B.brim.cellMm);
      expect(Math.max(...beside.map((p) => p[0])) - (x0 + 6)).toBeLessThan(B.brim.besideMm + 1.5);
      expect(x0 - Math.min(...far.map((p) => p[0]))).toBeGreaterThan(6 - B.brim.cellMm);
      // What the support gives way for is said: more of the part has nothing below it than without a brim.
      const with_ = make(bridge(ring)).cradles![0]!.lid!, without = make(bridge({ brim_type: 'no_brim' })).cradles![0]!.lid!;
      expect(with_.footMm2).toBeLessThan(without.footMm2 - 2 * 10 * (B.brim.besideMm - 1));
      expect(with_.leftMm2).toBeGreaterThan(without.leftMm2);
      expect(with_.leftMm2 - without.leftMm2).toBeLessThan(2 * 10 * (B.brim.besideMm + 1.5));
    });
    it('gives way itself where the foot is not small: the support stays whole, and the brim is left out beside it', () => {
      // Two feet of 20 by 10 mm, 5 mm high, with a slab across them: the support stands between the feet.
      const broad = boxes([[0, 0, 0], [20, 10, 5]], [[50, 0, 0], [70, 10, 5]], [[0, 0, 5], [70, 10, 8]]), wide = (own: Record<string, string>) => ({ positions: Float64Array.from(broad.positions), indices: Uint32Array.from(broad.indices), noSlicer: true as const, own: { own_cradle: '1', ...own } });
      const with_ = make(wide(ring)).cradles![0]!.lid!, without = make(wide({ brim_type: 'no_brim' })).cradles![0]!.lid!;
      expect(with_.brim).toMatchObject({ how: 'apart', own: true });
      expect(with_.footMm2).toBe(without.footMm2);
      expect(with_.leftMm2).toBe(without.leftMm2);
      const drawn = saved(wide(ring)), brim = drawn.shapes.get('table, brim')!, part = drawn.shapes.get('table')!, support = drawn.shapes.get('table, support')!;
      const x0 = Math.min(...part.map((p) => p[0])), y0 = Math.min(...part.map((p) => p[1])), floor = Math.min(...support.map((p) => p[2])), on = support.filter((p) => p[2] < floor + 0.01);
      expect(least(on, brim)).toBeGreaterThan(B.brim.clearMm - 2 * B.brim.cellMm);
      // Nothing of it between the feet, where the support stands; all of it on the other sides.
      expect(brim.some((p) => p[0] > x0 + 20.2 && p[0] < x0 + 49.8 && p[1] > y0 + 1 && p[1] < y0 + 9)).toBe(false);
      for (const side of [[0, 5], [10, 0], [10, 10], [70, 5], [60, 0]]) expect(least([[x0 + side[0]!, y0 + side[1]!]], brim)).toBeLessThan(0.5);
      expect(x0 - Math.min(...brim.map((p) => p[0]))).toBeGreaterThan(6 - B.brim.cellMm);
      expect(make(wide(ring)).holds![0]!.has).toEqual({ brimMm: 6, foot: false });
    });
    it('comes by itself for a small foot as before, and is then drawn too', () => {
      const self = make(bridge()), bare = make(bridge({ own_cradle: '0' }));
      expect(bare.holds![0]!.has).toMatchObject({ small: 'outside' });
      expect(self.holds![0]).toEqual(bare.holds![0]);
      expect(self.ownBrims).toEqual([true]);
      expect(bare.ownBrims).toBeUndefined();
      const file = saved(bridge());
      expect(file.parts.some((p) => p.includes('value="table, brim"'))).toBe(true);
      expect(file.object).toContain('key="brim_type" value="no_brim"');
      // The first layer of a small foot is not drawn in, with our brim as with the slicer's.
      expect(file.object).toContain('key="elefant_foot_compensation" value="0"');
      expect(saved(bridge({ own_cradle: '0' })).object).toContain('key="elefant_foot_compensation" value="0"');
    });
    it('reaches the foot as it is printed where edges that fit are set back in the first layer, and comes after the shape that is taken away', () => {
      const hidden = new Uint8Array(low.indices.length / 3).fill(1), fit = saved({ ...bridge({ free_edge: '1' }), hidden }), plain = saved({ ...bridge(), hidden }), back = splitterDefaults.jointRoom.firstLayer.backMm;
      // Where the brim begins on the outer side of the first foot, from the edge of that foot as it is drawn.
      const inner = (file: typeof fit): number => { const table = file.shapes.get('table')!, x0 = Math.min(...table.map((p) => p[0])), y0 = Math.min(...table.map((p) => p[1])); return Math.max(...file.shapes.get('table, brim')!.filter((p) => Math.abs(p[1] - (y0 + 5)) < 0.6 && p[0] < x0 + 3).map((p) => p[0])) - x0; };
      const at = (file: typeof fit, name: string): number => file.parts.findIndex((p) => p.includes(`value="table, ${name}"`));
      // The edge of the foot goes back in the first layer, and the brim goes with it: nothing is left between the two.
      expect(at(fit, 'room for the first layer')).toBeGreaterThanOrEqual(0);
      expect(inner(fit)).toBeGreaterThan(back - B.brim.cellMm);
      expect(inner(fit)).toBeLessThan(back + B.brim.cellMm);
      expect(at(plain, 'room for the first layer')).toBe(-1);
      expect(Math.abs(inner(plain))).toBeLessThan(B.brim.cellMm);
      // After it in the file: the slicer takes that shape only from what comes before it.
      expect(at(fit, 'brim')).toBeGreaterThan(at(fit, 'room for the first layer'));
      expect(at(fit, 'support, brim')).toBeGreaterThan(at(fit, 'room for the first layer'));
      // It still counts as the brim the part has.
      expect(make({ ...bridge({ free_edge: '1' }), hidden }).holds![0]!.has).toMatchObject({ brimMm: 2 });
    });
    it('stays the slicer\'s, round part and support, where apart the two would stand less wide: a part on one leg with its support beside it', () => {
      // The table: until its top reaches the support, it stands on its one leg. With one brim round both, the support is part of what it stands on.
      for (const own of [{}, ring]) {
        const look = make({ noSlicer: true, own }), file = saved({ noSlicer: true, own });
        expect(look.holds![0]!.need).toBe('ok');
        expect(look.cradles![0]!.lid!.brim).toEqual({ how: 'one', wider: true });
        expect(file.object).toContain('key="brim_type" value="outer_only"');
        expect(file.parts.some((p) => p.includes(', brim"'))).toBe(false);
        expect(look.ownBrims).toBeUndefined();
        // The support gives way to nothing: it stands where it stands without a brim.
        expect(look.cradles![0]!.lid!.footMm2).toBe(make({ noSlicer: true, own: { brim_type: 'no_brim' } }).cradles![0]!.lid!.footMm2);
      }
      expect(saved({ noSlicer: true, own: ring }).object).toContain('key="brim_width" value="6"');
      // By itself it is the brim of its small foot, which touches it.
      expect(saved({ noSlicer: true }).object).toContain('key="brim_object_gap" value="0"');
      expect(make({ noSlicer: true }).holds![0]!.has).toMatchObject({ small: 'outside' });
    });
    it('is none where the slicer was to decide by itself, since it would decide for part and support as one; without the support nothing changes', () => {
      // Low and wide: it needs no brim, and gets none for a small foot.
      const low = boxes([[0, 0, 0], [30, 24, 6]], [[30, 0, 3], [50, 24, 6]]), wide = { positions: Float64Array.from(low.positions), indices: Uint32Array.from(low.indices), noSlicer: true as const };
      const auto = saved(wide);
      expect(auto.parts.some((p) => p.includes('value="table, support"'))).toBe(true);
      expect(auto.object).toContain('key="brim_type" value="no_brim"');
      expect(auto.parts.some((p) => p.includes(', brim"'))).toBe(false);
      expect(make(wide).holds![0]!.has).toEqual({ brimMm: 0, foot: false });
      expect(make(wide).ownBrims).toBeUndefined();
      // Without the support: the slicer's brim, as chosen or left to it.
      expect(saved({ ...wide, own: { own_cradle: '0' } }).object).not.toContain('brim_type');
      const plain = saved({ ...wide, own: { own_cradle: '0', ...ring } });
      expect(plain.object).toContain('key="brim_type" value="outer_only"');
      expect(plain.object).toContain('key="brim_width" value="6"');
      expect(plain.parts.some((p) => p.includes(', brim"'))).toBe(false);
      expect(make({ ...wide, own: { own_cradle: '0', ...ring } }).ownBrims).toBeUndefined();
      // Switched off by hand stays off.
      expect(saved({ ...wide, own: { brim_type: 'no_brim' } }).parts.some((p) => p.includes(', brim"'))).toBe(false);
    });
    describe('is decided by how the part stands by its own foot', () => {
      const as = (m: Mesh) => ({ positions: Float64Array.from(m.positions), indices: Uint32Array.from(m.indices), noSlicer: true as const });
      const from = (shape: readonly (readonly number[])[]): [number, number, number] => [0, 1, 2].map((k) => Math.min(...shape.map((p) => p[k]!))) as [number, number, number];
      // A thin post with an arm at its top: it does not stand by itself.
      const post = as(boxes([[0, 0, 0], [6, 6, 30]], [[6, 0, 26], [26, 6, 30]]));
      it('gives a part that does not stand by itself one brim round part and support: the slicer\'s, and never left to the slicer', () => {
        const look = make(post), file = saved(post);
        expect(look.holds![0]!.need).not.toBe('ok');
        expect(look.cradles![0]!.lid!.brim).toEqual({ how: 'one' });
        expect(file.parts.some((p) => p.includes('value="table, support"'))).toBe(true);
        expect(file.parts.some((p) => p.includes(', brim"'))).toBe(false);
        expect(file.object).toContain('key="brim_type" value="outer_only"');
        expect(file.object).toContain(`key="brim_width" value="${holdDefaults.brimMm}"`);
        expect(look.holds![0]!.has.brimMm).toBe(holdDefaults.brimMm);
        expect(look.ownBrims).toBeUndefined();
        // "The slicer decides", chosen by hand, is decided by the app all the same.
        expect(saved({ ...post, own: { brim_type: 'auto_brim' } }).object).toContain('key="brim_type" value="outer_only"');
        // A brim that was chosen stays as chosen, round both.
        const narrow = { ...post, own: { brim_type: 'outer_only', brim_width: '3' } }, chosen = saved(narrow);
        expect(chosen.object).toContain('key="brim_width" value="3"');
        expect(chosen.parts.some((p) => p.includes(', brim"'))).toBe(false);
        expect(make(narrow).cradles![0]!.lid!.brim).toEqual({ how: 'one' });
        // The support gives way to nothing here: it stands where it stands without a brim.
        expect(look.cradles![0]!.lid!.footMm2).toBe(make({ ...post, own: { brim_type: 'no_brim' } }).cradles![0]!.lid!.footMm2);
        // Switched off by hand stays off, and nothing is said of it.
        expect(make({ ...post, own: { brim_type: 'no_brim' } }).cradles![0]!.lid!.brim).toBeUndefined();
        expect(saved({ ...post, own: { brim_type: 'no_brim' } }).object).toContain('key="brim_type" value="no_brim"');
      });
      it('draws that brim itself where a face that shows lies on the plate, and keeps clear of it; a small foot keeps a brim that touches it', () => {
        // A tower on a foot that is not small, too tall for it, with an arm at its top. Its underside on the plate shows.
        const tower = boxes([[0, 0, 0], [30, 30, 85]], [[30, 0, 78], [40, 30, 85]]), n = tower.indices.length / 3, onPlate = (t: number): boolean => [0, 1, 2].every((e) => tower.positions[3 * tower.indices[3 * t + e]! + 2] === 0);
        const shows = { ...as(tower), hidden: Uint8Array.from({ length: n }, (_, t) => (onPlate(t) ? 0 : 1)) }, look = make(shows), file = saved(shows);
        expect(look.holds![0]!.need).not.toBe('ok');
        expect(look.holds![0]!.has.small).toBeUndefined();
        // All of its foot shows, so the brim lies against none of it, and that is said.
        expect(look.cradles![0]!.lid!.brim).toEqual({ how: 'one', clear: true, bare: true });
        expect(file.object).toContain('key="brim_type" value="no_brim"');
        const brim = file.shapes.get('table, brim')!, [x0, y0, z0] = from(file.shapes.get('table')!), support = file.shapes.get('table, support')!.filter((p) => p[2] < z0 + 0.01);
        expect(least([[0, 0], [15, 0], [30, 0], [0, 15], [0, 30], [15, 30], [30, 30]].map(([x, y]) => [x0 + x!, y0 + y!]), brim)).toBeGreaterThan(B.brim.clearMm - 2 * B.brim.cellMm);
        // It lies against the support, and round it as wide as a brim the page advises.
        expect(least(support, brim)).toBeLessThan(0.5);
        expect(Math.max(...brim.map((p) => p[0])) - Math.max(...support.map((p) => p[0]))).toBeGreaterThan(holdDefaults.brimMm - 2 * B.brim.cellMm);
        expect([...new Set(brim.map((p) => p[2]))]).toHaveLength(2);
        // It does not touch the part, so it does not count as the part's brim.
        expect(look.holds![0]!.has.brimMm).toBe(0);
        // A brim chosen by hand stays the slicer's, as chosen, and touches the part: nothing is drawn in its place.
        const byHand = { ...shows, own: { brim_type: 'outer_only', brim_width: '6' } }, hand = saved(byHand), handLook = make(byHand);
        expect(handLook.cradles![0]!.lid!.brim).toEqual({ how: 'one' });
        expect(hand.object).toContain('key="brim_type" value="outer_only"');
        expect(hand.object).toContain('key="brim_width" value="6"');
        expect(hand.parts.some((p) => p.includes(', brim"'))).toBe(false);
        expect(handLook.holds![0]!.has.brimMm).toBe(6);
        // The same tower with its underside hidden: the slicer's brim round both.
        const under = { ...as(tower), hidden: new Uint8Array(n).fill(1) };
        expect(make(under).cradles![0]!.lid!.brim).toEqual({ how: 'one' });
        // Its first layer is not drawn in, so that the brim lies against support and part. With the brim drawn by the app it is left as it is.
        expect(saved(under).object).toContain('key="elefant_foot_compensation" value="0"');
        expect(file.object).not.toContain('elefant_foot_compensation');
        // A small foot that shows keeps the brim that touches it: small parts came off a real plate where it did not.
        const tip = { ...post, hidden: new Uint8Array(24) };
        expect(make(tip).holds![0]!.has.small).toBe('outside');
        expect(make(tip).cradles![0]!.lid!.brim).toEqual({ how: 'one' });
        expect(saved(tip).object).toContain('key="brim_type" value="outer_only"');
      }, 120_000);
      it('counts that brim as the part\'s only where it lies against most of the part\'s own foot, and says so where it does not', () => {
        const arm: [number[], number[]] = [[30, 0, 78], [40, 30, 85]], onPlate = (m: Mesh, t: number): boolean => [0, 1, 2].every((e) => m.positions[3 * m.indices[3 * t + e]! + 2] === 0);
        // A corner of the underside shows, 2 by 10 mm: the brim keeps clear of it and lies against the rest of the foot.
        const corner = boxes([[0, 0, 0], [2, 10, 85]], [[0, 10, 0], [2, 30, 85]], [[2, 0, 0], [30, 30, 85]], arm), most = make({ ...as(corner), hidden: Uint8Array.from({ length: corner.indices.length / 3 }, (_, t) => (t < 12 && onPlate(corner, t) ? 0 : 1)) });
        expect(most.cradles![0]!.lid!.brim).toEqual({ how: 'one', clear: true });
        expect(most.holds![0]!.has.brimMm).toBe(holdDefaults.brimMm);
        // All of it shows but a strip of 4 mm along one side: the brim lies against that strip only, and does not count as a brim all round.
        const strip = boxes([[0, 0, 0], [4, 30, 85]], [[4, 0, 0], [30, 30, 85]], arm), little = { ...as(strip), hidden: Uint8Array.from({ length: strip.indices.length / 3 }, (_, t) => (t >= 12 && onPlate(strip, t) ? 0 : 1)) }, look = make(little), file = saved(little);
        expect(look.cradles![0]!.lid!.brim).toEqual({ how: 'one', clear: true, bare: true });
        expect(look.holds![0]!.has.brimMm).toBe(0);
        const [x0, y0] = from(file.shapes.get('table')!);
        expect(least([[x0, y0 + 15]], file.shapes.get('table, brim')!)).toBeLessThan(0.5);
      }, 120_000);
      it('gives every piece of the support that stands alone a brim of its own, clear of a part that stands by itself', () => {
        // A leg in the middle with a slab that hangs out to both sides: two blocks of support that touch nowhere.
        const tee = as(boxes([[20, 0, 0], [30, 24, 12]], [[0, 0, 8], [50, 24, 12]])), look = make(tee), file = saved(tee);
        expect(look.holds![0]!.need).toBe('ok');
        expect(look.cradles![0]!.lid!.brim).toEqual({ how: 'apart', pieces: 2 });
        expect(file.object).toContain('key="brim_type" value="no_brim"');
        expect(file.parts.some((p) => p.includes('value="table, brim"'))).toBe(false);
        const brim = file.shapes.get('table, support, brim')!, [x0, y0, z0] = from(file.shapes.get('table')!), support = file.shapes.get('table, support')!.filter((p) => p[2] < z0 + 0.01);
        expect(least([[20, 0], [20, 12], [20, 24], [25, 0], [25, 24], [30, 0], [30, 12], [30, 24]].map(([x, y]) => [x0 + x!, y0 + y!]), brim)).toBeGreaterThan(B.brim.clearMm - 2 * B.brim.cellMm);
        // Round both blocks, on the outside, as wide as it is to be.
        for (const side of [Math.min, Math.max]) expect(Math.abs(side(...brim.map((p) => p[0])) - side(...support.map((p) => p[0])))).toBeGreaterThan(B.brim.pieceMm - 2 * B.brim.cellMm);
        expect(least(support, brim)).toBeLessThan(0.5);
        expect([...new Set(brim.map((p) => p[2]))]).toHaveLength(2);
        // The part has no brim, and none of the slicer's is looked for.
        expect(look.holds![0]!.has).toEqual({ brimMm: 0, foot: false });
        expect(look.ownBrims).toBeUndefined();
      });
    });
  });
  it('takes the layer height that is printed', () => {
    const top = (own: Record<string, string>): number => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], layoutOnly: true, own, parts: [{ name: 'table', filament: 1, positions: Float64Array.from(part.positions), indices: Uint32Array.from(part.indices), noSlicer: true }] }); if (!r.ok) throw new Error(r.issues[0]!.message); return r.cradles![0]!.lid!.grams; };
    // A lower lid under thicker layers: a little less of it.
    expect(top({ layer_height: '0.2' })).toBeLessThan(top({ layer_height: '0.08' }));
  });
  it('leaves the hollow support to a part that would tip over: one that stands well is not offered it beside the smooth one', () => {
    // A wide block with a ledge at one side, 6 mm up, whose underside is hidden.
    const sturdy = boxes([[0, 0, 0], [30, 24, 10]], [[30, 0, 6], [40, 24, 10]]), hidden = Uint8Array.from({ length: 24 }, (_, t) => (t === 12 || t === 13 ? 1 : 0));
    const said = make({ positions: Float64Array.from(sturdy.positions), indices: Uint32Array.from(sturdy.indices), hidden, own: { own_cradle: '1' } }).cradles![0]!;
    expect(said.lid).toBeDefined();
    expect(said.cradle).toBeUndefined();
    // A model that is not cut: only the smooth one is of use.
    expect(make({ own: { own_cradle: '1' } }).cradles![0]!.cradle).toBeUndefined();
  });
  describe('and layers that change in height', () => {
    type Shape = { mesh: Mesh; under: (x: number) => number };
    /** A closed prism: a convex outline in x and z, counter-clockwise seen from the front, from y = 0 to `wide`. */
    const prism = (xz: [number, number][], wide = 8): Mesh => { const n = xz.length; return { positions: [...xz.flatMap(([x, z]) => [x, 0, z]), ...xz.flatMap(([x, z]) => [x, wide, z])], indices: [...Array.from({ length: n - 2 }, (_, k) => [0, k + 1, k + 2, n, n + k + 2, n + k + 1]).flat(), ...Array.from({ length: n }, (_, i) => { const j = (i + 1) % n; return [i, n + j, j, i, n + i, n + j]; }).flat()] }; };
    const both = (a: Mesh, b: Mesh): Mesh => ({ positions: [...Array.from(a.positions), ...Array.from(b.positions)], indices: [...Array.from(a.indices), ...Array.from(b.indices, (t) => t + a.positions.length / 3)] });
    /** A leg from x = 0 to 10 and a slab from 10 to 40 whose underside is `under(x)` high: flat, rising one in ten, or round like the underside of a lock of hair. */
    const onLeg = (top: number, slab: [number, number][], under: (x: number) => number): Shape => ({ mesh: both(prism([[0, 0], [10, 0], [10, top], [0, top]]), prism(slab)), under });
    const flat = (u: number): Shape => onLeg(u + 4, [[10, u], [40, u], [40, u + 4], [10, u + 4]], () => u);
    const slanted = (u: number): Shape => onLeg(u + 7, [[10, u], [40, u + 3], [40, u + 7], [10, u + 7]], (x) => u + (x - 10) / 10);
    const arc = (u: number, x: number): number => u + 40 - Math.sqrt(1600 - (x - 25) ** 2);
    const round = (u: number): Shape => onLeg(u + 8, [...Array.from({ length: 31 }, (_, k): [number, number] => [10 + k, arc(u, 10 + k)]), [40, u + 8], [10, u + 8]], (x) => { const a = Math.floor(x); return arc(u, a) + (x - a) * (arc(u, Math.min(40, a + 1)) - arc(u, a)); });
    // A low hill: its sides rise at 35 degrees, so layers that follow it are thinner than the usual one.
    const hill: Mesh = { positions: [0, 0, 0, 40, 0, 0, 40, 40, 0, 0, 40, 0, 20, 20, 14], indices: [0, 2, 1, 0, 3, 2, 0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4] };
    /**
     * Read back from the saved file: its own list of layers, and for every flat piece of the top of the smooth support how many layers of that list stay empty between it and
     * the lowest of the underside over that piece. `least` and `most` of that over all pieces. A layer prints what its middle cuts;
     * one whose middle is within half a thousandth of the support's top or of the underside counts as printing it. `thick` and `thin`: the thickest and thinnest layer below the part.
     */
    const read = ({ mesh: m, under }: Shape, all: Record<string, string>, beside?: Record<string, string>): { least: number; most: number; thick: number; thin: number; places: number } => {
      const mesh = (of: Mesh) => ({ positions: Float64Array.from(of.positions), indices: Uint32Array.from(of.indices) });
      const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], own: all, parts: [{ name: 'table', filament: 1, ...mesh(m), noSlicer: true }, ...(beside ? [{ name: 'hill', filament: 1, ...mesh(hill), own: beside }] : [])], ...(beside && { byColour: true }) });
      if (!r.ok) throw new Error(r.issues[0]!.message);
      const z = unzipSync(r.bytes), object = strFromU8(z['Metadata/model_settings.config']!).split('<object ')[1]!, names = new Map([...object.matchAll(/<part id="(\d+)"[^>]*>\s*<metadata key="name" value="([^"]*)"/g)].map((p) => [p[1]!, p[2]!]));
      const points = new Map(Object.keys(z).filter((k) => /^3D\/Objects\/.*\.model$/.test(k)).flatMap((k) => strFromU8(z[k]!).split('<object ').slice(1)).map((o) => [names.get(/^id="(\d+)"/.exec(o)![1]!) ?? '', { at: [...o.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].map((p) => [Number(p[1]), Number(p[3])] as [number, number]), faces: [...o.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].map((p) => [Number(p[1]), Number(p[2]), Number(p[3])] as [number, number, number]) }]));
      // One object, also by color, and its one list.
      const lists = strFromU8(z['Metadata/layer_heights_profile.txt']!).split('\n').filter(Boolean);
      expect(lists).toHaveLength(1);
      const part = points.get('table')!.at, lid = points.get('table, support')!, x0 = Math.min(...part.map((p) => p[0])), low = Math.min(...part.map((p) => p[1])), high = Math.max(...part.map((p) => p[1])) - low;
      // Not turned on the plate: where the support is, is read along x. By color it may be turned, and there the underside is flat.
      if (!beside) expect(Math.max(...part.map((p) => p[0])) - x0).toBeCloseTo(40, 3);
      const profile = lists[0]!.split('|')[1]!.trim(), tops = topsOfProfile(profile, Number(profile.split(';')[1]), high), mid = (k: number): number => (tops[k]! + (k ? tops[k - 1]! : 0)) / 2;
      // The flat pieces of the support's top: from where to where along x, and how high.
      const top = new Map<string, [number, number, number]>();
      for (const face of lid.faces) { const [a, b, c] = face.map((v) => lid.at[v]!) as [[number, number], [number, number], [number, number]]; if (a[1] - low > 1e-6 && Math.abs(a[1] - b[1]) < 1e-6 && Math.abs(a[1] - c[1]) < 1e-6) { const from = Math.min(a[0], b[0], c[0]) - x0, to = Math.max(a[0], b[0], c[0]) - x0; top.set(`${from.toFixed(3)} ${to.toFixed(3)} ${(a[1] - low).toFixed(4)}`, [from, to, a[1] - low]); } }
      let least = Infinity, most = 0, thick = 0, thin = Infinity, lowest = Infinity;
      for (const [from, to, t] of top.values()) {
        let u = Infinity;
        for (let s = 0; s <= 20; s++) u = Math.min(u, under(Math.min(40, Math.max(10, from + (s / 20) * (to - from)))));
        let last = -1, first = tops.length;
        for (let k = 0; k < tops.length; k++) { if (mid(k) < t + 5e-4) last = k; if (mid(k) > u - 5e-4) { first = k; break; } }
        least = Math.min(least, first - last - 1); most = Math.max(most, first - last - 1); lowest = Math.min(lowest, u);
      }
      for (let k = 1; k < tops.length; k++) { const h = tops[k]! - tops[k - 1]!; if (tops[k]! > lowest - 3 && tops[k]! < lowest + 3) { thick = Math.max(thick, h); if (tops[k]! < lowest) thin = Math.min(thin, h); } }
      return { least, most, thick, thin, places: top.size };
    };
    /** Undersides from 12 mm up in steps of 0.04 mm. */
    const from12 = (n: number): number[] => Array.from({ length: n }, (_, k) => 12 + k * 0.04);
    const oneEmpty = (all: ReturnType<typeof read>[]): void => { expect(all.map((a) => [a.least, a.most])).toEqual(all.map(() => [1, 1])); for (const a of all) expect(a.places).toBeGreaterThan(50); };
    // Until 2026-12-31 the room was one usual layer: with layers of 0.2 mm in a print of 0.12 the support and the part were in layers that follow each other at 10 of these 25 heights.
    it('leaves just one layer of the file empty below a flat underside, over a millimeter of heights, where the layers follow the shape', () => {
      const all = from12(25).map((u) => read(flat(u), { layer_height: '0.12', follow_layers: '1' }));
      expect(Math.max(...all.map((a) => a.thick))).toBeGreaterThan(0.19);
      oneEmpty(all);
    }, 240_000);
    it('also at 0.16 mm, and with the thicker layers of "Faster" at 0.2 mm', () => {
      oneEmpty(from12(25).map((u) => read(flat(u), { layer_height: '0.16', follow_layers: '1' })));
      const fast = from12(25).map((u) => read(flat(u), { layer_height: '0.2', follow_layers: '1', follow_fine: '100' }));
      expect(Math.max(...fast.map((a) => a.thick))).toBeGreaterThan(0.27);
      oneEmpty(fast);
    }, 480_000);
    it('and where the app chooses the layers by itself', () => { oneEmpty(from12(5).map((u) => read(flat(u), { layer_height: '0.12', follow_layers: '2' }))); }, 120_000);
    it('leaves a layer empty at every place below an underside that slants or is round', () => {
      const ways: Record<string, string>[] = [{ layer_height: '0.12', follow_layers: '1' }, { layer_height: '0.16', follow_layers: '1' }, { layer_height: '0.2', follow_layers: '1', follow_fine: '100' }];
      for (const all of ways) {
        for (const shape of [slanted(12), slanted(12.52), round(12), round(12.52)]) {
          const a = read(shape, all);
          expect(a.places).toBeGreaterThan(50);
          expect(a.least).toBeGreaterThanOrEqual(1);
          // Never far below it either: three layers at most where the underside rises within a step.
          expect(a.most).toBeLessThanOrEqual(4);
        }
      }
    }, 240_000);
    it('and by color, where a part with even layers is one object with a part whose layers change', () => {
      // The object takes the finer layers of the two: below the underside they are thinner than the table's own, so they no longer lie where its even ones would.
      // Its list is put together after the support is made, so here the room is the thickest layer any of its parts may get.
      const all = from12(8).map((u) => read(flat(u), { layer_height: '0.12' }, { follow_layers: '1' }));
      expect(Math.min(...all.map((a) => a.thin))).toBeLessThan(0.11);
      for (const a of all) { expect(a.least).toBeGreaterThanOrEqual(1); expect(a.most).toBeLessThanOrEqual(3); }
    }, 120_000);
  });
});
