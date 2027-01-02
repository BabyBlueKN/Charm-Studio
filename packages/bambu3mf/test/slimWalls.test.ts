/** Thin ribs of ours, and the lid on thin walls, are made for lines of one width. Fast draws walls of changing width, so an object that carries them says "classic". Made-up shapes only. */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigureInput, type FigurePart } from '../src';

const basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 2).map((c) => slotFor(basic, c));
const boxes = (...list: [number, number, number, number, number, number][]): { positions: number[]; indices: number[] } => ({
  positions: list.flatMap(([x, y, z, X, Y, Z]) => [x, y, z, X, y, z, X, Y, z, x, Y, z, x, y, Z, X, y, Z, X, Y, Z, x, Y, Z]),
  indices: list.flatMap((_, k) => [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7].map((v) => v + 8 * k)),
});
/** A block with a board of 30 x 24 mm over nothing, whose underside is hidden. */
const table = (own_cradle?: string, filament = 1): FigurePart => ({ name: `Table ${filament}`, filament, ...boxes([0, 0, 0, 10, 24, 20], [10, 0, 20, 40, 24, 24]), hidden: Array.from({ length: 24 }, (_, t) => (t === 12 || t === 13 ? 1 : 0)), ...(own_cradle && { own: { own_cradle } }) });
const plain = (filament = 1): FigurePart => ({ name: `Block ${filament}`, filament, ...boxes([0, 0, 0, 20, 20, 15]) });
/** For each object: its parts, and how its walls are drawn where the object says so. */
function walls(parts: FigurePart[], more: Partial<FigureInput> = {}): { parts: string[]; walls: string | undefined }[] {
  const r = buildFigureProject({ title: '', catalog, presets, printerId: 'N2S', filaments, parts, strategy: 'figure-speed', ...more });
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
  return strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!).split('<object ').slice(1).map((o) => ({ parts: o.split('<part ').slice(1).map((p) => /key="name" value="([^"]*)"/.exec(p)![1]!), walls: /key="wall_generator" value="([^"]*)"/.exec(o)?.[1] }));
}

describe('small text and artwork', () => {
  const text = (filament = 1, more: Partial<FigurePart> = {}): FigurePart => ({ ...plain(filament), name: `Text ${filament}`, drawn: true, ...more });
  it('has walls that follow the shape with every profile, and no other part has', () => {
    for (const strategy of ['figure-balanced', 'figure-quality', 'figure-ultra'] as const) expect(walls([text(), plain(2)], { strategy }).map((o) => o.walls), strategy).toEqual(['arachne', undefined]);
  });
  it('gives them to all of its color when a color is one object, and to no other color', () => {
    const all = walls([text(), plain(), plain(2)], { byColour: true, strategy: 'figure-balanced' });
    expect(all.map((o) => [o.parts.length, o.walls]).sort()).toEqual([[1, undefined], [2, 'arachne']]);
  });
  it('goes without them where thin ribs of ours stand on it, or on its color', () => {
    const own = { own: { own_cradle: '2' } };
    expect(walls([{ ...table(), drawn: true, ...own }], { strategy: 'figure-balanced' })[0]!.walls).not.toBe('arachne');
    for (const o of walls([table('2'), text()], { byColour: true, strategy: 'figure-balanced' })) expect(o.walls).not.toBe('arachne');
  });
});

describe('our thin ribs in Fast', () => {
  it('keep walls of one width, and so does the lid on thin walls', () => {
    for (const kind of ['2', '3', '6']) { const [o, ...rest] = walls([table(kind)]); expect(rest).toEqual([]); expect(o!.parts.length, kind).toBeGreaterThan(1); expect(o!.walls, kind).toBe('classic'); }
  });
  it('change nothing where there are none, for the closed block, and with a profile that draws such walls anyway', () => {
    for (const kind of [undefined, '0', '1']) expect(walls([table(kind)])[0]!.walls, kind).toBeUndefined();
    for (const strategy of ['balanced', 'max-detail', 'figure-balanced', 'figure-quality', 'figure-ultra'] as const) expect(walls([table('2')], { strategy })[0]!.walls).toBeUndefined();
  });
  it('do not split a color into two objects, and leave other colors alone', () => {
    const all = walls([table('2'), plain(), plain(2)], { byColour: true });
    expect(all.map((o) => [o.parts.some((p) => p === 'Table 1') && o.parts.some((p) => p === 'Block 1'), o.walls]).sort()).toEqual([[false, undefined], [true, 'classic']]);
    // Layer by layer each part is an object anyway, and only the one with ribs needs it.
    expect(walls([table('2'), plain()]).map((o) => o.walls)).toEqual(['classic', undefined]);
  });
});
