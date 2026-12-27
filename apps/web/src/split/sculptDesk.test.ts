/** Brushing in the worker (sculptDesk.ts): what is sent back, and that the kept step makes the same again. */
import { expect, it, vi } from 'vitest';
import { fromStretches, partPicture, Sculptor, triangleArea, type PartPicture, type TriMesh } from '@charm-studio/mesh';
import { slab } from '../../../../packages/mesh/test/brushShapes';
import { box } from '../../../../packages/mesh/test/shapes';
import { splitterDefaults } from '@charm-studio/defaults';
import { KeptDesk } from './keptDesk';
import { readRecipe } from './recipe';
import { sculptDesk, type MovedPoints } from './sculptDesk';
import type { PartData } from './worker';

type Mesh = TriMesh & { source: Int32Array };
const whole = (m: TriMesh): Mesh => ({ positions: m.positions, indices: m.indices, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) });
function desk(mesh: Mesh) {
  const parts = new Map([['0', mesh]]);
  return { parts, d: sculptDesk({ part: (k) => parts.get(k)!, paint: () => Promise.resolve(null), picture: (m) => partPicture(m, mesh), keep: (name, m) => { parts.set(name, m); return { key: name } as PartData; }, buffers: () => [], kept: new KeptDesk(() => mesh) }) };
}
/** The screen: the picture, with what is sent put in as the view does it. */
function screen(shape: PartPicture) {
  const positions = [...shape.positions], indices = [...shape.indices];
  return {
    put: (p: MovedPoints | null): void => {
      p!.at.forEach((v, i) => { for (let k = 0; k < 3; k++) positions[3 * v + k] = p!.positions[3 * i + k]!; });
      p!.faces!.at.forEach((t, i) => { for (let k = 0; k < 3; k++) indices[3 * t + k] = p!.faces!.corners[3 * i + k]!; });
      positions.length = 3 * p!.used!.points;
      indices.length = 3 * p!.used!.triangles;
    },
    now: () => ({ positions: positions.slice(), indices: indices.slice() }),
    /** Each triangle by the places of its corners. */
    faces: () => Array.from({ length: indices.length / 3 }, (_, t) => [0, 1, 2].map((k) => positions.slice(3 * indices[3 * t + k]!, 3 * indices[3 * t + k]! + 3).join()).join(' ')),
  };
}
const how = { kind: 'puff', radiusMm: 3, strength: 0.6, free: false, mirror: false } as const, down = (x: number): [number, number, number][] => [[x, 0, -50]].map(([a, b, c]) => { const l = Math.hypot(a!, b!, c!); return [a! / l, b! / l, c! / l]; });

