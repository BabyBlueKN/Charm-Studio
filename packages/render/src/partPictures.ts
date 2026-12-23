/**
 * Pictures of parts for a printed sheet, drawn beside the 3D view and without it: a drawing surface of its own that is never on the
 * screen, so the view, what is selected in it and how it is turned stay as they are. Without perspective, on white, with a line around
 * each part, so that a white part shows on white paper too.
 */
import * as THREE from 'three';
import type { Vec3 } from '@charm-studio/core';
import { FLAT_BELOW, linear, type PartShape } from './partsView';

export interface PictureItem { id: string; shape: PartShape; /** The colour of a part of a model without colours. */ tint: string }
export interface PicturePlace {
  id: string;
  /** Moved away from its own place by this, mm. */
  offset?: Vec3;
  /** Drawn faint: it only shows where the others go. */
  faint?: boolean;
  /** A thick line of this colour around it. */
  line?: string;
}
export interface PictureAsk {
  show: readonly PicturePlace[];
  /** From the parts to the eye. */
  way: Vec3;
  width: number;
  height: number;
  /** What has to be in the picture, when not all that is shown. `least`: at least this share of all that is shown, so that it can be told where it is. */
  frame?: { show: readonly PicturePlace[]; least: number };
  /** Draws only these of what is shown, at the size and place they have among all of it. */
  only?: readonly string[];
  /** Kept free around it, px: left and right, above and below. */
  margin?: readonly [number, number];
}
/** Which part is seen at each point of a picture: its place in `show` counted from 1, 0 for none. Rows from the top. It may be finer than the picture: `width` is its own. */
export interface PictureSeen { ids: Uint16Array; width: number; height: number; /** Where a point of the model is, in px of the picture as it was asked for. */ at(p: Vec3): [number, number] }

/** The faces of cuts: a colour that is seldom on a figure, and the same on every part. */
const CUT = '#d8d0c2';
/** Drawn this many times larger, then made smaller: smooth lines. */
const FINER = 2;
/** How far off the lights beside the eye are aimed, mm: far enough that they shine nearly along the look. */
const LAMP_MM = 80;
/** How much of a faint part is white. */
const FAINT = 0.62;
/** At most this many points of a part are looked at to find how large the picture has to be. */
const POINTS = 3000;

interface Held { skin: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; cut: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; group: THREE.Group; faint: { value: number }; number: THREE.ShaderMaterial; points: Float32Array }
interface Rect { x0: number; y0: number; x1: number; y1: number }

export class PartPictures {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera();
  private readonly held = new Map<string, Held>();
  private readonly surface: THREE.Texture | null;

