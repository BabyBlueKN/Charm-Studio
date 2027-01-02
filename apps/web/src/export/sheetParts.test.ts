import { buildFigureProject, solidPart } from '@charm-studio/bambu3mf';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { writeGlb } from '@charm-studio/io';
import { loadEngine } from '@charm-studio/mesh';
import { read3mf, type Shape } from '../state/read3mf';
import { readShapes } from '../state/readShapes';
import { withFigures } from './figureSet';
import { howOf, partsOfShapes, ringsIn, sizeOf, turnedTo, withPlaces, type SheetPart } from './sheetParts';

const box = (name: string, [x, y, z]: [number, number, number], [w, d, h]: [number, number, number], rgb?: (t: number) => [number, number, number], from?: Partial<NonNullable<Shape['from']>>): Shape => ({
  name, positions: Float32Array.from([0, 0, 0, w, 0, 0, w, d, 0, 0, d, 0, 0, 0, h, w, 0, h, w, d, h, 0, d, h].map((v, i) => v + [x, y, z][i % 3]!)),
  indices: Uint32Array.from([0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]),
  ...(rgb && { rgb: Uint8Array.from(Array.from({ length: 12 }, (_, t) => rgb(t)).flat()) }),
  ...(from && { from: { item: 0, object: '1', copy: 0, part: '1', kind: 'normal_part', printable: true, slot: 1, turn: '', matrix: [], ...from } }),
});
const red: [number, number, number] = [255, 0, 0], blue: [number, number, number] = [0, 0, 255];

