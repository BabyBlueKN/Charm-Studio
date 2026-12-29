import * as THREE from 'three';
import type { Vec3 } from '@charm-studio/core';
import { viewColours, type ViewColours } from '@charm-studio/defaults';

function gridLines(width: number, depth: number, step: number, skipEvery = 0): Float32Array {
  const pts: number[] = [];
  const hw = width / 2, hd = depth / 2;
  const nx = Math.floor(hw / step), ny = Math.floor(hd / step);
  for (let i = -nx; i <= nx; i++) {
    if (skipEvery && i % skipEvery === 0) continue;
    pts.push(i * step, -hd, 0, i * step, hd, 0);
  }
  for (let j = -ny; j <= ny; j++) {
    if (skipEvery && j % skipEvery === 0) continue;
    pts.push(-hw, j * step, 0, hw, j * step, 0);
  }
  return new Float32Array(pts);
}

function lines(points: Float32Array, color: string, opacity: number): THREE.LineSegments {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(points, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
}

const look = (dark = false): ViewColours => viewColours[dark ? 'dark' : 'light'];

/** Build plate: surface, 1 mm minor grid, 10 mm major grid, outline and axis lines, centred at origin. */
export function createBuildPlate(width: number, depth: number, dark = false): THREE.Group {
  const { plate: c, axes } = look(dark);
  const group = new THREE.Group();
  group.name = 'build-plate';
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshBasicMaterial({ color: c.surface, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }),
  );
  surface.renderOrder = -2;
  const minor = lines(gridLines(width, depth, 1, 10), c.minor, c.minorShare);
  const eye = new THREE.Vector3();
  minor.onBeforeRender = (_r, _s, camera) => { (minor.material as THREE.LineBasicMaterial).opacity = minor.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld)).z < 0 ? c.minorBelow : c.minorShare; };
  const major = lines(gridLines(width, depth, 10), c.major, c.majorShare);
  const outline = lines(
    new Float32Array([
      -width / 2, -depth / 2, 0, width / 2, -depth / 2, 0,
      width / 2, -depth / 2, 0, width / 2, depth / 2, 0,
      width / 2, depth / 2, 0, -width / 2, depth / 2, 0,
      -width / 2, depth / 2, 0, -width / 2, -depth / 2, 0,
    ]),
    c.outline,
    1,
  );
  const xAxis = lines(new Float32Array([0, 0, 0.01, width / 2, 0, 0.01]), axes.x, 1);
  const yAxis = lines(new Float32Array([0, 0, 0.01, 0, depth / 2, 0.01]), axes.y, 1);
  // The small lines first: over the others they would cut those into dashes. For that all of them count as see-through, which are drawn in order.
  minor.renderOrder = -1.5;
  for (const o of [major, outline, xAxis, yAxis]) o.renderOrder = -1;
  // Detail level (detail.ts): which overlay switch hides each part. The surface, outline and axis lines always show.
  minor.userData.detail = 'grid';
  major.userData.detail = 'grid';
  group.add(surface, minor, major, outline, xAxis, yAxis);
  return group;
}

/** Plates to draw: all the same size, in a row along +X. Rectangles are in plate-centred mm. */
export interface PlateLayout {
  width: number;
  depth: number;
  /** Distance between plate centres along X. */
  pitch: number;
  names: string[];
  /** Zones the printer keeps clear, per plate (same on every plate). */
  excluded: { x0: number; y0: number; x1: number; y1: number }[];
  /** Area every nozzle in use can reach, when smaller than the plate (outlined). */
  reach: { x0: number; y0: number; x1: number; y1: number } | null;
  /** Plate drawn highlighted. */
  active: number;
  /** Draw for the dark interface theme. */
  dark?: boolean;
}

function rectOutline(r: { x0: number; y0: number; x1: number; y1: number }, z: number): Float32Array {
  return new Float32Array([r.x0, r.y0, z, r.x1, r.y0, z, r.x1, r.y0, z, r.x1, r.y1, z, r.x1, r.y1, z, r.x0, r.y1, z, r.x0, r.y1, z, r.x0, r.y0, z]);
}

function label(text: string, active: boolean, width: number, dark = false): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.font = `${active ? 'bold ' : ''}40px system-ui, sans-serif`;
  g.fillStyle = active ? look(dark).accent : look(dark).plate.label;
  g.textBaseline = 'middle';
  g.fillText(text, 4, 32, 504);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const w = Math.min(width, 120);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 8), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.renderOrder = -1;
  return m;
}

/** All plates of a project, with names, excluded zones and the reachable area. */
export function createPlates(layout: PlateLayout): THREE.Group {
  const all = new THREE.Group();
  all.name = 'build-plates';
  layout.names.forEach((name, k) => {
    const plate = createBuildPlate(layout.width, layout.depth, layout.dark);
    plate.position.x = k * layout.pitch;
    const active = k === layout.active;
    if (active && layout.names.length > 1) {
      const ring = lines(rectOutline({ x0: -layout.width / 2 - 1.5, y0: -layout.depth / 2 - 1.5, x1: layout.width / 2 + 1.5, y1: layout.depth / 2 + 1.5 }, 0.02), look(layout.dark).accent, 1);
      plate.add(ring);
    }
    for (const e of layout.excluded) {
      const zone = new THREE.Mesh(
        new THREE.PlaneGeometry(e.x1 - e.x0, e.y1 - e.y0),
        new THREE.MeshBasicMaterial({ color: '#e5484d', transparent: true, opacity: 0.18, depthWrite: false }),
      );
      zone.position.set((e.x0 + e.x1) / 2, (e.y0 + e.y1) / 2, 0.015);
      zone.renderOrder = -1;
      plate.add(zone, lines(rectOutline(e, 0.02), look(layout.dark).axes.x, 0.8));
    }
    if (layout.reach) plate.add(lines(rectOutline(layout.reach, 0.025), '#f2994a', 0.9));
    const l = label(`${k + 1}  ${name}`, active, layout.width, layout.dark);
    l.userData.detail = 'plateLabels';
    const lw = (l.geometry as THREE.PlaneGeometry).parameters.width;
    l.position.set(-layout.width / 2 + lw / 2, -layout.depth / 2 - lw / 16 - 3, 0.01);
    plate.add(l);
    all.add(plate);
  });
  return all;
}

/** Translucent grid showing an active user workplane. */
export function createWorkplaneGrid(wp: { origin: Vec3; normal: Vec3; xDir: Vec3 }, dark = false): THREE.Group {
  const g = new THREE.Group();
  const size = 80;
  const grid = lines(gridLines(size, size, 5), look(dark).accent, 0.6);
  const sheet = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ color: look(dark).accent, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false }),
  );
  grid.userData.detail = 'grid';
  g.add(sheet, grid);
  const z = new THREE.Vector3(...wp.normal).normalize();
  const x = new THREE.Vector3(...wp.xDir).normalize();
  const y = z.clone().cross(x);
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  m.setPosition(new THREE.Vector3(...wp.origin).add(z.clone().multiplyScalar(0.02)));
  g.matrixAutoUpdate = false;
  g.matrix.copy(m);
  return g;
}
