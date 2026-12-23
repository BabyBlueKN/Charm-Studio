import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@charm-studio/core';
import { identityTransform, type FaceInfo } from '@charm-studio/document';
import { sideWords } from './faceWords';

const face = (planar: boolean, half: [number, number] = [10, 5]): FaceInfo => ({ planar, half, origin: [0, 0, 0], axes: { x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] } }) as FaceInfo;
const box = { min: [-10, -5, 0] as Vec3, max: [10, 5, 8] as Vec3 };
const say = (point: Vec3, normal: Vec3, t = identityTransform(), world = box, planar = true) => sideWords({ point, normal, face: face(planar) }, t, box, world);

describe('what a chosen side is', () => {
  it('names the sides of an upright part and gives a flat one its size', () => {
    expect(say([1, 1, 8], [0, 0, 1])).toEqual({ title: 'Top', flat: true, size: [20, 10], end: 'top', onPlate: false });
    expect(say([1, 1, 0], [0, 0, -1])).toMatchObject({ title: 'Underside', end: 'bottom', onPlate: true });
    expect(say([0, -5, 4], [0, -1, 0])).toMatchObject({ title: 'Front', end: null });
    expect(say([10, 0, 4], [1, 0, 0])).toMatchObject({ title: 'Right side', end: null });
  });
  it('does not call a step or a slope the top', () => {
    expect(say([1, 1, 3], [0, 0, 1])).toMatchObject({ title: 'Flat side', end: null });
    expect(say([1, 1, 3], [0, Math.SQRT1_2, Math.SQRT1_2])).toMatchObject({ title: 'Flat side', end: null });
  });
  it('follows the turned part: its own top may be underneath', () => {
    const over = { ...identityTransform(), rotation: [180, 0, 0] as Vec3 };
    const world = { min: [-10, -5, -8] as Vec3, max: [10, 5, 0] as Vec3 };
    expect(say([1, 1, -8], [0, 0, -1], over, world)).toMatchObject({ title: 'Underside', end: 'top', onPlate: false });
    const flipped = { ...identityTransform(), mirror: [false, false, true] as [boolean, boolean, boolean] };
    expect(say([1, 1, 0], [0, 0, 1], flipped, world)).toMatchObject({ title: 'Top', end: 'bottom' });
  });
  it('claims no size for a curved side, and no end without current sizes', () => {
    expect(say([10, 0, 4], [1, 0, 0], identityTransform(), box, false)).toEqual({ title: 'Curved side', flat: false, size: null, end: null, onPlate: false });
    expect(sideWords({ point: [1, 1, 8], normal: [0, 0, 1], face: face(true) }, identityTransform(), undefined, undefined)).toMatchObject({ title: 'Flat side', end: null });
  });
});
