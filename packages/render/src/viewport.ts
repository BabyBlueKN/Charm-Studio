import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';
import type { Vec3 } from '@webcad/core';
import { createPlates, createWorkplaneGrid, type PlateLayout } from './plate';

// BVH-accelerated picking for large meshes.
(THREE.BufferGeometry.prototype as unknown as { computeBoundsTree: typeof computeBoundsTree }).computeBoundsTree = computeBoundsTree;
(THREE.BufferGeometry.prototype as unknown as { disposeBoundsTree: typeof disposeBoundsTree }).disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

/** Geometry buffers produced by the kernel (local space). */
export interface ViewMesh {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  edges: Float32Array;
}

export interface ViewItem {
  id: string;
  meshKey: string;
  mesh: ViewMesh;
  /** Column-major world matrix. */
  matrix: readonly number[];
  color: string;
  role: 'solid' | 'hole';
  selected: boolean;
  locked: boolean;
  /** Draw an error tint. */
  error: boolean;
}

export interface PickHit {
  id: string;
  point: Vec3;
  /** World-space face normal at the hit. */
  normal: Vec3;
}

export type GizmoMode = 'translate' | 'rotate' | 'scale';

export interface GizmoResult {
  /** World-space delta matrix (pivotEnd · pivotStart⁻¹). */
  delta: number[];
  /** Scale factors along the pivot's local axes (scale mode only). */
  scale: Vec3;
  mode: GizmoMode;
}

export type RenderMode = 'performance' | 'quality';

interface Entry {
  group: THREE.Group;
  mesh: THREE.Mesh;
  edges: THREE.LineSegments;
  meshKey: string;
  item: ViewItem;
}

const EDGE_COLOR = new THREE.Color('#1d2330');
const SELECT_COLOR = new THREE.Color('#ffb020');

/**
 * Three.js viewport. Renders on demand (idle = no GPU work), owns camera controls, selection
 * highlighting, the transform gizmo and picking. It never touches document or kernel state;
 * the app feeds it ViewItems and receives events.
 */
export class Viewport {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly gizmo: TransformControls;
  private readonly pivot = new THREE.Object3D();
  private readonly objects = new THREE.Group();
  private readonly entries = new Map<string, Entry>();
  private readonly geometryCache = new Map<string, { tri: THREE.BufferGeometry; edges: THREE.BufferGeometry; refs: number }>();
  private plate: THREE.Group;
  private plateKey = '';
  private plateExtent: { min: Vec3; max: Vec3 } = { min: [-128, -128, 0], max: [128, 128, 40] };
  private workplaneGrid: THREE.Group | null = null;
  private needsRender = true;
  private disposed = false;
  private resizeObserver: ResizeObserver;
  private gizmoStart: { pivot: THREE.Matrix4; objects: Map<string, THREE.Matrix4> } | null = null;
  private frameTimes: number[] = [];
  private lastFrame = 0;
  private renderMode: RenderMode = 'quality';

  onPick: (hit: PickHit | null, ev: PointerEvent) => void = () => {};
  onBoxSelect: (ids: string[], additive: boolean) => void = () => {};
  onGizmoStart: () => void = () => {};
  onGizmoEnd: (r: GizmoResult) => void = () => {};
  onHover: (hit: PickHit | null) => void = () => {};

  constructor(private readonly container: HTMLElement) {
    // No preserveDrawingBuffer: it forces a full framebuffer copy per frame. screenshot()
    // renders synchronously right before reading pixels, so it does not need it.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.domElement.className = 'viewport-canvas';
    this.renderer.domElement.tabIndex = 0;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color('#e9edf3');
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.5, 20000);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(180, -260, 200);

    const hemi = new THREE.HemisphereLight('#ffffff', '#8a93a6', 1.6);
    hemi.position.set(0, 0, 1);
    const key = new THREE.DirectionalLight('#ffffff', 1.5);
    key.position.set(150, -200, 300);
    const fill = new THREE.DirectionalLight('#dfe8ff', 0.5);
    fill.position.set(-200, 150, 100);
    this.camera.add(new THREE.DirectionalLight('#ffffff', 0.35));
    this.scene.add(hemi, key, fill, this.camera, this.objects);

