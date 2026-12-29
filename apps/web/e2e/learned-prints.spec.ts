/**
 * W-72 b, c, e, g: one question after a print, results from a file, and the page What I learned with every entry and where it is from. All results and
 * prints are made up. The same on phone and computer: shared-lists.spec.ts. SHOTS=<folder> saves pictures.
 */
import { expect, test, type Page } from '@playwright/test';
import { fromList } from './inventoryUse';
import { axe, reach, settle } from './reach';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.setTimeout(200_000);
const errors: string[] = [];
test.beforeEach(({ page }) => { errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); });
test.afterEach(() => expect(errors, 'errors on the page').toEqual([]));

const id = (page: Page, t: string) => page.getByTestId(t);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await settle(page); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
interface Entry { about: string; of: string; kept: unknown; from?: string; situation: Record<string, unknown> }
const kept = (page: Page): Promise<Entry[]> => page.evaluate(() => (JSON.parse(localStorage.getItem('charm-studio:learning') ?? '{"decisions":[]}') as { decisions: Entry[] }).decisions);
const JOB = { format: 'charm-studio-inventory', version: 1, kind: 'prints', rows: [] as object[], removed: [] };
const job = (n: number) => ({ key: `made-up-${n}`, at: 1000 + n, item: { id: `made-up-${n}`, name: `Test cookie ${n}`, about: true, uses: [{ of: { productId: 'GFA01', vendor: 'Bambu Lab', name: 'PLA Matte', colourName: 'Plum', hex: '#950051' }, grams: 12 }], more: {} } });
const line = (n: number, usual: number, turnedOut: number) => JSON.stringify({ about: 'print-grams', situation: { case: `m-${n}`, printer: 'x2d', colours: 'more', estimate: 1 }, usual, turnedOut, from: 'slice', source: 'made up' });
const RESULTS = [line(1, 10, 13), line(2, 20, 27), line(3, 5, 6.4), JSON.stringify({ about: 'held-on-plate', situation: { case: 'p-1', gripLeast: 1 }, usual: 'held', turnedOut: 'came-loose', from: 'print', source: 'made up' }), '{"about":"print-grams","from":"guess"}'].join('\n');

/** The Inventory with prints that wait. */
async function stock(page: Page, theme = 'light', n = 2): Promise<void> {
  await page.addInitScript(([t, jobs, f]) => {
    if (localStorage.getItem('charm-studio:inventory-prints')) return;
    localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t }));
    localStorage.setItem('charm-studio:inventory-prints', jobs!);
    localStorage.setItem('charm-studio:print-facts', f!);
  }, [theme, JSON.stringify({ ...JOB, rows: Array.from({ length: n }, (_, i) => job(i + 1)) }), JSON.stringify([['made-up-2', { printer: 'Test One', lever: 1.2, heightMm: 21, brim: false }]])]);
  await page.goto('/');
  await id(page, 'tab-inventory').click();
  // The prints that wait are shown over a list of filaments, so one has to be on it.
  await fromList(page, 'PLA Matte Plum');
  await expect(id(page, 'wait-one')).toHaveCount(n, { timeout: 30_000 });
}
const openLearned = async (page: Page) => {
  await page.evaluate(async () => { const at = '/src/state/settingsUi.ts'; ((await import(at)) as { openSettings: (s?: string) => void }).openSettings('learned'); });
  await expect(id(page, 'settings')).toBeVisible();
};
const bring = (page: Page, text: string) => id(page, 'learned-file').setInputFiles({ name: 'evidence.jsonl', mimeType: 'text/plain', buffer: Buffer.from(text) });