  constructor(items: readonly PictureItem[], picture: ImageBitmap | null) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.scene.background = new THREE.Color('#ffffff');
    this.surface = picture && new THREE.Texture(picture);
    if (this.surface) Object.assign(this.surface, { flipY: false, colorSpace: THREE.SRGBColorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4, needsUpdate: true });
    // The light comes along with the eye and shines where it looks, so that a picture from behind or below is as bright as one from the front.
    // Aimed at the middle of the model instead, it would shine on the back of a part that lies on the far side of that.
    const sky = new THREE.HemisphereLight('#ffffff', '#a8a8a8', 1.6), key = new THREE.DirectionalLight('#ffffff', 1.5), side = new THREE.DirectionalLight('#ffffff', 0.5);
    sky.position.set(0, 0, 1);
    key.position.set(-0.5, 0.9, 1);
    side.position.set(1, 0.1, 0.8);
    this.camera.up.set(0, 0, 1);
    for (const { target } of [key, side]) target.position.set(0, 0, -LAMP_MM);
    this.camera.add(key, side, key.target, side.target);
    this.scene.add(sky, this.camera);
    for (const item of items) this.held.set(item.id, this.build(item));
  }

  dispose(): void {
    for (const h of this.held.values()) {
      for (const m of [h.skin, h.cut]) {
        m.geometry.dispose();
        m.material.dispose();
      }
      h.number.dispose();
    }
    this.surface?.dispose();
    this.renderer.dispose();
    // The browser keeps only so many of these: given back now, not when it gets round to it.
    this.renderer.forceContextLoss();
  }

  /** A picture, and what is seen where in it. */
  take(ask: PictureAsk): { canvas: HTMLCanvasElement; seen: PictureSeen } {
    const { width, height } = ask, w = width * FINER, h = height * FINER;
    this.aim(ask);
    this.renderer.setSize(w, h, false);
    this.renderer.render(this.scene, this.camera);
    const canvas = Object.assign(document.createElement('canvas'), { width, height }), c = canvas.getContext('2d', { willReadFrequently: true })!;
    c.imageSmoothingQuality = 'high';
    c.drawImage(this.renderer.domElement, 0, 0, width, height);
    const seen = this.numbers(ask, w, h);
    c.drawImage(outlines(seen, ask.show), 0, 0, width, height);
    return { canvas, seen };
  }
  /** Only what is seen where, as small as it is asked for: to choose a side to look from. */
  look(ask: PictureAsk): PictureSeen {
    this.aim(ask);
    return this.numbers(ask, ask.width, ask.height);
  }

  /* ---------------------------------------------------------------- inside */

  private build({ shape, tint }: PictureItem): Held {
    const g = new THREE.BufferGeometry(), c = new THREE.BufferGeometry(), painted = !!shape.colours || (!!shape.uv && !!this.surface), faint = { value: 0 };
    g.setAttribute('position', new THREE.BufferAttribute(shape.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(shape.normals, 3));
    if (shape.colours) g.setAttribute('color', new THREE.BufferAttribute(linear(shape.colours), 3, true));
    if (shape.uv) g.setAttribute('uv', new THREE.BufferAttribute(shape.uv, 2));
    g.setIndex(new THREE.BufferAttribute(shape.indices, 1));
    c.setAttribute('position', new THREE.BufferAttribute(shape.cut.positions, 3));
    c.setIndex(new THREE.BufferAttribute(shape.cut.indices, 1));
    const paler = (m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
      m.onBeforeCompile = (shader) => {
        shader.uniforms['faint'] = faint;
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float faint;')
          .replace('#include <colorspace_fragment>', '#include <colorspace_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), faint);');
      };
      return m;
    };
    const skin = new THREE.Mesh(g, paler(new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, flatShading: shape.indices.length / 3 < FLAT_BELOW, side: THREE.DoubleSide, vertexColors: !!shape.colours, map: shape.uv ? this.surface : null, color: painted ? '#ffffff' : tint })));
    const cut = new THREE.Mesh(c, paler(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, flatShading: true, side: THREE.DoubleSide, color: CUT }))), group = new THREE.Group();
    for (const m of [skin, cut]) m.frustumCulled = false;
    group.add(skin, cut);
    group.visible = false;
    this.scene.add(group);
    const all = [shape.positions, shape.cut.positions], n = (shape.positions.length + shape.cut.positions.length) / 3, step = Math.max(1, Math.ceil(n / POINTS)), points: number[] = [];
    for (const p of all) for (let i = 0; i < p.length / 3; i += step) points.push(p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!);
    // The farthest points always count, or a thin tip could be cut off.
    for (const p of all) for (let k = 0; k < 3; k++) {
      let lo = 0, hi = 0;
      for (let i = 0; i < p.length / 3; i++) {
        if (p[3 * i + k]! < p[3 * lo + k]!) lo = i;
        if (p[3 * i + k]! > p[3 * hi + k]!) hi = i;
      }
      if (p.length) for (const i of [lo, hi]) points.push(p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!);
    }
    const number = new THREE.ShaderMaterial({ uniforms: { id: { value: new THREE.Vector2() } }, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform vec2 id; void main() { gl_FragColor = vec4(id / 255.0, 0.0, 1.0); }', side: THREE.DoubleSide });
    return { skin, cut, group, faint, number, points: Float32Array.from(points) };
  }

  private aim({ show, way, frame, only, margin = [8, 8], width, height }: PictureAsk): void {
    for (const s of this.held.values()) s.group.visible = false;
    for (const p of show) {
      const s = this.held.get(p.id);
      if (!s) continue;
      s.group.visible = !only || only.includes(p.id);
      s.group.position.set(...(p.offset ?? [0, 0, 0]));
      s.faint.value = p.faint ? FAINT : 0;
    }
    const to = new THREE.Vector3(...way).normalize();
    // Straight from above there is no up: the front of the figure is then below.
    this.camera.up.set(0, Math.abs(to.z) > 0.99 ? 1 : 0, Math.abs(to.z) > 0.99 ? 0 : 1);
    this.camera.position.copy(to);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    let near = Infinity, far = -Infinity;
    const rect = (list: readonly PicturePlace[]): Rect => {
      const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      for (const { id, offset: [a, b, c] = [0, 0, 0] } of list) {
        const p = this.held.get(id)?.points ?? [];
        for (let i = 0; i < p.length; i += 3) {
          const x = p[i]! + a, y = p[i + 1]! + b, z = p[i + 2]! + c, u = x * right.x + y * right.y + z * right.z, v = x * up.x + y * up.y + z * up.z, d = x * to.x + y * to.y + z * to.z;
          if (u < r.x0) r.x0 = u;
          if (u > r.x1) r.x1 = u;
          if (v < r.y0) r.y0 = v;
          if (v > r.y1) r.y1 = v;
          if (d < near) near = d;
          if (d > far) far = d;
        }
      }
      return r;
    };
    const all = rect(show), f = frame ? rect(frame.show) : all, wide = width - 2 * margin[0], high = height - 2 * margin[1];
    // Mm for each point of the picture (px): so that all of the frame is in it, and enough of the rest.
    const holds = (r: Rect): number => Math.max((r.x1 - r.x0) / wide, (r.y1 - r.y0) / high, 1e-6), scale = Math.max(holds(f), frame ? frame.least * holds(all) : 0);
    // What is over goes to the side where there is more of the rest.
    const middle = (lo: number, hi: number, least: number, most: number, half: number): number => {
      const m = (lo + hi) / 2;
      return most - least <= 2 * half ? (least + most) / 2 : Math.min(Math.max(m, least + half), most - half);
    };
    const keep = (m: number, lo: number, hi: number, half: number): number => Math.min(Math.max(m, hi - half), lo + half);
    const x = keep(middle(f.x0, f.x1, all.x0, all.x1, (scale * wide) / 2), f.x0, f.x1, (scale * wide) / 2), y = keep(middle(f.y0, f.y1, all.y0, all.y1, (scale * high) / 2), f.y0, f.y1, (scale * high) / 2);
    Object.assign(this.camera, { left: x - (scale * width) / 2, right: x + (scale * width) / 2, bottom: y - (scale * height) / 2, top: y + (scale * height) / 2, near: 0, far: far - near + 2 });
    this.camera.position.copy(to).multiplyScalar(far + 1);
    this.camera.updateMatrixWorld();
    this.camera.updateProjectionMatrix();
  }

  private numbers({ show, width, height }: PictureAsk, w: number, h: number): PictureSeen {
    const target = new THREE.WebGLRenderTarget(w, h), raw = new Uint8Array(4 * w * h), ids = new Uint16Array(w * h), was = this.scene.background, kept: [Held, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial][] = [];
    show.forEach((p, i) => {
      const s = this.held.get(p.id);
      if (!s) return;
      (s.number.uniforms['id']!.value as THREE.Vector2).set((i + 1) & 255, (i + 1) >> 8);
      kept.push([s, s.skin.material, s.cut.material]);
      (s.skin as THREE.Mesh).material = (s.cut as THREE.Mesh).material = s.number;
    });
    this.scene.background = null;
    this.renderer.setClearColor(0, 0);
    try {
      this.renderer.setRenderTarget(target);
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
      this.renderer.readRenderTargetPixels(target, 0, 0, w, h, raw);
    } finally {
      this.renderer.setRenderTarget(null);
      this.scene.background = was;
      for (const [s, skin, cut] of kept) [s.skin.material, s.cut.material] = [skin, cut];
      target.dispose();
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const from = 4 * ((h - 1 - y) * w + x);
      ids[y * w + x] = raw[from]! + 256 * raw[from + 1]!;
    }
    const m = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    return { ids, width: w, height: h, at: (p) => { const v = new THREE.Vector3(...p).applyMatrix4(m); return [((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height]; } };
  }
}

/** The lines around the parts: thick where one was asked for, thin and grey between and around the others. */
function outlines({ ids, width: w, height: h }: PictureSeen, show: readonly PicturePlace[]): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), c = canvas.getContext('2d')!, thick = show.map((p) => p.line);
  const draw = (colour: string, size: number, is: (a: number, b: number) => boolean): void => {
    c.fillStyle = colour;
    const half = size >> 1;
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const at = y * w + x, a = ids[at]!, b = ids[at + 1]!, d = ids[at + w]!;
      if ((a !== b && is(a, b)) || (a !== d && is(a, d))) c.fillRect(x - half, y - half, size, size);
    }
  };
  const line = (id: number): string | undefined => (id ? thick[id - 1] : undefined);
  draw('rgb(92, 99, 112)', FINER, (a, b) => !line(a) && !line(b));
  for (const colour of new Set(thick)) if (colour) draw(colour, 3 * FINER, (a, b) => line(a) === colour || line(b) === colour);
  return canvas;
}

