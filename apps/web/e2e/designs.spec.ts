/** W-38 "My designs": kept by themselves, opened again, copied, deleted, never overwritten. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 768 } });
test.setTimeout(120_000);
const errors: string[] = [];
test.beforeEach(({ context }) => {
  errors.length = 0;
  context.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

type Cs = {
  docStore: { project: { rootIds: string[]; nodes: Record<string, { name: string; kind: string }> } };
  kernel: { whenIdle(): Promise<void> };
  actions: { renameProject(n: string): void };
  commands: { addPrimitive(s: unknown, kind: string, o: object): string };
};
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
async function start(page: Page, theme: 'light' | 'dark' = 'light') {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as { __charmStudio?: Cs }).__charmStudio?.kernel);
}
const count = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: Cs }).__charmStudio.docStore.project.rootIds.length);
const box = (page: Page) => page.evaluate(() => { const cs = (window as unknown as { __charmStudio: Cs }).__charmStudio; cs.commands.addPrimitive(cs.docStore, 'box', { params: { width: 20 } }); });
const rename = (page: Page, n: string) => page.evaluate((x) => (window as unknown as { __charmStudio: Cs }).__charmStudio.actions.renameProject(x), n);
async function heart(page: Page) {
  await page.getByTestId('welcome-shape').click();
  await page.getByTestId('studio-shape-heart').click();
  await page.getByTestId('studio-create').click({ timeout: 30_000 });
  await expect.poll(() => count(page)).toBe(2);
}
async function menu(page: Page, item: 'new-project' | 'open') {
  // A part that was just added may still be moved to a free place, and any change to the design closes the menu.
  await expect(async () => {
    if (!(await page.getByTestId(item).isVisible()) && await page.getByTestId('project-menu').isVisible()) await page.getByTestId('project-menu').click();
    await page.getByTestId(item).click({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
}
const cards = (page: Page) => page.getByTestId('design-card');
async function fits(page: Page) {
  expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('.designs-body, .welcome')].filter((e) => e.scrollWidth > e.clientWidth + 1).length)).toBe(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}

for (const theme of ['light', 'dark'] as const) {
  test(`a design left behind is a picture on the start screen, and opens again (${theme})`, async ({ page }) => {
    let asked = 0;
    page.on('dialog', (d) => { asked++; void d.accept(); });
    await start(page, theme);
    await heart(page);
    // At once, before anything was saved by itself: nothing is asked and nothing is lost.
    await menu(page, 'new-project');
    await expect(page.getByTestId('welcome')).toBeVisible();
    await expect(page.getByTestId('welcome-design')).toHaveCount(1);
    await expect(page.getByTestId('welcome-design')).toContainText('Heart');
    await fits(page);
    await shot(page, `designs-welcome-${theme}`);

    await page.getByTestId('welcome-design').click();
    await expect.poll(() => count(page)).toBe(2);
    await box(page);
    await rename(page, 'Wedding hearts');
    await menu(page, 'new-project');
    await expect(page.getByTestId('welcome-design')).toHaveCount(1); // the same design, changed
    await page.getByTestId('welcome-name').click();
    await page.getByTestId('text-content').fill('Emma');
    await page.getByTestId('text-apply').click({ timeout: 60_000 });
    await expect.poll(() => count(page)).toBe(2);

    await menu(page, 'open');
    await expect(cards(page)).toHaveCount(2);
    await expect(cards(page).first()).toContainText('Open now');
    await expect(cards(page).nth(1)).toContainText('Wedding hearts');
    await expect(cards(page).nth(1)).toContainText('1 stamp, 1 cutter and 1 more');
    await fits(page);
    await shot(page, `designs-page-${theme}`);

    await page.getByRole('button', { name: 'Make a copy of Wedding hearts' }).click();
    await expect(cards(page)).toHaveCount(3);
    // It is open in a tab, so it cannot be deleted from here before that tab is closed.
    await expect(page.getByRole('button', { name: 'Delete Wedding hearts', exact: true })).toHaveCount(0);
    // The button is there and says why.
    const open = cards(page).filter({ hasText: 'Open in another tab' }).getByTestId('design-open-no-delete');
    await expect(open).toHaveAttribute('aria-disabled', 'true');
    await open.click({ force: true });
    await expect(page.getByText('Close its tab first, then you can delete it.').first()).toBeVisible();
    await expect(cards(page)).toHaveCount(3);
    await page.getByTestId('doc-tab').filter({ hasText: 'Wedding hearts' }).getByTestId('doc-close').click();
    await menu(page, 'open');
    await page.getByRole('button', { name: 'Delete Wedding hearts', exact: true }).click();
    await expect(cards(page)).toHaveCount(2);
    expect(asked).toBe(1); // only the delete
    await page.getByRole('button', { name: 'Open Wedding hearts copy' }).click();
    await expect(page.getByTestId('designs-page')).toHaveCount(0);
    await expect.poll(() => count(page)).toBe(3);
  });
}

test('a reload goes on with the same design; two windows never overwrite each other', async ({ page, context }) => {
  await start(page);
  await heart(page);
  await menu(page, 'open');
  await expect(cards(page)).toHaveCount(1);
  await page.reload();
  await expect.poll(() => count(page)).toBe(2);
  await box(page);
  await menu(page, 'open');
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toContainText('1 more');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('designs-page')).toHaveCount(0);

  // The box finds a free place, which is kept too, before the other window opens the design.
  await page.waitForTimeout(3000);
  const other = await context.newPage();
  await start(other);
  await other.getByTestId('welcome-design').click();
  await expect.poll(() => count(other)).toBe(3);
  await box(other);
  await menu(other, 'open');
  await expect(cards(other)).toContainText('2 more');
  // The message goes after a few seconds, so it is awaited from the change on, not after the menu.
  const told = expect(page.locator('body')).toContainText('Both are in My designs', { timeout: 60_000 });
  await box(page);
  await box(page);
  await menu(page, 'open');
  await expect(cards(page)).toHaveCount(2);
  await told;
  await expect(cards(page).filter({ hasText: '3 more' })).toContainText('Open now');
  await expect(cards(page).filter({ hasText: '2 more' })).toHaveCount(1);
});

test('with no designs it leads to the start; copies count; while choosing several nothing else is offered', async ({ page }) => {
  await start(page);
  await menu(page, 'open');
  await expect(page.getByTestId('designs-none')).toBeVisible();
  // The page lies over every step of the cookie, and is none of them.
  await expect(page.locator('[data-testid^="flow-"][aria-current="step"]')).toHaveCount(0);
  await page.getByTestId('designs-start').click();
  await expect(page.getByTestId('designs-page')).toHaveCount(0);
  await expect(page.getByTestId('welcome')).toBeVisible();
  await heart(page);
  await menu(page, 'open');
  await expect(cards(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Make a copy of Heart', exact: true }).click();
  await expect(cards(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Make a copy of Heart copy', exact: true }).click();
  await expect(cards(page).filter({ hasText: 'Heart copy 2' })).toHaveCount(1);
  await page.getByTestId('designs-choose').click();
  await expect(page.getByTestId('designs-open-file')).toHaveCount(0);
  await page.getByTestId('designs-cancel').click();
  await expect(page.getByTestId('designs-open-file')).toBeVisible();
});

test('a file opens from the page, and is only kept once it changes', async ({ page }) => {
  await start(page);
  await heart(page);
  await menu(page, 'open');
  await expect(cards(page)).toHaveCount(1);
  const saved = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('web-cad-designs'); r.onsuccess = () => ok(r.result); });
    const all = await new Promise<{ text: string }[]>((ok) => { const r = db.transaction('data').objectStore('data').getAll(); r.onsuccess = () => ok(r.result as { text: string }[]); });
    db.close();
    return all[0]!.text;
  });
  await page.getByTestId('designs-open-input').setInputFiles({ name: 'Heart.wcad', mimeType: 'application/json', buffer: Buffer.from(saved) });
  await expect(page.getByTestId('designs-page')).toHaveCount(0);
  await page.waitForTimeout(1500); // longer than it takes to save by itself
  await menu(page, 'open');
  await expect(cards(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await box(page);
  await menu(page, 'open');
  await expect(cards(page)).toHaveCount(2);
});

test('when the browser cannot keep designs, it says so and asks before anything is lost', async ({ page }) => {
  await page.addInitScript(() => {
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name: string, v?: number) => { if (name === 'web-cad-designs') throw new DOMException('no room', 'QuotaExceededError'); return open(name, v); };
  });
  const asked: string[] = [];
  page.on('dialog', (d) => { asked.push(d.message()); void d.dismiss(); });
  await start(page);
  await heart(page);
  // A new design is a tab of its own, so only closing one can lose anything.
  await menu(page, 'new-project');
  await expect.poll(() => count(page)).toBe(0);
  expect(asked).toEqual([]);
  await page.getByTestId('doc-name').first().click();
  await expect.poll(() => count(page)).toBe(2);
  await page.getByTestId('doc-close').first().click();
  await expect.poll(() => asked.length).toBe(1);
  expect(asked[0]).toContain('will be lost');
  expect(await count(page)).toBe(2);
  await expect(page.locator('body')).toContainText('could not be kept in My designs');
  await menu(page, 'open');
  await expect(page.getByTestId('designs-none')).toBeVisible();
});

test('a design gets another name where it stands, also while it is open in a tab', async ({ page }) => {
  await start(page);
  await heart(page);
  await menu(page, 'open');
  await page.getByRole('button', { name: 'Make a copy of Heart', exact: true }).click();
  await expect(cards(page)).toHaveCount(2);
  const card = (name: string) => cards(page).filter({ has: page.locator('strong', { hasText: new RegExp(`${name}$`) }) }), names = () => cards(page).locator('strong').evaluateAll((all) => all.map((e) => e.getAttribute('title')).sort());
  const give = async (from: string, to: string) => { await card(from).getByTestId('design-rename').click(); await expect(page.getByTestId('design-name')).toBeFocused(); await page.keyboard.type(to); };
  // Escape leaves the name, and the page stays.
  await give('Heart copy', 'Nothing');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('design-name')).toHaveCount(0);
  expect(await names()).toEqual(['Heart', 'Heart copy']);
  // One that is in no tab.
  await give('Heart copy', 'For the bakery');
  await fits(page);
  await page.keyboard.press('Enter');
  await expect.poll(names).toEqual(['For the bakery', 'Heart']);
  await expect(card('For the bakery').getByTestId('design-rename')).toBeFocused();
  // The one on screen: its tab has the name too, and Undo of that design takes it back.
  await give('Heart', 'Big heart');
  await page.getByTestId('design-name-save').click();
  await expect.poll(names).toEqual(['Big heart', 'For the bakery']);
  await expect(page.getByTestId('doc-tab')).toContainText('Big heart');
  // One in another tab.
  await page.getByRole('button', { name: 'Open For the bakery' }).click();
  await expect(page.getByTestId('doc-tab')).toHaveCount(2);
  await menu(page, 'open');
  await give('Big heart', 'Small heart');
  await page.keyboard.press('Enter');
  await expect.poll(names).toEqual(['For the bakery', 'Small heart']);
  await expect(page.getByTestId('doc-tab').filter({ hasText: 'Small heart' })).toHaveCount(1);
  // All of it is there after a reload.
  await page.reload();
  await menu(page, 'open');
  await expect.poll(names).toEqual(['For the bakery', 'Small heart']);
  await page.getByRole('button', { name: /Small heart$/ }).first().click();
  await expect.poll(() => count(page)).toBe(2);
});
