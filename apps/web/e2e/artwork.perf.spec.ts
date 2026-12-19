/**
 * Workspace benchmark (PERF=1): how fast the 2D artwork view responds on the owner's goat, and how
 * long the exact 3D stamp takes to follow one edit. Prints numbers; asserts only that it worked.
 */
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

test.skip(!process.env.PERF, 'set PERF=1 to run the benchmark');

interface Hook {
  docStore: { project: { nodes: Record<string, { kind: string; artwork?: { design?: { entities: unknown[] } } }> } };
  kernel: { whenIdle: () => Promise<unknown> };
  useApp: { getState: () => { resultsProject: unknown; results: Map<string, { error?: string; bounds?: unknown; volume?: number }> } };
}

// Exact kernel results at d4404cf6, in mm³ and mm. Run alone with --repeat-each=3.
for (const [file, expected] of [
  ['jumpsuit.jpg', [
    ['stamp', 10824.552896897872, { min: [-22.1519, -32.435, 0], max: [22.3029, 32.5699, 7] }],
    ['cutter', 8016.521006563807, { min: [36.522347158, -38.7889, 0], max: [93.687147158, 38.9249, 17] }],
  ]],
  ['goat.png', [
    ['stamp', 12301.754336850128, { min: [-30.2427, -32.5014, 0], max: [30.24, 32.4986, 7] }],
    ['cutter', 9402.140212749464, { min: [44.616977185, -38.8563, 0], max: [117.809377185, 38.8533, 17] }],
  ]],
] as const) {
  test(`picture import to exact 3D set, ${file}`, async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
    for (const id of ['new-menu', 'open-studio', 'studio-picture']) await page.getByTestId(id).click();
    const start = Date.now();
    await page.getByTestId('import-file').setInputFiles(fileURLToPath(new URL(`../../../fixtures/artwork/${file}`, import.meta.url)));
    await page.waitForFunction(() => {
      const summary = document.querySelector('[data-testid="import-summary"]');
      return summary && !summary.textContent?.includes('updating') && document.querySelector('[data-testid="import-add"]:enabled');
    });
    const ready = Date.now();
    await page.getByTestId('import-add').click();
    await page.waitForFunction(() => {
      const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
      const state = cs.useApp.getState();
      return state.resultsProject === cs.docStore.project && state.results.size >= 2;
    });
    const actual = await page.evaluate(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
      return Array.from(cs.useApp.getState().results, ([id, r]) => [cs.docStore.project.nodes[id]!.kind, r.volume, r.bounds]);
    });
    console.log(`PICTURE PERF ${file} ready ${ready - start} ms, visible ${Date.now() - start} ms`);
    expect(actual).toEqual(expected);
  });
}

test('2D artwork view on the goat: drag frame time and 3D follow time', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  const goat = fileURLToPath(new URL('../../../fixtures/artwork/goat.png', import.meta.url));
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(goat);
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 120_000 });
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('import-add').click();

  const settled = () => page.evaluate(async () => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    const t0 = performance.now();
    for (let k = 0; k < 3000; k++) {
      await cs.kernel.whenIdle();
      const st = cs.useApp.getState();
      const stamp = Object.entries(cs.docStore.project.nodes).find(([, n]) => n.kind === 'stamp');
      if (st.resultsProject === cs.docStore.project && stamp) {
        // Only a successful exact result for the current document counts.
        const r = st.results.get(stamp[0]);
        if (!r || r.error || !r.bounds) throw new Error(`stamp did not build: ${r?.error ?? 'no result'}`);
        return { ms: performance.now() - t0, pieces: stamp[1].artwork?.design?.entities.length ?? 0 };
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('the kernel did not settle');
  });
  await settled();
  await page.getByTestId('view-split').click();
  await page.getByTestId('artwork-make-pieces').click();
  await expect(page.getByTestId('artwork-piece-0')).toBeVisible({ timeout: 60_000 });
  const made = await settled();

  // Drag the first piece 60 steps and time the frames the browser paints meanwhile.
  // A point that really is on the first piece (its bounding box centre may be a hole).
  const from = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="artwork-piece-0"]')!;
    const r = el.getBoundingClientRect();
    for (let y = r.top + 1; y < r.bottom; y += 2) for (let x = r.left + 1; x < r.right; x += 2) if (document.elementFromPoint(x, y) === el) return [x, y] as [number, number];
    return null;
  });
  expect(from).not.toBeNull();
  if (!from) return;
  const projectBefore = await page.evaluateHandle(() => (window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project);
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __run: boolean };
    w.__frames = [];
    w.__run = true;
    let last = performance.now();
    const tick = (t: number) => {
      w.__frames.push(t - last);
      last = t;
      if (w.__run) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.mouse.move(...from);
  await page.mouse.down();
  for (let i = 1; i <= 60; i++) await page.mouse.move(from[0] + i, from[1] + i / 2);
  const frames = await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __run: boolean };
    w.__run = false;
    return w.__frames.slice(1);
  });
  // Timed from the release (the commit) until the exact result for the edited document is in.
  const released = Date.now();
  await page.mouse.up();
  expect(await page.evaluate((before) => (window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project !== before, projectBefore)).toBe(true);
  await settled();
  const followMs = Date.now() - released;

  const sorted = [...frames].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!, worst = sorted[sorted.length - 1]!;
  console.log(`WORKSPACE PERF goat: ${made.pieces} pieces; animation-frame intervals during the drag ${frames.length}, median ${median.toFixed(1)} ms, worst ${worst.toFixed(1)} ms; exact stamp follows a move in ${(followMs / 1000).toFixed(2)} s`);
  expect(made.pieces).toBeGreaterThan(0);
  expect(frames.length).toBeGreaterThan(5);
});
