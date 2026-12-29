import * as THREE from 'three';

export type InsideAxis = 'x' | 'y' | 'z';
export interface InsideSettings { axis: InsideAxis; reverse: boolean; share: number }
export interface InsideRange { min: number; max: number; mm: number }
export interface InsidePart { meshes: THREE.Mesh[]; colour: THREE.ColorRepresentation }

export function insideDirection({ axis, reverse }: InsideSettings): [number, number, number] {
  const sign = reverse ? -1 : 1;
  return axis === 'x' ? [sign, 0, 0] : axis === 'y' ? [0, -sign, 0] : [0, 0, sign];
}

export function insidePlane(box: THREE.Box3, settings: InsideSettings, plane: THREE.Plane): InsideRange {
  const { axis, share } = settings;
  const min = box.min[axis], max = box.max[axis], mm = THREE.MathUtils.lerp(min, max, THREE.MathUtils.clamp(share, 0, 1));
  plane.normal.set(...insideDirection(settings)).negate();
  plane.constant = -plane.normal[axis] * mm;
  return { min, max, mm };
}

/** Only the main draw calls this. No clipping state on the parts, cameras or saved pictures. */
export class LookInside {
  private settings: InsideSettings | null = null;
  private report?: (range: InsideRange | null) => void;
  private readonly plane = new THREE.Plane();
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

  set(settings: InsideSettings | null, report: (range: InsideRange | null) => void): void {
    this.settings = settings;
    this.report = report;
    if (!settings) this.dispose();
    this.redraw();
  }

  dispose(): void {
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
      this.report?.(null);
      return renderer.render(scene, camera);
    }
    const range = insidePlane(all, this.settings, this.plane);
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
