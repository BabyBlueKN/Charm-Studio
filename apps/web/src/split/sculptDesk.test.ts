/** Brushing in the worker (sculptDesk.ts): what is sent back, and that the kept step makes the same again. */
import { expect, it, vi } from 'vitest';
import { fromStretches, LookPlaces, madeFine, partPicture, Sculptor, triangleArea, type Look, type PartPicture, type TriMesh } from '@charm-studio/mesh';
import { slab } from '../../../../packages/mesh/test/brushShapes';
import { box } from '../../../../packages/mesh/test/shapes';
import { splitterDefaults } from '@charm-studio/defaults';
import { KeptDesk, type Spared } from './keptDesk';
import { readRecipe } from './recipe';
import { sculptDesk, type MovedPoints } from './sculptDesk';
import type { PartData } from './worker';

type Mesh = TriMesh & { source: Int32Array };
const whole = (m: TriMesh): Mesh => ({ positions: m.positions, indices: m.indices, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) });
function desk(mesh: Mesh, look?: Look, sound = true) {
  const parts = new Map([['0', mesh]]), looks = new Map<string, LookPlaces>();
  return { parts, looks, d: sculptDesk({ part: (k) => parts.get(k)!, paint: () => Promise.resolve(null), picture: (m, key) => partPicture(m, mesh, look, looks.get(key)), keep: (key, m, was) => { parts.set(`${key}.1`, m); looks.set(`${key}.1`, new LookPlaces(m, was, looks.get(key))); return { key: `${key}.1` } as PartData; }, sound: () => Promise.resolve(sound), buffers: () => [], kept: new KeptDesk(() => mesh) }) };
}
/** The screen: the picture, with what is sent put in as the view does it. */
function screen(shape: PartPicture & { used?: { points: number; triangles: number } }) {
  const { points, triangles } = shape.used ?? { points: shape.positions.length / 3, triangles: shape.indices.length / 3 }, positions = [...shape.positions.slice(0, 3 * points)], indices = [...shape.indices.slice(0, 3 * triangles)], uv = [...(shape.uv?.slice(0, 2 * points) ?? [])];
  return {
    put: (p: MovedPoints | null): void => {
      p!.at.forEach((v, i) => { for (let k = 0; k < 3; k++) positions[3 * v + k] = p!.positions[3 * i + k]!; });
      p!.faces!.at.forEach((t, i) => { for (let k = 0; k < 3; k++) indices[3 * t + k] = p!.faces!.corners[3 * i + k]!; });
      p!.at.forEach((v, i) => { for (let k = 0; k < 2 && p!.uv; k++) uv[2 * v + k] = p!.uv[2 * i + k]!; });
      uv.length = shape.uv ? 2 * p!.used!.points : 0;
      positions.length = 3 * p!.used!.points;
      indices.length = 3 * p!.used!.triangles;
    },
    now: () => ({ positions: positions.slice(), indices: indices.slice() }),
    /** Of each corner of each triangle: its place in the picture of the surface. */
    looks: () => indices.flatMap((v) => [uv[2 * v]!, uv[2 * v + 1]!]),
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
  const { id, ...places } = d.keptOn('0')!, { faces } = places, shown = d.keptShown('0');
  expect(faces.length).toBeGreaterThan(1);
  expect(shown.corners).toContain(1);
  // Opened again it holds from the start, and the step that is kept knows of it.
  expect((await d.sculptOpen('0')).some).toBe(true);
  expect(d.sculptGo(how, eye, down(0), 'end')!.at).toHaveLength(0);
  d.sculptGo({ ...how, free: true, radiusMm: 3 }, eye, down(4.5), 'end');
  const step = JSON.parse(JSON.stringify(d.sculptSteps()));
  expect(step.protect).toEqual(places);
  await d.sculpt('0', step);
  d.sculptClose();
  const one = parts.get('0.1')!, other = desk(m);
  await other.d.sculpt('0', step);
  expect(other.parts.get('0.1')!.positions).toEqual(one.positions);
  // On the model after the step, and on the one before it when that is taken back.
  // Its large sides were divided for the brush, so the triangles are others there: the same place all in all.
  const area = (mesh: Mesh, { faces: list, pieces }: Spared): number => (pieces ? pieces.corners.reduce((sum, _, i) => sum + (i % 3 ? 0 : triangleArea(Float32Array.from(pieces.points), Uint32Array.from(pieces.corners), i / 3)), 0) : 0) + fromStretches(list, mesh.source.length).reduce((sum, on, t) => sum + (on ? triangleArea(mesh.positions, mesh.indices, t) : 0), 0);
  expect(places.fineMm).toBe(d.keptOn('0')!.fineMm);
  expect(area(one, d.keptOn('0.1')!)).toBeCloseTo(area(places.fineMm ? (madeFine(m, places.fineMm) as Mesh) : m, places), 2);
  expect(d.keptOn('0')!.faces).toEqual(faces);
  expect(d.keptOn('0')!.id).toBeGreaterThan(id);
  d.keptClear();
  expect(d.keptOn('0')).toBeNull();
  expect(d.keptShown('0')).toEqual({ corners: null, pieces: null });
});
it('says so when strokes belong to another model', async () => {
  const { d } = desk(whole(box(20, 20, 20)));
  await expect(d.sculpt('0', { strokes: [{ kind: 'smooth', radiusMm: 3, strength: 1, dabs: [[99, 0, 0, 0]] }], folds: { closeMm: 0.6, wideTimes: 2.5, turn: 0.45, weak: 0.5, round: 0.5, times: 1.3, longMm: 4, wrinkle: 3 }, sizes: {} as never })).rejects.toThrow('another model');
});
it('is read back from a kept model only when nothing of it is damaged', () => {
  const sculpt = { strokes: [{ kind: 'smooth', radiusMm: 3, strength: 0.5, dabs: [[1, 0, 0, 5]] }, { kind: 'move', radiusMm: 3, strength: 1, free: true, dabs: [[1, 0, 0, 5]], by: [[0, 0, 1]] }], folds: { ...splitterDefaults.folds }, sizes: { ...splitterDefaults.brush.sizes } }, read = (s: unknown) => readRecipe({ version: 1, tallMm: 100, turns: 0, names: {}, cuts: [structuredClone({ part: '0', sculpt: s })] });
  expect(read(sculpt)).not.toBeNull();
  expect(read({ ...sculpt, fineMm: 0.8 })).not.toBeNull();
  // Strokes from before Smooth reached further on divided skin: it is read as none of that, and may be saved so again.
  const { smoothWide: _, ...older } = sculpt.sizes, old = read({ ...sculpt, sizes: older })!;
  expect(old.cuts[0]).toMatchObject({ sculpt: { sizes: { ...older, smoothWide: 0 } } });
  expect(readRecipe(JSON.parse(JSON.stringify(old)))).toEqual(old);
  for (const smoothWide of [-1, 'x', null, 1e6]) expect(read({ ...sculpt, sizes: { ...older, smoothWide } })).toBeNull();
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
it('what is on the screen after Done is what the step makes, whatever was given up or undone before', async () => {
  let seed = 5;
  const random = (): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; }, one = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!, eye: [number, number, number] = [0, 0, 50];

  for (let round = 0; round < 6; round++) {
    const m = whole(slab((x) => -0.5 * Math.abs(x), 8, 0.8)), { parts, d } = desk(m), { picture } = await d.sculptOpen('0'), view = screen(picture);
    for (let i = 0; i < 12; i++) {
      const at = 5 * (2 * random() - 1), kind = one(['puff', 'press', 'smooth', 'move', 'sharpen', 'protect'] as const), after = one(['end', 'end', 'end', 'drop', null] as const);
      view.put(d.sculptGo({ ...how, kind, radiusMm: 2 + random(), free: random() < 0.5 }, eye, down(at), null));
      view.put(d.sculptGo(null, eye, [...down(at + 0.6), ...down(at + 1.2)], after));
      if (random() < 0.3) view.put(d.sculptBack(one(['back', 'forth'])));

    }
    // Always with one that is still under way.
    view.put(d.sculptGo({ ...how, kind: 'puff', free: true }, eye, down(1), null));
    const steps = d.sculptSteps();
    if (!steps) continue;
    const step = JSON.parse(JSON.stringify(steps)), other = desk(m);
    await d.sculpt('0', step);
    await other.d.sculpt('0', step);
    const [a, b] = [parts.get('0.1')!, other.parts.get('0.1')!];
    expect(a.positions).toEqual(b.positions);
    expect(a.indices).toEqual(b.indices);
    expect(a.source).toEqual(b.source);
  }
}, 60_000);
it('the picture of the surface stays where it was on the skin, on the screen and after Done', async () => {
  // Triangles of 2 mm, divided under the brush, and moved sideways.
  const m = whole(slab(() => 0, 8, 2, 0)), uv = Float32Array.from({ length: (2 * m.positions.length) / 3 }, (_, i) => (m.positions[3 * (i >> 1) + (i % 2)]! + 8) / 16), { parts, looks, d } = desk(m, { uv }), { picture } = await d.sculptOpen('0'), view = screen(picture), still = view.now().positions, eye: [number, number, number] = [0, 0, 50];
  view.put(d.sculptGo({ ...how, kind: 'move', radiusMm: 4, strength: 1, free: true }, eye, down(0), null));
  view.put(d.sculptGo(null, eye, down(1.5), 'end'));
  const live = view.looks(), made = await d.sculpt('0', JSON.parse(JSON.stringify(d.sculptSteps()))), done = screen(partPicture(parts.get('0.1')!, m, { uv }, looks.get('0.1')));
  // Along the face, so it is as flat as it was.
  expect(made.movedMm).toBeLessThan(0.01);
  expect(view.now().positions.slice(0, still.length).reduce((far, v, i) => Math.max(far, Math.abs(v - still[i]!)), 0)).toBeGreaterThan(0.8);
  expect(done.faces()).toEqual(view.faces());
  expect(done.looks().reduce((far, v, i) => Math.max(far, Math.abs(v - live[i]!)), 0)).toBeLessThan(1e-5);
  // Opened again it is so from the start.
  d.sculptClose();
  const again = screen((await d.sculptOpen('0.1')).picture).looks();
  expect(again.reduce((far, v, i) => Math.max(far, Math.abs(v - live[i]!)), 0)).toBeLessThan(1e-5);
});
it('nothing is kept when the last look at the whole model finds a fault', async () => {
  const { parts, d } = desk(whole(slab(() => 0)), undefined, false);
  await d.sculptOpen('0');
  d.sculptGo(how, [0, 0, 50], down(0), 'end');
  await expect(d.sculpt('0', d.sculptSteps()!)).rejects.toThrow('go through itself');
  expect(parts.has('0.1')).toBe(false);
});
it('comes with room for all that a brush can divide, so that the page never copies the model meanwhile', async () => {
  const m = whole(box(20, 20, 20)), { d } = desk(m), { picture } = await d.sculptOpen('0'), shape = picture as PartPicture & { used: { points: number; triangles: number } }, { mostHalved } = splitterDefaults.brush.sizes;
  expect(shape.positions.length / 3).toBeGreaterThanOrEqual(shape.used.points + 2 * mostHalved);
  expect(shape.indices.length / 3).toBeGreaterThanOrEqual(shape.used.triangles + 2 * mostHalved);
  const p = d.sculptGo(how, [2, 0, 50], down(0), 'end')!;
  expect(p.used!.points).toBeLessThan(shape.positions.length / 3);
});
