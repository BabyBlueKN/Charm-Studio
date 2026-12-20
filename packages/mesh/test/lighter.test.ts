import { expect, it } from 'vitest';
import { checkMesh, connect, loadEngine, triangleArea, volume } from '../src/index';
import type { Local } from '../src/cut';
import { edges } from '../src/topology';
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
  const start = performance.now(), made = lighter(engine, m, new Uint8Array(m.indices.length / 3), 0.05), ms = performance.now() - start;
  console.log(`lighter: sphere ${made.before} -> ${made.after} triangles in ${ms.toFixed(0)} ms`);
  expect(made.after).toBeLessThan(0.5 * made.before);
  expect(made.asWas).toBe(0);
  expect(checkMesh(engine, made.mesh).ready).toBe(true);
}, 120_000);

const middle = (p: ArrayLike<number>, x: ArrayLike<number>, t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
const whole = (q: { vertProperties: ArrayLike<number>; triVerts: Uint32Array }): Local => ({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts, source: Int32Array.from({ length: q.triVerts.length / 3 }, (_, t) => t) });
/** Several closed bodies as one model, each triangle its own file triangle. */
function together(...bodies: Local[]): Local {
  const positions: number[] = [], indices: number[] = [];
  for (const b of bodies) {
    const at = positions.length / 3;
    for (const v of b.positions) positions.push(v);
    for (const i of b.indices) indices.push(i + at);
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), source: Int32Array.from({ length: indices.length / 3 }, (_, t) => t) };
}

it('keeps an eye painted in three colours inside one part, on a model of over 200,000 triangles', async () => {
  const engine = await loadEngine(), m = whole(engine.Manifold.cube([40, 40, 40], true).refineToLength(0.3).getMesh()), count = m.indices.length / 3;
  expect(count).toBeGreaterThan(200_000);
  // On the top face: a dark ring, a pupil in it and a small highlight, 1 mm across. All of it goes to the same part.
  const paint = Uint32Array.from({ length: count }, (_, t) => {
    const x = middle(m.positions, m.indices, t, 0), y = middle(m.positions, m.indices, t, 1);
    if (middle(m.positions, m.indices, t, 2) < 19.99) return 0;
    return Math.hypot(x - 2, y - 2) < 0.5 ? 3 : Math.hypot(x, y) < 3 ? 2 : Math.hypot(x, y) < 6 ? 1 : 0;
  });
  const areas = (mesh: Local): number[] => {
    const a = [0, 0, 0, 0];
    for (let t = 0; t < mesh.indices.length / 3; t++) a[paint[mesh.source[t]!]!]! += triangleArea(mesh.positions, mesh.indices, t);
    return a;
  };
  const start = performance.now(), made = lighter(engine, m, new Uint8Array(count), 0.05, paint), ms = performance.now() - start;
  console.log(`lighter: painted cube ${made.before} -> ${made.after} triangles in ${ms.toFixed(0)} ms`);
  expect(made.asWas).toBe(0);
  expect(made.after).toBeLessThan(0.2 * made.before);
  expect(checkMesh(engine, made.mesh).ready).toBe(true);
  expect(volume(made.mesh)).toBeCloseTo(64000, -1);
  const was = areas(m), is = areas(made.mesh);
  for (let c = 0; c < 4; c++) expect(Math.abs(is[c]! - was[c]!) / was[c]!).toBeLessThan(0.03);
  // Without the paint the eye is gone: this is what the paint is given for.
  const bare = lighter(engine, m, new Uint8Array(count), 0.05);
  expect(areas(bare.mesh)[3]).toBe(0);
  expect(ms).toBeLessThan(10_000);
}, 120_000);

it('never takes the file triangle of a new triangle from another body, however near', async () => {
  const engine = await loadEngine(), plate = (z: number): Local => whole(engine.Manifold.cube([40, 40, 2], true).translate([0, 0, z]).refineToLength(0.5).getMesh());
  // Two plates 0.01 mm apart; the lower one painted in two halves along x, the upper one along y.
  const low = plate(0), m = together(low, plate(2.01)), count = m.indices.length / 3, lowCount = low.indices.length / 3;
  const paint = Uint32Array.from({ length: count }, (_, t) => Number(middle(m.positions, m.indices, t, t < lowCount ? 0 : 1) > 0));
  for (const given of [undefined, paint]) {
    const made = lighter(engine, m, new Uint8Array(count), 0.05, given);
    expect(made.after).toBeLessThan(0.5 * made.before);
    expect(made.asWas).toBe(0);
    let other = 0, wrong = 0;
    for (let t = 0; t < made.after; t++) {
      const s = made.mesh.source[t]!, lower = middle(made.mesh.positions, made.mesh.indices, t, 2) < 1.005;
      if (s < lowCount !== lower) other++;
      const side = middle(made.mesh.positions, made.mesh.indices, t, lower ? 0 : 1);
      if (given && Math.abs(side) > 0.5 && Number(side > 0) !== paint[s]) wrong++;
    }
    expect(other).toBe(0);
    expect(wrong).toBe(0);
  }
});

it('keeps a very small body as it was, where lighter it would be gone', async () => {
  const engine = await loadEngine(), cube = whole(engine.Manifold.cube([40, 40, 40], true).refineToLength(0.8).getMesh()), cubeCount = cube.indices.length / 3;
  const speck = whole(engine.Manifold.sphere(0.02, 12).translate([0, 0, 25]).getMesh()), m = together(cube, speck);
  const made = lighter(engine, m, new Uint8Array(m.indices.length / 3), 0.05);
  expect(made.after).toBeLessThan(0.2 * made.before);
  expect(made.asWas).toBe(1);
  expect(edges(made.mesh.indices).shells).toBe(2);
  // Every triangle of the small body is there, each its own file triangle.
  const kept = Array.from(made.mesh.source).filter((s) => s >= cubeCount).sort((a, b) => a - b);
  expect(kept).toEqual(Array.from({ length: speck.indices.length / 3 }, (_, t) => cubeCount + t));
  expect(volume(made.mesh)).toBeCloseTo(volume(m), 3);
});

it('keeps a body as it was when lighter it would lose one of its paints', async () => {
  const engine = await loadEngine(), cube = whole(engine.Manifold.cube([40, 40, 40], true).refineToLength(0.8).getMesh()), count = cube.indices.length / 3;
  // One triangle painted alone, and a tolerance wider than it: the library takes the patch away.
  const paint = new Uint32Array(count);
  paint[0] = 1;
  const made = lighter(engine, cube, new Uint8Array(count), 2, paint);
  expect(made.mesh).toBe(cube);
  expect(made.asWas).toBe(1);
  // The same patch stays when the tolerance is smaller than it.
  const fine = lighter(engine, cube, new Uint8Array(count), 0.05, paint);
  expect(fine.asWas).toBe(0);
  expect(fine.after).toBeLessThan(0.2 * fine.before);
  expect(Array.from(fine.mesh.source).filter((s) => paint[s]).length).toBeGreaterThan(0);
});
