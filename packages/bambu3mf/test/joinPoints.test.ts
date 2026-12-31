/** Points that lie at one place are one point in the file: no triangle is lost or turned, and what was closed stays as it was. */
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildFigureProject, joinPoints, type Mesh } from '../src';

type Shape = { positions: number[]; indices: number[] };
/** As `corners` and `open` read them. */
type Read = Pick<Mesh, 'positions' | 'indices'>;
const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
const box = ([x, y, z]: number[], [u, v, w]: number[]): Shape => ({ positions: [x!, y!, z!, u!, y!, z!, u!, v!, z!, x!, v!, z!, x!, y!, w!, u!, y!, w!, u!, v!, w!, x!, v!, w!], indices: quads.flatMap(([a, c, d, e]) => [a!, c!, d!, a!, d!, e!]) });
/**
 * A box 20 mm wide with a seam round its middle, as a model with two colors brings it: the lower and the upper half are each open at the seam and have
 * points of their own there, at the same eight places.
 */
function seamed(): Shape {
  const p: number[] = [], t: number[] = [], at = (x: number, y: number, z: number): number => p.push(x, y, z) / 3 - 1, ring = (z: number): number[] => [at(0, 0, z), at(10, 0, z), at(20, 0, z), at(20, 10, z), at(20, 20, z), at(10, 20, z), at(0, 20, z), at(0, 10, z)];
  const low = ring(0), midLow = ring(10), midHigh = ring(10), high = ring(20), under = at(10, 10, 0), over = at(10, 10, 20);
  for (let k = 0; k < 8; k++) {
    const n = (k + 1) % 8;
    t.push(under, low[n]!, low[k]!, low[k]!, low[n]!, midLow[n]!, low[k]!, midLow[n]!, midLow[k]!);
    t.push(midHigh[k]!, midHigh[n]!, high[n]!, midHigh[k]!, high[n]!, high[k]!, over, high[k]!, high[n]!);
  }
  return { positions: p, indices: t };
}
/** The three corners of every triangle, as places. */
const corners = ({ positions: p, indices: t }: Read): string[] => Array.from({ length: t.length / 3 }, (_, q) => [0, 1, 2].map((k) => [0, 1, 2].map((a) => p[3 * t[3 * q + k]! + a]).join(' ')).join(' | '));
const open = ({ indices: t }: Read): number => { const seen = new Set<string>(); for (let q = 0; q < t.length; q += 3) for (let k = 0; k < 3; k++) seen.add(`${t[q + k]} ${t[q + ((k + 1) % 3)]}`); return [...seen].filter((e) => !seen.has(e.split(' ').reverse().join(' '))).length; };

describe('points that lie at one place', () => {
  it('become one point along a seam: the mesh is closed then, and no triangle is lost or turned', () => {
    const mesh = seamed(), joined = joinPoints(mesh);
    expect([mesh.positions.length / 3, joined.positions.length / 3]).toEqual([34, 26]);
    expect([open(mesh), open(joined)]).toEqual([16, 0]);
    expect(joined.indices.length).toBe(mesh.indices.length);
    expect(corners(joined)).toEqual(corners(mesh));
    // Also where they differ by less than the file can say.
    const nearly = { ...mesh, positions: mesh.positions.map((v, i) => (i >= 3 * 16 && i < 3 * 24 ? v + 2e-7 : v)) };
    expect(joinPoints(nearly).positions.length / 3).toBe(26);
  });
  it('leaves a mesh without such points as it is, and keeps what else belongs to a mesh', () => {
    const one = box([0, 0, 0], [20, 20, 20]);
    expect(joinPoints(one)).toBe(one);
    const paint = Uint8Array.from({ length: 48 }, (_, q) => (q < 24 ? 1 : 2)), marks = new Map([['paint_supports', new Map([[3, '4']])]]), joined = joinPoints({ ...seamed(), paint, marks });
    expect(joined.paint).toBe(paint);
    expect(joined.marks).toBe(marks);
  });
  it('leaves two closed bodies that touch along an edge as they are: joined, four triangles would meet at that edge', () => {
    const a = box([0, 0, 0], [10, 10, 10]), b = box([10, 0, 10], [20, 10, 20]), two = { positions: [...a.positions, ...b.positions], indices: [...a.indices, ...Array.from(b.indices, (v) => v + 8)] };
    expect(joinPoints(two)).toBe(two);
  });
  it('keeps a triangle whose corners fall together, with points of its own', () => {
    const mesh = seamed(), sliver = { positions: [...mesh.positions, 0, 0, 10, 0, 0, 10, 10, 0, 10], indices: [...mesh.indices, 34, 35, 36] }, joined = joinPoints(sliver);
    expect(joined.indices.length).toBe(sliver.indices.length);
    expect(corners(joined)).toEqual(corners(sliver));
    expect(joined.positions.length / 3).toBe(29);
  });
  it('are written once in a saved file, whatever page it comes from', () => {
    const basic = cat.filaments[0]!, mesh = seamed(), r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], parts: [{ name: 'box', filament: 1, positions: Float64Array.from(mesh.positions), indices: Uint32Array.from(mesh.indices), paint: Uint8Array.from({ length: 48 }, () => 1) }] });
    if (!r.ok) throw new Error(r.issues[0]!.message);
    const files = unzipSync(r.bytes), model = Object.entries(files).filter(([name]) => name.endsWith('.model')).map(([, bytes]) => strFromU8(bytes)).find((text) => text.includes('<vertex '))!;
    expect(model.split('<vertex ').length - 1).toBe(26);
    expect(model.split('<triangle ').length - 1).toBe(48);
  });
});
