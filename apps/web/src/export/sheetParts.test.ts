import { buildFigureProject } from '@charm-studio/bambu3mf';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { Shape } from '../state/read3mf';
import { howOf, partsOfShapes, sizeOf, turnedTo } from './sheetParts';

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
  it('keeps a few colours, and prints something with many in its main one', () => {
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
    expect(howOf(part, undefined, undefined, false)).toEqual(part);
    expect(howOf(part, { walls: 5, smooth: true }, undefined, false).own).toEqual({ wall_loops: '5', sparse_infill_density: '20', ironing_type: 'top' });
    expect([...howOf(part, { seam: true }, undefined, false).marks!]).toEqual([['paint_seam', new Map([[0, '4'], [1, '4']])]]);
    // No support for all, or for this part: only where it was painted.
    expect(howOf(part, undefined, undefined, true)).toEqual({ ...part, noSlicer: true });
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
    for (const kind of ['1', '2']) {
      expect(said({ own_cradle: kind }, undefined, true)).toEqual({ ours: true, slicer: '0', risk: null });
      expect(said({ own_cradle: kind }, { support: 'none' }, false)).toEqual({ ours: true, slicer: '0', risk: null });
    }
    expect(said({}, undefined, true)).toEqual({ ours: false, slicer: '0', risk: 'top' });
  });
});
