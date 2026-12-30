/**
 * See through (CX-44): the model faded, so that what the plan does inside it shows. Planned cut faces are drawn over it in orange,
 * connectors (pegs) in cyan with their edges, both with depth testing off, after the model. Only draws: it never changes a part, and it
 * holds nothing on the graphics card while it is off.
 *
 * One joint by itself (`setFocus`, CX-57), as long as it is chosen: its parts faded, the others more, its connector in full colour in front
 * of them, its hole as an outline and the cut face in light green.
 */
import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { Vec3 } from '@charm-studio/core';

/** How the see-through view looks. The model's opacity while it is on, and the colours and opacities of what is drawn over it. */
export const SEE_INSIDE = {
  model: 0.25,
  cut: { colour: '#ff8a1f', opacity: 0.45, edge: { light: '#b4470a', dark: '#ffc48a' } },
  connector: { colour: '#1ccfe6', opacity: 0.55, edge: { light: '#0b6b7a', dark: '#9cf2ff' } },
  /** Drawn after the model (its parts are 0) and after every other helper of the view, in this order, so that sorting stays the same. */
  order: { cut: 8, cutEdge: 9, connector: 10, connectorEdge: 11 },
  /**
   * The chosen joint. The connector and its hole are each drawn in a bright colour with a dark outline: whatever lies behind, an orange
   * figure or a dark one, one of the two stands out from it by 3:1 or more (a test holds that). Drawn after all the rest.
   */
  focus: { others: 0.07, face: { colour: '#7ee08a', opacity: 0.4 }, plug: { colour: '#4be6ff', outline: '#04222a', px: 2 }, hole: { colour: '#ffd21f', outline: '#1d1600', px: 2, fill: 0.12 }, handle: { colour: '#ffffff', outline: '#10151f', px: 7, off: 26 }, order: 12 },
  /** How long the model takes to fade, ms; none with `prefers-reduced-motion`. */
  fadeMs: 160,
} as const;

/** A part of the view, as See through needs it. `connector`: a peg, drawn in cyan. */
export interface SeeItem {
  id: string;
  group: THREE.Object3D;
  skin: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  cut: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  connector: boolean;
}
/**
 * A cut the plan will make through a part, in the part's own place: flat along a plane (`normal`·p = `offset`) at the one place
 * nearest `point` (where the plan cuts; without it every place the plane goes through), or along a `loop` on its skin.
 */
export interface PlannedCut { part: string; plane?: { normal: Vec3; offset: number; point?: Vec3 }; loop?: readonly Vec3[] }
/**
 * What is drawn of a chosen joint. `near`: its parts. `parts`: the shape goes with this part, or halfway between these. `grab`: the plug can
 * be dragged over the plane through `at`, square to `way`.
 */
export interface FocusShape { kind: 'face' | 'plug' | 'hole'; parts: readonly string[]; positions: Float32Array; indices: Uint32Array }
export interface Focus { near: readonly string[]; shapes: readonly FocusShape[]; grab?: { at: Vec3; way: Vec3 }; /** The connector from its foot to its end, which gets a handle to lean it by. */ handle?: { base: Vec3; tip: Vec3; parts: readonly string[] } }
/** A cut face as worked out from a part's triangles: kept while the part and the cut stay the same, also while See through is off. */
type Face = ReturnType<typeof sectionOf>;

interface Overlay { part: string; fill: THREE.Mesh | null; edge: THREE.LineSegments | THREE.LineLoop }

export class SeeInside {
  /** Goes in the scene; holds everything drawn over the model. */
  readonly overlay = new THREE.Group();
  private on = false;
  /** The model's opacity now: 1 when not faded. */
  private fade = 1;
  private theme: 'light' | 'dark' = 'light';
  private items: SeeItem[] = [];
  private planned: readonly PlannedCut[] = [];
  private focus: Focus | null = null;
  private focused: { shape: FocusShape; objects: THREE.Object3D[] }[] = [];
  private readonly connectors = new Map<string, Overlay & { of: THREE.BufferGeometry }>();
  private readonly cuts = new Map<string, Overlay>();
  /** Cut faces worked out, by `cutKey`: plain arrays, nothing on the graphics card. */
  private readonly faces = new Map<string, Face>();

  constructor() {
    this.overlay.name = 'see-inside';
    this.overlay.visible = false;
  }

