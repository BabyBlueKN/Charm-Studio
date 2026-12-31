import { expect, test } from 'vitest';
import { BoxGeometry, BufferGeometry, CylinderGeometry, Vector3 } from 'three';
import { around, roundRing } from './around';
import { Surface } from './surface';

const surface = (g: BufferGeometry) => new Surface({ id: 'test', positions: new Float32Array(g.getAttribute('position').array), indices: new Uint32Array(g.index!.array) });
/** The way a ring looks. */
const axis = (ring: readonly (readonly number[])[]) => { const at = (k: number) => new Vector3().fromArray(ring[Math.floor((k * (ring.length - 1)) / 3)]!), a = at(0); return at(1).sub(a).cross(at(2).sub(a)).normalize(); };

test('a leaning round arm: its diameter, straight across', () => {
  const g = new CylinderGeometry(4, 4, 40, 96, 20).rotateX(0.6).rotateZ(0.4), up = new Vector3(0, 1, 0).applyAxisAngle(new Vector3(1, 0, 0), 0.6).applyAxisAngle(new Vector3(0, 0, 1), 0.4);
  const at = new Vector3(4, 3, 0).applyAxisAngle(new Vector3(1, 0, 0), 0.6).applyAxisAngle(new Vector3(0, 0, 1), 0.4), r = around(surface(g), at.toArray())!;
  expect(r.narrow).toBeCloseTo(8, 1);
  expect(roundRing(r)).toBe(true);
  expect(Math.abs(axis(r.ring).dot(up))).toBeGreaterThan(0.999);
  expect(new Vector3(...r.a).distanceTo(new Vector3(...r.b))).toBeCloseTo(r.narrow, 5);
  expect(r.ring[0]).toEqual(r.ring.at(-1));
});
test('one that gets thinner is cut straight across too, not where it is thinnest', () => {
  const r = around(surface(new CylinderGeometry(2, 6, 30, 96, 20)), [4, 0, 0])!;
  expect(r.narrow).toBeCloseTo(8, 0);
  expect(Math.abs(axis(r.ring).y)).toBeGreaterThan(0.995);
});
test('a flat bar has two numbers', () => {
  const r = around(surface(new BoxGeometry(3, 40, 8)), [1.5, 5, 1])!;
  expect(r.narrow).toBeCloseTo(3, 1);
  expect(r.wide).toBeCloseTo(8, 1);
  expect(roundRing(r)).toBe(false);
});
test('an open skin has no ring', () => {
  expect(around(surface(new CylinderGeometry(4, 4, 20, 48, 4, true, 0, Math.PI)), [0, 0, 4])).toBeNull();
});
