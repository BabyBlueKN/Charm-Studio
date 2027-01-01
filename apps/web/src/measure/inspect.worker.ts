import * as Comlink from 'comlink';
import { DoubleSide, Matrix4, Ray, Vector3 } from 'three';
import { transformToMatrix, triangles, type MeshNode } from '@charm-studio/document';
import type { Vec3 } from '@charm-studio/core';
import { around, webOf, type Ring } from './around';
import { Surface, type Reading, type Source, type Scan } from './surface';

const parts = new Map<string, Surface>();
const distance = (r: Reading) => new Vector3(...r.a.point).distanceTo(new Vector3(...r.b!.point));
const api = {
  load(solids: Source[], files: MeshNode[]) {
    for (const source of solids) parts.set(source.id, new Surface(source));
    for (const file of files) {
      const { positions, indices } = triangles(file);
      const matrix = new Matrix4().fromArray(transformToMatrix(file.transform)), v = new Vector3();
      for (let i = 0; i < positions.length; i += 3) v.fromArray(positions, i).applyMatrix4(matrix).toArray(positions, i);
      if (matrix.determinant() < 0) indices.reverse();
      parts.set(file.id, new Surface({ id: file.id, positions, indices }));
    }
    return parts.size;
  },
  pick(id: string | null, from: Vec3, direction: Vec3, tolerance: number, wall: boolean): Reading | null {
    const ray = new Ray(new Vector3(...from), new Vector3(...direction));
    if (id === null) {
      let nearest: Reading | null = null;
      for (const [key, part] of parts) {
        const a = part.opening(ray);
        if (a && (!nearest || ray.origin.distanceTo(new Vector3(...a.point)) < ray.origin.distanceTo(new Vector3(...nearest.a.point)))) nearest = { id: key, a };
      }
      return nearest;
    }
    const part = parts.get(id);
    if (!part) return null;
    const hit = part.tree.raycastFirst(ray, DoubleSide);
    if (!hit?.face) return null;
    const n = hit.face.normal;
    if (!wall) return { id, a: part.snap(hit.point, n, tolerance) };
    const exit = part.exit(hit.point, n);
    if (!exit?.across) return null;
    return { id, a: { point: hit.point.toArray(), normal: n.toArray(), kind: 'Face' }, b: { point: exit.point.toArray(), normal: exit.normal.toArray(), kind: 'Face' } };
  },
  /** What the rings need, for all parts, so that the first one does not keep the pointer waiting without a word. */
  rings(): void { for (const part of parts.values()) webOf(part); },
  /** The ring round what lies under the pointer. */
  around(id: string, point: Vec3): Ring | null {
    const part = parts.get(id);
    return part ? around(part, point) : null;
  },
  scan(limit: number) {
    const result: Scan = { thin: new Float32Array(), missed: 0 };
    const arrays: Float32Array[] = [];
    for (const part of parts.values()) {
      const { min, thin, missed } = part.scan(limit);
      result.missed += missed;
      if (min && (!result.min || distance(min) < distance(result.min))) result.min = min;
      arrays.push(thin);
    }
    result.thin = new Float32Array(arrays.reduce((s, a) => s + a.length, 0));
    let at = 0;
    for (const a of arrays) { result.thin.set(a, at); at += a.length; }
    return Comlink.transfer(result, [result.thin.buffer]);
  }
};
export type Inspect = typeof api;
Comlink.expose(api);