  get isOn(): boolean { return this.on; }
  /** The model's opacity now. */
  get level(): number { return this.fade; }
  /** The opacity the model fades to. */
  get target(): number { return this.on || this.focus ? SEE_INSIDE.model : 1; }
  get focusNow(): Focus | null { return this.focus; }
  /** What can be dragged of the chosen joint. */
  get plugs(): THREE.Object3D[] { return this.focus?.grab ? this.focused.filter((f) => f.shape.kind === 'plug').map((f) => f.objects[0]!) : []; }

  private readonly knob = this.makeKnob();
  private readonly knobFrom = new THREE.Vector3();
  /** The handle: a white ball a little past the end of the connector, as large on the screen however near the view is. */
  private makeKnob(): THREE.Group {
    const H = SEE_INSIDE.focus.handle, g = new THREE.Group(), ball = new THREE.SphereGeometry(1, 24, 16), basic = (colour: string) => new THREE.MeshBasicMaterial({ color: colour, transparent: true, depthTest: false, depthWrite: false });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8), basic(H.outline)), dark = new THREE.Mesh(ball, basic(H.outline)), light = new THREE.Mesh(ball, basic(H.colour));
    [stem, dark, light].forEach((o, i) => { o.renderOrder = SEE_INSIDE.focus.order + 8 + i; o.frustumCulled = false; });
    stem.onBeforeRender = dark.onBeforeRender = light.onBeforeRender = (renderer, _, camera) => {
      const at = this.handleAt(camera, renderer.domElement.clientHeight);
      if (!at) return;
      for (const [o, px] of [[dark, H.px + 2], [light, H.px]] as const) { o.matrixWorld.makeScale(1, 1, 1).scale(new THREE.Vector3().setScalar(px * at.perPx)).setPosition(at.at); }
      const long = at.at.clone().sub(this.knobFrom), length = long.length();
      stem.matrixWorld.compose(this.knobFrom.clone().addScaledVector(long, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), long.normalize()), new THREE.Vector3(at.perPx, length, at.perPx));
    };
    g.add(stem, dark, light);
    g.visible = false;
    return g;
  }
  /** Where the handle is now, in the scene, and how large a pixel is there. Null without one. */
  handleAt(camera: THREE.Camera, height: number): { at: THREE.Vector3; base: THREE.Vector3; perPx: number } | null {
    const h = this.focus?.handle, moved = h && this.placeOfParts(h.parts);
    if (!h || !moved || !(camera instanceof THREE.PerspectiveCamera)) return null;
    const base = new THREE.Vector3(...h.base).add(moved), tip = new THREE.Vector3(...h.tip).add(moved), deep = Math.max(1e-3, -tip.clone().applyMatrix4(camera.matrixWorldInverse).z), perPx = (2 * deep * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, height * camera.zoom);
    this.knobFrom.copy(tip);
    return { at: tip.clone().addScaledVector(tip.clone().sub(base).normalize(), SEE_INSIDE.focus.handle.off * perPx), base, perPx };
  }
  /** How far these parts are drawn from their place, together. Null when one is hidden. */
  private placeOfParts(parts: readonly string[]): THREE.Vector3 | null {
    const with_ = this.items.filter((i) => parts.includes(i.id) && i.group.visible), sum = new THREE.Vector3();
    with_.forEach((i) => sum.addScaledVector(i.group.position, 1 / parts.length));
    return with_.length === parts.length ? sum : null;
  }
  /** Shows one joint through its parts, or none. The caller fades the model to `target`. */
  setFocus(focus: Focus | null): void {
    this.focus = focus;
    const had = this.focused, list = focus?.shapes ?? [];
    this.focused = list.map((shape) => had.find((f) => f.shape === shape) ?? { shape, objects: this.drawShape(shape) });
    for (const f of had) if (!this.focused.includes(f)) this.freeObjects(f.objects);
    this.overlay.visible = this.on || !!focus;
    if (focus?.handle) this.overlay.add(this.knob); else this.knob.removeFromParent();
    this.update(this.items);
  }
  private drawShape({ kind, positions, indices }: FocusShape): THREE.Object3D[] {
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(positions, 3)), F = SEE_INSIDE.focus;
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    const lines = (colour: string, px: number, order: number, depthTest: boolean): LineSegments2 => {
      const edges = new THREE.EdgesGeometry(geometry, 30), g = new LineSegmentsGeometry().setPositions(edges.getAttribute('position').array as Float32Array);
      edges.dispose();
      const l = new LineSegments2(g, new LineMaterial({ color: colour, linewidth: px, transparent: true, depthTest, depthWrite: false }));
      l.renderOrder = order;
      return l;
    };
    const mesh = (material: THREE.Material, order: number): THREE.Mesh => { const m = new THREE.Mesh(geometry, material); m.renderOrder = order; return m; };
    let out: THREE.Object3D[];
    if (kind === 'face') out = [mesh(overlayFill(F.face.colour, F.face.opacity), F.order)];
    else if (kind === 'hole') out = [mesh(overlayFill(F.hole.colour, F.hole.fill), F.order + 1), lines(F.hole.outline, F.hole.px + 2.5, F.order + 5, true), lines(F.hole.colour, F.hole.px, F.order + 6, true)];
    else {
      geometry.computeVertexNormals();
      // Solid, and in front of the model: the depth of all that was drawn before is forgotten first.
      const fill = mesh(new THREE.MeshBasicMaterial({ color: F.plug.colour, transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), F.order + 3), hull = mesh(outline(F.plug.outline, F.plug.px + 1), F.order + 2);
      hull.onBeforeRender = (renderer) => renderer.clearDepth();
      out = [fill, hull, lines(F.plug.outline, F.plug.px, F.order + 4, true)];
    }
    this.overlay.add(...out);
    return out;
  }
  private freeObjects(list: readonly THREE.Object3D[]): void {
    for (const o of list) { o.removeFromParent(); (o as THREE.Mesh).geometry.dispose(); ((o as THREE.Mesh).material as THREE.Material).dispose(); }
  }

  setOn(on: boolean): void {
    this.on = on;
    this.overlay.visible = on || !!this.focus;
    if (!on) this.drop();
    this.update(this.items);
  }

  setTheme(theme: 'light' | 'dark'): void {
    this.theme = theme;
    for (const o of this.cuts.values()) (o.edge.material as THREE.LineBasicMaterial).color.set(SEE_INSIDE.cut.edge[theme]);
    for (const o of this.connectors.values()) (o.edge.material as THREE.LineBasicMaterial).color.set(SEE_INSIDE.connector.edge[theme]);
  }

  setPlanned(list: readonly PlannedCut[]): void {
    this.planned = list;
    this.update(this.items);
  }

  /** The model's opacity, 1 for not faded: its parts' skins and cut faces. */
  setLevel(level: number): void {
    this.fade = Math.min(1, Math.max(0, level));
    this.applyFade();
  }

  /** Brings what is drawn in line with the parts shown: call whenever they change, move, or are shown or hidden. */
  update(items: Iterable<SeeItem>): void {
    this.items = [...items];
    this.applyFade();
    const byId = new Map(this.items.map((i) => [i.id, i]));
    this.knob.visible = !!this.focus?.handle && !!this.placeOfParts(this.focus.handle.parts);
    for (const { shape, objects } of this.focused) {
      const with_ = shape.parts.map((k) => byId.get(k)).filter((i): i is SeeItem => !!i);
      for (const o of objects) {
        o.visible = with_.length === shape.parts.length && with_.every((i) => i.group.visible);
        o.position.set(0, 0, 0);
        for (const i of with_) o.position.addScaledVector(i.group.position, 1 / with_.length);
        if (with_[0]) o.quaternion.copy(with_[0].group.quaternion);
      }
    }
    if (!this.on) return;
    // Connectors: the part's own shape over it, and its edges. Kept while the shape stays the same.
    for (const [id, o] of this.connectors) {
      const item = byId.get(id);
      if (item?.connector && item.skin.geometry === o.of) continue;
      this.free(o);
      this.connectors.delete(id);
    }
    for (const item of this.items) {
      if (!item.connector || this.connectors.has(item.id)) continue;
      const fill = new THREE.Mesh(item.skin.geometry, overlayFill(SEE_INSIDE.connector.colour, SEE_INSIDE.connector.opacity));
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(item.skin.geometry, 30), overlayLine(SEE_INSIDE.connector.edge[this.theme]));
      fill.renderOrder = SEE_INSIDE.order.connector;
      edge.renderOrder = SEE_INSIDE.order.connectorEdge;
      fill.userData['shared'] = true; // the part's own geometry: not this view's to free
      this.overlay.add(fill, edge);
      this.connectors.set(item.id, { part: item.id, fill, edge, of: item.skin.geometry });
    }
    // Planned cuts: the face each makes through its part, worked out from the part's triangles.
    const wanted = new Map(this.planned.flatMap((c) => {
      const item = byId.get(c.part);
      return item ? [[cutKey(c, item), { c, item }] as const] : [];
    }));
    for (const [k, o] of this.cuts) if (!wanted.has(k)) { this.free(o); this.cuts.delete(k); }
    for (const k of this.faces.keys()) if (!wanted.has(k)) this.faces.delete(k);
    for (const [k, { c, item }] of wanted) {
      if (this.cuts.has(k)) continue;
      let o: Overlay | null = null;
      if (c.plane) {
        let face = this.faces.get(k);
        if (!face) this.faces.set(k, (face = sectionOf([item.skin.geometry, item.cut.geometry], c.plane.normal, c.plane.offset, c.plane.point)));
        if (face.edge.length) {
          const edgeGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(face.edge, 3));
          let fill: THREE.Mesh | null = null;
          if (face.indices.length) {
            const fillGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(face.positions, 3));
            fillGeo.setIndex(new THREE.BufferAttribute(face.indices, 1));
            fill = new THREE.Mesh(fillGeo, overlayFill(SEE_INSIDE.cut.colour, SEE_INSIDE.cut.opacity));
          }
          o = { part: c.part, fill, edge: new THREE.LineSegments(edgeGeo, overlayLine(SEE_INSIDE.cut.edge[this.theme])) };
        }
      } else if (c.loop && c.loop.length > 1) {
        const edgeGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(c.loop.flat(), 3));
        o = { part: c.part, fill: null, edge: new THREE.LineLoop(edgeGeo, overlayLine(SEE_INSIDE.cut.edge[this.theme])) };
      }
      if (!o) continue;
      if (o.fill) { o.fill.renderOrder = SEE_INSIDE.order.cut; this.overlay.add(o.fill); }
      o.edge.renderOrder = SEE_INSIDE.order.cutEdge;
      this.overlay.add(o.edge);
      this.cuts.set(k, o);
    }
    // Each overlay where its part is drawn now.
    for (const o of [...this.connectors.values(), ...this.cuts.values()]) {
      const item = byId.get(o.part)!;
      for (const m of [o.fill, o.edge]) if (m) {
        m.position.copy(item.group.position);
        m.quaternion.copy(item.group.quaternion);
        m.visible = item.group.visible;
      }
    }
  }

  /** What is drawn now, for tests and the dev hook. */
  counts(): { cuts: number; connectors: number; meshes: THREE.Object3D[]; faces: number } {
    return { cuts: this.cuts.size, connectors: this.connectors.size, meshes: [...this.overlay.children], faces: this.faces.size };
  }

  dispose(): void {
    // Off and empty, so that nothing asked of it afterwards (the view's last calls as it goes) builds anything again.
    this.on = false;
    this.focus = null;
    for (const f of this.focused) this.freeObjects(f.objects);
    this.focused = [];
    this.knob.removeFromParent();
    this.freeObjects(this.knob.children);
    this.overlay.visible = false;
    this.planned = [];
    this.drop();
    this.faces.clear();
    this.items = [];
    this.overlay.removeFromParent();
  }

  private applyFade(): void {
    // Parts that have nothing to do with the chosen joint stay out of the way.
    const faded = this.fade < 1, far = 1 - ((1 - this.fade) * (1 - SEE_INSIDE.focus.others)) / (1 - SEE_INSIDE.model);
    for (const item of this.items) for (const m of [item.skin.material, item.cut.material]) {
      if (m.transparent !== faded) {
        m.transparent = faded;
        m.depthWrite = !faded;
        // Both sides in one go: a large figure drawn twice turns too slowly.
        m.forceSinglePass = faded;
        m.needsUpdate = true;
      }
      m.opacity = this.focus && !this.focus.near.includes(item.id) ? Math.max(0, far) : this.fade;
    }
  }

  private drop(): void {
    for (const o of [...this.connectors.values(), ...this.cuts.values()]) this.free(o);
    this.connectors.clear();
    this.cuts.clear();
  }

  private free(o: Overlay): void {
    for (const m of [o.fill, o.edge]) if (m) {
      m.removeFromParent();
      if (!m.userData['shared']) m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}

const cutKey = (c: PlannedCut, item: SeeItem): string => `${c.part}|${item.skin.geometry.uuid}|${c.plane ? `${c.plane.normal.join(',')}|${c.plane.offset}|${c.plane.point?.join(',') ?? ''}` : `loop|${c.loop?.flat().join(',') ?? ''}`}`;
const overlayFill = (colour: string, opacity: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
/** The outline of a solid all round it: its far sides, pushed out by `px` as seen. */
const outline = (colour: string, px: number): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  side: THREE.BackSide, transparent: true, uniforms: { colour: { value: new THREE.Color(colour) }, px: { value: px } },
  vertexShader: `uniform float px;
void main() {
  vec4 eye = modelViewMatrix * vec4(position, 1.0);
  float perPx = -eye.z / (projectionMatrix[1][1] * 400.0);
  eye.xyz += normalize(normalMatrix * normal) * px * perPx;
  gl_Position = projectionMatrix * eye;
}`,
  fragmentShader: `uniform vec3 colour;
void main() {
  gl_FragColor = vec4(colour, 1.0);
  #include <colorspace_fragment>
}`,
});
const overlayLine = (colour: string): THREE.LineBasicMaterial => new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity: 1, depthTest: false, depthWrite: false });

