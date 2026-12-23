/**
 * What one small edit costs (PERF=1): the time until the exact shapes are back and drawn, and the
 * work behind it, which does not depend on how busy the computer is: text sent to the kernel, parts
 * built and mesh bytes sent back. One jumpsuit set, and three sets side by side.
 */
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

test.skip(!process.env.PERF, 'set PERF=1 to run the benchmark');
test.use({ actionTimeout: 60_000, trace: 'off' });

const RUNS = 5;
interface Sample { total: number; worker: number; sentKB: number; built: number; meshes: number; meshKB: number; calls: number }
interface Node { kind: string; settings: Record<string, number>; transform: { position: number[] } }
interface Store { project: { rootIds: string[]; nodes: Record<string, Node> }; transact: (label: string, f: (d: Store['project']) => void) => void; undo: () => void; redo: () => void }
interface Studio { docStore: Store; kernel: { whenIdle: () => Promise<boolean> }; actions: { setSelection: (ids: string[]) => void }; commands: { duplicate: (s: Store, ids: string[], offset: number[]) => string[]; addPrimitive: (s: Store, kind: string) => string }; useApp: { getState: () => { results: Map<string, { error?: string }>; resultsProject: unknown } } }
type W = { __charmStudio: Studio; __work: { sent: unknown[]; replies: { results?: { mesh?: Record<string, ArrayBufferView> }[]; timings?: { totalMs: number; built: number } }[] } };

/** Notes every request to the geometry worker and every answer, to be counted after the clock stops. */
async function listen(page: Page) {
  await page.addInitScript(() => {
    const work: W['__work'] = { sent: [], replies: [] };
    (window as unknown as W).__work = work;
    const Real = window.Worker;
    window.Worker = class extends Real {
      private readonly kernel: boolean;
      constructor(url: string | URL, o?: WorkerOptions) {
        super(url, o);
        this.kernel = o?.name === 'geometry-kernel';
        if (this.kernel) this.addEventListener('message', (e) => { if ((e.data?.value as { timings?: unknown })?.timings) work.replies.push(e.data.value); });
      }
      override postMessage(m: unknown, t?: never) {
        if (this.kernel && (m as { path?: string[] })?.path?.[0] === 'evaluate') work.sent.push((m as { argumentList: unknown }).argumentList);
        super.postMessage(m, t as never);
      }
    };
  });
}

type Edit = 'move' | 'stamp height' | 'cutter height' | 'box size' | 'undo' | 'redo';
const edit = (page: Page, what: Edit, k: number): Promise<Sample> => page.evaluate(async ([what, k]) => {
  const w = window as unknown as W, cs = w.__charmStudio, s = cs.docStore;
  const first = (kind: string) => Object.keys(s.project.nodes).find((id) => s.project.nodes[id]!.kind === kind)!;
  w.__work.sent = [];
  w.__work.replies = [];
  const t0 = performance.now();
  if (what === 'undo') s.undo();
  else if (what === 'redo') s.redo();
  else s.transact(what, (d) => {
    if (what === 'move') d.nodes[first('stamp')]!.transform.position[0]! += 1;
    if (what === 'stamp height') d.nodes[first('stamp')]!.settings.backingMm! += 0.1;
    if (what === 'cutter height') d.nodes[first('cutter')]!.settings.heightMm! += 0.1;
    if (what === 'box size') (d.nodes[first('primitive')] as unknown as { params: Record<string, number> }).params.width = 21 + k;
  });
  await cs.kernel.whenIdle();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const total = performance.now() - t0;
  const st = cs.useApp.getState();
  if (st.resultsProject !== s.project) throw new Error('not current');
  for (const r of st.results.values()) if (r.error) throw new Error(r.error);
  const meshes = w.__work.replies.flatMap((r) => r.results ?? []).filter((r) => r.mesh);
  const bytes = meshes.reduce((n, r) => n + Object.values(r.mesh!).reduce((m, a) => m + (a?.byteLength ?? 0), 0), 0);
  const sum = (f: (r: W['__work']['replies'][number]) => number) => w.__work.replies.reduce((n, r) => n + f(r), 0);
  return { total, worker: sum((r) => r.timings!.totalMs), sentKB: JSON.stringify(w.__work.sent).length / 1024, built: sum((r) => r.timings!.built), meshes: meshes.length, meshKB: bytes / 1024, calls: w.__work.sent.length };
}, [what, k] as const);

const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1]!;

test('work and time of small edits', async ({ page }) => {
  test.setTimeout(8 * 60_000);
  await listen(page);
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/jumpsuit.jpg', import.meta.url)));
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 120_000 });
  await page.getByTestId('import-add').click();
  await page.waitForFunction(() => (window as unknown as W).__charmStudio.docStore.project.rootIds.length > 0);
  console.log('PARTS', await page.evaluate(() => Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).map((n) => n.kind).join()));
  await page.evaluate(async () => { const cs = (window as unknown as W).__charmStudio; cs.commands.addPrimitive(cs.docStore, 'box'); await cs.kernel.whenIdle(); });

  const run = async (design: string) => {
    for (const what of ['move', 'stamp height', 'undo', 'redo', 'cutter height', 'box size'] as const) {
      const got: Sample[] = [];
      for (let k = 0; k < RUNS; k++) {
        if (what === 'undo' || what === 'redo') {
          // One step back or forward over a change of the stamp's height.
          if (k === 0 && what === 'undo') await edit(page, 'stamp height', 0);
          if (what === 'undo') { got.push(await edit(page, 'undo', k)); await edit(page, 'redo', k); }
          else { await edit(page, 'undo', k); got.push(await edit(page, 'redo', k)); }
        } else got.push(await edit(page, what, k));
      }
      const m = (f: (s: Sample) => number) => Math.round(median(got.map(f)));
      console.log(`WORK | ${design} | ${what} | ${m((s) => s.total)} ms | worker ${m((s) => s.worker)} ms | sent ${m((s) => s.sentKB)} KB | built ${m((s) => s.built)} | meshes ${m((s) => s.meshes)}, ${m((s) => s.meshKB)} KB | calls ${m((s) => s.calls)}`);
    }
  };
  await run('1 set');
  await page.evaluate(async () => {
    const cs = (window as unknown as W).__charmStudio, set = cs.docStore.project.rootIds.filter((id) => cs.docStore.project.nodes[id]!.kind !== 'primitive');
    cs.commands.duplicate(cs.docStore, set, [120, 0, 0]);
    cs.commands.duplicate(cs.docStore, set, [240, 0, 0]);
    // Copies share the geometry of the first set; a size of their own makes them sets to build.
    cs.docStore.transact('own heights', (d) => {
      const stamps = d.rootIds.filter((id) => d.nodes[id]!.kind === 'stamp'), cutters = d.rootIds.filter((id) => d.nodes[id]!.kind === 'cutter');
      [stamps, cutters].forEach((ids) => ids.slice(1).forEach((id, i) => { d.nodes[id]!.settings[d.nodes[id]!.kind === 'stamp' ? 'backingMm' : 'heightMm']! += 1 + i; }));
    });
    await cs.kernel.whenIdle();
  });
  await run('3 sets');
});
