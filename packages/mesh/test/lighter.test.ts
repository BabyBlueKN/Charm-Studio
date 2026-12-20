import { expect, it } from 'vitest';
import { checkMesh, connect, loadEngine, volume } from '../src/index';
import { lighter } from '../src/lighter';

it('makes a dense model lighter, keeps its shape and the edge between two colours', async () => {
  const engine = await loadEngine(), q = engine.Manifold.cube([40, 40, 40], true).refineToLength(0.8).getMesh();
  const m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
  const mid = (p: ArrayLike<number>, x: ArrayLike<number>, t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  // Painted: the top half one colour, cut along a slanted line, so the edge is no edge of the box.
  const colour = Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(mid(m.positions, m.indices, t, 2) > 0.3 * mid(m.positions, m.indices, t, 0)));
  const made = lighter(engine, m, colour, 0.05);
  expect(made.before).toBe(m.indices.length / 3);
  expect(made.after).toBeLessThan(0.2 * made.before);
  expect(checkMesh(engine, made.mesh).ready).toBe(true);
  expect(volume(made.mesh)).toBeCloseTo(64000, -1);
  // Each new triangle has the colour of the file triangle it stands for, and lies on its side of the painted line.
  let wrong = 0;
  for (let t = 0; t < made.after; t++) {
    const c = colour[made.mesh.source[t]!]!, z = mid(made.mesh.positions, made.mesh.indices, t, 2), x = mid(made.mesh.positions, made.mesh.indices, t, 0);
    if (Math.abs(z - 0.3 * x) > 0.6 && Number(z > 0.3 * x) !== c) wrong++;
  }
  expect(wrong).toBe(0);
});

it('gives the model back as it was when nothing would be saved', async () => {
  const engine = await loadEngine(), q = engine.Manifold.sphere(20, 64).getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
  const made = lighter(engine, m, new Uint8Array(m.indices.length / 3), 0.0001);
  expect(made.mesh).toBe(m);
  expect(made.after).toBe(made.before);
});

it('makes a model of several hundred thousand triangles lighter too', async () => {
  const engine = await loadEngine(), q = engine.Manifold.sphere(30, 900).getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
  expect(m.indices.length / 3).toBeGreaterThan(300_000);
  const made = lighter(engine, m, new Uint8Array(m.indices.length / 3), 0.05);
  expect(made.after).toBeLessThan(0.5 * made.before);
  expect(checkMesh(engine, made.mesh).ready).toBe(true);
}, 120_000);
