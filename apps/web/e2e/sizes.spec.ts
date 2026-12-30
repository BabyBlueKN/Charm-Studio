/** W-33: one cookie as small, medium and large, each made new, from a picture, a shape and words. SHOTS=<folder> saves pictures. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 768 } });
test.setTimeout(180_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

interface Part { id: string; name: string; kind: string; stampId: string | null; error: string | null; bad: string[]; min: number[]; max: number[]; longest: number; edge: number | null; cap: number | null }
type Cs = {
  docStore: { undo(): void; undoStack: unknown[]; project: { rootIds: string[]; nodes: Record<string, { name: string; kind: string; stampId?: string; settings?: { cuttingEdgeMm?: number }; artwork?: { text?: { capHeightMm: number } | null } }> } };
  kernel: { whenIdle(): Promise<void> }; pages: { openImport(o: object): void }; actions: { setSelection(ids: string[]): void };
  useApp: { getState(): { project: unknown; resultsProject: unknown; results: Map<string, { error?: string; issues?: { severity: string; message: string }[]; bounds: { min: number[]; max: number[] } }> } };
};
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const parts = (page: Page): Promise<Part[]> => page.evaluate(async () => {
  const cs = (window as unknown as { __charmStudio: Cs }).__charmStudio;
  for (let k = 0; k < 900; k++) {
    await cs.kernel.whenIdle();
    const s = cs.useApp.getState();
    if (s.resultsProject === s.project) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const p = cs.docStore.project, { results } = cs.useApp.getState();
  return p.rootIds.map((id) => {
    const n = p.nodes[id]!, r = results.get(id)!, { min, max } = r.bounds ?? { min: [0, 0, 0], max: [0, 0, 0] };
    return { id, name: n.name, kind: n.kind, stampId: n.stampId ?? null, error: r.error ?? null, bad: (r.issues ?? []).filter((i) => i.severity === 'error').map((i) => i.message), min, max, longest: Math.max(max[0]! - min[0]!, max[1]! - min[1]!), edge: n.settings?.cuttingEdgeMm ?? null, cap: n.artwork?.text?.capHeightMm ?? null };
  });
});
async function open(page: Page, theme: 'light' | 'dark' = 'light') {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as { __charmStudio?: Cs }).__charmStudio?.kernel);
}
const go = (page: Page, to: string) => page.evaluate(async (p) => { const at = '/src/state/pages.ts'; ((await import(at)) as { openPage(p: string): void }).openPage(p); }, to);
async function goat(page: Page) {
  const svg = readFileSync(fileURLToPath(new URL('../../../fixtures/artwork/goat.svg', import.meta.url)), 'utf8');
  await page.evaluate((t) => (window as unknown as { __charmStudio: Cs }).__charmStudio.pages.openImport({ file: new File([t], 'Goat.svg', { type: 'image/svg+xml' }), name: 'Goat', longestMm: 75 }), svg);
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 90_000 });
  await page.getByTestId('import-add').click();
  await expect.poll(async () => (await parts(page)).length).toBe(2);
}
async function chooseStamp(page: Page) {
  const stamp = (await parts(page)).find((p) => p.kind === 'stamp')!;
  await page.evaluate((id) => (window as unknown as { __charmStudio: Cs }).__charmStudio.actions.setSelection([id]), stamp.id);
  await page.getByTestId('set-more-sizes').click();
  await expect(page.getByTestId('sizes-now')).toBeVisible({ timeout: 60_000 });
}
/** Nothing has an error and nothing lies on anything else. */
function sound(all: Part[]) {
  expect(all.filter((p) => p.error || p.bad.length).map((p) => `${p.name}: ${p.error ?? p.bad.join(' ')}`)).toEqual([]);
  expect(all.flatMap((a) => all.filter((b) => a.id < b.id && a.min[0]! < b.max[0]! && b.min[0]! < a.max[0]! && a.min[1]! < b.max[1]! && b.min[1]! < a.max[1]!).map((b) => `${a.name} on ${b.name}`))).toEqual([]);
}

/** Parts that touch are moved to free places a moment after they are built. */
const settled = (page: Page) => expect.poll(async () => { const all = await parts(page); try { sound(all); return 'ok'; } catch (e) { return String(e).slice(0, 400); } }, { timeout: 15_000 }).toBe('ok');

