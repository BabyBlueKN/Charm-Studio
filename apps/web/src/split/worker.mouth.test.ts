/**
 * An open mouth under an upper lip, and a strip under a curved tail, split off by the model worker's own code, run here. With cleanup 8
 * both get what holds them. A split kept before is made again exactly as it was: what it gave then (claude/one-colour-body at d773af4b,
 * with main in it; for cleanup 8, main at 97f51a7f) is told by a number made of every point and triangle of its parts. A new one is made
 * as with cleanup 8: cleanup 9 changes only claws.
 */
import { createHash } from 'node:crypto';
import { beforeAll, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadEngine, packChoice, type Engine, type Vec3 } from '@charm-studio/mesh';
import { inMouth, inPocket, modelOf, mouthHead, onRidge, pickOn, pocketHead, type Whole } from '../../../../packages/mesh/test/mouth';
import { connectorLine } from './clean';
import { cleanAsk, type ObjectStep } from './recipe';
import type { ModelWorkerApi, ObjectCutData } from './worker';

import { cutCheck, cutInlayAlong } from '@charm-studio/mesh';
vi.mock('@charm-studio/mesh', async (load) => {
  const real = await load<typeof import('@charm-studio/mesh')>();
  return { ...real, cutCheck: vi.fn(real.cutCheck), cutInlayAlong: vi.fn(real.cutInlayAlong) };
});
let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

let engine: Engine;
const models = new Map<string, { m: Whole; object: string; bytes: ArrayBuffer }>();
function add(name: string, m: Whole, on: (c: Vec3) => boolean): void {
  const lines: string[] = [];
  for (let i = 0; i < m.positions.length; i += 3) lines.push(`v ${m.positions[i]} ${m.positions[i + 1]} ${m.positions[i + 2]}`);
  for (let i = 0; i < m.indices.length; i += 3) lines.push(`f ${m.indices[i]! + 1} ${m.indices[i + 1]! + 1} ${m.indices[i + 2]! + 1}`);
  models.set(name, { m, object: packChoice(m, pickOn(m, on)), bytes: new TextEncoder().encode(lines.join('\n')).buffer as ArrayBuffer });
}
beforeAll(async () => {
  engine = await loadEngine();
  const M = engine.Manifold;
  // The head on a body: only what is small on its model is cut as an inlay.
  const body = M.cube([90, 60, 90]).translate([-45, 0, -89]).refineToLength(6);
  add('mouth', modelOf(mouthHead(engine).add(body)), inMouth);
  add('pocket', modelOf(pocketHead(engine, 14).add(body).refineToLength(1)), inPocket);
  add('lip', modelOf(pocketHead(engine, 14, true).add(body).refineToLength(1)), (c) => inPocket(c) || onRidge(c));
  // A tail 14 thick, bent round a middle 60 above it, that hangs down between its ends.
  add('strip', modelOf(M.revolve(engine.CrossSection.circle(7, 48).translate([60, 0]), 128, 80).rotate([0, 0, -40]).rotate([0, 90, 0]).refineToLength(1.5)), (c) => Math.hypot(c[1], c[2]) > 60 + 7 * Math.cos(Math.PI / 4));
  const ball = M.sphere(30, 96).refineToLength(1), eye = (c: Vec3): boolean => c[1] < 0 && Math.hypot(c[0], c[2]) < 7;
  add('eye', modelOf(ball), eye);
  // A band round a post, as a collar round a neck.
  add('band', modelOf(M.cylinder(24, 6, 6, 32).add(M.cube([60, 60, 20], true).translate([0, 0, -9])).refineToLength(2)), (c) => Math.hypot(c[0], c[1]) < 6.5 && Math.hypot(c[0], c[1]) > 5.5 && c[2] > 10 && c[2] < 15);
  // A mouth of 3 by 5 mm with pointed corners, no hollow behind it.
  add('small mouth', modelOf(M.sphere(12, 96).refineToLength(0.3)), (c) => c[1] < 0 && Math.abs(c[0]) < 2.8 && c[2] < 0.1 * c[0] ** 2 && c[2] > 0.784 - 2.6 * (1 - (c[0] / 2.8) ** 2));
  // A post near the edge of the eye with a lash on it that reaches 0.5 or 1.6 mm over the edge, where the cut takes its end off.
  for (const over of [0.5, 1.6]) {
    const y = -Math.sqrt(900 - 36), lash = M.cube([1 + over, 0.3, 0.3]).translate([6, y - 1, 0]).add(M.cube([0.5, 2, 0.3]).translate([6, y - 0.9, 0]));
    add(`lash ${over}`, modelOf(ball.add(lash)), eye);
  }
}, 120_000);

