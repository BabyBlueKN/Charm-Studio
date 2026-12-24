/** The cookie preview mesh (display only). */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildCookie } from '../src/cookieMesh';
import type { Poly2 } from '../src/viewport';

/** Area of the triangles lying in the plane z (the top cap). */
function capArea(geo: THREE.BufferGeometry, z: number): number {
  const pos = geo.getAttribute('position');
  const idx = geo.getIndex();
  const n = idx ? idx.count : pos.count;
  const v = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, idx ? idx.getX(i) : i);
  let a = 0;
  for (let i = 0; i < n; i += 3) {
    const p = v(i), q = v(i + 1), r = v(i + 2);
    if ([p, q, r].every((x) => Math.abs(x.z - z) < 1e-6)) a += new THREE.Vector3().subVectors(q, p).cross(new THREE.Vector3().subVectors(r, p)).length() / 2;
  }
  return a;
}
const area = (r: readonly (readonly [number, number])[]) => Math.abs(r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length]![1] - r[(i + 1) % r.length]![0] * p[1], 0) / 2);

// Regression (2026-12-11, owner report): the raised dough was bevelled by moving its outline
// inward, and script letters' hairline strokes folded over, so the dough covered most of a name.
describe('cookie preview mesh', () => {
  it('the raised dough is exactly the top regions, hairline letter strokes included', () => {
    const outer: [number, number][] = [[-30, -10], [30, -10], [30, 10], [-30, 10]];
    // A hairline stroke 0.03 mm wide, a zigzag like a script letter's join, and an ordinary letter.
    const hair: [number, number][] = [];
    for (let i = 0; i <= 20; i++) hair.push([-20 + i, (i % 2) * 2]);
    for (let i = 20; i >= 0; i--) hair.push([-20 + i, (i % 2) * 2 + 0.03]);
    const box: [number, number][] = [[5, -5], [12, -5], [12, 5], [5, 5]];
    const top: Poly2[] = [{ outer, holes: [hair, box] }];
    const want = area(outer) - area(hair) - area(box);
    const g = buildCookie({ id: 'c', key: 'k', outline: [{ outer, holes: [] }], top, thicknessMm: 6, imprintDepthMm: 2, colour: '#d9a066', imprintColour: '#6b3d1f', position: [0, 0, 0] });
    const raised = g.children[1] as THREE.Mesh;
    raised.geometry.computeBoundingBox();
    const got = capArea(raised.geometry, raised.geometry.boundingBox!.max.z);
    expect(got).toBeCloseTo(want, 3);
  });

  /** An outline with tight dips and bumps and a little rough, as around a picture's ears and hair. */
  const ragged = (seed: number): [number, number][] => {
    let x = seed;
    const next = () => (x = (x * 16807) % 2147483647) / 2147483647;
    const waves = Array.from({ length: 9 }, (_, k) => ({ n: 5 + 4 * k, a: (0.9 * next()) / (1 + 0.3 * k), t: 6.3 * next() }));
    return Array.from({ length: 2000 }, (_, i): [number, number] => {
      const t = (2 * Math.PI * i) / 2000, r = 22 + waves.reduce((sum, w) => sum + w.a * Math.sin(w.n * t + w.t), 0) + 0.03 * (next() - 0.5);
      return [r * Math.cos(t), r * Math.sin(t)];
    });
  };

  it('the dough has no hole where its rounded rim meets a tight curve of the outline', () => {
    const bare: string[] = [];
    for (let seed = 1; seed <= 4; seed++) {
      const outer = ragged(seed);
      const g = buildCookie({ id: 'c', key: 'k', outline: [{ outer, holes: [] }], top: [], thicknessMm: 6, imprintDepthMm: 2, colour: '#d9a066', imprintColour: '#6b3d1f', position: [0, 0, 0] });
      const geo = (g.children[0] as THREE.Mesh).geometry, pos = geo.getAttribute('position');
      geo.computeBoundingBox();
      const top = geo.boundingBox!.max.z, caps: number[][] = [];
      for (let i = 0; i < pos.count; i += 3) if ([0, 1, 2].every((k) => Math.abs(pos.getZ(i + k) - top) < 1e-6)) caps.push([0, 1, 2].flatMap((k) => [pos.getX(i + k), pos.getY(i + k)]));
      const covered = (px: number, py: number) => caps.some(([ax, ay, bx, by, cx, cy]) => {
        const d1 = (bx! - ax!) * (py - ay!) - (by! - ay!) * (px - ax!), d2 = (cx! - bx!) * (py - by!) - (cy! - by!) * (px - bx!), d3 = (ax! - cx!) * (py - cy!) - (ay! - cy!) * (px - cx!);
        return (d1 >= -1e-6 && d2 >= -1e-6 && d3 >= -1e-6) || (d1 <= 1e-6 && d2 <= 1e-6 && d3 <= 1e-6);
      });
      // Points well inside the outline: farther from it than the rim is wide.
      for (let i = 0; i < 2000; i += 20) for (const share of [0.55, 0.75, 0.88]) {
        const [x, y] = [outer[i]![0] * share, outer[i]![1] * share];
        if (outer.every((q) => Math.hypot(q[0] - x, q[1] - y) > 1.3) && !covered(x, y)) bare.push(`${seed}: ${x.toFixed(1)}, ${y.toFixed(1)}`);
      }
    }
    expect(bare).toEqual([]);
  });
});
