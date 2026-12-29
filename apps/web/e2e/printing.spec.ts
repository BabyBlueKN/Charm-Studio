/** Phase 5: printer setups, filaments (catalog and custom), plates and automatic arrangement. */
import { expect, test, type Page } from '@playwright/test';
import { openCard } from './open';
import { exportAs } from './places';
const unfoldPrint = async (p: import('@playwright/test').Page) => { const b = p.getByTestId('print-unfold'); if (await b.isVisible()) await b.click(); };

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message + ' @ ' + (e.stack ?? '').split('\n').slice(0, 4).join(' | ')));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

interface Printing {
  printer: { modelId: string; nozzles: { diameterMm: number }[] } | null;
  filaments: { id: string; name: string; colourName: string; productId: string | null; hex: string }[];
  plates: { name: string }[];
}

const printing = (page: Page) =>
  page.evaluate(() => (window as unknown as { __charmStudio: { docStore: { project: { printing: Printing } } } }).__charmStudio.docStore.project.printing);

/** Add n boxes of the given size and wait for exact geometry. */
async function boxes(page: Page, n: number, size: number): Promise<string[]> {
  return page.evaluate(
    async ({ n, size }) => {
      type W = { __charmStudio: { docStore: unknown; commands: { addPrimitive: (s: unknown, k: string, o: unknown) => string }; kernel: { whenIdle: () => Promise<boolean> } } };
      const w = (window as unknown as W).__charmStudio;
      const ids: string[] = [];
      for (let i = 0; i < n; i++) ids.push(w.commands.addPrimitive(w.docStore, 'box', { offset: [i * 3, 0, 0], params: { width: size, depth: size, height: 10 } }));
      await w.kernel.whenIdle();
      return ids;
    },
    { n, size },
  );
}

