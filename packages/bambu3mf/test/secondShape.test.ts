import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { buildFigureProject, type FigureInput, type FigurePart } from '../src';

const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 6).map((c) => slotFor(basic, c));
/** A closed block whose lowest corner is at `x`, 0, 0. */
const block = (size: number, x = 0) => ({
  positions: [0, 0, 0, size, 0, 0, size, size, 0, 0, size, 0, 0, 0, size, size, 0, size, size, size, size, 0, size, size].map((v, i) => (i % 3 === 0 ? v + x : v)),
  indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
});
const holder = (filament: number, paint?: number[]) => ({ name: 'Holder', filament, settings: {}, mesh: { ...block(8, 24), ...(paint && { paint }) } }) as unknown as NonNullable<FigurePart['with']>[number];
const make = (part: Partial<FigurePart>, more: Partial<FigureInput> = {}) => {
  const r = buildFigureProject({ title: 'Two shapes', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts: [{ name: 'Body', filament: 1, ...block(20), ...part }], ...more });
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
  const z = unzipSync(r.bytes), object = strFromU8(z['Metadata/model_settings.config']!).split('<object ')[1]!, project = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, string | string[]>;
  const volumes = object.split('<part ').slice(1).map((v) => [/key="name" value="([^"]*)"/.exec(v)![1], (/key="extruder" value="(\d+)"/.exec(v) ?? /key="extruder" value="(\d+)"/.exec(object))![1]]);
  return { r, z, volumes, colors: project['filament_colour'], model: Object.entries(z).filter(([n]) => n.endsWith('.model')).map(([, b]) => strFromU8(b)).join('') };
};
const hex = (n: number): string => filaments[n - 1]!.hex.toUpperCase();
const all = (c: string | string[] | undefined): string[] => [c ?? []].flat().map((h) => h.slice(0, 7).toUpperCase());

describe('a shape of a part in another filament', () => {
  it('brings its filament into the file, and prints in it', () => {
    const { r, colors, volumes } = make({ with: [holder(3)] });
    expect(all(colors)).toEqual([hex(1), hex(3)]);
    expect(r.given).toEqual([1, 3]);
    expect(volumes).toEqual([['Body', '1'], ['Holder', '2']]);
    expect(r.plates).toEqual([[1, 2]]);
  });
  it('gets room for the prime tower that two filaments need', () => {
    // A part this large leaves none, which matters only with a second filament.
    expect(make({ ...block(240), with: [holder(1)] }).r.given).toEqual([1]);
    expect(() => make({ ...block(240), with: [holder(3)] })).toThrow('needs room for a prime tower');
  });
  it('keeps a color that is only painted on it', () => {
    const { r, model } = make({ with: [holder(1, [5, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])] });
    expect(r.given).toEqual([1, 5]);
    // The second filament of the file, as Bambu Studio writes it, on two triangles.
    expect([...model.matchAll(/paint_color="([^"]+)"/g)].map((m) => m[1])).toEqual(['8', '8']);
  });
  it('stays when the part itself is painted all over in another color', () => {
    const { r, volumes } = make({ paint: Array(12).fill(2), with: [holder(1)] });
    expect(r.given).toEqual([1, 2]);
    expect(volumes).toEqual([['Body', '1'], ['Holder', '1']]);
  });
  it('is not left out when plates are made by color or by object', () => {
    for (const way of [{ byColour: {} }, { inTurn: true }, { alone: true }] as unknown as Partial<FigureInput>[]) {
      const { r, colors } = make({ with: [holder(3)] }, way);
      expect(r.given).toEqual([1, 3]);
      expect(all(colors)).toEqual([hex(1), hex(3)]);
    }
  });
});