/** Split off as the app does it for a step kept with this cleanup. */
async function split(name: string, cleanup: number): Promise<{ data: ObjectCutData; told: string }> {
  const { object, bytes } = models.get(name)!, step: ObjectStep = { part: '0', object, fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup };
  await api.open(`${name}.obj`, bytes.slice(0));
  api.settle(1, 0);
  await api.check();
  vi.mocked(cutCheck).mockClear();
  const data = await api.cutOut('0', object, null, undefined, cleanAsk(step), false), h = createHash('sha256');
  expect(cutCheck).toHaveBeenCalledTimes(1);
  for (const p of data.parts) h.update(JSON.stringify([p.volumeMm3, p.min, p.max, p.chosen, p.clean])).update(Buffer.from(p.picture.positions.slice().buffer));
  const { connectors, why } = data.parts.find((p) => p.chosen)!.clean!;
  return { data, told: `${data.parts.length} parts, ${connectors.map((c) => `${c.placed ?? ''}${c.kind}`).join() || why}, ${h.digest('hex').slice(0, 16)}` };
}

/** With the support that is told counted from the angle of before: the numbers below were made with that. */
async function countedAsThen<T>(run: () => Promise<T>): Promise<T> {
  const lay = splitterDefaults.layWay as { overhangDeg: number }, now = lay.overhangDeg;
  lay.overhangDeg = splitterDefaults.wayUp.overhangDeg;
  try { return await run(); } finally { lay.overhangDeg = now; }
}
/** All that comes out of a split but how much support is told. */
const shapeOf = ({ parts }: ObjectCutData): unknown => parts.map((p) => [p.volumeMm3, p.min, p.max, p.chosen, { ...p.clean, supportMm3: 0 }, p.out, createHash('sha256').update(Buffer.from(p.picture.positions.slice().buffer)).digest('hex')]);

it('makes a split kept with an older cleanup again exactly as it was', async () => {
  const told: Record<string, string> = {};
  for (const name of ['mouth', 'strip', 'eye']) for (const cleanup of [4, 6]) told[`${name} ${cleanup}`] = (await split(name, cleanup)).told;
  expect(told).toEqual({
    'mouth 4': '2 parts, held, 4c676b4ef70a96f0', 'mouth 6': '2 parts, held, 4c676b4ef70a96f0',
    'strip 4': '2 parts, no-room, 83e3c75b3b0b3d31', 'strip 6': '2 parts, no-room, 83e3c75b3b0b3d31',
    'eye 4': '2 parts, seat, 464da74bea48fb07', 'eye 6': '2 parts, seat, 33c33a33b86db5fd',
  });
}, 300_000);

it('gives one kept with cleanup 11 what holds it, exactly as it was then: the mouth a seat, the strip two pegs, and the eye what it had', async () => {
  const mouth = await split('mouth', 11), off = mouth.data.parts.find((p) => p.chosen)!;
  // The slicer's angle changes the support that is told, and nothing else of it.
  const then = await countedAsThen(() => split('mouth', 11));
  expect(then.told).toBe('2 parts, seat, 9856900d7b596ea0');
  // The skin behind the lip stays there on purpose. The report says how it was cut, and the list tells no fault of it.
  expect(connectorLine(off.clean!)).toMatch(/^Slides in/);
  expect(mouth.data.cutCheck?.fallbacks.join()).toContain('angled back');
  const { off: strayed, patches, missingMm2, slivers } = mouth.data.cutCheck!, { patchMm2 } = splitterDefaults.cutCheck;
  expect(strayed).toBeNull();
  expect(patches.filter((p) => p.mm2 >= patchMm2)).toEqual([]);
  expect(missingMm2).toBeLessThan(patchMm2);
  expect(slivers).toEqual([]);
  expect(shapeOf(mouth.data)).toEqual(shapeOf(then.data));
  expect(off.clean!.supportMm3).toBeLessThan(then.data.parts.find((p) => p.chosen)!.clean!.supportMm3!);
  // It stands on its flat back, and comes out forward and down. The check before printing finds nothing in its way.
  expect(off.clean!.connectors[0]!.areaMm2).toBeGreaterThan(200);
  expect(off.out![1]).toBeLessThan(-0.9);
  expect(off.out![2]).toBeLessThan(-0.1);
  const faults = await api.checkParts(mouth.data.parts.map((p) => ({ key: p.key, ways: p.chosen ? [p.out!] : [] })), false);
  expect(faults!.filter((f) => f.kind !== 'thin')).toEqual([]);

  const strip = await split('strip', 11);
  expect(strip.told).toBe('2 parts, 2peg, 5650bebb56cfebee');
  expect((await api.checkParts(strip.data.parts.map((p) => ({ key: p.key, ways: p.chosen ? [p.out!] : [] })), false))!.filter((f) => f.kind !== 'thin')).toEqual([]);
  // What comes out the way it faces is the same as with cleanup 6.
  expect((await split('eye', 11)).told).toBe('2 parts, seat, 33c33a33b86db5fd');
}, 300_000);

