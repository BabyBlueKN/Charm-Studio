import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { buildFigureProject, byTurns, turnClashes, type FigureInput, type FigurePart, type Stood } from '../src';

const room = { aroundMm: 60, underRodMm: 25, underLidMm: 100 }, at = (x: number, y: number, high: number): Stood => ({ x0: x, y0: y, x1: x + 20, y1: y + 20, high });

describe('the order on a plate', () => {
  it('is as chosen, and what has no turn stays before what usually comes after it', () => {
    const turns: Record<string, number> = { a: 3, b: 1, c: 2 }, of = (k: string): number | null => turns[k] ?? null;
    expect(byTurns(['a', 'b', 'c'], of)).toEqual(['b', 'c', 'a']);
    expect(byTurns(['peg', 'a', 'b', 'c'], of)).toEqual(['peg', 'b', 'c', 'a']);
    expect(byTurns(['a', 'b', 'c', 'tall'], of)).toEqual(['b', 'c', 'a', 'tall']);
    expect(byTurns(['x', 'y'], of)).toEqual(['x', 'y']);
  });
  it('has nothing in the way with the lowest first and the tallest last', () => {
    expect(turnClashes([at(0, 0, 10), at(90, 0, 20), at(180, 0, 140)], room)).toEqual([]);
  });
  it('is told when the rod hits what stands in the same row, or the lid what is anywhere', () => {
    expect(turnClashes([at(0, 0, 40), at(90, 0, 10)], room)).toEqual([{ first: 0, then: 1, why: 'rod' }]);
    // Behind it, far enough for the head: the rod does not pass over it.
    expect(turnClashes([at(0, 0, 40), at(0, 90, 10)], room)).toEqual([]);
    expect(turnClashes([at(0, 0, 40), at(0, 90, 10), at(90, 0, 50)], room)).toEqual([{ first: 0, then: 2, why: 'rod' }]);
    expect(turnClashes([at(0, 0, 120), at(0, 90, 10)], room)).toEqual([{ first: 0, then: 1, why: 'lid' }]);
  });
});

