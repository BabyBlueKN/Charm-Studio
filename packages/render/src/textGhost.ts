/** Text on a model while it is typed, moved or turned: the letters as they will come out, and a thin line round them that shows which text is being changed. */
import * as THREE from 'three';
import type { Viewport } from './viewport';

export interface TextGhost {
  /** In the part's own coordinates. Without `letters` only the line is drawn: the letters are in the part already. */
  letters: { positions: Float32Array; indices: Uint32Array } | null;
  frame: Float32Array;
  /** From the part's coordinates to the world, column by column. */
  matrix: readonly number[];
  colour: string;
}

const NAME = 'text-ghost';

/** Draws this one instead of the last. With the same arrays only the place and the colour change, which is quick enough for every move of a pointer. */
export function setTextGhost(vp: Viewport, g: TextGhost | null): void {
  const old = vp.scene.getObjectByName(NAME);
  if (old && g && old.userData.letters === g.letters && old.userData.frame === g.frame) {
    old.matrix.fromArray(g.matrix);
    old.updateMatrixWorld(true);
    old.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.MeshStandardMaterial).color.set(g.colour); });
    return vp.requestRender();
  }
  if (old) {
    vp.scene.remove(old);
    old.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineLoop) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
  }
  if (g) {
    const group = new THREE.Group();
    group.name = NAME;
    group.userData = { letters: g.letters, frame: g.frame };
    group.matrixAutoUpdate = false;
    group.matrix.fromArray(g.matrix);
    if (g.letters?.indices.length) {
      const flat = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(g.letters.positions, 3)).setIndex(new THREE.BufferAttribute(g.letters.indices, 1));
      group.add(new THREE.Mesh(flat, new THREE.MeshStandardMaterial({ color: g.colour, roughness: 0.6, flatShading: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
    }
    if (g.frame.length) {
      const at = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(g.frame, 3));
      // Light over dark, so that it shows on a part of any colour.
      const dark = new THREE.LineLoop(at, new THREE.LineBasicMaterial({ color: '#10203a', transparent: true, opacity: 0.9 })), light = new THREE.LineLoop(at.clone(), new THREE.LineDashedMaterial({ color: '#ffffff', dashSize: 1.2, gapSize: 1.2 }));
      light.computeLineDistances();
      light.renderOrder = 1;
      group.add(dark, light);
    }
    vp.scene.add(group);
    group.updateMatrixWorld(true);
  }
  vp.requestRender();
}
