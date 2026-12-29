/**
 * A line round the chosen part, in the views where its own colours must not change: the part once more in one colour, a little wider on the
 * screen, and of it only the side that faces away, so that it shows where it sticks out and never over the part. It has no shape of its own on
 * the graphics card.
 */
import * as THREE from 'three';
import { PULL } from './lightUp';

/** So much farther than the part, as a share of the way from the eye: where some of its skin is turned inside out, that covers it. */
const BEHIND = 0.004;

export class ChosenRim {
  readonly group = new THREE.Group();
  private on = false;
  private readonly wide = { value: 0 };
  private readonly view = { value: new THREE.Vector2(1, 1) };
  private readonly mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ side: THREE.BackSide }));
  private readonly empty = this.mesh.geometry;

  constructor() {
    this.group.name = 'chosen-rim';
    this.group.visible = false;
    this.group.add(this.mesh);
    this.mesh.frustumCulled = false;
    this.mesh.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { rimWide: this.wide, rimView: this.view, pull: PULL });
      shader.vertexShader = 'uniform float rimWide;\nuniform vec2 rimView;\nuniform float pull;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        gl_Position = projectionMatrix * vec4((1.0 + ${BEHIND.toFixed(6)} * pull) * mvPosition.xyz, 1.0);
        vec2 rimWay = (normalMatrix * normal).xy;
        if (dot(rimWay, rimWay) > 1e-8) gl_Position.xy += 2.0 * rimWide * normalize(rimWay) / rimView * gl_Position.w;`);
    };
  }
  /** Round this part, or round none. */
  round(part: { group: THREE.Object3D; skin: THREE.Mesh } | null, colour: string, px: number): void {
    this.on = !!part;
    // Lets go of the shape of a part that is gone.
    this.mesh.geometry = part?.skin.geometry ?? this.empty;
    if (!part) return;
    this.mesh.material.color.set(colour);
    this.wide.value = px;
    this.group.position.copy(part.group.position);
    this.group.quaternion.copy(part.group.quaternion);
  }
  /** Before each drawing: whether it may show, and the size of the view, px. */
  fit(may: boolean, wide: number, high: number): void {
    this.group.visible = this.on && may;
    this.view.value.set(Math.max(1, wide), Math.max(1, high));
  }
  dispose(): void {
    this.group.removeFromParent();
    this.empty.dispose();
    this.mesh.material.dispose();
  }
}
