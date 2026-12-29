import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { paintDab, paintPieces } from '@charm-studio/io';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildFigureProject } from '../src';
import { asksHere, cutPainted, greenLeft, onRed, paintedHeld } from '../src/paintCut';

type P = [number, number, number];
const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
const boxes = (...all: [P, P][]): { positions: Float64Array; indices: number[]; hidden: Uint8Array } => ({
  positions: Float64Array.from(all.flatMap(([[x, y, z], [u, v, w]]) => [x, y, z, u, y, z, u, v, z, x, v, z, x, y, w, u, y, w, u, v, w, x, v, w])),
  indices: all.flatMap((_, b) => quads.flatMap(([a, c, d, e]) => [a!, c!, d!, a!, d!, e!].map((i) => i + 8 * b))),
  hidden: Uint8Array.from(all.flatMap(() => quads.flatMap((_, k) => [Number(k === 0), Number(k === 0)]))),
});
/** A plate on a leg: 30 by 24 mm hang 20 mm above the plate, its two triangles are 12 and 13. */
const table = boxes([[0, 0, 0], [10, 24, 20]], [[10, 0, 20], [40, 24, 24]]);
type Mesh = Pick<typeof table, 'positions' | 'indices'>;
const cornersOf = ({ positions: p, indices: x }: Mesh, t: number): [P, P, P] => [0, 1, 2].map((k) => Array.from(p.slice(3 * x[3 * t + k]!, 3 * x[3 * t + k]! + 3)) as P) as [P, P, P];
const dabbed = (mesh: Mesh, triangles: readonly number[], at: P, mm: number, state: 1 | 2): Map<number, string> => new Map(triangles.flatMap((t) => { const m = paintDab(undefined, cornersOf(mesh, t), at, mm, state, 0.5); return m ? [[t, m] as const] : []; }));
const mm2Of = ({ positions: p, indices: x }: { positions: ArrayLike<number>; indices: ArrayLike<number> }, q: number): number => { const [a, b, c] = [0, 1, 2].map((k) => 3 * x[3 * q + k]!) as [number, number, number], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!) as P, v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!) as P; return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; };
/** The far end of the table. */
const red = dabbed(table, [12, 13], [40, 12, 20], 14, 2);

describe('a part cut as it is painted', () => {
  it('has the same skin, in the pieces that the file says', () => {
    const cut = cutPainted(table, table.hidden, red), all = (m: { positions: ArrayLike<number>; indices: ArrayLike<number> }, of = (_: number): boolean => true): number => { let s = 0; for (let q = 0; q < m.indices.length / 3; q++) if (of(q)) s += mm2Of(m, q); return s; };
    expect(all(cut.mesh)).toBeCloseTo(all(table), 6);
    for (const [t, m] of red) expect([...cut.state].filter((_, q) => cut.of[q] === t)).toEqual(paintPieces(m, 2)!.map((p) => p.state));
    // Half of a disc of 14 mm, but for what lies beside the table.
    const area = all(cut.mesh, (q) => cut.state[q] === 2);
    expect(area).toBeGreaterThan(230);
    expect(area).toBeLessThan(330);
    for (let q = 0; q < cut.state.length; q++) if (cut.state[q] === 2) expect(cut.hidden[q]).toBe(0);
  });
  it('writes what ours holds beside what was painted, and leaves the rest as it was', () => {
    const cut = cutPainted(table, table.hidden, red), free = [...cut.state.keys()].filter((q) => cut.of[q]! >= 12 && cut.of[q]! <= 13 && cut.state[q] === 0), half = free.filter((_, k) => k % 2 === 0), marks = paintedHeld(red, cut, half);
    for (const [t, m] of marks) expect(paintPieces(m, 2)!.map((p) => p.state)).toEqual([...cut.state.keys()].filter((q) => cut.of[q] === t).map((q) => (half.includes(q) ? 2 : cut.state[q])));
    // One that is not painted is held as a whole.
    expect(paintedHeld(new Map(), cutPainted(table, table.hidden, new Map()), [12]).get(12)).toBe('8');
  });
  it('knows what is asked for, what ours does not hold, and what lies on red', () => {
    const green = new Map([[12, '4']]), cut = cutPainted(table, table.hidden, green);
    expect([asksHere(undefined), asksHere(red), asksHere(green)]).toEqual([false, false, true]);
    expect([greenLeft(cut, []), greenLeft(cut, [12]), greenLeft(cutPainted(table, table.hidden, new Map([[0, '4'], [14, '4']])), [])]).toEqual([true, false, false]);
    const r = cutPainted(table, table.hidden, red);
    expect([onRed(r, [35, 12, 20], 0.4), onRed(r, [15, 12, 20], 0.4), onRed(r, [35, 12, 18], 0.4)]).toEqual([true, false, false]);
  });
});

