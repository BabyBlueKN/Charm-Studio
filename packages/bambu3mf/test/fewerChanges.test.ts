import { describe, expect, it } from 'vitest';
import { box } from '../src/purge';
import { changesOf, turnedPoints, turnFrom, type Turn } from '../src/fewerChanges';

/** Two blocks above each other, 10 mm each, in two filaments. */
function tower() {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [];
  for (const f of [1, 2]) {
    const b = box(0, 0, 0, 10, 20, 10), n = positions.length / 3;
    positions.push(...Array.from(b.positions, (v, i) => (i % 3 === 2 ? v + 10 * (f - 1) : v)));
    indices.push(...Array.from(b.indices, (i) => i + n));
    paint.push(...Array<number>(12).fill(f));
  }
  return { positions, indices, paint, filament: 1 };
}
const side: Turn = [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], flat: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

describe('changes of filament by the way a part lies', () => {
  it('are few with the colors above each other, and one on every layer with them side by side', () => {
    const part = tower();
    expect(changesOf(part, 0.2)).toBeLessThanOrEqual(2);
    expect(changesOf(part, 0.2, side)).toBe(50);
    expect(changesOf(part, 0.1, side)).toBe(100);
  });
  it('do not count hidden faces, which take a color that shows at their height', () => {
    const part = tower(), paint = part.paint.map((f, i) => (i < 6 ? 2 : f));
    expect(changesOf({ ...part, paint }, 0.2)).toBeGreaterThan(40);
    expect(changesOf({ ...part, paint, hidden: Uint8Array.from(paint, (_, i) => Number(i < 6)) }, 0.2)).toBeLessThanOrEqual(2);
  });
  it('are none in one color, however it lies', () => {
    const { paint: _, ...plain } = tower();
    for (const turn of [flat, side]) expect(changesOf(plain, 0.2, turn)).toBe(0);
  });
  it('are the same for a part that was turned and then turned back', () => {
    const part = tower(), lying = { ...part, positions: turnedPoints(part.positions, side) };
    expect(Math.min(...lying.positions.filter((_, i) => i % 3 === 2))).toBeCloseTo(0, 5);
    expect(changesOf(lying, 0.2)).toBe(50);
    expect(changesOf(lying, 0.2, turnFrom(side, flat))).toBeLessThanOrEqual(2);
  });
});
