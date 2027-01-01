/* eslint-disable */
// @ts-nocheck Measuring only, not for main: writes down every job of the workers.
import { writeFileSync as W0, mkdirSync as M0 } from 'node:fs';
let LOG: string[] = [], NAME = '';
const TO = process.env['SPLIT_SET_OUT'] ?? 'split-set';
const short = (v: any, d = 0): any => ArrayBuffer.isView(v) ? `<${v.constructor.name} ${(v as any).length}>` : typeof v === 'string' ? (v.length > 90 ? v.slice(0, 20) + `..${v.length}` : v) : Array.isArray(v) ? (v.length > 8 ? `[${v.length}]` : v.map((q) => short(q, d + 1))) : v && typeof v === 'object' ? (d > 3 ? '{}' : Object.fromEntries(Object.entries(v).map(([k, q]) => [k, short(q, d + 1)]))) : typeof v === 'number' ? Math.round(v * 1e3) / 1e3 : v;
const JS = (v: any): string => JSON.stringify(v) ?? 'nothing';
const note = (t: string) => { LOG.push(t); M0(TO, { recursive: true }); W0(`${TO}/${NAME}.trace.txt`, LOG.join('\n')); };
(globalThis as any).NOTE = note;
(globalThis as any).TR = async (of: string, job: string, args: any[], go: () => Promise<any>) => { const t = performance.now(), key = typeof args[0] === 'string' ? args[0] : ''; try { const r = await go(); note(`${of}.${job} ${key} ${JS(short(args.slice(1))).slice(0, 700)}\n      ${((performance.now() - t) / 1000).toFixed(1)} s -> ${JS(short(r && r.parts ? { ...r, parts: r.parts.map((p: any) => ({ key: p.key, chosen: p.chosen, mm3: p.volumeMm3, out: p.out, clean: p.clean })) } : r)).slice(0, 2600)}`); return r; } catch (e: any) { note(`${of}.${job} ${key} ${JS(short(args.slice(1))).slice(0, 500)}\n      THREW ${e.message}`); throw e; } };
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
  wrap: (worker: { of: string }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => (globalThis as any).TR(worker.of, job, args, async () => structuredClone(await run.jobs[worker.of]![job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a))))))) }),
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
  LOG = []; NAME = figure.id; (globalThis as any).ZZ_ID = figure.id; (globalThis as any).ZZ_N = 0;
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
  { const pl = s().plan as any, { unpackChoice } = await import('@charm-studio/mesh') as any, sh = s().now.parts[0]!; note('PLAN ' + JS(short(pl?.items.map((i: any) => ({ name: i.name, on: i.on, kind: i.kind, mm2: i.areaMm2, conn: i.connector }))).slice?.(0) ?? null)); for (const i of pl?.items ?? []) if (i.on) note('ITEM ' + JS(short(i)).slice(0, 900));
    W0(`${TO}/${NAME}.plan.txt`, JSON.stringify({ positions: Array.from(sh.shape.positions).map((v: any, j) => v + d[j % 3]!), indices: Array.from(sh.shape.indices), items: (pl?.items ?? []).filter((i: any) => i.on && i.object).map((i: any) => ({ name: i.name, on: (() => { try { return Array.from(unpackChoice({ indices: sh.shape.indices, positions: sh.shape.positions, source: sh.shape.source ?? Int32Array.from({ length: sh.shape.indices.length / 3 }, (_, k) => k) }, i.object)); } catch (e: any) { return String(e.message); } })() })) })); }
  const planned = s().plan?.items.filter((i) => i.on).map((i) => i.name) ?? [], cut = s().plan ? await cutPlan() : null, problem = s().problem;
  setLay(true);
  await quiet();
  const ways = waysNow(s())?.parts, moved = (q: { positions: Float32Array; indices: Uint32Array }) => ({ positions: q.positions.map((v, i) => v + d[i % 3]!), indices: q.indices });
  const parts = s().now.parts.map((q): GotPart => ({ name: partNamed(s(), q), skin: moved(q.shape), cut: moved(q.shape.cut), supportMm3: ways?.[q.key]?.best.supportMm3 ?? null }));
  { const nm = (key: string): string => { const q = s().now.parts.find((v) => v.key === key); return q ? partNamed(s(), q) : key; }; note('JOINTS ' + JS(((s().joined as any)?.joints ?? []).map((j: any) => ({ ...j, between: j.between.map(nm), shapes: undefined, shape: undefined })))); }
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
