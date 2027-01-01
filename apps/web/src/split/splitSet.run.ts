/**
 * Runs "Split it for me" on made-up figures (packages/mesh/test/figures.ts) as the app does it, plan and cuts, by its own code with both its
 * workers, and writes what came of each to a file. Started by tools/split-set.mjs: SPLIT_SET_IDS which, SPLIT_SET_OUT where to,
 * SPLIT_SET_MESHES=1 the finished parts as well.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { beforeAll, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadEngine, type Engine, type Vec3 } from '@charm-studio/mesh';
import { FIGURES, makeFigure, type Figure } from '../../../../packages/mesh/test/figures';
import { scoreSplit, type GotPart } from '../../../../packages/mesh/test/splitScore';

type Jobs = Record<string, (...args: unknown[]) => unknown>;
const run = vi.hoisted(() => ({ jobs: {} as Record<string, Jobs>, loading: '', said: [] as string[] }));
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { run.jobs[run.loading] = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  wrap: (worker: { of: string }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => structuredClone(await run.jobs[worker.of]![job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a)))))) }),
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: (text: string) => run.said.push(text) }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: string; constructor(url: URL) { this.of = /(\w+(\.worker)?)\.ts/.exec(String(url))![1]!; } terminate(): void { /* it does not run apart */ } });
// Each of the app's workers, by the name of its file.
for (const [name, load] of Object.entries({ 'worker': () => import('./worker'), 'pegs.worker': () => import('./pegs.worker'), 'pick.worker': () => import('./pick.worker'), 'ready.worker': () => import('./ready.worker'), 'lighten.worker': () => import('./lighten.worker'), 'free.worker': () => import('./free.worker') })) { run.loading = name; await load(); }
const { closeModel, cutPlan, modelLibrary, openKeptModel, partNamed, planParts, quiet, setLay, useModel, waysNow } = await import('./model');
const { readyAll } = await import('./ready');

const ids = (process.env['SPLIT_SET_IDS'] ?? '').split(',').filter(Boolean), out = process.env['SPLIT_SET_OUT'] ?? 'split-set', s = useModel.getState;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); mkdirSync(out, { recursive: true }); vi.spyOn(modelLibrary, 'keep').mockResolvedValue(true as never); });

/** As a file with one color for each triangle. */
function fileOf({ mesh: { positions: p, indices: x }, rgb }: ReturnType<typeof makeFigure>): ArrayBuffer {
  const lines = Array.from(x, (c, i) => `v ${p[3 * c]} ${p[3 * c + 1]} ${p[3 * c + 2]} ${[0, 1, 2].map((k) => (rgb[3 * Math.floor(i / 3) + k]! / 255).toFixed(4)).join(' ')}`);
  for (let i = 1; i <= x.length; i += 3) lines.push(`f ${i} ${i + 1} ${i + 2}`);
  return new TextEncoder().encode(lines.join('\n')).slice().buffer as ArrayBuffer;
}
async function split(figure: Figure) {
  const made = makeFigure(engine, figure), p = made.mesh.positions, lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  p.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3]!, v); hi[i % 3] = Math.max(hi[i % 3]!, v); });
  run.said.length = 0;
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: figure.id }, fileName: `${figure.id}.obj`, data: fileOf(made), recipe: { version: 1, tallMm: hi[2] - lo[2], turns: 0, cuts: [], names: {} } } as never);
  await openKeptModel(figure.id);
  await quiet();
  const first = s().now.parts.slice(), low = [0, 1, 2].map((k) => Math.min(...first.map((q) => q.min[k]!))), d = lo.map((v, k) => v - low[k]!);
  // A file that cannot be cut as it is: what the app says to do then.
  const faults = s().health?.ready ? [] : s().health?.issues.map((i) => i.kind) ?? ['not looked at'];
  if (faults.length) { await readyAll(); await quiet(); }
  const { mostParts } = splitterDefaults.autoSplit, began = Date.now();
  await planParts(mostParts, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 });
  const planned = s().plan?.items.filter((i) => i.on).map((i) => i.name) ?? [], cut = s().plan ? await cutPlan() : null, problem = s().problem;
  setLay(true);
  await quiet();
  const ways = waysNow(s())?.parts, moved = (q: { positions: Float32Array; indices: Uint32Array }) => ({ positions: q.positions.map((v, i) => v + d[i % 3]!), indices: q.indices });
  const parts = s().now.parts.map((q): GotPart => ({ name: partNamed(s(), q), skin: moved(q.shape), cut: moved(q.shape.cut), supportMm3: ways?.[q.key]?.best.supportMm3 ?? null }));
  const open = cut?.open?.map((o) => `${o.name}: ${o.text ?? o.why}`) ?? [], seconds = Math.round((Date.now() - began) / 1000);
  await closeModel();
  return { id: figure.id, tries: figure.tries, aside: !!figure.aside, triangles: made.truth.length, seconds, faults, planned, open, problem, said: run.said.slice(), ...scoreSplit(figure, made, parts), parts3d: parts };
}

it.each(ids)('%s', async (id) => {
  const figure = FIGURES.find((f) => f.id === id);
  if (!figure) throw new Error(`There is no figure ${id}.`);
  const { parts3d, ...found } = await split(figure);
  writeFileSync(`${out}/${id}.json`, JSON.stringify(found, null, 1));
  // The finished parts where the figure stands, to draw them from all sides.
  const plain = ({ positions, indices }: GotPart['skin']) => ({ positions: Array.from(positions, (v) => Math.round(v * 1e3) / 1e3), indices: Array.from(indices) });
  if (process.env['SPLIT_SET_MESHES']) writeFileSync(`${out}/${id}.parts.json`, JSON.stringify(parts3d.map((p) => ({ name: p.name, skin: plain(p.skin), cut: plain(p.cut) }))));
  // Only that the run itself went through: what came of it is in the table.
  expect(found.body).not.toBeNull();
});