    this.plate = createPlates({ width: 256, depth: 256, pitch: 256, names: ['Plate 1'], excluded: [], reach: null, active: 0 });
    this.scene.add(this.plate);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0, 0);
    this.controls.enableDamping = false;
    this.controls.zoomToCursor = true;
    this.controls.screenSpacePanning = true;
    this.controls.mouseButtons = { LEFT: null as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.addEventListener('change', () => this.requestRender());

    this.scene.add(this.pivot);
    this.gizmo = new TransformControls(this.camera, this.renderer.domElement);
    this.gizmo.setSize(0.9);
    this.scene.add(this.gizmo.getHelper());
    this.gizmo.addEventListener('change', () => this.requestRender());
    this.gizmo.addEventListener('dragging-changed', (e) => {
      const dragging = (e as unknown as { value: boolean }).value;
      this.controls.enabled = !dragging;
      if (dragging) this.beginGizmo();
      else this.endGizmo();
    });
    this.gizmo.addEventListener('objectChange', () => this.previewGizmo());

    this.installPointerHandlers();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    const loop = (t: number) => {
      if (this.disposed) return;
      if (this.needsRender) {
        this.needsRender = false;
        this.renderer.render(this.scene, this.camera);
        if (this.lastFrame) this.frameTimes.push(t - this.lastFrame);
        if (this.frameTimes.length > 240) this.frameTimes.shift();
        this.lastFrame = t;
      } else {
        this.lastFrame = 0;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  requestRender(): void {
    this.needsRender = true;
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  setRenderMode(mode: RenderMode): void {
    this.renderMode = mode;
    this.renderer.setPixelRatio(mode === 'performance' ? 1 : Math.min(window.devicePixelRatio, 2));
    this.resize();
  }

  get mode(): RenderMode {
    return this.renderMode;
  }

  setBuildPlate(width: number, depth: number): void {
    this.setPlates({ width, depth, pitch: width, names: ['Plate 1'], excluded: [], reach: null, active: 0 });
  }

  /** Draw the project's plates (size from the printer, one per project plate). */
  setPlates(layout: PlateLayout): void {
    const key = JSON.stringify(layout);
    if (key === this.plateKey) return;
    this.plateKey = key;
    this.plateExtent = { min: [-layout.width / 2, -layout.depth / 2, 0], max: [(layout.names.length - 1) * layout.pitch + layout.width / 2, layout.depth / 2, 40] };
    const visible = this.plate.visible;
    this.scene.remove(this.plate);
    disposeObject(this.plate);
    this.plate = createPlates(layout);
    this.plate.visible = visible;
    this.scene.add(this.plate);
    this.requestRender();
  }

  setWorkplane(wp: { origin: Vec3; normal: Vec3; xDir: Vec3 } | null): void {
    if (this.workplaneGrid) {
      this.scene.remove(this.workplaneGrid);
      disposeObject(this.workplaneGrid);
      this.workplaneGrid = null;
    }
    this.plate.visible = true;
    if (wp) {
      this.workplaneGrid = createWorkplaneGrid(wp);
      this.scene.add(this.workplaneGrid);
    }
    this.requestRender();
  }

  // ---------------------------------------------------------------- scene sync

  private acquireGeometry(key: string, m: ViewMesh) {
    let g = this.geometryCache.get(key);
    if (!g) {
      const tri = new THREE.BufferGeometry();
      tri.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
      tri.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
      tri.setIndex(new THREE.BufferAttribute(m.indices, 1));
      tri.computeBoundingSphere();
      tri.computeBoundingBox();
      (tri as unknown as { computeBoundsTree: () => void }).computeBoundsTree();
      const edges = new THREE.BufferGeometry();
      edges.setAttribute('position', new THREE.BufferAttribute(m.edges, 3));
      g = { tri, edges, refs: 0 };
      this.geometryCache.set(key, g);
    }
    g.refs++;
    return g;
  }

  private releaseGeometry(key: string): void {
    const g = this.geometryCache.get(key);
    if (!g) return;
    g.refs--;
    if (g.refs <= 0) {
      (g.tri as unknown as { disposeBoundsTree: () => void }).disposeBoundsTree();
      g.tri.dispose();
      g.edges.dispose();
      this.geometryCache.delete(key);
    }
  }

  /** Replace the displayed items. Only changed entries are rebuilt. */
  setItems(items: readonly ViewItem[]): void {
    const seen = new Set<string>();
    for (const item of items) {
      seen.add(item.id);
      let e = this.entries.get(item.id);
      if (e && e.meshKey !== item.meshKey) {
        this.removeEntry(item.id);
        e = undefined;
      }
      if (!e) {
        const g = this.acquireGeometry(item.meshKey, item.mesh);
        const material = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
        const mesh = new THREE.Mesh(g.tri, material);
        const edges = new THREE.LineSegments(g.edges, new THREE.LineBasicMaterial({ color: EDGE_COLOR }));
        const group = new THREE.Group();
        group.matrixAutoUpdate = false;
        group.add(mesh, edges);
        group.userData.id = item.id;
        mesh.userData.id = item.id;
        this.objects.add(group);
        e = { group, mesh, edges, meshKey: item.meshKey, item };
        this.entries.set(item.id, e);
      }
      e.item = item;
      e.group.matrix.fromArray(item.matrix as number[]);
      e.group.matrixWorldNeedsUpdate = true;
      this.styleEntry(e);
    }
    for (const id of [...this.entries.keys()]) if (!seen.has(id)) this.removeEntry(id);
    this.syncGizmo();
    this.requestRender();
  }

  private styleEntry(e: Entry): void {
    const m = e.mesh.material as THREE.MeshStandardMaterial;
    const lm = e.edges.material as THREE.LineBasicMaterial;
    const { item } = e;
    if (item.role === 'hole') {
      m.color.set('#9aa3b2');
      m.transparent = true;
      m.opacity = 0.35;
      m.depthWrite = false;
    } else {
      m.color.set(item.color);
      m.transparent = false;
      m.opacity = 1;
      m.depthWrite = true;
    }
    m.emissive.set(item.error ? '#7a0000' : item.selected ? '#4a3200' : '#000000');
    lm.color.copy(item.selected ? SELECT_COLOR : EDGE_COLOR);
    lm.linewidth = 1;
    m.needsUpdate = true;
  }

  private removeEntry(id: string): void {
    const e = this.entries.get(id);
    if (!e) return;
    this.objects.remove(e.group);
    (e.mesh.material as THREE.Material).dispose();
    (e.edges.material as THREE.Material).dispose();
    this.releaseGeometry(e.meshKey);
    this.entries.delete(id);
  }

  // ---------------------------------------------------------------- gizmo

  private gizmoTargets: string[] = [];
  private gizmoMode: GizmoMode = 'translate';
  private gizmoPivotMatrix: number[] | null = null;

  /**
   * Attach the gizmo to selected items. `pivotMatrix` places the gizmo (translation + rotation
   * of the pivot frame); scale mode uses the pivot's local axes.
   */
  setGizmo(ids: readonly string[], mode: GizmoMode, pivotMatrix: readonly number[] | null, snap: { move: number | null; rotateDeg: number | null }): void {
    this.gizmoTargets = [...ids];
    this.gizmoMode = mode;
    this.gizmoPivotMatrix = pivotMatrix ? [...pivotMatrix] : null;
    this.gizmo.setMode(mode);
    this.gizmo.setSpace(mode === 'translate' ? 'world' : 'local');
    this.gizmo.setTranslationSnap(snap.move);
    this.gizmo.setRotationSnap(snap.rotateDeg ? THREE.MathUtils.degToRad(snap.rotateDeg) : null);
    this.gizmo.setScaleSnap(null);
    this.syncGizmo();
  }

  private syncGizmo(): void {
    if (this.gizmoStart) return; // never move the pivot mid-drag
    if (this.gizmoTargets.length === 0 || !this.gizmoPivotMatrix || !this.gizmoTargets.every((id) => this.entries.has(id))) {
      this.gizmo.detach();
    } else {
      const m = new THREE.Matrix4().fromArray(this.gizmoPivotMatrix);
      m.decompose(this.pivot.position, this.pivot.quaternion, this.pivot.scale);
      this.pivot.scale.set(1, 1, 1);
      this.pivot.updateMatrixWorld(true);
      this.gizmo.attach(this.pivot);
    }
    this.requestRender();
  }

  private beginGizmo(): void {
    this.pivot.updateMatrixWorld(true);
    const objects = new Map<string, THREE.Matrix4>();
    for (const id of this.gizmoTargets) {
      const e = this.entries.get(id);
      if (e) objects.set(id, e.group.matrix.clone());
    }
    this.gizmoStart = { pivot: this.pivot.matrixWorld.clone(), objects };
    this.onGizmoStart();
  }

  private currentDelta(): THREE.Matrix4 {
    this.pivot.updateMatrixWorld(true);
    return this.pivot.matrixWorld.clone().multiply(this.gizmoStart!.pivot.clone().invert());
  }

  private previewGizmo(): void {
    if (!this.gizmoStart) return;
    const delta = this.currentDelta();
    for (const [id, start] of this.gizmoStart.objects) {
      const e = this.entries.get(id);
      if (e) e.group.matrix.copy(delta.clone().multiply(start));
    }
    this.requestRender();
  }

  private endGizmo(): void {
    if (!this.gizmoStart) return;
    const delta = this.currentDelta();
    const s = this.pivot.scale;
    const result: GizmoResult = { delta: delta.toArray(), scale: [s.x, s.y, s.z], mode: this.gizmoMode };
    this.gizmoStart = null;
    this.pivot.scale.set(1, 1, 1);
    this.onGizmoEnd(result);
  }

  get isDragging(): boolean {
    return this.gizmoStart !== null;
  }

  // ---------------------------------------------------------------- picking

  private raycaster = new THREE.Raycaster();

  private ndc(ev: { clientX: number; clientY: number }): THREE.Vector2 {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  }

  pick(ev: { clientX: number; clientY: number }, includeHoles = true): PickHit | null {
    this.raycaster.setFromCamera(this.ndc(ev), this.camera);
    (this.raycaster as unknown as { firstHitOnly: boolean }).firstHitOnly = false;
    const meshes = [...this.entries.values()].filter((e) => includeHoles || e.item.role !== 'hole').map((e) => e.mesh);
    const hits = this.raycaster.intersectObjects(meshes, false);
    // Prefer solids over translucent holes when both are hit at nearly the same depth.
    const hit = hits[0];
    if (!hit || !hit.face) return null;
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
    return { id: hit.object.userData.id as string, point: [hit.point.x, hit.point.y, hit.point.z], normal: [n.x, n.y, n.z] };
  }

  /** Point on the build plate (Z=0) under the cursor, or null if looking away from it. */
  pickPlate(ev: { clientX: number; clientY: number }): Vec3 | null {
    this.raycaster.setFromCamera(this.ndc(ev), this.camera);
    const p = new THREE.Vector3();
    const hit = this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), p);
    return hit ? [p.x, p.y, p.z] : null;
  }

  private installPointerHandlers(): void {
    const el = this.renderer.domElement;
    let down: { x: number; y: number; ev: PointerEvent } | null = null;
    let marquee: HTMLDivElement | null = null;
    el.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 || (this.gizmo as unknown as { axis: string | null }).axis) return;
      down = { x: ev.clientX, y: ev.clientY, ev };
    });
    el.addEventListener('pointermove', (ev) => {
      if (!down) {
        if (ev.buttons === 0) this.onHover(this.pick(ev));
        return;
      }
      const dx = ev.clientX - down.x, dy = ev.clientY - down.y;
      if (!marquee && Math.hypot(dx, dy) > 5) {
        marquee = document.createElement('div');
        marquee.className = 'viewport-marquee';
        this.container.appendChild(marquee);
        el.setPointerCapture(ev.pointerId);
      }
      if (marquee) {
        const r = this.container.getBoundingClientRect();
        marquee.style.left = `${Math.min(ev.clientX, down.x) - r.left}px`;
        marquee.style.top = `${Math.min(ev.clientY, down.y) - r.top}px`;
        marquee.style.width = `${Math.abs(dx)}px`;
        marquee.style.height = `${Math.abs(dy)}px`;
      }
    });
    el.addEventListener('pointerup', (ev) => {
      if (!down || ev.button !== 0) return;
      const start = down;
      down = null;
      if (marquee) {
        marquee.remove();
        marquee = null;
        this.onBoxSelect(this.idsInRect(start, ev), ev.shiftKey || ev.ctrlKey || ev.metaKey);
        return;
      }
      if (this.isDragging) return;
      this.onPick(this.pick(ev), ev);
    });
  }

  /** Items whose projected bounding box lies fully inside the screen rectangle. */
  private idsInRect(a: { x: number; y: number }, b: { clientX: number; clientY: number }): string[] {
    const r = this.renderer.domElement.getBoundingClientRect();
    const x0 = Math.min(a.x, b.clientX) - r.left, x1 = Math.max(a.x, b.clientX) - r.left;
    const y0 = Math.min(a.y, b.clientY) - r.top, y1 = Math.max(a.y, b.clientY) - r.top;
    const out: string[] = [];
    const v = new THREE.Vector3();
    for (const [id, e] of this.entries) {
      const bb = e.mesh.geometry.boundingBox;
      if (!bb) continue;
      let inside = true;
      for (let i = 0; i < 8 && inside; i++) {
        v.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z);
        v.applyMatrix4(e.group.matrix).project(this.camera);
        const sx = ((v.x + 1) / 2) * r.width, sy = ((1 - v.y) / 2) * r.height;
        inside = sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1 && v.z < 1;
      }
      if (inside) out.push(id);
    }
    return out;
  }

  // ---------------------------------------------------------------- camera

  /** Frame a world-space box (or all plates when null). */
  fit(box: { min: Vec3; max: Vec3 } | null, direction?: Vec3): void {
    const b = box ?? this.plateExtent;
    const c = new THREE.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
    const radius = Math.max(5, new THREE.Vector3(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]).length() / 2);
    const dir = direction
      ? new THREE.Vector3(...direction).normalize()
      : this.camera.position.clone().sub(this.controls.target).normalize();
    // OrbitControls keeps Z up; looking straight down is nudged slightly toward -Y so the
    // view stays well defined (top view shows +Y up on screen).
    if (Math.abs(dir.z) > 0.9999) dir.set(0, -0.002, Math.sign(dir.z)).normalize();
    const dist = (radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2))) * 1.1;
    this.controls.target.copy(c);
    this.camera.position.copy(c.clone().addScaledVector(dir, dist));
    this.camera.lookAt(c);
    this.controls.update();
    this.requestRender();
  }

  /** Measured frame times while the viewport was actively rendering. */
  frameStats(): { frames: number; avgMs: number; p95Ms: number; fps: number } {
    const t = [...this.frameTimes].filter((x) => x > 0 && x < 1000);
    if (t.length === 0) return { frames: 0, avgMs: 0, p95Ms: 0, fps: 0 };
    const avg = t.reduce((s, x) => s + x, 0) / t.length;
    const sorted = [...t].sort((a, b) => a - b);
    return { frames: t.length, avgMs: avg, p95Ms: sorted[Math.floor(sorted.length * 0.95)] ?? avg, fps: 1000 / avg };
  }

  /** Benchmark: orbit the camera continuously for `ms` and report frame statistics. */
  async benchmarkOrbit(ms = 3000): Promise<{ frames: number; avgMs: number; p95Ms: number; fps: number; triangles: number }> {
    this.frameTimes = [];
    const start = performance.now();
    const target = this.controls.target.clone();
    const offset = this.camera.position.clone().sub(target);
    await new Promise<void>((resolve) => {
      const step = () => {
        const t = performance.now() - start;
        if (t >= ms) return resolve();
        const a = (t / ms) * Math.PI * 2;
        const o = offset.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), a);
        this.camera.position.copy(target.clone().add(o));
        this.camera.lookAt(target);
        this.requestRender();
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    this.camera.position.copy(target.clone().add(offset));
    this.controls.update();
    return { ...this.frameStats(), triangles: this.renderer.info.render.triangles };
  }

  screenshot(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  dispose(): void {
    this.disposed = true;
    this.resizeObserver.disconnect();
    for (const id of [...this.entries.keys()]) this.removeEntry(id);
    this.gizmo.dispose();
    this.controls.dispose();
    disposeObject(this.plate);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

function disposeObject(o: THREE.Object3D): void {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    m.geometry?.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else mat?.dispose();
  });
}
