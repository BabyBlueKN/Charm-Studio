import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { depthOf, depthToTurn, turnRoundDepth } from './steadyView';

const camera = (at: [number, number, number], to: [number, number, number] = [0, 0, 0]): THREE.PerspectiveCamera => { const c = new THREE.PerspectiveCamera(45, 1, 0.5, 5000); c.up.set(0, 0, 1); c.position.set(...at); c.lookAt(...to); c.updateMatrixWorld(); return c; };
const box = new THREE.Box3(new THREE.Vector3(-50, -50, -50), new THREE.Vector3(50, 50, 50));

describe('zooming and moving stay as quick from close by', () => {
  it('lays the point the view turns round as deep as the place under the pointer, straight ahead, and moves nothing', () => {
    const c = camera([0, -80, 0]), target = new THREE.Vector3(0, -79.9, 0), before = c.matrixWorld.clone();
    turnRoundDepth(c, { target }, 30);
    expect(target.toArray().map((v) => Math.round(1000 * v) / 1000 + 0)).toEqual([0, -50, 0]);
    expect(c.matrixWorld.equals(before)).toBe(true);
    // Never behind what is drawn, and left alone when nothing is known.
    turnRoundDepth(c, { target }, 0);
    expect(depthOf(c, target)).toBeCloseTo(1, 6);
    turnRoundDepth(c, { target }, Infinity);
    expect(depthOf(c, target)).toBeCloseTo(1, 6);
  });

  it('comes just as near with every step, also after coming close to a place beside the middle', () => {
    // As the controls do it: a step is a twentieth of the way to the point the view turns round, toward the place under the pointer.
    const steps = (laid: boolean): number => {
      const c = camera([0, -300, 0]), place = new THREE.Vector3(20, 45, 0), target = new THREE.Vector3(0, 0, 0);
      for (let k = 0; k < 60; k++) {
        if (laid) turnRoundDepth(c, { target }, depthOf(c, place));
        const far = depthOf(c, target);
        c.position.addScaledVector(place.clone().sub(c.position).normalize(), 0.05 * far);
        turnRoundDepth(c, { target }, 0.95 * far);
      }
      return c.position.distanceTo(place);
    };
    expect(steps(false)).toBeGreaterThan(40);
    expect(steps(true)).toBeLessThan(20);
  });

  it('turns on the spot from far off, round the place under the pointer from close by, and never stands still beside the model', () => {
    const size = Math.hypot(100, 100, 100);
    expect(depthToTurn(camera([0, -400, 0]), box, () => 350)).toBeCloseTo(400, 6);
    expect(depthToTurn(camera([0, -60, 0]), box, () => 12)).toBe(12);
    expect(depthToTurn(camera([0, -90, 0]), box, () => Infinity)).toBeCloseTo(40, 6);
    expect(depthToTurn(camera([0, -10, 0]), box, () => Infinity)).toBeCloseTo(size / 20, 6);
    expect(depthToTurn(camera([0, -10, 0]), new THREE.Box3(), () => Infinity)).toBe(Infinity);
    // Far off and looking away from it, or past it: still steps one can see.
    expect(depthToTurn(camera([0, 400, 0], [0, 900, 0]), box, () => Infinity)).toBeCloseTo(200, 6);
    expect(depthToTurn(camera([0, -400, 0], [900, -400, 0]), box, () => Infinity)).toBeCloseTo(200, 6);
  });
});
