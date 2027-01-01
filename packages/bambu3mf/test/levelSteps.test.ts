import { describe, expect, it } from 'vitest';
import { levelSteps } from '../src/levelSteps';
import { box } from '../src/purge';

/** A surface of level squares at these heights, with walls between them and down to 0 round it; corners are shared. */
function squares(size: number, heights: readonly (readonly number[])[]) {
  const at = new Map<string, number>(), positions: number[] = [], indices: number[] = [], high = (x: number, y: number): number => heights[y]?.[x] ?? 0;
  const corner = (x: number, y: number, z: number): number => { const key = `${x},${y},${z}`; if (!at.has(key)) { at.set(key, positions.length / 3); positions.push(x * size, y * size, z); } return at.get(key)!; };
  const face = (...[a, b, c, d]: [number, number, number, number]): void => { indices.push(a, b, c, a, c, d); };
  const wall = (x0: number, y0: number, x1: number, y1: number, top: number, low: number): void => { if (top > low) face(corner(x0, y0, low), corner(x1, y1, low), corner(x1, y1, top), corner(x0, y0, top)); };
  heights.forEach((row, y) => row.forEach((z, x) => {
    if (!z) return;
    face(corner(x, y, z), corner(x + 1, y, z), corner(x + 1, y + 1, z), corner(x, y + 1, z));
    wall(x, y, x + 1, y, z, high(x, y - 1)); wall(x + 1, y, x + 1, y + 1, z, high(x + 1, y));
    wall(x + 1, y + 1, x, y + 1, z, high(x, y + 1)); wall(x, y + 1, x, y, z, high(x - 1, y));
  }));
  return { positions, indices };
}

describe('level places of a shape', () => {
  it('finds the top of a box, with a rim that only goes down and no squares', () => {
    const [top, ...more] = levelSteps(box(0, 0, 0, 20, 10, 5));
    expect(more).toEqual([]);
    expect(top).toMatchObject({ z: 5, mm2: 200, down: 60, up: 0, cell: 0 });
    expect(top!.faces).toHaveLength(2);
  });
  it('tells the rim that goes on up from the one that goes down, and the squares a step is made of', () => {
    // Sixteen long: one row at 0.2 mm, two at 0.4 mm.
    const row = (z: number): number[] => Array<number>(16).fill(z), [low, high] = levelSteps(squares(0.25, [row(0.2), row(0.4), row(0.4)])).sort((a, b) => a.z - b.z);
    expect(low!.mm2).toBeCloseTo(1, 6);
    expect(low!.up).toBeCloseTo(4, 6);
    expect(low!.down).toBeCloseTo(4.5, 6);
    expect(high!.mm2).toBeCloseTo(2, 6);
    expect(high!.up).toBe(0);
    for (const s of [low!, high!]) expect(s.cell).toBeCloseTo(0.25, 6);
  });
  it('finds none on a slope', () => {
    expect(levelSteps({ positions: [0, 0, 0, 10, 0, 0, 0, 10, 1], indices: [0, 1, 2] })).toEqual([]);
  });
});
