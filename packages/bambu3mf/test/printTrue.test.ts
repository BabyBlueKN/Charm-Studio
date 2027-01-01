/** What was asked for on the Print page is what the file says: brims, height, room between parts, one object for a color, and the nozzle. */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { notOnPlate, buildFigureProject, type FigureInput, type FigurePart, type Stay } from '../src';

const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, petg = cat.filaments.find((f) => f.name === 'Bambu PETG Basic')!, filaments = [...basic.colours.slice(0, 3).map((c) => slotFor(basic, c)), slotFor(petg, petg.colours[0]!)];
const block = (name: string, [w, d, h]: [number, number, number], more: Partial<FigurePart> = {}): FigurePart => ({ name, filament: 1, support: false, positions: [0, 0, 0, w, 0, 0, w, d, 0, 0, d, 0, 0, 0, h, w, 0, h, w, d, h, 0, d, h], indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7], ...more });
const at = (plate: number, x: number, y = 0, by?: Stay['by']): Stay => ({ plate, at: { x, y, spin: 0 }, ...(by && { by }) });
const build = (parts: FigurePart[], more: Partial<FigureInput> = {}) => buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts, byColour: true, ...more });
const make = (parts: FigurePart[], more: Partial<FigureInput> = {}) => { const r = build(parts, more); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; ')); return r; };
/** Settings of each object in the file, over those of the whole project. */
function brims(r: ReturnType<typeof make>): { type?: string; width: string }[] {
  const z = unzipSync(r.bytes), all = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, string>;
  return strFromU8(z['Metadata/model_settings.config']!).split('<object ').slice(1).map((o) => { const head = o.split('<part ')[0]!, of = (k: string): string => new RegExp(`key="${k}" value="([^"]*)"`).exec(head)?.[1] ?? all[k]!; return { type: of('brim_type'), width: of('brim_width') }; });
}

describe('a brim that was asked for', () => {
  it('is as wide in the file as the page says, also when only its kind was chosen', () => {
    const asked = { brim_type: 'outer_only' };
    for (const byColour of [true, false]) {
      expect(brims(make([block('A', [20, 20, 10])], { byColour, own: asked }))).toEqual([{ type: 'outer_only', width: '5' }]);
      expect(brims(make([block('A', [20, 20, 10], { own: asked })], { byColour }))).toEqual([{ type: 'outer_only', width: '5' }]);
    }
    // Beside one without, by points that reach as far.
    expect(brims(make([block('A', [20, 20, 10], { own: asked }), block('B', [20, 20, 10])], {}))).toEqual([{ type: 'brim_ears', width: '5' }]);
    // A width for all, a kind for one.
    expect(brims(make([block('A', [20, 20, 10], { own: asked })], { own: { brim_width: '7' } }))).toEqual([{ type: 'outer_only', width: '7' }]);
  });
  it('keeps both widths when a part overrides the shared brim', () => {
    for (const brim_type of ['outer_only', 'outer_and_inner']) {
      const parts = [block('A', [24, 24, 8]), block('B', [24, 24, 8], { own: { brim_width: '10' } })];
      // Outside by points in one object; outside and in holes as two.
      expect(brims(make(parts, { own: { brim_type, brim_width: '6' } }))).toEqual(brim_type === 'outer_only' ? [{ type: 'brim_ears', width: '6' }] : [{ type: brim_type, width: '6' }, { type: brim_type, width: '10' }]);
    }
  });
  it('of all parts is not made smaller by one with its own', () => {
    expect(brims(make([block('A', [20, 20, 10]), block('B', [20, 20, 10], { own: { brim_width: '3' } })], { own: { brim_type: 'outer_only', brim_width: '8' } }))).toEqual([{ type: 'brim_ears', width: '8' }]);
  });
});

describe('a brim that was chosen for one part, beside others of its color', () => {
  /** The objects of the file: the names of their parts and the brim they get. */
  const file = (parts: FigurePart[], own?: FigureInput['own']): string[] => {
    const r = make(parts, own && { own }), objects = strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!).split('<object ').slice(1).map((o) => [...o.matchAll(/<part [^>]*>\s*<metadata key="name" value="([^"]*)"/g)].map((m) => m[1]!).join('+'));
    return brims(r).map((b, k) => `${objects[k]!} ${b.type ?? 'auto_brim'}${b.type === 'outer_only' ? ` ${b.width}` : ''}`).sort();
  }, tall = (name: string, own?: FigurePart['own']) => block(name, [40, 40, 60], own && { own }), ring = { brim_type: 'outer_only', brim_width: '8' };
  it('stays with that part: ears placed by hand, where nothing was chosen for the others', () => {
    expect(file([tall('A', { brim_type: 'brim_ears' }), tall('B')])).toEqual(['A brim_ears', 'B no_brim']);
    expect(file([tall('A', { brim_type: 'outer_and_inner' }), tall('B')])).toEqual(['A outer_and_inner', 'B no_brim']);
  });
  it('stays with it beside a ring for all: only where needed', () => {
    expect(file([tall('A', { brim_type: 'auto_brim' }), tall('B')], ring)).toEqual(['A auto_brim', 'B outer_only 8']);
    // Also beside one other part that was given a ring.
    expect(file([tall('A', { brim_type: 'auto_brim' }), tall('B', ring)])).toEqual(['A auto_brim', 'B outer_only 8']);
  });
  it('stays with it beside a ring for all: ears placed by hand', () => {
    expect(file([tall('A', { brim_type: 'brim_ears' }), tall('B')], ring)).toEqual(['A brim_ears', 'B outer_only 8']);
  });
  it('and is one object where the others have the same', () => {
    expect(file([tall('A', { brim_type: 'brim_ears' }), tall('B', { brim_type: 'brim_ears' })])).toEqual(['A+B brim_ears']);
    expect(file([tall('A', { brim_type: 'brim_ears' }), tall('B')], { brim_type: 'brim_ears' })).toEqual(['A+B brim_ears']);
    expect(file([tall('A', { brim_type: 'auto_brim' }), tall('B')])).toEqual(['A+B auto_brim']);
    // A ring round one part goes round that one only, by points, and they stay one object.
    expect(file([tall('A', ring), tall('B')])).toEqual(['A+B brim_ears']);
    expect(file([tall('A', ring), tall('B', ring)])).toEqual(['A+B outer_only 8']);
    expect(file([tall('A', { brim_type: 'no_brim' }), tall('B')], ring)).toEqual(['A+B brim_ears']);
  });
  it('ears placed by hand are an object by themselves; a ring, "none" and nothing chosen are one', () => {
    expect(file([tall('A', { brim_type: 'brim_ears' }), tall('B', ring), tall('C', { brim_type: 'no_brim' }), tall('D')])).toEqual(['A brim_ears', 'B+C+D brim_ears']);
    expect(file([tall('A', { brim_type: 'brim_ears' }), tall('C', { brim_type: 'no_brim' })])).toEqual(['A brim_ears', 'C no_brim']);
  });
});

describe('a part that is taller than the printer prints', () => {
  it('checks the final height after translation, including the exact limit', () => {
    const size = { widthMm: 100, depthMm: 100, heightMm: 120 };
    const check = (h: number) => notOnPlate([{ name: 'A', plate: 1, at: [0, 0, 10], pieces: [{ name: 'A', positions: [0, 0, -10, 10, 10, h] }] }], size);
    expect(check(110)).toEqual([]);
    expect(check(111)).toMatchObject([{ why: 'tall', heightMm: 121 }]);
  });
  it('is refused wherever it was put', () => {
    const tall = (stay?: Stay) => build([block('Tall', [20, 20, 300], stay && { stay }), block('Low', [20, 20, 10])]), said = tall();
    expect(said).toMatchObject({ ok: false, issues: [{ message: expect.stringContaining('Tall does not fit') as string }] });
    if (!said.ok) expect(said.issues[0]!.message).toMatch(/300 mm tall.*256 mm/);
    for (const stay of [at(0, 0), at(1, 30), at(0, 0, 0, 'plate'), at(0, 0, 0, 'app'), { plate: 0 }, { plate: 0, by: 'plate' as const }]) expect(tall(stay)).toEqual(said);
  });
});

describe('two parts of one color', () => {
  const two = (x: number, own?: FigurePart['own']) => make([block('A', [20, 20, 10], { stay: at(0, 0), ...(own && { own }) }), block('B', [20, 20, 10], { stay: at(0, x) })], { layoutOnly: true }).clashes ?? [];
  it('stand no closer than their brim is wide, by hand too', () => {
    const brim = { brim_type: 'outer_only' };
    expect(two(21, brim)).toMatchObject([{ why: 'close' }]);
    expect(two(24.9, brim)).toMatchObject([{ why: 'close' }]);
    expect(two(25, brim)).toEqual([]);
    expect(two(26, { ...brim, brim_width: '8' })).toMatchObject([{ why: 'close' }]);
    // Without a brim they only may not run into each other.
    expect(two(21)).toEqual([]);
  });
  it('get as much room when the plates are laid by the app', () => {
    const parts = [0, 1].map((k) => block(`P${k}`, [20, 20, 10])), gap = (r: ReturnType<typeof make>): number => { const [a, b] = r.places!; return Math.max(Math.abs(a!.by[0] - b!.by[0]), Math.abs(a!.by[1] - b!.by[1])) - 20; }, own = { brim_type: 'outer_only', brim_width: '10' };
    expect(gap(make(parts, { own, layoutOnly: true }))).toBeGreaterThanOrEqual(10 - 1e-6);
    expect(gap(make([{ ...parts[0]!, stay: at(0, 0) }, parts[1]!], { own, layoutOnly: true }))).toBeGreaterThanOrEqual(10 - 1e-6);
  });
  it('are one object on one plate when what was chosen for one of them comes to the same', () => {
    const pair = (own?: FigurePart['own'], more: Partial<FigureInput> = {}) => { const r = make([block('A', [110, 110, 5], own && { own }), block('B', [110, 110, 5])], { layoutOnly: true, ...more }); return [r.plates.length, r.objects!.length]; };
    expect(pair()).toEqual([1, 1]);
    // So low and flat a part gets no automatic brim: "none" is the same. And what the profile says anyhow, said once more.
    expect(pair({ brim_type: 'no_brim' })).toEqual([1, 1]);
    expect(pair({ brim_type: 'auto_brim' })).toEqual([1, 1]);
    expect(pair({ ironing_type: 'no ironing' })).toEqual([1, 1]);
    // A tall one for which "where needed" was chosen may get one from Bambu Studio, and keeps that: the part that is to have none is an object by itself.
    const none = block('A', [40, 40, 5], { own: { brim_type: 'no_brim' } });
    expect(make([none, block('B', [40, 40, 60], { own: { brim_type: 'auto_brim' } })], { layoutOnly: true }).objects).toHaveLength(2);
    expect(make([none, block('B', [40, 40, 60])], { layoutOnly: true }).objects).toHaveLength(1);
    // With a brim for all, one without it stays in the object, and only the other gets the brim.
    expect(pair({ brim_type: 'no_brim' }, { own: { brim_type: 'outer_only', brim_width: '2' } })[1]).toBe(1);
  });
});

describe('a printer with a second nozzle, fed from a roll outside', () => {
  it('prints everything with the main one unless parts were allowed there: the contact of the support too', () => {
    const parts = [(({ support: _, ...p }) => p)(block('A', [20, 20, 10]))], main = { printerId: 'N6', byColour: false, mainNozzle: true } as const;
    for (const more of [{}, { touch: 4 }]) {
      const r = make(parts, { ...main, ...more }), z = unzipSync(r.bytes), maps = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as { filament_map: string[] };
      expect(new Set(maps.filament_map)).toEqual(new Set(['1']));
      expect([...strFromU8(z['Metadata/model_settings.config']!).matchAll(/key="filament_maps" value="([^"]*)"/g)].flatMap((m) => m[1]!.split(' ')).every((n) => n === '1')).toBe(true);
      expect((r as { outside?: unknown }).outside).toEqual([null]);
    }
  });
});
