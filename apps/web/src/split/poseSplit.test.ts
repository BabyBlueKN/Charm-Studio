/** A split figure in another pose: the app's own code with its workers, on a made-up figure. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { poseDefaults } from '@charm-studio/defaults';
import { Pose, loadEngine, type Vec3 } from '@charm-studio/mesh';
import { PLACES, clicked, poseFigure, type PoseFigure } from '../../../../packages/mesh/test/poseFigure';
import type { ObjectStep } from './recipe';
import type { PosedStep } from './recipe';

type Job = (...a: unknown[]) => unknown;
const made = vi.hoisted(() => ({ api: null as unknown, free: [] as unknown[], follow: null as unknown, open: new Map<object, unknown>(), said: [] as string[] }));
vi.mock('../state/app', () => ({ toast: (t: string) => { made.said.push(t); } }));
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: (w: { url: string }) => {
  if (w.url.includes('followPose')) return made.follow;
  const api = made.free.shift();
  if (!api) throw new Error('Too many workers at once');
  made.open.set(w, api);
  return api;
} }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
const jobs = (api: Record<string, Job>): Record<string, Job> => Object.fromEntries(Object.keys(api).map((name) => [name, async (...a: unknown[]) => api[name]!(...a)]));
for (let n = 0; n < 3; n++) { vi.resetModules(); await import('./worker'); made.free.push(jobs(made.api as Record<string, Job>)); }
await import('./followPose.worker');
const own = jobs(made.api as Record<string, Job>);
const { closeModel, cutPlan, modelLibrary, openKeptModel, openModelFile, planParts, poseSplit, redoModel, resizeSplit, undoModel, useModel, wholeNow } = await import('./model');
const { tallNow } = await import('./newSize');
const s = useModel.getState;

let file: { data: ArrayBuffer; recipe: unknown };
beforeEach(() => {
  made.follow = own;
  made.said = [];
  vi.stubGlobal('confirm', () => true);
  vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined });
  vi.stubGlobal('Worker', class { url: string; constructor(url: URL) { this.url = String(url); } terminate(): void { const api = made.open.get(this); made.open.delete(this); if (api) made.free.push(api); } });
  vi.spyOn(modelLibrary, 'add').mockImplementation(async (_, data, __, recipe) => { file = { data, recipe: structuredClone(recipe) }; return 'id'; });
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { file.recipe = structuredClone(recipe); return true; });
  vi.spyOn(modelLibrary, 'open').mockImplementation(async () => ({ data: file.data, fileName: 'figure.obj', card: { name: 'figure' }, recipe: structuredClone(file.recipe) }) as never);
});
afterEach(() => { closeModel(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** As a file, standing up the way files do. */
function objOf({ positions: p, indices: x, colours }: PoseFigure): ArrayBuffer {
  const v: string[] = [], faces: string[] = [];
  for (let t = 0; t < x.length / 3; t++) {
    const c = [0, 1, 2].map((k) => colours[x[3 * t + k]!]!.join(' ')), one = c[1] === c[2] ? c[1]! : c[0]!;
    for (let k = 0; k < 3; k++) { const q = 3 * x[3 * t + k]!; v.push(`v ${p[q]} ${p[q + 2]} ${-p[q + 1]!} ${one}`); }
    faces.push(`f ${3 * t + 1} ${3 * t + 2} ${3 * t + 3}`);
  }
  return new TextEncoder().encode([...v, ...faces].join('\n')).buffer as ArrayBuffer;
}
const keys = (): string[] => s().now.parts.map((p) => p.key), holds = (): string[] => s().now.parts.map((p) => p.clean?.connectors.map((c) => c.kind).join() ?? ''), volumes = (): number[] => s().now.parts.map((p) => p.volumeMm3);
const kept = (): Promise<void> => vi.waitFor(() => { expect(s().busy).toBeNull(); expect(s().keeping).toBe(false); }, { timeout: 120_000 });
/** The figure cut by the app's own plan, and the same figure with its forearm bent, as Edit would hand it over. */
async function split(): Promise<{ copy: { positions: Float32Array; indices: Uint32Array }; now: Float32Array }> {
  const f = poseFigure(await loadEngine(), 1.6), found = Pose.between(f, clicked(f, PLACES.elbow), clicked(f, PLACES.hand), poseDefaults.sizes);
  if ('why' in found) throw new Error(found.why);
  await openModelFile(new File([objOf(f)], 'figure.obj'));
  await vi.waitFor(() => { expect(s().id).toBe('id'); expect(s().rough).not.toBeNull(); }, { timeout: 120_000 });
  await planParts(8, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 });
  await cutPlan();
  await kept();
  expect(s().now.parts.length).toBeGreaterThan(4);
  const turn: Vec3 = [-(40 * Math.PI) / 180, 0, 0], bent = found.pose.bent(turn, found.pose.reach(turn, null)), { positions, indices } = (await wholeNow())!, copy = { positions: positions.slice(), indices: indices.slice() }, now = copy.positions.slice();
  expect(indices.length).toBe(f.indices.length);
  const k = s().tallMm / (Math.max(...f.positions.filter((_, i) => i % 3 === 2)) - Math.min(...f.positions.filter((_, i) => i % 3 === 2)));
  for (let i = 0; i < indices.length; i++) for (let d = 0; d < 3; d++) { const by = bent[3 * f.indices[i]! + d]! - f.positions[3 * f.indices[i]! + d]!; if (by) now[3 * indices[i]! + d] = copy.positions[3 * indices[i]! + d]! + k * by; }
  return { copy, now };
}

