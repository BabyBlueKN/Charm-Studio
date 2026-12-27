/** Brushing in the worker (sculptDesk.ts): what is sent back, and that the kept step makes the same again. */
import { expect, it } from 'vitest';
import { loadEngine, partPicture, type TriMesh } from '@charm-studio/mesh';
import { slab } from '../../../../packages/mesh/test/brushShapes';
import { box } from '../../../../packages/mesh/test/shapes';
import { splitterDefaults } from '@charm-studio/defaults';
import { readRecipe } from './recipe';
import { sculptDesk } from './sculptDesk';
import type { PartData } from './worker';

type Mesh = TriMesh & { source: Int32Array };
const whole = (m: TriMesh): Mesh => ({ positions: m.positions, indices: m.indices, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) });
function desk(mesh: Mesh) {
  const parts = new Map([['0', mesh]]);
  return { parts, d: sculptDesk({ part: (k) => parts.get(k)!, engine: loadEngine, paint: () => Promise.resolve(null), picture: (m) => partPicture(m, mesh), keep: (name, m) => { parts.set(name, m); return { key: name } as PartData; }, buffers: () => [] }) };
}
const how = { kind: 'puff', radiusMm: 3, strength: 0.6, free: false, mirror: false } as const, down = (x: number): [number, number, number][] => [[x, 0, -50]].map(([a, b, c]) => { const l = Math.hypot(a!, b!, c!); return [a! / l, b! / l, c! / l]; });

for (const [name, m] of [['a fine one', whole(slab((x) => -0.5 * Math.abs(x)))], ['a box of twelve triangles, divided first', whole(box(20, 20, 20))]] as const) it(`tells what moved, and makes the same of the kept step: ${name}`, async () => {
  const { parts, d } = desk(m), { picture } = await d.sculptOpen('0'), eye: [number, number, number] = [2, 0, 50], still = picture.positions.slice();
  expect(d.sculptSteps()).toBeNull();
  d.sculptGo(how, eye, down(0), null);
  const p = d.sculptGo(null, eye, [...down(2), ...down(4)], 'end')!;
  expect([p.back, p.forth]).toEqual([1, 0]);
  expect(p.at.length).toBeGreaterThan(10);
  expect([...p.at]).toEqual([...p.at].sort((a, b) => a - b));
  p.at.forEach((v, i) => { for (let k = 0; k < 3; k++) picture.positions[3 * v + k] = p.positions[3 * i + k]!; });
  const step = JSON.parse(JSON.stringify(d.sculptSteps())), made = await d.sculpt('0', step), one = parts.get('0.1')!;
  expect(made.crossed).toBe(0);
  expect(made.movedMm).toBeGreaterThan(0.05);
  // Made again without the tool, as in a model that is opened again.
  const other = desk(m);
  await other.d.sculpt('0', step);
  expect(other.parts.get('0.1')!.positions).toEqual(one.positions);
  expect(other.parts.get('0.1')!.source).toEqual(one.source);
  // Back is as it was, on the screen too.
  const b = d.sculptBack('back')!;
  b.at.forEach((v, i) => { for (let k = 0; k < 3; k++) picture.positions[3 * v + k] = b.positions[3 * i + k]!; });
  expect(d.sculptSteps()).toBeNull();
  // What the last dab moved was sent before as well, so it is all there only when each answer was taken.
  expect(b.at.length).toBeGreaterThanOrEqual(p.at.length);
  expect(picture.positions).toEqual(still);
});
it('says so when strokes belong to another model', async () => {
  const { d } = desk(whole(box(20, 20, 20)));
  await expect(d.sculpt('0', { strokes: [{ kind: 'smooth', radiusMm: 3, strength: 1, dabs: [[99, 0, 0, 0]] }], folds: { closeMm: 0.6, wideTimes: 2.5, turn: 0.45, weak: 0.5, round: 0.5, times: 1.3, longMm: 4, wrinkle: 3 }, sizes: {} as never })).rejects.toThrow('another model');
});
it('is read back from a kept model only when nothing of it is damaged', () => {
  const sculpt = { strokes: [{ kind: 'smooth', radiusMm: 3, strength: 0.5, dabs: [[1, 0, 0, 5]] }, { kind: 'move', radiusMm: 3, strength: 1, free: true, dabs: [[1, 0, 0, 5]], by: [[0, 0, 1]] }], folds: { ...splitterDefaults.folds }, sizes: { ...splitterDefaults.brush.sizes } }, read = (s: unknown) => readRecipe({ version: 1, tallMm: 100, turns: 0, names: {}, cuts: [structuredClone({ part: '0', sculpt: s })] });
  expect(read(sculpt)).not.toBeNull();
  expect(read({ ...sculpt, fineMm: 0.8 })).not.toBeNull();
  const [one, two] = sculpt.strokes;
  for (const bad of [null, {}, { ...sculpt, strokes: [] }, { ...sculpt, strokes: [{ ...one, kind: 'paint' }] }, { ...sculpt, strokes: [{ ...one, dabs: [[1, 0, 0]] }] }, { ...sculpt, strokes: [{ ...one, radiusMm: 0 }] }, { ...sculpt, strokes: [{ ...two, by: [] }] }, { ...sculpt, strokes: [{ ...one, by: [[0, 0, 1]] }] }, { ...sculpt, folds: undefined }, { ...sculpt, sizes: {} }, { ...sculpt, fineMm: 0 }]) expect(read(bad), JSON.stringify(bad)?.slice(0, 80)).toBeNull();
});
