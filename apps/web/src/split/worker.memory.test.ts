/**
 * Memory of the model worker's own code on a large painted figure (CX-35g): split by colour with filling and connectors, then at the
 * joints, each twice. Takes minutes, so it runs only with CHARM_MEMORY=1. The figure is made here, never an owner's file.
 */
import { describe, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadEngine } from '@charm-studio/mesh';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));

const MiB = 2 ** 20;
/**
 * A figure standing up (z): body, head on a neck, arms with hands, legs with feet, a tail; blue skin, a brown shell with a cream band,
 * a cream belly, green hands and feet, a dark cap, and two eyes, white with a black pupil. `edgeMm` sets how fine it is: 0.48 gives
 * 378,000 triangles, 0.33 gives 697,000. As an OBJ with a colour at each point, y up.
 */
async function figure(edgeMm: number): Promise<string> {
  const M = (await loadEngine()).Manifold;
  let all = M.sphere(1, 128).scale([32, 26, 36]).add(M.sphere(22, 128).translate([0, -4, 62])).add(M.cylinder(14, 10, 10, 64).translate([0, -2, 32]));
  for (const s of [-1, 1]) {
    all = all.add(M.cylinder(30, 7, 6, 48).rotate([0, 90 * s, 0]).translate([26 * s, -4, 18])).add(M.sphere(7, 48).translate([56 * s, -4, 18]));
    all = all.add(M.cylinder(26, 9, 8, 48).rotate([180, 0, 0]).translate([16 * s, -6, -22])).add(M.sphere(9, 48).translate([16 * s, -6, -48]));
  }
  all = all.add(M.cylinder(30, 6, 3, 48).rotate([-70, 0, 0]).translate([0, 20, -10]));
  const g = all.refineToLength(edgeMm).getMesh(), p = g.vertProperties, lines: string[] = [];
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i]!, y = p[i + 1]!, z = p[i + 2]!, outside = Math.hypot(x / 32, y / 26, z / 36) > 0.9;
    let c = [0.3, 0.55, 0.85];
    if (z > -30 && z < 30 && y > 4 && outside) c = Math.abs(z) < 1.2 ? [0.95, 0.9, 0.7] : [0.55, 0.35, 0.15];
    if (z > -26 && z < 26 && y < -16 && outside) c = [0.95, 0.9, 0.7];
    if (Math.abs(x) > 40 || z < -36) c = [0.35, 0.7, 0.3];
    if (z > 76) c = [0.2, 0.3, 0.6];
    for (const s of [-1, 1]) {
      const d = Math.hypot(x - 9 * s, z - 66);
      if (y < -18 && d < 5) c = d < 2.2 ? [0.05, 0.05, 0.05] : [1, 1, 1];
    }
    lines.push(`v ${x.toFixed(3)} ${z.toFixed(3)} ${(-y).toFixed(3)} ${c.join(' ')}`);
  }
  for (let t = 0; t < g.triVerts.length; t += 3) lines.push(`f ${g.triVerts[t]! + 1} ${g.triVerts[t + 1]! + 1} ${g.triVerts[t + 2]! + 1}`);
  return lines.join('\n');
}

const clean = { fill: true, kind: splitterDefaults.clean.connector, gapMm: splitterDefaults.pegs.gapMm, cleanup: 2 };
async function opened(edgeMm: number): Promise<number> {
  await import('./worker');
  const { triangles } = await api.open('figure.obj', new TextEncoder().encode(await figure(edgeMm)).buffer as ArrayBuffer);
  api.settle(1, 0);
  expect((await api.check()).ready).toBe(true);
  return triangles;
}

describe.skipIf(!process.env.CHARM_MEMORY)('memory of a large painted figure in the worker', () => {
  it('split by colour, then at the joints: what the library holds stays under the limit and does not grow from step to step', async () => {
    const triangles = await opened(0.48), most = 6, held: number[] = [];
    expect(triangles).toBeGreaterThan(350_000);
    const { groups = [] } = await api.byColour('0', most);
    expect(groups.length).toBeGreaterThanOrEqual(4);
    let made!: Awaited<ReturnType<ModelWorkerApi['cutOut']>>;
    for (let i = 0; i < 2; i++) {
      made = await api.cutOut('0', groups.slice(1).map((g) => g.object), null, most, clean, true);
      held.push(await api.memory());
    }
    const body = made.parts.filter((p) => !p.chosen).sort((a, b) => b.volumeMm3 - a.volumeMm3)[0]!.key, { picks } = await api.choose(body, [], { joints: most - 1 });
    expect(picks.length).toBeGreaterThan(0);
    const text = await api.choiceText(body, picks);
    for (let i = 0; i < 2; i++) {
      await api.cutOut(body, text, null, most, clean, false);
      held.push(await api.memory());
    }
    console.log(`${triangles} triangles; held after each step: ${held.map((b) => `${(b / MiB).toFixed(0)} MiB`).join(', ')}`);
    expect(Math.max(...held)).toBeLessThan(splitterDefaults.memory.mostBytes);
    // Nothing is kept from one step to the next: a step done again, or a smaller one after it, reuses what the library holds.
    expect(new Set(held).size).toBe(1);
  }, 1_800_000);

  it('refuses in words to split a figure of 697,000 triangles by colour, and the library holds no more for it', async () => {
    const triangles = await opened(0.33);
    expect(triangles).toBeGreaterThan(650_000);
    const { groups = [] } = await api.byColour('0', 6), before = await api.memory();
    await expect(api.cutOut('0', groups.slice(1).map((g) => g.object), null, 6, clean, true)).rejects.toThrow('This model is too large to split by colour in the browser. Try splitting it at the joints first, or making it smaller.');
    expect(await api.memory()).toBe(before);
  }, 600_000);
});
