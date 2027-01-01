/** A brim round the small feet of an object only, and none on a wide flat base. */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { brimByFootDefaults as rules, byColourDefaults, smallBrimDefaults } from '@charm-studio/defaults';
import { buildFigureProject, type FigureInput, type FigurePart } from '../src/index';
import { brimPoints } from '../src/brimByFoot';

const filaments = (['Bambu PLA Basic', 'Bambu PETG Basic', 'Bambu ABS'] as const).map((name) => { const f = cat.filaments.find((p) => p.name === name)!; return slotFor(f, f.colours[0]!); });
const FACES = [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
const box = ([x, y, z]: number[], [X, Y, Z]: number[]) => ({ positions: [x!, y!, z!, X!, y!, z!, X!, Y!, z!, x!, Y!, z!, x!, y!, Z!, X!, y!, Z!, X!, Y!, Z!, x!, Y!, Z!], indices: FACES });
const many = (list: { positions: number[]; indices: number[] }[]) => ({ positions: list.flatMap((m) => m.positions), indices: list.flatMap((m, k) => m.indices.map((i) => i + 8 * k)) });
/** Four walls round a square hole, `out` wide outside. */
const frame = (out: number, wall: number, high: number) => many([box([0, 0, 0], [out, wall, high]), box([0, out - wall, 0], [out, out, high]), box([0, 0, 0], [wall, out, high]), box([out - wall, 0, 0], [out, out, high])]);
const part = (name: string, size: number[], more: Partial<FigurePart> = {}): FigurePart => { const m = box([0, 0, 0], size); return { name, filament: 1, positions: Float64Array.from(m.positions), indices: Uint32Array.from(m.indices), ...more }; };
const make = (parts: FigurePart[], more: Partial<FigureInput> = {}) => { const r = buildFigureProject({ title: 'Figure', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts, byColour: true, ...more }); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; ')); return r; };
/** The brim of each object of the file, and the points of the first one, from its middle. */
const read = (r: ReturnType<typeof make>) => {
  const z = unzipSync(r.bytes), ears = z['Metadata/brim_ear_points.txt'];
  return { brims: strFromU8(z['Metadata/model_settings.config']!).split('<object ').slice(1).map((o) => /key="brim_type" value="([^"]*)"/.exec(o.split('<part ')[0]!)?.[1]), points: ears ? strFromU8(ears).split('\n')[1]!.split('|')[1]!.trim().split(' ').map(Number) : [] };
};
/** How far a place is from a square foot of this size at 0, 0: below 0 inside. */
const fromSquare = (x: number, y: number, size: number): number => { const dx = Math.max(-x, x - size), dy = Math.max(-y, y - size); return dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy); };

describe('the patches of a brim', () => {
  it('close up to a brim of that width round the foot, and reach under its edge all round', () => {
    for (const mm of [2, 4, 6]) {
      const points = brimPoints([box([0, 0, 0], [10, 10, 20])], mm, rules), covered = (x: number, y: number): boolean => points.some(([a, b, , r]) => Math.hypot(a - x, b - y) <= r);
      for (const [x, y] of points) expect(fromSquare(x, y, 10)).toBeGreaterThan(0);
      // Just inside the edge and nearly as far out as asked, along a side and round a corner.
      for (let k = 0; k <= 40; k++) { const t = k / 4; expect(covered(t, 0.05), `${mm} at ${t}`).toBe(true); expect(covered(t, -mm + 0.3), `${mm} at ${t}`).toBe(true); }
      expect(covered(-0.65 * mm, -0.65 * mm)).toBe(true);
      for (const [x, y, , r] of points) expect(fromSquare(x, y, 10) + r).toBeLessThan(mm + 0.3);
    }
  });
  it('do not reach through a wall: outside only, or in the hole only', () => {
    const wall = [frame(20, 1, 20)], outer = brimPoints(wall, 6, rules), inner = brimPoints(wall, 6, rules, 'inside');
    expect(outer.length).toBeGreaterThan(20);
    for (const [x, y, , r] of outer) expect(r - fromSquare(x, y, 20)).toBeLessThan(1);
    expect(inner.length).toBeGreaterThan(20);
    for (const [x, y, , r] of inner) expect(r + fromSquare(x, y, 20)).toBeLessThan(0);
  });
  it('fill a hole that is narrower than the brim', () => {
    const inner = brimPoints([frame(8, 1, 20)], 6, rules, 'inside');
    for (const [x, y] of [[4, 4], [1.2, 4], [4, 6.8]]) expect(inner.some(([a, b, , r]) => Math.hypot(a - x!, b - y!) <= r)).toBe(true);
  });
  it('are none for nothing', () => { expect(brimPoints([], 5, rules)).toEqual([]); expect(brimPoints([box([0, 0, 0], [5, 5, 5])], 0, rules)).toEqual([]); });
});

describe('a wide base and small parts of its color', () => {
  const skirt = part('Skirt', [60, 60, 100]), hand = part('Hand', [5, 5, 14]);
  it('are one object, and only the small foot gets a brim', () => {
    const { brims, points } = read(make([skirt, hand]));
    expect(brims).toEqual(['brim_ears']);
    // Five numbers to a point; all of them round the hand: within its size and brim of one another.
    const xs = points.filter((_, k) => k % 5 === 0), ys = points.filter((_, k) => k % 5 === 1);
    for (const v of [xs, ys]) expect(Math.max(...v) - Math.min(...v)).toBeLessThan(5 + smallBrimDefaults.mostMm);
  });
  it('lie so far apart that the brim of one does not touch the other', () => {
    const { places } = make([skirt, { ...hand, own: { brim_type: 'outer_only', brim_width: '8' } }], { layoutOnly: true }), [a, b] = places!, apart = Math.max(b!.by[0] - a!.by[0] - 60, b!.by[1] - a!.by[1] - 60, a!.by[0] - b!.by[0] - 5, a!.by[1] - b!.by[1] - 5);
    expect(apart).toBeGreaterThanOrEqual(8 + byColourDefaults.clearMm - 1e-6);
  });
  it('weighs as much as the ring round that foot alone', () => {
    const grams = (parts: FigurePart[]): number => make(parts, { estimate: true }).estimate!.reduce((n, p) => n + p.grams, 0), none = { ...hand, own: { brim_type: 'no_brim' } }, ring = { ...hand, own: { brim_type: 'outer_only', brim_width: '6' } }, alone = grams([ring]) - grams([none]), beside = grams([skirt, ring]) - grams([skirt, none]);
    expect(alone).toBeGreaterThan(0.02);
    expect(Math.abs(beside - alone)).toBeLessThan(0.15 * alone);
  });
  it('the wide one alone is written with none, by color or not', () => {
    for (const byColour of [true, false]) expect(read(make([skirt], { byColour })).brims).toEqual(['no_brim']);
  });
  it('what was chosen by hand wins', () => {
    const ring = { brim_type: 'outer_only', brim_width: '5' };
    expect(read(make([{ ...skirt, own: ring }])).brims).toEqual(['outer_only']);
    expect(read(make([{ ...skirt, own: { brim_type: 'auto_brim' } }])).brims).toEqual(['auto_brim']);
    expect(read(make([skirt], { own: { brim_type: 'auto_brim' } })).brims).toEqual([undefined]);
    expect(read(make([skirt, { ...hand, own: { brim_type: 'no_brim' } }])).brims).toEqual(['no_brim']);
  });
  it('of a material that curls up keeps the ring round the whole object, as before, unless "none" was chosen for the wide one', () => {
    for (const filament of [2, 3]) {
      const wide = { ...skirt, filament }, small = { ...hand, filament };
      expect(read(make([wide, small])).brims).toEqual(['outer_only']);
      expect(read(make([{ ...wide, own: { brim_type: 'no_brim' } }, small])).brims).toEqual(['brim_ears']);
    }
  });
  it('leaves it to Bambu Studio where its support comes, where a part is tall on little, and for filament that curls up more', () => {
    const table = many([box([0, 0, 0], [40, 40, 10]), box([0, 0, 10], [70, 40, 20])]), hangs: FigurePart = { ...skirt, positions: Float64Array.from(table.positions), indices: Uint32Array.from(table.indices) };
    expect(read(make([hangs], { byColour: false })).brims).toEqual([undefined]);
    expect(read(make([{ ...hangs, support: false }], { byColour: false })).brims).toEqual(['no_brim']);
    expect(read(make([part('Post', [20, 20, 90])], { byColour: false })).brims).not.toEqual(['no_brim']);
    expect(read(make([{ ...skirt, filament: 2 }], { byColour: false })).brims).toEqual([undefined]);
  });
});
