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
  /** A shoulder: its skin, as `Pose.skinOf` in packages/mesh gives it. */
  skin?: PosedSkin | undefined;
}
/** `spots`: for each point its row in `parts`, or -1. `parts`: five vectors a row; the point moves by the sum of (each turn - no turn) x its vector. */
export interface PosedSkin { spots: Float32Array; parts: Float32Array }
export interface PosedTurn {
  softMm: number;
  turns: Float32Array;
  middles: Float32Array;
  /** A shoulder: the five turns less no turn, nine numbers each, column by column. */
  skinTurns?: Float32Array | undefined;
  /** So far into the joint nothing moves yet, mm. */
  leadMm: number;
  /** How strongly what goes along is coloured, 0 to 1. */
  show: number;
  /** From the part to the world. */
  matrix: readonly number[];
}

const NAME = 'posed-part', STEPS = 32, SKIN = 5, WIDE = 2045;
const HEAD = `attribute vec3 follow; attribute float spot;
uniform vec3 poseCentre; uniform vec3 poseWay; uniform float poseSoft; uniform vec4 poseTurns[${STEPS + 1}]; uniform vec3 poseMiddles[${STEPS + 1}];
uniform highp sampler2D poseSkin; uniform mat3 poseSteps[${SKIN}]; uniform float poseLead;
varying float vGoes;
float poseU; vec4 poseQ; vec3 poseM;
void poseAt() {
  poseU = mix(min(poseSoft, follow.x), follow.z * poseSoft, follow.y);
  float g = min(${STEPS}.0, ${STEPS}.0 * poseU / poseSoft), f = min(${STEPS - 1}.0, floor(g)); int i = int(f);
  poseQ = normalize(mix(poseTurns[i], poseTurns[i + 1], g - f)); poseM = mix(poseMiddles[i], poseMiddles[i + 1], g - f); vGoes = poseU / poseSoft;
}
vec3 poseTurn(vec3 v) { vec3 t = 2.0 * cross(poseQ.xyz, v); return v + poseQ.w * t + cross(poseQ.xyz, t); }
/** Where a point of the skin of a shoulder is; one that was only just painted goes by its own share until the skin is made again. */
vec3 poseMove(vec3 p) {
  if (poseLead >= 0.0 && poseU <= poseLead) return p;
  if (spot < 0.0 || poseU >= poseSoft) return poseCentre + poseM + poseTurn(p - poseCentre - poseU * poseWay);
  int i = int(spot) * ${SKIN}, w = i % ${WIDE}, h = i / ${WIDE};
  for (int k = 0; k < ${SKIN}; k++) p += poseSteps[k] * texelFetch(poseSkin, ivec2(w + k, h), 0).xyz;
  return p;
}
`;

/** Shows this one instead of the part; null shows the part again. */
export function setPosed(vp: Viewport, s: PosedShape | null): void {
  const old = vp.scene.getObjectByName(NAME) as THREE.Mesh | undefined;
  if (old) { vp.scene.remove(old); old.geometry.dispose(); (old.userData.uniforms.poseSkin.value as THREE.Texture | null)?.dispose(); (old.material as THREE.Material).dispose(); }
  const material = s && vp.lookOf(s.id);
  vp.hidePosed(material ? s.id : null);
  if (!s || !material) return;
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(s.positions, 3)).setAttribute('normal', new THREE.BufferAttribute(s.normals, 3)).setAttribute('follow', new THREE.BufferAttribute(s.follow, 3)).setIndex(new THREE.BufferAttribute(s.indices, 1));
  if (s.colours) g.setAttribute('color', new THREE.BufferAttribute(s.colours, 3, true));
  const uniforms = {
    poseCentre: { value: new THREE.Vector3().fromArray(s.centre as number[]) }, poseWay: { value: new THREE.Vector3().fromArray(s.middleWay as number[]) }, poseSoft: { value: 1 }, poseShow: { value: 0 },
    poseSkin: { value: null as THREE.DataTexture | null }, poseLead: { value: -1 }, poseSteps: { value: Array.from({ length: SKIN }, () => new THREE.Matrix3().multiplyScalar(0)) },
    poseTurns: { value: Array.from({ length: STEPS + 1 }, () => new THREE.Vector4(0, 0, 0, 1)) }, poseMiddles: { value: Array.from({ length: STEPS + 1 }, () => new THREE.Vector3()) },
  };
  material.emissive?.set('#000000');
  if (s.colours) { material.vertexColors = true; material.color.set('#ffffff'); }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = HEAD + shader.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nposeAt();\nobjectNormal = poseTurn(objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (poseU > 0.0) transformed = poseMove(transformed);');
    shader.fragmentShader = 'uniform float poseShow;\nvarying float vGoes;\n' + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.2, 0.9), poseShow * vGoes);');
  };
  material.customProgramCacheKey = () => 'posed-part';
  const mesh = new THREE.Mesh(g, material);
  mesh.name = NAME;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.userData = { uniforms };
  wear(mesh, s.skin);
  vp.scene.add(mesh);
  vp.requestRender();
}

