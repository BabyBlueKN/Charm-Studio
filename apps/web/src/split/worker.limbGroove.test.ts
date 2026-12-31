/**
 * An arm whose shoulder leans out over where it goes into the body, by the model worker's own code, run here: Split it for me cuts it on
 * outward through that groove, as a shell along its rim. The thicker rim a shell gets from cleanup 31 on is not for it: it took from the
 * flat face the arm stands on. The figure is made here.
 */
import { createHash } from 'node:crypto';
import { beforeAll, expect, it, vi } from 'vitest';
import { CLEANUP, cutCheck, loadEngine } from '@charm-studio/mesh';
import { loopStep } from './recipe';
import type { ModelWorkerApi, PlanItemData } from './worker';

vi.mock('@charm-studio/mesh', async (load) => {
  const real = await load<typeof import('@charm-studio/mesh')>();
  return { ...real, cutCheck: vi.fn(real.cutCheck) };
});
let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

/** A blue body with a head and two legs, and two red arms that widen as they come out of it. As an OBJ with a colour at each point, y up. */
async function figure(): Promise<ArrayBuffer> {
  const M = (await loadEngine()).Manifold;
  let all = M.sphere(1, 96).scale([32, 26, 36]).add(M.sphere(20, 96).translate([0, -4, 60]));
  for (const s of [-1, 1]) {
    const arm = M.cylinder(14, 5, 14, 64).add(M.cylinder(6, 14, 7, 64).translate([0, 0, 14])).add(M.cylinder(30, 7, 6, 48).translate([0, 0, 8]));
    all = all.add(arm.rotate([0, 90 * s, 0]).translate([24 * s, -2, 6])).add(M.sphere(7, 48).translate([62 * s, -2, 6]));
    all = all.add(M.cylinder(26, 9, 8, 48).rotate([180, 0, 0]).translate([14 * s, -6, -22]));
  }
  const g = all.refineToLength(2).getMesh(), p = g.vertProperties, lines: string[] = [];
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i]!, y = p[i + 1]!, z = p[i + 2]!, arm = Math.abs(x) > 20 && Math.hypot(x / 32, y / 26, z / 36) > 1.004 && Math.hypot(y + 2, z - 6) < 15;
    lines.push(`v ${x.toFixed(3)} ${z.toFixed(3)} ${(-y).toFixed(3)} ${(arm ? [0.9, 0.3, 0.2] : [0.3, 0.55, 0.85]).join(' ')}`);
  }
  for (let t = 0; t < g.triVerts.length; t += 3) lines.push(`f ${g.triVerts[t]! + 1} ${g.triVerts[t + 1]! + 1} ${g.triVerts[t + 2]! + 1}`);
  return new TextEncoder().encode(lines.join('\n')).buffer as ArrayBuffer;
}

let items: PlanItemData[];
beforeAll(async () => {
  await api.open('arms.obj', await figure());
  api.settle(1, 0);
  await api.check();
  items = (await api.plan('0', { widthMm: 256, depthMm: 256, heightMm: 256 }, 16)).items;
}, 120_000);

it('cuts an arm in a groove as before the thicker rim of a shell, to the last point', async () => {
  const { edge } = items.find((i) => i.kind === 'limb' && i.edge?.rim)!;
  expect([edge!.foot, edge!.shell]).toEqual([undefined, undefined]);
  // As the page asks for it, from the step that is kept; of the solids that were checked, as a picture has no cut faces.
  const made = async (cleanup: number): Promise<string> => {
    const { loop } = loopStep('0', edge!), h = createHash('sha256');
    vi.mocked(cutCheck).mockClear();
    await api.loopCut('0', loop.points, loop.way, !!loop.rim, loop.foot ?? null, loop.footStop ?? null, cleanup, !!loop.shell);
    for (const { mesh } of vi.mocked(cutCheck).mock.calls[0]![1]) h.update(Float32Array.from(mesh.positions)).update(Uint32Array.from(mesh.indices));
    return h.digest('hex');
  };
  const before = await made(29);
  expect(await made(30)).toBe(before);
  expect(await made(CLEANUP)).toBe(before);
}, 120_000);
