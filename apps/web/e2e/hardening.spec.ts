/** Phase 10: memory stays bounded under repeated work, and the app recovers from failures. */
import { expect, test, type Page } from '@playwright/test';
const openAdd = async (p: import('@playwright/test').Page) => { if (!(await p.getByTestId('add-panel').isVisible())) await p.getByTestId('add-panel-open').click(); };

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

type W = {
  __charmStudio: {
    docStore: { project: { rootIds: string[] } };
    commands: Record<string, (...a: unknown[]) => unknown>;
    kernel: { whenIdle: () => Promise<boolean>; stats: () => Promise<{ shapes: number; meshes: number; wasmHeapBytes: number }>; crashForTest: () => Promise<void>; stallForTest: (stallMs: number, hangMs: number) => Promise<void> };
    actions: { setRenderMode: (m: string) => void; fitAll: () => void };
    useApp: { getState: () => { results: Map<string, { volume?: number | null; error?: string }> } };
    viewport: { renderer: { info: { memory: { geometries: number; textures: number }; programs: unknown[] | null } } };
  };
};

/** One round of typical work: 20 distinct parts, every render mode, then delete everything. */
async function churn(page: Page, round: number) {
  return page.evaluate(async (round) => {
    const w = (window as unknown as W).__charmStudio;
    const kinds = ['box', 'cylinder', 'sphere', 'torus', 'cone'];
    for (let i = 0; i < 20; i++) {
      w.commands.addPrimitive!(w.docStore, kinds[i % 5], { offset: [(i % 5) * 30 - 60, Math.floor(i / 5) * 30 - 45, 0] });
    }
    // Change every part's size so each round builds new geometry.
    for (const id of w.docStore.project.rootIds) {
      const n = (w.docStore.project as unknown as { nodes: Record<string, { params: Record<string, number> }> }).nodes[id]!;
      const p = { ...n.params };
      const j = w.docStore.project.rootIds.indexOf(id);
      for (const k of Object.keys(p)) if (typeof p[k] === 'number' && p[k]! > 2) p[k] = p[k]! + round * 0.37 + j * 0.11;
      w.commands.setParams!(w.docStore, id, p);
    }
    await w.kernel.whenIdle();
    for (const m of ['performance', 'photoreal', 'quality']) {
      w.actions.setRenderMode(m);
      await w.kernel.whenIdle();
      (w.viewport as unknown as { takePicture: () => void }).takePicture();
      await new Promise((r) => setTimeout(r, 150));
    }
    w.commands.delete!(w.docStore, [...w.docStore.project.rootIds]);
    await w.kernel.whenIdle();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const info = w.viewport.renderer.info;
    return { geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length ?? 0, kernel: await w.kernel.stats() };
  }, round);
}

test('memory stays bounded over repeated modelling rounds', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
  const heap = async () => {
    if (!cdp) return 0;
    await cdp.send('HeapProfiler.collectGarbage');
    return ((await cdp.send('Runtime.getHeapUsage')) as { usedSize: number }).usedSize;
  };
  const baseline = await page.evaluate(() => {
    const m = (window as unknown as W).__charmStudio.viewport.renderer.info.memory;
    return { geometries: m.geometries, textures: m.textures };
  });
  const rounds: Awaited<ReturnType<typeof churn>>[] = [];
  const heaps: number[] = [];
  for (let r = 1; r <= 6; r++) {
    rounds.push(await churn(page, r));
    heaps.push(await heap());
  }
  console.log('MEMORY ' + JSON.stringify({ baseline, rounds, heapMB: heaps.map((h) => +(h / 1e6).toFixed(1)) }));
  for (const r of rounds) {
    // Every GPU buffer of the deleted parts is released: what remains is the plate, grid and the
    // photorealistic ground and screen quad (created once), the same after every round.
    expect(r.geometries).toBe(rounds[0]!.geometries);
    expect(r.geometries).toBeLessThanOrEqual(baseline.geometries + 2);
    // Environment, shadow maps and render targets are created once; the browser may also release some.
    // One of them can first appear in the second round (seen locally and in CI on 2026-12-18:
    // 9, then 10 every round after), so the second round is the reference, as for shader programs.
    expect(r.textures).toBeLessThanOrEqual(Math.max(rounds[0]!.textures, rounds[1]!.textures));
    // Kernel caches are bounded.
    expect(r.kernel.shapes).toBeLessThanOrEqual(400);
    expect(r.kernel.meshes).toBeLessThanOrEqual(400);
  }
  // Shader programs do not pile up, and the WebAssembly heap levels off.
  expect(rounds[5]!.programs).toBe(rounds[1]!.programs);
  expect(rounds[5]!.textures).toBe(rounds[1]!.textures);
  expect(rounds[0]!.kernel.wasmHeapBytes).toBeGreaterThan(0);
  expect(rounds[5]!.kernel.wasmHeapBytes - rounds[2]!.kernel.wasmHeapBytes).toBeLessThanOrEqual(64 * 2 ** 20);
  if (cdp) expect(heaps[5]! - heaps[1]!).toBeLessThan(15e6);
  expect(errors).toEqual([]);
});

