import { describe, expect, it } from 'vitest';
import { place } from '@charm-studio/mesh';
import { defaultRecipe, readRecipe } from './recipe';
import { isPose, posed, posedSize, poseInFile, type Pose } from './pose';

const file = Float32Array.from([0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 3, 0.4, 1.1, 0.7]);
const quarter: Pose = [0, -1, 0, 1, 0, 0, 0, 0, 1]; // about the upright
const wide: Pose = [2, 0, 0, 0, 1, 0, 0, 0, 1];

/** As it is seen: upright, standing in the middle. */
const seen = (p: Float32Array, turns: number): number[] => [...place(p, { scale: 1, turns })];

describe('a change made in the 3D Editor', () => {
  it.each([0, 1, 2, 3])('looks the same in the 3D Splitter, for a file that stands up after %i quarter turns', (turns) => {
    for (const change of [quarter, wide]) {
      const there = seen(posed(Float32Array.from(seen(file, turns)), change), 0), here = seen(posed(file, poseInFile(change, turns)), turns);
      here.forEach((v, i) => expect(v).toBeCloseTo(there[i]!, 5));
    }
  });
  it('comes after the ones before it', () => {
    const both = seen(posed(file, poseInFile(wide, 1, poseInFile(quarter, 1))), 1), one = seen(posed(Float32Array.from(seen(posed(file, poseInFile(quarter, 1)), 1)), wide), 0);
    both.forEach((v, i) => expect(v).toBeCloseTo(one[i]!, 5));
  });
  it('gives the size without making the points', () => {
    expect(posedSize(file, wide)).toEqual([2, 2, 3]);
  });
  it('is kept with the steps, and a damaged one is refused', () => {
    const r = { ...defaultRecipe({ size: [1, 2, 3], up: 'y', unitMm: 1000 }), pose: [...wide] };
    expect(readRecipe(JSON.parse(JSON.stringify(r)))?.pose).toEqual(wide);
    expect(readRecipe({ ...r, pose: undefined })).not.toHaveProperty('pose');
    for (const bad of [[1, 2], [...wide.slice(0, 8), NaN], [1, 0, 0, 0, 1, 0, 0, 0, 0], [-1, 0, 0, 0, 1, 0, 0, 0, 1]]) {
      expect(isPose(bad)).toBe(false);
      expect(readRecipe({ ...r, pose: bad })).toBeNull();
    }
  });
});
