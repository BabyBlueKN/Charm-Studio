/** W-71: the tab Inventory, its filaments, the table that checks a list, and the CSV. All filaments here are made up or from the catalogue. SHOTS=<folder> saves pictures. */
import { readFileSync } from 'node:fs';
import AxeBuilder, { settle } from './axe';
import { expect, test, type Page } from '@playwright/test';
import { holdStore, letGo, storedList } from './inventoryStore';
import { strFromU8, unzipSync } from 'fflate';
import { fromList, toAdd } from './inventoryUse';
import { scan, unusable } from './phoneUse';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(180_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

const HEAD = 'Brand,Product,Material,Color,Hex,Code,Rolls,Grams per roll,Grams left,Price,Bought on,Shop,Notes';
const LIST = `${HEAD}
Acme,Sunset,PLA,Red and gold,#C12E1F #E0A526,,1,1000,620,,,,
Bambu Lab,PETG HF,PETG,Cream,,,1,1000,,,,,
Bambu Lab,PLA Basic,PLA,Jade White,,10100,3,1000,2350,19.99,2026-12-01,Made-up shop,
Acme,Mystery,,Blue,,,0,1000,,,,,`;
const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await settle(page); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const axe = async (page: Page, where: string) => {
  const r = await new AxeBuilder({ page }).include('.inventory').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`), where).toEqual([]);
};
/** Text or controls that are cut off, too small, or outside the page. */
const misfits = (page: Page) => page.evaluate(() => {
  const out: string[] = [], tab = document.querySelector<HTMLElement>('.inventory')!, body = tab.querySelector<HTMLElement>('.inventory-body')!, bar = document.querySelector<HTMLElement>('.toolbar')!;
  if (body.scrollWidth > body.clientWidth) out.push(`page ${body.scrollWidth} > ${body.clientWidth}`);
  if (bar.scrollWidth > bar.clientWidth + 1) out.push(`top bar ${bar.scrollWidth} > ${bar.clientWidth}`);
  const kids = [...bar.children].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
  kids.forEach((r, i) => { if (i && r.left < kids[i - 1]!.right - 0.5) out.push(`top bar ${i} overlaps`); });
  for (const e of tab.querySelectorAll<HTMLElement>('button, input:not([type=checkbox], [type=file]), strong, small, code, p, h2, .stock-colour > *')) {
    if (!e.checkVisibility() || !e.getClientRects().length) continue;
    const b = e.getBoundingClientRect(), name = e.getAttribute('aria-label') ?? e.innerText.slice(0, 30);
    if (b.left < 0 || b.right > innerWidth + 0.5) out.push(`${name} is outside`);
    if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push(`${name} is cut off`);
    if (e.matches('button:not(.link-btn, .help-mark), input') && b.height < 31.5) out.push(`${name} is ${b.height} high`);
    if (parseFloat(getComputedStyle(e).fontSize) < 12) out.push(`${name} is small`);
  }
  return out;
});
async function start(page: Page) {
  await page.goto('/');
  await id(page, 'tab-inventory').click();
  await expect(id(page, 'stock-none')).toBeVisible();
}
const give = (page: Page, text: string, name = 'list.csv') => id(page, 'stock-file').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
const names = (page: Page) => id(page, 'stock-row').locator('.stock-colour strong, .stock-colour > :first-child').allInnerTexts();
const row = (page: Page, text: string) => id(page, 'stock-row').filter({ hasText: text });

test('from the catalog and by hand; changed, removed, taken back, and there after a reload', async ({ page }) => {
  await start(page);
  await toAdd(page, 'add-hand');
  await id(page, 'filament-search').fill('Bambu PLA Matte');
  await id(page, 'filament-row').filter({ hasText: /^Bambu PLA MattePLA/ }).click();
  await id(page, 'filament-colours').getByRole('button', { name: 'Bambu PLA Matte Plum' }).click();
  await expect(id(page, 'filament-added')).toContainText('to your filaments');
  // One that is in no catalogue.
  await id(page, 'stock-not-listed').click();
  for (const [field, text] of [['brand', 'Acme'], ['product', 'PLA Glow'], ['material', 'PLA'], ['colour', 'Seafoam'], ['hex', '#5fd3b4']] as const) { await id(page, `stock-${field}`).fill(text); await id(page, `stock-${field}`).press('Tab'); }
  await id(page, 'stock-free-add').click();
  await expect(id(page, 'stock-sum')).toHaveText('2 filaments, 2 rolls, 2 kg left');
  const plum = row(page, 'Plum'), sea = row(page, 'Seafoam');
  await expect(plum).toContainText('Bambu Lab');
  await expect(plum).toContainText('#950051');
  await expect(sea).toContainText('#5FD3B4');

  // Rolls and grams go together: whole rolls are full, the rest is the open one.
  await plum.getByTestId('rolls-more').click();
  await expect(plum.getByTestId('stock-left')).toHaveValue('2000');
  await plum.getByTestId('stock-left').fill('1310');
  await plum.getByTestId('stock-left').press('Enter');
  await expect(plum.getByTestId('stock-rolls')).toHaveValue('2');
  await expect(id(page, 'stock-sum')).toHaveText('2 filaments, 3 rolls, 2.3 kg left');
  // A wrong number says so and changes nothing.
  await plum.getByTestId('stock-left').fill('many');
  await plum.getByTestId('stock-left').press('Enter');
  await expect(plum).toContainText('Write how many grams are left');
  await page.keyboard.press('Escape');
  await expect(plum.getByTestId('stock-left')).toHaveValue('1310');

  // The maker's colour stands; the own one can be changed.
  await plum.getByTestId('stock-open').click();
  await expect(plum.getByTestId('stock-maker-hex')).toHaveText('#950051');
  await sea.getByTestId('stock-open').click();
  await expect(sea.getByTestId('stock-own')).toContainText('general PLA settings');
  await sea.getByTestId('stock-hex').fill('#112233');
  await sea.getByTestId('stock-hex').press('Enter');
  await sea.getByTestId('stock-colour').fill('Deep sea');
  await sea.getByTestId('stock-colour').press('Enter');
  const deep = row(page, 'Deep sea');
  await expect(deep).toContainText('#112233');
  await deep.getByTestId('stock-remove').click();
  await expect(id(page, 'stock-row')).toHaveCount(1);
  await expect(id(page, 'stock-done')).toContainText('Removed');
  await id(page, 'stock-undo').click();
  await expect(id(page, 'stock-row')).toHaveCount(2);

  await page.reload();
  await expect(id(page, 'tab-inventory')).toHaveAttribute('aria-selected', 'true');
  await expect(id(page, 'stock-sum')).toHaveText('2 filaments, 3 rolls, 2.3 kg left');
  await id(page, 'stock-search').fill('#112233');
  await expect(id(page, 'stock-row')).toHaveCount(1);
  await id(page, 'stock-search').fill('acme deep');
  await expect(id(page, 'stock-row')).toHaveCount(1);
  await id(page, 'stock-search').fill('nothing like it');
  await expect(page.getByText('Nothing on your list matches')).toBeVisible();
});

test('a CSV opens through the check, PLA first, and goes out the same', async ({ page }) => {
  await start(page);
  await give(page, `${LIST}\nAcme,Broken,PLA,Gray,,,many,1000,,,,,`);
  await expect(id(page, 'check-row')).toHaveCount(4);
  await expect(id(page, 'stock-check')).toContainText('Line 6 is left out');
  // Nothing is on the list before it is agreed to.
  expect(await storedList(page)).toBeNull();
  await id(page, 'check-add').click();
  await expect(id(page, 'stock-sum')).toHaveText('4 filaments, 5 rolls, 4 kg left');
  expect((await names(page)).map((n) => n.split('\n')[0])).toEqual(['Red and gold', 'Jade White', 'Cream', 'Blue']);
  await expect(row(page, 'Blue')).toContainText('Used up');
  const saved = page.waitForEvent('download');
  await id(page, 'stock-add').click();
  await id(page, 'save-csv').click();
  const text = readFileSync(await (await saved).path(), 'utf8');
  expect(text.startsWith(`\uFEFF${HEAD}\r\n`)).toBe(true);
  expect(text).toContain('Acme,Sunset,PLA,Red and gold,#C12E1F #E0A526,,1,1000,620,,,,\r\n');
  // Opened again it changes nothing.
  await give(page, text);
  await expect(id(page, 'check-had')).toHaveCount(4);
  await id(page, 'check-add').click();
  await expect(id(page, 'stock-sum')).toHaveText('4 filaments, 5 rolls, 4 kg left');
});

test('an order is read into the table: what is unsure is marked and off, all can be put right, more rolls add up', async ({ page }) => {
  await start(page);
  await fromList(page, 'Bambu PLA Matte Plum');
  await toAdd(page, 'add-text');
  await id(page, 'mine-text').fill('Bambu PLA Matte Plum x2\nUnicorn PLA Rainbow x2\nPETG HF Black');
  await id(page, 'mine-read').click();
  const rows = id(page, 'check-row'), plum = rows.filter({ hasText: 'Plum' }), odd = rows.filter({ hasText: 'Rainbow' });
  await expect(rows).toHaveCount(3);
  await expect(plum).toContainText('Already on your list: 1 roll, then 3.');
  await expect(odd.getByTestId('check-unsure')).toBeVisible();
  await expect(odd.getByTestId('check-on')).not.toBeChecked();
  await expect(id(page, 'check-add')).toHaveText('Add 2 filaments');
  // The columns say what they are, a color nobody knows is not a value, and the note leads to the fields.
  await expect(id(page, 'stock-check').locator('.stock-top')).toContainText('Grams left');
  await expect(odd).not.toContainText('#9E9E9E');
  await odd.getByTestId('check-write').click();
  await expect(odd.getByTestId('check-write')).toHaveCount(0);
  await odd.getByTestId('stock-brand').fill('Unicorn');
  await odd.getByTestId('stock-brand').press('Tab');
  await expect(odd.getByTestId('check-on')).toBeChecked();
  await rows.filter({ hasText: 'PETG HF' }).getByTestId('check-on').uncheck();
  await id(page, 'check-add').click();
  await expect(id(page, 'stock-sum')).toHaveText('2 filaments, 5 rolls, 5 kg left');
  await id(page, 'stock-undo').click();
  await expect(id(page, 'stock-sum')).toHaveText('1 filament, 1 roll, 1 kg left');
});

test('a filament that no catalog knows can be chosen for a cookie and is in the saved project', async ({ page }) => {
  await start(page);
  await give(page, `${HEAD}\nAcme,Glow in the garden,PLA,Seafoam,#5FD3B4,,1,1000,,,,,`);
  await id(page, 'check-add').click();
  type W = { __charmStudio: { kernel: { whenIdle(): Promise<void> }; pages: { openImport(o: object): void }; docStore: { project: { nodes: Record<string, { id: string; kind: string }> } }; actions: { setSelection(ids: string[]): void } } };
  await id(page, 'tab-cookie').click();
  await page.evaluate((s) => (window as unknown as W).__charmStudio.pages.openImport({ file: new File([s], 'goat.svg', { type: 'image/svg+xml' }), autoAdd: true }), readFileSync('../../fixtures/artwork/goat.svg', 'utf8'));
  await page.waitForFunction(() => Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).some((n) => n.kind === 'cutter'), undefined, { timeout: 90_000 });
  await page.evaluate(async () => { const cs = (window as unknown as W).__charmStudio; await cs.kernel.whenIdle(); cs.actions.setSelection(Object.values(cs.docStore.project.nodes).filter((n) => n.kind === 'stamp').map((n) => n.id)); });
  await id(page, 'section-simple-colour').click();
  await id(page, 'colour-filament').click();
  const groups = id(page, 'filament-groups');
  await expect(groups.locator('[data-finish*="#5FD3B4"]')).toBeVisible();
  await groups.getByRole('button', { name: /Seafoam/ }).click();
  await expect(id(page, 'filament-chosen')).toContainText('Acme Glow in the garden');
  await page.getByRole('button', { name: /Save for printing/ }).first().click();
  await id(page, 'export-quality-fine').click();
  await expect(id(page, 'export-3mf')).toBeEnabled({ timeout: 60_000 });
  const saved = page.waitForEvent('download');
  await id(page, 'export-3mf').click();
  const cfg = JSON.parse(strFromU8(unzipSync(readFileSync(await (await saved).path()))['Metadata/project_settings.config']!)) as Record<string, string[]>;
  expect([cfg.filament_colour, cfg.filament_type]).toEqual([['#5FD3B4'], ['PLA']]);
  expect(cfg.filament_settings_id![0]).toMatch(/^Generic PLA/);
});

