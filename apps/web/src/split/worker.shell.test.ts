/**
 * Split it for me on a figure with a shell on its back whose rim is a round bead (CX-42), by the model worker's own code, run here. The
 * figure is made here. Lying on its opening the bead would curl under: the seam goes to the line where the bead is widest. A split kept
 * before has its line in the groove: it is made again exactly as it was, told by a number made of every point and triangle of its parts,
 * which is what the code before (8ff069ba) gave.
 */
import { createHash } from 'node:crypto';
import { beforeAll, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadEngine, type Vec3 } from '@charm-studio/mesh';
import type { ModelWorkerApi, PlanItemData } from './worker';

let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

/** A blue body with a head and two legs; on its back (+y) a brown dome with a cream bead of radius 6 round it. As an OBJ with a colour at each point, y up. */
async function figure(): Promise<ArrayBuffer> {
  const engine = await loadEngine(), M = engine.Manifold, bead = engine.CrossSection.circle(6, 24).translate([31, 0]).revolve(72).rotate([90, 0, 0]).translate([0, 8, 0]);
  const dome = M.sphere(30, 72).scale([1, 0.75, 1]).trimByPlane([0, 1, 0], 0).translate([0, 8, 0]);
  const legs = [-1, 1].map((s) => M.cylinder(30, 7, 7, 32).rotate([180, 0, 0]).translate([12 * s, -9, -20]));
  const g = M.union([M.sphere(1, 72).scale([29, 22, 32]), M.sphere(18, 64).translate([0, -6, 46]), dome, bead, ...legs]).refineToLength(3).getMesh(), p = g.vertProperties, lines: string[] = [];
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i]!, y = p[i + 1]!, z = p[i + 2]!, onBead = Math.abs(Math.hypot(Math.hypot(x, z) - 31, y - 8) - 6) < 0.2, onDome = y > 8 && Math.hypot(x, z) < 30 && Math.hypot(x, (y - 8) / 0.75, z) > 29;
    lines.push(`v ${x.toFixed(3)} ${z.toFixed(3)} ${(-y).toFixed(3)} ${(onBead ? [0.95, 0.9, 0.7] : onDome ? [0.55, 0.35, 0.15] : [0.3, 0.55, 0.85]).join(' ')}`);
  }
  for (let t = 0; t < g.triVerts.length; t += 3) lines.push(`f ${g.triVerts[t]! + 1} ${g.triVerts[t + 1]! + 1} ${g.triVerts[t + 2]! + 1}`);
  return new TextEncoder().encode(lines.join('\n')).buffer as ArrayBuffer;
}

let items: PlanItemData[];
beforeAll(async () => {
  await api.open('shell.obj', await figure());
  api.settle(1, 0);
  await api.check();
  items = (await api.plan('0', { widthMm: 256, depthMm: 256, heightMm: 256 }, 16)).items;
}, 120_000);

const shell = (): PlanItemData => items.find((i) => i.name === 'Shell')!;

it('puts the seam of the shell where its rim is widest and keeps the line in the groove', () => {
  const { edge, seam } = shell(), marks = edge!.marks!;
  expect([seam, edge!.rim]).toEqual(['edge', true]);
  expect(marks.beforeMm2).toBeGreaterThan(splitterDefaults.edgeCut.clear.leastMm2);
  expect(marks.afterMm2).toBeLessThan(25);
  // The body comes off toward the front, and the seam lies on the bead: further back than the groove, and nowhere on the dome.
  expect(edge!.way[2]).toBeGreaterThan(0.99);
  const back = (line: Vec3[]): number => line.reduce((n, p) => n - p[2] / line.length, 0);
  expect(back(edge!.loop) - back(edge!.groove!.loop)).toBeGreaterThan(1);
});

it('lies the shell on its opening then, with support only where it is hidden', async () => {
  const { edge } = shell(), cut = await api.loopCut('0', edge!.loop, edge!.way, true), { best } = api.ways([cut.parts!.find((p) => p.key !== cut.piece)!.key], false)[0]!;
  expect(best.down.reduce((s, v, k) => s + v * edge!.way[k]!, 0)).toBeGreaterThan(0.98);
  expect(best.skinTouchedMm2).toBeLessThan(40);
  expect(best.touchedMm2).toBeGreaterThan(500);
});

it('makes a split kept with its line in the groove again exactly as it was', async () => {
  const { edge } = shell(), { loop, way } = edge!.groove ?? edge!, h = createHash('sha256'), line = createHash('sha256').update(JSON.stringify([loop, way])).digest('hex').slice(0, 16);
  const cut = await api.loopCut('0', loop, way, true);
  for (const p of cut.parts!) h.update(JSON.stringify([p.volumeMm3, p.min, p.max])).update(Buffer.from(p.picture.positions.slice().buffer));
  expect([line, cut.parts!.length, h.digest('hex').slice(0, 16)]).toEqual(['acb785ccd442a671', 2, '6efe693d65b98bbd']);
});