/** Plate index of each part, from the app's own placement check. */
async function placement(page: Page): Promise<{ plates: number[]; issues: string[] }> {
  return page.evaluate(async () => {
    type W = {
      __charmStudio: {
        docStore: { project: { rootIds: string[] } };
        kernel: { whenIdle: () => Promise<boolean> };
        useApp: { getState: () => { results: Map<string, unknown>; project: unknown; resultsProject: unknown } };
        printing: { usePrinting: { getState: () => { catalog: unknown } }; checkProject: (p: unknown, r: unknown, c: unknown) => { plateOf: Map<string, number>; placement: { code: string }[] } };
      };
    };
    const w = (window as unknown as W).__charmStudio;
    for (let k = 0; k < 100; k++) {
      await w.kernel.whenIdle();
      const s = w.useApp.getState();
      if (s.resultsProject === s.project) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    const s = w.useApp.getState();
    const c = w.printing.checkProject(s.project, s.results, w.printing.usePrinting.getState().catalog);
    return { plates: w.docStore.project.rootIds.map((id) => c.plateOf.get(id) ?? -2), issues: c.placement.map((i) => i.code) };
  });
}

test('printer setups: A1 0.2 by default, X2D 0.2 + 0.4 refused with alternatives, saved setups persist', async ({ page }) => {
  await unfoldPrint(page);
  await expect(page.getByTestId('printer-chip')).toContainText('A1 · 0.2 mm');
  await page.getByTestId('printer-chip').click();
  await expect(page.getByTestId('printer-facts')).toContainText('Bambu Lab A1 0.2 nozzle');
  await expect(page.getByTestId('printer-facts')).toContainText('0.04–0.14 mm');
  await expect(page.getByTestId('printer-apply')).toBeDisabled(); // already in use

  await page.getByTestId('printer-model').selectOption({ label: 'Bambu Lab X2D' });
  await page.getByTestId('nozzle-0-size').selectOption('0.2');
  await page.getByTestId('nozzle-1-size').selectOption('0.4');
  await expect(page.getByTestId('printer-issues')).toContainText('cannot slice Bambu Lab X2D with different nozzle sizes (Main 0.2 mm + Auxiliary 0.4 mm)');
  await expect(page.getByTestId('printer-apply')).toBeDisabled();
  await page.getByTestId('printer-alternatives').getByRole('button', { name: 'Use 0.2 mm on every nozzle' }).click();
  await expect(page.getByTestId('printer-issues')).toHaveCount(0);
  await page.getByTestId('printer-apply').click();
  await unfoldPrint(page);
  await expect(page.getByTestId('printer-chip')).toContainText('X2D · 0.2 mm');
  expect((await printing(page)).printer).toMatchObject({ modelId: 'N6', nozzles: [{ diameterMm: 0.2 }, { diameterMm: 0.2 }] });

  await page.getByLabel('Printer name').fill('X2D fine detail');
  await page.getByTestId('printer-save').click();
  await expect(page.getByTestId('saved-printer')).toHaveText(/X2D fine detail/);
  await page.reload();
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await exportAs(page, 'open-printing');
  await expect(page.getByTestId('saved-printer')).toHaveText(/X2D fine detail/);
});

test('filaments from the catalog and custom; plates, arrangement, printer change and its placement checks', async ({ page }) => {
  const ids = await boxes(page, 6, 100);
  await unfoldPrint(page);
  await page.getByTestId('filament-chip').click();
  await page.getByTestId('filament-search').fill('Bambu PLA Basic');
  await page.getByTestId('filament-details').locator('summary').click();
  await expect(page.getByTestId('filament-facts')).toContainText('2 mm³/s with Bambu Lab A1 0.2 nozzle');
  await page.getByRole('button', { name: 'Bambu PLA Basic Jade White' }).click();
  await page.getByTestId('filament-search').fill('Bambu PETG HF');
  await page.getByTestId('filament-colours').getByRole('button').first().click();
  // Custom third-party filament.
  await page.getByTestId('custom-vendor').fill('Polymaker');
  await page.getByTestId('custom-name').fill('PolyTerra PLA');
  await page.getByTestId('custom-add').click();
  await expect(page.getByTestId('filament-slot')).toHaveCount(3);
  await expect(page.getByTestId('filament-slot').nth(2)).toContainText('PolyTerra PLA');
  await expect(page.getByTestId('filament-slot').nth(2)).toContainText('(custom)');
  const pr = await printing(page);
  expect(pr.filaments.map((f) => f.productId)).toEqual(['GFA00', 'GFG02', null]);
  expect(pr.filaments[0]).toMatchObject({ colourName: 'Jade White', hex: '#FFFFFF' });
  await page.keyboard.press('Escape');

  // Assign the second filament to the first box through the inspector.
  await page.evaluate((id) => (window as unknown as { __charmStudio: { actions: { setSelection: (s: string[]) => void } } }).__charmStudio.actions.setSelection([id]), ids[0]!);
  const petg = pr.filaments[1]!;
  await openCard(page, 'Filament');
  await page.getByTestId('node-filament').selectOption(petg.id);
  expect(await page.evaluate((id) => (window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { filamentId?: string }> } } } }).__charmStudio.docStore.project.nodes[id]!.filamentId, ids[0]!)).toBe(petg.id);

  // Six 100 mm boxes: four fit on one A1 plate (2 × 2), so arrangement adds a second plate.
  await unfoldPrint(page);
  await page.getByTestId('arrange').click();
  await expect(page.getByTestId('plate-chip-1')).toBeVisible();
  let pl = await placement(page);
  expect(pl.issues).toEqual([]);
  expect(pl.plates.filter((k) => k === 0)).toHaveLength(4);
  expect(pl.plates.filter((k) => k === 1)).toHaveLength(2);

  // Removing a plate with parts on it is refused; undo restores the previous layout in one step.
  await unfoldPrint(page);
  await page.getByTestId('plate-chip-1').click();
  await page.getByTestId('print-problems').waitFor({ state: 'detached' });
  await exportAs(page, 'open-printing');
  await page.getByTestId('printing-tab-plates').click();
  await page.getByRole('button', { name: 'Remove plate 2' }).click();
  await expect(page.getByText('Plate 2 still holds 2 parts')).toBeVisible();
  await expect(page.getByTestId('plate-row')).toHaveCount(2);
  await page.keyboard.press('Escape');

  // A smaller printer: parts keep their place on each plate, and the check reports what no longer fits.
  await unfoldPrint(page);
  await page.getByTestId('printer-chip').click();
  await page.getByTestId('printer-model').selectOption({ label: 'Bambu Lab A1 mini' });
  await page.getByTestId('printer-apply').click();
  await page.keyboard.press('Escape');
  await unfoldPrint(page);
  await expect(page.getByTestId('print-problems')).toBeVisible();
  pl = await placement(page);
  expect(pl.issues.length).toBeGreaterThan(0);
  expect(pl.plates.filter((k) => k === 1).length).toBeGreaterThan(0); // the second plate moved with the new plate pitch
  await unfoldPrint(page);
  await page.getByTestId('arrange').click();
  await expect(page.getByTestId('print-problems')).toHaveCount(0);
  pl = await placement(page);
  expect(pl.issues).toEqual([]);
  expect(new Set(pl.plates).size).toBe(6); // A1 mini (180 mm): one 100 mm box per plate
  expect((await printing(page)).plates).toHaveLength(6);
  await page.keyboard.press('Control+z');
  expect((await printing(page)).plates).toHaveLength(2);
});

