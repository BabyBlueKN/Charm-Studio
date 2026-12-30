import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { shapeLayerDefaults as R, shapeLayerEnds } from '@charm-studio/defaults';
import { buildFigureProject, evenProfile, finestOf, leansFrom, rulesAt, shapeLayers, thickAt, thinAbove, topsOfProfile, type FigureInput, type FigurePart } from '../src';
import { fitsHeight } from '../src/finalJob';

/** A ball of 20 mm on a cylinder of 20 mm, both open below: only its slopes count. */
function dome(): { positions: number[]; indices: number[] } {
  const N = 48, rows = [[10, 0], [10, 20], ...Array.from({ length: 24 }, (_, i) => { const a = ((i + 1) * Math.PI) / 48; return [10 * Math.cos(a), 20 + 10 * Math.sin(a)]; })], positions = rows.flatMap(([r, z]) => Array.from({ length: N }, (_, j) => [r! * Math.cos((2 * Math.PI * j) / N), r! * Math.sin((2 * Math.PI * j) / N), z!]).flat());
  const indices = rows.slice(1).flatMap((_, i) => Array.from({ length: N }, (_, j) => { const a = i * N + j, b = i * N + ((j + 1) % N); return [a, b, b + N, a, b + N, a + N]; }).flat());
  return { positions, indices };
}
const ends = { min: 0.08, max: 0.28 }, of = (hidden?: number[]) => shapeLayers([dome()], hidden, 0.2, 0.4, ends, R), pairs = (profile: string): [number, number][] => { const l = profile.split(';').map(Number); return l.flatMap((v, i) => (i % 2 ? [] : [[v, l[i + 1]!] as [number, number]])); };

describe('layers that follow the shape', () => {
  it('are thick on the steep wall and thin on the gentle top, in small steps, and end at the top of the part', () => {
    const { profile, tops } = of(), list = pairs(profile), at = (z: number): number => list.reduce((b, v) => (Math.abs(v[0] - z) < Math.abs(b[0] - z) ? v : b))[1];
    expect(list.slice(0, 2)).toEqual([[0, 0.2], [0.2, 0.2]]);
    expect(list.at(-1)![0]).toBeCloseTo(30, 5);
    expect(at(10)).toBeCloseTo(R.thick * 0.4, 6);
    expect(at(29.5)).toBeCloseTo(R.thin * 0.4, 2);
    expect(list.every(([, h]) => h >= 0.08 - 1e-9 && h <= 0.2 + 1e-9)).toBe(true);
    expect(list.slice(1).every(([, h], i) => Math.abs(h - list[i]![1]) <= R.changeMm + 1e-4)).toBe(true);
    expect(tops.at(-1)!).toBeGreaterThan(29.9);
    expect(tops.at(-1)!).toBeLessThan(30.1);
    // More layers than thick ones, far fewer than thin ones all the way.
    expect(tops.length).toBeGreaterThan(150);
    expect(tops.length).toBeLessThan(260);
  });
  it('look only at what shows', () => {
    const { tops } = of(new Array(dome().indices.length / 3).fill(1));
    expect(tops).toHaveLength(150);
  });
  it('are more and thinner towards the fine end, fewer and thicker towards the fast one, and in the middle as they always were', () => {
    const at = (fine: number) => shapeLayers([dome()], undefined, 0.2, 0.4, ends, rulesAt(fine, R, shapeLayerEnds)), thickest = (p: string): number => Math.max(...pairs(p).filter(([z]) => z > 1).map(([, h]) => h));
    expect(rulesAt(50, R, shapeLayerEnds)).toEqual({ ...R });
    expect(at(50)).toEqual(of());
    const n = [0, 20, 50, 80, 100].map((f) => at(f).tops.length);
    expect([...n].sort((a, b) => b - a)).toEqual(n);
    expect(new Set(n).size).toBe(5);
    expect(thickest(at(0).profile)).toBeCloseTo(0.14, 6);
    expect(thickest(at(100).profile)).toBeCloseTo(0.28, 6);
  });
  it('of an even part are even, also as such a list, and leave those of another part finer where that wants it', () => {
    expect(topsOfProfile(evenProfile(0.2, 0.2, 30), 0.2, 30)).toHaveLength(150);
    expect(evenProfile(0.2, 0.2, 0.2)).toBe('0;0.2;0.2;0.2');
    const { profile } = of(), one = finestOf([evenProfile(0.2, 0.2, 40), profile]), at = (z: number): number => pairs(one).reduce((b, v) => (Math.abs(v[0] - z) < Math.abs(b[0] - z) ? v : b))[1];
    expect(at(29.5)).toBeLessThan(0.1);
    expect(at(40)).toBe(0.2);
  });
  it('go back to what the others want as soon as the one that wants finer ones has ended', () => {
    for (const turn of [false, true]) {
      const { profile } = of(), both = [profile, evenProfile(0.2, 0.2, 60)], one = finestOf(turn ? both.reverse() : both).split(';').map(Number);
      expect(thickAt(one, 29.9)).toBeLessThan(0.1);
      for (const z of [30.1, 31, 45, 60]) expect(thickAt(one, z)).toBeCloseTo(0.2, 4);
      expect(fitsHeight(one.join(';'), 60)).toBe(true);
    }
  });
});

