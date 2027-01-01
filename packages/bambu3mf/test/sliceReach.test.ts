import { describe, expect, it } from 'vitest';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { buildFigureProject, type FigureInput, type FigurePart } from '../src';
import { lowestFirst } from '../src/turns';
import { autoBrim, hangPoints, hullRound, marginsAt, onPlate } from '../src/sliceReach';

type Box = [x: number, y: number, z: number, w: number, d: number, h: number];
/** Blocks that stand inside one another a little, each a closed shape: x and y are the middle. */
const blocks = (...list: Box[]) => {
  const positions: number[] = [], indices: number[] = [];
  for (const [x, y, z, w, d, h] of list) {
    const n = positions.length / 3;
    for (const q of [z, z + h]) for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) positions.push(x + (sx! * w) / 2, y + (sy! * d) / 2, q);
    for (const t of [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]]) indices.push(...t.map((v) => v + n));
  }
  return { positions, indices };
};
const post = (w: number, d: number, h: number) => blocks([0, 0, 0, w, d, h]);
const pla = bambuCatalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = pla.colours.slice(0, 2).map((c) => slotFor(pla, c));
const part = (name: string, filament: number, mesh: ReturnType<typeof blocks>, own?: FigurePart['own']): FigurePart => ({ name, filament, ...mesh, ...(own && { own }) });
const look = (printerId: string, parts: FigurePart[], more: Partial<FigureInput> = {}) => {
  const r = buildFigureProject({ title: 'room', catalog: bambuCatalog, presets: bambuPresets, printerId, filaments, parts, byColour: true, layoutOnly: true, strategy: 'figure-balanced', ...more });
  if (!r.ok) throw new Error(r.issues[0]!.message);
  return r;
};
/** The room between the parts themselves, when the two stand side by side or one behind the other. */
const between = (r: ReturnType<typeof look>, parts: FigurePart[]): number => {
  expect(r.plates).toHaveLength(1);
  const [a, b] = r.places!.map((p, i) => {
    const turn = ((p.spin ?? 0) * Math.PI) / 180, xy = parts[i]!.positions as number[], us: number[] = [], vs: number[] = [];
    for (let k = 0; k < xy.length; k += 3) { us.push(xy[k]! * Math.cos(turn) - xy[k + 1]! * Math.sin(turn)); vs.push(xy[k]! * Math.sin(turn) + xy[k + 1]! * Math.cos(turn)); }
    const wide = Math.max(...us) - Math.min(...us), deep = Math.max(...vs) - Math.min(...vs), [x, y] = p.mid!;
    return { x0: x - wide / 2, x1: x + wide / 2, y0: y - deep / 2, y1: y + deep / 2 };
  });
  return Math.max(a!.x0 - b!.x1, b!.x0 - a!.x1, a!.y0 - b!.y1, b!.y0 - a!.y1);
};
const AROUND: [string, number][] = [['N2S', 74], ['N6', 61]];

describe('the brim that the slicer gives by itself', () => {
  // Measured in Bambu Studio 02.09.02.65, from the outer wall, whose own line is 0.2 mm inside the part.
  it.each([
    ['6 x 6 x 100', post(6, 6, 100), 5.57], ['10 x 10 x 60', post(10, 10, 60), 6.48], ['10 x 10 x 100', post(10, 10, 100), 9.22], ['15 x 15 x 150', post(15, 15, 150), 11.97],
    ['40 x 3 x 60', post(40, 3, 60), 17.45], ['8 x 4 x 60', post(8, 4, 60), 7.4], ['14 x 7 x 101', post(14, 7, 101), 13.79],
  ])('is at least as wide as round a part of %s, and not much wider', (_, mesh, sliced) => {
    const { mm } = autoBrim(mesh, 300);
    expect(mm).toBeGreaterThanOrEqual(sliced);
    // Turned on its plate a square part is half as wide again, and its brim with it.
    expect(mm).toBeLessThan(sliced * 1.6);
  });
  it.each([['20 x 20 x 100', post(20, 20, 100)], ['60 x 40 x 120', post(60, 40, 120)]])('is none for a part of %s, as sliced', (_, mesh) => expect(autoBrim(mesh, 300).mm).toBe(0));
  it('is as wide however the part is turned', () => {
    const at = (deg: number) => { const m = post(12, 3, 60), a = (deg * Math.PI) / 180; return { ...m, positions: m.positions.map((v, k) => (k % 3 === 2 ? v : k % 3 ? m.positions[k - 1]! * Math.sin(a) + v * Math.cos(a) : v * Math.cos(a) - m.positions[k + 1]! * Math.sin(a))) }; };
    expect(autoBrim(at(35), 300).mm).toBeCloseTo(autoBrim(at(0), 300).mm, 0);
  });
  it.each(AROUND)('counts in the room between two objects on the %s', (printer, around) => {
    const auto = { brim_type: 'auto_brim' }, parts = [part('a', 1, post(6, 6, 100), auto), part('b', 2, post(6, 6, 101), auto)];
    // Sliced it goes 5.37 mm beyond each of them.
    expect(between(look(printer, parts), parts)).toBeGreaterThanOrEqual(around + 2 * 5.37 - 1e-6);
  });
  it.each(AROUND)('is left out of the room on the %s where a part gets none', (printer, around) => {
    const parts = [part('a', 1, post(6, 6, 100), { brim_type: 'no_brim' }), part('b', 2, post(6, 6, 101), { brim_type: 'no_brim' })];
    expect(between(look(printer, parts), parts)).toBeCloseTo(around, 3);
  });
});

