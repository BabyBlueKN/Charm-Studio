/**
 * The lines of a sliced plate in 3D, up to a layer (W-65). All lines lie on the graphics card in the order they are printed, so that another
 * layer only means another number of them. It only draws; what the lines are is worked out before (apps/web/src/printing/shownLayers.ts).
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { beforeMoving, depthOf, depthToTurn, turnRoundDepth } from './steadyView';
import { GROUND } from './themeColours';

export interface LinesShown {
  /** x and y of the start and the end of each line, mm. */
  xy: Float32Array;
  /** Top of each line above the plate, mm. */
  z: Float32Array;
  /** Width and height of each, thousandths of a mm. */
  size: Uint16Array;
  /** Four for each: the number of its kind and of its filament, then two that are not used. */
  look: Uint8Array;
}
export interface PlateLines {
  lines: LinesShown;
  layers: readonly { from: number; to: number }[];
  /** Of a large plate: what is drawn while something moves. */
  outside: { lines: LinesShown; to: Uint32Array } | null;
  box: { min: readonly [number, number, number]; max: readonly [number, number, number] };
}
export interface LineColours { by: 'kind' | 'filament'; kinds: readonly string[]; filaments: readonly string[] }

const MOST_KINDS = 16, MOST_FILAMENTS = 64;
/** After the last move, ms: then a large plate is drawn whole again. */
const REST_MS = 180;

const VERTEX = `precision highp float; precision highp int;
uniform mat4 projectionMatrix, viewMatrix; uniform vec3 kinds[${MOST_KINDS}], filaments[${MOST_FILAMENTS}], ground; uniform int by, first; uniform float fade;
in vec3 position; in vec4 ends; in float top; in vec2 size; in vec4 look; out vec3 colour;
void main() {
  vec2 way = ends.zw - ends.xy; way /= max(length(way), 1e-5);
  vec2 side = vec2(-way.y, way.x);
  // x: start or end; y: across; z: down from the top. A roof, so that lines beside each other can be told apart.
  vec3 at = vec3(mix(ends.xy, ends.zw, position.x) + side * position.y * size.x * .0005, top + position.z * size.y * .001);
  vec3 out_ = normalize(vec3(side * position.y, position.y == 0. ? 1. : .35));
  vec3 own = by == 1 ? filaments[int(look.y + .5) % ${MOST_FILAMENTS}] : kinds[int(look.x + .5) % ${MOST_KINDS}];
  // Black keeps some light and shade.
  colour = (own * .88 + .09) * (.5 + .55 * max(0., dot(out_, normalize(vec3(.35, -.5, .8)))));
  if (gl_InstanceID < first) colour = mix(colour, ground, fade);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}`;
const FRAGMENT = 'precision mediump float; in vec3 colour; out vec4 shown; void main() { shown = vec4(colour, 1.); }';

type Beads = THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;

