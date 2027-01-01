/** Clean colours after a cut, in the worker's own code: what is shown and what goes into a project changes, the parts themselves do not. */
import { beforeAll, expect, it, vi } from 'vitest';
import { sphere } from '../../../../packages/mesh/test/shapes';
import type { HandNow, HandPaint } from './handPaint';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.stubGlobal('Worker', class { terminate(): void { /* none */ } });
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: () => ({}) }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');
const { touchSizes } = await import('./recipe');

/** A ball, red on top and blue below: it is cut a little above the line, so a red ring stays on the blue part. */
function ball(stripe = false): string {
  const m = sphere(20, 96), v: string[] = [], f: string[] = [];
  for (let i = 0; i < m.positions.length; i += 3) v.push(`v ${m.positions[i]} ${m.positions[i + 2]} ${-m.positions[i + 1]!} ${m.positions[i + 2]! > 0.1 || (stripe && Math.abs(m.positions[i]!) < 1.5 && m.positions[i + 1]! < 0 && m.positions[i + 2]! > -11) ? '0.9 0.1 0.1' : '0.2 0.3 0.8'}`);
  for (let t = 0; t < m.indices.length; t += 3) f.push(`f ${m.indices[t]! + 1} ${m.indices[t + 1]! + 1} ${m.indices[t + 2]! + 1}`);
  return [...v, ...f].join('\n');
}
let keys: string[] = [], low = '', high = '';
beforeAll(async () => {
  await api.open('ball.obj', new TextEncoder().encode(ball()).buffer as ArrayBuffer);
  api.settle(1, 1);
  await api.check();
  const { parts } = await api.cut('0', { normal: [0, 0, 1], point: [0, 0, 20.9] }, null);
  keys = parts!.map((p) => p.key);
  low = parts!.find((p) => p.min[2]! < 1)!.key;
  high = keys.find((k) => k !== low)!;
}, 60_000);

const share = async (clean: Parameters<ModelWorkerApi['inks']>[3]): Promise<number[]> => (await api.inks(keys, 6, {}, clean))!.map((i) => i.parts[low] ?? 0).filter((v) => v > 0.0005);

it('takes the ring off, and the filaments follow; without being asked everything is as it was cut', async () => {
  expect(keys).toHaveLength(2);
  expect((await share(null)).length).toBeGreaterThan(1);
  const ask = { on: true, one: [], keys }, r = (await api.cleanParts(ask, []))!;
  expect(r.about[low]).toMatchObject({ one: true, left: [] });
  expect(r.about[low]!.recolouredMm2).toBeGreaterThan(50);
  expect(r.about[low]!.colours).toHaveLength(1);
  expect(Object.keys(r.shapes)).toContain(low);
  expect(await share(ask)).toHaveLength(1);
  // Nothing was put into the parts.
  expect((await share(null)).length).toBeGreaterThan(1);
});

it('one part in one color, with the cleaning off, leaves the other as it was cut', async () => {
  const r = (await api.cleanParts({ on: false, one: [low], keys }, []))!;
  expect(Object.keys(r.shapes)).toEqual([low]);
  expect(await share({ on: false, one: [low], keys })).toHaveLength(1);
});

it('a project gets the clean colors, in the same shape, also with pegs', async () => {
  const project = async (clean: Parameters<ModelWorkerApi['painted']>[7]) => {
    const inks = (await api.inks(keys, 6, {}, clean))!;
    return api.painted(keys.map((key) => ({ key, name: key })) as never, false, 6, inks.map((_, i) => i + 1), inks.map((i) => i.hex), true, {}, clean);
  };
  const raw = await project(null), clean = await project({ on: true, one: [], keys });
  const kinds = (p: (typeof raw)[number]): number => new Set((p as unknown as { paint?: ArrayLike<number> }).paint ? Array.from((p as unknown as { paint: ArrayLike<number> }).paint) : [0]).size;
  expect(raw.map((p) => Object.values(p).filter((v) => v instanceof Float32Array))).toEqual(clean.map((p) => Object.values(p).filter((v) => v instanceof Float32Array)));
  expect(kinds(clean[keys.indexOf(low)]!)).toBeLessThan(kinds(raw[keys.indexOf(low)]!));
  expect(high).not.toBe('');
});

