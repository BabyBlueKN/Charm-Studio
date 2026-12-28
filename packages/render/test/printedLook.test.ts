import { expect, it } from 'vitest';
import { flatColours, flatShape } from '../src/printedLook';

// Two triangles that share an edge.
const square = { positions: Float32Array.from([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), normals: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), indices: Uint32Array.from([0, 1, 2, 0, 2, 3]) };

it('gives every triangle one filament, and doubles points only where two meet', () => {
  const one = flatShape(square, Uint8Array.from([1, 1]))!, two = flatShape(square, Uint8Array.from([1, 2]))!;
  expect(one.positions).toEqual(square.positions);
  expect(one.indices).toEqual(square.indices);
  expect(two.of).toHaveLength(6);
  [0, 1].forEach((t) => [0, 1, 2].forEach((k) => {
    const v = two.indices[3 * t + k]!, was = square.indices[3 * t + k]!;
    expect(two.of[v]).toBe(t + 1);
    expect([...two.positions.subarray(3 * v, 3 * v + 3)]).toEqual([...square.positions.subarray(3 * was, 3 * was + 3)]);
  }));
});
it('leaves a shape alone that the filaments are not of', () => expect(flatShape(square, Uint8Array.from([1]))).toBeNull());
it('takes the plain colour of each filament, and tells silk and see-through apart', () => {
  const { colours, look } = flatColours(Uint8Array.from([1, 2, 2]), [{ hex: '#ff8000', finish: 'matte' }, { hex: '#0000ff', finish: 'clear' }]);
  expect([...colours]).toEqual([255, 128, 0, 0, 0, 255, 0, 0, 255]);
  expect(look[0]).toBeGreaterThan(look[2]!);
  expect([look[1], look[3], look[5]]).toEqual([0, 255, 255]);
});
