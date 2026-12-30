/** The dough helper (W-34) as a first-time user, on a computer and on a phone, in light and in dark. */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { scan, unusable } from './phoneUse';
import { setTheme } from './theme';

test.use({ storageState: { cookies: [], origins: [] }, actionTimeout: 20_000 });
test.setTimeout(Number(process.env.CAP_MS ?? 180_000));

type W = { __charmStudio: { kernel: { whenIdle(): Promise<unknown> }; docStore: { undoStack: unknown[]; project: { nodes: Record<string, { id: string; kind: string; artwork?: { text?: { capHeightMm: number } | null } }> } }; actions: { setSelection(ids: string[]): void; undo(): void }; useApp: { getState(): { project: unknown; resultsProject: unknown; results: Map<string, { info?: { widthMm?: number; depthMm?: number } }> } } } };
const id = (page: Page, t: string) => page.getByTestId(t);
/** The longer way across of the finished stamp, once everything is built. */
const stampMm = (page: Page) => page.evaluate(async () => {
  const cs = (window as unknown as W).__charmStudio;
  for (let k = 0; k < 600; k++) {
    await cs.kernel.whenIdle();
    const s = cs.useApp.getState();
    if (s.resultsProject === s.project) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  const n = Object.values(cs.docStore.project.nodes).find((x) => x.kind === 'stamp')!, i = cs.useApp.getState().results.get(n.id)!.info!;
  return Math.max(i.widthMm!, i.depthMm!);
});
const steps = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.docStore.undoStack.length);
const choose = (page: Page, kind: string) => page.evaluate((k) => {
  const cs = (window as unknown as W).__charmStudio;
  cs.actions.setSelection(Object.values(cs.docStore.project.nodes).filter((n) => n.kind === k).map((n) => n.id));
}, kind);
async function type(page: Page, field: string, value: string) {
  await id(page, field).fill(value);
  await id(page, field).press('Enter');
}
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
/** No word that only an engineer uses. */
const plain = async (page: Page) => expect(await page.locator('.dough').innerText()).not.toMatch(/deboss|emboss|backing|relief|contour|silhouette|recess|geometry|threshold|clearance/i);