export class LayersView {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(35, 1, 0.5, 5000);
  private readonly controls: OrbitControls;
  private readonly stopLaying: () => void;
  private readonly plate = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true }));
  private readonly resize: ResizeObserver;
  /** The same for all beads. `first` is each one's own. */
  private readonly shared = { kinds: { value: colours([], MOST_KINDS) }, filaments: { value: colours([], MOST_FILAMENTS) }, by: { value: 0 }, fade: { value: 0 }, ground: { value: new THREE.Vector3() } };
  private data: PlateLines | null = null;
  private all: Beads | null = null;
  private outside: Beads | null = null;
  /** The layer on top with all its lines, while the rest is only seen from outside. */
  private last: Beads | null = null;
  private layer = 0;
  private theme: 'light' | 'dark' = 'light';
  private size = '';
  /** Something has been in view: from then on it stays as it was turned. */
  private seen = false;
  private moving = false;
  private rest: ReturnType<typeof setTimeout> | undefined;
  private frame = 0;
  private gone = false;
  /** Round the place that is shown, over everything. */
  private readonly ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringPicture(), depthTest: false, depthWrite: false, transparent: true }));
  private flying = 0;

  /** `twoFingers`: one finger is left to the page, for going through the layers; two turn and zoom. */
  constructor(private readonly host: HTMLElement, private readonly how: { twoFingers?: boolean } = {}) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const canvas = this.renderer.domElement;
    canvas.className = 'layers-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', 'The layers in 3D. Drag or use the arrow keys to turn them, scroll or use plus and minus to zoom.');
    host.appendChild(canvas);
    this.camera.up.set(0, 0, 1);
    this.ring.visible = false;
    this.ring.renderOrder = 1;
    this.scene.add(this.plate, this.ring);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.zoomToCursor = true;
    if (how.twoFingers) {
      this.controls.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE };
      canvas.setAttribute('aria-label', 'The layers in 3D. Two fingers turn and zoom them, one finger goes through the layers.');
    }
    this.controls.addEventListener('change', this.onTurn);
    this.stopLaying = beforeMoving(host, canvas, [1, 2], (at) => this.layTurn(at));
    // Whoever takes hold of the view has it.
    this.controls.addEventListener('start', this.land);
    canvas.addEventListener('keydown', this.onKey);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
    this.resize = new ResizeObserver(() => this.fitCanvas());
    this.resize.observe(host);
    this.setTheme('light');
    this.fitCanvas();
  }

  setTheme(theme: 'light' | 'dark'): void {
    this.theme = theme;
    const ground = GROUND[theme];
    this.scene.background = new THREE.Color(ground);
    this.shared.ground.value.copy(shown(ground));
    this.drawPlate();
    this.draw();
  }

  /** The plate below, its front left corner at 0, 0. */
  setPlate(widthMm: number, depthMm: number): void {
    this.size = `${widthMm} ${depthMm}`;
    this.drawPlate();
    this.draw();
  }

  /** Other lines. `fit`: seen from the front again, else the view stays as it was turned. */
  setLines(data: PlateLines | null, fit: boolean): void {
    for (const b of [this.all, this.outside, this.last]) if (b) this.free(b);
    this.all = this.outside = this.last = null;
    this.data = data;
    if (data) {
      this.all = this.beads(data.lines);
      if (data.outside) this.outside = this.beads(data.outside.lines);
      this.layer = Math.min(this.layer, data.layers.length - 1);
      this.place();
      if (fit || !this.seen) this.fit();
      this.seen = true;
    }
    this.draw();
  }

  /** Everything up to and with this layer, counted from 0. Those below it are a little paler, but not when all is printed. */
  setLayer(layer: number): void {
    if (!this.data) return;
    const to = Math.max(0, Math.min(this.data.layers.length - 1, layer));
    if (to === this.layer) return;
    this.layer = to;
    this.onMove();
    this.place();
    this.draw();
  }

  setColours({ by, kinds, filaments }: LineColours): void {
    this.shared.by.value = by === 'filament' ? 1 : 0;
    this.shared.kinds.value = colours(kinds, MOST_KINDS);
    this.shared.filaments.value = colours(filaments, MOST_FILAMENTS);
    this.draw();
  }

  /** All lines in view, from the front and above. */
  fit(): void {
    if (!this.data) return;
    const { min, max } = this.data.box, box = new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max)), ball = box.getBoundingSphere(new THREE.Sphere()), radius = Math.max(5, ball.radius);
    const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), way = (this.how.twoFingers ? new THREE.Vector3(0.25, -1, 0.95) : new THREE.Vector3(0.35, -1, 0.7)).normalize();
    // As near as every corner of the lines allows, with a little room: more on a computer, where the colours are explained on the picture.
    const right = new THREE.Vector3().crossVectors(this.camera.up, way).normalize(), up = new THREE.Vector3().crossVectors(way, right), p = new THREE.Vector3(), room = this.how.twoFingers ? 1.08 : 1.2;
    let far = 5 / half;
    for (let k = 0; k < 8; k++) {
      p.set(k & 1 ? max[0] : min[0], k & 2 ? max[1] : min[1], k & 4 ? max[2] : min[2]).sub(ball.center);
      far = Math.max(far, p.dot(way) + (room * Math.max(Math.abs(p.dot(up)), Math.abs(p.dot(right)) / this.camera.aspect)) / half);
    }
    this.controls.target.copy(ball.center);
    this.camera.position.copy(ball.center).addScaledVector(way, far);
    this.camera.near = Math.max(0.1, radius / 100);
    this.camera.far = radius * 40 + 1000;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.draw();
  }

  /** Turns to a place, comes near and puts a ring round it; null takes the ring away. `mm`: how far the place reaches. */
  showPlace(place: { at: readonly [number, number, number]; mm: number } | null): void {
    this.land();
    this.ring.visible = !!place;
    if (!place || !this.data) return this.draw();
    const { min, max } = this.data.box, to = new THREE.Vector3(...place.at), wide = Math.max(1.5, 1.35 * place.mm);
    this.ring.position.copy(to);
    this.ring.scale.setScalar(2 * wide);
    // From the side of the plate it lies on, and from above: what is printed in the layer that is shown lies open there.
    const side = new THREE.Vector3(to.x - (min[0] + max[0]) / 2, to.y - (min[1] + max[1]) / 2, 0), now = this.camera.position.clone().sub(this.controls.target).setZ(0);
    if (side.length() < 0.15 * Math.hypot(max[0] - min[0], max[1] - min[1])) side.copy(now.lengthSq() > 1e-6 ? now : new THREE.Vector3(0.35, -1, 0));
    const from = side.normalize().setZ(0.85).normalize(), far = Math.max(28, (2.6 * wide) / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) / Math.min(1, this.camera.aspect)), eye = to.clone().addScaledVector(from, far);
    this.camera.near = Math.min(this.camera.near, far / 100);
    this.camera.updateProjectionMatrix();
    const start = performance.now(), target = this.controls.target.clone(), place0 = this.camera.position.clone(), ms = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350;
    const step = (): void => {
      const t = ms ? Math.min(1, (performance.now() - start) / ms) : 1, k = t * t * (3 - 2 * t);
      this.controls.target.lerpVectors(target, to, k);
      this.camera.position.lerpVectors(place0, eye, k);
      this.controls.update();
      this.draw();
      this.flying = t < 1 && !this.gone ? requestAnimationFrame(step) : 0;
    };
    step();
  }
  private readonly land = (): void => {
    cancelAnimationFrame(this.flying);
    this.flying = 0;
  };
  /** Where the ring is in the picture, px, and how far the eye is from it; null without one. For tests. */
  ringAt(): { x: number; y: number; far: number } | null {
    if (!this.ring.visible) return null;
    this.camera.updateMatrixWorld();
    const p = this.ring.position.clone().project(this.camera);
    return { x: ((p.x + 1) / 2) * this.host.clientWidth, y: ((1 - p.y) / 2) * this.host.clientHeight, far: this.camera.position.distanceTo(this.ring.position) };
  }

  /** What lies on the graphics card, and how long a picture takes when it is waited for, ms, and how much of it is not background. For tests and measurements. */
  measure(): { geometries: number; lines: number; ms: number; share: number } {
    const gl = this.renderer.getContext(), t = performance.now();
    this.render();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    const ms = performance.now() - t, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(4 * w * h);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let other = 0;
    for (let i = 0; i < px.length; i += 4) if (Math.abs(px[i]! - px[0]!) + Math.abs(px[i + 1]! - px[1]!) + Math.abs(px[i + 2]! - px[2]!) > 24) other++;
    return { geometries: this.renderer.info.memory.geometries, lines: [this.all, this.outside, this.last].reduce((n, b) => n + (b?.visible ? b.geometry.instanceCount : 0), 0), ms, share: other / (w * h) };
  }

  dispose(): void {
    this.gone = true;
    this.land();
    this.ring.material.map?.dispose();
    this.ring.material.dispose();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.rest);
    this.resize.disconnect();
    this.setLines(null, false);
    this.plate.geometry.dispose();
    this.plate.material.dispose();
    this.stopLaying();
    this.controls.dispose();
    this.renderer.dispose();
    // Not when the browser gets round to it: a large plate takes hundreds of megabytes there.
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  /* ---------------------------------------------------------------- inside */

  private beads(l: LinesShown): Beads {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, -0.5, 1, -1, -0.5, 0, 0, 0, 1, 0, 0, 0, 1, -0.5, 1, 1, -0.5], 3));
    g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5]);
    g.setAttribute('ends', new THREE.InstancedBufferAttribute(l.xy, 4));
    g.setAttribute('top', new THREE.InstancedBufferAttribute(l.z, 1));
    g.setAttribute('size', new THREE.InstancedBufferAttribute(l.size, 2));
    g.setAttribute('look', new THREE.InstancedBufferAttribute(l.look, 4));
    g.instanceCount = 0;
    const m = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide, uniforms: { ...this.shared, first: { value: 0 } } }));
    m.frustumCulled = false;
    this.scene.add(m);
    return m;
  }
  private free(b: Beads): void {
    b.removeFromParent();
    b.geometry.dispose();
    b.material.dispose();
  }

  /** How many lines of what are drawn now. */
  private place(): void {
    const { data, all, outside } = this;
    if (!data || !all) return;
    const { from, to } = data.layers[this.layer]!, few = !!outside && this.moving;
    this.shared.fade.value = this.layer === data.layers.length - 1 ? 0 : 0.28;
    all.visible = !few;
    all.geometry.instanceCount = to;
    all.material.uniforms['first']!.value = from;
    if (this.last) this.free(this.last);
    this.last = null;
    if (!outside) return;
    outside.visible = few;
    if (!few) return;
    const below = this.layer ? data.outside!.to[this.layer - 1]! : 0, { xy, z, size, look } = data.lines;
    outside.geometry.instanceCount = below;
    outside.material.uniforms['first']!.value = below;
    this.last = this.beads({ xy: xy.subarray(4 * from, 4 * to), z: z.subarray(from, to), size: size.subarray(2 * from, 2 * to), look: look.subarray(4 * from, 4 * to) });
    this.last.geometry.instanceCount = to - from;
  }

  /** Something moves: a large plate is drawn from outside only until it rests. */
  private onMove(): void {
    if (!this.outside) return;
    clearTimeout(this.rest);
    this.moving = true;
    this.rest = setTimeout(() => {
      this.moving = false;
      this.place();
      this.draw();
    }, REST_MS);
  }
  private readonly onTurn = (): void => {
    const was = this.moving;
    this.onMove();
    if (this.moving !== was) this.place();
    this.draw();
  };
  private readonly onRestored = (): void => this.draw();

  /** The view turns round a point as deep as the print under the pointer, so that zooming and moving stay as quick from close by. */
  private layTurn([x, y]: readonly [number, number]): void {
    if (!this.data) return;
    const { min, max } = this.data.box, box = new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max));
    turnRoundDepth(this.camera, this.controls, depthToTurn(this.camera, box, () => {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((2 * x) / this.host.clientWidth - 1, 1 - (2 * y) / this.host.clientHeight), this.camera);
      const hit = box.containsPoint(this.camera.position) ? null : ray.ray.intersectBox(box, new THREE.Vector3());
      return hit ? depthOf(this.camera, hit) : Infinity;
    }));
  }
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const turn = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], zoom = { '+': 1 / 1.15, '=': 1 / 1.15, '-': 1.15 }[e.key];
    if (!turn && !zoom) return;
    e.preventDefault();
    e.stopPropagation();
    this.land();
    if (zoom) this.layTurn([this.host.clientWidth / 2, this.host.clientHeight / 2]);
    const away = this.camera.position.clone().sub(this.controls.target);
    if (zoom) away.multiplyScalar(zoom);
    if (turn) {
      away.applyAxisAngle(this.camera.up, turn[0]! * 0.12);
      // Never over the top, where left and right would change places.
      const tall = away.angleTo(this.camera.up), to = Math.min(Math.PI - 0.05, Math.max(0.05, tall + turn[1]! * 0.12));
      away.applyAxisAngle(new THREE.Vector3().crossVectors(this.camera.up, away).normalize(), to - tall);
    }
    this.camera.position.copy(this.controls.target).add(away);
    this.controls.update();
  };

  private drawPlate(): void {
    const [w = 0, d = 0] = this.size.split(' ').map(Number), points: number[] = [], tints: number[] = [], dark = this.theme === 'dark', thin = new THREE.Color(dark ? '#2b2e30' : '#c5ccd8'), thick = new THREE.Color(dark ? '#85898c' : '#5b6577');
    const line = (x0: number, y0: number, x1: number, y1: number, c: THREE.Color): void => {
      points.push(x0, y0, -0.05, x1, y1, -0.05);
      tints.push(c.r, c.g, c.b, c.r, c.g, c.b);
    };
    if (w && d) {
      for (let x = (w / 2) % 20; x < w; x += 20) line(x, 0, x, d, thin);
      for (let y = (d / 2) % 20; y < d; y += 20) line(0, y, w, y, thin);
      for (const x of [0, w]) line(x, 0, x, d, thick);
      for (const y of [0, d]) line(0, y, w, y, thick);
    }
    this.plate.geometry.dispose();
    this.plate.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)).setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
  }

  private fitCanvas(): void {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.draw();
  }
  private draw(): void {
    if (!this.frame && !this.gone) this.frame = requestAnimationFrame(() => this.render());
  }
  private render(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    // Else a change of colours or of the layer may wait for another picture.
    for (const b of [this.all, this.outside, this.last]) if (b) b.material.uniformsNeedUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }
}

/** A pink ring with a white edge, seen on any colour of filament. */
function ringPicture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'), size = 256;
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (g) for (const [colour, wide] of [['#ffffff', 20], ['#d6256b', 11]] as const) {
    g.beginPath();
    g.arc(size / 2, size / 2, size / 2 - 12, 0, 2 * Math.PI);
    g.lineWidth = wide;
    g.strokeStyle = colour;
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** As it is on the screen: the shader does no colour maths of its own. */
function shown(hex: string): THREE.Vector3 {
  const n = /^#[0-9a-f]{6}$/i.test(hex) ? parseInt(hex.slice(1), 16) : 0x808080;
  return new THREE.Vector3((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}
const colours = (list: readonly string[], most: number): THREE.Vector3[] => Array.from({ length: most }, (_, i) => shown(list[i] ?? '#808080'));
