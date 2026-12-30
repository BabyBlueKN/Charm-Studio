/** The plan of one part of a cut figure, through the model worker's own code: the names are those of Click a part, and none that does not fit the whole figure. */
import { beforeAll, expect, it, vi } from 'vitest';
import { cutFrom, likeOf, loadEngine, type TriMesh, type WholeFigure } from '@charm-studio/mesh';
import { makeDoll } from '../../../../packages/mesh/test/doll';
import { paintedFigure } from '../../../../packages/mesh/test/figure';
import { PickJob } from './pickJob';
import type { ModelWorkerApi } from './worker';

type Cut = TriMesh & { source: Int32Array };
let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
// The plan asks this first of all, with the part it is made on.
vi.mock('@charm-studio/mesh', async (load) => { const real = await load<typeof import('@charm-studio/mesh')>(); return { ...real, cutFrom: vi.fn(real.cutFrom) }; });
await import('./worker');

const files: Record<string, string> = {}, PLATE = { widthMm: 256, depthMm: 256, heightMm: 256 };
beforeAll(async () => {
  const engine = await loadEngine(), { mesh: { positions: p, indices: x }, rgb } = makeDoll(engine, 'tall', { edgeMm: 1.8 }), lines: string[] = [];
  files.figure = paintedFigure(engine, 2, 'limbs');
  // Each corner by itself, as each triangle has its own colour; y up, as in a file.
  for (let i = 0; i < x.length; i++) { const q = 3 * x[i]!, t = 3 * Math.floor(i / 3); lines.push(`v ${p[q]} ${p[q + 2]} ${-p[q + 1]!} ${rgb[t]! / 255} ${rgb[t + 1]! / 255} ${rgb[t + 2]! / 255}`); }
  for (let i = 0; i < x.length; i += 3) lines.push(`f ${i + 1} ${i + 2} ${i + 3}`);
  files.doll = lines.join('\n');
}, 120_000);
/** The colour of each triangle of such a file. */
function paintOf(obj: string): number[][] {
  const at: number[][] = [], out: number[][] = [];
  for (const line of obj.split('\n')) {
    const [what, ...rest] = line.split(' ');
    if (what === 'v') at.push(rest.slice(3, 6).map((v) => 255 * Number(v)));
    else if (what === 'f') { const c = rest.map((v) => at[parseInt(v) - 1]!); for (let k = 2; k < c.length; k++) out.push([0, 1, 2].map((i) => Math.round((c[0]![i]! + c[k - 1]![i]! + c[k]![i]!) / 3))); }
  }
  return out;
}

/** The names of the plans of both halves, from the lowest up, each beside that of the same place in Click a part (null: nothing there is the same). */
async function cutAt(file: string, share: number, seen: boolean) {
  const { size } = await api.open('figure.obj', new TextEncoder().encode(files[file]!).buffer as ArrayBuffer), paint = paintOf(files[file]!);
  api.settle(150 / size[1], 1);
  if (seen) await api.plan('0', PLATE, 16);
  const { parts } = await api.cut('0', { normal: [0, 0, 1], point: [0, 0, share * 150] }, null), out: { name: string; click: string | null }[][] = [];
  for (const { key } of parts!.slice().sort((a, b) => a.side - b.side)) {
    vi.mocked(cutFrom).mockClear();
    const { items } = await api.plan(key, PLATE, 16), [mesh, whole] = vi.mocked(cutFrom).mock.calls[0] as unknown as [Cut, WholeFigure], colours = new Uint8Array(3 * mesh.source.length);
    // Told from the whole figure, whether anything looked it over before the cut or not.
    expect(whole.front[1]).toBeLessThan(-0.9);
    mesh.source.forEach((s, t) => { const f = Math.max(s, likeOf(s)); if (f >= 0) colours.set(paint[f]!, 3 * t); });
    const job = new PickJob(mesh, colours, whole), names = job.names().map((q) => q.name), objects = items.flatMap((i) => (i.object ? [i.object] : [])), same = job.namesOf(objects);
    expect(names.length).toBeGreaterThan(0);
    out.push(items.filter((i) => i.object).map((i, k) => ({ name: i.name, click: same[k]! })));
  }
  return out;
}
it('what is sure keeps its name on both parts', async () => {
  const [low, high] = await cutAt('figure', 0.6, false);
  expect(low!.map((q) => q.name)).toEqual(expect.arrayContaining(['Left arm', 'Right arm', 'Left leg', 'Right leg', 'Tail', 'Belly']));
  expect(high!.map((q) => q.name)).toEqual(expect.arrayContaining(['Left eye', 'Right eye', 'Mouth']));
}, 300_000);
it.each([['figure', 0.3], ['figure', 0.6], ['doll', 0.5], ['doll', 0.7]] as const)('%s cut at %s of its height: one name for one thing', async (file, share) => {
  for (const [i, list] of (await cutAt(file, share, file === 'doll')).entries()) {
    // What is left of a leg on the upper part is no leg, and the lower part has no head.
    expect(list.filter((q) => (i ? / (leg|foot|claw)$/ : /^(Head|Face|Hair|Mouth)$| eye$/).test(q.name))).toEqual([]);
    expect(new Set(list.map((q) => q.name)).size).toBe(list.length);
    for (const { name, click } of list) if (click) expect(name).toBe(click);
  }
}, 300_000);
