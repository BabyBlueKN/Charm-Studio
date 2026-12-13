import * as THREE from 'three';
import type { Vec3 } from '@charm-studio/core';

/** Sentinel in `faceGeometry` for triangles of the backing (no artwork entity). */
export const RELIEF_BACKING = 0xffffffff;

/**
 * A display-only relief preview from the kernel: triangle `t` belongs to feature
 * `faceGeometry[t]` (an index into the preview's contacts) or to the backing. Never exported.
 */
export interface ReliefMeshView {
  /** Changes whenever the mesh changes; colours alone can change without rebuilding. */
  key: string;
  positions: Float32Array;
  indices: Uint32Array;
  faceGeometry: Uint32Array;
  /** Colour per feature index (CSS colour); features without one use the backing colour. */
  colours: readonly string[];
  backingColour: string;
  position: Vec3;
}

/**
 * Unindexed copy of the mesh with one colour per triangle, so every feature can be tinted on its
 * own (shared vertices between features would otherwise blend). Flat normals per triangle.
 */
export function buildReliefMesh(v: ReliefMeshView): THREE.Mesh {
  const tris = v.indices.length / 3;
  if (!Number.isInteger(tris) || v.faceGeometry.length !== tris) throw new Error('Relief mesh and its feature map do not match');
  const pos = new Float32Array(tris * 9);
  for (let t = 0; t < tris; t++)
    for (let k = 0; k < 3; k++) {
      const i = v.indices[t * 3 + k]!;
      pos.set(v.positions.subarray(i * 3, i * 3 + 3), t * 9 + k * 3);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(tris * 9), 3));
  g.computeVertexNormals();
  g.computeBoundingBox();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, side: THREE.DoubleSide }));
  mesh.userData.faceGeometry = v.faceGeometry;
  mesh.userData.reliefKey = v.key;
  colourRelief(mesh, v.colours, v.backingColour);
  return mesh;
}

/** Repaint every triangle from its feature's colour (selection changes need no rebuild). */
export function colourRelief(mesh: THREE.Mesh, colours: readonly string[], backingColour: string): void {
  const map = mesh.userData.faceGeometry as Uint32Array;
  const attr = mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
  const cache = new Map<string, THREE.Color>();
  const col = (c: string) => cache.get(c) ?? cache.set(c, new THREE.Color(c)).get(c)!;
  const backing = col(backingColour);
  for (let t = 0; t < map.length; t++) {
    const f = map[t]!;
    const c = f === RELIEF_BACKING ? backing : colours[f] ? col(colours[f]) : backing;
    for (let k = 0; k < 3; k++) attr.setXYZ(t * 3 + k, c.r, c.g, c.b);
  }
  attr.needsUpdate = true;
}

/**
 * Feature index of a picked triangle, or null for the backing. Picking reports triangles in the
 * order of the geometry's index, which a BVH reorders; every original triangle keeps its three
 * consecutive vertices, so the first vertex number gives the original triangle.
 */
export function reliefFeatureAt(mesh: THREE.Mesh, faceIndex: number): number | null {
  const index = mesh.geometry.index;
  const tri = index ? (faceIndex * 3 < index.count ? Math.floor(index.getX(faceIndex * 3) / 3) : -1) : faceIndex;
  const f = (mesh.userData.faceGeometry as Uint32Array)[tri];
  return f === undefined || f === RELIEF_BACKING ? null : f;
}
