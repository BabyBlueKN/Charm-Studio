/** Hidden edges on the plate that would jam in their joint: which those are, and what is taken away there. */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { fitEdgeDefaults, splitterDefaults } from '@charm-studio/defaults';
import { buildFigureProject, fitEdge, type FigureInput, type FigurePart } from '../src';

const R = { ...splitterDefaults.jointRoom.firstLayer, ...fitEdgeDefaults };
type M = { positions: number[]; indices: number[] };
/** Upright walls between floors of given sizes. Triangles: 2 below, 2 on top, then for each storey 8: front, right, back, left. */
function tower(floors: readonly (readonly [half: number, z: number])[]): M {
  const positions = floors.flatMap(([r, z]) => [-r, -r, z, r, -r, z, r, r, z, -r, r, z]), last = 4 * (floors.length - 1), indices = [0, 3, 2, 0, 2, 1, last, last + 1, last + 2, last, last + 2, last + 3];
  for (let f = 0; f + 1 < floors.length; f++) for (let k = 0; k < 4; k++) { const a = 4 * f + k, b = 4 * f + ((k + 1) % 4); indices.push(a, b, b + 4, a, b + 4, a + 4); }
  return { positions, indices };
}
const all = (m: M): Uint8Array => new Uint8Array(m.indices.length / 3).fill(1);
/** How much of the plan of a shape is covered at a height, mm². */
function areaAt({ positions: p, indices: t }: { positions: ArrayLike<number>; indices: ArrayLike<number> }, z: number): number {
  let sum = 0;
  // Only of boxes: their lower faces.
  for (let q = 0; q < t.length; q += 36) { const c = Array.from({ length: 36 }, (_, i) => 3 * t[q + i]!), e = (k: number): [number, number] => [Math.min(...c.map((i) => p[i + k]!)), Math.max(...c.map((i) => p[i + k]!))], [x, y, h] = [e(0), e(1), e(2)]; if (h[0] < z && h[1] > z) sum += (x[1] - x[0]) * (y[1] - y[0]); }
  return sum;
}
/** Its volume by its faces: more than nothing only where they look outside. */
const volume = ({ positions: p, indices: t }: { positions: ArrayLike<number>; indices: ArrayLike<number> }): number => { let v = 0; for (let q = 0; q < t.length; q += 3) { const [a, b, c] = [3 * t[q]!, 3 * t[q + 1]!, 3 * t[q + 2]!]; v += p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) - p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!); } return v / 6; };

describe('a hidden edge on the plate', () => {
  const plug = tower([[5, 0], [5, 8]]);
  it('is set back all round, by less and less above the first layer, and not at all above that', () => {
    const e = fitEdge(plug, all(plug), R), cut = e.without!;
    expect([e.mm, e.leftMm]).toEqual([expect.closeTo(40, 6), 0]);
    // A frame of 0.3 mm inside the edge, and one square more outside.
    const frame = (back: number): number => 4 * 10 * back;
    expect(areaAt(cut, 0.1)).toBeGreaterThan(frame(0.3) * 0.9);
    expect(areaAt(cut, 0.1)).toBeLessThan(frame(0.3 + 2 * R.cellMm));
    const up = [0.1, 0.25, 0.35, 0.45, 0.55].map((z) => areaAt(cut, z));
    // In squares of 0.1 mm, so two steps may be the same.
    expect(up.every((v, i) => i === 0 || v <= up[i - 1]!)).toBe(true);
    expect(up[4]!).toBeLessThan(0.5 * up[1]!);
    expect(areaAt(cut, 0.61)).toBe(0);
    expect(volume(cut)).toBeGreaterThan(0);
  });
  it('is left alone where it shows, where nothing is known of that, and where the part above stands out further', () => {
    expect(fitEdge(plug, undefined, R).without).toBeNull();
    expect(fitEdge(plug, new Uint8Array(12), R)).toEqual({ mm: 0, leftMm: 0, without: null });
    // Set back by the Splitter already, and a peg under a wide plate.
    for (const m of [tower([[4.7, 0], [4.7, 0.2], [5, 0.6], [5, 8]]), tower([[2, 0], [2, 0.5], [6, 0.7], [6, 8]])]) expect(fitEdge(m, all(m), R).mm).toBe(0);
  });
  it('is set back only on the side that goes into the joint', () => {
    const { mm, without } = fitEdge(plug, Uint8Array.from({ length: 12 }, (_, t) => (t === 4 || t === 5 ? 1 : 0)), R), y = Array.from(without!.positions).filter((_, i) => i % 3 === 1);
    expect(mm).toBeCloseTo(10, 6);
    expect(Math.min(...y)).toBeLessThanOrEqual(-5);
    expect(Math.max(...y)).toBeLessThan(-4.6);
    // Beside the sides that show nothing goes.
    const x = Array.from(without!.positions).filter((_, i) => i % 3 === 0);
    expect(Math.max(...x.map(Math.abs))).toBeLessThan(5);
  });
  it('stays as it is where the part would stand on too little', () => {
    const thin = tower([[1, 0], [1, 8]]);
    expect(fitEdge(thin, all(thin), R)).toEqual({ mm: expect.closeTo(8, 6), leftMm: expect.closeTo(8, 6), without: null });
  });
});

