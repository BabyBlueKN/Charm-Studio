/** Small parts offered in one colour (CX-84): a cream ball beside a large purple one, painted here by the triangle. */
import { splitterDefaults } from '@charm-studio/defaults';
import { describe, expect, it } from 'vitest';
import { connect, findOneColour, groovesOf, healPaint, type HealSizes, type OneColour, type TriMesh, type Vec3 } from '../src/index';
import { sphere } from './shapes';

type Rgb = readonly [number, number, number];
const D = splitterDefaults, SIZES: HealSizes = { ...D.heal, lines: D.colourLines, picture: D.alongPicture, mostColours: D.filaments.most }, S = 6, AT: Vec3 = [40, 0, 0];
const CREAM: Rgb = [248, 214, 196], PURPLE: Rgb = [184, 141, 217], RED: Rgb = [235, 60, 70], GOLD: Rgb = [240, 190, 60], PALE: Rgb = [252, 226, 160], BLACK: Rgb = [13, 13, 13], WHITE: Rgb = [250, 250, 250], BLUSH: Rgb = [240, 140, 140];
const join = (a: TriMesh, b: TriMesh): TriMesh => ({ positions: Float32Array.from([...a.positions, ...b.positions]), indices: Uint32Array.from([...a.indices, ...[...b.indices].map((v) => v + a.positions.length / 3)]) });
/** How far on the small ball from a direction, mm. */
const from = (c: Vec3, way: Vec3): number => S * Math.acos(Math.max(-1, Math.min(1, (c[0] * way[0] + c[1] * way[1] + c[2] * way[2]) / (Math.hypot(...c) * Math.hypot(...way)))));
const mix = (a: Rgb, b: Rgb, w: number): Rgb => { const u = Math.max(0, Math.min(1, w)); return [0, 1, 2].map((k) => a[k]! + u * (b[k]! - a[k]!)) as unknown as Rgb; };
const TOE: Vec3 = [0.3, -1, 0.2], TOP: Vec3 = [0, 0.4, 1];
/** A patch that fades out over so many mm. */
const patch = (way: Vec3, mm: number, rgb: Rgb, fades: number, base: Rgb = CREAM) => (c: Vec3): Rgb => mix(rgb, base, (from(c, way) - mm + fades / 2) / fades);

function offered(on: (c: Vec3) => Rgb, shape: (c: Vec3) => number = () => 1): { found: OneColour[]; near: (t: number) => Vec3 | null } {
  const small = sphere(S, 60), p = small.positions;
  for (let v = 0; v < p.length; v += 3) { const s = shape([p[v]!, p[v + 1]!, p[v + 2]!]); for (let k = 0; k < 3; k++) p[v + k] = AT[k]! + s * p[v + k]!; }
  const mesh = connect(join(sphere(20, 60), small)), n = mesh.source.length, rgb = new Uint8Array(3 * n);
  const near = (t: number): Vec3 | null => { const c = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, j) => s + mesh.positions[3 * mesh.indices[3 * t + j]! + k]!, 0) / 3 - AT[k]!) as Vec3; return Math.hypot(...c) < 2 * S ? c : null; };
  for (let t = 0; t < n; t++) { const c = near(t); rgb.set((c ? on(c) : PURPLE).map(Math.round), 3 * t); }
  const paint = healPaint({ positions: mesh.positions, indices: mesh.indices }, { rgb, mixed: null }, SIZES);
  return { found: findOneColour(mesh, paint, groovesOf(mesh, D.faults), D.oneColour), near };
}

describe('small parts offered in one colour', () => {
  it('offers a part with a patch that fades out, all of it and nothing beside it', () => {
    const { found, near } = offered(patch(TOE, 3, PURPLE, 1.5)), f = found[0]!;
    expect(found).toHaveLength(1);
    expect(f.triangles.every((t) => near(t))).toBe(true);
    expect(f.partMm2 / (4 * Math.PI * S * S)).toBeGreaterThan(0.97);
    expect(new Set(f.triangles).size).toBe(f.triangles.length);
    expect(Math.hypot(...f.to.map((v, k) => v - CREAM[k]!))).toBeLessThan(12);
    expect(f.patches.every((t) => from(near(t)!, TOE) < 4)).toBe(true);
    // Seen from the side of the patch.
    expect(f.way[0] * TOE[0] + f.way[1] * TOE[1] + f.way[2] * TOE[2]).toBeGreaterThan(0.5);
  });
  it('leaves no crumb of another colour in the patch, and takes no dot along that lies beside it', () => {
    const DOT: Vec3 = [-0.6, -1, 0.9], SPECK: Vec3 = [-1, -0.3, -0.2], { found, near } = offered((c) => (from(c, TOE) < 0.45 ? GOLD : from(c, DOT) < 0.6 ? BLACK : from(c, SPECK) < 0.6 ? PURPLE : patch(TOE, 3, PURPLE, 1.5)(c))), f = found[0]!, dots = f.triangles.filter((t) => from(near(t)!, DOT) < 0.4);
    expect(found).toHaveLength(1);
    expect(f.triangles.some((t) => from(near(t)!, TOE) < 0.35)).toBe(true);
    // A speck of the same purple goes as well.
    expect(f.triangles.some((t) => from(near(t)!, SPECK) < 0.35)).toBe(true);
    expect(dots).toEqual([]);
  });
  it('takes a second patch along whose edge was made cleaner before, and not a sole', () => {
    const { found, near } = offered((c) => (c[2] < -4 ? RED : from(c, TOP) < 3 ? patch(TOP, 1.8, PURPLE, 0.8)(c) : patch([0, -1, 0.4], 2.4, PURPLE, 1.6)(c))), f = found[0]!;
    expect(found).toHaveLength(1);
    expect(f.triangles.some((t) => near(t)![2] < -4.2)).toBe(false);
  });
  it.each([
    ['a dot with a sharp edge', (c: Vec3) => (from(c, TOE) < 2.5 ? PURPLE : CREAM)],
    ['a part of one colour', () => CREAM],
    ['a highlight on gold', patch(TOE, 3, PALE, 1.5, GOLD)],
    ['a shadow on gold', patch(TOE, 3, [120, 95, 30], 1.5, GOLD)],
    ['a part that is half one and half the other', (c: Vec3) => mix(PURPLE, CREAM, (c[2] + 0.75) / 1.5)],
    ['the blush of a face', (c: Vec3) => { const eye = Math.min(from(c, [0.45, -1, 0.35]), from(c, [-0.45, -1, 0.35])); return eye < 0.9 ? BLACK : eye < 1.7 ? WHITE : patch([0.9, -1, -0.5], 1.6, BLUSH, 1.5)(c); }],
  ] as [string, (c: Vec3) => Rgb][])('leaves %s', (_, on) => { expect(offered(on).found).toEqual([]); });
  it('leaves a patch whose edge lies in a groove', () => {
    const on = patch(TOE, 3, PURPLE, 1);
    expect(offered(on).found).toHaveLength(1);
    expect(offered(on, (c) => 1 - 0.07 * Math.exp(-(((from(c, TOE) - 3) / 0.45) ** 2))).found).toEqual([]);
  });
});
