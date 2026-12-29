import { describe, expect, it } from 'vitest';
import { coloursThatMeet, type Tinted } from '../src/nearColours';

const SIZES = { reachMm: 0.5, leastMm: 2 };
/** A block with one colour on all of it, or another one for each side: bottom, top, front, back, left, right. */
function block([x, y, z]: readonly [number, number, number], [w, d, h]: readonly [number, number, number], ink: number | readonly number[]): Tinted {
  const p: number[] = [], c = [[0, 0], [w, 0], [w, d], [0, d]] as const;
  for (const up of [0, h]) for (const [a, b] of c) p.push(x + a, y + b, z + up);
  const sides = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [3, 0, 4, 7], [1, 2, 6, 5]];
  return { positions: p, indices: sides.flatMap(([a, b, e, f]) => [a!, b!, e!, a!, e!, f!]), of: sides.flatMap((_, i) => { const f = typeof ink === 'number' ? ink : ink[i]!; return [f, f]; }) };
}

describe('Colours that meet', () => {
  it('finds two that share an edge on one part, not those on opposite sides', () => {
    expect(coloursThatMeet([block([0, 0, 0], [10, 10, 10], [0, 1, 2, 2, 2, 2])], SIZES)).toEqual({ colours: [[0, 2], [1, 2]], parts: [] });
  });
  it('finds two parts that sit against each other with room between them, and leaves out what is far away', () => {
    const near = coloursThatMeet([block([0, 0, 0], [10, 10, 10], 0), block([10.3, 0, 0], [10, 10, 10], 1), block([40, 0, 0], [10, 10, 10], 2)], SIZES);
    expect(near).toEqual({ colours: [[0, 1]], parts: [[0, 1]] });
  });
  it('tells parts of the same colour that meet, for when each part gets one colour', () => {
    expect(coloursThatMeet([block([0, 0, 0], [10, 10, 10], 3), block([10.1, 0, 0], [10, 10, 10], 3)], SIZES)).toEqual({ colours: [], parts: [[0, 1]] });
  });
  it('counts no face of a cut, and no speck', () => {
    // Only the hidden faces are near each other.
    const cut = coloursThatMeet([block([0, 0, 0], [10, 10, 10], [0, 0, 0, 0, 0, -1]), block([10.3, 3, 3], [1, 1, 1], [-1, -1, -1, -1, -1, 1])], SIZES);
    expect(cut.colours).toEqual([]);
    expect(coloursThatMeet([block([0, 0, 0], [10, 10, 10], 0), block([5, 5, 10], [0.2, 0.2, 0.2], 1)], { reachMm: 0.5, leastMm: 6 }).colours).toEqual([]);
  });
  it('is as good left of and below the middle as right of it', () => {
    expect(coloursThatMeet([block([-20, -20, -20], [10, 10, 10], 0), block([-9.8, -20, -20], [10, 10, 10], 1)], SIZES).colours).toEqual([[0, 1]]);
  });
});