/**
 * For each part that is seen, a point well inside of what is seen of it, for a number or the end of a line: `room` is how far it is
 * from there to its edge, and `area` how much of it is seen, in points of the picture. Parts that are not seen are not in it.
 */
export function innermost({ ids, width: w, height: h }: Pick<PictureSeen, 'ids' | 'width' | 'height'>): Map<number, { x: number; y: number; room: number; area: number }> {
  const deep = new Uint16Array(w * h), sum = new Map<number, { x: number; y: number; n: number }>();
  const near = (at: number, other: number, inside: boolean): number => (inside && ids[other] === ids[at] ? deep[other]! + 1 : 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const at = y * w + x, id = ids[at]!;
    if (!id) continue;
    deep[at] = Math.min(near(at, at - 1, x > 0), near(at, at - w, y > 0), near(at, at - w - 1, x > 0 && y > 0), near(at, at - w + 1, x < w - 1 && y > 0));
    const s = sum.get(id) ?? { x: 0, y: 0, n: 0 };
    s.x += x;
    s.y += y;
    s.n++;
    sum.set(id, s);
  }
  const best = new Map<number, { x: number; y: number; room: number; score: number }>();
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const at = y * w + x, id = ids[at]!;
    if (!id) continue;
    const room = (deep[at] = Math.min(deep[at]!, near(at, at + 1, x < w - 1), near(at, at + w, y < h - 1), near(at, at + w + 1, x < w - 1 && y < h - 1), near(at, at + w - 1, x > 0 && y < h - 1)));
    const s = sum.get(id)!, score = room - 0.15 * Math.hypot(x - s.x / s.n, y - s.y / s.n), b = best.get(id);
    if (!b || score > b.score) best.set(id, { x, y, room, score });
  }
  return new Map([...best].map(([id, { x, y, room }]) => [id, { x, y, room, area: sum.get(id)!.n }]));
}