describe('the support that the slicer makes by itself', () => {
  const table = blocks([0, 0, 0, 14, 14, 18.5], [0, 0, 18, 40, 40, 6]), on = (type: string): Partial<FigureInput> => ({ own: { support_type: type, brim_type: 'no_brim' } });
  it('comes below what hangs, and not below what stands on the plate', () => {
    expect(hangPoints(post(20, 20, 30), 30)).toEqual([]);
    expect(Math.max(...hangPoints(table, 30).filter((_, k) => k % 3 === 0))).toBe(20);
    expect(hangPoints(table, 30, () => 2)).toEqual([]);
    expect(hangPoints(table, 30, () => 0, true)).toEqual([]);
  });
  // Sliced, normal support goes 2.4 to 4.7 mm beyond a part, and a tree up to 9.4 mm in its first layer, more below something high.
  it.each(AROUND.flatMap(([p, a]) => [[p, a, 'normal(auto)', 4.7] as const, [p, a, 'tree(auto)', 9.4] as const]))('counts in the room on the %s (%d mm) with %s', (printer, around, type, beyond) => {
    const parts = [part('a', 1, table), part('b', 2, table)];
    expect(between(look(printer, parts, on(type)), parts)).toBeGreaterThanOrEqual(around + 2 * beyond - 1e-6);
  });
  it('takes no room from parts that need none, and from those of one color', () => {
    const parts = [part('a', 1, post(30, 30, 20)), part('b', 2, post(30, 30, 21))], same = [part('a', 1, table), part('b', 1, table)];
    expect(between(look('N2S', parts, on('tree(auto)')), parts)).toBeCloseTo(74, 3);
    expect(between(look('N2S', same, on('tree(auto)')), same)).toBeCloseTo(6, 3);
  });
  it('does not make a large part too large for the plate', () => {
    expect(look('N2S', [part('a', 1, blocks([0, 0, 0, 20, 20, 18.5], [0, 0, 18, 245, 245, 6])), part('b', 2, post(10, 10, 10))], on('tree(auto)')).plates).toHaveLength(2);
  });
  it('counts for painted parts that go one after another too', () => {
    const paint = Array.from({ length: table.indices.length / 3 }, (_, t) => (t < 12 ? 1 : 2)), parts = [1, 2].map((f) => ({ ...part(`p${f}`, f, table), paint }));
    const r = look('N2S', parts, { ...on('normal(auto)'), byColour: false, inTurn: true }), [a, b] = r.objects!;
    expect(r.plates).toHaveLength(1);
    expect(Math.max(a!.x0 - b!.x1, b!.x0 - a!.x1, a!.y0 - b!.y1, b!.y0 - a!.y1)).toBeGreaterThanOrEqual(74 - 1e-6);
    expect(a!.x1 - a!.x0).toBeGreaterThanOrEqual(40 + 2 * 4.7);
  });
});

it('keeps an object below the bar with the layers that are really printed', () => {
  // 24.99 mm came out 25.024 mm high on the A1, whose bar is at 25: they may not stand beside each other along it.
  const parts = [part('a', 1, post(20, 125, 24.99)), part('b', 2, post(20, 125, 26))], r = look('N2S', parts), [a, b] = r.objects!;
  expect(r.clashes ?? []).toEqual([]);
  expect(a!.high).toBeGreaterThanOrEqual(25.024);
  expect(r.plates.length > 1 || a!.y1 + 74 <= b!.y0 + 1e-6 || b!.y1 + 74 <= a!.y0 + 1e-6).toBe(true);
});