for (const theme of ['light', 'dark'] as const) test(`every width, large text and wide letters, ${theme}`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
  await start(page);
  await axe(page, 'empty');
  await give(page, LIST);
  await id(page, 'check-add').click();
  const views = {
    list: async () => { await expect(id(page, 'stock-row')).toHaveCount(4); },
    open: async () => { await row(page, 'Red and gold').getByTestId('stock-open').click(); },
    check: async () => { await toAdd(page, 'add-text'); await id(page, 'mine-text').fill('PLA Matte Plum x2\nUnicorn PLA Rainbow\nPLA Basic Jade White'); await id(page, 'mine-read').click(); await expect(id(page, 'check-row')).toHaveCount(3); await id(page, 'check-row').first().getByTestId('check-open').click(); },
    free: async () => { await id(page, 'check-back').click(); await id(page, 'stock-back').click(); await toAdd(page, 'add-hand'); await id(page, 'stock-not-listed').click(); },
  };
  for (const [name, go] of Object.entries(views)) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await go();
    for (const letters of ['normal', 'wide']) {
      const wide = letters === 'wide' ? await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' }) : null;
      // 1152 px is a screen of 1440 at 125 %, 768 one of 960.
      for (const width of [768, 1024, 1152, 1280, 1440]) {
        await page.setViewportSize({ width, height: 768 });
        // The bar over the page measures itself in the frame after the window changed.
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        expect(await misfits(page), `${name} ${letters} ${width}`).toEqual([]);
        if (width === 768 || width === 1440) await shot(page, `inventory-${name}-${letters}-${width}-${theme}`);
      }
      await wide?.evaluate((e) => (e as Element).remove());
    }
    await axe(page, name);
  }
});

