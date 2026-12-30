/** Phase 2: importing artwork as an exact extruded outline. */
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { openStudio } from './cookiePages';

const fixture = (n: string) => fileURLToPath(new URL(`../../../fixtures/artwork/${n}`, import.meta.url));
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

test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

type W = { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { kind: string; height: number; regions: unknown[]; source: { fileName: string } }> } }; kernel: { whenIdle: () => Promise<void> }; useApp: { getState: () => { results: Map<string, { bounds?: { min: number[]; max: number[] }; volume?: number; error?: string }> } } } };

async function measured(page: Page) {
  return page.evaluate(async () => {
    const w = window as unknown as W;
    await w.__charmStudio.kernel.whenIdle();
    const id = w.__charmStudio.docStore.project.rootIds.at(-1)!;
    const n = w.__charmStudio.docStore.project.nodes[id]!;
    const r = w.__charmStudio.useApp.getState().results.get(id)!;
    return { kind: n.kind, height: n.height, regions: n.regions.length, file: n.source.fileName, bounds: r.bounds!, volume: r.volume!, error: r.error };
  });
}

async function open(page: Page, file: string) {
  await openStudio(page);
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fixture(file));
  await expect(page.getByTestId('import-summary')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 60_000 });
}

test('SVG artwork imports at 65 mm, shows problems and alternatives, and becomes an exact solid', async ({ page }) => {
  await open(page, 'goat.svg');
  await expect(page.getByTestId('import-summary')).toContainText('Stamp footprint 65.00 mm');
  await page.getByTestId('import-basis').selectOption('bore');
  await page.getByTestId('import-longest').fill('80');
  await page.getByTestId('import-longest').press('Enter');
  await expect(page.getByTestId('import-summary')).toContainText('Cutter inside 80.00 mm', { timeout: 60_000 });
  await page.getByTestId('import-create').selectOption('outline');
  await page.getByTestId('import-longest').fill('65');
  await page.getByTestId('import-longest').press('Enter');
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 60_000 });
  // The footprint is 65 mm; the goat's dark lines end up to half a source pixel (0.025 mm) inside it on
  // each side, so the line art is 64.96 mm. At the default 0.5 mm minimum its outer size does not grow.
  await page.getByText('More options').click(); // "Use" and the printability fields are under More options since 1.1.1
  await expect(page.getByTestId('import-min-width')).toHaveValue('0.5');
  // Since W-64 the outer line and the footprint are one edge, so the lines reach the full 65 mm (they ended 0.02 mm inside it).
  await expect(page.getByTestId('import-summary')).toContainText('60.0704 × 65 mm');
  // A 1 mm minimum (adjustable) makes the strokes thin, and thickening runs.
  const minW = page.getByTestId('import-min-width');
  await minW.click();
  await minW.fill('1');
  await minW.press('Enter');
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 60_000 });
  await expect(page.getByTestId('import-issues')).toBeVisible();
  // The summary shows what will be added: thickening grew the outer edge past 65 mm, and says so.
  await expect(page.getByTestId('import-summary')).toContainText(/× 65\.\d*[1-9]\d* mm/);
  await expect(page.getByTestId('import-issues')).toContainText('drawn at 60.07 × 65 mm');
  // The silhouette is not thickened: exactly 65 mm, and no line-width warnings.
  await page.getByTestId('import-use').selectOption('silhouette');
  await expect(page.getByTestId('import-summary')).toContainText('× 65 mm');
  await expect(page.getByTestId('import-issues')).not.toContainText('thinner');
  await page.getByTestId('import-use').selectOption('detail');
  await page.screenshot({ path: 'test-results/import-svg.png' });
  await page.getByTestId('import-add').click();
  const m = await measured(page);
  expect(m.kind).toBe('profile');
  expect(m.error).toBeUndefined();
  expect(m.file).toBe('goat.svg');
  const w = m.bounds.max[0] - m.bounds.min[0], d = m.bounds.max[1] - m.bounds.min[1];
  // Thickening may add up to the minimum width at the extremes; the artwork itself is 65 mm.
  expect(Math.max(w, d)).toBeGreaterThan(64.99);
  expect(Math.max(w, d)).toBeLessThan(66.1);
  expect(m.bounds.max[2] - m.bounds.min[2]).toBeCloseTo(3, 6);
  expect(m.volume).toBeGreaterThan(0);
});

