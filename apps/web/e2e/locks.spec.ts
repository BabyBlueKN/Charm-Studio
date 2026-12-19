/** The lock between the stamp and its cutter (owner, 2026-12-16): its switch, the cutter's holes, and a plate of loose locks. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { readFileSync } from 'node:fs';

interface Cs {
  docStore: { project: { name: string; rootIds: string[]; nodes: Record<string, { id: string; kind: string; part?: string; settings?: { duoLock?: boolean; keepLockHoles?: boolean } }> } };
  kernel: { whenIdle(): Promise<void> };
  actions: { setSelection(ids: string[]): void };
  useApp: { getState(): { project: unknown; resultsProject: unknown; results: Map<string, { error?: string; volume?: number | null; bounds?: { min: number[]; max: number[] } | null }> } };
}
type W = { __charmStudio: Cs };
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));
const shot = async (page: Page, name: string) => { const dir = process.env['SHOTS']; if (dir) await page.screenshot({ path: `${dir}/${name}.png` }); };
const built = (page: Page) => page.evaluate(async () => {
  const cs = (window as unknown as W).__charmStudio;
  for (let k = 0; k < 600; k++) {
    await cs.kernel.whenIdle();
    const s = cs.useApp.getState();
    if (s.resultsProject === s.project) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const p = cs.docStore.project;
  return { name: p.name, parts: p.rootIds.map((id) => {
    const n = p.nodes[id]!, r = cs.useApp.getState().results.get(id);
    return { kind: n.kind, part: n.part, settings: n.settings, error: r?.error ?? null, volume: r?.volume ?? 0 };
  }) };
});
const axe = async (page: Page, sel: string) => {
  const r = await new AxeBuilder({ page }).include(sel).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((x) => x.target).join(' ')}`)).toEqual([]);
};

test('the lock goes on and off on a finished set, and the cutter follows or keeps its holes', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio?.kernel);
  await page.getByTestId('tab-cookie').click();
  await page.getByTestId('welcome-shape').click();
  await page.getByTestId('studio-shape-heart').click();
  await page.getByTestId('studio-create').click({ timeout: 60_000 });
  await expect(page.getByTestId('studio')).toHaveCount(0);
  const part = async (kind: string) => (await built(page)).parts.find((p) => p.kind === kind)!;
  const plain = { stamp: await part('stamp'), cutter: await part('cutter') };
  await page.evaluate(() => {
    const cs = (window as unknown as W).__charmStudio;
    cs.actions.setSelection([Object.values(cs.docStore.project.nodes).find((n) => n.kind === 'stamp')!.id]);
  });
  const lock = page.getByTestId('set-with-duolock'), keep = page.getByTestId('set-keep-lock-holes');
  await expect(lock).not.toBeChecked();
  await lock.check();
  const on = { stamp: await part('stamp'), cutter: await part('cutter') };
  expect([on.stamp.error, on.cutter.error]).toEqual([null, null]);
  expect(on.stamp.volume).toBeLessThan(plain.stamp.volume - 50);
  expect(on.cutter.volume).toBeGreaterThan(plain.cutter.volume + 200);
  // The holes follow the lock, so there is nothing to choose.
  await expect(keep).toHaveCount(0);
  await lock.scrollIntoViewIfNeeded();
  await shot(page, 'lock-on');
  await axe(page, '.inspector');

  await lock.uncheck();
  expect((await part('cutter')).volume).toBeCloseTo(plain.cutter.volume, 3);
  await keep.check();
  expect((await part('cutter')).volume).toBeCloseTo(on.cutter.volume, 3);
  expect((await part('stamp')).volume).toBeCloseTo(plain.stamp.volume, 3);
  await shot(page, 'lock-holes');
  // Undo works with the focus still on the switch.
  await page.keyboard.press('Control+z');
  await expect(keep).not.toBeChecked();
});

for (const theme of ['light', 'dark'] as const) {
  test(`the Locks page makes the loose parts on a plate of their own (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
    await page.goto('/');
    await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio?.kernel);
    await page.getByTestId('tab-cookie').click();
    await page.getByTestId('welcome-handles').click();
    await page.getByTestId('sub-locks').click();
    await expect(page.getByTestId('you-get')).toContainText('You get locks for 1 stamp');
    await page.getByTestId('locks-count-more').click();
    await expect(page.getByTestId('locks-parts')).toContainText('4 levers');
    await expect(page.getByTestId('locks-untested')).toContainText('have not been printed yet');
    await shot(page, `locks-${theme}`);
    await axe(page, '[data-testid="handles-page"]');
    await page.getByTestId('locks-make').click();
    await expect(page.getByTestId('tab-cookie')).toHaveAttribute('aria-selected', 'true');
    const r = await built(page);
    expect(r.name).toBe('Locks for 2 stamps');
    expect(r.parts.filter((p) => p.error)).toEqual([]);
    const count = (id: string) => r.parts.filter((p) => p.part === id).length;
    expect([count('lever'), count('receiver'), count('pinHalf'), count('clip')]).toEqual([4, 4, 8, 4]);
    await shot(page, `locks-made-${theme}`);
    await page.evaluate(() => (window as unknown as { __charmStudio: { printing: { setExportQuality: (q: string) => void } } }).__charmStudio.printing.setExportQuality('shapes'));
    await page.getByTestId('export-menu').click();
    await shot(page, `locks-save-${theme}`);
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.getByTestId('export-3mf').click()]);
    expect(Object.keys(unzipSync(readFileSync(await file.path())))).toContain('X2D-GeometryOnly.3mf');
    // Handles opens on the page last used.
    await page.keyboard.press('Escape');
    await page.getByTestId('tab-handles').click();
    await expect(page.getByTestId('locks-make')).toBeVisible();
  });
}
