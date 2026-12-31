/**
 * A part while it is posed (docs/design/POSE_TOOL.md): the graphics card bends it, so a model of a million triangles follows the pointer. The
 * same table and the same sums as `Pose.bent` in packages/mesh, which makes the exact shape once the pointer lets go.
 */
import * as THREE from 'three';
import type { Viewport } from './viewport';

export interface PosedShape {
  id: string;
  /** As it was before it was bent, in its own coordinates. */
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  colours?: Uint8Array | undefined;
  /** Three numbers a point: how far into the joint, how much painting counts, and what it says (`Pose.follow`). */
  follow: Float32Array;
  centre: readonly number[];
  middleWay: readonly number[];
}
export interface PosedTurn {
  softMm: number;
  turns: Float32Array;
  middles: Float32Array;
  /** How strongly what goes along is coloured, 0 to 1. */
  show: number;
  /** From the part to the world. */
  matrix: readonly number[];
}

const NAME = 'posed-part', STEPS = 32;
const HEAD = `attribute vec3 follow;
uniform vec3 poseCentre; uniform vec3 poseWay; uniform float poseSoft; uniform vec4 poseTurns[${STEPS + 1}]; uniform vec3 poseMiddles[${STEPS + 1}];
varying float vGoes;
float poseU; vec4 poseQ; vec3 poseM;
void poseAt() {
  poseU = mix(min(poseSoft, follow.x), follow.z * poseSoft, follow.y);
  float g = min(${STEPS}.0, ${STEPS}.0 * poseU / poseSoft), f = min(${STEPS - 1}.0, floor(g)); int i = int(f);
  poseQ = normalize(mix(poseTurns[i], poseTurns[i + 1], g - f)); poseM = mix(poseMiddles[i], poseMiddles[i + 1], g - f); vGoes = poseU / poseSoft;
}
vec3 poseTurn(vec3 v) { vec3 t = 2.0 * cross(poseQ.xyz, v); return v + poseQ.w * t + cross(poseQ.xyz, t); }
`;

/** Shows this one instead of the part; null shows the part again. */
export function setPosed(vp: Viewport, s: PosedShape | null): void {
  const old = vp.scene.getObjectByName(NAME) as THREE.Mesh | undefined;
  if (old) { vp.scene.remove(old); old.geometry.dispose(); (old.material as THREE.Material).dispose(); }
  const material = s && vp.lookOf(s.id);
  vp.hidePosed(material ? s.id : null);
  if (!s || !material) return;
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(s.positions, 3)).setAttribute('normal', new THREE.BufferAttribute(s.normals, 3)).setAttribute('follow', new THREE.BufferAttribute(s.follow, 3)).setIndex(new THREE.BufferAttribute(s.indices, 1));
  if (s.colours) g.setAttribute('color', new THREE.BufferAttribute(s.colours, 3, true));
  const uniforms = {
    poseCentre: { value: new THREE.Vector3().fromArray(s.centre as number[]) }, poseWay: { value: new THREE.Vector3().fromArray(s.middleWay as number[]) }, poseSoft: { value: 1 }, poseShow: { value: 0 },
    poseTurns: { value: Array.from({ length: STEPS + 1 }, () => new THREE.Vector4(0, 0, 0, 1)) }, poseMiddles: { value: Array.from({ length: STEPS + 1 }, () => new THREE.Vector3()) },
  };
  material.emissive?.set('#000000');
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = HEAD + shader.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nposeAt();\nobjectNormal = poseTurn(objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (poseU > 0.0) transformed = poseCentre + poseM + poseTurn(transformed - poseCentre - poseU * poseWay);');
    shader.fragmentShader = 'uniform float poseShow;\nvarying float vGoes;\n' + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.2, 0.9), poseShow * vGoes);');
  };
  material.customProgramCacheKey = () => 'posed-part';
  const mesh = new THREE.Mesh(g, material);
  mesh.name = NAME;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.userData = { uniforms };
  vp.scene.add(mesh);
  vp.requestRender();
}

/** Quick enough for every move of the pointer: only a small table goes to the graphics card. */
export function turnPosed(vp: Viewport, t: PosedTurn): void {
  const mesh = vp.scene.getObjectByName(NAME) as THREE.Mesh | undefined;
  if (!mesh) return;
  const u = mesh.userData.uniforms as Record<'poseSoft' | 'poseShow', { value: number }> & { poseTurns: { value: THREE.Vector4[] }; poseMiddles: { value: THREE.Vector3[] } };
  u.poseSoft.value = t.softMm;
  u.poseShow.value = t.show;
  u.poseTurns.value.forEach((v, i) => v.fromArray(t.turns, 4 * i));
  u.poseMiddles.value.forEach((v, i) => v.fromArray(t.middles, 3 * i));
  mesh.matrix.fromArray(t.matrix);
  mesh.updateMatrixWorld(true);
  vp.requestRender();
}

/** Something else goes along now. */
export function followPosed(vp: Viewport, follow: Float32Array): void {
  const mesh = vp.scene.getObjectByName(NAME) as THREE.Mesh | undefined, at = mesh?.geometry.getAttribute('follow') as THREE.BufferAttribute | undefined;
  if (!at || at.array.length !== follow.length) return;
  at.copyArray(follow);
  at.needsUpdate = true;
  vp.requestRender();
}
