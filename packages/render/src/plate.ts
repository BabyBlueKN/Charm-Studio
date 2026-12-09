import * as THREE from 'three';
import type { Vec3 } from '@webcad/core';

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
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: false }));
}

/** Build plate: surface, 1 mm minor grid, 10 mm major grid, outline and axis lines, centred at origin. */
export function createBuildPlate(width: number, depth: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'build-plate';
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshBasicMaterial({ color: '#f7f9fc', polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }),
  );
  surface.renderOrder = -2;
  const minor = lines(gridLines(width, depth, 1, 10), '#d3dae5', 0.35);
  const major = lines(gridLines(width, depth, 10), '#a9b4c4', 0.8);
  const outline = lines(
    new Float32Array([
      -width / 2, -depth / 2, 0, width / 2, -depth / 2, 0,
      width / 2, -depth / 2, 0, width / 2, depth / 2, 0,
      width / 2, depth / 2, 0, -width / 2, depth / 2, 0,
      -width / 2, depth / 2, 0, -width / 2, -depth / 2, 0,
    ]),
    '#56657d',
    1,
  );
  const xAxis = lines(new Float32Array([0, 0, 0.01, width / 2, 0, 0.01]), '#e5484d', 1);
  const yAxis = lines(new Float32Array([0, 0, 0.01, 0, depth / 2, 0.01]), '#30a46c', 1);
  for (const o of [minor, major, outline, xAxis, yAxis]) o.renderOrder = -1;
  group.add(surface, minor, major, outline, xAxis, yAxis);
  return group;
}

/** Translucent grid showing an active user workplane. */
export function createWorkplaneGrid(wp: { origin: Vec3; normal: Vec3; xDir: Vec3 }): THREE.Group {
  const g = new THREE.Group();
  const size = 80;
  const grid = lines(gridLines(size, size, 5), '#2f6fed', 0.6);
  const sheet = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ color: '#2f6fed', transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false }),
  );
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
