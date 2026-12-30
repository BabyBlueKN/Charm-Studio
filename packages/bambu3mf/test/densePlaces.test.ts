import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { fillPlaceDefaults as D } from '@charm-studio/defaults';
import { fillLevel, fillRange, readChanges } from '@charm-studio/printopt';
import { buildFigureProject, densePlaces, prismIn, type FigureInput, type FigurePart } from '../src';

/** Turned about the vertical: radius and height by turns, from the foot up. */
function turned(rows: readonly (readonly [number, number])[], n = 48): { positions: number[]; indices: number[] } {
  const positions = rows.flatMap(([r, z]) => Array.from({ length: n }, (_, j) => [r * Math.cos((2 * Math.PI * j) / n), r * Math.sin((2 * Math.PI * j) / n), z]).flat()), indices: number[] = [], low = positions.length / 3, top = (rows.length - 1) * n;
  positions.push(0, 0, rows[0]![1], 0, 0, rows.at(-1)![1]);
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n); indices.push(a, b, b + n, a, b + n, a + n); }
  for (let j = 0; j < n; j++) { const k = (j + 1) % n; indices.push(low, k, j, low + 1, top + j, top + k); }
  return { positions, indices };
}
const F = D.find, foot = () => turned([[20, 0], [20, 15], [4, 15], [4, 30], [14, 40], [14, 50]]);
/** Lying on its side: x is up. */
const lying = ({ positions, indices }: ReturnType<typeof turned>) => ({ positions: positions.map((_, i) => positions[i - (i % 3) + [2, 0, 1][i % 3]!]!), indices });

describe('weak places of a part', () => {
  it('measures a hand-picked range from a raised bottom', () => {
    const raised = turned([[10, 2], [10, 20]]);
    const { range } = densePlaces(raised, F, [5, 10]);
    expect(densePlaces(raised, F, [18, 25]).range).toBeNull();
    expect(densePlaces(raised, F, [10, 25]).range!.hi[2]).toBeCloseTo(20);
    expect(range!.lo[2]).toBeCloseTo(7);
    expect(range!.hi[2]).toBeCloseTo(12);
  });
  it('are the thin neck, with a little of what it stands on, and what is under the flat tops', () => {
    const { auto } = densePlaces(foot(), F), neck = auto[0]!;
    expect(auto).toHaveLength(3);
    // The neck widens above 30 mm, and is no longer thin at a radius of 5.05 mm.
    expect(neck.lo[2]).toBeCloseTo(15 - F.rootMm, 0);
    expect(neck.hi[2]).toBeCloseTo(31 + F.rootMm, 0);
    expect(neck.hi[0]).toBeLessThan(6.5);
    const tops = auto.slice(1).sort((a, b) => a.lo[2] - b.lo[2]);
    expect(tops.map((t) => Math.round(t.hi[2]))).toEqual([15, 50]);
    expect(tops.map((t) => Math.round(t.hi[2] - t.lo[2]))).toEqual([4, 4]);
    expect(tops[0]!.hi[0]).toBeGreaterThan(19);
  });
  it('are found whichever way the part lies', () => {
    const neck = densePlaces(lying(foot()), F).auto[0]!;
    expect(neck.lo[0]).toBeCloseTo(15 - F.rootMm, 0);
    expect(neck.hi[0]).toBeCloseTo(31 + F.rootMm, 0);
  });
  it('are none in a plain ball, whose tip is thin only for a moment', () => {
    const ball = turned(Array.from({ length: 41 }, (_, i): [number, number] => [Math.max(0.01, 15 * Math.sin((i * Math.PI) / 40)), 15 - 15 * Math.cos((i * Math.PI) / 40)]));
    expect(densePlaces(ball, F).auto).toEqual([]);
  });
  it('have room for filling that is counted once, and a place by hand first', () => {
    const { auto, range } = densePlaces(foot(), F, [2, 8]), all = auto.reduce((n, d) => n + d.mm3, 0);
    expect(range!.lo[2]).toBeCloseTo(2, 5);
    expect(range!.hi[2]).toBeCloseTo(8, 5);
    // 6 mm of a round foot of 20 mm radius, without about 1 mm of walls.
    expect(range!.mm3).toBeGreaterThan(6 * Math.PI * 18 ** 2);
    expect(range!.mm3).toBeLessThan(6 * Math.PI * 20 ** 2);
    expect(densePlaces(foot(), F, [0, 50]).auto.reduce((n, d) => n + d.mm3, 0)).toBe(0);
    expect(all).toBeGreaterThan(0);
  });
  it('become shapes over the outline of the part alone, closed and the right way round', () => {
    const m = prismIn(foot(), { lo: [0, 0, 3], hi: [20, 20, 6] })!, p = m.positions, edges = new Map<string, number>();
    let volume = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = m.indices.slice(t, t + 3) as [number, number, number], at = (i: number, k: number): number => p[3 * i + k]!;
      volume += (at(a, 0) * (at(b, 1) * at(c, 2) - at(b, 2) * at(c, 1)) + at(a, 1) * (at(b, 2) * at(c, 0) - at(b, 0) * at(c, 2)) + at(a, 2) * (at(b, 0) * at(c, 1) - at(b, 1) * at(c, 0))) / 6;
      for (const [i, j] of [[a, b], [b, c], [c, a]]) edges.set(`${i} ${j}`, (edges.get(`${i} ${j}`) ?? 0) + 1);
    }
    // A quarter of a round of 20 mm, 3 mm high.
    expect(volume).toBeCloseTo((3 * Math.PI * 400) / 4, -1.1);
    expect([...edges].every(([e, n]) => n === 1 && edges.get(e.split(' ').reverse().join(' ')) === 1)).toBe(true);
    expect(prismIn(foot(), { lo: [30, 30, 0], hi: [40, 40, 5] })).toBeNull();
  });
});

