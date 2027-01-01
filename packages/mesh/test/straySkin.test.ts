import { describe, expect, it } from 'vitest';
import { withoutStraySkin } from '../src/object';

// A sheet of 60 x 20 squares of 1 mm. The rest has the first ten columns, the part all others but for what a test gives to the rest.
const WIDE = 60, HIGH = 20, LIMIT = 0.6;
const at = (x: number, y: number): number => 2 * (WIDE * y + x);
function sheet(): { positions: Float32Array; indices: Uint32Array } {
  const point = (x: number, y: number): number => (WIDE + 1) * y + x, positions: number[] = [], indices: number[] = [];
  for (let y = 0; y <= HIGH; y++) for (let x = 0; x <= WIDE; x++) positions.push(x, y, 0);
  for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) indices.push(point(x, y), point(x + 1, y), point(x + 1, y + 1), point(x, y), point(x + 1, y + 1), point(x, y + 1));
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}
/** Which of these triangles of the rest are of the part afterwards. */
function goes(rest: readonly number[], nearMm?: number, hidden: readonly number[] = []): boolean[] {
  const mesh = sheet(), count = mesh.indices.length / 3, mine = Uint8Array.from({ length: count }, (_, t) => Number(Math.floor(t / 2) % WIDE >= 10)), seen = new Uint8Array(count).fill(1);
  for (const t of rest) mine[t] = 0;
  for (const t of hidden) seen[t] = 0;
  withoutStraySkin(mesh, mine, seen, LIMIT, { share: 0.05, mostMm2: 15 }, nearMm);
  return rest.map((t) => mine[t] === 1);
}
const block = (x: number, y: number, size: number): number[] => Array.from({ length: size * size }, (_, i) => at(x + (i % size), y + Math.floor(i / size))).flatMap((t) => [t, t + 1]);

describe('slivers of skin on the wrong side of a cut', () => {
  it('go with the part round them, and larger ones stay', () => {
    expect(goes([at(40, 10)])).toEqual([true]);
    expect(goes(block(40, 10, 3)).some(Boolean)).toBe(false);
  });

  it('go with it also when they are a little larger, on a large hidden face', () => {
    // 200 mm2, all hidden but for 2 mm2.
    const face = Array.from({ length: 200 }, (_, i) => at(30 + (i % 20), 5 + Math.floor(i / 20))).flatMap((t) => [t, t + 1]);
    expect(goes(face, undefined, face.slice(4)).every(Boolean)).toBe(true);
    expect(goes(face, undefined, face.slice(40)).some(Boolean)).toBe(false);
  });

  it('stay where they are close to the skin of their own side', () => {
    expect(goes([at(12, 10), at(40, 10)], 4)).toEqual([false, true]);
    expect(goes([at(12, 10), at(40, 10)])).toEqual([true, true]);
  });

  it('do not stay for being close to another leftover', () => {
    const larger = block(50, 10, 3), moved = goes([at(54, 11), ...larger], 4);
    expect(moved[0]).toBe(true);
    expect(moved.slice(1).some(Boolean)).toBe(false);
  });
});