/** What was painted by hand on the two parts: a green patch right on the red ring of the low one, and all of the high one green. */
async function byHand(): Promise<HandNow> {
  const green = { productId: 'p', colour: 'Green', hex: '#00aa00' }, sizes = touchSizes();
  const patch = await api.paintPut(low, { tool: 'brush', eye: [0, -60, 20.4], ways: [[0, 1, 0]], radiusMm: 3, stays: null, sizes }, green, {}) as HandPaint, all = await api.paintPut(high, { tool: 'part' }, green, {}) as HandPaint;
  return { [low]: [{ key: low, paint: patch }], [high]: [{ key: high, paint: all }] };
}
/** The filament of each triangle in the view, and what the file has, by the same numbers. */
async function look(hand: HandNow, clean: Parameters<ModelWorkerApi['inks']>[3]) {
  const inks = (await api.inks(keys, 6, hand, clean))!, hexes = inks.map((i) => i.hex), to = inks.map((_, i) => i + 1);
  const view = (await api.paintLook(keys, false, 6, to, hexes, true, hand, clean)).parts, file = await api.painted(keys.map((key) => ({ key, name: key })) as never, false, 6, to, hexes, true, hand, clean);
  return { hexes: hexes.map((h) => h.slice(0, 7)), green: hexes.findIndex((h) => h.startsWith('#00aa00')) + 1, view: view.find((p) => p.key === low)!, file: file[keys.indexOf(low)]! };
}
it('paint lies over the clean colors: where it was painted nothing is cleaned, and all the rest is one filament, in the view and in the file', async () => {
  const hand = await byHand(), raw = await look(hand, null), clean = await look(hand, { on: true, one: [], keys }), painted = (l: typeof raw): number[] => [...l.view.of.keys()].filter((t) => l.view.of[t] === l.green);
  expect(painted(raw).length).toBeGreaterThan(5);
  expect(painted(clean)).toEqual(painted(raw));
  expect(new Set(raw.view.of).size).toBe(3);
  expect([...new Set(clean.view.of)].sort()).toEqual([clean.green, clean.view.main].sort());
  // The file: 0 is the filament the part has most of.
  expect(clean.file.filament).toBe(clean.view.main);
  expect([...new Set(clean.file.paint)].sort()).toEqual([0, clean.green]);
  // A part in one colour, with the cleaning off, is so between the paint too.
  const one = await look(hand, { on: false, one: [low], keys });
  expect(painted(one)).toEqual(painted(raw));
  expect(new Set(one.view.of).size).toBe(2);
});
it('a streak that is cleaned away asks for no filament', async () => {
  // All red is under paint but the ring: that one goes.
  const hand = await byHand(), raw = await look(hand, null), clean = await look(hand, { on: true, one: [], keys });
  // The red of the ring, and its mixes with the blue.
  expect(raw.hexes.length).toBeGreaterThan(2);
  expect(clean.hexes).toHaveLength(2);
  expect(clean.hexes).toContain('#00aa00');
  expect(raw.hexes).toEqual(expect.arrayContaining(clean.hexes));
});

it('stops when it is told to, and what is saved meanwhile is clean all the same', async () => {
  // Another order of the parts is another question: nothing is known of it yet.
  const other = [...keys].reverse(), ask = { on: true, one: [], keys: other }, shown = api.cleanParts(ask, []);
  await new Promise((r) => setTimeout(r));
  const saved = share(ask);
  await new Promise((r) => setTimeout(r));
  api.noClean();
  expect(await shown).toBeNull();
  expect(await saved).toHaveLength(1);
  expect((await api.cleanParts(ask, []))!.about[low]).toMatchObject({ one: true });
});

it('one place cleaned by hand takes the color round it, in the view and in the filaments, and no part is changed', async () => {
  // A red stripe runs down the front of the blue part: too long for a streak, so it stays and is named.
  await api.open('stripe.obj', new TextEncoder().encode(ball(true)).buffer as ArrayBuffer);
  api.settle(1, 1);
  await api.check();
  const { parts } = await api.cut('0', { normal: [0, 0, 1], point: [0, 0, 20.9] }, null);
  [keys, low] = [parts!.map((p) => p.key), parts!.find((p) => p.min[2]! < 1)!.key];
  const ask = { on: true, one: [], keys }, before = (await api.cleanParts(ask, []))!.about[low]!;
  expect(before.left).toHaveLength(1);
  expect(await share(ask)).toHaveLength(2);
  const { at, hex, areaMm2 } = before.left[0]!, with_ = { ...ask, places: [{ at, hex, mm2: areaMm2 }] };
  expect((await api.cleanParts(with_, []))!.about[low]).toMatchObject({ one: true, left: [] });
  expect(await share(with_)).toHaveLength(1);
  // Taken back: as before.
  expect((await api.cleanParts(ask, []))!.about[low]!.left).toEqual(before.left);
});

it('a file without any colors prints in one filament, also after a cut', async () => {
  const bare = ball().split('\n').map((l) => (l.startsWith('v ') ? l.split(' ').slice(0, 4).join(' ') : l)).join('\n');
  await api.open('bare.obj', new TextEncoder().encode(bare).buffer as ArrayBuffer);
  api.settle(1, 1);
  await api.check();
  const two = (await api.cut('0', { normal: [0, 0, 1], point: [0, 0, 20.9] }, null)).parts!.map((p) => p.key), inks = (await api.inks(two, 6))!;
  expect(inks).toEqual([{ hex: '#cccccc', share: 1, parts: Object.fromEntries(two.map((k) => [k, 1])) }]);
  const made = await api.painted(two.map((key) => ({ key, name: key })) as never, false, 6, [1], ['#cccccc'], true, {}, null) as unknown as { filament: number; paint?: ArrayLike<number> }[];
  expect(made.map((p) => [p.filament, p.paint])).toEqual([[1, undefined], [1, undefined]]);
  // A color put on by hand goes over it.
  const hand = { [two[0]!]: [{ key: two[0]!, paint: await api.paintPut(two[0]!, { tool: 'part' }, { productId: 'p', colour: 'Green', hex: '#00aa00' }, {}) as HandPaint }] };
  expect((await api.inks(two, 6, hand))!.map((i) => [i.hex.slice(0, 7), i.parts[two[0]!]])).toEqual([['#cccccc', 0], [expect.any(String), 1]]);
});
