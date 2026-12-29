import { Box3, BoxGeometry, DoubleSide, Mesh, MeshBasicMaterial, Plane, Raycaster, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { insideDirection, insidePlane, seenOf, seenSpan } from './lookInside';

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

test('what is seen along a view line: from the cut on, or up to it', () => {
  const plane = new Plane(new Vector3(0, 0, -1), 4), eye = new Vector3(0, 0, 10), down = new Vector3(0, 0, -1);
  expect(seenSpan(null, eye, down)).toEqual({ near: 0, far: Infinity, open: false });
  expect(seenSpan(plane, eye, down)).toEqual({ near: 6, far: Infinity, open: true });
  expect(seenSpan(plane, eye, new Vector3(1, 0, 0))).toBeNull();
  expect(seenSpan(plane, new Vector3(0, 0, 1), new Vector3(0, 0, 1))).toEqual({ near: 0, far: 3, open: false });
  expect(seenSpan(plane, new Vector3(0, 0, 1), down)).toEqual({ near: 0, far: Infinity, open: false });
});

test('of two boxes over one another the seen one is met, and the cut through one is no surface of it', () => {
  const lower = new Mesh(new BoxGeometry(8, 8, 4), new MeshBasicMaterial({ side: DoubleSide })), upper = new Mesh(new BoxGeometry(8, 8, 5), lower.material);
  lower.position.z = 2;
  upper.position.z = 7.5;
  for (const m of [lower, upper]) m.updateMatrixWorld();
  const eye = new Vector3(0.3, 0.7, 50), down = new Vector3(0, 0, -1), met = new Raycaster(eye, down).intersectObjects([lower, upper], false);
  const under = (z: number | null) => { const { hits, inner } = seenOf(met, seenSpan(z === null ? null : new Plane(new Vector3(0, 0, -1), z), eye, down), down); return [hits[0]?.object ?? null, hits[0]?.point.z, inner]; };
  expect(under(null)).toEqual([upper, 10, false]);
  expect(under(4.5)).toEqual([lower, 4, false]);
  expect(under(2)).toEqual([lower, 0, true]);
  expect(under(7)).toEqual([upper, 5, true]);
  expect(under(-1)[0]).toBeNull();
});
