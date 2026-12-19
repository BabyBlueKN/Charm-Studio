/** W-32: a list of names becomes one stamp each, with one cutter for all of them, and a handle each when asked for (it is glued in). */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.use({ storageState: { cookies: [], origins: [] } });
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

async function open(page: Page, theme: 'light' | 'dark' = 'light', handles = false) {
  await page.goto('/');
  await page.evaluate((t) => { localStorage.clear(); localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.reload();
  await page.waitForFunction(() => '__charmStudio' in window);
  await page.evaluate(async () => {
    const path = '/src/state/pages.ts';
    const m = (await import(/* @vite-ignore */ path)) as { openPage: (p: string) => void };
    m.openPage('text');
  });
  if (handles) {
    const more = page.locator('.modal.simple details.more-options');
    if (await more.count()) await more.locator('summary').click();
    await page.getByTestId('text-with-handle').check();
  }
  await page.getByTestId('text-several').click();
}
/** Every part, once all are built. */
async function made(page: Page) {
  return page.evaluate(async () => {
    type R = { error?: string; issues?: { severity: string }[]; bounds?: { min: number[]; max: number[] } | null };
    const cs = (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { kind: string; name: string }>; printing: { plates: unknown[] } } }; kernel: { whenIdle: () => Promise<void> }; useApp: { getState: () => { results: Map<string, R> } } } }).__charmStudio;
    for (let i = 0; i < 900; i++) {
      await cs.kernel.whenIdle();
      const r = cs.useApp.getState().results;
      if (cs.docStore.project.rootIds.every((id) => r.has(id))) break;
      await new Promise((ok) => setTimeout(ok, 100));
    }
    const p = cs.docStore.project;
    return { plates: p.printing.plates.length, parts: p.rootIds.map((id) => { const r = cs.useApp.getState().results.get(id); return { id, kind: p.nodes[id]!.kind, name: p.nodes[id]!.name, error: r?.error ?? null, bad: r?.issues?.filter((i) => i.severity === 'error').length ?? 0, bounds: r?.bounds ?? null }; }) };
  });
}
const count = (parts: { kind: string }[], kind: string) => parts.filter((p) => p.kind === kind).length;

test('three names make three stamps, one cutter and three handles, in one undo step', async ({ page }) => {
  await open(page, 'light', true);
  await page.getByTestId('names-list').fill('Mia\nLeo, Giang\nLeo');
  await expect(page.getByTestId('names-repeated')).toContainText('Leo is in the list more than once');
  await expect(page.getByTestId('names-apply')).toHaveText('Make 3 cookies');
  await expect(page.getByTestId('you-get')).toContainText('3 stamps, one cutter and 3 handles');
  await expect(page.getByTestId('names-status')).toContainText('Every cookie is about', { timeout: 60_000 });
  await expect(page.getByTestId('names-preview').getByRole('img')).toHaveCount(3);
  await page.getByTestId('names-apply').click();
  await expect(page.getByTestId('names-dialog')).toBeHidden();
  const r = await made(page);
  expect([count(r.parts, 'stamp'), count(r.parts, 'cutter'), count(r.parts, 'handle')]).toEqual([3, 1, 3]);
  expect(r.parts.filter((p) => p.error || p.bad || !p.bounds)).toEqual([]);
  expect(r.parts.map((p) => p.name)).toEqual(['Mia stamp', 'Cutter for all names', 'Mia handle', 'Leo stamp', 'Leo handle', 'Giang stamp', 'Giang handle']);
  // Nothing lies on top of anything else.
  await expect.poll(async () => {
    const { parts } = await made(page);
    return parts.flatMap((a, i) => parts.slice(i + 1).filter((b) => [0, 1].every((k) => a.bounds!.min[k]! < b.bounds!.max[k]! - 1e-6 && b.bounds!.min[k]! < a.bounds!.max[k]! - 1e-6)).map((b) => `${a.name} / ${b.name}`));
  }).toEqual([]);
  // A second name says what it shares.
  await page.evaluate(() => {
    const cs = (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { name: string }> } }; useApp: { setState: (s: object) => void } } }).__charmStudio;
    cs.useApp.setState({ selection: cs.docStore.project.rootIds.filter((id) => cs.docStore.project.nodes[id]!.name === 'Leo stamp') });
  });
  await expect(page.getByTestId('set-shared')).toHaveText('This stamp uses the same cutter as your other cookies.');
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await made(page)).parts.length).toBe(0);
});

