import { describe, expect, it } from 'vitest';
import { hiddenColourDefaults as R } from '@charm-studio/defaults';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { buildFigureProject, hiddenColours, withHiddenColours, type FigurePart } from '../src';

const WHITE = '#FFFFFF', BLACK = '#101010', RED = '#C01020';
/** An upright plate, `wide` by `thick` by 30 mm: its lower half in filament 1, its upper half in 2. The back is a cut face, with triangles of 1 mm, or in one square for each `cell` mm. */
function plate(thick: number, cell = 1) {
  const p: number[] = [], x: number[] = [], paint: number[] = [], hidden: number[] = [], W = 10, H = 30;
  const quad = (c: number[][], colour: number, back: number): void => { const o = p.length / 3; for (const v of c) p.push(...v); x.push(o, o + 1, o + 2, o, o + 2, o + 3); paint.push(colour, colour); hidden.push(back, back); };
  const skin = (z: number): number => (z < H / 2 ? 0 : 2);
  for (let z = 0; z < H; z++) {
    quad([[0, 0, z], [W, 0, z], [W, 0, z + 1], [0, 0, z + 1]], skin(z), 0);
    quad([[0, thick, z], [0, 0, z], [0, 0, z + 1], [0, thick, z + 1]], skin(z), 0);
    quad([[W, 0, z], [W, thick, z], [W, thick, z + 1], [W, 0, z + 1]], skin(z), 0);
  }
  for (let z = 0; z < H; z += cell) quad([[W, thick, z], [0, thick, z], [0, thick, z + cell], [W, thick, z + cell]], 0, 1);
  quad([[0, thick, 0], [W, thick, 0], [W, 0, 0], [0, 0, 0]], 0, 0);
  quad([[0, 0, H], [W, 0, H], [W, thick, H], [0, thick, H]], 2, 0);
  return { positions: new Float32Array(p), indices: new Uint32Array(x), paint: new Uint8Array(paint), hidden: new Uint8Array(hidden), filament: 1 };
}
type Plate = ReturnType<typeof plate>;
/** The colours of the hidden triangles below and above the middle. */
const back = (m: Plate, paint: Uint8Array) => { const low = new Set<number>(), high = new Set<number>(); m.hidden.forEach((h, t) => { if (h) (m.positions[3 * m.indices[3 * t]! + 2]! < 15 ? low : high).add(paint[t] || m.filament); }); return { low: [...low], high: [...high] }; };