test('a click on the name opens a row; what was not found has no columns; Back goes one page back', async ({ page }) => {
  await start(page);
  await fromList(page, 'Bambu PLA Matte Plum');
  const plum = row(page, 'Plum');
  await plum.locator('.stock-name').click();
  await expect(plum.getByTestId('stock-open')).toHaveAttribute('aria-expanded', 'true');
  await expect(plum.getByLabel('Name', { exact: true })).toHaveValue('PLA Matte');
  await plum.locator('.stock-colour').click();
  await expect(plum.getByTestId('stock-open')).toHaveAttribute('aria-expanded', 'false');
  await id(page, 'stock-search').fill('zzz');
  await expect(id(page, 'stock-row')).toHaveCount(0);
  await expect(page.locator('.stock-top')).toHaveCount(0);
  await id(page, 'stock-search').fill('');
  await toAdd(page, 'add-hand');
  await id(page, 'stock-not-listed').click();
  await expect(page.getByRole('heading', { name: 'Write it yourself' })).toBeVisible();
  await id(page, 'stock-back').click();
  await expect(id(page, 'stock-catalogue')).toBeVisible();
  await id(page, 'stock-back').click();
  await expect(id(page, 'stock-list')).toBeVisible();
});

test('with the keyboard alone', async ({ page }) => {
  await start(page);
  // The ways to add are cards while there is nothing yet.
  await id(page, 'add-picture').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(id(page, 'mine-text')).toBeFocused();
  await page.keyboard.type('PLA Matte Plum');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(id(page, 'stock-check')).toBeVisible();
  await id(page, 'check-add').focus();
  await page.keyboard.press('Enter');
  // The table before has the same buttons.
  await expect(id(page, 'stock-list')).toBeVisible();
  await id(page, 'rolls-more').focus();
  await page.keyboard.press('Space');
  await expect(id(page, 'stock-rolls')).toHaveValue('2');
  // Keys typed here never reach the design behind it.
  await id(page, 'stock-search').fill('');
  await id(page, 'stock-search').press('Delete');
  await expect(id(page, 'stock-row')).toHaveCount(1);
  // And a menu once there is a list.
  await id(page, 'stock-add').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(id(page, 'mine-text')).toBeFocused();
});