describe('what is kept of a filling', () => {
  it('is only what can be one', () => {
    expect(fillRange('12-20:60%')).toEqual({ from: 12, to: 20, percent: 60 });
    for (const v of ['20-12:60%', '12-20:101%', '12-20', '-1-4:10%', '1-2:10%;x', undefined]) expect(fillRange(v)).toBeNull();
    expect(readChanges({ all: { fill_places: 'strong', fill_range: '1-2:300%' }, parts: { a: { fill_range: '1-2:30%', fill_places: 'heavy' } } })).toEqual({ all: { fill_places: 'strong' }, parts: { a: { fill_range: '1-2:30%' } } });
  });
  it('counts for a part before what is chosen for all, and a number by hand before a level', () => {
    expect(fillLevel({ fill_places: 'light' })).toBe('light');
    expect(fillLevel({ fill_places: 'light' }, { fill_places: 'strong' })).toBe('strong');
    expect(fillLevel({ fill_places: 'light' }, { fill_places: 'even' })).toBeNull();
    expect(fillLevel({ fill_places: 'light' }, { sparse_infill_density: '30%' })).toBeNull();
  });
});

describe('a figure with a filling that changes', () => {
  const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, part = (name: string, own?: FigurePart['own'], filament = 1): FigurePart => ({ name, filament, ...foot(), support: false, ...(own && { own }) });
  const made = (parts: FigurePart[], more: Partial<FigureInput> = {}) => {
    const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: basic.colours.slice(0, 2).map((c) => slotFor(basic, c)), parts, estimate: true, ...more });
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    const text = more.layoutOnly ? '' : strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!);
    const objects = text.split('<object ').slice(1).map((o) => o.split('<part ').slice(1).map((p) => ({ kind: /subtype="([^"]+)"/.exec(p)![1]!, name: /key="name" value="([^"]*)"/.exec(p)![1]!, density: /key="sparse_infill_density" value="([^"]*)"/.exec(p)?.[1], filament: /key="extruder" value="([^"]*)"/.exec(p)?.[1] })));
    return { r, text, objects, sum: r.estimate?.reduce((n, p) => ({ seconds: n.seconds + p.seconds, grams: n.grams + p.grams }), { seconds: 0, grams: 0 }) };
  };
  it('has nothing of it without a change, and helper shapes with a level, that bring no filament', () => {
    expect(made([part('One')]).text).not.toContain('modifier_part');
    const { objects, text } = made([part('One')], { own: { fill_places: 'normal' } }), helpers = objects[0]!.filter((p) => p.kind === 'modifier_part');
    expect(helpers.map((h) => h.density)).toEqual(['40%', '40%', '40%']);
    expect(helpers.every((h) => h.filament === undefined)).toBe(true);
    expect(text).not.toContain('NaN');
  });
  it('changes time and weight only for the sparse layers in a height range', () => {
    const sum = (fill_range?: string) => made([{ ...part('A', fill_range ? { fill_range } : undefined), ...turned([[18, 0], [18, 6]]) }],
      { own: { layer_height: '0.2', bottom_shell_layers: '5', top_shell_layers: '5' } }).sum!;
    const base = sum();
    expect(sum('0-1:100%')).toEqual(base);
    expect(sum('5-6:0%')).toEqual(base);
    const middle = sum('1-2:100%'), mixed = sum('0-2:100%');
    expect(middle.grams).toBeGreaterThan(base.grams);
    expect(mixed.grams).toBeCloseTo(middle.grams, 5);
    expect(mixed.seconds).toBeCloseTo(middle.seconds, 5);
  });
  it('weighs more the stronger it is, and a place by hand counts as it says', () => {
    const g = (own?: FigurePart['own']): number => made([part('One', own)]).sum!.grams, [light, even, normal, strong] = [g({ fill_places: 'light' }), g(), g({ fill_places: 'normal' }), g({ fill_places: 'strong' })];
    expect(light).toBeLessThan(even);
    expect(normal).toBeGreaterThan(even);
    expect(strong).toBeGreaterThan(normal);
    expect(g({ fill_range: '2-8:80%' })).toBeGreaterThan(even);
    expect(g({ fill_range: '2-8:0%' })).toBeLessThan(even);
  });
  it('stays with its part in the object of a color, and leaves the others there as they are', () => {
    const { objects } = made([part('One', { fill_places: 'strong' }), part('Two'), part('Three', undefined, 2)], { byColour: true });
    expect(objects).toHaveLength(2);
    const both = objects.find((o) => o.length > 1)!, of = (n: string) => both.find((p) => p.name === n)!;
    expect(both.filter((p) => p.kind === 'normal_part')).toHaveLength(2);
    expect(of('One').density).toBe('25%');
    expect(of('Two').density).not.toBe('25%');
    expect(both.filter((p) => p.kind === 'modifier_part').map((p) => p.name)).toEqual(Array(3).fill('One, filling 70 %'));
  });
  it('weighs the same in the object of a color, whether its part comes first there or not', () => {
    const g = (...own: (FigurePart['own'] | undefined)[]): number => made(own.map((o, i) => part(`P${i}`, o)), { byColour: true }).sum!.grams, strong = { fill_places: 'strong' } as const, even = g(undefined, undefined);
    expect(g(strong, undefined)).toBeCloseTo(g(undefined, strong), 1);
    expect(g(strong, undefined) - even).toBeCloseTo((g(strong, strong) - even) / 2, 1);
    expect(g(strong, undefined) - even).toBeGreaterThan(1);
  });
  it('keeps a manual percentage even beside a part that inherits Strong', () => {
    const parts = [part('One', { sparse_infill_density: '20%' }), part('Two')];
    const options = { byColour: true, own: { fill_places: 'strong' } };
    const { r } = made(parts, { ...options, layoutOnly: true });
    expect(r.full).toEqual([20, 25]);
    expect(r.dense![0]).toHaveLength(0);
    const volumes = made(parts, options).objects.flat();
    expect(volumes.find((p) => p.name === 'One')?.density).toBe('20%');
    expect(volumes.filter((p) => p.kind === 'modifier_part').map((p) => p.name)).toEqual(Array(3).fill('Two, filling 70 %'));
  });
  it('says of a place by hand that its part is too low for it by now, whether some of it is left or nothing', () => {
    const { r, objects } = made([part('One', { fill_range: '40-60:80%' }), part('Two', { fill_range: '55-60:80%' }), part('Three', { fill_range: '40-50:80%' })]);
    expect(r.over).toEqual([{ part: 0, highMm: 50, out: false }, { part: 1, highMm: 50, out: true }]);
    expect(objects.map((o) => o.filter((p) => p.kind === 'modifier_part').length)).toEqual([1, 0, 1]);
  });
  it('says where it is, for the plates', () => {
    const { r } = made([part('One', { fill_places: 'light' }), part('Two', { fill_places: 'even' })], { layoutOnly: true });
    expect(r.dense!.map((d) => d.length)).toEqual([3, 0]);
    expect(r.full).toEqual([10, 15]);
    expect(made([part('One')], { layoutOnly: true }).r.dense).toBeUndefined();
  });
});
