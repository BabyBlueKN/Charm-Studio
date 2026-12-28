/** The skin of a part while it is brushed: nothing of it is copied while the pointer moves. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { reached, roomFor } from '../src/skinRoom';

const shapeOf = (points: number, triangles: number, room: number) => ({ positions: new Float32Array(3 * (points + room)), normals: new Float32Array(3 * (points + room)), indices: new Uint32Array(3 * (triangles + room)), cut: { positions: new Float32Array(), indices: new Uint32Array() } });
const drawn = (shape: ReturnType<typeof shapeOf>): THREE.BufferGeometry => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(shape.positions, 3)); g.setIndex(new THREE.BufferAttribute(shape.indices, 1)); return g; };
it('keeps its lists as long as there is room, and only then gets larger ones', () => {
  const shape = shapeOf(100, 200, 50), g = drawn(shape), { positions, indices } = shape;
  expect(roomFor(g, shape, { points: 140, triangles: 240 })).toBe(false);
  expect([shape.positions === positions, shape.indices === indices, g.drawRange.count]).toEqual([true, true, 720]);
  expect(roomFor(g, shape, { points: 160, triangles: 260 })).toBe(true);
  expect(shape.positions.length / 3).toBeGreaterThan(160);
});
it('what is known of how large it is grows with the points and is not measured anew', () => {
  const g = drawn(shapeOf(3, 1, 0));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  const { boundingSphere: ball, boundingBox: cube } = g;
  reached(g, Float32Array.of(5, 0, 0, 0, -2, 0));
  expect([g.boundingSphere === ball, g.boundingBox === cube]).toEqual([true, true]);
  for (const q of [new THREE.Vector3(5, 0, 0), new THREE.Vector3(0, -2, 0), new THREE.Vector3()]) expect([ball!.distanceToPoint(q) < 1e-6, cube!.containsPoint(q)]).toEqual([true, true]);
});