test('while there is nothing, the ways to add are all in sight; Undo is for the last thing, also for rolls and grams', async ({ page }) => {
  await start(page);
  await expect(id(page, 'stock-none').getByRole('listitem')).toHaveCount(5);
  await expect(id(page, 'stock-add')).toHaveCount(0);
  await give(page, LIST);
  await id(page, 'check-add').click();
  const white = row(page, 'Jade White'), done = id(page, 'stock-done'), top = () => id(page, 'stock-list').evaluate((e) => Math.round(e.getBoundingClientRect().top));
  await row(page, 'Cream').getByTestId('stock-open').click();
  await id(page, 'stock-remove').click();
  await expect(done).toContainText('Removed');
  // What came after the removal is what Undo takes back.
  await white.getByTestId('rolls-more').click();
  await expect(done).toContainText('Jade White: 4 rolls.');
  await id(page, 'stock-undo').click();
  await expect(white.getByTestId('stock-rolls')).toHaveValue('3');
  await expect(id(page, 'stock-row')).toHaveCount(3);
  await white.getByTestId('stock-left').fill('1200');
  await white.getByTestId('stock-left').press('Enter');
  await expect(done).toContainText('Jade White: 1200 g left.');
  await id(page, 'stock-undo').click();
  await expect(white.getByTestId('stock-left')).toHaveValue('2350');
  await expect(done).toBeEmpty();
  // The button that was pressed stays under the pointer.
  for (const width of [1440, 1280, 1024, 768]) {
    await page.setViewportSize({ width, height: 800 });
    const was = await top();
    await white.getByTestId('rolls-more').click();
    await expect(done).toContainText('4 rolls');
    expect(await top(), `the list moved at ${width}`).toBe(was);
    await id(page, 'stock-undo').click();
    await expect(done).toBeEmpty();
  }
});

