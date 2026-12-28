/** Clean colours after a cut, in the worker's own code: what is shown and what goes into a project changes, the parts themselves do not. */
import { beforeAll, expect, it, vi } from 'vitest';
import { sphere } from '../../../../packages/mesh/test/shapes';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.stubGlobal('Worker', class { terminate(): void { /* none */ } });
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: () => ({}) }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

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

const share = async (clean: Parameters<ModelWorkerApi['inks']>[2]): Promise<number[]> => (await api.inks(keys, 6, clean))!.map((i) => i.parts[low] ?? 0).filter((v) => v > 0.0005);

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

it('one part in one colour, with the cleaning off, leaves the other as it was cut', async () => {
  const r = (await api.cleanParts({ on: false, one: [low], keys }, []))!;
  expect(Object.keys(r.shapes)).toEqual([low]);
  expect(await share({ on: false, one: [low], keys })).toHaveLength(1);
});

it('a project gets the clean colours, in the same shape, also with pegs', async () => {
  const project = async (clean: Parameters<ModelWorkerApi['painted']>[6]) => {
    const inks = (await api.inks(keys, 6, clean))!;
    return api.painted(keys.map((key) => ({ key, name: key })) as never, false, 6, inks.map((_, i) => i + 1), inks.map((i) => i.hex), true, clean);
  };
  const raw = await project(null), clean = await project({ on: true, one: [], keys });
  const kinds = (p: (typeof raw)[number]): number => new Set((p as unknown as { paint?: ArrayLike<number> }).paint ? Array.from((p as unknown as { paint: ArrayLike<number> }).paint) : [0]).size;
  expect(raw.map((p) => Object.values(p).filter((v) => v instanceof Float32Array))).toEqual(clean.map((p) => Object.values(p).filter((v) => v instanceof Float32Array)));
  expect(kinds(clean[keys.indexOf(low)]!)).toBeLessThan(kinds(raw[keys.indexOf(low)]!));
  expect(high).not.toBe('');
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