test('after Printed one question: an answer with a photo is kept, Undo takes the question away, and each entry can be removed', async ({ page }) => {
  await stock(page);
  await expect(id(page, 'print-ask')).toHaveCount(0);
  await id(page, 'wait-printed').first().click();
  await expect(id(page, 'print-ask')).toContainText('How did it come out?');
  await id(page, 'stock-undo').click();
  await expect(id(page, 'print-ask')).toHaveCount(0);
  expect(await kept(page)).toEqual([]);

  // The keyboard goes on in what comes in the place of the answers.
  await expect(id(page, 'wait-one')).toHaveCount(2);
  await page.getByRole('button', { name: 'Printed: Test cookie 2' }).click();
  await id(page, 'print-ask-rough').focus();
  await page.keyboard.press('Enter');
  await expect(id(page, 'print-ask-over-support')).toBeFocused();
  await shot(page, 'ask-where');
  await page.keyboard.press('Enter');
  await expect(id(page, 'print-ask-photo')).toBeFocused();
  const now = await kept(page);
  expect(now.map((d) => [d.about, d.kept, d.from]).sort()).toEqual([['held-on-plate', 'held', 'print'], ['print-surface', 'over-support', 'print']]);
  expect(now[0]!.situation).toMatchObject({ printer: 'test-one', material: 'pla-matte', brim: 'no', lever: 1.2, heightMm: 21 });
  expect(JSON.stringify(now)).not.toContain('cookie');
  const png = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d')!.fillRect(0, 0, 40, 30); return c.toDataURL('image/png').split(',')[1]!; }), 'base64');
  await id(page, 'print-ask-file').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png });
  await expect(id(page, 'print-ask')).toContainText('The photo is kept with it.');
  await id(page, 'print-ask-close').click();
  await expect(id(page, 'print-ask')).toHaveCount(0);

  await openLearned(page);
  await expect(id(page, 'option-held-on-plate')).toContainText('No print came loose, 1 held.');
  await expect(id(page, 'option-print-surface')).toContainText('Rough where it lay on support: 1 of 1 answer.');
  await id(page, 'learned-each').click();
  const rows = id(page, 'learned-entries').getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(id(page, 'learned-entries').getByRole('img')).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Surface' })).toContainText('A real print');
  await rows.filter({ hasText: 'Surface' }).getByRole('button').click();
  await expect(rows).toHaveCount(1);
  await expect(id(page, 'learned-each')).toBeFocused();
  expect((await kept(page)).map((d) => d.about)).toEqual(['held-on-plate']);
  await expect.poll(() => page.evaluate(async () => { const at = '/src/state/printPhotos.ts'; return ((await import(at)) as { photosKept: () => Promise<string[]> }).photosKept(); })).toEqual([]);
});

test('Undo takes the answer away too, the photo goes with the last entry, and a kind this version does not know can be removed', async ({ page }) => {
  const photos = () => page.evaluate(async () => { const at = '/src/state/printPhotos.ts'; return ((await import(at)) as { photosKept: () => Promise<string[]> }).photosKept(); });
  await stock(page);
  await page.getByRole('button', { name: 'Printed: Test cookie 2' }).click();
  await id(page, 'print-ask-moved').click();
  await id(page, 'print-ask-loose').click();
  const png = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d')!.fillRect(0, 0, 40, 30); return c.toDataURL('image/png').split(',')[1]!; }), 'base64');
  const add = async () => { await id(page, 'print-ask-file').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png }); await expect(id(page, 'print-ask')).toContainText('The photo is kept with it.'); };
  await add();
  await id(page, 'print-ask-close').click();
  await id(page, 'stock-undo').click();
  await expect.poll(photos).toEqual([]);
  expect(await kept(page)).toEqual([]);

  await page.getByRole('button', { name: 'Printed: Test cookie 2' }).click();
  await id(page, 'print-ask-moved').click();
  await id(page, 'print-ask-loose').click();
  await add();
  await openLearned(page);
  await id(page, 'learned-each').click();
  await id(page, 'learned-entries').getByRole('button', { name: /came loose/ }).click();
  await expect(id(page, 'learned-entries')).toHaveCount(0);
  await expect.poll(photos).toEqual([]);

  await page.evaluate(() => { localStorage.setItem('charm-studio:learning', JSON.stringify({ version: 1, on: true, decisions: [{ about: 'later-kind', of: 'x-1', when: 1, app: '9.0.0', situation: {}, usual: 1, proposed: 1, kept: 2 }] })); window.dispatchEvent(new StorageEvent('storage', { key: 'charm-studio:learning' })); });
  await id(page, 'learned-each').click();
  await expect(id(page, 'learned-entries').getByRole('listitem')).toHaveCount(1);
  await id(page, 'learned-forget-all').click();
  await id(page, 'learned-forget-sure').click();
  await expect(id(page, 'learned-each')).toHaveCount(0);
  expect(await kept(page)).toEqual([]);
});

