import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { distanceFor, halfHeightAt } from '../src/flatView';

describe('flat view', () => {
  it('shows what is looked at in the same size with and without perspective', () => {
    for (const dist of [40, 377, 2500]) {
      const half = halfHeightAt(dist, 40);
      expect(distanceFor(half, 40)).toBeCloseTo(dist, 9);
      const depth = new THREE.PerspectiveCamera(40, 1, 0.5, 20000);
      depth.position.set(0, 0, dist);
      const flat = new THREE.OrthographicCamera(-100, 100, 100, -100, 0.5, 20000);
      flat.zoom = flat.top / half;
      flat.position.set(0, 0, 5000);
      flat.updateProjectionMatrix();
      for (const c of [depth, flat]) c.updateMatrixWorld();
      const p = new THREE.Vector3(7, -11, 0);
      expect(p.clone().project(flat).y).toBeCloseTo(p.clone().project(depth).y, 9);
    }
  });
});