test('the catalog fits the window: the page itself never scrolls, and no color lies below the edge', async ({ page }) => {
  await start(page);
  await toAdd(page, 'add-hand');
  await expect(id(page, 'filament-row').first()).toBeVisible({ timeout: 30_000 });
  for (const [width, height] of [[1440, 900], [1280, 720]] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => { const b = document.querySelector('.inventory-body')!; return b.scrollHeight - b.clientHeight; }), `the page scrolls at ${width}`).toBeLessThanOrEqual(1);
    await expect(page.locator('.filament-credit')).toBeInViewport({ ratio: 1 });
    expect((await id(page, 'filament-list').boundingBox())!.height).toBeGreaterThan(250);
    if (height === 900) expect(await page.locator('.filament-detail').evaluate((e) => e.scrollHeight - e.clientHeight), 'colors below the edge').toBeLessThanOrEqual(1);
  }
});

for (const theme of ['light', 'dark'] as const) test.describe(`on the phone, ${theme}`, () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: theme });
  test('the list, a filament opened, and the check fit and can be used', async ({ page }) => {
    await page.goto('/');
    await id(page, 'phone-menu').tap();
    await page.getByRole('menuitem', { name: /Inventory/ }).tap();
    await expect(id(page, 'stock-none')).toBeVisible();
    await give(page, LIST);
    await id(page, 'check-add').tap();
    const fits = async (name: string) => { await settle(page); await shot(page, `inventory-phone-${name}-${theme}`); await scan(page); expect(await unusable(page), name).toEqual([]); };
    await fits('list');
    await row(page, 'Jade White').getByTestId('stock-open').tap();
    await expect(row(page, 'Jade White')).toContainText('3 rolls');
    await fits('open');
    await row(page, 'Jade White').getByTestId('rolls-more').last().tap();
    await expect(row(page, 'Jade White')).toContainText('4 rolls');
    await id(page, 'stock-add').tap();
    await id(page, 'add-text').tap();
    await id(page, 'mine-text').fill('PLA Matte Plum x2\nUnicorn PLA Rainbow');
    await id(page, 'mine-read').tap();
    await expect(id(page, 'check-row')).toHaveCount(2);
    await fits('check');
    await page.setViewportSize({ width: 320, height: 640 });
    await fits('check-320');
  });
});