for (const theme of ['light', 'dark'] as const) {
  test(`the goat as small, medium and large (${theme})`, async ({ page }) => {
    await open(page, theme);
    await goat(page);
    // With a handle of its own, every size gets one.
    await page.evaluate(() => { const cs = (window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { id: string; kind: string }> } }; commands: { setSetParts(s: unknown, id: string, w: object): void } } }).__charmStudio; cs.commands.setSetParts(cs.docStore, Object.values(cs.docStore.project.nodes).find((n) => n.kind === 'stamp')!.id, { handle: true }); });
    await chooseStamp(page);
    await expect(page.getByTestId('sizes-apply')).toBeDisabled();
    await shot(page, `sizes-empty-${theme}`);
    const t0 = Date.now();
    for (const s of ['small', 'medium', 'large']) await page.getByTestId(`sizes-${s}`).click();
    await expect(page.getByTestId('sizes-cookie-50')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('sizes-cookie-65')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('sizes-cookie-80')).toBeVisible({ timeout: 60_000 });
    console.log(`goat, three sizes drawn: ${Date.now() - t0} ms`);
    await shot(page, `sizes-goat-${theme}`);
    expect(await page.getByTestId('sizes-page').innerText()).not.toMatch(/deboss|emboss|footprint|backing|silhouette|contour|\bR23|\bV7|3MF/i);
    const axe = await new AxeBuilder({ page }).include('[data-testid="sizes-page"]').analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((x) => x.target).join(' ')}`)).toEqual([]);

    const before = await parts(page);
    await page.getByTestId('sizes-apply').click();
    await expect(page.getByTestId('sizes-page')).toHaveCount(0);
    const t1 = Date.now();
    const all = await parts(page);
    console.log(`goat, three sizes built: ${Date.now() - t1} ms`);
    expect(all).toHaveLength(12); // a stamp, a cutter and a glued handle each
    const stamp = (w: string) => all.find((p) => p.name === `Goat ${w} stamp`)!, cutter = (w: string) => all.find((p) => p.name === `Goat ${w} cutter`)!;
    for (const [w, mm] of [['small', 50], ['medium', 65], ['large', 80]] as const) {
      expect(stamp(w).longest, w).toBeCloseTo(mm, 1);
      expect(cutter(w).stampId).toBe(stamp(w).id);
      expect(cutter(w).edge).toBe(before.find((p) => p.kind === 'cutter')!.edge);
      // The room between stamp and cutter, and the rim, are the same at every size.
      expect(cutter(w).longest - stamp(w).longest).toBeCloseTo(before.find((p) => p.kind === 'cutter')!.longest - before.find((p) => p.kind === 'stamp')!.longest, 0);
    }
    await settled(page);
    await shot(page, `sizes-made-${theme}`);
    await page.keyboard.press('Control+z');
    expect(await parts(page)).toHaveLength(3);
  });
}

test('a name: the letters set the size, thin ones can be made thicker, and another size can be typed', async ({ page }) => {
  await open(page);
  await go(page, 'text');
  await page.getByTestId('text-content').fill('Mia');
  // The letters as they are drawn: they start thicker.
  await page.getByTestId('text-unthicken').click({ timeout: 60_000 });
  await page.getByTestId('text-apply').click({ timeout: 60_000 });
  await expect.poll(async () => (await parts(page)).length).toBe(2);
  await chooseStamp(page);
  await expect(page.getByTestId('sizes-medium')).toBeDisabled();
  await expect(page.getByTestId('sizes-medium')).toContainText('You have this one');
  await page.getByTestId('sizes-small').click();
  await page.getByTestId('sizes-own').fill('20');
  await page.getByTestId('sizes-own').press('Enter');
  await page.getByTestId('sizes-add').click();
  await expect(page.getByTestId('sizes-cookie-20')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('sizes-fix-thin').click();
  await expect(page.getByTestId('sizes-notes')).toContainText('now thicker', { timeout: 60_000 });
  await expect(page.getByTestId('sizes-cookie-20')).toBeVisible({ timeout: 60_000 });
  await shot(page, 'sizes-name');
  await page.getByTestId('sizes-apply').click();
  const all = await parts(page);
  expect(all.filter((p) => p.kind === 'stamp').map((p) => p.cap).sort((a, b) => a! - b!)).toEqual([8, 10, 20]);
  expect(all).toHaveLength(6);
  await settled(page);
});

test('a ready shape from all tools, in inches', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: 'light', units: 'in' })));
  await open(page);
  await go(page, 'studio');
  await page.getByTestId('studio-shape-heart').click();
  await page.getByTestId('studio-create').click({ timeout: 30_000 });
  await expect.poll(async () => (await parts(page)).length).toBe(2);
  await chooseStamp(page);
  await expect(page.getByTestId('sizes-medium')).toBeDisabled();
  await page.getByTestId('sizes-small').click();
  await page.getByTestId('sizes-large').click();
  await expect(page.getByTestId('sizes-cookie-80')).toBeVisible({ timeout: 60_000 });
  // Its line is thick and alone: the sharp tip and the notch at the top are no reason to warn.
  await expect(page.getByTestId('sizes-notes')).toHaveCount(0);
  await shot(page, 'sizes-heart-in');
  await page.getByTestId('sizes-apply').click();
  const all = await parts(page);
  expect(all).toHaveLength(6);
  expect(all.filter((p) => p.kind === 'stamp').map((p) => Math.round(p.longest)).sort()).toEqual([50, 65, 80]);
  await settled(page);
});

test('the AI button steps aside for the bar over a chosen stamp, at every width', async ({ page }) => {
  await open(page);
  await go(page, 'studio');
  await page.getByTestId('studio-shape-heart').click();
  await page.getByTestId('studio-create').click({ timeout: 30_000 });
  await expect.poll(async () => (await parts(page)).length).toBe(2);
  const stamp = (await parts(page)).find((p) => p.kind === 'stamp')!;
  await page.evaluate((id) => (window as unknown as { __charmStudio: Cs }).__charmStudio.actions.setSelection([id]), stamp.id);
  await expect(page.getByTestId('set-more-sizes')).toBeVisible();
  for (const width of [1440, 1100, 1024, 960, 900]) {
    await page.setViewportSize({ width, height: 768 });
    // Both are where they are drawn, not under each other.
    await expect.poll(() => page.evaluate(() => {
      const [a, b] = ['.picture-bar', '.chat-bubble'].map((s) => document.querySelector(s)!.getBoundingClientRect());
      return a!.width > 0 && b!.width > 0 && !(a!.left < b!.right && b!.left < a!.right && a!.top < b!.bottom && b!.top < a!.bottom);
    }), { message: `apart at ${width} px`, timeout: 10_000 }).toBe(true);
  }
});
