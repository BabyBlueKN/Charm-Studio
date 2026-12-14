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
  useApp: { getState: () => { resultsProject: unknown; results: Map<string, { error?: string }> } };
}

test('2D artwork view on the goat: drag frame time and 3D follow time', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  const goat = fileURLToPath(new URL('../../../fixtures/artwork/goat.png', import.meta.url));
  await page.getByTestId('import-artwork').click();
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
      if (st.resultsProject === cs.docStore.project) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    const stamp = Object.values(cs.docStore.project.nodes).find((n) => n.kind === 'stamp');
    return { ms: performance.now() - t0, pieces: stamp?.artwork?.design?.entities.length ?? 0 };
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
  await page.mouse.up();
  // The move must have changed the document; then time the exact rebuild.
  expect(await page.evaluate((before) => (window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project !== before, projectBefore)).toBe(true);
  const follow = await settled();

  const sorted = [...frames].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!, worst = sorted[sorted.length - 1]!;
  console.log(`WORKSPACE PERF goat: ${made.pieces} pieces; drag frames ${frames.length}, median ${median.toFixed(1)} ms, worst ${worst.toFixed(1)} ms; exact stamp follows a move in ${(follow.ms / 1000).toFixed(2)} s`);
  expect(made.pieces).toBeGreaterThan(0);
  expect(frames.length).toBeGreaterThan(5);
});