it('measures how far something goes beyond a part, turned, and clips it to the plate', () => {
  const square = [-5, -5, 5, -5, 5, 5, -5, 5], outer = hullRound([0, 0, 10, 20, 0, 1]);
  expect(marginsAt(square, outer, 0)).toMatchObject({ left: expect.closeTo(5), right: expect.closeTo(16), front: expect.closeTo(5), back: expect.closeTo(5) });
  expect(marginsAt(square, outer, 90)).toMatchObject({ back: expect.closeTo(16), left: expect.closeTo(5) });
  expect(marginsAt(square, undefined, 0)).toEqual({ left: 0, front: 0, right: 0, back: 0 });
  expect(onPlate(10, 30, 200, 250)).toEqual([10, 30]);
  expect(onPlate(10, 30, 230, 250)).toEqual([5, 15]);
  expect(onPlate(10, 30, 260, 250)).toEqual([0, 0]);
});

describe('as few plates and changes as can be', () => {
  const bare = { own: { brim_type: 'no_brim' } } as const;
  it('puts two parts corner to corner where neither beside nor behind each other is room', () => {
    // 91 mm each: 63 mm apart along both sides of the plate of the A1, and 89 from corner to corner.
    const parts = [part('a', 1, post(91, 91, 4)), part('b', 2, post(91, 91, 6))], r = look('N2S', parts, bare), [a, b] = r.objects!;
    expect(r.plates).toHaveLength(1);
    expect(Math.hypot(Math.max(a!.x0 - b!.x1, b!.x0 - a!.x1), Math.max(a!.y0 - b!.y1, b!.y0 - a!.y1))).toBeGreaterThanOrEqual(74 - 1e-6);
    for (const o of [a!, b!]) for (const v of [o.x0, o.y0, o.x1, o.y1]) expect(Math.abs(v)).toBeLessThanOrEqual(128);
  });
  it('takes two plates where the corners are too close, or where the bar would hit one of them', () => {
    expect(look('N2S', [part('a', 1, post(105, 105, 4)), part('b', 2, post(105, 105, 6))], bare).plates).toHaveLength(2);
    expect(look('N2S', [part('a', 1, post(91, 91, 30)), part('b', 2, post(91, 91, 32))], bare).plates).toHaveLength(2);
  });
  it('takes them corner to corner as they were put by hand too', () => {
    const put = (x: number, more = {}): Partial<FigurePart> => ({ stay: { plate: 0, at: { x, y: x, spin: 0 }, ...more } }), near = (x: number) => look('N2S', [{ ...part('a', 1, post(91, 91, 4)), ...put(-x) }, { ...part('b', 2, post(91, 91, 6)), ...put(x) }], bare);
    expect(near(77).clashes ?? []).toEqual([]);
    expect(near(70).clashes).toMatchObject([{ why: 'close' }]);
  });
  it('prints what is equally high filament by filament', () => {
    // The first one is an object by itself, as its support was chosen by hand.
    const r = look('N2S', [part('a', 1, post(20, 20, 5), { support_type: 'normal(auto)' }), part('b', 2, post(20, 20, 5)), part('c', 1, post(20, 20, 5))]), order = r.objects!.map((o) => (o.parts[0] === 1 ? 2 : 1));
    expect(r.objects).toHaveLength(3);
    expect(order.filter((f, k) => k && f !== order[k - 1])).toHaveLength(1);
  });
  it('turns a long part more finely where it fits between two steps only', () => {
    const r = look('N6', [part('a', 1, post(325, 8, 4)), part('b', 2, post(20, 20, 5))]), spin = r.places![0]!.spin!;
    expect(r.plates).toHaveLength(2);
    expect(spin % 90).toBeGreaterThan(45);
    expect(spin % 90).toBeLessThan(50);
    expect(() => look('N6', [part('a', 1, post(400, 8, 4)), part('b', 2, post(20, 20, 5))])).toThrow('does not fit');
  });
});
it.each([
  ['the last filament goes on', [[5, 1], [5, 2], [5, 1]], [1, 1, 2]], ['the one that comes next is last', [[5, 2], [5, 1], [9, 2]], [1, 2, 2]], ['the one in use is first', [[4, 2], [5, 1], [5, 2], [5, 3]], [2, 2, 1, 3]],
  ['the lowest is first all the same', [[9, 1], [5, 2], [7, 1], [6, 2]], [2, 2, 1, 1]],
] as [string, [number, number][], number[]][])('orders equal heights so that %s', (_, list, filaments) => expect(lowestFirst(list, ([high, filament]) => ({ high, filament })).map(([, f]) => f)).toEqual(filaments));