it('seats a wide open mouth that has walls all round from cleanup 29 on, coming out through its opening; one kept before is as it was', async () => {
  expect((await split('pocket', 28)).told).toMatch(/^2 parts, (held|no-room),/);
  const { data, told } = await split('pocket', 29), off = data.parts.find((p) => p.chosen)!;
  expect(told).toMatch(/^2 parts, seat,/);
  expect(off.out![1]).toBeLessThan(-0.85);
  expect(await api.checkParts(data.parts.map((p) => ({ key: p.key, ways: p.chosen ? [p.out!] : [] })), false)).toEqual([]);
  expect(off.clean).not.toHaveProperty('leftShare');
  expect(off.clean).not.toHaveProperty('behindMm3');
  // Its walls behind the lips stay there on purpose: the look after the cut finds no fault in that.
  const { off: strayed, patches, missingMm2, slivers } = data.cutCheck!, { patchMm2 } = splitterDefaults.cutCheck;
  expect(strayed).toBeNull();
  expect(patches.filter((p) => p.mm2 >= patchMm2)).toEqual([]);
  expect(missingMm2).toBeLessThan(patchMm2);
  expect(slivers).toEqual([]);
  // Its hole is deeper than the part by the room at its end.
  const [seat] = off.clean!.connectors;
  expect(seat!.holeMm - seat!.depthMm).toBeCloseTo(splitterDefaults.inlay.endGapMm, 6);
}, 300_000);

it('tells of a lip in the color of the mouth: that the hollow behind it was filled, or how much of it stayed on the face', async () => {
  const cleanOf = async (): Promise<unknown> => (await split('lip', 29)).data.parts.find((p) => p.chosen)!.clean;
  const filled = (await cleanOf()) as { behindMm3: number };
  expect(filled.behindMm3).toBeGreaterThan(10);
  expect(filled).not.toHaveProperty('leftShare');
  // Where it cannot be filled.
  const D = splitterDefaults as unknown as { inlayPocket: unknown[] }, all = D.inlayPocket;
  D.inlayPocket = all.slice(-1);
  try {
    const left = (await cleanOf()) as { leftShare: number };
    expect(left.leftShare).toBeGreaterThan(splitterDefaults.pocketSaidShare);
    expect(left).not.toHaveProperty('behindMm3');
  } finally { D.inlayPocket = all; }
}, 300_000);

it('makes no part of the speck that the cut of an eye leaves from cleanup 18 on; a longer piece stays, and so does what was kept before', async () => {
  const parts = async (over: number, cleanup: number): Promise<string[]> => (await split(`lash ${over}`, cleanup)).data.parts.map((p) => `${p.chosen ? 'eye ' : ''}${Math.max(...p.max.map((v, k) => v - p.min[k]!)).toFixed(1)}`);
  expect(await parts(0.5, 17)).toEqual(['eye 14.1', '60.0', '0.5']);
  expect(await parts(0.5, 18)).toEqual(['eye 14.1', '60.0']);
  expect(await parts(1.6, 18)).toEqual(['eye 14.1', '60.0', '1.6']);
}, 300_000);

it('a very small mouth gets its seat along a finer outline, from cleanup 29 on', async () => {
  const kinds = async (cleanup: number): Promise<string[]> => (await split('small mouth', cleanup)).data.parts.find((p) => p.chosen)!.clean!.connectors.map((c) => c.kind);
  expect(await kinds(29)).toEqual(['seat']);
  expect(await kinds(28)).not.toEqual(['seat']);
}, 120_000);

it('takes a band that stands out for no open mouth from cleanup 35 on, and cuts a mouth as before', async () => {
  const asPocket = async (name: string, cleanup: number): Promise<boolean> => { vi.mocked(cutInlayAlong).mockClear(); await split(name, cleanup).catch(() => null); return vi.mocked(cutInlayAlong).mock.calls.some((c) => !!c[4].pocket); };
  expect(await asPocket('band', 34)).toBe(true);
  expect(await asPocket('band', 35)).toBe(false);
  expect((await split('pocket', 35)).told).toBe((await split('pocket', 34)).told);
}, 300_000);