test('two windows: both changes stay, and Undo in one leaves what the other did', async ({ page, context }) => {
  const read = async () => (await storedList(page))!.rows.map((r) => `${r.item.colour} ${r.item.rolls}`).sort();
  await page.goto('/');
  await page.getByTestId('tab-inventory').click();
  await page.getByTestId('stock-file').setInputFiles({ name: 'list.csv', mimeType: 'text/csv', buffer: Buffer.from('Brand,Product,Color,Rolls\nBambu Lab,PLA Basic,Blue,1\nBambu Lab,PLA Basic,Red,1') });
  await page.getByTestId('check-add').click();
  await expect(page.getByTestId('stock-row')).toHaveCount(2);
  const other = await context.newPage();
  await other.goto('/');
  await other.getByTestId('tab-inventory').click();
  await expect(other.getByTestId('stock-row')).toHaveCount(2);
  // At the same moment, many times: none may be lost.
  const press = (p: typeof page, name: string) => p.evaluate(async (n) => { const b = [...document.querySelectorAll<HTMLElement>('[data-testid="stock-row"]')].find((r) => r.textContent!.includes(n))!.querySelector<HTMLElement>('[data-testid="rolls-more"]')!; for (let i = 0; i < 20; i++) { b.click(); await new Promise((r) => setTimeout(r, 7)); } }, name);
  await Promise.all([press(page, 'Blue'), press(other, 'Red')]);
  await expect.poll(read).toEqual(['Blue 21', 'Red 21']);
  await Promise.all([press(page, 'Blue'), press(other, 'Blue')]);
  await expect.poll(read).toEqual(['Blue 61', 'Red 21']);
  await page.getByTestId('stock-row').filter({ hasText: 'Red' }).getByTestId('stock-open').click();
  await page.getByTestId('stock-remove').click();
  await expect(other.getByTestId('stock-row')).toHaveCount(1);
  await other.getByTestId('rolls-less').click();
  await expect.poll(read).toEqual(['Blue 60']);
  await page.getByTestId('stock-undo').click();
  await expect.poll(read).toEqual(['Blue 60', 'Red 21']);
});

test('a number that was typed is not lost when the page is closed right after Enter: the browser asks first', async ({ page, context }) => {
  await page.goto('/');
  await page.getByTestId('tab-inventory').click();
  await page.getByTestId('stock-file').setInputFiles({ name: 'list.csv', mimeType: 'text/csv', buffer: Buffer.from('Brand,Product,Color,Rolls\nBambu Lab,PLA Basic,Blue,1') });
  await page.getByTestId('check-add').click();
  await expect(page.getByTestId('stock-row')).toHaveCount(1);
  // Another window is storing something just then, so the change still waits when the page is to go.
  const other = await context.newPage();
  await other.goto('/');
  await holdStore(other);
  await page.getByTestId('stock-rolls').fill('4');
  await page.getByTestId('stock-rolls').press('Enter');
  const asked = page.waitForEvent('dialog');
  await page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await letGo(other);
  await expect.poll(async () => (await storedList(other))!.rows[0]!.item.rolls).toBe(4);
  // Nothing waits any more, so it goes without a question.
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => context.pages().length).toBe(1);
  await other.getByTestId('tab-inventory').click();
  await expect(other.getByTestId('stock-rolls')).toHaveValue('4');
});

test('a list from before with too many rolls is shown as it is, said, and put right', async ({ page }) => {
  const item = (colour: string, rolls: number) => ({ brand: 'Bambu Lab', product: 'PLA Basic', material: 'PLA', colour, hex: [], code: '', rolls, grams: 1000, left: null, price: '', bought: '', shop: '', notes: '', more: {} });
  const list = { format: 'charm-studio-inventory', version: 1, kind: 'filaments', joined: false, removed: [], rows: [{ key: 'bambu lab | pla basic | blue', at: 5, item: item('Blue', 120) }, { key: 'bambu lab | pla basic | red', at: 5, item: item('Red', 2) }] };
  // Where the list was until 2026-12-27: it is taken over from there, once.
  await page.addInitScript((v) => { if (!localStorage.getItem('charm-studio:inventory-filaments-moved')) localStorage.setItem('charm-studio:inventory-filaments', v); }, JSON.stringify(list));
  await page.goto('/');
  await page.getByTestId('tab-inventory').click();
  await expect(page.getByTestId('stock-over')).toContainText('Blue says 120 rolls. 99 is the most: write the right number. Nothing was cut.');
  if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/too-many-rolls.png` });
  const rolls = page.getByTestId('stock-row').filter({ hasText: 'Blue' }).getByTestId('stock-rolls').first();
  await expect(rolls).toHaveValue('120');
  await rolls.fill('12');
  await rolls.press('Enter');
  await expect(page.getByTestId('stock-over')).toHaveCount(0);
  await page.reload();
  await page.getByTestId('tab-inventory').click();
  await expect(rolls).toHaveValue('12');
});
