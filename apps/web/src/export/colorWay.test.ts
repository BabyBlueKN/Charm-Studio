import { describe, expect, it } from 'vitest';
import { turnedPoints } from '@charm-studio/bambu3mf';
import { fewestChanges } from './colorWay';
import { riskAs } from './saferWay';

/** One solid bar of 50 x 20 x 20 mm, or longer, lying: its left half in one filament, the right one in another. Its ends are faces of their own. */
function bar(paint = true, long = 50) {
  const xs = [0, long / 2, long], positions: number[] = [], indices: number[] = [], ink: number[] = [];
  for (const x of xs) positions.push(x, 0, 0, x, 20, 0, x, 20, 20, x, 0, 20);
  const quad = (a: number, b: number, c: number, d: number, f: number) => { indices.push(a, c, b, a, d, c); ink.push(f, f); };
  for (const k of [0, 1]) for (let i = 0; i < 4; i++) { const a = 4 * k + i, b = 4 * k + ((i + 1) % 4); quad(a, a + 4, b + 4, b, k + 1); }
  quad(0, 1, 2, 3, 1);
  quad(8, 11, 10, 9, 2);
  return { positions, indices, filament: 1, ...(paint && { paint: Uint8Array.from(ink) }) };
}

describe('the way up with the fewest changes', () => {
  it('stands a bar on its end, whose two colors lie side by side while it lies', () => {
    const way = fewestChanges(bar(), 0.2)!;
    expect(way.now).toBe(100);
    expect(way.then).toBeLessThanOrEqual(2);
    expect(Math.abs(way.down[0])).toBeCloseTo(1, 2);
    const z = turnedPoints(bar().positions, way.turn).filter((_, i) => i % 3 === 2);
    expect(Math.max(...z)).toBeCloseTo(50, 1);
  });
  it('has nothing to say for one color, for a part on support of ours, or where the colors lie above each other already', () => {
    expect(fewestChanges(bar(false), 0.2)).toBeNull();
    expect(fewestChanges({ ...bar(), with: [{}] }, 0.2)).toBeNull();
    const up = fewestChanges(bar(), 0.2)!;
    expect(fewestChanges({ ...bar(), positions: turnedPoints(bar().positions, up.turn) }, 0.2)).toBeNull();
  });
  it('does not stand a part on a point, however many changes that saves', () => {
    const thin = bar();
    // 50 mm long on 4 x 4 mm.
    const slim = { ...thin, positions: thin.positions.map((v, i) => (i % 3 ? v / 5 : v)) };
    expect(fewestChanges(slim, 0.05)).toBeNull();
  });
  it('never offers a way up that the check for falling over speaks against, however many changes that saves', () => {
    const long = bar(true, 66), up = turnedPoints(long.positions, fewestChanges(bar(), 0.2)!.turn);
    expect(riskAs({ positions: Float32Array.from(up), indices: Uint32Array.from(long.indices) })?.why).toBe('top');
    expect(fewestChanges(long, 0.2)).toBeNull();
  });
});
