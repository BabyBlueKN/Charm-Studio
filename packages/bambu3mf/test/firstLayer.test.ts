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
type Shape = { positions: ArrayLike<number>; indices: ArrayLike<number> };
/** How much of the plan of flat bodies over each other is covered at a height, mm²: their faces that look down, of the ones there. */
function areaAt({ positions: p, indices: t }: Shape, z: number): number {
  let sum = 0, from = -Infinity, top = -Infinity;
  for (let i = 2; i < p.length; i += 3) top = Math.max(top, p[i]!);
  if (z > top) return 0;
  for (let q = 0; q < t.length; q += 3) {
    const [a, b, c] = [3 * t[q]!, 3 * t[q + 1]!, 3 * t[q + 2]!], down = ((p[c]! - p[a]!) * (p[b + 1]! - p[a + 1]!) - (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!)) / 2, h = p[a + 2]!;
    if (h !== p[b + 2]! || h !== p[c + 2]! || down <= 0 || h > z || h < from) continue;
    if (h > from) { from = h; sum = 0; }
    sum += down;
  }
  return sum;
}
/** Every side of a triangle is that of another one, the other way round. */
const closed = ({ indices: t }: Shape): boolean => { const sides = new Map<string, number>(); for (let q = 0; q < t.length; q += 3) for (let k = 0; k < 3; k++) { const a = t[q + k]!, b = t[q + ((k + 1) % 3)]!; sides.set(a < b ? `${a} ${b}` : `${b} ${a}`, (sides.get(a < b ? `${a} ${b}` : `${b} ${a}`) ?? 0) + (a < b ? 1 : -1)); } return [...sides.values()].every((n) => n === 0); };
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
    expect(closed(cut)).toBe(true);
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
  /** A round body with lashes: long tips that get narrow, all of it upright. */
  function lashed(tipMm: number, turn: number): { m: M; flat: [number, number][] } {
    const flat: [number, number][] = [], n = 5;
    // Five tips to one side of a disc of 8 mm, the rest round.
    for (let k = 0; k < n; k++) { const a = turn + (k - 2) * 0.32, at = (r: number, b: number): [number, number] => [r * Math.cos(b), r * Math.sin(b)]; flat.push(at(4, a - 0.12), at(4 + 2.4, a - tipMm / 2 / 6.4), at(4 + 2.4, a + tipMm / 2 / 6.4), at(4, a + 0.12)); }
    for (let b = turn + 1; b < turn + 2 * Math.PI - 0.9; b += 0.1) flat.push([4 * Math.cos(b), 4 * Math.sin(b)]);
    const c = flat.length, positions = [...flat.flatMap(([x, y]) => [x, y, 0]), 0, 0, 0, ...flat.flatMap(([x, y]) => [x, y, 3]), 0, 0, 3], indices = flat.flatMap((_, i) => { const q = (i + 1) % c, up = c + 1; return [c, q, i, up + c, up + i, up + q, i, q, up + q, i, up + q, up + i]; });
    return { m: { positions, indices }, flat };
  }
  it('a tip keeps its foot: nothing begins in the air above what was taken away', () => {
    for (const [tip, turn] of [[0.2, 0], [0.4, 0.37], [0.6, 0.9], [0.8, 2.1]] as const) {
      const { m, flat } = lashed(tip, turn), e = fitEdge(m, all(m), R), cut = e.without!;
      expect(closed(cut)).toBe(true);
      expect(e.leftMm).toBeGreaterThan(5);
      expect(e.mm - e.leftMm).toBeGreaterThan(12);
      const inside = (l: readonly [number, number][], x: number, y: number): boolean => l.reduce((is, [ax, ay], i) => { const [bx, by] = l[(i + 1) % l.length]!; return ay > y !== by > y && ax + ((y - ay) / (by - ay)) * (bx - ax) > x ? !is : is; }, false);
      // What the shape takes at the height of each layer of 0.12 mm.
      const taken = (z: number) => { const p = cut.positions, t = cut.indices, list: number[][] = []; let from = -1; for (let q = 0; q < t.length; q += 3) { const [a, b, c] = [3 * t[q]!, 3 * t[q + 1]!, 3 * t[q + 2]!], h = p[a + 2]!; if (h !== p[b + 2] || h !== p[c + 2] || h > z || h < from || (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[c]! - p[a]!) * (p[b + 1]! - p[a + 1]!) >= 0) continue; if (h > from) { from = h; list.length = 0; } list.push([p[a]!, p[a + 1]!, p[c]!, p[c + 1]!, p[b]!, p[b + 1]!]); }
        return (x: number, y: number): boolean => z < 0.6 && list.some(([ax, ay, bx, by, cx, cy]) => (bx! - ax!) * (y - ay!) - (by! - ay!) * (x - ax!) >= 0 && (cx! - bx!) * (y - by!) - (cy! - by!) * (x - bx!) >= 0 && (ax! - cx!) * (y - cy!) - (ay! - cy!) * (x - cx!) >= 0); };
      let far = 0;
      const S = 0.1, zs = [0.1, 0.26, 0.38, 0.5, 0.62].map(taken);
      for (let k = 1; k < zs.length; k++) for (let x = -7; x <= 7; x += S) for (let y = -7; y <= 7; y += S) {
        if (Math.hypot(x, y) < 3 || !inside(flat, x, y) || zs[k]!(x, y) || !zs[k - 1]!(x, y)) continue;
        let d = Infinity;
        for (let u = -0.6; u <= 0.6; u += S) for (let v = -0.6; v <= 0.6; v += S) if (Math.hypot(u, v) < d && inside(flat, x + u, y + v) && !zs[k - 1]!(x + u, y + v)) d = Math.hypot(u, v);
        far = Math.max(far, d);
      }
      // Half a line, and one square for the grid of this test.
      expect(far).toBeLessThanOrEqual(R.lineMm / 2 + S);
    }
  }, 60_000);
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
