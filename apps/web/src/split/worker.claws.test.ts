/**
 * Claws in front of a foot, split off by the model worker's own code, run here. From cleanup 9 each, taken by itself, has a flat underside,
 * on which it prints. A split kept before is made again exactly as it was: what it gave then (main at 97f51a7f; for cleanup 9, 01498605)
 * is told by a number made of every point of its parts.
 */
import { createHash } from 'node:crypto';
import { beforeAll, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadEngine, offSole, packChoice, type Stand } from '@charm-studio/mesh';
import { clawedFoot } from '../../../../packages/mesh/test/foot';
import { CLEANUP, cleanAsk, planTries, type ObjectStep } from './recipe';
import type { ModelWorkerApi, ObjectCutData } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

let bytes!: ArrayBuffer, claws!: { object: string; stand: Stand }[];
beforeAll(async () => {
  const { mesh, white } = clawedFoot(await loadEngine()), lines: string[] = [];
  for (let i = 0; i < mesh.positions.length; i += 3) lines.push(`v ${mesh.positions[i]} ${mesh.positions[i + 1]} ${mesh.positions[i + 2]}`);
  for (let i = 0; i < mesh.indices.length; i += 3) lines.push(`f ${mesh.indices[i]! + 1} ${mesh.indices[i + 1]! + 1} ${mesh.indices[i + 2]! + 1}`);
  bytes = new TextEncoder().encode(lines.join('\n')).buffer as ArrayBuffer;
  claws = offSole(mesh, white, splitterDefaults.oneBody)!.claws.map((c) => ({ object: packChoice(mesh, c.triangles), stand: c.stand }));
}, 120_000);

/** All of them split off one after another, as the app does it for steps kept with this cleanup. */
async function split(cleanup: number): Promise<{ claws: ObjectCutData['parts']; foot: ObjectCutData['parts'][number]; told: string }> {
  await api.open('foot.obj', bytes.slice(0));
  api.settle(1, 0);
  await api.check();
  const off: ObjectCutData['parts'] = [], h = createHash('sha256');
  let foot!: ObjectCutData['parts'][number], from = '0';
  for (const { object, stand } of claws) {
    const step: ObjectStep = { part: from, object, fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup, stand }, { parts } = await api.cutOut(from, object, null, undefined, cleanAsk(step), false);
    for (const p of parts) h.update(JSON.stringify([p.volumeMm3, p.min, p.max, p.chosen, p.clean])).update(Buffer.from(p.picture.positions.slice().buffer));
    off.push(...parts.filter((p) => p.chosen));
    foot = parts.reduce((a, b) => (b.volumeMm3 > a.volumeMm3 ? b : a));
    from = foot.key;
  }
  return { claws: off, foot, told: `${off.length} claws, ${off.map((p) => p.clean!.connectors.map((c) => c.kind).join() || p.clean!.why).join()}, ${h.digest('hex').slice(0, 16)}` };
}

it('gives new claws a flat underside, on which they lie on the plate, and each goes straight in', async () => {
  // A new split is kept with the cleanup it is made with.
  expect(planTries('0', claws[0]!.object, 'auto', 0.15, undefined, claws[0]!.stand)[0]).toMatchObject({ cleanup: CLEANUP, stand: claws[0]!.stand });
  const { claws: off, foot, told } = await split(CLEANUP);
  expect(told).toMatch(/^3 claws, seat,seat,seat, /);
  for (const { best } of api.ways(off.map((p) => p.key), false)) {
    expect(best.down[2]).toBeCloseTo(-1, 6);
    expect(best.contactMm2).toBeGreaterThan(42);
    expect(best.supportMm3).toBeLessThan(0.01);
  }
  // The check before printing finds nothing in the way of a claw, and nothing loose.
  const faults = await api.checkParts([...off, foot].map((p) => ({ key: p.key, ways: p.chosen ? [p.out!] : [] })), false);
  expect(faults!.filter((f) => f.kind !== 'thin')).toEqual([]);
}, 300_000);

it('makes claws kept with an older cleanup again exactly as they were', async () => {
  expect({ 6: (await split(6)).told, 8: (await split(8)).told, 9: (await split(9)).told }).toEqual({ 9: '3 claws, seat,seat,seat, e7406c12482cf0bb', 6: '3 claws, seat,seat,seat, c4fdc2179c058f8c', 8: '3 claws, seat,seat,seat, c4fdc2179c058f8c' });
}, 300_000);
