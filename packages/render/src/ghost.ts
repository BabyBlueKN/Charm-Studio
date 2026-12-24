/** What a change would look like, drawn over a stamp while a slider moves: the new shapes as a flat film with an edge. */
import * as THREE from 'three';
import type { Vec3 } from '@charm-studio/core';
import type { Viewport } from './viewport';

export interface GhostShape {
  /** The rings flat, outer first, for filling them. */
  flat: readonly (readonly (readonly [number, number])[])[];
  /** The same points in the world. */
  world: readonly (readonly Vec3[])[];
}

const NAME = 'line-ghost';

/** The colour of what is chosen, with a dark edge, so that it shows on a stamp of any colour. Draw these shapes instead of the last ones; null takes them away. */
export function setGhost(vp: Viewport, shapes: readonly GhostShape[] | null): void {
  const old = vp.scene.getObjectByName(NAME);
  if (old) {
    vp.scene.remove(old);
    old.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.LineSegments)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
  if (shapes?.length) {
    const points: number[] = [], faces: number[] = [], edges: number[] = [];
    for (const s of shapes) {
      const from = points.length / 3, [outer, ...holes] = s.flat.map((r) => r.map((q) => new THREE.Vector2(q[0], q[1])));
      let k = from;
      for (const ring of s.world) {
        ring.forEach((p, i) => { points.push(p[0], p[1], p[2]); edges.push(k + i, k + ((i + 1) % ring.length)); });
        k += ring.length;
      }
      for (const t of THREE.ShapeUtils.triangulateShape(outer!, holes)) faces.push(from + t[0]!, from + t[1]!, from + t[2]!);
    }
    const at = new THREE.BufferAttribute(new Float32Array(points), 3), look = { transparent: true, depthTest: false, depthWrite: false } as const;
    const fill = new THREE.BufferGeometry().setAttribute('position', at).setIndex(faces), edge = new THREE.BufferGeometry().setAttribute('position', at).setIndex(edges);
    const group = new THREE.Group().add(new THREE.Mesh(fill, new THREE.MeshBasicMaterial({ ...look, color: '#ff8a00', opacity: 0.85, side: THREE.DoubleSide })), new THREE.LineSegments(edge, new THREE.LineBasicMaterial({ ...look, color: '#2a1500' })));
    group.name = NAME;
    group.children.forEach((o) => { o.renderOrder = 13; });
    vp.scene.add(group);
  }
  vp.requestRender();
}