describe('hidden faces take a colour that shows at their height', () => {
  it('leaves the lower half in its own and gives the upper half the other one', () => {
    const m = plate(10), out = hiddenColours(m, [BLACK, RED], R)!;
    expect(back(m, out)).toEqual({ low: [1], high: [2] });
  });
  it('never changes what shows, in colour or shape', () => {
    const m = plate(10), was = { positions: m.positions.slice(), paint: m.paint.slice() }, out = withHiddenColours(m, [BLACK, RED], R);
    expect(out.positions).toBe(m.positions);
    expect(out.indices).toBe(m.indices);
    expect(m.positions).toEqual(was.positions);
    expect(m.paint).toEqual(was.paint);
    out.paint.forEach((f, t) => { if (!m.hidden[t]) expect(f).toBe(m.paint[t]); });
    // Asked again it is the same, so that what is kept for a painting stays.
    expect(withHiddenColours(m, [BLACK, RED], R).paint).toBe(out.paint);
  });
  it('keeps a darker colour away from a light skin, twice as far beside it as the skin needs of its own', () => {
    // White skin with black sides: the back shows black at every height, and may have it only where the front is far enough.
    const of = (thick: number): number[] => {
      const m = plate(thick), side = (t: number): boolean => { const v = [0, 1, 2].map((k) => m.positions[3 * m.indices[3 * t + k]!]!); return v.every((q) => q === v[0]); };
      // The front all white, the sides all black, the back given black. Looked at away from the white top and bottom.
      m.paint.forEach((_, t) => { m.paint[t] = m.hidden[t] ? 2 : side(t) ? 2 : 0; });
      const out = hiddenColours(m, [WHITE, BLACK], R) ?? m.paint;
      return [...new Set([...out].filter((_, t) => m.hidden[t] && Math.abs(m.positions[3 * m.indices[3 * t]! + 2]! - 15) < 8).map((f) => f || 1))];
    };
    expect(of(2 * R.keepMm - 0.2)).toEqual([1]);
    expect(of(2 * R.keepMm + 3)).toEqual([2]);
  });
  it('keeps a darker colour out from under a light top', () => {
    // Black walls with a white top: a hidden ceiling 1 mm under it, and one 3 mm under it.
    const of = (under: number): number => {
      const p: number[] = [], x: number[] = [], paint: number[] = [], hidden: number[] = [], quad = (c: number[][], f: number, h: number): void => { const o = p.length / 3; for (const v of c) p.push(...v); x.push(o, o + 1, o + 2, o, o + 2, o + 3); paint.push(f, f); hidden.push(h, h); };
      for (let z = 0; z < 10; z += 0.5) for (const [a, b, c, d] of [[0, 0, 30, 0], [30, 0, 30, 30], [30, 30, 0, 30], [0, 30, 0, 0]] as const) quad([[a, b, z], [c, d, z], [c, d, z + 0.5], [a, b, z + 0.5]], 2, 0);
      quad([[0, 0, 10], [30, 0, 10], [30, 30, 10], [0, 30, 10]], 0, 0);
      quad([[12, 18, 10 - under], [18, 18, 10 - under], [18, 12, 10 - under], [12, 12, 10 - under]], 0, 1);
      const m = { positions: new Float32Array(p), indices: new Uint32Array(x), paint: new Uint8Array(paint), hidden: new Uint8Array(hidden), filament: 1 };
      return (hiddenColours(m, [WHITE, BLACK], R) ?? m.paint).at(-1)! || 1;
    };
    expect(of(3)).toBe(2);
    expect(of(R.keepMm - 0.2)).toBe(1);
  });
  it('lets a lighter colour lie under a dark skin', () => {
    const m = plate(1);
    expect(back(m, hiddenColours(m, [BLACK, WHITE], R)!).high).toEqual([2]);
  });
  it('changes all or nothing where no skin shows at all: two colours there would be one more', () => {
    // A plug of 12 mm under the skin; the skin starts black and goes on in red, the main colour.
    const plug = (long: boolean) => {
      const m = plate(10), mid = (t: number): number => (m.positions[3 * m.indices[3 * t]! + 2]! + m.positions[3 * m.indices[3 * t + 1]! + 2]! + m.positions[3 * m.indices[3 * t + 2]! + 2]!) / 3;
      m.paint.forEach((_, t) => { if (mid(t) < 12) { m.hidden[t] = 1; m.paint[t] = 0; } else m.paint[t] = m.hidden[t] || mid(t) > 15 ? 0 : 2; });
      const o = m.positions.length / 3, more = <T extends Float32Array | Uint32Array | Uint8Array>(was: T, add: number[]): T => { const all = new (was.constructor as new (n: number) => T)(was.length + add.length); all.set(was); all.set(add, was.length); return all; };
      const p = long ? { ...m, positions: more(m.positions, [5, 10, 1, 6, 10, 1, 5, 10, 20]), indices: more(m.indices, [o, o + 1, o + 2]), paint: more(m.paint, [0]), hidden: more(m.hidden, [1]) } : m, out = hiddenColours(p, [RED, BLACK], R)!;
      return [...new Set([...out].filter((_, t) => p.hidden[t] && t < m.paint.length && mid(t) < 11))];
    };
    expect(plug(false)).toEqual([2]);
    // One long face goes up into the red skin, and has to stay red.
    expect(plug(true)).toEqual([0]);
  });
  it('leaves a face in one piece alone where neither colour saves a change', () => {
    expect(hiddenColours(plate(10, 30), [RED, BLACK], R)).toBeNull();
  });
  it('leaves parts of one colour, parts without paint and parts without hidden faces as they are', () => {
    const m = plate(10), one = { ...m, paint: new Uint8Array(m.paint.length) }, bare = { ...m, paint: undefined }, open = { ...m, hidden: new Uint8Array(m.hidden.length) };
    for (const p of [one, bare, open]) expect(withHiddenColours(p, [BLACK, RED], R)).toBe(p);
  });
  it('is in the saved file: fewer changes, the same skin, and a part of one colour to the letter as before', () => {
    const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = [BLACK, RED].map((hex, i) => ({ ...slotFor(basic, basic.colours[i]!), hex }));
    const save = (part: FigurePart) => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts: [part], estimate: true }); if (!r.ok) throw new Error(r.issues[0]!.message); const z = unzipSync(r.bytes); return { changes: r.estimate![0]!.changes, shapes: Object.keys(z).filter((k) => k.endsWith('.model')).map((k) => strFromU8(z[k]!)).join('') }; };
    const m = { name: 'Plate', ...plate(10) }, before = save({ ...m, hidden: undefined }), after = save(m), bare = (t: string): string => t.replace(/ paint_color="[^"]*"/g, '');
    expect(after.changes).toBeLessThan(before.changes);
    expect(bare(after.shapes)).toBe(bare(before.shapes));
    const one = { ...m, paint: undefined };
    expect(save(one).shapes).toBe(save({ ...one, hidden: undefined }).shapes);
  });
});