// Two round tables 24 mm high, 40 wide on a foot of 14, with plain support: what Bambu Studio said of the same two.
it.each([['N2S', 59.3, 22.8], ['N6', 63.2, 22.5]])('reckons plain support on the %s as the slicer does', (printerId, minutes, grams) => {
  const round = (...rings: [r: number, z: number][]) => {
    const n = 48, positions = rings.flatMap(([r, z]) => Array.from({ length: n }, (_, k) => [r * Math.cos((2 * Math.PI * k) / n), r * Math.sin((2 * Math.PI * k) / n), z]).flat()), low = rings.length * n, indices: number[] = [];
    positions.push(0, 0, rings[0]![1], 0, 0, rings.at(-1)![1]);
    for (let k = 0; k < n; k++) { const m = (k + 1) % n; indices.push(low, m, k, low + 1, low - n + k, low - n + m); for (let q = 0; q < rings.length - 1; q++) indices.push(q * n + k, q * n + m, q * n + n + m, q * n + k, q * n + n + m, q * n + n + k); }
    return { positions, indices };
  };
  const table = round([7, 0], [7, 18], [20, 18], [20, 24]);
  const r = buildFigureProject({ title: 'tables', catalog: bambuCatalog, presets: bambuPresets, printerId, filaments, parts: [part('a', 1, table), part('b', 2, table)], byColour: true, layoutOnly: true, estimate: true, strategy: 'figure-balanced', own: { support_type: 'normal(auto)', brim_type: 'no_brim' } });
  if (!r.ok) throw new Error(r.issues[0]!.message);
  expect(r.estimate).toHaveLength(1);
  expect(Math.abs(r.estimate![0]!.seconds / 60 / minutes - 1)).toBeLessThan(0.1);
  expect(Math.abs(r.estimate![0]!.grams / grams - 1)).toBeLessThan(0.1);
});

describe('the grams of support under a ledge', () => {
  /** A wall 3 mm thick with a ledge 2 mm thick on top: `out` mm wide, `wide` mm long. `rough`: its underside is uneven by up to so much, in squares of 0.25 mm, like the face of a cut. */
  const ledge = (out: number, wide: number, high: number, rough = 0) => {
    const ring = [[0, 0], [3, 0], [3, high], [3 + out, high], [3 + out, high + 2], [0, high + 2]], positions = [0, wide].flatMap((y) => ring.flatMap(([x, z]) => [x!, y, z!])), indices: number[] = [];
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 5], [2, 3, 4], [2, 4, 5]]) indices.push(a!, b!, c!, a! + 6, c! + 6, b! + 6);
    for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; if (i !== 2 || !rough) indices.push(i, i + 6, j + 6, i, j + 6, j); }
    if (rough) {
      const n = out * 4, m = wide * 4, from = positions.length / 3, at = (i: number, j: number) => from + i * (m + 1) + j;
      // Always the same uneven heights.
      for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) positions.push(3 + i / 4, j / 4, high + (i % n && j % m ? rough * ((Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1) : 0));
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) indices.push(at(i, j), at(i + 1, j + 1), at(i + 1, j), at(i, j), at(i, j + 1), at(i + 1, j + 1));
    }
    return { positions, indices };
  };
  const supportOf = (mesh: ReturnType<typeof ledge>, type: string, own: FigurePart['own'] = {}): number => {
    const grams = [true, false].map((held) => look('N2S', [{ ...part('a', 1, mesh), ...(!held && { support: false as const }) }], { byColour: false, estimate: true, own: { support_type: type, ...own } }).estimate![0]!.grams);
    return grams[0]! - grams[1]!;
  };
  // What Bambu Studio 02.09.02.65 laid under each, mm3. `even`: layers of 0.2 mm; without, they follow the shape and trees have thick layers of their own, which merge less.
  const even = { layer_height: '0.2' };
  it.each([
    ['plain, wide', 40, 40, 30, 'normal(auto)', even, 7570], ['plain, thin', 30, 3, 25, 'normal(auto)', even, 976], ['plain, narrow', 4, 30, 30, 'normal(auto)', even, 1337],
    ['trees, wide and low', 40, 40, 10, 'tree(auto)', even, 2850], ['trees, thin', 30, 3, 25, 'tree(auto)', even, 416],
    ['trees with layers that follow the shape, wide', 40, 40, 30, 'tree(auto)', {}, 6860], ['the same, smaller', 20, 20, 30, 'tree(auto)', {}, 2144],
  ] as const)('is near what was sliced: %s', (_, out, wide, high, type, own, mm3) => {
    expect(Math.abs(supportOf(ledge(out, wide, high), type, own) / ((mm3 * 1.26) / 1000) - 1)).toBeLessThan(0.2);
  });
  it('does not take the pores of a rough underside for its rim', () => {
    const smooth = supportOf(ledge(12, 12, 20), 'tree(auto)'), rough = supportOf(ledge(12, 12, 20, 0.08), 'tree(auto)');
    expect(rough / smooth).toBeGreaterThan(0.6);
    expect(rough / smooth).toBeLessThan(1.3);
  });
});
