import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { distanceFor, halfHeightAt, sideReach, stepBack } from '../src/flatView';

describe('a box in a narrow view', () => {
  const box = { min: [-60, -50, 0], max: [60, 50, 20] } as const;
  const seen = (aspect: number) => {
    const camera = new THREE.PerspectiveCamera(40, aspect, 0.5, 20000);
    camera.up.set(0, 0, 1);
    camera.position.set(120, -160, 140).setLength(250);
    camera.lookAt(0, 0, 0);
    let steps = 0;
    stepBack(camera, box, (by) => { steps++; camera.position.multiplyScalar(by); });
    return { steps, reach: sideReach(camera, box), far: camera.position.length() };
  };
  it('is shown whole to its sides, with little room to spare', () => {
    for (const aspect of [0.3, 0.45, 0.6]) {
      const { steps, reach } = seen(aspect);
      expect(steps).toBeGreaterThan(0);
      expect(reach).toBeLessThan(1);
      expect(reach).toBeGreaterThan(0.85);
    }
  });
  it('stays where it was in a wide view', () => { expect(seen(1.6)).toMatchObject({ steps: 0, far: expect.closeTo(250) }); });
});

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