test('shape preview distinguishes the finished footprint and requested bore', async ({ page }) => {
  await openStudio(page);
  await page.getByTestId('studio-shape').click();
  await page.getByTestId('studio-shape-star').click();
  const summary = page.getByTestId('studio-summary');
  await expect(summary).toContainText('65.00 mm');
  await expect(summary).toContainText('65.71 mm');
  await page.getByTestId('studio-basis').selectOption('bore');
  await page.getByTestId('studio-size').fill('80');
  await expect(summary).toContainText('79.29 mm');
  await expect(summary).toContainText('80.00 mm');
  await expect(page.getByTestId('studio-create')).toBeEnabled();
});

test('PNG artwork with non-default size and extrusion', async ({ page }) => {
  await openStudio(page);
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fixture('goat.png'));
  await expect(page.getByTestId('import-summary')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('import-create').selectOption('outline');
  for (const [id, v] of [['import-longest', '48.5'], ['import-extrude', '2.25']] as const) {
    const f = page.getByTestId(id);
    await f.click();
    await f.fill(v);
    await f.press('Enter');
  }
  await expect(page.getByTestId('import-summary')).toContainText(' 48.', { timeout: 60_000 });
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 60_000 });
  await page.screenshot({ path: 'test-results/import-png.png' });
  await page.getByTestId('import-add').click();
  const m = await measured(page);
  expect(m.kind).toBe('profile');
  expect(m.error).toBeUndefined();
  expect(m.bounds.max[2] - m.bounds.min[2]).toBeCloseTo(2.25, 6);
  const w = m.bounds.max[0] - m.bounds.min[0], d = m.bounds.max[1] - m.bounds.min[1];
  // The footprint is sized to exactly 48.5 mm; the ink outline is traced at the ink threshold and
  // can lie up to half a pixel inside it on each side (the goat is at most 1310 px tall, so one pixel is
  // 0.037 mm here). Measured 48.468 mm with the 0.5 mm default
  // minimum (no thickening; thickening used to grow it past 48.5).
  expect(Math.max(w, d)).toBeGreaterThan(48.5 - 48.5 / 1310);
  expect(Math.max(w, d)).toBeLessThan(49.6);
  // The outline is editable afterwards: height field and undo.
  const h = page.getByTestId('profile-height');
  await h.click();
  await h.fill('4');
  await h.press('Enter');
  expect((await measured(page)).bounds.max[2]).toBeCloseTo(4, 6);
  await page.getByTestId('undo').click();
  expect((await measured(page)).height).toBe(2.25);
});

test('a file that is not an image is refused with a readable message', async ({ page }) => {
  await openStudio(page);
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a png') });
  await expect(page.getByRole('alert')).toContainText('could not be read as an image');
  await expect(page.getByTestId('import-add')).toBeDisabled();
});

// Area edits after detection (owner request, 2026-12-11): remove or add areas of a traced PNG.
test('PNG area edits: drag to remove an area, undo, click to fill a hole, then add the result', async ({ page }) => {
  await open(page, 'goat.png');
  const summary = page.getByTestId('import-summary');
  const regionsOf = async () => Number((await summary.textContent())!.match(/(\d+) regions?/)![1]);
  const before = await regionsOf();
  await expect(page.getByTestId('import-edit')).toBeVisible();
  await expect(page.getByTestId('import-edit-undo')).toBeDisabled();
  // Remove: drag a box over the left half of the outline.
  await page.getByTestId('import-tool-remove').click();
  await expect(page.getByTestId('import-tool-remove')).toHaveAttribute('aria-pressed', 'true');
  const canvas = page.getByTestId('import-after');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + 2);
  await page.mouse.down();
  for (const [fx, fy] of [[0.5, 0.02], [0.5, 0.98], [0.02, 0.98], [0.02, 0.03]]) await page.mouse.move(box.x + box.width * fx!, box.y + box.height * fy!, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId('import-edit-count')).toHaveText('1 removed · 0 added');
  await expect.poll(regionsOf, { timeout: 60_000 }).toBeLessThan(before);
  await expect(summary).not.toContainText('updating', { timeout: 60_000 });
  const cut = await summary.textContent();
  // Undo (Ctrl+Z works too) brings it back.
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('import-edit-undo')).toBeDisabled();
  await expect(summary).not.toContainText('updating', { timeout: 60_000 });
  await expect.poll(regionsOf).toBe(before);
  // The plain trace shows first while thickening runs: wait for the finished result.
  await expect(summary).not.toContainText('updating', { timeout: 60_000 });
  expect(await summary.textContent()).not.toBe(cut);
  // A click where nothing can be picked gives a hint and adds no edit.
  await page.getByTestId('import-tool-add').click();
  await page.mouse.click(box.x + 4, box.y + 4);
  await expect(page.getByTestId('import-edit-hint')).toContainText('Click inside a hole');
  await expect(page.getByTestId('import-edit-undo')).toBeDisabled();
  // Escape puts the tool down first, without closing the dialog.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('import-tool-add')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('import-edit')).toBeVisible();
  // Remove the left half again and add the cookie set: the stamp uses the edited outline.
  await page.getByTestId('import-tool-remove').click();
  await page.mouse.move(box.x + 2, box.y + 2);
  await page.mouse.down();
  for (const [fx, fy] of [[0.5, 0.02], [0.5, 0.98], [0.02, 0.98]]) await page.mouse.move(box.x + box.width * fx!, box.y + box.height * fy!, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId('import-edit-count')).toHaveText('1 removed · 0 added');
  await expect.poll(regionsOf, { timeout: 60_000 }).toBeLessThan(before);
  await expect(summary).not.toContainText('updating', { timeout: 60_000 });
  const edited = await regionsOf();
  await page.getByTestId('import-add').click();
  const stampRegions = await page.evaluate(async () => {
    const w = window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { kind: string; artwork?: { detail: unknown[] } }> } }; kernel: { whenIdle: () => Promise<void> } } };
    await w.__charmStudio.kernel.whenIdle();
    return Object.values(w.__charmStudio.docStore.project.nodes).find((n) => n.kind === 'stamp')!.artwork!.detail.length;
  });
  expect(stampRegions).toBe(edited);
});