describe('the parts of a file', () => {
  it('makes volumes that touch one part, and those that stand by themselves parts of their own', () => {
    const r = partsOfShapes([box('body', [0, 0, 0], [20, 20, 20], () => red, {}), box('eye', [5, 5, 20], [4, 4, 2], () => blue, {}), box('shoe', [40, 0, 0], [10, 10, 10], () => red, {})], 1, true);
    expect(r.map((p) => [p.name, p.hexes, !!p.part.paint])).toEqual([['body', ['#FF0000', '#0000FF'], true], ['shoe', ['#FF0000'], false]]);
    expect(sizeOf(r[0]!.part.positions)).toEqual([20, 20, 22]);
    // Each stands in the middle and on the plate.
    expect(Math.min(...Array.from(r[1]!.part.positions).filter((_, i) => i % 3 === 0))).toBe(-5);
  });
  it('leaves out helpers and what the file does not print', () => {
    const r = partsOfShapes([box('part', [0, 0, 0], [9, 9, 9], undefined, {}), box('blocker', [0, 0, 0], [9, 9, 9], undefined, { kind: 'support_blocker' }), box('off', [30, 0, 0], [9, 9, 9], undefined, { item: 1, printable: false })], 1, true);
    expect(r.map((p) => p.name)).toEqual(['part']);
  });
  it('keeps a few colors, and prints something with many in its main one', () => {
    const [few, many] = partsOfShapes([box('few', [0, 0, 0], [9, 9, 9], (t) => (t < 4 ? blue : red)), box('many', [0, 0, 0], [9, 9, 9], (t) => (t < 10 ? [200 + t, 10, 10] : [0, 0, 90 * (t - 9)]))], 1, true);
    expect(few!.hexes).toHaveLength(2);
    expect(many).toMatchObject({ many: true, hexes: [expect.stringMatching(/^#C[C-F]0A0A$/)] });
    expect(many!.part.paint).toBeUndefined();
  });
  it('lays a part on its best side, turns it back, and gives it the size asked for', () => {
    const [p] = partsOfShapes([box('board', [0, 0, 0], [4, 30, 40])], 2, false);
    expect(sizeOf(p!.part.positions)[2]).toBeCloseTo(8, 3);
    expect(sizeOf(turnedTo(p!.stood!, p!.part.indices as Uint32Array, false)).map(Math.round)).toEqual([8, 60, 80]);
  });
  it('prints one part another way than the rest', () => {
    const part = { ...partsOfShapes([box('part', [0, 0, 0], [9, 9, 9])], 1, true)[0]!.part, hidden: Uint8Array.from({ length: 12 }, (_, t) => (t < 2 ? 1 : 0)), own: { wall_loops: '3', sparse_infill_density: '20' } }, here = new Map([[0, '4']]), none = new Map([[1, '8']]);
    expect(howOf(part, undefined, undefined, false)).toEqual({ ...part, lidAsked: true });
    expect(howOf(part, { walls: 5, smooth: true }, undefined, false).own).toEqual({ wall_loops: '5', sparse_infill_density: '20', ironing_type: 'top' });
    expect(howOf(part, { walls: 5, own: { fill_range: '2-4:60%' } }, undefined, false).own).toEqual({ wall_loops: '5', sparse_infill_density: '20', fill_range: '2-4:60%' });
    expect([...howOf(part, { seam: true }, undefined, false).marks!]).toEqual([['paint_seam', new Map([[0, '4'], [1, '4']])]]);
    // No support for all, or for this part: only where it was painted.
    expect(howOf(part, undefined, undefined, true)).toEqual({ ...part, noSlicer: true, lidAsked: true });
    expect(howOf(part, { support: 'none' }, none, false)).toMatchObject({ noSlicer: true });
    expect(howOf(part, { support: 'none' }, none, false).marks).toBeUndefined();
    const some = howOf(part, { support: 'none' }, here, true);
    expect([some.support, some.noSlicer]).toEqual([undefined, undefined]);
    expect([...some.marks!.get('paint_supports')!.values()]).toEqual(['4', ...Array.from({ length: 11 }, () => '8')]);
    expect(howOf(part, undefined, none, false).marks!.get('paint_supports')).toEqual(none);
  });
  it('keeps our own support of a part, also with no support from the slicer for all or for that part', () => {
    // On a thin leg at one side, with a hidden underside 12 mm up.
    const leg = box('leg', [-6, 0, 0], [6, 6, 21.6]), slab = box('slab', [0, 0, 12], [20, 20, 10]), hidden = Uint8Array.from({ length: 24 }, (_, t) => (t < 2 || t === 12 || t === 13 ? 1 : 0));
    const arm = { name: 'Arm', filament: 1, positions: [...leg.positions, ...slab.positions], indices: [...leg.indices, ...Array.from(slab.indices, (v) => v + 8)], hidden }, basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!;
    const said = (own: Record<string, string>, how: Parameters<typeof howOf>[1], bare: boolean) => {
      const ask = { title: '', catalog, presets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], parts: [howOf({ ...arm, own }, how, undefined, bare)] }, file = buildFigureProject(ask), look = buildFigureProject({ ...ask, layoutOnly: true });
      if (!file.ok || !look.ok) throw new Error('No file.');
      const config = strFromU8(unzipSync(file.bytes)['Metadata/model_settings.config']!);
      return { ours: /upport of our own|, support|rib beside it/.test(config), slicer: /key="enable_support" value="(\d)"/.exec(config.split('<object ')[1]!)?.[1], risk: look.risks![0]?.why ?? null };
    };
    for (const kind of ['5', '2']) {
      expect(said({ own_cradle: kind }, undefined, true)).toEqual({ ours: true, slicer: '0', risk: null });
      expect(said({ own_cradle: kind }, { support: 'none' }, false)).toEqual({ ours: true, slicer: '0', risk: null });
    }
    // Nothing chosen: the list of several files has no row for the smooth support yet, so none comes there by itself.
    expect(said({}, undefined, true)).toEqual({ ours: false, slicer: '0', risk: 'top' });
    // Asked for, it stands there. It touches nowhere and holds nothing, so the part is named as without it.
    expect(said({ own_cradle: '1' }, undefined, true)).toEqual({ ours: true, slicer: '0', risk: 'top' });
  });
  it('solid plastic round a hole comes along from a model, turned, larger and away again, in the part that has the hole', async () => {
    const { Manifold } = await loadEngine(), hole = Manifold.cylinder(7, 2, 2, 48).translate([20, 5, 4]), block = Manifold.cube([30, 10, 10]).subtract(hole), other = Manifold.cube([10, 10, 10]).translate([60, 0, 0]);
    const body = (m: typeof block) => { const g = m.getMesh(); return { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts), rgb: new Uint8Array(g.triVerts.length).fill(200) }; };
    const read = await readShapes('a.glb', writeGlb([body(block), body(other)], [{ at: [20, 5, 10], n: [0, 0, 1], holeMm: 4, wideMm: 9.2, depthMm: 6 }]), []);
    const [one] = partsOfShapes(read.shapes, 1000, true, null, read.solid), ring = (p: typeof one) => p!.part.solid!.flatMap((z) => solidPart(p!.part, z, 15, 2) ?? []);
    expect(one!.part.solid).toHaveLength(1);
    expect(ring(one)).toHaveLength(1);
    // Our file for the slicer has it as a helper shape, which is left out here: that is told.
    const PLA = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, made = (part: SheetPart['part']) => { const r = buildFigureProject({ title: 'x', catalog, presets, printerId: 'N2S', filaments: [slotFor(PLA, PLA.colours[0]!)], parts: [part] }); if (!r.ok) throw new Error('not made'); return ringsIn(read3mf(r.bytes).shapes); }, { solid: _, ...plain } = one!.part;
    expect([made(one!.part), made(plain)]).toEqual([true, false]);
    const large = withPlaces(one!, { ...one!, part: { ...one!.part, positions: Float32Array.from(one!.part.positions, (v) => 2 * v) } });
    expect(large.part.solid![0]!.holeMm).toBeCloseTo(8, 4);
    expect(ring(large)).toHaveLength(1);
    // On its side the hole looks sideways.
    const p = large.part.positions, side = withPlaces(large, { ...large, part: { ...large.part, positions: Float32Array.from(p, (_, i) => [p[i]!, -p[i + 1]!, p[i - 1]!][i % 3]!) } });
    side.part.solid![0]!.n.forEach((v, k) => expect(v).toBeCloseTo([0, -1, 0][k]!, 5));
    expect(ring(side)).toHaveLength(1);
    const parts = partsOfShapes(read.shapes, 1000, true, null, read.solid!.map((z) => ({ ...z, at: [z.at[0] + 0.1, z.at[1], z.at[2]] as typeof z.at })));
    expect(parts.every((q) => !q.part.solid)).toBe(true);
  });
});

it('keeps the requested height through multi-file import and 3MF export', async () => {
  const { positions, indices } = box('', [0, 0, 0], [12, 20, 10]);
  const rows = (tag: string, values: Float32Array | Uint32Array) =>
    Array.from({ length: values.length / 3 }, (_, i) => tag + values.slice(3 * i, 3 * i + 3).join(' '));
  const bytes = new TextEncoder().encode([...rows('v ', positions), 'v 0 80 0', ...rows('f ', indices.map(i => i + 1))].join('\n'));
  const read = await readShapes('a.obj', bytes, []);
  const [one] = partsOfShapes(read.shapes, 100 / read.file!.size[1], true);
  const basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!;
  const file = buildFigureProject({ title: '', catalog, presets, printerId: 'N2S',
    filaments: [slotFor(basic, basic.colours[0]!)], parts: [{ name: 'Box', positions: one!.part.positions, indices: one!.part.indices, filament: 1 }] });
  if (!file.ok) throw Error(file.issues[0]!.message);
  const [shape] = read3mf(file.bytes).shapes;
  const heights = Array.from(shape!.indices, i => shape!.positions[3 * i + 2]!);
  expect(Math.max(...heights) - Math.min(...heights)).toBe(100);
});

it('writes both painted parts and both waiting parts with their own filaments', () => {
  const basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!;
  const slots = basic.colours.slice(0, 3).map((c) => slotFor(basic, c));
  const { positions, indices } = box('', [0, 0, 0], [12, 10, 20]);
  const part = (name: string, filament: number, painted = false) => ({
    name, positions, indices, filament, support: false as const,
    ...(painted && { paint: Uint8Array.from({ length: 12 }, (_, i) => i < 6 ? 1 : 2) }),
  });
  const job = withFigures(slots.slice(0, 2), [part('A', 1, true), part('B', 2, true)], [{
    subject: 'b', name: 'Pair', parts: [part('C', 1), part('D', 2)],
    filaments: [slots[2]!, slots[0]!], tiny: [false, false],
  }], { not: 'a', which: 'all' });
  const file = buildFigureProject({ title: '', catalog, presets, printerId: 'N2S', ...job });
  if (!file.ok) throw Error(file.issues[0]!.message);
  const { shapes } = read3mf(file.bytes);
  expect(shapes.filter((s) => s.from?.kind === 'normal_part')).toHaveLength(4);
  expect(shapes.filter((s) => !s.from?.slots).map((s) => s.from?.slot).sort()).toEqual([1, 3]);
  expect(shapes.filter((s) => s.from?.slots)).toHaveLength(2);
});
