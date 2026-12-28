/** Rough places are made smooth only as far as goes with their roughness (2026-12-27): a knob of 5 mm was taken off a ball, and folds were wiped off models, by new skin laid across the whole place. */
import { beforeAll, expect, it, vi } from 'vitest';
import { checkMesh, connect, evenOut, findRough, loadEngine, movedAt, type Engine } from '@charm-studio/mesh';
import { splitterDefaults } from '@charm-studio/defaults';
import { ballObj } from './testBall';
// The worker with the bridge to the page taken away, as in `worker.test.ts`.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const made = vi.hoisted(() => ({ api: null as any }));
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: () => null }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

const limit = splitterDefaults.even, most = (roughMm: number): number => Math.min(limit.mostMm, limit.times * roughMm + limit.overMm);
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const part = (p: number[], x: number[]) => { const m = connect({ positions: Float32Array.from(p), indices: Uint32Array.from(x) }); return { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) }; };
const ball = (size: number, rows: number) => {
  const lines = new TextDecoder().decode(ballObj(size, rows)).split('\n'), of = (kind: string): number[] => lines.filter((l) => l.startsWith(`${kind} `)).flatMap((l) => l.split(' ').slice(1, 4).map(Number));
  return part(of('v'), of('f').map((v) => v - 1));
};
const high = (m: { positions: Float32Array }, k: number): [number, number] => { let lo = Infinity, hi = -Infinity; for (let i = k; i < m.positions.length; i += 3) { lo = Math.min(lo, m.positions[i]!); hi = Math.max(hi, m.positions[i]!); } return [lo, hi]; };

it.each([[1, 30], [0.7, 30], [1, 60], [0.7, 60], [1, 120]])('keeps the knobs of a ball, size %s with %s rows', (size, rows) => {
  const was = ball(size, rows), places = findRough(was);
  expect(places.length, 'it has places that read as rough').toBeGreaterThan(0);
  const r = evenOut(engine, was, places, limit), now = r.made?.mesh ?? was;
  for (const k of [0, 1, 2]) high(now, k).forEach((v, i) => expect(Math.abs(v - high(was, k)[i]!), 'as wide as it was').toBeLessThan(0.15));
  r.places.forEach((q, i) => { if (q.made) expect(q.movedMm).toBeLessThanOrEqual(most(places[i]!.roughMm)); else expect(q.movedMm).toBeGreaterThan(most(places[i]!.roughMm)); });
  // The fault itself: without a limit the skin moves by millimetres.
  if (rows === 30) expect(Math.max(...evenOut(engine, was, places, { times: 1, overMm: Infinity, mostMm: Infinity }).places.map((q) => q.movedMm))).toBeGreaterThan(4);
}, 180_000);

/** A plate of 40 x 40 x 6 mm, its top going in and out by up to `rough` mm in a round place in the middle. */
const plate = (rough: number) => {
  const n = 80, p: number[] = [], x: number[] = [], w = n + 1, noise = (i: number, j: number): number => ((Math.sin(12.9898 * i + 78.233 * j) * 43758.5453) % 1);
  for (const top of [0, 1]) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const a = i / 2 - 20, b = j / 2 - 20; p.push(a, b, top ? 6 + (Math.hypot(a, b) < 9 ? rough * noise(i, j) : 0) : 0); }
  const quad = (a: number, b: number, c: number, d: number): void => { x.push(a, b, c, a, c, d); };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * w + i, t = w * w + a; quad(t, t + 1, t + w + 1, t + w); quad(a, a + w, a + w + 1, a + 1); }
  for (let i = 0; i < n; i++) { const t = w * w, r = i * w + n, l = i * w, b = n * w + i; quad(i, i + 1, i + 1 + t, i + t); quad(b + 1, b, b + t, b + 1 + t); quad(r, r + w, r + w + t, r + t); quad(l + w, l, l + t, l + w + t); }
  return part(p, x);
};
it.each([0.12, 0.25, 0.5])('still makes a flat place smooth that is rough by %s mm, and says how far it moved', (rough) => {
  const was = plate(rough), places = findRough(was);
  expect(places).toHaveLength(1);
  const r = evenOut(engine, was, places, limit), now = r.made!.mesh;
  expect(r.places[0]!.made).toBe(true);
  expect(r.places[0]!.movedMm).toBeGreaterThan(0.05);
  expect(findRough(now), 'nothing rough is left').toHaveLength(0);
  expect(checkMesh(engine, now).ready).toBe(true);
  // However rough: never further than the cap.
  expect(evenOut(engine, was, places, { ...limit, mostMm: r.places[0]!.movedMm - 0.01 }).made).toBeNull();
  // A place that is refused leaves the model as it was.
  const none = evenOut(engine, was, places.map((q) => ({ ...q, roughMm: 0 })), { times: 1, overMm: 0, mostMm: 1 });
  expect(none.made).toBeNull();
  expect(none.places[0]!.made).toBe(false);
}, 120_000);