test('replacing an in-flight PNG with SVG cancels the old load', async ({ page }) => {
  let releasePng!: () => void;
  const pngGate = new Promise<void>((resolve) => { releasePng = resolve; });
  let readingPng = false;
  await page.exposeFunction('pausePngRead', () => {
    readingPng = true;
    return pngGate;
  });
  await page.evaluate(() => {
    const pausePng = async (file: unknown) => {
      if (file instanceof File && file.name === 'goat.png') {
        await (window as Window & { pausePngRead: () => Promise<void> }).pausePngRead();
      }
    };
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      await pausePng(this);
      return read.call(this);
    };
    // Browsers without worker-side image decoding use the page decoder.
    window.createImageBitmap = new Proxy(window.createImageBitmap, {
      async apply(decode, receiver, args) {
        await pausePng(args[0]);
        return Reflect.apply(decode, receiver, args);
      },
    });
  });

  await openStudio(page);
  await page.getByTestId('studio-picture').click();
  const picker = page.getByTestId('import-file');
  try {
    await picker.setInputFiles(fixture('goat.png'));
    await expect.poll(() => readingPng).toBe(true);
    const pngWorker = page.workers().find((worker) => new URL(worker.url()).pathname.endsWith('/contours/worker.ts'));
    expect(pngWorker, 'the first artwork worker').toBeDefined();
    await picker.setInputFiles(fixture('goat.svg'));
    await expect.poll(() => page.workers().includes(pngWorker!), { message: 'the superseded worker is terminated' }).toBe(false);
  } finally {
    releasePng();
  }

  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  await expect(page.getByTestId('import-edit')).toBeHidden();
  await page.getByTestId('import-create').selectOption('outline');
  const height = page.getByTestId('import-extrude');
  await height.fill('2.25');
  await height.press('Enter');
  await page.getByTestId('import-add').click();
  const result = await measured(page);
  expect(result.error).toBeUndefined();
  expect(result.file).toBe('goat.svg');
  expect(result.bounds.max[2] - result.bounds.min[2]).toBeCloseTo(2.25, 6);
});

const artworkWorkers = (page: Page) => page.workers().filter((w) => new URL(w.url()).pathname.endsWith('/contours/worker.ts'));
/** The dialog with a picture that takes some seconds, while its lines are made wider. */
async function longImport(page: Page) {
  await openStudio(page);
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fixture('jumpsuit-decoded.png'));
  await expect(page.getByTestId('import-summary')).toContainText('updating: making thin lines wider', { timeout: 60_000 });
}

