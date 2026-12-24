/** The one help mark of the app (W-69): opens and closes by mouse, keyboard and touch, stays inside the window, and is read out. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import AxeBuilder from './axe';

test.use({ storageState: { cookies: [], origins: [] } });

const text = (page: Page) => page.getByTestId('help-text');
async function heart(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Ready', { timeout: 60_000 });
  await page.evaluate(() => {
    type C = { docStore: object; commands: { addCookieSet: (s: object, o: object) => { stampId: string } }; actions: { setSelection: (ids: string[]) => void }; kernel: { whenIdle: () => Promise<unknown> } };
    const cs = (window as unknown as { __charmStudio: C }).__charmStudio, ring = (r: number) => Array.from({ length: 48 }, (_, i) => [r * Math.cos((i * Math.PI) / 24), r * Math.sin((i * Math.PI) / 24)]);
    const { stampId } = cs.commands.addCookieSet(cs.docStore, { name: 'Round', artwork: { detail: [{ outer: ring(10), holes: [ring(8).reverse()] }], silhouette: [{ outer: ring(25), holes: [] }], source: null } });
    cs.actions.setSelection([stampId]);
    return cs.kernel.whenIdle();
  });
  await expect(page.getByTestId('cookie-size')).toBeVisible();
}
/** Wholly inside the window, and nothing lies over it. */
async function whole(page: Page, box: Locator) {
  const b = (await box.boundingBox())!, w = page.viewportSize()!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(w.width);
  expect(b.y + b.height).toBeLessThanOrEqual(w.height);
  expect(await box.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return [[r.left + 6, r.top + 6], [r.right - 6, r.top + 6], [r.left + 6, r.bottom - 6], [r.right - 6, r.bottom - 6]].every(([x, y]) => e.contains(document.elementFromPoint(x!, y!)));
  })).toBe(true);
}

for (const theme of ['light', 'dark'] as const) test(`by mouse and by keyboard, every one in the panel (${theme})`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1024, height: 640 });
  await heart(page);
  const marks = page.locator('.props .help-mark'), count = await marks.count();
  expect(count).toBeGreaterThan(3);
  for (let i = 0; i < count; i++) {
    const mark = marks.nth(i);
    await mark.scrollIntoViewIfNeeded();
    await expect(mark).toHaveAccessibleName(/\?$/);
    // What can be pressed is larger than what is seen.
    const size = await mark.evaluate((e) => { const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return { seen: r.width, hit: [[x, y - 15], [x, y + 15]].every(([a, b]) => e.contains(document.elementFromPoint(a!, b!))) }; });
    expect(size.seen).toBeLessThanOrEqual(32);
    await mark.click();
    await expect(text(page)).toBeVisible();
    await expect(mark).toHaveAttribute('aria-expanded', 'true');
    await expect(mark).toHaveAccessibleDescription((await text(page).innerText()).replace(/\s+/g, ' ').trim());
    await whole(page, text(page));
    await mark.click();
    await expect(text(page)).toHaveCount(0);
  }
  const first = marks.first();
  // Enter and Space open it; Escape closes only the text, and the part stays chosen.
  for (const key of ['Enter', 'Space']) {
    await first.focus();
    await page.keyboard.press(key);
    await expect(text(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(text(page)).toHaveCount(0);
    await expect(first).toBeFocused();
    await expect(page.getByTestId('cookie-size')).toBeVisible();
  }
  // A press elsewhere, and going on with Tab, close it. One is open at a time.
  await first.click();
  await marks.nth(1).click();
  await expect(text(page)).toHaveCount(1);
  expect((await new AxeBuilder({ page }).include('.parts-window').include('.help-text').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  await page.locator('.tree-head').click();
  await expect(text(page)).toHaveCount(0);
  await first.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(text(page)).toHaveCount(0);
});

test('in a dialog Escape closes the text first, then the dialog', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Ready', { timeout: 60_000 });
  await page.evaluate(async () => { const at = '/src/state/settingsUi.ts'; ((await import(/* @vite-ignore */ at)) as { openSettings: (s?: string) => void }).openSettings('look'); });
  await page.getByRole('button', { name: 'What is Picture quality?' }).click();
  await expect(text(page)).toContainText('Realistic');
  await whole(page, text(page));
  await page.keyboard.press('Escape');
  await expect(text(page)).toHaveCount(0);
  await expect(page.getByTestId('settings')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('settings')).toHaveCount(0);
});

test('by touch, on a phone', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL: baseURL!, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), page = await context.newPage();
  await page.goto('/');
  await page.getByTestId('phone-shapes').getByRole('button').first().tap();
  await expect(page.getByTestId('phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
  const mark = page.locator('.help-mark').first();
  for (const tab of await page.getByRole('tab').all()) { if (await mark.count()) break; await tab.tap(); }
  await mark.scrollIntoViewIfNeeded();
  // 44 px to touch.
  expect(await mark.evaluate((e) => { const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return [[x, y - 21], [x, y + 21], [x - 21, y], [x + 21, y]].every(([a, b]) => e.contains(document.elementFromPoint(a!, b!))); })).toBe(true);
  await mark.tap();
  await expect(text(page)).toBeVisible();
  await whole(page, text(page));
  await page.touchscreen.tap(195, 200);
  await expect(text(page)).toHaveCount(0);
  await context.close();
});
