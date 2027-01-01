/** The skin of a part while it is brushed: more points and triangles than it began with, and points that go elsewhere. */
import * as THREE from 'three';
import type { PartShape } from './partsView';

/** Screen colours to the linear light the shader works with, still one byte each. */
const LINEAR = Uint8Array.from({ length: 256 }, (_, i) => Math.round(255 * (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4)));
export function linear(c: Uint8Array): Uint8Array {
  const out = new Uint8Array(c.length);
  for (let i = 0; i < c.length; i++) out[i] = LINEAR[c[i]!]!;
  return out;
}

/**
 * Makes room for that many points and triangles, with some to spare: the shape that is shown keeps its numbers in larger lists from then on. That
 * copies all of a model while the page waits, so a shape that is brushed comes with room from the start (`withRoom` in livePicture.ts). True when it was needed.
 */
export function roomFor(g: THREE.BufferGeometry, shape: PartShape, used: { points: number; triangles: number }): boolean {
  const have = shape.positions.length / 3;
  shape.used = used;
  g.setDrawRange(0, 3 * used.triangles);
  if (used.points <= have && 3 * used.triangles <= shape.indices.length) return false;
  // What the graphics card holds goes with it, and is sent anew.
  g.dispose();
  const n = Math.max(have, Math.ceil(1.3 * used.points) + 5000), larger = <A extends Float32Array | Uint8Array>(a: A, w: number, fill: boolean): A => {
    const b = new (a.constructor as new (n: number) => A)(w * n);
    b.set(a);
    // Those not in use lie on the first one, so that the part does not look larger than it is.
    if (fill) for (let i = a.length; i < b.length; i++) b[i] = a[i % w]!;
    return b;
  };
  shape.positions = larger(shape.positions, 3, true);
  shape.normals = larger(shape.normals, 3, false);
  g.setAttribute('position', new THREE.BufferAttribute(shape.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(shape.normals, 3));
  if (shape.colours) { shape.colours = larger(shape.colours, 3, false); g.setAttribute('color', new THREE.BufferAttribute(linear(shape.colours), 3, true)); }
  if (shape.uv) { shape.uv = larger(shape.uv, 2, false); g.setAttribute('uv', new THREE.BufferAttribute(shape.uv, 2)); }
  if (g.hasAttribute('kept')) g.setAttribute('kept', new THREE.BufferAttribute(larger(g.getAttribute('kept').array as Uint8Array, 1, false), 1, false));
  const x = new Uint32Array(Math.max(shape.indices.length, 3 * (Math.ceil(1.3 * used.triangles) + 10000)));
  x.set(shape.indices);
  shape.indices = x;
  g.setIndex(new THREE.BufferAttribute(x, 1));
  return true;
}

/** Points went there: what is known of how large the shape is grows with them and does not shrink, as measuring all of it again takes long. */
export function reached(g: THREE.BufferGeometry, positions: Float32Array): void {
  const { boundingSphere: ball, boundingBox: box } = g, q = new THREE.Vector3();
  if (ball || box) for (let i = 0; i < positions.length; i += 3) { q.fromArray(positions, i); ball?.expandByPoint(q); box?.expandByPoint(q); }
}
