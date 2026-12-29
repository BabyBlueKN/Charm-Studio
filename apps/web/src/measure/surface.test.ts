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
test('slanted edges are not walls: a handle with sloped sides, and a stamp with sloped lines', () => {
  // Turned round shapes, their outline in steps of 0.3 mm: at such an edge a line straight in comes out through the side next to it.
  const turned = (outline: number[][]) => new Surface(shape(new LatheGeometry(outline.slice(1).flatMap(([x, y], i) => {
    const [u, v] = outline[i]!, n = Math.ceil(Math.hypot(x! - u!, y! - v!) / 0.3);
    return Array.from({ length: n }, (_, k) => new Vector2(u! + (k + 1) * (x! - u!) / n, v! + (k + 1) * (y! - v!) / n));
  }), 96)));
  const handle = turned([[0, 0], [16, 0], [18, 2], [9, 13], [11, 20], [9, 22], [0, 22]]).scan(0.8);
  expect(handle.thin.length).toBe(0);
  expect(new Vector3(...handle.min!.a.point).distanceTo(new Vector3(...handle.min!.b!.point))).toBeGreaterThan(3);
  // A plate of 3 mm with a raised ring, 1.5 mm wide above and 3.5 mm at its foot.
  const stamp = turned([[0, 0], [24, 0], [25, 1], [25, 2], [24, 3], [16.75, 3], [15.75, 5], [14.25, 5], [13.25, 3], [0, 3]]);
  expect(stamp.scan(0.8).thin.length).toBe(0);
  // One with a wall of 0.6 mm is still found.
  const wall = turned([[0, 0], [24, 0], [25, 1], [25, 3], [16.4, 3], [16.3, 6], [15.7, 6], [15.6, 3], [0, 3]]);
  expect(wall.scan(0.8).thin.length).toBeGreaterThan(0);
  // A pointed corner of 32 degrees, as inside a heart, is no wall. A fold of the mesh, far smaller than a print shows, is none either.
  const tip = new CylinderGeometry(1, 1, 17, 60), at = tip.getAttribute('position'), half = 6 * Math.tan(16 * Math.PI / 180), corners = [[0, 4], [half, -2], [-half, -2]];
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), z = at.getZ(i), k = Math.round((Math.atan2(x, z) / (2 * Math.PI) + 1) * 60) % 60, [u, v] = corners[Math.floor(k / 20)]!, [q, r] = corners[(Math.floor(k / 20) + 1) % 3]!, share = (k % 20) / 20;
    if (Math.hypot(x, z) > 0.5) at.setXYZ(i, u! + share * (q! - u!), at.getY(i), v! + share * (r! - v!));
  }
  const corner = new Surface(shape(tip)).scan(0.8);
  expect([corner.thin.length, corner.missed]).toEqual([0, 0]);
  const fold = shape(new BoxGeometry(12, 11, 5), new BoxGeometry(0.005, 0.005, 0.002).translate(0, 0, 4));
  fold.indices.subarray(36).reverse();
  expect(new Surface(fold).scan(0.8).thin.length).toBe(0);
  // As thick as the limit is not thinner.
  expect(new Surface(shape(new BoxGeometry(12, 11, 0.8).rotateX(0.58))).scan(0.8).thin.length).toBe(0);
});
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
  // Computing time, not the clock: a busy computer is not a slow check.
  const start = process.cpuUsage();
  const scan = new Surface(source).scan(0.8);
  const { user, system } = process.cpuUsage(start), ms = (user + system) / 1000;
  console.log('300k scan ms', ms);
  expect(scan.missed).toBe(0);
  expect(scan.thin.length).toBe(0);
  expect(ms).toBeLessThan(5000);
});