/** A ready-made cookie on the computer, with the card open. */
async function onComputer(page: Page) {
  await page.goto('/');
  await expect(id(page, 'kernel-status')).toContainText('Ready', { timeout: 60_000 });
  await id(page, 'welcome-name').click();
  await id(page, 'text-content').fill('Mia');
  await id(page, 'text-apply').click();
  await expect(id(page, 'words-content')).toHaveValue('Mia', { timeout: 30_000 });
}
/** A round cookie with a bar as its picture. */
async function round(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as W).__charmStudio?.kernel);
  await page.evaluate(() => {
    const cs = (window as unknown as { __charmStudio: { commands: { addCookieSet(s: unknown, o: unknown): { stampId: string } }; docStore: unknown; actions: { setSelection(ids: string[]): void } } }).__charmStudio;
    const outer = Array.from({ length: 120 }, (_, i) => [32.5 * Math.cos((i * Math.PI) / 60), 32.5 * Math.sin((i * Math.PI) / 60)]);
    const r = cs.commands.addCookieSet(cs.docStore, { name: 'Round', artwork: { detail: [{ outer: [[-14, -1], [14, -1], [14, 1], [-14, 1]], holes: [] }], silhouette: [{ outer, holes: [] }], source: null }, stampSettings: { backingClearanceMm: 0 } });
    cs.actions.setSelection([r.stampId]);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`computer, ${theme}`, () => {
    test.use({ viewport: { width: 1280, height: 800 } });
    test('thickness, a test cookie, one button, and the same again after a reload', async ({ page }) => {
      await round(page);
      await setTheme(page, theme);
      const before = await stampMm(page), undo = await steps(page);
      // The cutter cuts 0.35 mm more on each side than the stamp is large.
      const baked = `Your cookie will be about ${Math.round(((before + 0.7) * 83) / 70)} mm`;
      // Folded, with its value beside its name.
      await expect(id(page, 'section-simple-dough')).toContainText('Usual, 6 mm');
      await id(page, 'section-simple-dough').click();
      const findings = id(page, 'dough-findings');
      await expect(findings).toContainText('The cutter reaches through.');
      await expect(findings).toContainText('Enough dough stays under the picture.');
      await expect(findings).toContainText('Fine lines should show.');
      await expect(id(page, 'dough-rules')).toContainText('not tested');
      await expect(id(page, 'dough-baking')).toHaveCount(0);
      await id(page, 'dough-thickness').scrollIntoViewIfNeeded();
      await shot(page, `computer-${theme}-1-usual`);
      await id(page, 'dough-thin').click();
      await expect(findings).toContainText('The picture could press through.');
      await shot(page, `computer-${theme}-2-thin`);
      await id(page, 'dough-thick').click();
      await expect(findings).not.toContainText('press through');

      await id(page, 'dough-baking-on').check();
      await expect(id(page, 'dough-unknown')).toContainText('Bake one cookie');
      await expect(id(page, 'dough-result')).toHaveCount(0);
      await type(page, 'dough-before', '70');
      await type(page, 'dough-after', '83');
      await expect(id(page, 'dough-result')).toHaveText(baked);
      await expect(id(page, 'dough-estimate')).toContainText('An estimate');
      await expect(id(page, 'dough-apply')).toHaveCount(0);
      expect(await stampMm(page)).toBe(before);
      expect(await steps(page), 'nothing in the design has changed').toBe(undo);

      await type(page, 'dough-wanted', '65');
      await expect(id(page, 'dough-apply')).toHaveText('Make the cutter 55 mm');
      expect(await stampMm(page), 'not before the button is pressed').toBe(before);
      await id(page, 'dough-apply').scrollIntoViewIfNeeded();
      await shot(page, `computer-${theme}-3-offer`);
      await plain(page);
      expect((await new AxeBuilder({ page }).include('.dough').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
      expect(await page.locator('.dough').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
      // No name or "?" lies over the box of its number.
      expect(await page.locator('.dough .field').evaluateAll((all) => all.filter((f) => [...f.querySelectorAll('.field-label, .field-label .help-mark')].some((l) => l.getBoundingClientRect().right > f.querySelector('.field-input')!.getBoundingClientRect().left + 0.5)).map((f) => f.textContent))).toEqual([]);
      await id(page, 'dough-apply').click();
      await expect(id(page, 'dough-result')).toHaveText('Your cookie will be about 65 mm');
      await expect(id(page, 'dough-apply')).toHaveCount(0);
      expect(await stampMm(page)).toBeCloseTo(54.1, 1);
      expect(await steps(page)).toBe(undo + 1);
      await page.keyboard.press('Control+z');
      await expect(id(page, 'dough-result')).toHaveText(baked);
      expect(await stampMm(page)).toBeCloseTo(before, 6);

      // Opened again: the recipe, its sizes and the thickness are there.
      await page.reload();
      await expect(id(page, 'kernel-status')).toContainText('Ready', { timeout: 60_000 });
      // The design comes back a moment after "Ready". Without it this fails.
      await expect.poll(() => page.evaluate(() => Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).filter((n) => n.kind === 'stamp').length), { timeout: 30_000 }).toBe(1);
      await stampMm(page);
      await choose(page, 'cutter');
      await expect(id(page, 'dough-thick')).toHaveAttribute('aria-checked', 'true');
      await expect(id(page, 'dough-before')).toHaveValue('70');
      await expect(id(page, 'dough-after')).toHaveValue('83');
      await expect(id(page, 'dough-result')).toHaveText(baked);
    });
  });

  test.describe(`phone, ${theme}`, () => {
    test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    test('the same with a finger', async ({ page }) => {
      await page.goto('/');
      await setTheme(page, theme);
      await id(page, 'phone-shapes').getByRole('button', { name: 'Pumpkin', exact: true }).tap();
      await expect(id(page, 'phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
      const before = await stampMm(page);
      await id(page, 'phone-dough').locator('summary').tap();
      await expect(id(page, 'dough-findings')).toContainText('The cutter reaches through.');
      await id(page, 'dough-thickness').scrollIntoViewIfNeeded();
      await shot(page, `phone-${theme}-1-thickness`);
      await id(page, 'dough-baking-on').check();
      await type(page, 'dough-before', '70');
      await type(page, 'dough-after', '83');
      await expect(id(page, 'dough-result')).toContainText('Your cookie will be about');
      await type(page, 'dough-wanted', '65');
      await expect(id(page, 'dough-apply')).toHaveText('Make the cutter 55 mm');
      expect(await stampMm(page)).toBe(before);
      await id(page, 'dough-apply').scrollIntoViewIfNeeded();
      await shot(page, `phone-${theme}-2-offer`);
      await plain(page);
      expect(await unusable(page)).toEqual([]);
      await scan(page);
      await id(page, 'dough-apply').tap();
      await expect(id(page, 'dough-result')).toHaveText('Your cookie will be about 65 mm', { timeout: 60_000 });
      await expect(id(page, 'dough-apply')).toHaveCount(0);
      expect(await stampMm(page)).toBeCloseTo(54.1, 0);
    });
  });
}

test.describe('recipes and words', () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test('several recipes, a new name, and Delete with Undo', async ({ page }) => {
    await round(page);
    const cut = (await stampMm(page)) + 0.7, says = (after: number) => `Your cookie will be about ${Math.round((cut * after) / 70)} mm`;
    await id(page, 'section-simple-dough').click();
    await id(page, 'dough-baking-on').check();
    const menu = async (item: string) => { await id(page, 'dough-more').click(); await id(page, item).click(); };
    const name = async (text: string) => { await id(page, 'dough-name').fill(text); await id(page, 'dough-name').press('Enter'); };
    const recipe = id(page, 'dough-recipe').locator('option:checked');
    await menu('dough-rename');
    await name('Butter');
    await type(page, 'dough-before', '70');
    await type(page, 'dough-after', '83');
    await menu('dough-new');
    await name('Ginger');
    await expect(recipe).toHaveText('Ginger');
    await expect(id(page, 'dough-before')).toHaveValue('');
    await type(page, 'dough-before', '70');
    await type(page, 'dough-after', '7.5');
    await expect(id(page, 'dough-after')).toHaveAttribute('aria-invalid', 'true');
    await type(page, 'dough-after', '20');
    await expect(id(page, 'dough-odd')).toContainText('measure again');
    await type(page, 'dough-after', '72');
    await expect(id(page, 'dough-result')).toHaveText(says(72));
    await id(page, 'dough-recipe').selectOption({ label: 'Butter' });
    await expect(id(page, 'dough-result')).toHaveText(says(83));
    await menu('dough-delete');
    await expect(recipe).toHaveText('Ginger');
    await expect(id(page, 'dough-recipe').locator('option')).toHaveCount(1);
    await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
    await expect(recipe).toHaveText('Butter');
    await expect(id(page, 'dough-after')).toHaveValue('83');
    await shot(page, 'computer-recipes');
  });

  test('a name gets letters of the right height, in one step', async ({ page }) => {
    await onComputer(page);
    await choose(page, 'stamp');
    const before = await stampMm(page), undo = await steps(page);
    await id(page, 'section-simple-dough').click();
    await id(page, 'dough-baking-on').check();
    await type(page, 'dough-before', '50');
    await type(page, 'dough-after', '60');
    const wanted = Math.round(before * 1.5);
    await type(page, 'dough-wanted', String(wanted));
    await id(page, 'dough-apply').click();
    await expect(id(page, 'dough-result')).toHaveText(`Your cookie will be about ${wanted} mm`, { timeout: 60_000 });
    // The gap of 0.35 mm on each side is not in the stamp.
    expect(Math.abs((await stampMm(page)) + 0.7 - wanted / 1.2)).toBeLessThan(0.2);
    expect(await steps(page)).toBe(undo + 1);
  });
});

/** A cookie whose picture has many small lines, so that its new size takes a moment to work out. */
async function rich(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as W).__charmStudio?.kernel);
  await page.evaluate(() => {
    const cs = (window as unknown as { __charmStudio: { commands: { addCookieSet(s: unknown, o: unknown): { stampId: string } }; docStore: unknown; actions: { setSelection(ids: string[]): void } } }).__charmStudio;
    const ring = (x: number, y: number, r: number, n: number, wave = 0) => Array.from({ length: n }, (_, i) => {
      const a = (i * 2 * Math.PI) / n, q = r + wave * Math.sin(a * 30);
      return [x + q * Math.cos(a), y + q * Math.sin(a)];
    });
    const detail: unknown[] = [];
    for (let x = -20; x <= 20; x += 5) for (let y = -20; y <= 20; y += 5) if (Math.hypot(x, y) < 24) detail.push({ outer: ring(x, y, 1.8, 160, 0.1), holes: [ring(x, y, 1, 160).reverse()] });
    const r = cs.commands.addCookieSet(cs.docStore, { name: 'Rich', artwork: { detail, silhouette: [{ outer: ring(0, 0, 32, 1500, 0.6), holes: [] }], source: null }, stampSettings: { backingClearanceMm: 0 } });
    cs.actions.setSelection([r.stampId]);
  });
}
for (const place of ['computer', 'phone'] as const) {
  test.describe(`pressed twice, ${place}`, () => {
    test.use(place === 'computer' ? { viewport: { width: 1280, height: 800 } } : { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    test('the size asked for, not a larger one', async ({ page }) => {
      if (place === 'phone') {
        await page.goto('/');
        await id(page, 'phone-shapes').getByRole('button', { name: 'Pumpkin', exact: true }).tap();
        await expect(id(page, 'phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
      } else await rich(page);
      const undo = (await stampMm(page), await steps(page));
      await (place === 'phone' ? id(page, 'phone-dough').locator('summary') : id(page, 'section-simple-dough')).click();
      await id(page, 'dough-baking-on').check();
      await type(page, 'dough-before', '70');
      await type(page, 'dough-after', '83');
      await type(page, 'dough-wanted', place === 'phone' ? '90' : '120');
      const button = id(page, 'dough-apply');
      await expect(button).toBeEnabled();
      await button.scrollIntoViewIfNeeded();
      const box = (await button.boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
      await page.mouse.click(x, y);
      await page.waitForTimeout(200);
      await page.mouse.click(x, y);
      await expect(id(page, 'dough-result')).toHaveText(`Your cookie will be about ${place === 'phone' ? 90 : 120} mm`);
      expect(await stampMm(page)).toBeCloseTo(((place === 'phone' ? 90 : 120) * 70) / 83 - 0.7, 0);
      expect(await steps(page)).toBe(undo + 1);
    });
  });
}