it('all cuts are made again on the bent figure; Undo and Redo, another size, and the same when it is opened again', async () => {
  const pose = await split(), was = s().now, names = s().names, joints = holds(), old = volumes(), steps = s().past.length;
  expect(await poseSplit(pose)).toBeNull();
  await kept();
  const now = s().now, turned = volumes();
  expect(now).not.toBe(was);
  expect(keys()).toEqual(was.parts.map((p) => p.key));
  expect(s().names).toEqual(names);
  expect(holds()).toEqual(joints);
  // One arm lies elsewhere. Its forearm reaches into the old cut at the shoulder, which makes way for it by half a millimetre; all else is as large as before.
  turned.forEach((v, i) => expect(Math.abs(v / old[i]! - 1), names[keys()[i]!]).toBeLessThan(names[keys()[i]!] === 'Left arm' ? 0.1 : 0.01));
  expect(now.parts.filter((p, i) => Math.max(...[0, 1, 2].map((d) => Math.abs(p.min[d]! - was.parts[i]!.min[d]!), ...[0, 1, 2].map((d) => Math.abs(p.max[d]! - was.parts[i]!.max[d]!)))) > 3)).toHaveLength(1);
  expect(made.said.at(-1)).toContain('made again in the new pose. Undo brings the old split back.');
  // One step, and the old split is there to the last bit.
  undoModel();
  await vi.waitFor(() => expect(s().now.parts).toBe(was.parts));
  expect(s().past).toHaveLength(steps);
  redoModel();
  await vi.waitFor(() => expect(s().now.parts).toBe(now.parts));
  await kept();
  // Kept with the file: small beside the figure, as only the arm moved.
  const step = now.cuts.find((c): c is PosedStep & typeof c => 'posed' in c)!;
  expect(now.cuts[0]).toBe(step);
  expect(step.posed.to.length).toBeLessThan(0.5 * (16 / 12) * pose.copy.positions.byteLength);
  await openKeptModel('id');
  await kept();
  expect(s().problem).toBeNull();
  expect(s().rest).toHaveLength(0);
  volumes().forEach((v, i) => expect(v).toBeCloseTo(turned[i]!, 3));
  // Another size goes on from there.
  const tall = tallNow({ tallMm: s().tallMm, cuts: s().now.cuts });
  await resizeSplit(tall * 1.5);
  await kept();
  expect(s().problem).toBeNull();
  expect(keys()).toEqual(now.parts.map((p) => p.key));
  expect(s().now.cuts.filter((c) => 'posed' in c || 'size' in c)).toHaveLength(2);
}, 600_000);

it('when one cut cannot go along the split stays to the last bit, and it is said which part it is', async () => {
  const pose = await split(), was = s().now, kind = was.cuts.findIndex((c) => !('object' in c && !(c as ObjectStep).fill));
  let n = 0;
  made.follow = { ...own, step: async (...a: unknown[]) => (n++ === kind ? null : own.step!(...a)) };
  const why = await poseSplit(pose), name = why?.match(/^“(.+)” cannot go along with this pose\. The split is as it was\.$/)?.[1];
  expect(name, why ?? 'nothing').toBeTruthy();
  expect(Object.values(s().names)).toContain(name);
  expect(s().now.parts).toBe(was.parts);
  expect(s().now.cuts).toBe(was.cuts);
  expect(s().problem).toBeNull();
  expect(s().busy).toBeNull();
  // And nothing at all when nothing was moved.
  expect(await poseSplit({ copy: pose.copy, now: pose.copy.positions })).toContain('Nothing was moved');
  expect(s().now.parts).toBe(was.parts);
}, 600_000);
