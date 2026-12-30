/** Snap to edges by the model worker's own code, run here: on a sheet with a groove and a border of two colours, and on a part of it after a cut. */
import { beforeAll, expect, it, vi } from 'vitest';
import type { Vec3 } from '@charm-studio/mesh';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

const W = 60, D = 40, THICK = 8, GROOVE = 12, BORDER = 28;
/** A slab of 60 x 40 x 8 mm in squares of 1 mm, with a groove along x at 12 mm and another colour from 28 mm on: up is y in the file, as models have it. */
function slab(): string {
  const v: string[] = [], f: string[] = [], top = (z: number): number => THICK - 1.5 * Math.max(0, 1 - Math.abs(z - GROOVE) / 1.5);
  const n = (W + 1) * (D + 1), at = (i: number, j: number, low: boolean): number => 1 + j * (W + 1) + i + (low ? n : 0);
  for (const low of [false, true]) for (let j = 0; j <= D; j++) for (let i = 0; i <= W; i++) v.push(`v ${i} ${low ? 0 : top(j)} ${j} ${j < BORDER ? '0.9 0.2 0.2' : '0.2 0.3 0.9'}`);
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const q = (low: boolean): number[] => [at(i, j, low), at(i, j + 1, low), at(i + 1, j + 1, low), at(i + 1, j, low)], [a, b, c, d] = q(false), [e, g, h, k] = q(true);
    f.push(`f ${a} ${b} ${c}`, `f ${a} ${c} ${d}`, `f ${e} ${h} ${g}`, `f ${e} ${k} ${h}`);
  }
  const wall = (a: [number, number], b: [number, number]): void => { const [p, q, r, s] = [at(...a, false), at(...b, false), at(...b, true), at(...a, true)]; f.push(`f ${p} ${r} ${q}`, `f ${p} ${s} ${r}`); };
  for (let i = 0; i < W; i++) { wall([i, D], [i + 1, D]); wall([i + 1, 0], [i, 0]); }
  for (let j = 0; j < D; j++) { wall([0, j], [0, j + 1]); wall([W, j + 1], [W, j]); }
  return [...v, ...f].join('\n');
}
const bytes = new TextEncoder().encode(slab()).buffer as ArrayBuffer;
/** A place on the slab, along its length and its depth, as a click from above; and how deep a point lies. */
let place!: (x: number, z: number) => { from: Vec3; way: Vec3 }, depth!: (q: Vec3) => number;
beforeAll(async () => {
  await api.open('slab.obj', bytes.slice(0));
  const { min, max } = api.settle(1, 0), axis = (mm: number): number => [0, 1, 2].find((k) => Math.abs(max[k]! - min[k]! - mm) < 0.01)!, [long, wide, up] = [axis(W), axis(D), axis(THICK)];
  await api.check();
  const click = (x: number, z: number, turned: boolean): { from: Vec3; way: Vec3 } => {
    const from: Vec3 = [0, 0, 0], way: Vec3 = [0, 0, 0];
    [from[long], from[wide], from[up], way[up]] = [min[long]! + x, turned ? max[wide]! - z : min[wide]! + z, max[up]! + 50, -1];
    return { from, way };
  };
  // The groove tells which end is which.
  const low = (turned: boolean): number => { const { from, way } = click(30.3, GROOVE, turned); return api.seamDot('0', from, way, false)![up]!; }, turned = low(true) < low(false);
  expect(Math.abs(low(true) - low(false))).toBeCloseTo(1.5, 1);
  place = (x, z) => click(x, z, turned);
  depth = (q) => (turned ? max[wide]! - q[wide]! : q[wide]! - min[wide]!);
}, 60_000);
const dot = (x: number, z: number): Vec3 => { const { from, way } = place(x, z), at = api.seamDot('0', from, way, false); expect(at, `${x}, ${z}`).not.toBeNull(); return at!; };
const points = (line: Float32Array): Vec3[] => Array.from({ length: line.length / 3 }, (_, i) => [line[3 * i]!, line[3 * i + 1]!, line[3 * i + 2]!]);

it('draws the open line in the groove, and on the border of two colours, with each dot on it', async () => {
  for (const at of [GROOVE, BORDER]) {
    const r = await api.snapped('0', [dot(10, at + 1.4), dot(30, at - 1.3), dot(50, at + 1.2)]);
    expect(r.at).toHaveLength(9);
    for (const q of [...points(r.line), ...points(r.at!)]) expect(Math.abs(depth(q) - at), `beside ${at}`).toBeLessThan(0.7);
  }
}, 60_000);

