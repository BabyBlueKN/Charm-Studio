/**
 * The layout of a computer on a phone or a small tablet, upright and on its side: the top bar fits, everything in it can be reached, and
 * the page does not slide sideways. SHOTS=<folder> saves pictures.
 */
import { expect, test, type Page } from '@playwright/test';
import { openToy } from './toy';
import { axe, reach } from './reach';
import { more } from './places';

test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, storageState: { cookies: [], origins: [] } });
test.setTimeout(180_000);
const SIZES = [[320, 568], [360, 740], [390, 844], [430, 932], [600, 960], [768, 1024], [820, 1180], [568, 320], [844, 390], [740, 360]] as const;
const id = (page: Page, name: string) => page.getByTestId(name);

/** What sticks out of the bar or of the page, or lies under something else, at every size. */
async function look(page: Page, screen: string): Promise<string[]> {
  const out: string[] = [];
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    const bad = await page.evaluate((w) => {
      const why: string[] = [], wide = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
      if (wide > w) why.push(`the page is ${wide} px wide`);
      const bar = document.querySelector('.toolbar')!;
      for (const b of bar.querySelectorAll<HTMLElement>('button')) {
        const r = b.getBoundingClientRect(), name = b.dataset['testid'] ?? b.textContent;
        if (!r.width) continue;
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (r.right > w + 0.5 || r.left < -0.5) why.push(`${name} ends at ${Math.round(r.right)}`);
        else if (!top || !b.contains(top)) why.push(`${name} is covered`);
      }
      const main = bar.querySelector<HTMLElement>('[data-testid="export-menu"]');
      if (main && !main.getBoundingClientRect().width) why.push('Export is hidden');
      return why;
    }, width);
    if (bad.length) out.push(`${screen} ${width} x ${height}: ${bad.join(', ')}`);
    // On the phone itself, upright and on its side, nothing in the page below lies under something else either.
    if (width === 390 || width === 844) for (const f of await reach(page)) if (['covered', 'outside'].includes(f.kind)) out.push(`${screen} ${width}: ${f.what} ${f.why}`);
    if (process.env.SHOTS && [390, 820, 844].includes(width)) await page.screenshot({ path: `${process.env.SHOTS}/${screen.replace(/\W+/g, '-')}-${width}.png` });
  }
  await page.setViewportSize({ width: 820, height: 1180 });
  return out;
}

for (const joined of [false, true]) test(`the bar fits and nothing slides sideways, from 320 to 820 px${joined ? ', one tab for everything' : ''}`, async ({ page }) => {
  await page.addInitScript((all) => {
    localStorage.setItem('charm-studio:computer-layout', 'yes');
    localStorage.setItem('charm-studio:mode', 'splitter');
    if (all) localStorage.setItem('charm-studio:workspace', JSON.stringify({ joined: true }));
  }, joined);
  await openToy(page, 4);
  const bad: string[] = [];
  // Pressed without a finger: where a finger lands while the window changes its size over and over is not what is asked here.
  const press = (name: string) => id(page, name).dispatchEvent('click');
  for (const t of ['split', 'prepare', 'paint', 'join', 'edit', 'print'] as const) {
    await press(`tile-${t}`);
    await expect(id(page, `tile-${t}`)).toHaveAttribute('aria-selected', 'true', { timeout: 30_000 });
    if (t === 'edit') await expect.poll(() => page.evaluate(() => (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[] } } } }).__charmStudio.docStore.project.rootIds.length), { timeout: 60_000 }).toBeGreaterThan(0);
    await expect(id(page, 'shared-busy')).toHaveCount(0, { timeout: 60_000 });
    bad.push(...(await look(page, t)));
  }
  await press('tab-inventory');
  bad.push(...(await look(page, 'inventory')));
  await page.evaluate(async () => {
    const c = (window as unknown as { __charmStudio: { docStore: unknown; actions: { newProject(): void }; commands: { addCookieSet(s: unknown, o: unknown): unknown }; kernel: { whenIdle(): Promise<unknown> } } }).__charmStudio;
    const ui = '/src/ui/AppTabs.tsx', round = Array.from({ length: 96 }, (_, i) => [30 * Math.cos((i * Math.PI) / 48), 30 * Math.sin((i * Math.PI) / 48)]);
    ((await import(ui)) as { goToTab(t: string): void }).goToTab('cookie');
    await new Promise((r) => setTimeout(r, 1000));
    c.commands.addCookieSet(c.docStore, { name: 'Probe', mode: 'deboss', cutter: true, handle: true, artwork: { detail: [{ outer: [[-9, -9], [9, -9], [9, 9], [-9, 9]], holes: [] }], silhouette: [{ outer: round, holes: [] }], source: null } });
    await c.kernel.whenIdle();
  });
  bad.push(...(await look(page, 'cookie')));
  if (!joined) {
    // The narrowest phone: the tabs beside the work and the views are under More too, and work from there.
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(id(page, 'tab-inventory')).toHaveCount(0);
    await press('more-menu');
    await expect(id(page, 'more-inventory')).toBeVisible();
    await press('more-view-2d');
    await expect(id(page, 'artwork-canvas')).toBeVisible();
    await press('more-menu');
    await expect(id(page, 'more-view-2d')).toHaveAttribute('aria-checked', 'true');
    await press('more-view-3d');
  }
  await press('flow-print');
  await expect(id(page, 'print-tab')).toBeVisible();
  bad.push(...(await look(page, 'cookie print')));
  expect(bad).toEqual([]);
});

test('More has what the bar has no room for, and Export is one tap away', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => { if (!sessionStorage.getItem('begun')) localStorage.setItem('charm-studio:computer-layout', 'yes'); sessionStorage.setItem('begun', 'yes'); });
  await openToy(page, 4);
  await id(page, 'export-menu').tap();
  await expect(id(page, 'save-parts')).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await id(page, 'more-menu').tap();
  for (const item of ['to-phone', 'new-project', 'open', 'save', 'help', 'theme-toggle', 'open-settings']) await expect(id(page, item), item).toBeInViewport({ ratio: 1 });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/more-390.png` });
  expect(await axe(page)).toEqual([]);
  await id(page, 'theme-toggle').tap();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/dark-390.png` });
  await id(page, 'more-menu').press('Enter');
  expect(await axe(page)).toEqual([]);
  await id(page, 'open-settings').press('Enter');
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await page.keyboard.press('Escape');
  await more(page, 'to-phone');
  await expect(id(page, 'phone')).toBeVisible();
});
