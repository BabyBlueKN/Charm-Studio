/** A hole for hardware while it is placed or moved: its own shape seen through the part, and a line round its mouth. */
import * as THREE from 'three';
import type { Viewport } from './viewport';

export interface HoleGhost {
  /** In the part's own coordinates. */
  body: { positions: Float32Array; indices: Uint32Array };
  ring: Float32Array;
  /** From the part's coordinates to the world, column by column. */
  matrix: readonly number[];
  colour: string;
}
const NAME = 'hole-ghost';

/** Draws this one instead of the last; null: none. */
export function setHoleGhost(vp: Viewport, g: HoleGhost | null): void {
  const old = vp.scene.getObjectByName(NAME);
  if (!old && !g) return;
  if (old) {
    vp.scene.remove(old);
    old.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineLoop) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
  }
  if (g) {
    const group = new THREE.Group();
    group.name = NAME;
    group.matrixAutoUpdate = false;
    group.matrix.fromArray(g.matrix);
    const body = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(g.body.positions, 3)).setIndex(new THREE.BufferAttribute(g.body.indices, 1));
    const seen = new THREE.Mesh(body, new THREE.MeshBasicMaterial({ color: g.colour, transparent: true, opacity: 0.35, depthTest: false, side: THREE.DoubleSide })), edge = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(g.ring, 3)), new THREE.LineBasicMaterial({ color: g.colour, depthTest: false }));
    seen.renderOrder = 2; edge.renderOrder = 3;
    group.add(seen, edge);
    vp.scene.add(group);
    group.updateMatrixWorld(true);
  }
  vp.requestRender();
}