test('a shape that follows the letters gives each name its own cutter', async ({ page }) => {
  await open(page);
  await page.getByTestId('names-list').fill('Mia\nLeo');
  await page.getByTestId('names-shape-auto').click();
  await expect(page.getByTestId('names-cutter-note')).toContainText('each needs its own cutter');
  await expect(page.getByTestId('you-get')).toContainText('2 stamps and 2 cutters');
  await expect(page.getByTestId('you-get')).toContainText('Make handles many at once');
  // A click before the cookies are ready is kept.
  await page.getByTestId('names-apply').click();
  await expect(page.getByTestId('names-dialog')).toBeHidden({ timeout: 60_000 });
  const r = await made(page);
  expect([count(r.parts, 'stamp'), count(r.parts, 'cutter'), count(r.parts, 'handle')]).toEqual([2, 2, 0]);
  expect(r.parts.filter((p) => p.error || p.bad)).toEqual([]);
});

test('back to one name keeps the first name; an empty list cannot be made', async ({ page }) => {
  await open(page);
  await expect(page.getByTestId('names-apply')).toBeDisabled();
  await page.getByTestId('names-list').fill('Emma\nMia');
  await page.getByTestId('names-one').click();
  await expect(page.getByTestId('text-content')).toHaveValue('Emma');
});

test('ten names are ready, fit on the plates and stay quick to change', async ({ page }) => {
  test.setTimeout(180_000);
  await open(page);
  const t0 = Date.now();
  const names = ['Mia', 'Leo', 'Anna', 'Emma', 'Noah', 'Giang', 'Sophie', 'Ben', 'Lily', 'Max'];
  await page.getByTestId('names-list').fill(names.join('\n'));
  await expect(page.getByTestId('names-status')).toContainText('Every cookie is about', { timeout: 120_000 });
  await page.screenshot({ path: test.info().outputPath('names-ten.png') });
  const ready = Date.now() - t0;
  const t1 = Date.now();
  await page.getByTestId('names-list').fill([...names.slice(0, 9), 'Tom'].join('\n'));
  await expect(page.getByTestId('names-preview').getByRole('img', { name: 'Cookie that says Tom' })).toBeVisible({ timeout: 60_000 });
  const changed = Date.now() - t1;
  const t2 = Date.now();
  await page.getByTestId('names-apply').click();
  const r = await made(page);
  console.log(`ten names: ready ${ready} ms, one changed ${changed} ms, built ${Date.now() - t2} ms, ${r.plates} plate(s)`);
  expect(r.parts).toHaveLength(11);
  await page.screenshot({ path: test.info().outputPath('names-made.png') });
  expect(r.parts.filter((p) => p.error || p.bad)).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  test(`the page is plain and accessible (${theme})`, async ({ page }, info) => {
    await open(page, theme);
    await page.getByTestId('names-list').fill('Mia\nLeo\nAnna\nChristopher');
    await expect(page.getByTestId('names-status')).toContainText('Every cookie is about', { timeout: 60_000 });
    await page.screenshot({ path: info.outputPath(`names-${theme}.png`) });
    await page.locator('.import-controls .more-options > summary').click();
    await page.getByTestId('names-create-emboss').click();
    await expect(page.getByTestId('names-create-note')).toContainText('have not tried them');
    await expect(page.getByTestId('names-status')).toContainText('Every cookie is about', { timeout: 60_000 });
    await page.getByTestId('names-create-note').scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath(`names-${theme}-more.png`) });
    expect(await page.getByTestId('names-dialog').innerText()).not.toMatch(/deboss|emboss|footprint|backing|silhouette|contour|\bR23|\bV7|3MF/i);
    const axe = await new AxeBuilder({ page }).include('[data-testid="names-dialog"]').analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((x) => x.target).join(' ')}`)).toEqual([]);
  });
}