describe('in the file', () => {
  const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, plug = tower([[8, 0], [8, 10]]), part = (name: string, more: Partial<FigurePart> = {}): FigurePart => ({ name, filament: 1, ...plug, hidden: all(plug), support: false, ...more });
  const at = (parts: FigurePart[], own: FigureInput['own'], more: Partial<FigureInput> = {}) => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], parts, own, ...more }); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; ')); return { r, config: strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config'] ?? new Uint8Array()) }; };
  const cuts = (config: string): number => config.split('subtype="negative_part"').length - 1;
  it('it is a shape that is taken away, only where it was asked for, for one part or for all', () => {
    expect(cuts(at([part('A'), part('B')], {}).config)).toBe(0);
    expect(at([part('A')], {}).r.fits).toBeUndefined();
    const both = at([part('A'), part('B')], { free_edge: '1' });
    expect(cuts(both.config)).toBe(2);
    expect(both.config).toContain('A, room for the first layer');
    expect(both.config).not.toContain('free_edge');
    expect(both.r.fits).toEqual([0, 1].map(() => ({ mm: expect.closeTo(64, 6), leftMm: 0 })));
    const one = at([part('A', { own: { free_edge: '0' } }), part('B')], { free_edge: '1' });
    expect([cuts(one.config), one.r.fits![0]]).toEqual([1, null]);
  });
  it('it comes after its own part, also in the object of a color', () => {
    const { config } = at([part('A'), part('B')], { free_edge: '1' }, { byColour: true }), names = [...config.matchAll(/subtype="(\w+)">\s*<metadata key="name" value="([^"]*)"/g)].map((m) => [m[1], m[2]]);
    expect(names).toEqual([['normal_part', 'A'], ['negative_part', 'A, room for the first layer'], ['normal_part', 'B'], ['negative_part', 'B, room for the first layer']]);
  });
  it('nothing is taken from a part that is held up over the plate', () => {
    const under = { name: 'Rib', filament: 1, settings: {}, mesh: { ...tower([[1, -5], [1, 0]]) } };
    expect(cuts(at([part('A', { with: [under], own: { free_edge: '1' } })], {}).config)).toBe(0);
  });
  it('a joined foot keeps its hold on the edge', () => {
    expect(cuts(at([part('A', { own: { joined_foot: '1', free_edge: '1' }, ...tower([[1.5, 0], [1.5, 20]]), hidden: new Uint8Array(12).fill(1) })], {}).config)).toBe(0);
  });
});