test('a long import says what it is doing, the page stays usable, and another size stops what is no longer wanted', async ({ page }) => {
  await page.evaluate(() => {
    const w = window as unknown as { said: string[]; stood: number[] };
    w.said = [];
    w.stood = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) w.stood.push(e.duration); }).observe({ entryTypes: ['longtask'] });
    new MutationObserver(() => {
      const t = /updating: (.*)…/.exec(document.querySelector('[data-testid="import-summary"]')?.textContent ?? '')?.[1];
      if (t && w.said.at(-1) !== t) w.said.push(t);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await longImport(page);
  const [first] = artworkWorkers(page);
  expect(first, 'the artwork worker').toBeDefined();
  await page.getByTestId('import-longest').fill('50');
  await page.getByTestId('import-longest').press('Enter');
  // It is told to stop at once; Chrome itself takes two seconds to end one that is busy, and longer on a slow computer.
  await expect.poll(() => page.workers().includes(first!), { message: 'the worker of the first size has ended', timeout: 10_000 }).toBe(false);
  await expect(page.getByTestId('import-summary')).toContainText('Stamp footprint 50.00 mm', { timeout: 90_000 });
  const { said, stood } = await page.evaluate(() => { const w = window as unknown as { said: string[]; stood: number[] }; return { said: w.said, stood: w.stood }; });
  // In this order, each in words that say what happens.
  const steps = ['making thin lines wider', 'keeping lines apart', 'smoothing the edges', 'working out the size', 'fitting the size'];
  expect(said.filter((t, i) => steps.includes(t) && i > said.lastIndexOf('finding the outline'))).toEqual(steps);
  // Nothing heavy runs on the page itself.
  expect(Math.max(0, ...stood)).toBeLessThan(500);
});

test('Cancel during a long import closes it at once and stops all its work', async ({ page }) => {
  await longImport(page);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByTestId('import-summary')).toBeHidden({ timeout: 1000 });
  await expect.poll(() => artworkWorkers(page).length, { message: 'no artwork worker goes on', timeout: 3000 }).toBe(0);
  expect(await page.evaluate(() => Object.keys((window as unknown as W).__charmStudio.docStore.project.nodes).length)).toBe(0);
  // And the next one works.
  await open(page, 'goat.svg');
  await expect(page.getByTestId('import-summary')).toContainText('Stamp footprint 65.00 mm');
});

test('parts that cannot be printed can be left out, and the set still builds', async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await open(page, 'jumpsuit.jpg');
  const summary = page.getByTestId('import-summary');
  // At the usual size every line gets its thickness; this small there is no room for that.
  await expect(page.getByTestId('import-issues')).not.toContainText('could not be thickened');
  await page.getByTestId('import-longest').fill('40');
  await page.getByTestId('import-longest').press('Enter');
  await expect(summary).toContainText('Stamp footprint 40.00 mm', { timeout: 120_000 });
  await expect(page.getByTestId('import-issues')).toContainText('could not be thickened');
  await expect(page.getByTestId('import-remove-thin')).not.toBeChecked();
  await page.getByTestId('import-alt-remove-thin').click();
  await expect(page.getByTestId('import-remove-thin')).toBeChecked();
  await expect(summary).toContainText('updating');
  await expect(summary).not.toContainText('updating', { timeout: 120_000 });
  await expect(page.getByTestId('import-issues')).toContainText('Left out');
  await expect(page.getByTestId('import-issues')).not.toContainText('could not be thickened');
  await expect(summary).toContainText('Stamp footprint 40.00 mm');
  // Unticking (under More options) brings them back.
  await page.getByText('More options').click();
  await page.getByTestId('import-remove-thin').uncheck();
  await expect(summary).not.toContainText('updating', { timeout: 120_000 });
  await expect(page.getByTestId('import-issues')).toContainText('could not be thickened');
  await page.getByTestId('import-remove-thin').check();
  await expect(summary).not.toContainText('updating', { timeout: 120_000 });
  await page.getByTestId('import-add').click();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => {
    const w = window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { kind: string }> } }; useApp: { getState: () => { results: Map<string, { error?: string }> } } } };
    const p = w.__charmStudio.docStore.project;
    const st = w.__charmStudio.useApp.getState();
    return p.rootIds.map((id) => `${p.nodes[id]!.kind}:${st.results.has(id) ? (st.results.get(id)!.error ? 'error' : 'ok') : 'pending'}`).join(',');
  }), { timeout: 120_000 }).toBe('stamp:ok,cutter:ok');
});

