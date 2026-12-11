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
});
