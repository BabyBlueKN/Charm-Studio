/**
 * What a click would take, lit up on a part under the pointer, and the points already put there (CX-56): drawn a hair's breadth before the
 * skin, never read by a click. Only draws.
 */
import * as THREE from 'three';
import { viewColours, type ViewColours } from '@charm-studio/defaults';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';

/** Triangles in the part's own place, and the line around them as pairs of points. */
export interface LitShape { positions: Float32Array; indices: Uint32Array; edge: Float32Array }
/** A point put on a part: to be taken, or to be left out. */
export interface LitPoint { at: readonly [number, number, number]; out: boolean; /** A place in the way of a cut, not a point that was put there. */ warn?: true }

export const LIT = { light: '#8b2cf5', add: '#1a8f49', out: '#c2255c', warn: '#b45309', unsure: '#f59e0b', other: '#2f6bff', pointPx: 18 } as const;
type Shader = { vertexShader: string; uniforms: Record<string, { value: unknown }> };
/** The flat view looks from far away (`PartsView.setFlat`): there a share of the way to the eye is this much smaller. Set before each drawing. */
export const PULL = { value: 1 };
/** Draws at this share of the way from the eye, so a hair's breadth before the skin. */
export const BEFORE = (share: number) => (shader: Shader): void => {
  shader.uniforms['pull'] = PULL;
  shader.vertexShader = 'uniform float pull;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\ngl_Position = projectionMatrix * vec4((1.0 - ${(1 - share).toFixed(6)} * pull) * mvPosition.xyz, 1.0);`);
};

/** A line on the skin, `px` wide, half a percent nearer than it is. `pairs`: each piece by its two ends. */
export function skinLine(pairs: ArrayLike<number>, colour: string, px: number, /** Seen through what stands up to so far before it, mm. */ deepMm = 0): LineSegments2 {
  const look = new LineMaterial({ color: colour, linewidth: px, transparent: true, depthWrite: false });
  look.onBeforeCompile = (shader) => { shader.uniforms['pull'] = PULL; shader.vertexShader = 'uniform float pull;\n' + shader.vertexShader.replace('gl_Position = clip;', `clip.z += (0.005 * pull + ${deepMm.toFixed(2)} / clip.w) * projectionMatrix[ 3 ][ 2 ];\ngl_Position = clip;`); };
  // Each depth is a drawing program of its own.
  look.customProgramCacheKey = () => `line ${deepMm.toFixed(2)}`;
  const l = new LineSegments2(new LineSegmentsGeometry().setPositions(Float32Array.from(pairs)), look);
  l.frustumCulled = false;
  return l;
}
/** The line of a seam, `px` wide, with its rim where it has one. The first is drawn first. */
export function seamLines(pairs: ArrayLike<number>, { seam, seamRim }: ViewColours, px: number, order: number): LineSegments2[] {
  const made = [...(seamRim ? [skinLine(pairs, seamRim, px + 2.5)] : []), skinLine(pairs, seam, px)];
  made.forEach((l, i) => { l.renderOrder = order + (i + 1 - made.length) / 2; });
  return made;
}
/** A round spot with a white rim and a plus, a minus or an exclamation mark on it, so that the two are told apart without their colours. */
function badge(colour: string, sign: '+' | '-' | '!'): THREE.Texture {
  const size = 64, c = document.createElement('canvas'), g = (c.width = c.height = size, c.getContext('2d'))!;
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(32, 32, 31, 0, 2 * Math.PI); g.fill();
  g.fillStyle = colour;
  g.beginPath(); g.arc(32, 32, 25, 0, 2 * Math.PI); g.fill();
  g.fillStyle = '#ffffff';
  if (sign !== '!') g.fillRect(17, 28, 30, 8);
  if (sign === '+') g.fillRect(28, 17, 8, 30);
  if (sign === '!') { g.fillRect(28, 14, 8, 22); g.fillRect(28, 41, 8, 8); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class LightUp {
  readonly group = new THREE.Group();
  /** What is chosen, what the pointer is on, and the points. */
  readonly chosen = new THREE.Group();
  readonly under = new THREE.Group();
  readonly points = new THREE.Group();
  private badges: THREE.Texture[] | null = null;
  private look: ViewColours = viewColours.light;
  private taken: LitShape | null = null;

  constructor() {
    this.group.name = 'light-up';
    this.group.add(this.chosen, this.under, this.points);
  }
  setTheme(theme: 'light' | 'dark'): void {
    this.look = viewColours[theme];
    if (this.taken) this.show(this.taken, true);
  }
  /** `chosen`: strong, with the line a cut would follow. */
  show(shape: LitShape | null, chosen = false): void {
    const into = chosen ? this.chosen : this.under;
    this.drop(into);
    if (chosen) this.taken = shape;
    if (!shape?.indices.length) return;
    const area = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(shape.positions, 3));
    area.setIndex(new THREE.BufferAttribute(shape.indices, 1));
    const fill = new THREE.MeshBasicMaterial({ color: LIT.light, transparent: true, opacity: chosen ? 0.6 : 0.35, depthWrite: false });
    fill.onBeforeCompile = BEFORE(chosen ? 0.999 : 0.9985);
    const mesh = new THREE.Mesh(area, fill), edge = chosen ? seamLines(shape.edge, this.look, 3.5, 6) : [skinLine(shape.edge, LIT.light, 2)];
    mesh.renderOrder = chosen ? 4 : 5;
    if (!chosen) edge[0]!.renderOrder = 7;
    into.add(mesh, ...edge);
  }
  put(list: readonly LitPoint[]): void {
    this.drop(this.points);
    for (const kind of [0, 1, 2]) {
      const some = list.filter((p) => (p.warn ? 2 : p.out ? 1 : 0) === kind);
      if (!some.length) continue;
      this.badges ??= [badge(LIT.add, '+'), badge(LIT.out, '-'), badge(LIT.warn, '!')];
      const at = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(some.flatMap((p) => p.at), 3));
      const look = new THREE.PointsMaterial({ map: this.badges[kind]!, size: LIT.pointPx, sizeAttenuation: false, transparent: true, depthWrite: false });
      look.onBeforeCompile = BEFORE(0.995);
      const marks = new THREE.Points(at, look);
      marks.renderOrder = 9;
      this.points.add(marks);
    }
  }
  private drop(group: THREE.Group): void {
    for (const c of [...group.children] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      c.geometry.dispose();
      c.material.dispose();
      c.removeFromParent();
    }
  }
  dispose(): void {
    this.drop(this.chosen);
    this.drop(this.under);
    this.drop(this.points);
    this.badges?.forEach((t) => t.dispose());
    this.badges = null;
  }
}