test('the answer can say which part it was and what it really took, and three models correct the time', async ({ page }) => {
  await stock(page);
  const part = (name: string, lever: number) => ({ name, lever, heightMm: 20, brim: false, foot: false, material: 'PLA Matte', support: 'studio', way: 'simple' });
  const estimate = await page.evaluate(async () => { const at = '/src/split/fileFacts.ts'; return ((await import(at)) as { estimateFacts: (l: object[]) => { estimate: number } }).estimateFacts([{ seconds: 6000, grams: 50, each: [50] }]); });
  await page.evaluate((f) => localStorage.setItem('charm-studio:print-facts', JSON.stringify({ version: 2, prints: [['made-up-1', f]] })), { printer: 'Test One', nozzle: 0.4, layerMm: 0.2, lever: 2, heightMm: 20, brim: false, support: true, estimate, parts: [part('Left ear', 2), part('Right ear', 1)] });
  await page.getByRole('button', { name: 'Printed: Test cookie 1' }).click();
  await id(page, 'print-ask-support').click();
  await expect(id(page, 'print-ask-parts')).toContainText('Which part was it?');
  await page.getByRole('button', { name: 'Right ear' }).click();
  await expect(page.getByRole('button', { name: 'Right ear' })).toHaveAttribute('aria-pressed', 'true');
  await id(page, 'print-ask-took').click();
  await expect(id(page, 'print-took-hours')).toBeFocused();
  await id(page, 'print-took-hours').fill('90');
  await id(page, 'print-took-keep').click();
  await expect(id(page, 'print-ask')).toContainText('far from what was worked out');
  await id(page, 'print-took-hours').fill('2');
  await id(page, 'print-took-minutes').fill('5');
  await shot(page, 'ask-took');
  await settle(page);
  expect((await reach(page)).filter((f) => /print-(ask|took)/.test(f.what)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  expect((await axe(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  await id(page, 'print-took-minutes').press('Enter');
  await expect(id(page, 'print-ask-took-kept')).toBeVisible();
  const now = await kept(page);
  expect(now.map((d) => [d.about, d.kept]).sort()).toEqual([['held-on-plate', 'held'], ['print-minutes', 125], ['support-removal', 'hard']]);
  expect(now.find((d) => d.about === 'support-removal')!.situation).toMatchObject({ support: 'studio', way: 'simple', layerMm: 0.2 });
  expect(JSON.stringify(now)).not.toContain('ear');
  await id(page, 'print-ask-close').click();
  await id(page, 'stock-undo').click();
  await expect.poll(() => kept(page)).toEqual([]);
});

test('a file of results is read, what was not measured is left out and said, and off means off', async ({ page }) => {
  await page.goto('/');
  await openLearned(page);
  await bring(page, 'nothing here');
  await expect(id(page, 'settings-status')).toContainText('no results in this file');
  await bring(page, RESULTS);
  await expect(id(page, 'settings-status')).toContainText('4 results brought in. 1 line left out');
  await bring(page, RESULTS);
  expect(await kept(page), 'read twice it counts once').toHaveLength(4);
  await expect(id(page, 'option-print-grams')).toContainText(/X2D: \d+ % more with three or more colours than the app works out\. From 3 models\./);
  await expect(id(page, 'option-held-on-plate')).toContainText('1 print came loose, 0 held.');
  await id(page, 'set-learn').click();
  await bring(page, RESULTS);
  await expect(id(page, 'settings-status')).toContainText('Learning is off');
});

for (const theme of ['light', 'dark'] as const) test(`the question and the page can be read and reached in small windows, ${theme}`, async ({ page }) => {
  await stock(page, theme);
  await page.getByRole('button', { name: 'Printed: Test cookie 2' }).click();
  const about = /print-ask|learned|option-|entries/, sizes = [[1440, 900], [1024, 768], [768, 1024]] as const;
  const look = async (where: string) => {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await settle(page);
      expect.soft((await reach(page)).filter((f) => about.test(f.what)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), `${where}, ${width}`).toEqual([]);
      expect.soft((await axe(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), `${where}, ${width}, axe`).toEqual([]);
      await shot(page, `${where}-${theme}-${width}`);
    }
  };
  await look('ask');
  await id(page, 'print-ask-well').click();
  await openLearned(page);
  await bring(page, RESULTS);
  await id(page, 'learned-each').click();
  await look('learned');
});
