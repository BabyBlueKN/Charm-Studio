/** W-71: "With Claude or Codex", and what Printed says about a roll that is running low. The companion is a stand-in here; nothing leaves the page. SHOTS=<folder> saves pictures. */
import AxeBuilder, { settle } from './axe';
import { expect, test, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(180_000);
const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await settle(page); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const axe = async (page: Page, what: string) => {
  const r = await new AxeBuilder({ page }).include('.inventory').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`), what).toEqual([]);
};
async function open(page: Page) {
  await page.goto('/');
  await id(page, 'tab-inventory').click();
  await id(page, 'stock-add').click();
  await id(page, 'add-assistant').click();
}

for (const theme of ['light', 'dark'] as const) test(`what an assistant proposes is checked first (${theme})`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: theme });
  const answers: { ok: boolean; text: string }[] = [], asks: object[] = [
    { id: '1', name: 'filament_list', args: {} },
    { id: '2', name: 'filament_propose', args: { kind: 'add', rows: [{ brand: 'Bambu Lab', product: 'PLA Matte', colour: 'Plum', rolls: 2, price: '$21.99' }, { brand: 'Bambu Lab', product: 'PLA Basic', colour: 'Blue', unsure: ['The number of rolls is covered.'] }] } },
  ];
  await page.addInitScript(() => localStorage.setItem('charm.mcp.pairing', 'p'.repeat(40)));
  await page.route('**/__charm_status', (r) => r.fulfill({ json: { chat: false, mcp: true, redraw: false, providers: [] } }));
  await page.route('**/__charm_inventory', async (r) => {
    const body = r.request().postDataJSON() as { answer?: { ok: boolean; text: string } };
    if (body.answer) { answers.push(body.answer); return r.fulfill({ json: {} }); }
    const next = asks.shift();
    // Nothing more to ask: the window goes on waiting.
    if (next) await r.fulfill({ json: next });
  });
  await open(page);
  await axe(page, 'off');
  await id(page, 'stock-link').click();
  await expect(id(page, 'stock-check')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'check-row')).toHaveCount(2);
  await expect(id(page, 'check-on').nth(0)).toBeChecked();
  await expect(id(page, 'check-on').nth(1)).not.toBeChecked();
  await expect(id(page, 'check-unsure')).toContainText('The number of rolls is covered.');
  await shot(page, `assistant-check-${theme}`);
  await axe(page, 'check');
  await expect.poll(() => answers.length).toBe(2);
  expect(answers[1]!.text).toContain('Nothing is on the list yet');
  // Going back adds nothing.
  await id(page, 'check-back').click();
  await expect(id(page, 'stock-link-state')).toContainText('Connected');
  await shot(page, `assistant-on-${theme}`);
  await axe(page, 'on');
  await id(page, 'stock-back').click();
  await expect(id(page, 'stock-none')).toBeVisible();
});

test('approved grams go to that row only, and a row that changed meanwhile is asked about again', async ({ page }) => {
  const KEY = 'charm-studio:inventory-filaments', item = (more: object) => ({ brand: 'Bambu Lab', product: 'PLA Basic', material: 'PLA', colour: 'Blue', hex: ['#0A2989'], code: '10601', rolls: 1, grams: 1000, left: null, price: '', bought: '', shop: '', notes: '', more: {}, ...more });
  const list = { format: 'charm-studio-inventory', version: 1, kind: 'filaments', joined: false, removed: [], rows: [{ key: 'bambu lab | pla basic | blue', at: 5, item: item({ notes: 'first' }) }, { key: 'bambu lab | pla basic | blue\n2', at: 5, item: item({ notes: 'second' }) }] };
  const asks: object[] = [{ id: '1', name: 'filament_propose', args: { kind: 'left', rows: [{ id: 'bambu lab | pla basic | blue\n2', gramsLeft: 300 }] } }];
  await page.addInitScript(([k, v]) => { localStorage.setItem('charm.mcp.pairing', 'p'.repeat(40)); if (!localStorage.getItem(k!)) localStorage.setItem(k!, v!); }, [KEY, JSON.stringify(list)]);
  await page.route('**/__charm_status', (r) => r.fulfill({ json: { chat: false, mcp: true, redraw: false, providers: [] } }));
  await page.route('**/__charm_inventory', async (r) => { if ((r.request().postDataJSON() as { answer?: object }).answer) return r.fulfill({ json: {} }); const next = asks.shift(); if (next) await r.fulfill({ json: next }); });
  await open(page);
  await id(page, 'stock-link').click();
  await expect(id(page, 'check-left')).toContainText('1000 g now', { timeout: 60_000 });
  await expect(id(page, 'check-open')).toHaveCount(0);
  // Another window uses some of it before the button is pressed.
  await page.evaluate((k) => { const v = JSON.parse(localStorage.getItem(k)!) as typeof list; Object.assign(v.rows[1]!, { at: 6, item: { ...v.rows[1]!.item, left: 800 } }); localStorage.setItem(k, JSON.stringify(v)); }, KEY);
  await id(page, 'check-add').click();
  await expect(id(page, 'check-why')).toContainText('Nothing was changed yet');
  await expect(id(page, 'check-on')).not.toBeChecked();
  await expect(id(page, 'check-left')).toContainText('800 g now');
  await shot(page, 'assistant-asked-again');
  await axe(page, 'asked again');
  await id(page, 'check-on').click();
  await id(page, 'check-add').click();
  await expect(id(page, 'stock-list')).toBeVisible();
  const rows = await page.evaluate((k) => (JSON.parse(localStorage.getItem(k)!) as typeof list).rows.map((r) => [r.item.notes, r.item.left]), KEY);
  expect(rows).toEqual([['first', null], ['second', 300]]);
});

test('without the companion it says how to start it', async ({ page }) => {
  await open(page);
  await id(page, 'stock-link').click();
  await expect(id(page, 'stock-link-why')).toContainText('npm run mcp', { timeout: 60_000 });
  await expect(id(page, 'stock-link')).not.toBeChecked();
  await shot(page, 'assistant-off');
});

test('Printed says that a roll is running low now', async ({ page }) => {
  await page.goto('/');
  await id(page, 'tab-inventory').click();
  await id(page, 'stock-file').setInputFiles({ name: 'list.csv', mimeType: 'text/csv', buffer: Buffer.from('Brand,Product,Material,Colour,Rolls,Grams per roll,Grams left\nBambu Lab,PLA Tough+,PLA,White,1,1000,110') });
  await id(page, 'check-add').click();
  await expect(id(page, 'kernel-status')).toHaveClass(/kernel-ready/, { timeout: 60_000 });
  await page.evaluate(async () => {
    interface W { __charmStudio: { docStore: object; commands: { addCookieSet(s: object, spec: object): void }; kernel: { whenIdle(): Promise<void> } } }
    const { docStore, commands, kernel } = (window as unknown as W).__charmStudio, r = (a: number, b: number, c: number, d: number) => ({ outer: [[a, b], [c, b], [c, d], [a, d]], holes: [] });
    commands.addCookieSet(docStore, { name: 'Cross', artwork: { detail: [r(-1, -15, 1, 15), r(-12, -1, 12, 1)], silhouette: [r(-20, -25, 20, 25)], source: null } });
    await kernel.whenIdle();
  });
  await id(page, 'tab-print').click();
  await expect(id(page, 'need-line')).toBeVisible({ timeout: 60_000 });
  await shot(page, 'flow-1-print');
  const file = page.waitForEvent('download');
  await id(page, 'print-save').click();
  await file;
  await shot(page, 'flow-2-saved');
  await id(page, 'wait-printed').click();
  await expect(id(page, 'stock-done')).toContainText(/\d+(\.\d+)? g taken off your filaments\. Running low: PLA Tough\+, White \(\d+ g left\)\./);
  await shot(page, 'flow-3-printed');
  await id(page, 'tab-inventory').click();
  await expect(id(page, 'stock-low')).toContainText('Running low: PLA Tough+ White');
  await shot(page, 'flow-4-inventory');
});