type MeshLike = THREE.BufferGeometry | { positions: ArrayLike<number>; indices: ArrayLike<number> | null };

/**
 * Where a plane goes through closed triangle meshes: the face it cuts, as triangles, and its edge as pairs of points. The meshes are
 * taken together (a part's skin and its faces of cuts close each other), and points are joined where they meet within 0.01 µm.
 * Loops inside loops are holes. An edge that does not close is drawn, but nothing is filled inside it.
 *
 * `near`: only the one place there, as a plan cuts a part flat through the one place near its point (`pieceAt` in the mesh package):
 * the outer loop, with its holes, that the point lies inside when seen along the plane (the innermost such), else the loop nearest it.
 */
export function sectionOf(meshes: readonly MeshLike[], normal: Vec3, offset: number, near?: Vec3): { positions: Float32Array; indices: Uint32Array; edge: Float32Array } {
  const len = Math.hypot(...normal) || 1, nx = normal[0] / len, ny = normal[1] / len, nz = normal[2] / len, off = offset / len;
  const points = new Map<string, number[]>(), ends = new Map<string, number[]>(), segments: string[] = [], raw: number[] = [];
  const hit = (pos: ArrayLike<number>, a: number, b: number, da: number, db: number): string => {
    // Always from the same end, so that both triangles of an edge find the very same point.
    let ax = pos[3 * a]!, ay = pos[3 * a + 1]!, az = pos[3 * a + 2]!, bx = pos[3 * b]!, by = pos[3 * b + 1]!, bz = pos[3 * b + 2]!;
    if (ax > bx || (ax === bx && (ay > by || (ay === by && az > bz)))) {
      [ax, ay, az, bx, by, bz] = [bx, by, bz, ax, ay, az];
      [da, db] = [db, da];
    }
    const s = da / (da - db), x = ax + s * (bx - ax), y = ay + s * (by - ay), z = az + s * (bz - az), k = `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;
    if (!points.has(k)) points.set(k, [x, y, z]);
    return k;
  };
  for (const m of meshes) {
    const pos: ArrayLike<number> = 'positions' in m ? m.positions : (m.getAttribute('position')?.array ?? []), idx: ArrayLike<number> | null = 'positions' in m ? m.indices : (m.getIndex()?.array ?? null);
    const count = idx ? idx.length : pos.length / 3;
    const far = (v: number): number => {
      const d = nx * pos[3 * v]! + ny * pos[3 * v + 1]! + nz * pos[3 * v + 2]! - off;
      return d > -1e-9 && d < 1e-9 ? 1e-9 : d; // on the plane counts as above it, so that every edge is crossed once or not at all
    };
    for (let t = 0; t + 2 < count; t += 3) {
      const a = idx ? idx[t]! : t, b = idx ? idx[t + 1]! : t + 1, c = idx ? idx[t + 2]! : t + 2, da = far(a), db = far(b), dc = far(c);
      // A triangle is crossed on two of its sides or none: ab and bc, ab and ca, or bc and ca.
      const ab = da > 0 !== db > 0, bc = db > 0 !== dc > 0;
      if (!ab && !bc) continue;
      const h0 = ab ? hit(pos, a, b, da, db) : hit(pos, b, c, db, dc), h1 = ab && bc ? hit(pos, b, c, db, dc) : hit(pos, c, a, dc, da);
      if (h0 === h1) continue;
      const i = segments.length / 2;
      segments.push(h0, h1);
      for (const h of [h0, h1]) {
        const list = ends.get(h);
        if (list) list.push(i); else ends.set(h, [i]);
      }
      raw.push(...points.get(h0)!, ...points.get(h1)!);
    }
  }
  // Join the pieces into loops.
  const used = new Uint8Array(segments.length / 2), loops: number[][][] = [];
  for (let s0 = 0; s0 < used.length; s0++) {
    if (used[s0]) continue;
    used[s0] = 1;
    const start = segments[2 * s0]!, loop = [points.get(start)!];
    let at = segments[2 * s0 + 1]!, closed = false;
    for (let guard = 0; guard <= used.length; guard++) {
      if (at === start) { closed = true; break; }
      loop.push(points.get(at)!);
      const next = ends.get(at)!.find((j) => !used[j]);
      if (next === undefined) break;
      used[next] = 1;
      at = segments[2 * next] === at ? segments[2 * next + 1]! : segments[2 * next]!;
    }
    if (closed && loop.length >= 3) loops.push(loop);
  }
  // Flat on the plane, to tell holes from what is filled.
  const N = new THREE.Vector3(nx, ny, nz), u = N.clone().cross(Math.abs(nz) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0)).normalize(), w = N.clone().cross(u);
  const onPlane = (p: readonly number[]): THREE.Vector2 => new THREE.Vector2(u.x * p[0]! + u.y * p[1]! + u.z * p[2]!, w.x * p[0]! + w.y * p[1]! + w.z * p[2]!);
  const flat = loops.map((l) => l.map(onPlane));
  const depth = flat.map((l, i) => flat.reduce((d, o, j) => d + (j !== i && inside(l[0]!, o) ? 1 : 0), 0));
  const holesOf = (i: number): number[] => flat.map((_, j) => j).filter((j) => depth[j] === depth[i]! + 1 && inside(flat[j]![0]!, flat[i]!));
  let outers = flat.map((_, i) => i).filter((i) => depth[i]! % 2 === 0);
  if (near && loops.length) {
    const q = onPlane(near), around = outers.filter((i) => inside(q, flat[i]!)).sort((a, b) => depth[b]! - depth[a]!);
    // Inside none (on the rim, or in a hole): the loop nearest it, and the outer loop it belongs to.
    const nearest = around[0] ?? (() => {
      const j = flat.map((l, k) => [k, distanceTo(q, l)] as const).sort((a, b) => a[1] - b[1])[0]![0];
      return depth[j]! % 2 === 0 ? j : outers.filter((i) => depth[i] === depth[j]! - 1 && inside(flat[j]![0]!, flat[i]!))[0] ?? j;
    })();
    outers = depth[nearest]! % 2 === 0 ? [nearest] : [];
    if (!outers.length) return { positions: new Float32Array(), indices: new Uint32Array(), edge: Float32Array.from(loopEdges([loops[nearest]!])) };
  }
  const positions: number[] = [], indices: number[] = [], kept: number[][][] = [];
  for (const i of outers) {
    const holes = holesOf(i), base = positions.length / 3;
    for (const j of [i, ...holes]) {
      kept.push(loops[j]!);
      for (const p of loops[j]!) positions.push(p[0]!, p[1]!, p[2]!);
    }
    for (const f of THREE.ShapeUtils.triangulateShape(flat[i]!.slice(), holes.map((j) => flat[j]!.slice()))) indices.push(base + f[0]!, base + f[1]!, base + f[2]!);
  }
  // With `near` only the edge of what is kept; else every crossing, open ends among them.
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), edge: Float32Array.from(near && loops.length ? loopEdges(kept) : raw) };
}

/** Closed loops as pairs of points. */
function loopEdges(loops: readonly (readonly number[][])[]): number[] {
  const out: number[] = [];
  for (const l of loops) for (let i = 0; i < l.length; i++) out.push(...l[i]!, ...l[(i + 1) % l.length]!);
  return out;
}

/** How far a point is from a closed line, on the plane. */
function distanceTo(p: THREE.Vector2, loop: readonly THREE.Vector2[]): number {
  let best = Infinity;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const a = loop[j]!, b = loop[i]!, dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y));
  }
  return best;
}

/** Whether a point lies inside a closed line, by how often a ray from it crosses the line. */
function inside(p: THREE.Vector2, loop: readonly THREE.Vector2[]): boolean {
  let yes = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const a = loop[i]!, b = loop[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) yes = !yes;
  }
  return yes;
}
