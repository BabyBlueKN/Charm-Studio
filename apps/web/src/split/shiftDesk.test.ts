/** Move a part in the worker: what is chosen by clicks and by the brush, the points on the screen, and the step that is kept. */
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { checkMesh, connect, loadEngine, neighboursOf, packChoice, soundAs, unpackChoice, type Engine, type PartPicture, type TriMesh, type Vec3 } from '@charm-studio/mesh';
vi.mock('comlink', async (real) => ({ ...(await real<object>()), transfer: (v: unknown) => v }));
import { readRecipe, uncutSteps } from './recipe';
import { shiftDesk } from './shiftDesk';

type Mesh = TriMesh & { source: Int32Array };
let engine: Engine, mesh: Mesh, near: Int32Array, held: boolean, kept: Mesh | null;
/** A bar 4 x 4 x 20 that stands on a plate. */
beforeAll(async () => {
  engine = await loadEngine();
  const box = engine.Manifold.cube, raw = box([20, 20, 4], true).translate([0, 0, -2]).add(box([4, 4, 21], true).translate([0, 0, 9.5])).refineToLength(0.7).getMesh();
  mesh = connect({ positions: Float32Array.from(raw.vertProperties), indices: raw.triVerts });
  near = neighboursOf(mesh.indices, mesh.positions.length / 3);
});
beforeEach(() => { held = false; kept = null; });
/** The picture has a point of its own for each corner, as where colours meet. */
const picture = (m: Mesh): PartPicture => ({ positions: Float32Array.from({ length: 3 * m.indices.length }, (_, i) => m.positions[3 * m.indices[Math.floor(i / 3)]! + (i % 3)]!), normals: new Float32Array(3 * m.indices.length), indices: Uint32Array.from(m.indices.keys()), cut: { positions: new Float32Array(), indices: new Uint32Array() } }) as unknown as PartPicture;
const desk = () => shiftDesk({
  part: () => mesh, picture, buffers: () => [], against: () => (held ? 'protected' : null), sound: async (made, before) => soundAs(engine, made, before),
  keep: (_, m) => { kept = m; return {} as never; },
});
const mid = (t: number, k: number): number => [0, 1, 2].reduce((s, c) => s + mesh.positions[3 * mesh.indices[3 * t + c]! + k]! / 3, 0);
const bar = (above = 1e-4): string => packChoice(mesh, Uint8Array.from({ length: mesh.indices.length / 3 }, (_, t) => Number(mid(t, 2) > above)));
const size = (text: string | null): number => (text ? unpackChoice(mesh, text, near).reduce((a, b) => a + b, 0) : 0);

it('puts together what is clicked, and leaves out what is clicked again', () => {
  const d = desk(), low = bar(), top = bar(10), one = d.shiftAdd('0', null, top), both = d.shiftAdd('0', one.text, low);
  expect(size(one.text)).toBe(size(top));
  expect(one.shape!.indices.length).toBeGreaterThan(0);
  expect(size(both.text)).toBe(size(low));
  expect(size(d.shiftAdd('0', both.text, top).text)).toBe(size(low) - size(top));
  expect(d.shiftAdd('0', low, low)).toEqual({ text: null, shape: null });
});
it('takes what the brush went over, on the side that is seen, and nothing beside the model', () => {
  const d = desk(), eye: Vec3 = [30, 0, 12], a = d.shiftBrush('0', null, eye, [[-1, 0, 0], [-1, 0, 0.05]], 6), on = unpackChoice(mesh, a.text!, near), took = [...on.keys()].filter((t) => on[t]);
  expect(took.length).toBeGreaterThan(20);
  for (const t of took) { expect(mid(t, 2)).toBeGreaterThan(8); expect(mid(t, 0)).toBeGreaterThan(-1.5); }
  expect(d.shiftBrush('0', a.text, eye, [[0, 1, 0]], 6).text).toBe(a.text);
});
it('takes nothing through what is cut away while looking inside', () => {
  // All in front of the middle is cut away, and the brush comes out inside the model there.
  expect(desk().shiftBrush('0', null, [30, 0, 12], [[-1, 0, 0]], 6, [-1, 0, 0, 0]).text).toBeNull();
});
it('moves the points on the screen as the model is kept afterwards', async () => {
  const d = desk(), text = bar(), sizes = { softMm: 8, offset: [3, 0, 0] as Vec3 }, { picture: shown, middle, furthestMm } = d.shiftOpen('0', text), p = d.shiftTo(sizes)!;
  expect(middle[2]).toBeGreaterThan(8);
  expect(furthestMm).toBeGreaterThan(19);
  p.at.forEach((q, i) => { shown.positions.set(p.positions.subarray(3 * i, 3 * i + 3), 3 * q); if (i) expect(q).toBeGreaterThan(p.at[i - 1]!); expect(Math.hypot(...p.normals.subarray(3 * i, 3 * i + 3))).toBeCloseTo(1, 4); });
  expect(await d.shift('0', { object: text, ...sizes })).toMatchObject({ movedMm: 3 });
  expect(shown.positions).toEqual(picture(kept!).positions);
  expect(checkMesh(engine, kept!)).toMatchObject({ ready: true, shells: 1, issues: [] });
  expect([kept!.indices, kept!.source]).toEqual([mesh.indices, mesh.source]);
});
it('is refused where it would run into the rest, or a protected place would change', async () => {
  const d = desk();
  await expect(d.shift('0', { object: bar(), softMm: 2, offset: [0, 0, -12] })).rejects.toThrow(/run into/);
  held = true;
  await expect(d.shift('0', { object: bar(), softMm: 8, offset: [1, 0, 0] })).rejects.toThrow('protected');
  expect(kept).toBeNull();
});
it('is read back from a saved design, and refused when it is damaged', () => {
  const step = (shift: object) => ({ version: 1, checked: 1, tallMm: 100, turns: 1, names: {}, cuts: [{ part: '0', made: [1000], shift: { object: 'AA', softMm: 8, offset: [1, 0, -2.5], ...shift } }] }), r = readRecipe(step({}));
  expect(r?.cuts).toEqual(step({}).cuts);
  expect(uncutSteps(r!.cuts)).toBe(true);
  for (const bad of [{ object: '' }, { softMm: 0 }, { offset: [1, 2] }, { offset: [1, 2, null] }, { offset: 'up' }]) expect(readRecipe(step(bad))).toBeNull();
});
