/** The room light is made only once something is shown that takes it: making it is slow without a graphics card. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createBuildPlate } from '../src/plate';
import { takesRoomLight } from '../src/viewport';

const shape = new THREE.BoxGeometry(1, 1, 1);
const scene = (...of: THREE.Object3D[]) => new THREE.Scene().add(...of);

describe('takesRoomLight', () => {
  it.each([false, true])('is no for a plate with nothing on it (dark: %s)', (dark) => {
    expect(takesRoomLight(scene(createBuildPlate(256, 256, dark)))).toBe(false);
  });
  it('is no for an empty scene, lamps, lines and flat colours', () => {
    expect(takesRoomLight(scene())).toBe(false);
    expect(takesRoomLight(scene(new THREE.HemisphereLight(), new THREE.DirectionalLight(), new THREE.Line(shape, new THREE.LineBasicMaterial()), new THREE.Mesh(shape, new THREE.MeshBasicMaterial())))).toBe(false);
  });
  it.each([new THREE.MeshStandardMaterial(), new THREE.MeshPhysicalMaterial(), new THREE.MeshLambertMaterial(), new THREE.MeshPhongMaterial()])('is yes for a part of $type', (m) => {
    expect(takesRoomLight(scene(new THREE.Mesh(shape, m)))).toBe(true);
  });
  it('finds a part inside groups, and one lit material among several', () => {
    const several = new THREE.Mesh(shape, [new THREE.MeshBasicMaterial(), new THREE.MeshStandardMaterial()]);
    expect(takesRoomLight(scene(new THREE.Group().add(new THREE.Group().add(several))))).toBe(true);
  });
  it('is no while the part, or the group it is in, is hidden', () => {
    const part = new THREE.Mesh(shape, new THREE.MeshStandardMaterial()), group = new THREE.Group().add(part);
    part.visible = false;
    expect(takesRoomLight(scene(group))).toBe(false);
    part.visible = true;
    group.visible = false;
    expect(takesRoomLight(scene(group))).toBe(false);
  });
});
