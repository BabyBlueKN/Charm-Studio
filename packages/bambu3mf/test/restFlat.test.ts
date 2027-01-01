/** A part on a flat cut face with one corner of its seam a little lower, on made-up shapes. */
import { describe, expect, it } from 'vitest';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { holdDefaults as H, restFlatDefaults as R } from '@charm-studio/defaults';
import { buildFigureProject, holdOf, type FigureResult } from '../src';
import { belowFlat, restFlat } from '../src/restFlat';

/** A drum 18 mm wide and 12 high of 64 sides; its bottom rises by `up(x, y)`. All below 1 mm is hidden, or nothing. */
function drum(up: (x: number, y: number) => number, hides = true): { positions: Float32Array; indices: Uint32Array; hidden: Uint8Array } {
  const N = 64, RINGS = 12, at: number[] = [], t: number[] = [], under = (x: number, y: number): void => { at.push(x, y, up(x, y)); };
  under(0, 0);
  for (let k = 1; k <= RINGS; k++) for (let i = 0; i < N; i++) under((9 * k * Math.cos((2 * Math.PI * i) / N)) / RINGS, (9 * k * Math.sin((2 * Math.PI * i) / N)) / RINGS);
  const ring = (k: number, i: number): number => 1 + (k - 1) * N + (i % N), top = at.length / 3;
  for (let i = 0; i < N; i++) { t.push(0, ring(1, i + 1), ring(1, i)); for (let k = 1; k < RINGS; k++) t.push(ring(k, i), ring(k, i + 1), ring(k + 1, i + 1), ring(k, i), ring(k + 1, i + 1), ring(k + 1, i)); }
  const bottom = t.length / 3;
  at.push(0, 0, 12);
  for (let i = 0; i < N; i++) at.push(9 * Math.cos((2 * Math.PI * i) / N), 9 * Math.sin((2 * Math.PI * i) / N), 12);
  for (let i = 0; i < N; i++) { const j = (i + 1) % N, a = ring(RINGS, i), b = ring(RINGS, j), c = top + 1 + i, d = top + 1 + j; t.push(a, b, d, a, d, c, top, c, d); }
  return { positions: Float32Array.from(at), indices: Uint32Array.from(t), hidden: Uint8Array.from({ length: t.length / 3 }, (_, q) => Number(hides && q < bottom)) };
}
/** Level 0.3 mm up, but for one corner of the seam that reaches down to 0. */
const corner = (x: number, y: number): number => 0.3 * Math.min(1, Math.hypot(x - 9, y) / 1.5), foot = (m: { positions: ArrayLike<number>; indices: ArrayLike<number> }): number => holdOf([m as never], { brimMm: 0, foot: false }, H).areaMm2;

describe('a part rests on its flat cut face', () => {
  it('presses up the corner that is lower, and keeps all else', () => {
    const part = drum(corner), flat = restFlat(part, part.hidden, R), lies = { ...part, positions: flat };
    expect(foot(part)).toBeLessThan(2);
    expect(foot(lies)).toBeGreaterThan(230);
    expect(belowFlat(lies as never, part.hidden, R)).toBe(0);
    // No lower than before, 0.3 mm less high, no triangle lost, and nothing moved sideways.
    const z = (p: ArrayLike<number>): number[] => Array.from({ length: p.length / 3 }, (_, v) => p[3 * v + 2]!);
    expect(Math.min(...z(flat))).toBe(0);
    expect(12 - Math.max(...z(flat))).toBeGreaterThan(0.2);
    expect(12 - Math.max(...z(flat))).toBeLessThan(0.4);
    expect(Array.from(flat).every((v, i) => i % 3 === 2 || v === part.positions[i])).toBe(true);
  });
  it('leaves alone what is rounded, what shows, what lies flat already, and a face that is too far up', () => {
    const same = (m: ReturnType<typeof drum>): void => { expect(restFlat(m, m.hidden, R)).toBe(m.positions); };
    same(drum((x, y) => (x * x + y * y) / 60));
    same(drum(corner, false));
    same(drum(() => 0));
    same(drum((x, y) => 3 * corner(x, y)));
    const part = drum(corner);
    expect(restFlat(part, undefined, R)).toBe(part.positions);
  });
  it('is so in the file', () => {
    const basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, part = drum(corner);
    const r = buildFigureProject({ title: 'Drum', catalog, presets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], parts: [{ name: 'Drum', ...part, filament: 1 }], byColour: true }) as Extract<FigureResult, { ok: true }>;
    expect(r.ok).toBe(true);
    expect(r.holds![0]).toMatchObject({ need: 'ok', areaMm2: expect.closeTo(250, -2) });
    expect(r.holds![0]!.areaMm2).toBeGreaterThan(230);
  });
});
