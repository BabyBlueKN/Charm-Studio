/**
 * Split it for me on a figure with a shell on its back whose rim is a round bead (CX-42), by the model worker's own code, run here. The
 * figure is made here. The seam lies in the groove; the bead curls under there, so the line where it is widest is offered beside it. A
 * split kept before has its line in the groove: it is made again exactly as it was, told by a number made of every point and triangle of
 * its parts, which is what the code before (8ff069ba) gave.
 */
import { createHash } from 'node:crypto';
import { beforeAll, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { bestWayUp, CLEANUP, loadEngine, TriTree, type Vec3, type WayUp } from '@charm-studio/mesh';
import type { ModelWorkerApi, PlanItemData } from './worker';

import { cutCheck } from '@charm-studio/mesh';
vi.mock('@charm-studio/mesh', async (load) => {
  const real = await load<typeof import('@charm-studio/mesh')>();
  return { ...real, cutCheck: vi.fn(real.cutCheck) };
});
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

/** What a cut along each seam gives: its parts, the shell among them, and how that is best laid. */
type Parts = NonNullable<Awaited<ReturnType<ModelWorkerApi['loopCut']>>['parts']>;
const volumes = (parts: Parts) => parts.map((p) => p.volumeMm3).sort((a, b) => a - b);
let beforeCleanCut: number[], keptLine: [Vec3[], Vec3], kept: { box: string; positions: Buffer }[];
let items: PlanItemData[], cuts: Record<'groove' | 'rim', { parts: Parts; off: Parts[number]; laid: WayUp }>;
beforeAll(async () => {
  await api.open('shell.obj', await figure());
  api.settle(1, 0);
  await api.check();
  const plate = { widthMm: 256, depthMm: 256, heightMm: 256 }, { hang } = splitterDefaults.edgeCut as { hang: { hangMm: number } }, { hangMm } = hang;
  // The line as a split kept before the line was brought back into the groove has it.
  try { hang.hangMm = 0; const old = (await api.plan('0', plate, 16)).items.find((i) => i.name === 'Shell')!.edge!; keptLine = [old.loop, old.way]; } finally { hang.hangMm = hangMm; }
  items = (await api.plan('0', plate, 16)).items;
  const { edge, widest } = shell(), along = async (loop: Vec3[], way: Vec3) => {
    vi.mocked(cutCheck).mockClear();
    const { parts, piece } = await api.loopCut('0', loop, way, true), off = parts!.find((p) => p.key !== piece)!;
    expect(cutCheck).toHaveBeenCalledTimes(1);
    // Asked at once: the parts of the next cut take the places of these.
    return { parts: parts!, off, laid: api.ways([off.key], false)[0]!.best };
  };
  kept = (await along(...keptLine)).parts.map(({ volumeMm3, min, max, picture }) => ({ box: JSON.stringify([volumeMm3, min, max]), positions: Buffer.from(picture.positions.slice().buffer) }));
  cuts = { groove: await along(edge!.loop, edge!.way), rim: await along(widest!.loop, widest!.way) };
  // Share the original shell across all cuts, including the last version before clean cuts.
  beforeCleanCut = volumes((await api.loopCut('0', edge!.loop, edge!.way, true, null, null, 13)).parts!);
}, 300_000);

const shell = (): PlanItemData => items.find((i) => i.name === 'Shell')!;

it('puts the seam of the shell in the groove, and offers the line where its rim is widest with what differs', () => {
  const { edge, seam, widest, object } = shell();
  expect([seam, edge!.rim]).toEqual(['edge', true]);
  const [groove, rim] = widest!.marksMm2;
  expect(groove - rim).toBeGreaterThan(splitterDefaults.edgeCut.clear.leastMm2);
  expect(rim).toBeLessThan(splitterDefaults.edgeCut.clear.leastShare * groove);
  // In the groove the whole bead comes off, and the body is blue; on the rim a strip of cream stays on it.
  expect(widest!.bodyColours).toEqual([1, 2]);
  expect(widest!.object).not.toBe(object);
  // The body comes off toward the front, and the other seam lies on the bead: further back than the groove.
  expect(edge!.way[2]).toBeGreaterThan(0.99);
  const back = (line: Vec3[]): number => line.reduce((n, p) => n - p[2] / line.length, 0);
  expect(back(widest!.loop) - back(edge!.loop)).toBeGreaterThan(1);
  // Nothing else of the plan has a second seam.
  expect(items.filter((i) => i.widest)).toHaveLength(1);
});

it('lies the shell so that support touches less of what shows with the seam on the rim', () => {
  const { groove: { laid: groove }, rim: { laid: rim } } = cuts;
  expect(rim.skinTouchedMm2).toBeLessThan(0.5 * groove.skinTouchedMm2);
  // What it rests on instead is hidden once it is glued.
  expect(rim.touchedMm2 - rim.skinTouchedMm2).toBeGreaterThan(rim.skinTouchedMm2);
});

/** The area of a picture of triangles, in mm2. */
const area = ({ positions: p, indices: x }: { positions: Float32Array; indices: Uint32Array }): number => {
  let sum = 0;
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => p.subarray(3 * x[t + k]!, 3 * x[t + k]! + 3)) as [Float32Array, Float32Array, Float32Array], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!);
    sum += Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2;
  }
  return sum;
};

it('colours in the plan what comes off along each of the two seams', async () => {
  const { widest, object } = shell();
  // Within two parts in a hundred: the line goes through triangles that the plan colours whole.
  for (const [seam, own] of [['groove', object!], ['rim', widest!.object]] as const) expect(Math.abs(area(await api.planShow('0', [own])) / area(cuts[seam].off.picture) - 1), seam).toBeLessThan(0.02);
});

