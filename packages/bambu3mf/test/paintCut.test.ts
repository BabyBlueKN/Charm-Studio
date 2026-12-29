import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { paintDab, paintPieces } from '@charm-studio/io';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { cradleDefaults, fanDefaults, stayDefaults, supportPaintDefaults } from '@charm-studio/defaults';
import { buildFigureProject } from '../src';
import { fanFor } from '../src/fan';
import { leanRibFor } from '../src/leanRib';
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

const G = { leftMm2: cradleDefaults.leftMm2, leftShare: cradleDefaults.greenShare, onPlateMm: supportPaintDefaults.onPlateMm };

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
    expect([greenLeft(cut, [], G), greenLeft(cut, [12], G), greenLeft(cutPainted(table, table.hidden, new Map([[0, '4'], [14, '4']])), [], G)]).toEqual([true, false, false]);
    const r = cutPainted(table, table.hidden, red);
    expect([onRed(r, [35, 12, 20], 0.4), onRed(r, [15, 12, 20], 0.4), onRed(r, [35, 12, 18], 0.4)]).toEqual([true, false, false]);
  });
  it('leaves a sliver of green that ours does not reach, but not a small green spot', () => {
    const cut = cutPainted(table, table.hidden, dabbed(table, [12, 13], [25, 12, 20], 7, 1)), green = [...cut.state.keys()].filter((q) => cut.state[q] === 1), small = green.reduce((a, b) => (mm2Of(cut.mesh, b) < mm2Of(cut.mesh, a) ? b : a));
    expect([greenLeft(cut, green, G), greenLeft(cut, green.filter((q) => q !== small), G), greenLeft(cut, [], G)]).toEqual([false, false, true]);
    // Smaller than what is left without a word elsewhere: about 3 mm².
    expect(greenLeft(cutPainted(table, table.hidden, dabbed(table, [12, 13], [25, 12, 20], 2, 1)), [], G)).toBe(true);
  });
});

describe('the thin ribs below red spots', () => {
  /** A slab of 50 by 26 mm on a leg, with a wavy underside. */
  const under = (x: number, y: number): number => 15 + 2 * Math.sin(x / 5) + 1.5 * Math.cos(y / 4);
  const slab = ((): typeof table => {
    const nx = 25, ny = 13, w = nx + 1, leg = boxes([[0, 0, 0], [10, 26, 20]]), at: number[] = [], t: number[] = [];
    for (const top of [false, true]) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) at.push(2 * i, 2 * j, top ? 24 : under(2 * i, 2 * j));
    const n = w * (ny + 1), quad = (a: number, b: number, c: number, d: number): void => { t.push(a, b, c, a, c, d); };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * w + i; quad(a, a + w, a + w + 1, a + 1); }
    const bottom = t.length / 3;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = n + j * w + i; quad(a, a + 1, a + w + 1, a + w); }
    for (let i = 0; i < nx; i++) { quad(i, i + 1, n + i + 1, n + i); const b = ny * w + i; quad(b + 1, b, n + b, n + b + 1); }
    for (let j = 0; j < ny; j++) { const a = j * w, b = a + nx; quad(a + w, a, n + a, n + a + w); quad(b, b + w, n + b + w, n + b); }
    const o = at.length / 3;
    return { positions: Float64Array.from([...at, ...leg.positions]), indices: [...t, ...leg.indices.map((i) => i + o)], hidden: Uint8Array.from([...t.filter((_, k) => k % 3 === 0).map((_, q) => Number(q < bottom)), ...leg.hidden]) };
  })();
  type Spot = readonly [x: number, y: number, r: number];
  const painted = (spots: readonly Spot[]): ReturnType<typeof cutPainted> => {
    const marks = new Map<number, string>();
    for (const [x, y, r] of spots) for (let q = 0; q < slab.hidden.length; q++) if (slab.hidden[q]) { const m = paintDab(marks.get(q), cornersOf(slab, q), [x, y, under(x, y)], r, 2, 0.5); if (m) marks.set(q, m); }
    return cutPainted(slab, slab.hidden, marks);
  };
  /** How near a wall comes below the red, half a millimetre inside of it. */
  const near = (spots: readonly Spot[], p: ArrayLike<number> = []): number => {
    let least = Infinity;
    for (let i = 0; i < p.length; i += 3) if (spots.some(([x, y, r]) => Math.hypot(p[i]! - x, p[i + 1]! - y) < r - 0.5)) least = Math.min(least, under(p[i]!, p[i + 1]!) - p[i + 2]!);
    return least;
  };
  const isRed = (cut: ReturnType<typeof cutPainted>) => (q: number): boolean => cut.state[q] === 2, clear = fanDefaults.redMm - 0.2;
  const places: Spot[][] = [[[25.5, 13, 4.1], [29.8, 12.3, 5.5], [21.5, 9.3, 2.3]], [[33.4, 18.7, 7], [20.5, 15.5, 7.5], [16.4, 16.3, 2.9]], [[32.6, 5.7, 7.8], [16.7, 18.3, 2.5]], [[23.3, 7.3, 5.4], [22.3, 18.1, 6.6]], [[31.8, 5.8, 3.8], [18, 11.4, 4.4], [34.9, 15.3, 2.3]]];
  it('stay well below it where they hold up what hangs', () => {
    for (const spots of places.slice(1, 3)) {
      const cut = painted(spots), made = (red?: (q: number) => boolean) => fanFor(cut.mesh, cut.hidden, { points: 0, pullDeg: 90 }, fanDefaults, red)!, now = made(isRed(cut));
      // What was wrong: between two spots only the shape was looked at.
      expect(near(spots, made().mesh.positions)).toBeLessThan(0.3);
      expect(near(spots, now.mesh.positions)).toBeGreaterThan(clear);
      expect(now.heldMm2).toBeGreaterThan(0.9 * now.hangMm2);
    }
  });
  it('stay well below it where one stands against tipping', () => {
    for (const spots of places) {
      const cut = painted(spots);
      expect(near(spots, leanRibFor(slab, fanDefaults, stayDefaults)!.mesh.positions)).toBeLessThan(1);
      expect(near(spots, leanRibFor(cut.mesh, fanDefaults, stayDefaults, isRed(cut))!.mesh.positions)).toBeGreaterThan(clear);
    }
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
