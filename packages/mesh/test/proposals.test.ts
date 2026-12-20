import { expect, it } from 'vitest';
import { checkMesh, colourGroups, connect, cutColours, jointPicks, loadEngine, regionTree } from '../src/index';
import { sphere } from './shapes';

function figure(n: number) {
  // Sweep two spherical profiles joined by a cylindrical neck of radius 4.
  const m = sphere(1, n);
  for (let i = 0; i < m.positions.length; i += 3) {
    const z = 32 * m.positions[i + 2]! + 12;
    const r = Math.sqrt(Math.max(0, 400 - z * z, 100 - (z - 34) ** 2, z > 0 && z < 34 ? 16 : 0));
    const scale = r / (Math.hypot(m.positions[i]!, m.positions[i + 1]!) || 1);
    m.positions[i]! *= scale;
    m.positions[i + 1]! *= scale;
    m.positions[i + 2] = z;
  }
  return connect(m);
}

it('estimates the head on a narrow neck and leaves a plain ball alone', () => {
  const m = figure(100), ball = connect(sphere(20));
  expect(jointPicks(m, regionTree(m), 2)).toHaveLength(1);
  expect(jointPicks(ball, regionTree(ball), 2)).toHaveLength(0);
});

it.each([2, 3])('makes %i closed parts from coloured bands', async (count) => {
  const engine = await loadEngine(), mesh = connect(sphere(20, 36));
  const rgb = new Uint8Array(mesh.indices.length);
  mesh.source.forEach((_, t) => {
    const z = [0, 1, 2].reduce((v, k) => v + mesh.positions[3 * mesh.indices[3 * t + k]! + 2]! / 3, 0);
    rgb.set(z > 10 ? [255, 0, 0] : count === 3 && z < -10 ? [0, 255, 0] : [0, 0, 255], 3 * t);
  });
  const groups = colourGroups(mesh, rgb, 6, 2, 0.4);
  expect(groups).toHaveLength(count);
  expect(colourGroups(mesh, rgb, 2, 2, 0.4)).toHaveLength(2);
  const parts = cutColours(engine, mesh, groups.slice(1).map((g) => g.object));
  expect(parts).toHaveLength(count);
  for (const { mesh: part } of parts) {
    expect(checkMesh(engine, part).issues).toEqual([]);
    expect(part.source.includes(-1)).toBe(true);
    let error = 0;
    part.indices.forEach((v, i) => {
      if (part.source[Math.floor(i / 3)] === -1) error = Math.max(error, Math.abs(Math.abs(part.positions[3 * v + 2]!) - 10));
    });
    expect(error).toBeLessThan(0.07);
  }
});

it('keeps a thin stripe with its surroundings even when it has a large area', () => {
  const mesh = connect(sphere(10, 100)), rgb = new Uint8Array(mesh.indices.length);
  mesh.source.forEach((_, t) => {
    const z = [0, 1, 2].reduce((v, k) => v + mesh.positions[3 * mesh.indices[3 * t + k]! + 2]! / 3, 0);
    rgb.set(z > 0 && z < 0.32 ? [255, 0, 0] : [0, 0, 255], 3 * t);
  });
  expect(colourGroups(mesh, rgb, 6, 2, 0.2)).toHaveLength(2);
  expect(colourGroups(mesh, rgb, 6, 2, 0.4)).toHaveLength(1);
});