describe('a figure whose print order was chosen', () => {
  const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!;
  const block = (name: string, filament: number, high: number, own?: FigurePart['own']): FigurePart => ({
    name, filament, support: false, ...(own && { own }),
    positions: [0, 0, 0, 20, 0, 0, 20, 20, 0, 0, 20, 0, 0, 0, high, 20, 0, high, 20, 20, high, 0, 20, high],
    indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
  });
  const make = (parts: FigurePart[], more: Partial<FigureInput> = {}) => buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: basic.colours.slice(0, 3).map((c) => slotFor(basic, c)), parts, byColour: true, ...more });
  const names = (parts: FigurePart[]): string[] => { const r = make(parts); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; ')); return [...strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!).matchAll(/<object [^>]*>\s*<metadata key="name" value="([^"]*)"/g)].map((m) => m[1]!); };
  const turn = (n: number) => ({ print_turn: String(n) });

  it('keeps the order that was chosen where the printer has room for it, and says where it does not', () => {
    const of = (r: ReturnType<typeof make>) => { if (!r.ok) throw new Error(r.issues[0]!.message); return [r.objects!.map((o) => o.parts[0]), r.usualOrder]; };
    const free = [block('High', 1, 9, turn(1)), block('Low', 2, 4, turn(2))], hit = [block('High', 1, 12, turn(1)), block('Low', 2, 4, turn(2))], low = { presets: limits({ extruder_clearance_height_to_lid: '10.15' }) };
    expect(of(make(free, { layoutOnly: true, turnsWhereFree: true }))).toEqual([[0, 1], undefined]);
    expect(make(hit, low).ok).toBe(false);
    expect(of(make(hit, { ...low, layoutOnly: true, turnsWhereFree: true }))).toEqual([[1, 0], [0]]);
    expect(make(hit, { ...low, turnsWhereFree: true }).ok).toBe(true);
  });
  const limits = (values: Record<string, string>) => ({
    ...bambuPresets, machine: Object.fromEntries(Object.entries(bambuPresets.machine).map(([k, v]) => [k, { ...v, ...values }])),
  });
  it('checks the last layer even where the mesh fits below the lid', () => {
    const parts = [block('High', 1, 10.14, turn(1)), block('Low', 2, 4, turn(2))];
    const options = { presets: limits({ extruder_clearance_height_to_lid: '10.15' }), own: { layer_height: '0.2', initial_layer_print_height: '0.2' } };
    const look = make(parts, { ...options, layoutOnly: true });
    if (!look.ok) throw new Error(look.issues[0]!.message);
    expect.soft(look.objects![0]!.high).toBeCloseTo(10.2);
    expect.soft(turnClashes(look.objects!, look.room!)).toHaveLength(1);
    expect(make(parts, options).ok).toBe(false);
  });
  it('uses the whole color group for the last layer even with a different first layer', () => {
    const parts = [block('Short', 1, 2, turn(1)), block('High', 1, 10.14, turn(1)), block('Low', 2, 4, turn(2))];
    const r = make(parts, { layoutOnly: true, own: { layer_height: '0.16', initial_layer_print_height: '0.12' } });
    if (!r.ok) throw new Error(r.issues[0]!.message);
    expect(r.objects![0]!.high).toBeCloseTo(10.2);
  });
  it.each(['rod', 'lid'])('says for which printer the room at the %s is not known', (key) => {
    const presets = limits({ [`extruder_clearance_height_to_${key}`]: '' });
    const r = make([block('High', 1, 18), block('Low', 2, 6)], { presets });
    expect(r.issues[0]?.message).toBe('Bambu Studio does not say how much room the head of the Bambu Lab A1 needs. Print layer by layer instead.');
  });

  // Three colors on the A1 (25 mm under the rod): planned by the height of the model, two of them shared a row although their last layer ends above 25 mm, and no file was made.
  const wide = (name: string, filament: number, high: number): FigurePart => { const b = block(name, filament, high); return { ...b, positions: Array.from(b.positions, (v, i) => (i % 3 < 2 ? 2 * v : v)) }; };
  it.each(['0.12', '0.16', '0.2', '0.28'].flatMap((layer) => [[25, 25], [25, 36], [24.95, 36], [24.98, 25]].map(([low, high]) => [layer, low!, high!] as const)))('has a file with layers of %s mm for blocks %s, 25 and %s mm high', (layer, low, high) => {
    const parts = [wide('a', 1, low), wide('b', 2, 25), wide('c', 3, high)], own = { layer_height: layer }, look = make(parts, { own, layoutOnly: true });
    if (!look.ok) throw new Error(look.issues[0]!.message);
    for (const k of look.plates!.keys()) expect(turnClashes(look.objects!.filter((o) => o.plate === k), look.room!)).toEqual([]);
    expect(make(parts, { own }).issues).toEqual([]);
  });
  it('has a file where one color of several parts follows its shape', () => {
    const parts = [wide('a', 1, 24.95), wide('a2', 1, 12), wide('b', 2, 25), wide('c', 3, 25)];
    for (const fine of ['0', '50', '100']) for (const layer of ['0.12', '0.16', '0.28']) {
      const r = make(parts.map((p, i) => (i ? p : { ...p, own: { follow_layers: '1', follow_fine: fine } })), { own: { layer_height: layer } });
      expect(r.issues, `${fine} ${layer}`).toEqual([]);
    }
  });
  it('is not told off for a last layer that ends at the very height', () => {
    expect(turnClashes([at(0, 0, 25.000000000000018), at(90, 0, 26)], room)).toEqual([]);
  });

  it('is in the file in that order, and without one in the order of height', () => {
    expect(names([block('High', 1, 18), block('Low', 2, 6), block('Middle', 3, 12)])).toEqual(['Low', 'Middle', 'High']);
    expect(names([block('High', 1, 18, turn(1)), block('Low', 2, 6, turn(3)), block('Middle', 3, 12, turn(2))])).toEqual(['High', 'Middle', 'Low']);
  });
  it('is shown even where the printer would hit something, with the room it needs, but no file is made of it', () => {
    const parts = [block('High', 1, 140, turn(1)), block('Low', 2, 6, turn(2))], on = { printerId: 'N6' }, look = make(parts, { ...on, layoutOnly: true }), r = make(parts, on);
    if (!look.ok) throw new Error('no look');
    expect(look.objects!.map((o) => o.parts)).toEqual([[0], [1]]);
    expect(turnClashes(look.objects!, look.room!)).toHaveLength(1);
    expect(r.ok).toBe(false);
    expect(r.issues[0]!.message).toBe('On plate 1 the printer would hit High while it prints Low. Change the print order.');
    expect(make([block('High', 1, 140), block('Low', 2, 6)], on).ok).toBe(true);
  });
  it('counts for all parts of a color together', () => {
    const r = make([block('One', 1, 10, turn(2)), block('Two', 1, 14, turn(2)), block('Three', 2, 18, turn(1))], { layoutOnly: true });
    expect(r.ok && r.objects!.map((o) => o.parts)).toEqual([[2], [0, 1]]);
  });
});