describe('one list of heights for several parts', () => {
  const rising = (list: string): boolean => list.split(';').map(Number).filter((_, i) => i % 2 === 0).every((z, i, all) => !i || z >= all[i - 1]!);
  const flat = (high: number, mm: number): string => `0;0.2;0.2;0.2;${high};${mm}`;
  it('keeps the thinner step right after the first layer in either order', () => {
    const profiles = [evenProfile(0.2, 0.08, 8), flat(12, 0.2)];
    for (const pair of [profiles, [...profiles].reverse()]) {
      const list = finestOf(pair).split(';').map(Number);
      expect(thickAt(list, 0.2)).toBe(0.2);
      expect(thickAt(list, 0.21)).toBeCloseTo(0.08);
    }
  });
  it('never goes down again where two parts end nearly at the same height', () => {
    const tops = [[36.121064, 0.28], [5.001582, 0.12], [5.001555, 0.08]] as const;
    for (const order of [[0, 1, 2], [2, 1, 0], [1, 0, 2], [1, 2, 0]]) {
      const list = finestOf(order.map((i) => flat(tops[i]![0], tops[i]![1])));
      expect(rising(list), list).toBe(true);
      const l = list.split(';').map(Number);
      expect(thickAt(l, 5.0015)).toBeCloseTo(0.08, 2);
      expect(thickAt(l, 5.1)).toBeGreaterThan(0.19);
    }
  });
  it('never goes down again for 4,000 made-up groups, half of them with parts nearly as high as each other', () => {
    // The same numbers each time.
    let seed = 7;
    const chance = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const wrong: string[] = [];
    for (let n = 0; n < 4000; n++) {
      const base = 3 + 30 * chance(), parts = Array.from({ length: 2 + Math.floor(3 * chance()) }, (_, k) => {
        const high = Number((k && n % 2 ? base + 0.003 * (chance() - 0.5) : 3 + 40 * chance()).toFixed(6)), list = [0, 0.2, 0.2, 0.2];
        for (let z = 0.2 + chance() * 3; z < high; z += 0.0004 + chance() * 3) list.push(Number(z.toFixed(6)), Number((0.08 + 0.2 * chance()).toFixed(4)));
        return [...list, high, Number((0.08 + 0.2 * chance()).toFixed(4))].join(';');
      });
      const list = finestOf(parts);
      if (!rising(list) || Number(list.split(';').at(-2)) !== Math.max(...parts.map((p) => Number(p.split(';').at(-2))))) wrong.push(list);
    }
    expect(wrong.length).toBe(0);
  });
});

describe('fine layers from a height up', () => {
  const steps = (profile: string, high: number): number[] => { const tops = topsOfProfile(profile, 0.2, high); return tops.map((z, i) => Math.round((z - (tops[i - 1] ?? 0)) * 1000) / 1000); };
  it('leave what is below as it was, and nothing above is thicker', () => {
    const even = thinAbove(evenProfile(0.2, 0.2, 60), 40, 0.08), s = steps(even, 60);
    expect(s.filter((v) => v === 0.2)).toHaveLength(200);
    expect(s.slice(200).every((v) => v === 0.08)).toBe(true);
    expect(fitsHeight(even, 60)).toBe(true);
    // Along the shape: each height as before or thinner.
    const { profile } = of(), was = profile.split(';').map(Number), list = thinAbove(profile, 30, 0.1).split(';').map(Number), high = was.at(-2)!;
    for (let z = 1; z < high; z += 0.37) expect(thickAt(list, z)).toBeCloseTo(z <= 30 ? thickAt(was, z) : Math.min(0.1, thickAt(was, z)), 2);
    // From above its top: nothing.
    expect(thinAbove(profile, 500, 0.08)).toBe(profile);
    // As a person would write it: a fifth of the nozzle is 0.08000000000000002.
    expect(thinAbove(evenProfile(0.2, 0.2, 60), 40, 0.2 * 0.4)).toMatch(/;0\.08$/);
  });
  it('count for all that is one object, from the same height', () => {
    const one = finestOf([thinAbove(evenProfile(0.2, 0.2, 60), 40, 0.08), evenProfile(0.2, 0.2, 50)]).split(';').map(Number);
    expect([39.9, 40.1, 59].map((z) => thickAt(one, z))).toEqual([0.2, 0.08, 0.08]);
  });
  it('carry a flatter face', () => expect([0.2, 0.12, 0.08].map((mm) => Math.round(leansFrom(mm, 0.4, 0.525)))).toEqual([44, 30, 21]));
});

