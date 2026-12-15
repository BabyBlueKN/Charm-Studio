import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { beginCubeDrag, CUBE_ZONES, cubeAngles, cubeDirection, cubeTurn, moveCubeDrag, orbitOffset, turnOffset, yawNear, type CubeFace } from '../src/viewCube';

const vec = (d: readonly number[]) => new THREE.Vector3(d[0], d[1], d[2]);

describe('view cube', () => {
  it('looks from the side it names, with Z up and the front at -Y', () => {
    expect(cubeDirection('front')).toEqual([0, -1, 0]);
    expect(cubeDirection('top')).toEqual([0, 0, 1]);
    expect(cubeDirection('right')).toEqual([1, 0, 0]);
  });
  it('draws the named side towards the viewer', () => {
    expect(cubeAngles(vec(cubeDirection('front')))).toEqual({ pitch: 0, yaw: 0 });
    expect(cubeAngles(vec(cubeDirection('right'))).yaw).toBeCloseTo(90);
    expect(cubeAngles(vec(cubeDirection('left'))).yaw).toBeCloseTo(-90);
    expect(cubeAngles(vec(cubeDirection('top'))).pitch).toBeCloseTo(90);
  });
  it('gives the same view for an edge or corner from every side it belongs to', () => {
    const seen = new Map<string, number>();
    for (const f of ['top', 'bottom', 'front', 'back', 'right', 'left'] as CubeFace[]) {
      for (const [c, r] of CUBE_ZONES) {
        const k = cubeDirection(f, c, r).map((x) => Math.round(x * 1000) + 0).join();
        seen.set(k, (seen.get(k) ?? 0) + 1);
      }
    }
    expect([...seen.values()].filter((n) => n === 2)).toHaveLength(12);
    expect([...seen.values()].filter((n) => n === 3)).toHaveLength(8);
  });
  it('turns the short way, keeps the distance and ends on the direction', () => {
    const from = vec([10, 100, 0]);
    const t = cubeTurn(from, [-0.1, 1, 0], 0, 100);
    expect(Math.abs(t.to.theta - t.from.theta)).toBeLessThan(1);
    expect(turnOffset(t, 50).offset.length()).toBeCloseTo(from.length());
    const end = turnOffset(t, 100);
    expect(end.done).toBe(true);
    expect(end.offset.clone().normalize().distanceTo(vec([-0.1, 1, 0]).normalize())).toBeLessThan(1e-9);
  });
  it('keeps a press a click until it moves, then turns the view with the pointer', () => {
    const d = beginCubeDrag(1, 0, 0);
    expect(moveCubeDrag(d, 2, 2)).toBeNull();
    expect(moveCubeDrag(d, 10, 0)).toEqual({ started: true, dx: 10, dy: 0 });
    const o = vec([0, -100, 50]);
    expect(orbitOffset(o, 10, 0).x).toBeLessThan(0);
    expect(orbitOffset(o, 0, 10).z).toBeGreaterThan(50);
    expect(orbitOffset(o, 0, 9999).length()).toBeCloseTo(o.length());
  });
  it('never spins the cube round when the view passes the back', () => {
    expect(yawNear(-179, 179)).toBe(181);
    expect(yawNear(5, null)).toBe(5);
  });
});
