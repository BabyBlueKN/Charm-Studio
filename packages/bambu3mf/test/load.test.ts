import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { buildFigureProject, loadsOf, outsideNozzle, slotsOf, loadLists, type FigurePart } from '../src';

const show = (r: ReturnType<typeof loadsOf>) => r.map((l) => l.map((x) => `${x.slot ?? (x.over ? 'none' : 'roll')}:${x.filament}${x.fresh ? '*' : ''}`).join(' '));
describe('what goes where', () => {
  it('gives each filament the slot of its number in the file, on every plate', () => {
    expect(show(loadsOf([{ filaments: [2], outside: null }, { filaments: [1, 3], outside: null }], 4))).toEqual(['2:2', '1:1 3:3']);
  });
  it('gives one with a higher number a free slot, where all have a place together', () => {
    expect(show(loadsOf([{ filaments: [1, 2, 3, 5], outside: 5 }, { filaments: [2, 4, 6], outside: 6 }], 4))).toEqual(['1:1 2:2 3:3 roll:5', '2:2 4:4 roll:6*']);
    expect(show(loadsOf([{ filaments: [1, 5, 6], outside: null }], 4))).toEqual(['1:1 2:5 3:6']);
  });
  it('changes as few rolls as it can between plates, and says which', () => {
    // Six filaments: 3 is needed again, 4 is not, so 5 goes where 4 was.
    expect(show(loadsOf([{ filaments: [1, 2, 3, 4], outside: null }, { filaments: [1, 2, 5], outside: null }, { filaments: [3, 5, 6], outside: null }], 4))).toEqual(['1:1 2:2 3:3 4:4', '1:1 2:2 4:5*', '1:6* 3:3 4:5']);
  });
  it('says when a plate has more filaments than there are slots', () => {
    expect(show(loadsOf([{ filaments: [1, 2, 3, 4, 5], outside: null }], 4))).toEqual(['1:1 2:2 3:3 4:4 none:5']);
  });
  it('splits loading steps when the outside roll changes even with spare slots', () => {
    const list = loadLists([{ filaments: [1, 2, 3, 5], outside: 5 }, { filaments: [2, 4, 6], outside: 6 }], 4);
    expect(list.map((l) => l.plates)).toEqual([[0], [1]]);
    expect(show(list.map((l) => l.rows))).toEqual(['1:1 2:2 3:3 roll:5', '2:2 4:4 roll:6*']);
  });
  it('keeps outside roll changes in plate order even when a roll returns', () => {
    const plates = [2, 3, 2].map((outside) => ({ filaments: [1, outside], outside }));
    expect(loadLists(plates, 4).map((l) => l.plates)).toEqual([[0], [1], [2]]);
  });
  it('else needs one for each different set of rolls', () => {
    const one = { filaments: [1, 2, 3], outside: null };
    expect(loadLists([one, { filaments: [2, 4, 5], outside: null }, one], 4).map((s) => s.plates)).toEqual([[0, 2], [1]]);
    expect(loadLists([one, { ...one }, { filaments: [4, 5], outside: null }], 4).map((s) => s.plates)).toEqual([[0, 1], [2]]);
  });
  it('takes the slots from the printer: four, or its own nine without the one whose tool takes only thick TPU', () => {
    const of = (id: string): number[] => slotsOf(cat.printers.find((p) => p.id === id));
    expect([of('N2S'), of('N6'), slotsOf(null)]).toEqual([[1, 2, 3, 4], [1, 2, 3, 4], [1, 2, 3, 4]]);
    expect(of('N10')).toEqual([1, 2, 3, 4, 5, 6, 7, 9]);
    // Eight colours are loaded once for all plates; the eighth goes past slot 8. A ninth has no place.
    const eight = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(loadLists([{ filaments: [1, 2, 3, 4, 5], outside: null }, { filaments: eight, outside: null }], of('N10'))).toEqual([{ plates: [0, 1], rows: [1, 2, 3, 4, 5, 6, 7, 9].map((slot, k) => ({ filament: k + 1, slot })) }]);
    expect(show(loadsOf([{ filaments: [...eight, 9], outside: null }], of('N10')))).toEqual(['1:1 2:2 3:3 4:4 5:5 6:6 7:7 9:8 none:9']);
  });
  it('knows which printer has a second nozzle with a roll outside', () => {
    expect(cat.printers.flatMap((p) => (outsideNozzle(p) === null ? [] : [p.id]))).toEqual(['N6']);
  });
});

const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, slots = ['Jade White', 'Red', 'Black'].map((n) => slotFor(basic, basic.colours.find((c) => c.name === n)!));
/** A post in steps of 2 mm that are white, black and red in turn on some of its sides. */
const steps = (name: string, inks: readonly number[]): FigurePart => {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [];
  for (let k = 0; k <= inks.length; k++) positions.push(0, 0, 2 * k, 20, 0, 2 * k, 20, 20, 2 * k, 0, 20, 2 * k);
  indices.push(0, 3, 2, 0, 2, 1);
  paint.push(1, 1);
  inks.forEach((f, k) => { for (let a = 0; a < 4; a++) { const b = (a + 1) % 4, o = 4 * k; indices.push(o + a, o + b, o + b + 4, o + a, o + b + 4, o + a + 4); paint.push(a % 2 ? f : 1, a % 2 ? f : 1); } });
  const t = 4 * inks.length;
  indices.push(t, t + 1, t + 2, t, t + 2, t + 3);
  paint.push(1, 1);
  return { name, filament: 1, positions, indices, paint };
};
const make = (printerId: string, parts: FigurePart[]) => buildFigureProject({ title: 'Post', catalog: cat, presets: bambuPresets, printerId, filaments: slots, parts, alone: true });
const plates = (bytes: Uint8Array) => strFromU8(unzipSync(bytes)['Metadata/model_settings.config']!).split('<plate>').slice(1).map((p) => ({ mode: /filament_map_mode" value="([^"]+)"/.exec(p)![1], maps: /filament_maps" value="([^"]+)"/.exec(p)![1] }));
describe('the roll outside', () => {
  it('is the filament that saves the most flushing, and the file says the same', () => {
    // White is in every layer and black in most: with either on the second nozzle only the few red layers flush.
    const r = make('N6', [steps('Mostly black', [3, 3, 3, 2, 3, 3]), steps('Only red', [2, 2, 2, 2])]);
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    expect(r.outside).toHaveLength(2);
    expect(r.given).toEqual([1, 2, 3]);
    r.outside!.forEach((f, k) => { expect(r.plates[k]).toContain(f); expect(plates(r.bytes)[k]).toEqual({ mode: 'Manual', maps: [1, 2, 3].map((n) => (n === f ? 2 : 1)).join(' ') }); });
    // Black on the main nozzle would change with red there, white alone on the other never flushes.
    expect(r.outside).toEqual([1, 1]);
  });
  it('is left empty for one colour, and a printer with one nozzle has none', () => {
    const one = make('N6', [{ ...steps('White', [1, 1]) }]), a1 = make('N2S', [steps('Two', [3, 3])]);
    if (!one.ok || !a1.ok) throw new Error('not made');
    expect([one.outside, plates(one.bytes)[0]]).toEqual([[null], { mode: 'Manual', maps: '1' }]);
    expect([a1.outside, plates(a1.bytes)[0]!.mode]).toEqual([undefined, 'Manual']);
  });
});
