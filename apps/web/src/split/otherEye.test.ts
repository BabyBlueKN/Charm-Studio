import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@charm-studio/mesh';
import { otherEye } from './otherEye';
import { jointKey } from './recipe';

const part = (key: string, volumeMm3: number, size: number, x = 0) => ({ key, volumeMm3, min: [x, 0, 0] as Vec3, max: [x + size, size / 2, size] as Vec3 });
const seated = (a: string, b: string) => ({ between: [a, b] as [string, string] });
const parts = [part('head', 50000, 50), part('left', 200, 10), part('right', 190, 9.8, 20), part('mouth', 60, 12), part('nose', 150, 9), part('body', 90000, 60)];

describe('the other eye', () => {
  it('is the part in the same head that is most alike', () => {
    const joints = [seated('head', 'left'), seated('mouth', 'head'), seated('head', 'nose'), seated('right', 'head'), seated('head', 'body')];
    expect(otherEye(joints, parts, jointKey('head', 'left'))).toBe(jointKey('right', 'head'));
    expect(otherEye(joints, parts, jointKey('right', 'head'))).toBe(jointKey('head', 'left'));
  });
  it('is none where nothing is alike, or in the same head', () => {
    expect(otherEye([seated('head', 'left'), seated('head', 'mouth')], parts, jointKey('head', 'left'))).toBeNull();
    expect(otherEye([seated('head', 'left'), seated('body', 'right')], parts, jointKey('head', 'left'))).toBeNull();
    expect(otherEye([], parts, jointKey('head', 'left'))).toBeNull();
  });
});