describe('our own support where support is painted', () => {
  const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!;
  const build = (part: typeof table, own: string | null, marks: Map<number, string> | undefined, layoutOnly: boolean) => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], layoutOnly, parts: [{ name: 'table', filament: 1, ...part, ...(own && { own: { own_cradle: own } }), ...(marks && { marks: new Map([['paint_supports', marks]]) }) }] }); if (!r.ok) throw new Error(r.issues[0]!.message); return r; };
  const said = (part: typeof table, own: string, marks?: Map<number, string>) => build(part, own, marks, true).cradles![0]!;
  const make = (part: typeof table, own: string | null, marks?: Map<number, string>) => {
    const r = build(part, own, marks, false), files = unzipSync(r.bytes), text = (end: RegExp): string => Object.keys(files).filter((n) => end.test(n)).map((n) => strFromU8(files[n]!)).join('');
    // Each mesh with its points, moved so that the part begins at 0: the part is the first.
    const meshes = text(/\.model$/).split('<object ').slice(1).map((o) => ({ at: [...o.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].map((m) => m.slice(1).map(Number) as P), marks: [...o.matchAll(/paint_supports="([^"]+)"/g)].map((m) => m[1]!), triangles: o.match(/<triangle /g)?.length ?? 0 })).filter((o) => o.triangles);
    return { meshes, off: text(/model_settings\.config$/).includes('key="enable_support" value="0"') };
  };
  for (const [name, own] of [['the thin ribs', '2'], ['the cradle', '1']] as const) {
    it(`keeps ${name} away from red, and holds the rest`, () => {
      const plain = make(table, own), kept = make(table, own, red), wide = (m: ReturnType<typeof make>): number => { const xs = m.meshes[1]!.at.filter((p) => p[2] > m.meshes[1]!.at.reduce((l, q) => Math.max(l, q[2]), -Infinity) - 1).map((p) => p[0]); return Math.max(...xs) - Math.min(...xs); };
      expect(said(table, own).red).toBeUndefined();
      expect(said(table, own, red)).toMatchObject({ asked: true, red: true });
      expect(kept.meshes.length).toBeGreaterThan(1);
      expect(wide(kept)).toBeLessThan(wide(plain) - 5);
    });
    it(`has nothing of ${name} where all that hangs is red`, () => {
      const none = make(table, own, new Map([[12, '8'], [13, '8']]));
      expect(none.meshes).toHaveLength(1);
      expect(none.meshes[0]!.marks).toEqual(['8', '8']);
    });
    it(`leaves green that ${name} cannot reach to the slicer, and never holds the same place twice`, () => {
      // The narrow side of the plate shows: nothing of ours goes there.
      const seen = { ...table, hidden: Uint8Array.from(table.hidden, (h, t) => (t === 13 ? 0 : h)) }, r = make(seen, own, new Map([[13, '4']]));
      expect(r.off).toBe(false);
      expect(r.meshes[0]!.marks).toContain('4');
    });
  }
  it('is the same as before on a part that is not painted', () => {
    expect(make(table, '2', new Map()).meshes).toEqual(make(table, '2').meshes);
  });
});
