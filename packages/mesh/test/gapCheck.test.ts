import { beforeAll, expect, it } from 'vitest';
import { smallGapDefaults } from '@charm-studio/defaults';
import { loadEngine, MeshError, neighboursOf, smallGaps, TriTree, type Engine, type TriMesh } from '../src';
import { crossings } from '../src/crossings';
import { crossed, meet, region, thin, tight, type Opened } from '../src/gapCheck';
import { gapCase, gapModel, plainFault } from './gapCases';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

const loose = (...points: number[][]): TriMesh => ({ positions: Float32Array.from(points.flat()), indices: Uint32Array.from(points.keys()) });
const line = (...points: number[][]) => new TriTree(Float32Array.from(points.flat()), Uint32Array.from(points.length ? [0, 1, 1] : []));
function opened(mesh: TriMesh, more: Partial<Opened> = {}): Opened {
  return { mesh, before: mesh.positions, side: new Uint8Array(mesh.indices.length / 3), old: mesh.indices.length / 3, roots: line(), edge: line(), eps: 1e-5, tick: () => {}, ...more };
}

it('finds two triangles that run through each other up to exactly their sides, and tells that from touching', () => {
  const flat = [[0, 0, 0], [2, 0, 0], [0, 2, 0]], up = (z: number) => [[0, 0.5, 1 + z], [0, 0.5, z - 1], [3, 0.5, z - 1]];
  const through = loose(...flat, ...up(0));
  expect(crossings(through.positions, through.indices)).toEqual([]);
  for (const [t, u] of [[0, 1], [1, 0]] as const) {
    expect(meet(through, t, u, 1e-5)).toBeCloseTo(0.5);
    expect(meet(loose(...flat, ...up(1)), t, u, 1e-5)).toBe(0);
    expect(meet(loose(...flat, ...up(1.01)), t, u, 1e-5)).toBe(-1);
  }
});

it('counts a shared corner as no crossing, but a crossing that begins there', () => {
  const pair = (...three: number[][]): TriMesh => ({ positions: Float32Array.from([[0, 0, 0], [2, 0, 0], [0, 2, 0], ...three].flat()), indices: Uint32Array.of(0, 1, 2, 0, 3, 4) });
  expect(meet(pair([1, 1, 1], [1, 1, -1]), 0, 1, 1e-5)).toBeGreaterThan(0.5);
  expect(meet(pair([-1, -1, 1], [-1, -1, -1]), 0, 1, 1e-5)).toBe(-1);
  expect(meet(pair([-2, 0, 0], [0, -2, 0]), 0, 1, 1e-5)).toBe(-1);
});

it('looks for crossings along the whole of a long triangle of which one corner moved', () => {
  const before = loose([0, 0, 1], [0.1, 0, 0], [20, 0, 0], [15, -1, 1], [15, 0, 0.3], [15, 1, 1]), mesh = { ...before, positions: before.positions.slice() };
  mesh.positions[2] = 1.5;
  const state = opened(mesh, { before: before.positions }), { changed, around } = region(state, mesh.indices, 0.8);
  expect([...changed]).toEqual([1, 0]);
  expect(around.ids).toEqual([0, 1]);
  expect([...crossed(state, changed, around).bad].sort()).toEqual([0, 1]);
});

it.each([[0.81, 0.77, true], [0.81, 0.805, false], [0.75, 0.71, false], [0.75, 0.68, true], [1.5, 0.79, true], [0.803, 0.798, false], [0.803, 0.79, true]])('judges a wall that goes from %s to %s mm: too thin %s', (was, now, expected) => {
  const { vertProperties: p, triVerts: x } = engine.Manifold.cube([6, 6, was]).refineToLength(2).getMesh(), before = Float32Array.from(p);
  const mesh = { positions: before.map((v, i) => i % 3 === 2 && v > was / 2 ? now : v), indices: x };
  const state = opened(mesh, { before }), { changed, around } = region(state, x, 1);
  expect(thin(state, changed, around, neighboursOf(x, p.length / 3), smallGapDefaults).size > 0).toBe(expected);
});

it.each([[0.797, true], [0.803, false]])('judges a new wall of %s mm, without any allowance: too thin %s', (thick, expected) => {
  const { vertProperties: p, triVerts: x } = engine.Manifold.cube([6, 6, thick]).refineToLength(2).getMesh(), mesh = { positions: Float32Array.from(p), indices: x };
  const state = opened(mesh, { old: 0 }), { changed, around } = region(state, x, 1);
  expect(thin(state, changed, around, neighboursOf(x, p.length / 3), smallGapDefaults).size > 0).toBe(expected);
});

it('leaves out what lies beside the joint in the middle of a large triangle, and nothing more', () => {
  // The joint is one place; the triangle passes 2.4 mm from it, its corners are far away.
  const mesh = (x: number) => loose([-9, 2.4, 0], [9, 2.4, 0], [0, 12, 0], [x, 2.35, 0.1], [x + 0.01, 2.35, 0.1], [x, 2.35, 0.11]);
  const near = (x: number) => { const state = opened(mesh(x), { side: Uint8Array.of(1, 0), roots: line([0, 0, 0], [0, 0, 0]) }); return tight(state, region(state, Uint32Array.of(9), 1).around, smallGapDefaults); };
  expect(near(0)).toBe(false);
  expect(near(1.5)).toBe(true);
  expect(near(5)).toBe(true);
});

it('refuses a slanted pit that breaks out beside the thing and leaves a low wall there', () => {
  const box = engine.Manifold.cube, drill = box([0.4, 0.4, 6], true).translate([0, 0, 3]).rotate([30, 0, 0]), body = box([20, 10, 3], true).translate([0, 0, -1.5]).add(box([12, 4, 3], true).translate([0, 0, 1.5]));
  const { mesh, chosen, stays } = gapModel(body.subtract(drill.translate([2, 1.78, 0.63 - drill.boundingBox().min[2]])), 12, 4);
  let code = '';
  try { smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays }); } catch (e) { code = (e as MeshError).code; }
  expect(code).toBe('too-deep');
});

/** The slow check and the sizes of the model alone must agree with what `smallGaps` says. */
it.each([...Array.from({ length: 24 }, (_, i) => i + 1), 4147])('agrees with the plain, slow check on model %s', seed => {
  const { mesh, chosen, stays, thinMm, besideMm, told } = gapCase(engine, seed), { wallMm, gapMm, jointMm } = smallGapDefaults;
  let result: ReturnType<typeof smallGaps> | undefined;
  try { result = smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays }); } catch (e) { if (!(e instanceof MeshError)) throw e; }
  // A bar with a post close by can still come free by moving aside; the plain check measures the air.
  if (thinMm < wallMm - 0.005) expect(result, JSON.stringify(told)).toBeUndefined();
  if (thinMm > wallMm + 0.3 && besideMm > gapMm + 0.35) expect(result, JSON.stringify(told)).toBeDefined();
  if (result) expect(plainFault(result.mesh, result.chosen, gapMm, jointMm), JSON.stringify(told)).toBeUndefined();
}, 60_000);
