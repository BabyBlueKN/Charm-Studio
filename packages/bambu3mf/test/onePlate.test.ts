/** Parts of one filament that are not one object, as one has layers of its own: they go up together, layer by layer, where one after another would take a further plate. */
import { strFromU8, unzipSync } from 'fflate';
import { expect, it } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import type { OwnValues } from '@charm-studio/printopt';
import { buildFigureProject, type FigureInput, type FigurePart } from '../src';
import { brimPast } from '../src/byColour';

const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 3).map((c) => slotFor(basic, c));
const block = (name: string, [x, y, z]: [number, number, number], own?: OwnValues, more: Partial<FigurePart> = {}): FigurePart => ({
  name, filament: 1, ...(own && { own }), ...more,
  positions: [0, 0, 0, x, 0, 0, x, y, 0, 0, y, 0, 0, 0, z, x, 0, z, x, y, z, 0, y, z],
  indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
});
/** A1: the head needs more room beside a tall part than this plate has left. */
const build = (parts: FigurePart[], more: Partial<FigureInput> = {}) => {
  const r = buildFigureProject({ title: 'T', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts, byColour: true, ...more });
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
  return r;
};
/** What the page is told of the objects, before a file is made. */
const stood = (parts: FigurePart[]) => build(parts, { layoutOnly: true }).objects?.map((o) => o.together);
const look = (parts: FigurePart[]) => {
  const r = build(parts);
  const text = strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!), of = (s: string, key: string): string | undefined => s.match(new RegExp(`key="${key}" value="([^"]*)"`))?.[1];
  return { plates: r.plates.length, how: text.split('<plate>').slice(1).map((p) => of(p, 'print_sequence')), objects: text.split('<object ').slice(1).map((o) => [of(o, 'name'), of(o.split('<part ')[0]!, 'layer_height') ?? 'of all', (o.match(/<part /g) ?? []).length]) };
};
const fine = { layer_height: '0.12' }, two = (own?: OwnValues, more?: Partial<FigurePart>): FigurePart[] => [block('Large', [150, 150, 60]), block('Small', [60, 60, 60], own, more)];

it('prints them together on one plate, each object with its own layers', () => {
  expect(look(two())).toMatchObject({ plates: 1, objects: [[expect.any(String), 'of all', 2]] });
  const r = look(two(fine));
  expect(r.plates).toBe(1);
  expect(r.how).not.toContain('by object');
  expect([stood(two(fine)), stood(two()), stood(two({ ...fine, print_turn: '1' }))]).toEqual([[true, true], [undefined], [undefined, undefined]]);
  expect(r.objects.sort()).toEqual([['Large', 'of all', 1], ['Small', '0.12', 1]]);
  // Several with the same layers stay one object.
  const nine = look([block('Bowl', [110, 110, 40], fine), block('Small bowl', [75, 75, 35]), block('Foot', [80, 80, 30]), ...[31, 41, 51, 61, 71].map((z) => block(`Column ${z}`, [14, 14, z]))]);
  expect([nine.plates, nine.how.includes('by object'), nine.objects.map((o) => o[2]).sort()]).toEqual([1, false, [1, 7]]);
});
it('goes one after another as before where that takes no further plate, where an order was chosen, and with a second filament', () => {
  const low = look([block('A', [30, 30, 10]), block('B', [30, 30, 10], fine)]);
  expect([low.plates, low.how]).toEqual([1, ['by object']]);
  expect(look(two({ ...fine, print_turn: '1' })).plates).toBe(2);
  expect(look(two(undefined, { filament: 2 })).plates).toBe(2);
});
/** Two of one color with values of their own and one of another: as three objects they need two plates on an A1, as two objects one. */
const three = (a?: OwnValues, b?: OwnValues): FigurePart[] => [block('P', [100, 60, 30], a), block('Q', [100, 60, 40], b), block('R', [150, 90, 50], undefined, { filament: 2 })];
it('makes one object of a color before it takes another plate, with the finest layers and the largest part\'s seam', () => {
  const r = build(three({ ...fine, seam_position: 'back' }, { seam_position: 'aligned' })), files = unzipSync(r.bytes), text = strFromU8(files['Metadata/model_settings.config']!);
  expect(r.plates.length).toBe(1);
  const first = text.split('<object ').slice(1).find((o) => (o.match(/<part /g) ?? []).length === 2)!.split('<part ')[0]!;
  expect(first).toContain('key="seam_position" value="aligned"');
  // P is 30 mm tall and has layers of 0.12 mm; above it those of Q count.
  const list = strFromU8(files['Metadata/layer_heights_profile.txt']!).split('|')[1]!.split(';').map(Number), at = (z: number): number => { let h = 0; for (let i = 0; i < list.length; i += 2) if (list[i]! <= z) h = list[i + 1]!; return h; };
  expect([at(20), at(35)]).toEqual([0.12, 0.2]);
});
it('leaves them objects of their own where they fit, and where an order was chosen', () => {
  const small = (own?: OwnValues): FigurePart[] => [block('P', [30, 30, 30], own), block('Q', [30, 30, 40]), block('R', [30, 30, 50], undefined, { filament: 2 })];
  expect(look(small(fine))).toMatchObject({ plates: 1, objects: { length: 3 } });
  expect(look(three({ ...fine, print_turn: '1' })).plates).toBe(2);
});
it('counts of a brim only what reaches past the part', () => {
  const [foot, top] = [block('foot', [10, 10, 5]), block('top', [40, 40, 5])];
  const mushroom = [{ ...foot, positions: Array.from(foot.positions, (v, i) => (i % 3 < 2 ? v + 15 : v)) }, { ...top, positions: Array.from(top.positions, (v, i) => (i % 3 === 2 ? v + 5 : v)) }];
  expect(brimPast(mushroom, 15, 0.2)).toBeLessThan(0.3);
  expect(brimPast(mushroom, 20, 0.2)).toBeCloseTo(5, 0);
  expect(brimPast([foot], 8, 0.2)).toBe(8);
  expect(brimPast([foot], 0, 0.2)).toBe(0);
});