describe('a figure whose layers follow the shape', () => {
  const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, d = dome(), part = (name: string, filament: number, second?: number): FigurePart => ({ name, filament, ...d, support: false, ...(second && { paint: d.indices.filter((_, i) => i % 3 === 0).map((_, t) => (t === 0 ? second : 0)) }) });
  const at = (parts: FigurePart[], more: Partial<FigureInput> = {}) => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: basic.colours.slice(0, 3).map((c) => slotFor(basic, c)), parts, estimate: true, own: { follow_layers: '1' }, ...more }); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; ')); return { r, list: more.layoutOnly ? [] : strFromU8(unzipSync(r.bytes)['Metadata/layer_heights_profile.txt'] ?? new Uint8Array()).split('\n').filter(Boolean) }; };
  it('has a list for each part, and takes longer than with even layers', () => {
    const { r, list } = at([part('One', 1), part('Two', 1)]), even = at([part('One', 1), part('Two', 1)], { own: {} });
    expect(list.map((l) => l.split('|')[0])).toEqual(['object_id=1', 'object_id=2']);
    expect(even.list).toEqual([]);
    expect(r.estimate!.reduce((n, p) => n + p.seconds, 0)).toBeGreaterThan(even.r.estimate!.reduce((n, p) => n + p.seconds, 0));
  });
  it('stays even for parts of several colours that share a prime tower, and not when they are printed one after another', () => {
    const two = [part('One', 1, 2), part('Two', 1, 2)];
    expect(at(two).list).toEqual([]);
    expect(at(two, { inTurn: true, noPiece: true }).list).toHaveLength(2);
  });
  it('has fine layers from a height up in one part, and beside a contact filament only when it is alone', () => {
    const own = { fine_from: '22' }, fine = (): FigurePart => ({ ...part('One', 1), own }), held = (name: string, more: Partial<FigurePart> = {}): FigurePart => ({ name, filament: 1, ...d, ...more }), thick = (l: string) => (z: number): number => thickAt(l.split('|')[1]!.split(';').map(Number), z), { r, list } = at([fine(), part('Two', 1)], { own: {} });
    expect(list.map((l) => l.split('|')[0])).toEqual(['object_id=1']);
    expect([21, 23, 29].map((z) => Math.round(1000 * thick(list[0]!)(z)) / 1000)).toEqual([0.2, 0.08, 0.08]);
    expect(r.estimate!.reduce((n, p) => n + p.seconds, 0)).toBeGreaterThan(at([part('One', 1), part('Two', 1)], { own: {} }).r.estimate!.reduce((n, p) => n + p.seconds, 0));
    // Together with layers along the shape: as thin as the thinner of both.
    const both = thick(at([fine()], { own: { follow_layers: '1' } }).list[0]!), along = thick(at([part('One', 1)]).list[0]!);
    expect([10, 21, 24, 29].map((z) => Math.abs(both(z) - (z < 22 ? along(z) : Math.min(0.08, along(z)))) < 0.005)).toEqual([true, true, true, true]);
    const petg = slotFor(cat.filaments.find((f) => f.name === 'Bambu PETG HF')!, cat.filaments.find((f) => f.name === 'Bambu PETG HF')!.colours[0]!), touch = { own: {}, touch: 2, filaments: [slotFor(basic, basic.colours[0]!), petg] };
    expect(at([held('One', { own })], touch).list).toHaveLength(1);
    expect(at([held('One', { own })], { ...touch, own: { follow_layers: '1' } }).list[0]).toBe(at([held('One', { own })], touch).list[0]);
    expect(at([held('One', { own }), held('Two')], touch).list).toEqual([]);
    expect(at([held('One', { own }), held('Two')], { ...touch, layoutOnly: true }).r.even).toEqual([0]);
  });
  it('can be chosen for one part alone, finer or faster than the others', () => {
    const chosen = (own: FigurePart['own']) => [{ ...part('One', 1), ...(own && { own }) }, part('Two', 1)], off = at(chosen({ follow_layers: '1' }), { own: {} });
    expect(off.list.map((l) => l.split('|')[0])).toEqual(['object_id=1']);
    expect(at(chosen({ follow_layers: '0' })).list.map((l) => l.split('|')[0])).toEqual(['object_id=2']);
    expect(at(chosen({ follow_fine: '0' })).list[0]!.length).not.toBe(at(chosen(undefined)).list[0]!.length);
    const sum = (r: ReturnType<typeof at>): number => r.r.estimate!.reduce((n, p) => n + p.seconds, 0), all = (follow_fine: string): number => sum(at(chosen(undefined), { own: { follow_layers: '1', follow_fine } }));
    expect(sum(at(chosen({ follow_fine: '0' })))).toBeGreaterThan(all('50'));
    expect(all('0')).toBeGreaterThan(all('50'));
    expect(all('100')).toBeLessThan(all('50'));
    // Two parts that print together share no layer when their heights differ, and each layer then has to cool by itself: one part alone at the fast end saves nothing.
    expect(sum(at(chosen({ follow_fine: '100' })))).toBeGreaterThan(all('50'));
  });
  it('chosen by themselves are fine only where a slope is gentle and shows', () => {
    const auto = (hidden?: Uint8Array) => { const { r } = at([{ ...part('One', 1), ...(hidden && { hidden }) }], { own: { follow_layers: '2', follow_fine: '100' }, layoutOnly: true }), l = r.layering![0]!.split(';').map(Number); return (z: number): number => thickAt(l, z); }, shows = auto();
    // The wall; where the step of an 0.2 mm layer would be 0.1 mm; the top.
    expect([shows(10), shows(29)]).toEqual([expect.closeTo(0.2, 3), expect.closeTo(0.08, 2)]);
    expect(shows(25) * 0.5).toBeLessThan(0.07);
    // Nothing of it shows: no finer than elsewhere.
    expect(auto(new Uint8Array(d.indices.length / 3).fill(1))(29)).toBeCloseTo(0.2, 3);
    const seconds = (own: FigureInput['own']): number => at([part('One', 1)], { own }).r.estimate![0]!.seconds;
    expect(seconds({ follow_layers: '2' })).toBeGreaterThan(seconds({}));
    expect(seconds({ follow_layers: '2' })).toBeLessThan(seconds({ layer_height: '0.08' }));
  });
  it('printed by colour count for all parts of the colour, which stay one object, and the plates say which parts those are', () => {
    const parts = [{ ...part('One', 1), own: { follow_layers: '1' } }, part('Two', 1), part('Three', 2)], { r } = at(parts, { own: {}, byColour: true, layoutOnly: true });
    expect(r.objects!.map((o) => o.parts).sort()).toEqual([[0, 1], [2]]);
    expect(r.layering![0]).toBe(r.layering![1]);
    expect(r.layering![0]!.split(';').length).toBeGreaterThan(20);
    expect(r.layering![2]).toBeNull();
    expect(at(parts, { own: {}, byColour: true }).list).toHaveLength(1);
  });
  it('of one color and unequal height do not hold each other back above the lower one, whichever comes first', () => {
    const low = (scale: number, own?: FigurePart['own']): FigurePart => { const p = part('Low', 1); return { ...p, positions: Array.from(p.positions, (v) => v * scale), ...(own && { own }) }; }, tall = (own?: FigurePart['own']): FigurePart => ({ ...part('Tall', 1), ...(own && { own }) });
    const lists = (parts: FigurePart[]): number[][] => [parts, [...parts].reverse()].map((p) => at(p, { own: {}, byColour: true, layoutOnly: true }).r.layering![0]!.split(';').map(Number));
    // 10 mm with even layers beside 30 mm in fast ones: thick again above the low one.
    const fast = lists([low(1 / 3), tall({ follow_layers: '1', follow_fine: '100' })]);
    for (const l of fast) { expect(thickAt(l, 5)).toBeCloseTo(0.2, 3); expect(thickAt(l, 14)).toBeCloseTo(0.28, 3); }
    // 10 mm in fine layers beside 30 mm in even ones: even above the low one.
    const fine = lists([low(1 / 3, { follow_layers: '1', follow_fine: '0' }), tall()]);
    for (const l of fine) { expect(thickAt(l, 9.8)).toBeLessThan(0.15); for (const z of [10.1, 20, 30]) expect(thickAt(l, z)).toBeCloseTo(0.2, 3); }
  });
});
