/**
 * What earlier prints say, where it is shown (W-72): the steps of the question after a print, and the lines on Print and beside a connector. Light and dark, on a computer
 * and 390 px wide. All prints and shapes are made up. SHOTS=<folder> saves pictures.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { fromList } from './inventoryUse';
import { toSplit, toPrint } from './places';
import { axe, reach, settle } from './reach';
import { openCheck } from './checks';
import { side } from './side';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(300_000);
const errors: string[] = [];
test.beforeEach(({ page }) => { errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); });
test.afterEach(() => expect(errors, 'errors on the page').toEqual([]));
const id = (page: Page, t: string): Locator => page.getByTestId(t);
const shot = async (page: Page, name: string, of?: Locator) => { if (!process.env.SHOTS) return; if (of) await of.evaluate((e) => e.scrollIntoView({ block: 'center' })); await settle(page); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const fits = async (page: Page, where: string, about: RegExp) => {
  await settle(page);
  expect.soft((await reach(page)).filter((f) => about.test(f.what)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), where).toEqual([]);
  expect.soft((await axe(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), `${where}, axe`).toEqual([]);
};
const estimate = (page: Page): Promise<{ estimate: number }> => page.evaluate(async () => { const at = '/src/split/fileFacts.ts'; return ((await import(at)) as { estimateFacts: (l: object[]) => { estimate: number } }).estimateFacts([{ seconds: 6000, grams: 50, each: [50] }]); });
const said = (n: number, about: string, kept: unknown, situation: object, usual: unknown = 'held') => ({ about, of: `p-m${n}`, when: 1000 + n, app: '1.0.0', from: 'print', situation: { case: `p-m${n}`, printer: 'bambu-lab-a1', ...situation }, usual, proposed: usual, kept });
const learned = (page: Page, decisions: object[]) => page.evaluate((d) => localStorage.setItem('charm-studio:learning', JSON.stringify({ version: 2, on: true, shared: false, forgotten: {}, decisions: d })), decisions);

const PRINTS = { format: 'charm-studio-inventory', version: 1, kind: 'prints', removed: [], rows: [{ key: 'made-up-1', at: 1001, item: { id: 'made-up-1', name: 'Test figure', about: true, uses: [{ of: { productId: 'GFA01', vendor: 'Bambu Lab', name: 'PLA Matte', colourName: 'Plum', hex: '#950051' }, grams: 12 }], more: {} } }] };
async function question(page: Page, theme: string, phone: boolean): Promise<void> {
  await page.addInitScript(([t, jobs]) => { if (localStorage.getItem('charm-studio:inventory-prints')) return; localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); localStorage.setItem('charm-studio:inventory-prints', jobs!); }, [theme, JSON.stringify(PRINTS)]);
  await page.goto('/');
  if (phone) { await id(page, 'phone-menu').tap(); await page.getByRole('menuitem', { name: /Inventory/ }).tap(); } else await id(page, 'tab-inventory').click();
  await fromList(page, 'PLA Matte Plum');
  const part = (name: string, lever: number) => ({ name, lever, heightMm: 70, brim: true, foot: false, material: 'PLA Matte', support: 'studio', way: 'laid' });
  const facts = { printer: 'Test One', nozzle: 0.4, layerMm: 0.2, lever: 14, heightMm: 70, brim: true, support: true, estimate: await estimate(page), parts: [part('Long tail', 14), part('Curl with two tips', 7), part('Round base', 0.5), part('Left ear', 1), part('Right ear', 1)] };
  await page.evaluate((f) => localStorage.setItem('charm-studio:print-facts', JSON.stringify({ version: 2, prints: [['made-up-1', f]] })), facts);
  await page.getByRole('button', { name: 'Printed: Test figure' }).click();
}
for (const theme of ['light', 'dark'] as const) for (const phone of [false, true]) test.describe(`the question, ${theme}, ${phone ? '390 px' : 'computer'}`, () => {
  if (phone) test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('takes what moved, which part it was and what it took, and every step fits', async ({ page }) => {
    await question(page, theme, phone);
    const at = `ask-${theme}-${phone ? 390 : 1280}`, own = /print-(ask|took)/, box = id(page, 'print-ask');
    await fits(page, 'how', own);
    await shot(page, `${at}-1`, box);
    await id(page, 'print-ask-moved').click();
    await fits(page, 'moved', own);
    await shot(page, `${at}-2`, box);
    await id(page, 'print-ask-shifted').click();
    await page.getByRole('button', { name: 'Long tail' }).click();
    // Another part of the same print did something else, and the rest came out.
    await fits(page, 'the rest', own);
    await shot(page, `${at}-rest`, box);
    await id(page, 'print-ask-another').click();
    await expect(id(page, 'print-ask-well')).toHaveCount(0);
    await id(page, 'print-ask-moved').click();
    await id(page, 'print-ask-off-support').click();
    await page.getByRole('button', { name: 'Curl with two tips' }).click();
    await id(page, 'print-ask-rest-well').click();
    await expect(id(page, 'print-ask-rest-well')).toHaveAttribute('aria-pressed', 'true');
    await id(page, 'print-ask-took').click();
    await id(page, 'print-took-hours').fill('90');
    await id(page, 'print-took-keep').click();
    await expect(box).toContainText('far from what was worked out');
    await fits(page, 'thanks', own);
    await shot(page, `${at}-3`, box);
    const kept = await page.evaluate(() => (JSON.parse(localStorage.getItem('charm-studio:learning')!) as { decisions: { about: string; kept: string; situation: object }[] }).decisions);
    expect(kept.every((d) => d.about === 'stood-still')).toBe(true);
    expect(kept.find((d) => d.kept === 'shifted')).toMatchObject({ situation: { lever: 14, heightMm: 70, support: 'studio' } });
    expect(kept.map((d) => d.kept).sort()).toEqual(['firm', 'firm', 'firm', 'off-support', 'shifted']);
    expect(JSON.stringify(kept)).not.toContain('tail');
  });
});

/** A post of 8 x 8 x 70 mm. */
const POST = `${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${i & 1 ? 8 : 0} ${i & 4 ? 70 : 0} ${i & 2 ? 0 : 8} 0.2 0.3 0.8`).join('\n')}\nf 1 3 4 2\nf 5 6 8 7\nf 1 2 6 5\nf 3 7 8 4\nf 1 5 7 3\nf 2 4 8 6\n`;
for (const theme of ['light', 'dark'] as const) test(`a part like one that moved is to lie lower, in one step, and is still warned of at the plate, ${theme}`, async ({ page }) => {
  await page.goto('/');
  const e = await estimate(page), took = (n: number) => said(n, 'print-minutes', 125, { colours: 'one', estimate: e.estimate }, 100);
  // Neither the filament nor the shape is that of a real print.
  await learned(page, [said(1, 'stood-still', 'shifted', { lever: 4, heightMm: 34, support: 'studio' }, 'firm'), said(2, 'support-removal', 'hard', { support: 'studio' }, 'easy'), said(3, 'support-removal', 'easy', { support: 'own' }, 'easy'), took(4), took(5), took(6)]);
  await page.evaluate((t) => { localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); localStorage.setItem('charm-studio:splitter-printer', 'N2S'); localStorage.setItem('charm-studio:computer-layout', 'yes'); }, theme);
  await page.reload();
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'post.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(POST) });
  await side(page, 'ready', 'model-size');
  await id(page, 'model-height').fill('70');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  await toPrint(page);
  // Upright, as they stand in the model.
  const flat = id(page, 'print-flat');
  await expect(flat).toBeVisible({ timeout: 60_000 });
  if (await flat.isChecked()) await flat.uncheck();
  // No support comes by itself; what was hard to remove is said beside support of the same kind.
  await id(page, 'print-support').selectOption('studio');
  const moved = id(page, 'moved-before'), own = /moved|by-prints|hard-support|came-off|hold-/;
  await openCheck(page, 'held');
  await expect(moved).toContainText('a part like this shifted near the top once before.', { timeout: 90_000 });
  // Whether they hold on the plate is another question: that warning stays, with its button.
  await expect(id(page, 'hold-warning')).toContainText('may come off the plate');
  await expect(id(page, 'hold-fix')).toBeVisible();
  await expect(id(page, 'by-prints')).toContainText('Your A1 took', { timeout: 90_000 });
  await expect(id(page, 'hard-support-before')).toBeVisible();
  await expect(id(page, 'moved-lower')).toBeVisible({ timeout: 60_000 });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
    await fits(page, `Print, ${width}`, own);
    await shot(page, `print-${theme}-${width}-moved`, moved); await shot(page, `print-${theme}-${width}-time`, id(page, 'by-prints')); await shot(page, `print-${theme}-${width}-support`, id(page, 'hard-support-before'));
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  const before = await id(page, 'by-prints').innerText();
  await id(page, 'by-prints-set').click();
  await expect(id(page, 'by-prints')).toContainText('Counted in');
  await id(page, 'by-prints-set').click();
  await expect(id(page, 'by-prints')).toHaveText(before);
  await expect(id(page, 'moved-lower')).toHaveText('Lay them lower');
  await id(page, 'moved-lower').click();
  await expect(moved).toHaveCount(0, { timeout: 60_000 });
  // Both parts in one step: one Undo, and both stand again.
  await page.keyboard.press('Control+z');
  await expect(moved).toContainText('Part 1 and Part 2', { timeout: 60_000 });
});

for (const theme of ['light', 'dark'] as const) test(`the gap that prints ask for stands beside the connector, ${theme}`, async ({ page }) => {
  await page.goto('/');
  await learned(page, [1, 2, 3, 4].map((n) => said(n, 'connector-fit', 'too-tight', { material: 'bambu-pla-tough-plus', nozzle: 0.4, connector: 'pin', gapMm: 0.15, lying: n % 2 ? 'yes' : 'no' }, 'fits')));
  await page.evaluate((t) => { localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); localStorage.setItem('charm-studio:splitter-printer', 'N2S'); localStorage.setItem('charm-studio:computer-layout', 'yes'); }, theme);
  await page.reload();
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'post.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(POST.replace(/^v (\d+) (\d+) (\d+)/gm, (_, x: string, y: string, z: string) => `v ${4 * Number(x)} ${y} ${4 * Number(z)}`)) });
  // The step opens only once the file is there.
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  await side(page, 'join', 'model-pegs');
  await id(page, 'join-all-dowel').click();
  await id(page, 'join-all-pin').click();
  await expect(id(page, 'peg-joints')).toHaveAttribute('aria-busy', 'false');
  await id(page, 'peg-joint').click();
  const gap = id(page, 'gap-prints');
  await expect(gap).toContainText('Too tight in 2 of your prints in PLA Tough+');
  const now = () => id(page, 'joint-pin-gapMm').inputValue().then(Number), press = async () => { await id(page, 'gap-prints-set').click(); await expect(id(page, 'peg-joints')).toHaveAttribute('aria-busy', 'false'); };
  expect(await now(), 'it is only offered').toBe(0.15);
  await press();
  await expect.poll(now).toBe(0.2);
  await expect(gap).toContainText('from 2 of your prints');
  await press();
  await expect.poll(now).toBe(0.15);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
    await fits(page, `the gap, ${width}`, /gap-prints/);
    await shot(page, `gap-${theme}-${width}`, gap);
  }
});