for (const [name, m] of [['a fine one', whole(slab((x) => -0.5 * Math.abs(x)))], ['a box of twelve triangles, divided first', whole(box(20, 20, 20))]] as const) it(`tells what moved, and makes the same of the kept step: ${name}`, async () => {
  const { parts, d } = desk(m), { picture } = await d.sculptOpen('0'), eye: [number, number, number] = [2, 0, 50], view = screen(picture), still = view.now();
  expect(d.sculptSteps()).toBeNull();
  view.put(d.sculptGo(how, eye, down(0), null));
  const p = d.sculptGo(null, eye, [...down(2), ...down(4)], 'end')!;
  expect([p.back, p.forth]).toEqual([1, 0]);
  expect(p.at.length).toBeGreaterThan(10);
  expect([...p.at]).toEqual([...p.at].sort((a, b) => a - b));
  view.put(p);
  // What is large under the brush was divided.
  expect(p.used!.triangles).toBeGreaterThan(still.indices.length / 3);
  const step = JSON.parse(JSON.stringify(d.sculptSteps())), made = await d.sculpt('0', step), one = parts.get('0.1')!;
  // On the box it is beside an edge, where it does less.
  expect(made.movedMm).toBeGreaterThan(0.02);
  expect(view.faces()).toEqual(screen(partPicture(one, m)).faces());
  // Made again without the tool, as in a model that is opened again.
  const other = desk(m);
  await other.d.sculpt('0', step);
  expect(other.parts.get('0.1')!.positions).toEqual(one.positions);
  expect(other.parts.get('0.1')!.source).toEqual(one.source);
  // Back is as it was, on the screen too.
  const b = d.sculptBack('back')!;
  view.put(b);
  expect(d.sculptSteps()).toBeNull();
  expect(view.now()).toEqual(still);
});
it('keeps what is protected after it is closed, for the other tools and the next time, until it is let go', async () => {
  const m = whole(slab(() => 0)), { parts, d } = desk(m), eye: [number, number, number] = [0, 0, 50];
  expect((await d.sculptOpen('0')).some).toBe(false);
  expect(d.sculptGo({ ...how, kind: 'protect' }, eye, down(0), 'end')!.some).toBe(true);
  d.sculptClose();
  const { faces, id } = d.keptOn('0')!, shown = d.keptShown('0')!;
  expect(faces.length).toBeGreaterThan(1);
  expect(shown).toContain(1);
  // Opened again it holds from the start, and the step that is kept knows of it.
  expect((await d.sculptOpen('0')).some).toBe(true);
  expect(d.sculptGo(how, eye, down(0), 'end')!.at).toHaveLength(0);
  d.sculptGo({ ...how, free: true, radiusMm: 3 }, eye, down(4.5), 'end');
  const step = JSON.parse(JSON.stringify(d.sculptSteps()));
  expect(step.protect).toEqual({ faces });
  await d.sculpt('0', step);
  d.sculptClose();
  const one = parts.get('0.1')!, other = desk(m);
  await other.d.sculpt('0', step);
  expect(other.parts.get('0.1')!.positions).toEqual(one.positions);
  // On the model after the step, and on the one before it when that is taken back.
  // Its large sides were divided for the brush, so the triangles are others there: the same place all in all.
  const area = (mesh: Mesh, list: number[]): number => fromStretches(list, mesh.source.length).reduce((sum, on, t) => sum + (on ? triangleArea(mesh.positions, mesh.indices, t) : 0), 0);
  expect(area(one, d.keptOn('0.1')!.faces)).toBeCloseTo(area(m, faces), 4);
  expect(d.keptOn('0')!.faces).toEqual(faces);
  expect(d.keptOn('0')!.id).toBeGreaterThan(id);
  d.keptClear();
  expect(d.keptOn('0')).toBeNull();
  expect(d.keptShown('0')).toBeNull();
});
it('says so when strokes belong to another model', async () => {
  const { d } = desk(whole(box(20, 20, 20)));
  await expect(d.sculpt('0', { strokes: [{ kind: 'smooth', radiusMm: 3, strength: 1, dabs: [[99, 0, 0, 0]] }], folds: { closeMm: 0.6, wideTimes: 2.5, turn: 0.45, weak: 0.5, round: 0.5, times: 1.3, longMm: 4, wrinkle: 3 }, sizes: {} as never })).rejects.toThrow('another model');
});
it('is read back from a kept model only when nothing of it is damaged', () => {
  const sculpt = { strokes: [{ kind: 'smooth', radiusMm: 3, strength: 0.5, dabs: [[1, 0, 0, 5]] }, { kind: 'move', radiusMm: 3, strength: 1, free: true, dabs: [[1, 0, 0, 5]], by: [[0, 0, 1]] }], folds: { ...splitterDefaults.folds }, sizes: { ...splitterDefaults.brush.sizes } }, read = (s: unknown) => readRecipe({ version: 1, tallMm: 100, turns: 0, names: {}, cuts: [structuredClone({ part: '0', sculpt: s })] });
  expect(read(sculpt)).not.toBeNull();
  expect(read({ ...sculpt, fineMm: 0.8 })).not.toBeNull();
  expect(read({ ...sculpt, protect: { faces: [3, 2, 9, 1] } })).not.toBeNull();
  expect(read({ ...sculpt, protect: { faces: [3, 2], fineMm: 0.8 } })).not.toBeNull();
  for (const protect of [{ faces: [3, 2], fineMm: 0 }, [3, 2], {}, ...[[], [3], [3, 0], [3, 2, 4, 1], [-1, 2], 'all'].map((faces) => ({ faces }))]) expect(read({ ...sculpt, protect })).toBeNull();
  const [one, two] = sculpt.strokes;
  for (const bad of [null, {}, { ...sculpt, strokes: [] }, { ...sculpt, strokes: [{ ...one, kind: 'paint' }] }, { ...sculpt, strokes: [{ ...one, dabs: [[1, 0, 0]] }] }, { ...sculpt, strokes: [{ ...one, radiusMm: 0 }] }, { ...sculpt, strokes: [{ ...two, by: [] }] }, { ...sculpt, strokes: [{ ...one, by: [[0, 0, 1]] }] }, { ...sculpt, folds: undefined }, { ...sculpt, sizes: {} }, { ...sculpt, fineMm: 0 }]) expect(read(bad), JSON.stringify(bad)?.slice(0, 80)).toBeNull();
});
it('takes a stroke back on the screen too when it goes through the surface or cannot be made', async () => {
  const m = whole(box(40, 40, 1, -20, -20, -0.5)), { d } = desk(m), { picture } = await d.sculptOpen('0'), eye: [number, number, number] = [0, 0, 50], view = screen(picture), { put } = view, still = view.now();
  const press = { ...how, kind: 'press', radiusMm: 15, strength: 1 } as const;
  put(d.sculptGo(press, eye, down(0), null));
  put(d.sculptGo(null, eye, down(1), null));
  put(d.sculptGo(null, eye, down(8), null));
  expect(view.now()).not.toEqual(still);
  const last = d.sculptGo(null, eye, down(8), 'end')!;
  put(last);
  expect(last).toMatchObject({ why: 'crosses', back: 0 });
  expect(view.now()).toEqual(still);
  expect(d.sculptSteps()).toBeNull();
  // Something fails in the middle of a stroke.
  put(d.sculptGo(how, eye, down(0), null));
  const quiet = vi.spyOn(console, 'warn').mockImplementation(() => undefined), lift = vi.spyOn(Sculptor.prototype as unknown as { lift(): void }, 'lift').mockImplementation(() => { throw new RangeError('too much'); });
  const failed = d.sculptGo(null, eye, down(6), null)!;
  lift.mockRestore();
  quiet.mockRestore();
  put(failed);
  expect(failed.why).toBe('failed');
  expect(view.now()).toEqual(still);
  // The next one goes as ever.
  expect(d.sculptGo(how, eye, down(0), 'end')).toMatchObject({ back: 1 });
});