/** The page of a picture with nothing chosen yet; what appears on it is written down with its time. */
async function watched(page: Page) {
  await openStudio(page);
  await page.getByTestId('studio-picture').click();
  await page.evaluate(() => {
    const w = window as unknown as { seen: Record<string, number> };
    w.seen = {};
    const see = (k: string, there: unknown) => { if (there) w.seen[k] ??= performance.now(); };
    new MutationObserver(() => {
      const button = document.querySelector('[data-testid="import-add"]');
      see('outline', document.querySelector('[data-testid="import-outline"] path[d]'));
      see('lines', document.querySelector('[data-testid="import-after"]'));
      see('ready', button && button.getAttribute('aria-disabled') !== 'true' && w.seen.lines && !document.querySelector('[data-testid="import-summary"]')?.textContent?.includes('updating'));
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  });
}

test('a picture is a cutter in under 15 seconds: the outline first, then the lines, then the set in 3D', async ({ page }) => {
  let took = Infinity;
  // The best of two: a slow moment of the test computer is not the program. It takes about half of the limit on four cores without a graphics card.
  for (let i = 0; i < 2 && took > 15_000; i++) {
    if (i) { await page.reload(); await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 }); }
    await watched(page);
    const start = await page.evaluate(() => performance.now());
    await page.getByTestId('import-file').setInputFiles(fixture('jumpsuit.jpg'));
    await page.waitForFunction(() => (window as unknown as { seen: Record<string, number> }).seen.ready, undefined, { timeout: 60_000 });
    await page.getByTestId('import-add').click();
    await page.waitForFunction(() => {
      const cs = (window as unknown as { __charmStudio: { docStore: { project: unknown }; useApp: { getState: () => { resultsProject: unknown; results: Map<string, unknown> } } } }).__charmStudio, s = cs.useApp.getState();
      return s.resultsProject === cs.docStore.project && s.results.size >= 2;
    });
    const { seen, end } = await page.evaluate(async () => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { seen: (window as unknown as { seen: Record<string, number> }).seen, end: performance.now() };
    });
    took = end - start;
    console.log(`PICTURE TO SET outline ${Math.round(seen.outline! - start)} lines ${Math.round(seen.lines! - start)} ready ${Math.round(seen.ready! - start)} shown ${Math.round(took)} ms`);
    expect(seen.outline!).toBeLessThan(seen.lines!);
    expect(seen.lines!).toBeLessThan(seen.ready!);
  }
  expect(took).toBeLessThan(15_000);
});

for (const [when, sign] of [['while only the outline is there', 'import-outline'], ['while the lines are worked on', 'import-after']] as const) {
  test(`Cancel answers at once ${when}`, async ({ page }) => {
    await watched(page);
    // Pressed from inside the page, in the moment it appears: the test itself would come too late.
    const wait = page.evaluate((id) => new Promise<number>((done) => {
      const look = new MutationObserver(() => {
        if (!document.querySelector(`[data-testid="${id}"]`)) return;
        look.disconnect();
        const start = performance.now();
        [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Cancel')!.click();
        const gone = () => (document.querySelector(`[data-testid="${id}"]`) ? requestAnimationFrame(gone) : done(performance.now() - start));
        requestAnimationFrame(gone);
      });
      look.observe(document.body, { subtree: true, childList: true });
    }), sign);
    await page.getByTestId('import-file').setInputFiles(fixture('jumpsuit.jpg'));
    expect(await wait).toBeLessThan(500);
    await expect.poll(() => artworkWorkers(page).length, { message: 'no artwork worker goes on', timeout: 10_000 }).toBe(0);
    expect(await page.evaluate(() => Object.keys((window as unknown as W).__charmStudio.docStore.project.nodes).length)).toBe(0);
  });
}

test('the set is built while the picture is looked at, and is no part of the design before the button is pressed', async ({ page }) => {
  await open(page, 'goat.png');
  const now = () => page.evaluate(async () => {
    const cs = (window as unknown as { __charmStudio: { docStore: { project: { nodes: object } }; kernel: { stats: () => Promise<{ shapes: number }> }; useApp: { getState: () => { lastEvalMs: number; results: Map<string, unknown>; resultsProject: unknown } } } }).__charmStudio;
    const { lastEvalMs, results, resultsProject } = cs.useApp.getState();
    return { nodes: Object.keys(cs.docStore.project.nodes).length, built: (await cs.kernel.stats()).shapes, shown: resultsProject === cs.docStore.project ? results.size : -1, lastEvalMs };
  });
  await expect.poll(async () => (await now()).built, { timeout: 60_000 }).toBeGreaterThanOrEqual(2);
  const before = await now();
  expect(before).toMatchObject({ nodes: 0, shown: 0 });
  await page.getByTestId('import-add').click();
  await expect.poll(async () => (await now()).shown, { timeout: 60_000 }).toBeGreaterThanOrEqual(2);
  const after = await now();
  expect(after.built).toBe(before.built);
  expect(after.nodes).toBe(before.built);
  // Building it takes seconds; finding it does not.
  expect(after.lastEvalMs).toBeLessThan(500);
});
