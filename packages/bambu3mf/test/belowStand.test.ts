import { describe, expect, it } from 'vitest';
import { belowDefaults, holdDefaults } from '@charm-studio/defaults';
import { piecesOf, steadied, type Columns, type StandRules } from '../src';

const C = 0.25, R: StandRules = { ...belowDefaults.stand, barFrom: holdDefaults.lever.brimFrom };
/** An empty plate of `wide` by `deep` mm, on a grid of 0.25 mm. */
function plate(wide: number, deep: number, lidThickMm = 0): Columns & { top: Float32Array; lidTop: Float32Array } {
  const nx = Math.round(wide / C) + 1, ny = Math.round(deep / C) + 1;
  return { nx, ny, cellMm: C, top: new Float32Array(nx * ny), lidTop: new Float32Array(nx * ny), lidThickMm };
}
/** Sets every cell from x0, y0 to x1, y1 (mm) to this height. */
function box(of: Float32Array, s: Columns, x0: number, y0: number, x1: number, y1: number, high: number): void {
  for (let j = Math.round(y0 / C); j <= Math.round(y1 / C); j++) for (let i = Math.round(x0 / C); i <= Math.round(x1 / C); i++) of[j * s.nx + i] = high;
}
const at = (s: Columns, x: number, y: number): number => Math.round(y / C) * s.nx + Math.round(x / C);

describe('every piece of a support stands by itself', () => {
  it('an upright block has its height by its width', () => {
    const s = plate(10, 10);
    box(s.top, s, 4, 4, 6, 6, 5);
    const [b, ...more] = piecesOf(s, R);
    expect(more).toHaveLength(0);
    // 2 mm between the middles of its outer cells, so 2.25 mm wide; looked at every half millimetre
    expect(b!.lever).toBeGreaterThan(5 / 2.25 - 0.3);
    expect(b!.lever).toBeLessThan(5 / 2.25 + 0.1);
    expect(b!.lidOnly).toBe(false);
    expect(b!.weight[0]).toBeCloseTo(5, 1);
    expect(steadied(s, R)).toMatchObject({ ties: 0, feet: 0, leftOutMm2: 0 });
  });

  it('a lone post of the lid with no wall near is left out', () => {
    const s = plate(12, 12);
    box(s.lidTop, s, 5, 5, 6, 6, 8);
    const [post] = piecesOf(s, R);
    expect(post!.lidOnly).toBe(true);
    expect(post!.lever).toBeGreaterThan(5);
    const done = steadied(s, R);
    expect(done.before[0]!.lever).toBeGreaterThan(5);
    expect(done.leftOutMm2).toBeCloseTo(25 * C * C, 5);
    expect(done.pieces).toHaveLength(0);
    expect(done.lidTop.every((z) => z === 0)).toBe(true);
  });

  it('a post near a wall is tied to it from the plate up, no higher than the post', () => {
    const s = plate(20, 8);
    box(s.top, s, 10, 1, 16, 6, 10);
    box(s.lidTop, s, 5, 3, 6, 4, 8);
    expect(piecesOf(s, R)[0]!.lever).toBeGreaterThan(5);
    const done = steadied(s, R);
    expect(done).toMatchObject({ ties: 1, feet: 0, leftOutMm2: 0 });
    expect(done.pieces).toHaveLength(1);
    expect(done.pieces[0]!.lever).toBeLessThan(R.barFrom);
    // the strip between post and wall, two lines wide
    const strip = done.top[at(s, 8, 3.5)]!;
    expect(strip).toBeGreaterThan(7);
    expect(strip).toBeLessThanOrEqual(8);
    expect(done.top[at(s, 8, 3.5 + R.tie.thickMm / 2)]!).toBeGreaterThan(7);
    expect(done.top[at(s, 8, 5.5)]!).toBe(0);
    for (let k = 0; k < s.nx * s.ny; k++) if (s.top[k] === 0) expect(done.top[k]!).toBeLessThanOrEqual(8);
    expect(done.lidTop[at(s, 5.5, 3.5)]).toBe(8);
  });

  it('a wall too low to hold anything is no place for a tie', () => {
    const s = plate(20, 8);
    box(s.top, s, 10, 1, 16, 6, 1);
    box(s.lidTop, s, 5, 3, 6, 4, 8);
    expect(steadied(s, R)).toMatchObject({ ties: 0, leftOutMm2: 25 * C * C });
  });

  it('a straight wall of one line would fall and gets a foot; the same line in waves stands', () => {
    const straight = plate(24, 10), wavy = plate(24, 10);
    box(straight.top, straight, 2, 5, 22, 5.25, 6);
    for (let i = Math.round(2 / C); i <= Math.round(22 / C); i++) { const y = 5 + 2 * Math.sin((i * C * Math.PI) / 4); box(wavy.top, wavy, i * C, y - 0.25, i * C, y + 0.25, 6); }
    expect(piecesOf(wavy, R)[0]!.lever).toBeLessThan(R.barFrom);
    expect(steadied(wavy, R)).toMatchObject({ ties: 0, feet: 0 });
    expect(piecesOf(straight, R)[0]!.lever).toBeGreaterThan(5);
    const done = steadied(straight, R);
    expect(done).toMatchObject({ ties: 0, feet: 1, leftOutMm2: 0 });
    expect(done.pieces).toHaveLength(1);
    expect(done.pieces[0]!.lever).toBeLessThan(R.barFrom);
    expect(done.top[at(straight, 12, 6.5)]).toBe(R.foot.highMm);
    expect(done.top[at(straight, 12, 5)]).toBe(6);
  });

  it('pieces that join only further up count each by itself until then', () => {
    const s = plate(12, 6, 1);
    box(s.top, s, 2, 1, 3, 5, 6);
    box(s.top, s, 8, 1, 9, 5, 6);
    box(s.lidTop, s, 2, 1, 9, 5, 6);
    const pieces = piecesOf(s, R);
    expect(pieces).toHaveLength(2);
    for (const p of pieces) { expect(p.lever).toBeGreaterThan(3); expect(p.atMm).toBeLessThan(5.5); expect(p.lidOnly).toBe(false); }
    // one block of the same height and outline stands
    const block = plate(12, 6);
    box(block.top, block, 2, 1, 9, 5, 6);
    expect(piecesOf(block, R)).toHaveLength(1);
    expect(piecesOf(block, R)[0]!.lever).toBeLessThan(R.barFrom);
  });

  it('a wall whose thin lid carries its weight out over the edge gets a foot under that weight, joined to it', () => {
    const s = plate(16, 12, 0.6);
    box(s.top, s, 2, 2, 3, 10, 4);
    box(s.lidTop, s, 2, 2, 12, 10, 4);
    const [b] = piecesOf(s, R);
    expect(b!.weight[0]).toBeGreaterThan(3.5);
    expect(b!.lever).toBeGreaterThanOrEqual(R.barFrom);
    const done = steadied(s, R);
    expect(done.feet).toBeGreaterThanOrEqual(1);
    expect(done.pieces[0]!.lever).toBeLessThan(R.barFrom);
    expect(done.top[at(s, b!.weight[0], b!.weight[1])]).toBe(R.foot.highMm);
    expect(done.lidTop).toEqual(s.lidTop);
  });

  it('what begins in the air is no piece on the plate', () => {
    const s = plate(8, 8, 0.6);
    box(s.lidTop, s, 2, 2, 6, 6, 5);
    expect(piecesOf(s, R)).toHaveLength(0);
    expect(steadied(s, R)).toMatchObject({ ties: 0, feet: 0, leftOutMm2: 0 });
  });
});