/** The skin of a shoulder: three numbers for each point and step would be too much for every point, so those of the joint are in a table. */
function wear(mesh: THREE.Mesh, skin: PosedSkin | undefined): void {
  const u = mesh.userData.uniforms.poseSkin as { value: THREE.DataTexture | null }, points = mesh.geometry.getAttribute('position').count, spots = skin?.spots ?? new Float32Array(points).fill(-1);
  mesh.geometry.setAttribute('spot', new THREE.BufferAttribute(spots, 1));
  u.value?.dispose();
  const all = (skin?.parts.length ?? 0) / 3, high = Math.max(1, Math.ceil(all / WIDE)), out = new Float32Array(4 * WIDE * high);
  for (let i = 0; i < all; i++) { out[4 * i] = skin!.parts[3 * i]!; out[4 * i + 1] = skin!.parts[3 * i + 1]!; out[4 * i + 2] = skin!.parts[3 * i + 2]!; }
  u.value = new THREE.DataTexture(out, WIDE, high, THREE.RGBAFormat, THREE.FloatType);
  u.value.needsUpdate = true;
}

/** Quick enough for every move of the pointer: only a small table goes to the graphics card. */
export function turnPosed(vp: Viewport, t: PosedTurn): void {
  const mesh = vp.scene.getObjectByName(NAME) as THREE.Mesh | undefined;
  if (!mesh) return;
  const u = mesh.userData.uniforms as Record<'poseSoft' | 'poseShow' | 'poseLead', { value: number }> & { poseSteps: { value: THREE.Matrix3[] }; poseTurns: { value: THREE.Vector4[] }; poseMiddles: { value: THREE.Vector3[] } };
  u.poseSoft.value = t.softMm;
  u.poseShow.value = t.show;
  u.poseLead.value = t.skinTurns ? t.leadMm : -1;
  if (t.skinTurns) u.poseSteps.value.forEach((m, i) => m.fromArray(t.skinTurns!, 9 * i));
  u.poseTurns.value.forEach((v, i) => v.fromArray(t.turns, 4 * i));
  u.poseMiddles.value.forEach((v, i) => v.fromArray(t.middles, 3 * i));
  mesh.matrix.fromArray(t.matrix);
  mesh.updateMatrixWorld(true);
  vp.requestRender();
}

/** The skin of a shoulder that is softer now, or stiffer. */
export function wearPosed(vp: Viewport, skin: PosedSkin): void {
  const mesh = vp.scene.getObjectByName(NAME) as THREE.Mesh | undefined;
  if (!mesh || mesh.geometry.getAttribute('position').count !== skin.spots.length) return;
  wear(mesh, skin);
  vp.requestRender();
}
/** Other colors for the same points, light as the graphics card takes it. */
export function colourPosed(vp: Viewport, colours: Uint8Array): void {
  const mesh = vp.scene.getObjectByName(NAME) as THREE.Mesh | undefined, at = mesh?.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!at || at.array.length !== colours.length) return;
  at.copyArray(colours);
  at.needsUpdate = true;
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