test('a kernel crash restarts it and rebuilds the design without losing anything', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
  await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.crashForTest());
  await expect(page.getByText('The app had to restart the part that builds your shapes')).toBeVisible();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  // Editing still works, and results come from the new worker.
  await openAdd(page);
  await page.getByTestId('add-cylinder').press('Enter');
  const r = await page.evaluate(async () => {
    const w = (window as unknown as W).__charmStudio;
    const ok = await w.kernel.whenIdle();
    const vols = w.docStore.project.rootIds.map((id) => w.useApp.getState().results.get(id)?.volume ?? null);
    return { ok, vols };
  });
  expect(r.ok).toBe(true);
  expect(r.vols[0]).toBeCloseTo(8000, 6);
  expect(r.vols[1]).toBeCloseTo(Math.PI * 100 * 20, 3);
  // The worker's uncaught error is the only console error.
  expect(errors.filter((e) => !e.includes('Simulated kernel crash'))).toEqual([]);
});

test('broken and future project files are refused without touching the open design', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
  const files = [
    { name: 'broken.wcad', body: '{"format":"web-cad-project", "schemaVersion": 7, "project": {', message: /./ },
    { name: 'future.wcad', body: JSON.stringify({ format: 'web-cad-project', schemaVersion: 999, project: {} }), message: /newer/i },
    { name: 'other.wcad', body: JSON.stringify({ hello: 'world' }), message: /./ },
  ];
  for (const f of files) {
    await page.getByTestId('open-input').setInputFiles({ name: f.name, mimeType: 'application/json', buffer: Buffer.from(f.body) });
    await expect(page.locator('.toast-error').last()).toContainText(f.message);
    expect(await page.evaluate(() => (window as unknown as W).__charmStudio.docStore.project.rootIds.length)).toBe(1);
  }
  expect(errors).toEqual([]);
});

test('a corrupt autosave never blocks startup', async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open('web-cad');
      r.onsuccess = () => {
        const tx = r.result.transaction('autosave', 'readwrite');
        tx.objectStore('autosave').put({ key: 'n_corrupt', savedAt: new Date().toISOString(), projectId: 'x', name: 'Broken', data: '{not json', clean: false });
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
      };
    });
  });
  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await expect(page.getByTestId('recover')).toHaveCount(0);
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  expect(await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle())).toBe(true);
  expect(errors).toEqual([]);
});

test('a design that keeps timing out shows how to continue, and undo recovers without a reload (regression)', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
  // Every evaluation now takes 4 s against a 1.5 s deadline: the next edit times out twice.
  await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.stallForTest(4000, 1500));
  await openAdd(page);
  await page.getByTestId('add-cylinder').press('Enter');
  await expect(page.getByTestId('kernel-status')).toContainText('Undo the last change to continue', { timeout: 60_000 });
  // The slow design is undone: the kernel restarts on its own and the box is computed again.
  await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.stallForTest(0, 60000));
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    const w = (window as unknown as W).__charmStudio;
    const ok = await w.kernel.whenIdle();
    return { ok, n: w.docStore.project.rootIds.length, vol: w.useApp.getState().results.get(w.docStore.project.rootIds[0]!)?.volume ?? null };
  });
  expect(r).toEqual({ ok: true, n: 1, vol: expect.closeTo(8000, 6) });
  // Errors logged while timing out are expected here.
  errors.length = 0;
});

test('an undo made while a timed-out design is being retried is evaluated, not lost (review 2026-12-11)', async ({ page }) => {
  type K = { timedOutGeneration: number; running: boolean; pending: unknown; status: string; stallMs: number };
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
  await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.stallForTest(4000, 1500));
  await openAdd(page);
  await page.getByTestId('add-cylinder').press('Enter');
  // Wait until the first deadline has passed and the retry of the slow design is running.
  await page.waitForFunction(() => {
    const k = (window as unknown as W).__charmStudio.kernel as unknown as K;
    return k.timedOutGeneration >= 0 && k.running && k.pending === null && k.status === 'busy';
  }, undefined, { timeout: 30_000 });
  // The next worker is not slowed down; the undo arrives while the retry is still blocked.
  await page.evaluate(() => {
    ((window as unknown as W).__charmStudio.kernel as unknown as K).stallMs = 0;
  });
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    const w = (window as unknown as W).__charmStudio;
    const ok = await w.kernel.whenIdle();
    return { ok, n: w.docStore.project.rootIds.length, vol: w.useApp.getState().results.get(w.docStore.project.rootIds[0]!)?.volume ?? null };
  });
  expect(r).toEqual({ ok: true, n: 1, vol: expect.closeTo(8000, 6) });
  await expect(page.getByTestId('kernel-status')).not.toContainText('Undo the last change');
  errors.length = 0;
});

// Regression (review round 2, 2026-12-11): a worker that crashed while a timeout restart was
// initialising left the evaluation loop waiting for it forever; nothing was evaluated again.
test('a crash while the kernel restarts after a timeout does not stall evaluation', async ({ page }) => {
  type K = { stallMs: number; crashNextInitForTest: () => void };
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
  await page.evaluate(async () => {
    const k = (window as unknown as W).__charmStudio.kernel;
    await k.stallForTest(4000, 1500);
    // Only the current worker is slow; the worker started at the timeout crashes while it loads.
    (k as unknown as K).stallMs = 0;
    (k as unknown as K).crashNextInitForTest();
  });
  await openAdd(page);
  await page.getByTestId('add-cylinder').press('Enter');
  const r = await page.evaluate(async () => {
    const w = (window as unknown as W).__charmStudio;
    const ok = await Promise.race([w.kernel.whenIdle(), new Promise<string>((res) => setTimeout(() => res('stalled'), 30_000))]);
    return { ok, n: w.docStore.project.rootIds.length, results: w.useApp.getState().results.size };
  });
  expect(r).toEqual({ ok: true, n: 2, results: 2 });
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready');
  errors.length = 0;
});
