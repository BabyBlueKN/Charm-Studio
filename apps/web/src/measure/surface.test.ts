import { expect, test } from 'vitest';
import { BoxGeometry, Ray, BufferGeometry, CylinderGeometry, LatheGeometry, Vector2, SphereGeometry, Vector3 } from 'three';
import { Surface, gap } from './surface';

function shape(...parts: BufferGeometry[]) {
  const p: number[] = [], idx: number[] = [];
  for (const [i, g] of parts.entries()) {
    const base = p.length / 3;
    for (const x of g.getAttribute('position').array) p.push(x);
    for (const x of i ? g.index!.array.slice().reverse() : g.index!.array) idx.push(x + base);
  }
  return { id: 'test', positions: new Float32Array(p), indices: new Uint32Array(idx) };
}
function check(s: Surface, expected: number) {
  const scan = s.scan(expected + 0.1), m = scan.min!;
  const distance = new Vector3(...m.a.point).distanceTo(new Vector3(...m.b!.point));
  expect(Math.abs(distance - expected)).toBeLessThan(0.02);
  expect(scan.thin.length).toBeGreaterThan(0);
  expect(s.scan(expected - 0.1).thin.length).toBe(0);
}
test('box, corner, true edge, face and perpendicular gap', () => {
  const s = new Surface(shape(new BoxGeometry(12, 8, 3))), n = new Vector3(0, 0, 1);
  check(s, 3);
  expect(s.snap(new Vector3(5.95, 3.98, 1.5), n, 0.2).point).toEqual([6, 4, 1.5]);
  expect(s.snap(new Vector3(5.95, 1, 1.5), n, 0.2).point).toEqual([6, 1, 1.5]);
  const a = s.snap(new Vector3(0, 0, 1.5), n, 0.2);
  expect(a.kind).toBe('Face');
  expect(gap(a, s.snap(new Vector3(1, 2, -1.5), n.negate(), 0.2))).toEqual([0, 0, -1.5]);
});
test('slanted wall', () => check(new Surface(shape(new BoxGeometry(12, 11, 0.63).rotateX(0.58).rotateY(0.9))), 0.63));
test('sphere shell', () => check(new Surface(shape(new SphereGeometry(10, 128, 64), new SphereGeometry(9.28, 128, 64))), 0.72));
test('tube and bore centre', () => {
  const profile = [[8, -10], [8, 10], [6.75, 10], [6.75, -10], [8, -10]].map(([x, y]) => new Vector2(x, y));
  const s = new Surface(shape(new LatheGeometry(profile, 96)));
  check(s, 1.25);
  const p = s.snap(new Vector3(6.75, 1, 0), new Vector3(-1, 0, 0), 0.2);
  expect(s.opening(new Ray(new Vector3(0, 30, 0), new Vector3(0, -1, 0)))?.diameter).toBeCloseTo(13.5, 3);
  expect(p.diameter).toBeCloseTo(13.5, 3);
  expect(new Vector3(...p.point).distanceTo(new Vector3(0, 1, 0))).toBeLessThan(0.01);
});
test('pin cap and side, including a rotated pin', () => {
  const pin = new Surface(shape(new CylinderGeometry(3.5, 3.5, 10, 64).rotateZ(Math.PI / 2)));
  expect(pin.snap(new Vector3(5, 1, 0), new Vector3(1, 0, 0), 0.2).diameter).toBeCloseTo(7, 3);
  expect(pin.snap(new Vector3(1, 3.5, 0), new Vector3(0, 1, 0), 0.2).diameter).toBeCloseTo(7, 3);
});
test('300,000 triangles including index construction', () => {
  const source = shape(new SphereGeometry(10, 500, 301));
  expect(source.indices.length).toBe(900000);
  const start = performance.now();
  const scan = new Surface(source).scan(0.8);
  const ms = performance.now() - start;
  console.log('300k scan ms', ms);
  expect(scan.missed).toBe(0);
  expect(scan.thin.length).toBe(0);
  expect(ms).toBeLessThan(5000);
});