test('print optimization: Intelligent by default, height ranges follow the stamp, strategies and custom layers are saved', async ({ page }) => {
  await page.evaluate(async () => {
    type W = { __charmStudio: { docStore: unknown; commands: { addCookieSet: (s: unknown, o: unknown) => unknown }; kernel: { whenIdle: () => Promise<boolean> } } };
    const w = (window as unknown as W).__charmStudio;
    const r = (a: number, b: number, c: number, d: number) => ({ outer: [[a, b], [c, b], [c, d], [a, d]], holes: [] });
    // A cross drawn as two overlapping bars (regression: overlapping artwork hung the stamp builder).
    w.commands.addCookieSet(w.docStore, { name: 'Cross', artwork: { detail: [r(-1, -15, 1, 15), r(-12, -1, 12, 1)], silhouette: [r(-20, -25, 20, 25)], source: null } });
    await w.kernel.whenIdle();
  });
  await unfoldPrint(page);
  await expect(page.getByTestId('strategy-chip')).toContainText('Intelligent Cookie Cutter');
  await page.getByTestId('strategy-chip').click();
  const plan = page.getByTestId('plan');
  await expect(plan).toContainText('0.12mm Draft @BBL A1 0.2 nozzle');
  const stamp = page.getByTestId('plan-object').filter({ hasText: 'Cross stamp' });
  await expect(stamp).toContainText('4–7 mm');
  await expect(stamp).toContainText('Raised detail');
  await expect(stamp).toContainText('0–2.5 mm'); // the V7 WedgeLock recess
  await expect(stamp).toContainText('outer wall 60 mm/s');
  await expect(page.getByTestId('plan-object').filter({ hasText: 'Cross cutter' })).toContainText('Cutter blade');
  await expect(page.getByTestId('nozzle-plan')).toHaveCount(0); // one nozzle

  await page.getByTestId('strategy-max-detail').click();
  await expect(plan).toContainText('0.06mm High Quality @BBL A1 0.2 nozzle');
  await expect(plan).toContainText('resolution 0.004');
  await unfoldPrint(page);
  await expect(page.getByTestId('strategy-chip')).toContainText('Maximum Detail');

  await page.getByTestId('strategy-custom').click();
  await page.getByTestId('custom-precision').fill('0.05');
  await page.getByTestId('custom-precision').press('Enter');
  await expect(stamp).toContainText('× 0.05 mm');
  await page.getByTestId('custom-structural').fill('0.3');
  await page.getByTestId('custom-structural').press('Enter');
  await expect(page.locator('label.field-error')).toHaveAttribute('title', 'Maximum is 0.14');
  const o = await page.evaluate(() => (window as unknown as { __charmStudio: { docStore: { project: { printing: { optimisation: unknown } } } } }).__charmStudio.docStore.project.printing.optimisation);
  expect(o).toMatchObject({ strategy: 'custom', custom: { precisionLayerMm: 0.05 } });
});

// Regressions (review round 2, 2026-12-11).
test('two plate removals started together both apply; an edit right after Open does not move the loaded parts', async ({ page }) => {
  type W = {
    __charmStudio: {
      docStore: { project: { name: string; rootIds: string[]; nodes: Record<string, { transform: { position: number[] } }>; printing: { plates: { id: string }[] } }; load: (p: unknown) => void };
      commands: { addPlate: (s: unknown) => void; setProjectName: (s: unknown, n: string) => void; addPrimitive: (s: unknown, k: string, o: unknown) => string };
      kernel: { whenIdle: () => Promise<boolean> };
      printing: { removePlate: (k: number) => Promise<void> };
    };
  };
  const ids = await page.evaluate(async () => {
    const w = (window as unknown as W).__charmStudio;
    w.commands.addPlate(w.docStore);
    w.commands.addPlate(w.docStore);
    w.commands.addPlate(w.docStore);
    await w.kernel.whenIdle();
    const before = w.docStore.project.printing.plates.map((p) => p.id);
    // Both start before the evaluation they wait for has finished.
    w.commands.addPrimitive(w.docStore, 'box', { params: { width: 10, depth: 10, height: 10 } });
    await Promise.all([w.printing.removePlate(1), w.printing.removePlate(2)]);
    return { before, after: w.docStore.project.printing.plates.map((p) => p.id) };
  });
  expect(ids.after).toEqual([ids.before[0], ids.before[3]]);

  // Open a copy whose parts overlap where automatic placement would never leave them, then rename it at
  // once, before its first evaluation settles.
  const moved = await page.evaluate(async () => {
    const w = (window as unknown as W).__charmStudio;
    await w.kernel.whenIdle();
    const p = JSON.parse(JSON.stringify(w.docStore.project)) as W['__charmStudio']['docStore']['project'];
    const fresh: typeof p.nodes = {};
    // Two copies of the first part on the same spot: placement would pull them apart.
    const roots = [p.rootIds[0]!, p.rootIds[0]!].map((id, i) => {
      const nid = `opened-${i}`;
      fresh[nid] = { ...p.nodes[id]!, transform: { ...p.nodes[id]!.transform, position: [80, 80, 0] } };
      (fresh[nid] as unknown as { id: string }).id = nid;
      return nid;
    });
    w.docStore.load({ ...p, nodes: fresh, rootIds: roots });
    w.commands.setProjectName(w.docStore, 'Renamed at once');
    for (let k = 0; k < 20; k++) {
      await w.kernel.whenIdle();
      await new Promise((r) => setTimeout(r, 50));
    }
    return w.docStore.project.rootIds.map((id) => w.docStore.project.nodes[id]!.transform.position.slice(0, 2));
  });
  expect(moved).toEqual(moved.map(() => [80, 80]));
});
