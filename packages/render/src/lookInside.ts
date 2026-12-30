import * as THREE from 'three';

export type InsideAxis = 'x' | 'y' | 'z';
export interface InsideSettings { axis: InsideAxis; reverse: boolean; share: number }
export interface InsideRange { min: number; max: number; mm: number }
export interface InsidePart { meshes: THREE.Mesh[]; colour: THREE.ColorRepresentation }

export function insideDirection({ axis, reverse }: InsideSettings): [number, number, number] {
  const sign = reverse ? -1 : 1;
  return axis === 'x' ? [sign, 0, 0] : axis === 'y' ? [0, -sign, 0] : [0, 0, sign];
}

/** What ended it: drawing around a place, or looking behind something. */
export type StoppedBy = 'around' | 'behind';
export function insidePlane(box: THREE.Box3, settings: InsideSettings, plane: THREE.Plane): InsideRange {
  const { axis, share } = settings;
  const min = box.min[axis], max = box.max[axis], mm = THREE.MathUtils.lerp(min, max, THREE.MathUtils.clamp(share, 0, 1));
  plane.normal.set(...insideDirection(settings)).negate();
  plane.constant = -plane.normal[axis] * mm;
  return { min, max, mm };
}

/** What is left of a view line where the model is cut open: from `near` to `far` along it, mm. `open`: the eye stands on the side that is cut away. */
export interface SeenSpan { near: number; far: number; open: boolean }
/** Null: all of the line lies on the side that is cut away. */
export function seenSpan(plane: THREE.Plane | null, eye: THREE.Vector3, way: THREE.Vector3): SeenSpan | null {
  if (!plane) return { near: 0, far: Infinity, open: false };
  const at = plane.distanceToPoint(eye), along = plane.normal.dot(way);
  if (at < 0) return along > 0 ? { near: -at / along, far: Infinity, open: true } : null;
  return { near: 0, far: along < 0 ? -at / along : Infinity, open: false };
}

/**
 * What of all that a view line meets is seen, nearest first. Both sides of every face must be among them. `inner`: the first is met from within, so
 * the cut through that part lies before it, at `near`.
 */
export function seenOf(hits: readonly THREE.Intersection[], span: SeenSpan | null, way: THREE.Vector3): { hits: THREE.Intersection[]; inner: boolean } {
  const left = span ? hits.filter((h) => h.distance >= span.near - 1e-4 && h.distance <= span.far + 1e-4) : [], first = left[0];
  return { hits: left, inner: !!first?.face && !!span?.open && first.face.normal.clone().transformDirection(first.object.matrixWorld).dot(way) > 0 };
}

/** Only the main draw calls this. No clipping state on the parts, cameras or saved pictures. */
export class LookInside {
  private settings: InsideSettings | null = null;
  private report?: (range: InsideRange | null, stopped?: StoppedBy) => void;
  private readonly plane = new THREE.Plane();
  private placed = false;
  private readonly fill = new THREE.Scene();
  private readonly quad = new THREE.PlaneGeometry();
  // An odd number of crossings of the remaining shell means solid. Both sides in
  // one draw, including the old cut faces in the same stencil as their skin.
  private readonly mask = new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, depthWrite: false, depthTest: false, colorWrite: false,
    stencilWrite: true, stencilZPass: THREE.InvertStencilOp, clippingPlanes: [this.plane],
  });
  private readonly caps: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly masks: THREE.Mesh[] = [];

  constructor(private readonly redraw: () => void) {}

  set(settings: InsideSettings | null, report: (range: InsideRange | null, stopped?: StoppedBy) => void): void {
    this.settings = settings;
    this.report = report;
    if (!settings) this.dispose();
    this.redraw();
  }

  /** What lies before this plane (less than 0) is cut away; null when nothing is. */
  get cut(): THREE.Plane | null { return this.settings && this.placed ? this.plane : null; }
  /** Ends it from the side of the view, for a tool that does not go together with it: who opened it is told. */
  stop(by: StoppedBy): void { if (this.settings) { this.placed = false; this.settings = null; this.report?.(null, by); } }

  dispose(): void {
    this.placed = false;
    this.fill.clear();
    this.masks.length = 0;
    for (const cap of this.caps) cap.material.dispose();
    this.caps.length = 0;
    this.quad.dispose();
    this.mask.dispose();
  }

  draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, parts: () => InsidePart[]): void {
    if (!this.settings) return renderer.render(scene, camera);
    const all = new THREE.Box3();
    const shown = parts().map(({ meshes, colour }) => {
      const box = new THREE.Box3();
      for (const mesh of meshes) {
        mesh.updateWorldMatrix(true, false);
        box.expandByObject(mesh);
      }
      all.union(box);
      return { meshes, colour, box };
    });
    if (all.isEmpty()) {
      this.placed = false;
      this.report?.(null);
      return renderer.render(scene, camera);
    }
    const range = insidePlane(all, this.settings, this.plane);
    this.placed = true;
    this.report?.(range);
    const { axis } = this.settings;
    let count = 0, used = 0, order = 0;
    this.fill.clear();
    for (const { meshes, colour, box } of shown) {
      if (range.mm <= box.min[axis] || range.mm >= box.max[axis]) continue;
      for (const mesh of meshes) {
        const copy = this.masks[used++] ??= new THREE.Mesh(mesh.geometry, this.mask);
        copy.geometry = mesh.geometry;
        copy.matrixAutoUpdate = false;
        copy.matrix.copy(mesh.matrixWorld);
        copy.matrixWorldNeedsUpdate = true;
        copy.renderOrder = order++;
        this.fill.add(copy);
      }
      const cap = this.caps[count++] ??= new THREE.Mesh(this.quad, new THREE.MeshBasicMaterial({
        side: THREE.DoubleSide, stencilWrite: true, stencilFunc: THREE.NotEqualStencilFunc, toneMapped: false,
      }));
      cap.material.color.set(colour).multiplyScalar(0.68);
      box.getCenter(cap.position);
      cap.position[axis] = range.mm;
      cap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.plane.normal);
      cap.scale.setScalar(box.getSize(new THREE.Vector3()).length());
      cap.renderOrder = order++;
      // Clear even where the cap is occluded or the camera sees the plane edge-on.
      cap.frustumCulled = false;
      cap.onAfterRender = (r) => r.clearStencil();
      this.fill.add(cap);
    }
    this.masks.length = used;
    const { clippingPlanes, autoClear, localClippingEnabled } = renderer;
    try {
      renderer.clippingPlanes = [this.plane];
      renderer.render(scene, camera);
      renderer.clippingPlanes = clippingPlanes;
      if (count) {
        renderer.autoClear = false;
        renderer.localClippingEnabled = true;
        renderer.render(this.fill, camera);
      }
    } finally {
      renderer.clippingPlanes = clippingPlanes;
      renderer.autoClear = autoClear;
      renderer.localClippingEnabled = localClippingEnabled;
    }
  }
}
