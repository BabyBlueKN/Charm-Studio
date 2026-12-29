import { Box3, Plane, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { insideDirection, insidePlane } from './lookInside';

const box = new Box3(new Vector3(-21, 4, 12), new Vector3(9, 64, 12.25));

test('starts halfway along each visible span and keeps the far half', () => {
  for (const axis of ['x', 'y', 'z'] as const) {
    const plane = new Plane(), settings = { axis, reverse: false, share: 0.5 };
    const { mm } = insidePlane(box, settings, plane);
    expect(mm).toBe({ x: -6, y: 34, z: 12.125 }[axis]);
    const mid = box.getCenter(new Vector3()), eye = mid.clone().add(new Vector3(...insideDirection(settings)));
    expect(plane.distanceToPoint(mid)).toBe(0);
    expect(plane.distanceToPoint(eye)).toBe(-1);
    insidePlane(box, { ...settings, reverse: true }, plane);
    expect(plane.distanceToPoint(eye)).toBe(1);
  }
});

test('slider follows moved parts, clamps at both ends and keeps its position when turned round', () => {
  const range = (share: number, reverse = false) => insidePlane(box, { axis: 'x', share, reverse }, new Plane());
  expect(range(-1).mm).toBe(-21);
  expect(range(2).mm).toBe(9);
  box.translate(new Vector3(20, 0, 0));
  expect(range(0.25, true)).toEqual({ min: -1, max: 29, mm: 6.5 });
  expect(range(0.25)).toEqual(range(0.25, true));
});
