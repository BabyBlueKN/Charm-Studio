import type { Vec3 } from '@charm-studio/core';
import { describe, expect, it } from 'vitest';
import { apartBy, cutWays, sidesOf } from './cutWays';

const step = (parts: Record<string, Vec3>) => ({ parts: Object.entries(parts).map(([key, way]) => ({ key, way })) });
/** Hair off to the back, then an arm off to the side, then a hand off the arm downwards. */
const steps = [step({ '0': [0, 0, 0] }), step({ '0.1': [0, 2, 0], '0.2': [0, 0, 0] }), step({ '0.1': [0, 2, 0], '0.2.1': [1, 0, 0], '0.2.2': [0, 0, 0] }), step({ '0.1': [0, 2, 0], '0.2.1.1': [1, 0, -1], '0.2.1.2': [1, 0, 0], '0.2.2': [0, 0, 0] })];
const [hair, hand, arm, body] = ['0.1', '0.2.1.1', '0.2.1.2', '0.2.2'];

describe('the way two parts came apart', () => {
  it('is that of the cut that parted them, whatever was cut from them later', () => {
    const keys = [body!, hair!, arm!, hand!], ways = apartBy(keys, cutWays(steps, keys)), of = (i: number, j: number) => ways.find(([a, b]) => a === i && b === j)?.[2].map((v) => v + 0);
    expect(ways).toHaveLength(6);
    expect(of(0, 1)).toEqual([0, 1, 0]);
    expect(of(0, 2)).toEqual([1, 0, 0]);
    expect(of(0, 3)).toEqual([1, 0, 0]);
    // The arm and its hand both leave the hair the way the body did.
    expect(of(1, 2)).toEqual([0, -1, 0]);
    expect(of(1, 3)).toEqual([0, -1, 0]);
    expect(of(2, 3)).toEqual([0, 0, -1]);
  });
  it('takes along all that hung on each of the two in that cut', () => {
    const of = sidesOf([body!, hair!, arm!, hand!]);
    expect(of(3, 1)).toEqual([[0, 2, 3], [1]]);
    expect(of(0, 3)).toEqual([[0], [2, 3]]);
    expect(of(2, 3)).toEqual([[2], [3]]);
  });
  it('is left out where the steps say none', () => {
    expect(apartBy(['0.1', '0.2'], {})).toEqual([]);
    expect(apartBy(['0.1', '0.2'], { '0.1': [0, 0, 1], '0.2': [0, 0, 1] })).toEqual([]);
    expect(cutWays(steps, ['0.1'])).toEqual({ '0': [0, 0, 0], '0.1': [0, 2, 0] });
  });
});
