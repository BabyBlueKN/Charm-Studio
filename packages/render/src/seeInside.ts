/**
 * See inside (CX-44): the model faded, so that what the plan does inside it shows. Planned cut faces are drawn over it in orange,
 * connectors (pegs) in cyan with their edges, both with depth testing off, after the model. Only draws: it never changes a part, and it
 * holds nothing on the graphics card while it is off.
 */
import * as THREE from 'three';
import type { Vec3 } from '@charm-studio/core';

/** How the see-through view looks. The model's opacity while it is on, and the colours and opacities of what is drawn over it. */
export const SEE_INSIDE = {
  model: 0.25,
  cut: { colour: '#ff8a1f', opacity: 0.45, edge: { light: '#b4470a', dark: '#ffc48a' } },
  connector: { colour: '#1ccfe6', opacity: 0.55, edge: { light: '#0b6b7a', dark: '#9cf2ff' } },
  /** Drawn after the model (its parts are 0) and after every other helper of the view, in this order, so that sorting stays the same. */
  order: { cut: 8, cutEdge: 9, connector: 10, connectorEdge: 11 },
  /** How long the model takes to fade, ms; none with `prefers-reduced-motion`. */
  fadeMs: 160,
} as const;

/** A part of the view, as See inside needs it. `connector`: a peg, drawn in cyan. */
export interface SeeItem {
  id: string;
  group: THREE.Object3D;
  skin: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  cut: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  connector: boolean;
}
/** A cut the plan will make through a part, in the part's own place: flat along a plane (`normal`·p = `offset`), or along a `loop` on its skin. */
export interface PlannedCut { part: string; plane?: { normal: Vec3; offset: number }; loop?: readonly Vec3[] }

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
  private readonly connectors = new Map<string, Overlay & { of: THREE.BufferGeometry }>();
  private readonly cuts = new Map<string, Overlay>();

  constructor() {
    this.overlay.name = 'see-inside';
    this.overlay.visible = false;
  }

  get isOn(): boolean { return this.on; }
  /** The model's opacity now. */
  get level(): number { return this.fade; }
  /** The opacity the model fades to. */
  get target(): number { return this.on ? SEE_INSIDE.model : 1; }

  setOn(on: boolean): void {
    this.on = on;
    this.overlay.visible = on;
    if (on) this.update(this.items);
    else this.drop();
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
    if (!this.on) return;
    const byId = new Map(this.items.map((i) => [i.id, i]));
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
    for (const [k, { c, item }] of wanted) {
      if (this.cuts.has(k)) continue;
      let o: Overlay | null = null;
      if (c.plane) {
        const face = sectionOf([item.skin.geometry, item.cut.geometry], c.plane.normal, c.plane.offset);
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
  counts(): { cuts: number; connectors: number; meshes: THREE.Object3D[] } {
    return { cuts: this.cuts.size, connectors: this.connectors.size, meshes: [...this.overlay.children] };
  }

  dispose(): void {
    this.drop();
    this.items = [];
    this.overlay.removeFromParent();
  }

  private applyFade(): void {
    const faded = this.fade < 1;
    for (const item of this.items) for (const m of [item.skin.material, item.cut.material]) {
      if (m.transparent !== faded) {
        m.transparent = faded;
        m.depthWrite = !faded;
        m.needsUpdate = true;
      }
      m.opacity = this.fade;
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

const cutKey = (c: PlannedCut, item: SeeItem): string => `${c.part}|${item.skin.geometry.uuid}|${c.plane ? `${c.plane.normal.join(',')}|${c.plane.offset}` : `loop|${c.loop?.flat().join(',') ?? ''}`}`;
const overlayFill = (colour: string, opacity: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
const overlayLine = (colour: string): THREE.LineBasicMaterial => new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity: 1, depthTest: false, depthWrite: false });

type MeshLike = THREE.BufferGeometry | { positions: ArrayLike<number>; indices: ArrayLike<number> | null };

/**
 * Where a plane goes through closed triangle meshes: the face it cuts, as triangles, and its edge as pairs of points. The meshes are
 * taken together (a part's skin and its faces of cuts close each other), and points are joined where they meet within 0.01 µm.
 * Loops inside loops are holes. An edge that does not close is drawn, but nothing is filled inside it.
 */
export function sectionOf(meshes: readonly MeshLike[], normal: Vec3, offset: number): { positions: Float32Array; indices: Uint32Array; edge: Float32Array } {
  const len = Math.hypot(...normal) || 1, n = normal.map((v) => v / len) as [number, number, number], off = offset / len;
  const points = new Map<string, [number, number, number]>(), ends = new Map<string, number[]>(), segments: [string, string][] = [], edge: number[] = [];
  const key = (p: readonly number[]): string => `${Math.round(p[0]! * 1e5)},${Math.round(p[1]! * 1e5)},${Math.round(p[2]! * 1e5)}`;
  for (const m of meshes) {
    const pos: ArrayLike<number> = 'positions' in m ? m.positions : (m.getAttribute('position')?.array ?? []), idx: ArrayLike<number> | null = 'positions' in m ? m.indices : (m.getIndex()?.array ?? null);
    const count = idx ? idx.length : pos.length / 3;
    const at = (i: number): number => (idx ? idx[i]! : i), far = (v: number): number => {
      const d = n[0] * pos[3 * v]! + n[1] * pos[3 * v + 1]! + n[2] * pos[3 * v + 2]! - off;
      return Math.abs(d) < 1e-9 ? 1e-9 : d; // on the plane counts as above it, so that every edge is crossed once or not at all
    };
    for (let t = 0; t + 2 < count; t += 3) {
      const vs = [at(t), at(t + 1), at(t + 2)], ds = vs.map(far), hits: string[] = [];
      for (let k = 0; k < 3; k++) {
        const a = vs[k]!, b = vs[(k + 1) % 3]!, da = ds[k]!, db = ds[(k + 1) % 3]!;
        if (da > 0 === db > 0) continue;
        // Always from the same end, so that both triangles of an edge find the very same point.
        const A = [pos[3 * a]!, pos[3 * a + 1]!, pos[3 * a + 2]!], B = [pos[3 * b]!, pos[3 * b + 1]!, pos[3 * b + 2]!];
        const swap = A[0]! > B[0]! || (A[0] === B[0] && (A[1]! > B[1]! || (A[1] === B[1] && A[2]! > B[2]!)));
        const [P, Q, dp, dq] = swap ? [B, A, db, da] : [A, B, da, db], s = dp / (dp - dq);
        const p: [number, number, number] = [P[0]! + s * (Q[0]! - P[0]!), P[1]! + s * (Q[1]! - P[1]!), P[2]! + s * (Q[2]! - P[2]!)], h = key(p);
        if (!points.has(h)) points.set(h, p);
        hits.push(h);
      }
      if (hits.length !== 2 || hits[0] === hits[1]) continue;
      const [h0, h1] = hits as [string, string], i = segments.length;
      segments.push([h0, h1]);
      for (const h of hits) {
        const list = ends.get(h);
        if (list) list.push(i); else ends.set(h, [i]);
      }
      edge.push(...points.get(h0)!, ...points.get(h1)!);
    }
  }
  // Join the pieces into loops.
  const used = new Uint8Array(segments.length), loops: [number, number, number][][] = [];
  for (let s0 = 0; s0 < segments.length; s0++) {
    if (used[s0]) continue;
    used[s0] = 1;
    const [start, first] = segments[s0]!, loop = [points.get(start)!];
    let at = first, closed = false;
    for (let guard = 0; guard <= segments.length; guard++) {
      if (at === start) { closed = true; break; }
      loop.push(points.get(at)!);
      const next = ends.get(at)!.find((j) => !used[j]);
      if (next === undefined) break;
      used[next] = 1;
      const [a, b] = segments[next]!;
      at = a === at ? b : a;
    }
    if (closed && loop.length >= 3) loops.push(loop);
  }
  // Flat on the plane, to tell holes from what is filled.
  const N = new THREE.Vector3(...n), u = N.clone().cross(Math.abs(n[2]) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0)).normalize(), w = N.clone().cross(u);
  const flat = loops.map((l) => l.map((p) => new THREE.Vector2(u.x * p[0] + u.y * p[1] + u.z * p[2], w.x * p[0] + w.y * p[1] + w.z * p[2])));
  const depth = flat.map((l, i) => flat.reduce((d, o, j) => d + (j !== i && inside(l[0]!, o) ? 1 : 0), 0));
  const positions: number[] = [], indices: number[] = [];
  flat.forEach((outer, i) => {
    if (depth[i]! % 2) return;
    const holes = flat.map((_, j) => j).filter((j) => depth[j] === depth[i]! + 1 && inside(flat[j]![0]!, outer));
    const base = positions.length / 3;
    for (const j of [i, ...holes]) for (const p of loops[j]!) positions.push(...p);
    for (const f of THREE.ShapeUtils.triangulateShape(outer.slice(), holes.map((j) => flat[j]!.slice()))) indices.push(base + f[0]!, base + f[1]!, base + f[2]!);
  });
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), edge: Float32Array.from(edge) };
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