it('leads the line on in the groove behind the head, and the cut then follows it', async () => {
  const farthest = Math.max(...shell().edge!.loop.map((q) => Math.min(...keptLine[0].map((p) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])))));
  expect(farthest).toBeGreaterThan(1);
  // As the page makes a new cut: without the last number it is the cutter of the oldest kept splits.
  const strays = async (...line: [Vec3[], Vec3]) => (await api.loopCut('0', ...line, true, null, null, CLEANUP, true)).cutCheck!.off?.lengthMm ?? 0;
  expect(await strays(...keptLine)).toBeGreaterThan(3 * splitterDefaults.cutCheck.runMm);
  expect(await strays(shell().edge!.loop, shell().edge!.way)).toBeLessThan(splitterDefaults.cutCheck.runMm);
}, 60_000);
it('leaves the rim of the shell thick beside the neck, and a split kept before with the rim it had', async () => {
  // How thick the shell is a little behind its seam, from the top of its bead down to the cut, all along the neck. A picture has no cut faces, so of the solid that was checked.
  const thick = async (cleanup: number): Promise<number[]> => {
    vi.mocked(cutCheck).mockClear();
    await api.loopCut('0', shell().edge!.loop, shell().edge!.way, true, null, null, cleanup, shell().edge!.shell);
    const top = (p: ArrayLike<number>): number => { let most = -Infinity; for (let i = 1; i < p.length; i += 3) most = Math.max(most, p[i]!); return most; };
    const { mesh } = vi.mocked(cutCheck).mock.calls[0]![1].reduce((a, b) => (top(a.mesh.positions) < top(b.mesh.positions) ? a : b));
    const tree = new TriTree(mesh.positions, mesh.indices);
    return [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((at) => {
      const met: number[] = [];
      tree.ray([at + 0.01, 60, 20.2], [0, -1, 0], (_, mm) => { met.push(mm); });
      met.sort((a, b) => a - b);
      return met[1]! - met[0]!;
    });
  };
  expect(Math.min(...(await thick(30)))).toBeLessThan(0.5);
  expect(Math.min(...(await thick(CLEANUP)))).toBeGreaterThan(0.8);
}, 60_000);
it('makes a split kept with its line in the groove again exactly as it was', () => {
  const h = createHash('sha256'), line = createHash('sha256').update(JSON.stringify(keptLine)).digest('hex').slice(0, 16);
  for (const p of kept) h.update(p.box).update(p.positions);
  expect([line, kept.length, h.digest('hex').slice(0, 16)]).toEqual(['acb785ccd442a671', 2, '6efe693d65b98bbd']);
});
it('makes the splits kept just before the thicker rim again exactly as they were, inside as well', async () => {
  // Of the solids that were checked, every point and triangle: a picture has no cut faces. The number is what main gave (a7b6cb96d, cleanup 29).
  const made = async (cleanup: number): Promise<string> => {
    vi.mocked(cutCheck).mockClear();
    await api.loopCut('0', ...keptLine, true, null, null, cleanup, true);
    const h = createHash('sha256');
    for (const { mesh } of vi.mocked(cutCheck).mock.calls[0]![1]) h.update(Float32Array.from(mesh.positions)).update(Uint32Array.from(mesh.indices));
    return h.digest('hex').slice(0, 16);
  };
  expect([await made(29), await made(30)]).toEqual(['90aba3e1bac63a09', '90aba3e1bac63a09']);
}, 120_000);

it('still cuts this shell in its groove where the clean cut has no room, as before that cut was there', async () => {
  // loopCut keeps the original part, so reuse the checked shell and its plan.
  const { edge } = shell();
  const now = volumes((await api.loopCut('0', edge!.loop, edge!.way, true, null, null, CLEANUP, edge!.shell)).parts!);
  expect(now).toHaveLength(2);
  expect(beforeCleanCut).toHaveLength(now.length);
  now.forEach((v, i) => expect(Math.abs(v / beforeCleanCut[i]! - 1)).toBeLessThan(0.001));
}, 60_000);

// Last, since it opens another model.
it('leaves a part the way that needs least support when another only marks a little less of it', async () => {
  // Two balls on a stick. As it stands, on the small one, a fifth less of it is marked than lying, for twice the support.
  const engine = await loadEngine(), M = engine.Manifold, g = M.union([M.sphere(11, 32), M.sphere(12, 32).translate([0, 0, 30]), M.cylinder(30, 3, 3, 24)]).getMesh(), rows = (a: ArrayLike<number>, tell: (i: number) => string): string[] => Array.from({ length: a.length / 3 }, (_, i) => tell(3 * i));
  await api.open('bell.obj', new TextEncoder().encode([...rows(g.vertProperties, (i) => `v ${[0, 1, 2].map((k) => g.vertProperties[i + k]).join(' ')}`), ...rows(g.triVerts, (i) => `f ${[0, 1, 2].map((k) => g.triVerts[i + k]! + 1).join(' ')}`)].join('\n')).buffer as ArrayBuffer);
  api.settle(1, 0);
  const { now, best } = api.ways(['0'], false)[0]!, { wayUp, layWay } = splitterDefaults;
  expect([now.heightMm > 50, best.heightMm < 26]).toEqual([true, true]);
  expect(now.supportMm3).toBeGreaterThan(1.5 * best.supportMm3);
  expect(now.skinTouchedMm2).toBeLessThan(0.95 * best.skinTouchedMm2);
  // Were fewest marks all that counts, it would be left standing.
  expect(bestWayUp({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }, { ...wayUp, ...layWay }).best.heightMm).toBeGreaterThan(50);
});
