import { expect, it } from 'vitest';
import type { ModelFile } from '@charm-studio/io';
import { coloursOf, insideOnePicture } from './modelColours';

const RED = [255, 0, 0], BLUE = [0, 0, 255];
/** Red on the left, blue on the right. */
const image = { width: 2, height: 1, data: Uint8ClampedArray.of(...RED, 255, ...BLUE, 255), colorSpace: 'srgb' } as ImageData;
const model = (uv: number[], edges?: ModelFile['materials'][number]['edges']): ModelFile => ({
  format: 'glb', positions: new Float32Array(9), indices: Uint32Array.of(0, 1, 2), uv: Float32Array.from(uv), material: Uint16Array.of(0),
  materials: [{ colour: [1, 1, 1], picture: 0, ...(edges && { edges }) }], pictures: [{ mime: 'image/png', bytes: Uint8Array.of(1) }], up: 'y', unitMm: 1000, coloured: true,
});
const at = async (u: number[], edges?: ModelFile['materials'][number]['edges'], centres = false): Promise<number[][]> => {
  const out = await coloursOf(model(u.flatMap((x) => [x, 0.5]), edges), () => { throw new Error('missing'); }, centres, () => Promise.resolve(image));
  return Array.from({ length: out!.length / 3 }, (_, i) => [...out!.subarray(3 * i, 3 * i + 3)]);
};

it('past the edge of a picture its last dot goes on, or it begins again, or it goes back', async () => {
  expect(await at([0.1, 1, 1.2], ['clamp', 'repeat'])).toEqual([RED, BLUE, BLUE]);
  expect(await at([-0.2, -3, 0.6], ['clamp', 'repeat'])).toEqual([RED, RED, BLUE]);
  expect(await at([1, 1.2, 1.7], ['mirror', 'repeat'])).toEqual([BLUE, BLUE, RED]);
  expect(await at([-0.2, -0.7, 2.2], ['mirror', 'repeat'])).toEqual([RED, BLUE, RED]);
  // As before, when the file says nothing.
  expect(await at([0.1, 1, 1.7])).toEqual([RED, RED, BLUE]);
  // The middle of a triangle, for the 3D Editor.
  expect(await at([0.9, 1.1, 1.3], ['clamp', 'repeat'], true)).toEqual([BLUE]);
});

it('a model with one picture keeps it: places at its edge move half a dot inwards, places far outside need colors of their own', () => {
  const near = model([1, 0.5, 0.25, 0, 0, 1], ['clamp', 'clamp']);
  expect(insideOnePicture(near, 100, 50)).toBe(true);
  expect([...near.uv!].map((v) => +v.toFixed(4))).toEqual([0.995, 0.5, 0.25, 0.01, 0.005, 0.99]);
  expect(insideOnePicture(model([1.4, 0.5, 0.25, 0, 0, 1], ['mirror', 'repeat']), 100, 50)).toBe(false);
  const usual = model([1.4, 1, 0.25, 0, 0, 1]), before = [...usual.uv!];
  expect(insideOnePicture(usual, 100, 50)).toBe(true);
  expect([...usual.uv!]).toEqual(before);
});