it('leaves what is protected as it is, and makes the rest of the same place smooth', () => {
  const was = plate(0.25), places = findRough(was), p = was.positions, corner = (t: number, k: number): number => 3 * was.indices[3 * t + k]!;
  const stay = Uint8Array.from(was.source, (_, t) => ([0, 1, 2].every((k) => p[corner(t, k)]! >= 0 && p[corner(t, k) + 2]! > 3) ? 1 : 0));
  const r = evenOut(engine, was, places, limit, null, stay), now = r.made!.mesh, has = new Set<string>();
  expect(r.places[0]!.made).toBe(true);
  expect(checkMesh(engine, now).ready).toBe(true);
  const key = (m: typeof was, t: number): string => [0, 1, 2].map((k) => { const v = 3 * m.indices[3 * t + k]!; return m.positions.slice(v, v + 3).join(); }).sort().join('|');
  for (let t = 0; t < now.indices.length / 3; t++) has.add(key(now as typeof was, t));
  expect(was.source.filter((_, t) => stay[t] && !has.has(key(was, t))), 'every protected triangle is still there').toHaveLength(0);
  expect(places[0]!.triangles.filter((t) => !stay[t] && has.has(key(was, t))).length).toBeLessThan(0.1 * places[0]!.triangles.length);
  // All of it protected: nothing to do, and no error.
  const none = evenOut(engine, was, places, limit, null, new Uint8Array(was.source.length).fill(1));
  expect(none.made).toBeNull();
  expect(none.places[0]!.made).toBe(false);
}, 120_000);

it('measures both ways: a knob that went, and one that came', () => {
  const box = (h: number) => part([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0, 0, 0, h, 10, 0, h, 10, 10, h, 0, 10, h, 5, 5, h + 0], [0, 2, 1, 0, 3, 2, 4, 5, 8, 5, 6, 8, 6, 7, 8, 7, 4, 8, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  const flat = box(5), knob = { ...flat, positions: Float32Array.from(flat.positions) };
  for (let v = 0; v < knob.positions.length; v += 3) if (knob.positions[v] === 5 && knob.positions[v + 1] === 5) knob.positions[v + 2] = 8;
  const top = (m: typeof flat): number[] => Array.from({ length: m.source.length }, (_, t) => t).filter((t) => [0, 1, 2].some((k) => { const v = 3 * m.indices[3 * t + k]!; return m.positions[v] === 5 && m.positions[v + 1] === 5; }));
  expect(movedAt(knob, flat, [top(knob)])[0]!.movedMm, 'the tip that went').toBeCloseTo(3, 4);
  expect(movedAt(flat, knob, [top(flat)])[0]!.movedMm, 'the tip that came').toBeCloseTo(3, 4);
  expect(movedAt(flat, flat, [top(flat)])[0]).toEqual({ movedMm: 0, at: null });
});

it('the plan keeps the knobs, and a smoothing saved before there was a limit is still made without one', async () => {
  const bytes = ballObj(0.7, 30);
  await made.api.open('ball.obj', bytes.slice(0));
  const was = made.api.settle(1, 0).picture, places = made.api.rough().triangles as number[][];
  const r = await made.api.even('0', limit);
  expect(r).toEqual({ triangles: [], places: places.length, stayed: places.length });
  const triangles = [...new Set(places.flat())].sort((a, b) => a - b), old = await made.api.smooth('0', [], true, undefined, triangles);
  expect(old.movedMm, 'told in full, both ways').toBeGreaterThan(5);
  expect(old.part.picture.positions).not.toEqual(was.positions);
}, 120_000);