it('makes a rough loop between the groove and the border tidy, with dots that lie on both', async () => {
  const { dots, onEdge } = await api.tidyLoop('0', [dot(8, GROOVE + 1), dot(20, GROOVE - 1), dot(35, GROOVE + 1), dot(50, GROOVE - 0.8), dot(50, BORDER + 1), dot(35, BORDER - 1), dot(20, BORDER + 1), dot(8, BORDER - 1)]);
  expect(onEdge).toBeGreaterThan(0.6);
  const deep = dots.map(depth);
  expect(Math.min(...deep)).toBeGreaterThan(GROOVE - 1);
  expect(Math.max(...deep)).toBeLessThan(BORDER + 1);
  for (const at of [GROOVE, BORDER]) expect(deep.filter((d) => Math.abs(d - at) < 0.6).length, `on ${at}`).toBeGreaterThan(2);
}, 60_000);

it('draws the line on to where the pointer is, as the dot put there then does', async () => {
  const dots = [dot(10, GROOVE + 1.2), dot(25, GROOVE - 1)], { from, way } = place(45, GROOVE + 1.1);
  for (const snap of [true, false]) {
    const tail = points((await api.aimed('0', dots, from, way, snap, false))!), then = points((snap ? await api.snapped('0', [...dots, dot(45, GROOVE + 1.1)]) : api.seam('0', [...dots, dot(45, GROOVE + 1.1)], false, false)).line);
    expect(Math.hypot(...tail.at(-1)!.map((v, k) => v - then.at(-1)![k]!)), `snap ${snap}`).toBeLessThan(0.05);
    // From the last dot on: not the whole line again.
    expect(tail.length).toBeLessThan(0.75 * then.length);
    if (snap) for (const q of tail) expect(Math.abs(depth(q) - GROOVE)).toBeLessThan(0.7);
  }
  expect(await api.aimed('0', dots, [from[0] + 500, from[1] + 500, from[2] + 500], way, true, false)).toBeNull();
}, 60_000);

it('keeps a dot where it was shown, with the line before it, whatever comes after it (Codex, curves 5)', async () => {
  const [a, b] = [dot(10, GROOVE + 1.2), dot(30, GROOVE + 1.4)], two = await api.snapped('0', [a, b]), at = points(two.at!), n = two.line.length;
  for (const third of [dot(30, 20), dot(45, GROOVE), dot(50, BORDER + 1)]) {
    const three = await api.snapped('0', [a, b, third], [], [], [...at, null]);
    expect(points(three.at!).slice(0, 2)).toEqual(at);
    expect([...three.line.slice(0, n)]).toEqual([...two.line]);
  }
  // Told at once where it lies, as the line shows it afterwards.
  const { from, way } = place(47, GROOVE - 1), put = (await api.snappedDot('0', from, way, [{ dot: b, on: at[1]! }, null]))!, then = await api.snapped('0', [a, b, put.at], [], [], [...at, null]);
  expect(depth(put.at)).toBeCloseTo(GROOVE - 1, 1);
  expect(Math.abs(depth(put.on) - GROOVE)).toBeLessThan(0.3);
  expect(points(then.at!)[2]!.map((v) => v.toFixed(3))).toEqual(put.on.map((v) => Math.fround(v).toFixed(3)));
}, 60_000);

it('looked at from inside, a click meets only skin that faces the viewer (Codex, curves 4)', async () => {
  // From the middle of the slab downwards: out through its bottom, which faces away.
  const { from, way } = place(30, 20), inside = from.map((v, k) => v + 54 * way[k]!) as Vec3;
  expect(api.seamDot('0', inside, way, false)).not.toBeNull();
  expect(api.seamDot('0', inside, way, false, true)).toBeNull();
  expect(await api.snappedDot('0', inside, way, [null, null], true)).toBeNull();
  expect(await api.edgeDot('0', inside, way, true)).toBeNull();
  expect(api.seamDot('0', from, way, false, true)).toEqual(api.seamDot('0', from, way, false));
}, 60_000);

it('moves a dot put beside the groove into it, and leaves one far from it', async () => {
  const near = place(30, GROOVE + 1), far = place(30, 20), there = (await api.edgeDot('0', near.from, near.way))!;
  expect(Math.abs(depth(there) - GROOVE)).toBeLessThan(0.6);
  expect(depth((await api.edgeDot('0', far.from, far.way))!)).toBeCloseTo(20, 1);
}, 60_000);
