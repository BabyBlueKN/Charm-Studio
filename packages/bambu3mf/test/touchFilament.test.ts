import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { buildFigureProject, mayTouch, touchTypeOf, type FigureInput, type FigurePart } from '../src';

const of = (name: string, k = 0) => { const f = cat.filaments.find((x) => x.name === name)!; return slotFor(f, f.colours[k]!); };
const white = of('Bambu PLA Basic'), red = of('Bambu PLA Basic', 3), petg = of('Bambu PETG HF'), filaments = [white, red, petg];
const block = (name: string, size: number, filament = 1, more: Partial<FigurePart> = {}): FigurePart => ({
  name, filament, ...more,
  positions: [0, 0, 0, size, 0, 0, size, size, 0, 0, size, 0, 0, 0, size, size, 0, size, size, size, size, 0, size, size],
  indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
});
const two = [1, 1, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1];
function make(parts: FigurePart[], more: Partial<FigureInput> = {}) {
  const r = buildFigureProject({ title: 'Figure', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts, ...more });
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
  const z = unzipSync(r.bytes), text = strFromU8(z['Metadata/model_settings.config']!);
  return { r, all: JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, unknown>, text, gaps: [...text.matchAll(/key="support_top_z_distance" value="([^"]+)"/g)].map((m) => Number(m[1])) };
}
/** The gap every object of the file gets. */
const gapsOf = ({ all, gaps }: ReturnType<typeof make>): number[] => (gaps.length ? gaps : [Number(all['support_top_z_distance'])]);

describe('support whose contact is of another material', () => {
  it('takes only plain PLA and PETG, and never the material of a part', () => {
    expect(mayTouch('PETG', ['PLA', 'PLA-CF'])).toBe(true);
    expect(mayTouch('PLA', ['PETG'])).toBe(true);
    for (const [touch, parts] of [['PLA', ['PLA']], ['PETG', ['PLA', 'PETG']], ['PETG', ['ABS']], ['PETG-CF', ['PLA']], ['TPU', ['PLA']], ['PETG', []]] as const) expect(mayTouch(touch, parts), `${touch} ${parts.join()}`).toBe(false);
  });
  it('writes all that belongs together, with the body of the support and the first layer in the filament of the part', () => {
    const { r, all } = make([block('Body', 30, 1, { paint: two })], { touch: 3, own: { support_top_z_distance: '0.3', support_interface_spacing: '0.5' } });
    expect(r).toMatchObject({ given: [1, 2, 3], touch: 3, plates: [[1, 2, 3]] });
    expect(all).toMatchObject({
      support_interface_filament: '3', support_filament: '0', support_interface_not_for_body: '1', support_top_z_distance: '0', support_interface_spacing: '0',
      support_interface_top_layers: '3', support_interface_pattern: 'rectilinear_interlaced', independent_support_layer_height: '0', enable_support: '1',
    });
    expect((all['filament_type'] as string[])).toEqual(['PLA', 'PLA', 'PETG']);
  });
  it('takes what is made to come off, only on a printer with a nozzle for each filament, and with nothing left between', () => {
    expect([mayTouch('PLA-S', ['PLA', 'PLA-CF']), mayTouch('PVA', ['PLA']), mayTouch('PLA-S', ['PETG']), mayTouch('PLA-S', ['PLA', 'PLA-S']), mayTouch('PLA', ['PLA-S']), mayTouch('PVA', [])]).toEqual([true, true, false, false, false, false]);
    const letsGo = of('Bambu Support For PLA'), pva = of('Bambu PVA');
    expect([touchTypeOf(letsGo), touchTypeOf(pva), touchTypeOf(white), touchTypeOf(petg)]).toEqual(['PLA-S', 'PVA', 'PLA', 'PETG']);
    for (const f of [letsGo, pva]) {
      const { all, gaps, r } = make([block('Body', 30, 1, { paint: two })], { printerId: 'N10', filaments: [white, red, f], touch: 3 });
      expect(r).toMatchObject({ touch: 3, plates: [[1, 2, 3]] });
      expect(all).toMatchObject({ support_interface_filament: '3', support_filament: '0', support_interface_not_for_body: '1', support_top_z_distance: '0', support_interface_spacing: '0', support_interface_top_layers: '3', enable_support: '1' });
      // The gap of the profile is not put back for any part.
      expect(gaps.every((g) => g === 0)).toBe(true);
      for (const printerId of ['N2S', 'N6']) expect(buildFigureProject({ title: 'F', catalog: cat, presets: bambuPresets, printerId, filaments: [white, red, f], parts: [block('Body', 30)], touch: 3 })).toMatchObject({ ok: false, issues: [{ message: expect.stringContaining('only for a printer with a nozzle for each filament') as string }] });
    }
  });
  it('refuses a contact that would stick', () => {
    for (const more of [{ touch: 2 }, { touch: 3, filaments: [petg, red, petg] }, { touch: 9 }]) expect(buildFigureProject({ title: 'F', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts: [block('Body', 30)], ...more })).toMatchObject({ ok: false, issues: [{ message: expect.stringContaining('would stick') as string }] });
    expect(buildFigureProject({ title: 'F', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts: [block('Body', 30)], touch: 3, inTurn: true }).ok).toBe(false);
  });
  it('never saves support without a gap in the same material, whoever asks for it', () => {
    const none = { support_top_z_distance: '0' };
    for (const g of [
      make([block('Body', 30)], { own: none }),
      make([block('Body', 30, 1, { own: none })]),
      make([block('Body', 30, 1, { paint: two }), block('Head', 20, 2)], { own: none }),
      make([block('Body', 30)], { own: { support_top_z_distance: '0.01' } }),
      make([block('Body', 30)], { own: none, printerId: 'N6' }),
    ]) for (const gap of gapsOf(g)) expect(gap).toBeGreaterThanOrEqual(0.04);
  });
  it('leaves the filament out where no part gets support from Bambu Studio', () => {
    const { r, all } = make([block('Body', 30, 1, { support: false })], { touch: 3 });
    expect(r).toMatchObject({ given: [1], touch: null, plates: [[1]] });
    expect(Number(all['support_top_z_distance'])).toBeGreaterThan(0);
  });
  it('on an X2D it hangs outside where the parts are of one color, and in the AMS where they need that nozzle', () => {
    const plain = make([block('Body', 30)], { touch: 3, printerId: 'N6' }), painted = make([block('Body', 30, 1, { paint: two })], { touch: 3, printerId: 'N6' });
    expect(plain.r).toMatchObject({ outside: [2], plates: [[1, 2]] });
    expect(plain.text).toContain('key="filament_maps" value="1 2"');
    expect((painted.r as { outside: number[] }).outside[0]).not.toBe(3);
  });
  it('on an X2D it hangs outside of painted parts too, where it is changed far more often than their colors', () => {
    // A post with a board over nothing every 8 mm, and only its top in the second color.
    const boxes = [[0, 0, 0, 12, 12, 60], ...[8, 16, 24, 32, 40, 48].map((z) => [12, 0, z, 40, 12, z + 3]), [0, 0, 60, 12, 12, 62]], name = 'Shelves';
    const shelves: FigurePart = {
      name, filament: 1, paint: Uint8Array.from(boxes.flatMap((_, k) => Array<number>(12).fill(k === boxes.length - 1 ? 2 : 1))),
      positions: boxes.flatMap(([x, y, z, X, Y, Z]) => [x, y, z, X, y, z, X, Y, z, x, Y, z, x, y, Z, X, y, Z, X, Y, Z, x, Y, Z] as number[]),
      indices: boxes.flatMap((_, k) => [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7].map((v) => v + 8 * k)),
    };
    const { r, text } = make([shelves], { touch: 3, printerId: 'N6' });
    expect((r as { outside: number[] }).outside).toEqual([3]);
    expect(text).toContain('key="filament_maps" value="1 1 2"');
    // Without that contact the second color hangs there, as before.
    expect((make([shelves], { printerId: 'N6' }).r as { outside: number[] }).outside[0]).not.toBe(3);
  });
  it('prints nothing from the roll outside when everything is for the main nozzle, the contact neither', () => {
    const parts = [block('Painted', 130, 1, { paint: two }), block('Plain', 130, 1, { support: false })], out = (more: Partial<FigureInput>) => make(parts, { printerId: 'N6', ...more }).r as { outside: (number | null)[]; plates: number[][] };
    // Nothing is loaded there, on any plate, with contact and without (owner, 2026-12-28).
    expect(out({ mainNozzle: true }).outside).toEqual([null, null]);
    const both = out({ mainNozzle: true, touch: 3 });
    expect(both.plates.map((p, k) => [p.includes(3), both.outside[k]])).toEqual(expect.arrayContaining([[true, null], [false, null]]));
    const text = make([parts[0]!], { printerId: 'N6', mainNozzle: true, touch: 3 }).text;
    expect(text).toContain('key="filament_maps" value="1 1 1"');
    // Chosen for parts too, it takes the colour that saves the most, as before.
    expect(out({}).outside.some((f) => f === 1 || f === 2)).toBe(true);
    // A printer with one nozzle does not know the setting.
    expect((make(parts, { mainNozzle: true }).r as { outside?: unknown }).outside).toBeUndefined();
  });
  it('puts painted parts on another plate when their colors cannot be loaded at once', () => {
    const colours = [0, 1, 2, 3, 4, 5].map((k) => of('Bambu PLA Basic', k)), paint = (a: number, b: number) => two.map((c) => (c === 1 ? a : b));
    const part = (name: string, a: number, b: number) => block(name, 30, a, { paint: paint(a, b) }), all = [part('A', 1, 2), part('B', 3, 4), part('C', 5, 1), part('D', 2, 5)];
    const six = make(all, { filaments: colours }).r;
    expect(six).toMatchObject({ parted: true });
    for (const p of six.plates) expect(p.length).toBeLessThanOrEqual(4);
    expect(six.plates).toHaveLength(2);
    // Four fit, and stay together as before.
    const four = make(all.slice(0, 2), { filaments: colours }).r;
    expect([four.plates, four.parted]).toEqual([[[1, 2, 3, 4]], undefined]);
    // The roll outside holds a fifth, unless that nozzle is not used; and the contact takes a slot of the AMS there, as where there is one nozzle.
    expect(make(all, { filaments: colours, printerId: 'N6' }).r.plates).toHaveLength(1);
    expect(make(all, { filaments: colours, printerId: 'N6', mainNozzle: true }).r.plates).toHaveLength(2);
    const withPetg = { filaments: [...colours, petg], touch: 7 };
    expect(make(all.slice(0, 2), withPetg).r).toMatchObject({ parted: true });
    expect(make(all.slice(0, 2), { ...withPetg, printerId: 'N6', mainNozzle: true }).r).toMatchObject({ parted: true });
    // Too many by itself: another plate does not help.
    const five = block('Five', 30, 1, { paint: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 1, 1] });
    expect(make([five], { filaments: colours }).r.plates).toEqual([[1, 2, 3, 4, 5]]);
  });
  it('prints no small part and no thin color from the roll outside, also when that may print parts', () => {
    const outside = (...parts: FigurePart[]) => (make(parts, { printerId: 'N6' }).r as { outside: (number | null)[] }).outside;
    expect(outside(block('Large', 40, 1, { paint: two }))[0]).not.toBeNull();
    // As it is printed: 15 mm long is small, a little more is not.
    expect(outside(block('Small', 15, 1, { paint: two }))).toEqual([null]);
    expect(outside(block('Not small', 15.5, 1, { paint: two }))[0]).not.toBeNull();
    // The small one lies on the plate of the large one and has both of its colours.
    expect(outside(block('Large', 40, 1, { paint: two }), block('Small', 12, 1, { paint: two }))).toEqual([null]);
  });
  it('keeps room for the prime tower, on a plate for each part where they fill one', () => {
    const { r } = make([block('A', 110), block('B', 110), block('C', 110), block('D', 110)], { touch: 3 });
    expect(r).toMatchObject({ given: [1, 3], plates: [[1, 2], [1, 2], [1, 2], [1, 2]] });
  });
  /** What each object of the file says about rinsing inside it, or what the file says for all. */
  const rinsed = ({ all, text }: ReturnType<typeof make>): string[] => text.split('<object id=').slice(1).map((o) => /key="flush_into_infill" value="([^"]+)"/.exec(o)?.[1] ?? String(all['flush_into_infill']));
  it('never rinses a mix of two materials into a part, and leaves it on where they do not share a nozzle', () => {
    const own = { flush_into_infill: '1' }, painted = [block('Body', 30, 1, { paint: two })];
    expect(rinsed(make(painted, { own }))).toEqual(['1']);
    expect(rinsed(make(painted, { own, touch: 3 }))).toEqual(['0']);
    expect(rinsed(make([block('Body', 30)], { own, touch: 3, printerId: 'N6' }))).toEqual(['1']);
    // The plate beside it has no PETG.
    expect(rinsed(make([block('Held', 130, 1, { paint: two }), block('Own support', 130, 1, { paint: two, support: false })], { own, touch: 3 })).sort()).toEqual(['0', '1']);
  });
  it('is one of the filaments that the print needs', () => {
    const { r } = make([block('Body', 30)], { touch: 3, estimate: true });
    expect((r as unknown as { needs: { of: { name: string }; grams: number }[] }).needs).toMatchObject([{ of: { name: white.name } }, { of: { name: petg.name }, grams: 0 }]);
  });
  it('keeps layers even only on plates where it is used', () => {
    const shaped = (parts: FigurePart[]): number => { const z = unzipSync(make(parts, { touch: 3, own: { follow_layers: '1' } }).r.bytes)['Metadata/layer_heights_profile.txt']; return z ? strFromU8(z).trim().split('\n').length : 0; };
    const held = (size: number) => block('Held', size), free = (size: number) => block('Own support', size, 1, { support: false });
    expect(shaped([held(130), free(130)])).toBe(1);
    expect(shaped([held(30), free(30)])).toBe(0);
    expect(shaped([held(130)])).toBe(0);
  });
  it('changes nothing without it', () => {
    const { all } = make([block('Body', 30)]);
    expect(Number(all['support_top_z_distance'])).toBeGreaterThan(0);
    expect(String(all['support_interface_filament'] ?? '0')).toBe('0');
  });
});
