/** Make a 3D model from pictures (W-74): from the start page to the open model, against a stand-in for the rented computer. Nothing is rented, nothing leaves this computer. SHOTS=<folder> saves pictures. */
import { rmSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { toSplit } from './places';
import { loadEngine } from '@charm-studio/mesh';
import { paintedFigure } from '../../../packages/mesh/test/figure';
import { asGenerated } from '../../../tools/fixtures/generated-model';
import { standIn, type StandIn } from '../../../tools/fixtures/image-to-3d-stand-in.mjs';
import AxeBuilder from './axe';
import { bare } from './bare';

const settings = process.env.CHARM_I23D_SETTINGS!;
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1366, height: 768 } });
test.setTimeout(240_000);
let computer: StandIn | null = null, model: Buffer, asking = '';
const errors: string[] = [];
test.beforeAll(async () => { model = asGenerated(paintedFigure(await loadEngine(), 3)); });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('charm-studio:computer-layout', 'yes'));
  errors.length = 0;
  asking = '';
  rmSync(settings, { force: true });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(async () => {
  await computer?.end();
  computer = null;
  rmSync(settings, { force: true });
  for (const of of ['over', 'asked', 'used']) rmSync(settings.replace(/\.json$/, `-${of}`), { recursive: true, force: true });
  expect(errors, 'console errors').toEqual([]);
});
const record = (more: object = {}): void => writeFileSync(settings, JSON.stringify({ ...computer!.settings, ...(asking && { run: asking }), ...more }));
const rent = async (o: { loadMs?: number; workMs?: number }): Promise<StandIn> => { computer = await standIn({ model, ...o }); record(); return computer; };
/** The run that asks has a number, and a computer is used only by the run it was rented for: the stand-in is for the one that asks first. */
const forRun = (data: { run?: string }): void => { if (data.run && !asking) { asking = data.run; if (computer) record(); } };

/** Both window sizes and the computer layout on a phone, in light and dark, each looked at and checked for what stands out of it. */
async function look(page: Page, name: string) {
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => { document.documentElement.dataset['theme'] = t; }, theme);
    for (const [width, height] of [[1366, 768], [1920, 1080], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      expect(await page.locator('.gen-body').evaluate((b) => b.scrollWidth - b.clientWidth)).toBeLessThanOrEqual(0);
      // No word is cut off, and the settings do not lie over the pictures.
      expect(await page.locator('.gen-body .segmented button').evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.textContent))).toEqual([]);
      expect(await page.locator('.gen-body ~ .modal-actions .btn').evaluateAll((all) => all.filter((b) => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.bottom > innerHeight; }).map((b) => b.textContent))).toEqual([]);
      expect(await page.locator('.gen-body').evaluate((b) => { const [l, r] = [...b.children].map((c) => c.getBoundingClientRect()); return !l || !r?.height || l.right <= r.left || Math.max(l.bottom, ...[...b.children[0]!.children].map((c) => c.getBoundingClientRect().bottom)) <= r.top; })).toBe(true);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/generate-${name}-${theme}-${width}.png` });
      if (process.env.SHOTS && width === 390) {
        await page.locator('.gen-body').evaluate((b) => b.scrollTo(0, b.scrollHeight));
        await page.screenshot({ path: `${process.env.SHOTS}/generate-${name}-${theme}-${width}-below.png` });
        await page.locator('.gen-body').evaluate((b) => b.scrollTo(0, 0));
      }
    }
    expect((await new AxeBuilder({ page }).include('[data-testid=generate-page]').analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join()}`)).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.dataset['theme'] = 'light'; });
  await page.setViewportSize({ width: 1366, height: 768 });
}
/** A drawing of the figure on a plain ground: it stands from a tenth to nine tenths of the height. */
const drawing = (page: Page, shoes = '#4d8c40'): Promise<Buffer> => page.evaluate((s) => {
  const c = Object.assign(document.createElement('canvas'), { width: 600, height: 800 }), g = c.getContext('2d')!;
  const oval = (color: string, x: number, y: number, a: number, b: number) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); };
  g.fillStyle = '#f7f5f2'; g.fillRect(0, 0, 600, 800);
  for (const x of [235, 365]) { oval('#4d8cd9', x, 610, 42, 90); oval(s, x, 690, 56, 30); }
  for (const x of [130, 470]) oval('#4d8cd9', x, 400, 90, 34);
  oval('#4d8cd9', 300, 440, 150, 175); oval('#f2e6b3', 300, 460, 100, 130); oval('#4d8cd9', 300, 200, 115, 120);
  for (const x of [255, 345]) { oval('#fff', x, 200, 26, 30); oval('#111', x, 204, 12, 14); }
  return c.toDataURL('image/png').split(',')[1]!;
}, shoes).then((t) => Buffer.from(t, 'base64'));

test('makes a model from pictures and opens it, with the receipt, after a stop', async ({ page }) => {
  const c = await rent({ loadMs: 2000, workMs: 300_000 });
  // Codex is played here: it would use the owner's allowance.
  await page.goto('/');
  const picture = await drawing(page), changed = await drawing(page, '#ffffff');
  let played = '', looked: string[] = [], parts: string[] = [];
  const trouble = 'The picture of the back seems to show it from the front.';
  await page.route('**/__charm_generate', async (route) => {
    const { action } = route.request().postDataJSON() as { action: string };
    forRun(route.request().postDataJSON() as { run?: string });
    if (action === 'look') parts = (route.request().postDataJSON() as { parts: string[] }).parts;
    if (action === 'wishes' || action === 'look' || action === 'figure') { played = action; if (action === 'look') looked = Object.keys((route.request().postDataJSON() as { model: object }).model); return route.fulfill({ json: { drawing: 'played' } }); }
    if (action === 'drawn' && played === 'figure') return route.fulfill({ json: { state: 'done', figure: { about: 'A small bear.', parts: [{ name: 'body', color: 'blue' }, { name: 'shoes', color: 'green' }, { name: 'belly', color: 'cream' }], hidden: ['The soles of its shoes'], trouble } } });
    if (action === 'drawn' && played === 'look') return route.fulfill({ json: { state: 'done', wishes: [true, false], unsure: ['One hand looks different'], parts: [true, true, false] } });
    if (action === 'drawn') return route.fulfill({ json: { state: 'done', pictures: { front: changed.toString('base64') }, wishes: [true, false], unsure: ['How the back of the shoes looks'] } });
    if (action !== 'status') return route.continue();
    const answer = await route.fetch();
    return route.fulfill({ response: answer, json: { ...(await answer.json()), wishes: true } });
  });
  await toSplit(page);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/generate-start.png` });
  await page.getByTestId('generate-open').first().click();
  await expect(page.getByTestId('generate-start')).toBeDisabled();
  await expect(page.getByTestId('generate-missing')).toHaveText('Add a picture of the front.');
  // The server looks at the stand-in, and at nothing else.
  await expect.poll(() => c.seen.some((s) => s.url === '/health')).toBe(true);
  await look(page, 'empty');

  for (const side of ['front', 'back']) await page.getByTestId(`generate-input-${side}`).setInputFiles({ name: `${side} view.png`, mimeType: 'image/png', buffer: picture });
  await expect(page.getByTestId('generate-slot-back').locator('img')).toBeVisible();
  // The height ends at a line a fifth below the top: the whole has to be taller.
  await page.getByTestId('generate-height').fill('80');
  await page.getByTestId('generate-height').press('Enter');
  await page.getByTestId('generate-to-line').click();
  await page.getByTestId('generate-line').fill('0.2');
  await expect(page.getByTestId('generate-whole')).toContainText('100 mm');
  await page.getByTestId('generate-wishes').fill('White shoes\nNo hat');
  await expect(page.getByTestId('generate-change')).toBeChecked();
  await look(page, 'filled');
  await expect(page.getByTestId('generate-look')).toBeChecked();
  await page.getByTestId('generate-start').click();

  const run = page.getByTestId('generate-run');
  // Something is wrong with a picture: the run stops there. The computer that was started before is on, so it says so, and it knows the limit already.
  await expect(page.getByTestId('generate-problem')).toContainText('The picture of the back seems to show it from the front.');
  await expect(page.getByTestId('generate-computer-on')).toContainText(/is on and costs money: \$0\.\d\d so far, \$0\.59 an hour/);
  await expect(page.getByTestId('generate-end-computer')).toBeVisible();
  expect(c.how.until).toBeGreaterThan(2000);
  // The same pictures are not checked a second time.
  await expect(page.getByTestId('generate-go-on')).toHaveCount(0);
  await expect(page.getByTestId('generate-figure')).toContainText('A small bear.');
  expect(c.seen.some((s) => s.url === '/jobs')).toBe(false);
  await look(page, 'trouble');
  await page.getByTestId('generate-without').click();
  await expect(page.getByTestId('generate-step-model')).toHaveAttribute('data-state', 'running');
  await expect(page.getByTestId('generate-spent')).toContainText('of at most $0.50');
  await expect.poll(() => c.seen.some((s) => s.url === '/jobs')).toBe(true);
  expect(c.how.until).toBeGreaterThan(2000);
  // The new front goes alone: the old back shows other shoes.
  const sent = c.seen.find((s) => s.url === '/jobs')!.sent as { image: string; views?: object; options: { heightMm: number } };
  expect(sent.image).toBe(changed.toString('base64'));
  expect(sent.views).toBeUndefined();
  expect(sent.options.heightMm).toBeCloseTo(100);
  await look(page, 'running');
  // Another window of the app shows it, and offers nothing that would end it.
  const other = await page.context().newPage();
  await other.goto('/');
  await toSplit(other);
  await other.getByTestId('generate-open').first().click();
  await expect(other.getByTestId('generate-run')).toContainText('front view');
  await expect(other.getByTestId('generate-page')).toContainText('This goes on in another window of the app.');
  for (const button of ['stop', 'go-on', 'end-computer', 'remove']) await expect(other.getByTestId(`generate-${button}`)).toHaveCount(0);
  await other.close();
  await page.getByTestId('generate-stop').click();
  await expect(run).toHaveAttribute('data-state', 'stopped');
  expect(c.how.gone).toBe(true);
  await look(page, 'stopped');

  // The page is closed and opened anew: the run is still there, and goes on where it was with another computer.
  await page.reload();
  await toSplit(page);
  await page.getByTestId('generate-open').first().click();
  await page.getByTestId('generate-earlier').click();
  // An earlier computer that does not answer is named, and no other one is asked for until somebody has looked.
  record({ startedAt: new Date(Date.now() - 7_200_000).toISOString(), stopAt: new Date(Date.now() - 7_200_000 + 60_000).toISOString() });
  await page.getByTestId('generate-go-on').click();
  await expect(page.getByTestId('generate-computer-on')).toContainText('It may still be running and cost money.');
  await expect(page.getByTestId('generate-needs')).toHaveCount(0);
  await look(page, 'earlier');
  page.once('dialog', (d) => void d.accept());
  await page.getByTestId('generate-gone').click();
  await expect(page.getByTestId('generate-needs')).toBeVisible();
  // It asks for what is left, not for the whole amount again.
  await page.evaluate(() => { navigator.clipboard.writeText = async (t) => { (window as { copied?: string }).copied = t; }; });
  await page.getByTestId('generate-copy').click();
  const request = await page.evaluate(() => (window as { copied?: string }).copied ?? '');
  expect(request).toMatch(/It may cost at most \$0\.4\d in all/);
  expect(request).not.toContain('$0.50');
  // One yes is one computer: the request has a number that counts once.
  expect(request).toMatch(new RegExp(`--for ${asking} --approval [a-z0-9]{12}\\.`));
  await look(page, 'needs');
  await rent({ workMs: 1000 });
  // As soon as the model is here it opens, and says that it did.
  await expect(page.getByTestId('generate-page')).toHaveCount(0, { timeout: 90_000 });
  await page.getByRole('button', { name: 'Receipt' }).click({ timeout: 90_000 });
  await expect(run).toHaveAttribute('data-state', 'done');
  expect(computer!.how.gone).toBe(true);
  await expect(page.getByTestId('generate-result')).toContainText('100 mm');
  await expect(page.getByTestId('generate-result')).toContainText('80 mm to your line');
  await expect(page.getByTestId('generate-result')).toContainText('Closed');
  await expect(page.getByTestId('generate-wish-list').locator('li')).toHaveText([/White shoes.*On the model/, /No hat.*Not on the model/]);
  await expect(page.getByTestId('generate-receipt').getByRole('row')).toHaveCount(8); // ChatGPT three times, three computers, this computer, the sum
  expect(looked).toEqual(['front', 'back', 'left', 'right']);
  expect(parts).toEqual(['blue body', 'green shoes', 'cream belly']);
  await expect(page.getByTestId('generate-figure').locator('li')).toHaveText([/body.*On the model/, /shoes.*On the model/, /belly.*Not on the model/]);
  await expect(page.getByTestId('generate-parts')).toHaveText(/^[1-9]/);
  // With all of this below it, what was spent is still the first thing.
  await expect(page.getByTestId('generate-spent')).toBeInViewport({ ratio: 1 });
  await look(page, 'done');
  await page.getByTestId('generate-split').click();
  await expect(page.getByTestId('generate-page')).toHaveCount(0);
  await expect(page.getByTestId('plan-item').first()).toBeVisible({ timeout: 90_000 });
  if (process.env.SHOTS) { await page.screenshot({ ...bare, path: `${process.env.SHOTS}/generate-split.png` }); }
});

test('shows a computer that is connected after the run has stopped, and removes it', async ({ page }) => {
  await page.goto('/');
  const picture = await drawing(page);
  await page.route('**/__charm_generate', async (route) => {
    const { action } = route.request().postDataJSON() as { action: string };
    forRun(route.request().postDataJSON() as { run?: string });
    if (action === 'figure') return route.fulfill({ json: { drawing: 'played' } });
    if (action === 'drawn') return route.fulfill({ json: { state: 'done', figure: { about: 'Two bears.', parts: [], hidden: [], trouble: 'The picture of the front shows more than one figure.' } } });
    if (action !== 'status') return route.continue();
    const answer = await route.fetch();
    return route.fulfill({ response: answer, json: { ...(await answer.json()), wishes: true } });
  });
  await toSplit(page);
  await page.getByTestId('generate-open').first().click();
  await page.getByTestId('generate-input-front').setInputFiles({ name: 'two.png', mimeType: 'image/png', buffer: picture });
  await expect(page.getByTestId('generate-look')).toBeChecked();
  await page.getByTestId('generate-start').click();
  await expect(page.getByTestId('generate-problem')).toContainText('shows more than one figure.');
  await expect(page.getByTestId('generate-computer-on')).toHaveCount(0);
  const c = await rent({});
  await expect(page.getByTestId('generate-computer-on')).toHaveAttribute('data-state', 'on', { timeout: 30_000 });
  await expect.poll(() => c.how.until).toBeGreaterThan(2000);
  // Looking at it does not count as use: left alone it still removes itself.
  expect(c.seen.filter((s) => s.url === '/health')).toEqual([]);
  await look(page, 'late');
  // Closed and opened again, also on the empty form.
  await page.reload();
  await toSplit(page);
  await page.getByTestId('generate-open').first().click();
  await expect(page.getByTestId('generate-computer-on')).toContainText('is on and costs money');
  await page.getByTestId('generate-end-computer').click();
  await expect(page.getByTestId('generate-computer-on')).toHaveCount(0);
  expect(c.how.gone).toBe(true);
  await page.getByTestId('generate-earlier').click();
  await expect(page.getByTestId('generate-receipt')).toContainText('was not used');
});

test('brings a model that is there already to the asked width', async ({ page }) => {
  await page.goto('/');
  await toSplit(page);
  await page.getByTestId('generate-open').first().click();
  await page.getByTestId('generate-way-own-file').click();
  await page.getByTestId('generate-input-model').setInputFiles({ name: 'figure.glb', mimeType: 'model/gltf-binary', buffer: model });
  await page.getByTestId('generate-by-width').click();
  await page.getByTestId('generate-height').fill('60');
  await page.getByTestId('generate-height').press('Enter');
  await page.getByTestId('generate-propose').uncheck();
  await expect(page.getByTestId('generate-start')).toBeEnabled();
  await look(page, 'file');
  await page.getByTestId('generate-start').click();
  await expect(page.getByTestId('generate-page')).toHaveCount(0);
  await page.getByRole('button', { name: 'Details' }).click({ timeout: 90_000 });
  await expect(page.getByTestId('generate-result')).toContainText(/Width and depth(59\.\d|60)/);
  await expect(page.getByTestId('generate-step-split')).toHaveCount(0);
  await expect(page.getByTestId('generate-total')).toHaveText('$0.00');
});

test('says what it can cost before, what it costs meanwhile, and what was spent after', async ({ page }) => {
  await page.goto('/');
  const picture = await drawing(page);
  const shot = async (name: string): Promise<void> => {
    for (const [width, height] of [[1366, 768], [1920, 1080]] as const) {
      await page.setViewportSize({ width, height });
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/money-${name}-${width}.png` });
    }
    await page.setViewportSize({ width: 1366, height: 768 });
  };
  /** Seen without any scrolling, on a small screen too. */
  const inSight = async (...ids: string[]): Promise<void> => { for (const id of ids) await expect(page.getByTestId(id), id).toBeInViewport({ ratio: 1 }); };
  let lost = 0;
  await page.route('**/__charm_generate', async (route) => {
    const data = route.request().postDataJSON() as { action: string; run?: string };
    forRun(data);
    // The finished model does not come the first times: it is asked for again, and not made a second time.
    if (data.action === 'model' && lost < 2) { lost++; return route.fulfill({ status: 502, json: { error: 'The model could not be fetched.' } }); }
    return route.continue();
  });
  await toSplit(page);
  await page.getByTestId('generate-open').first().click();
  await page.getByTestId('generate-input-front').setInputFiles({ name: 'bear.png', mimeType: 'image/png', buffer: picture });
  await page.getByTestId('generate-propose').uncheck();
  if (await page.getByTestId('generate-look').count()) await page.getByTestId('generate-look').uncheck();
  // Before: what it usually costs, the most it can cost, and that the button allows that much.
  await expect(page.getByTestId('generate-facts')).toContainText('about $0.20, 20 min');
  await page.getByTestId('generate-limit').fill('0.4');
  await expect(page.getByTestId('generate-missing')).toHaveText('By pressing the button you allow up to $0.40. Nothing is rented before you have seen the price of now and said yes.');
  await inSight('generate-facts', 'generate-limit', 'generate-missing', 'generate-start');
  await shot('before');
  await page.getByTestId('generate-start').click();
  // Nothing is on yet, and nothing was spent.
  await expect(page.getByTestId('generate-needs')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('generate-spent')).toHaveText('$0.00 of at most $0.40');
  await inSight('generate-spent', 'generate-copy', 'generate-stop');
  await shot('needs');
  await page.getByTestId('generate-stop').click();
  await expect(page.getByTestId('generate-run')).toHaveAttribute('data-state', 'stopped');
  await expect(page.getByTestId('generate-spent')).toHaveText('$0.00 of at most $0.40');
  await expect(page.getByTestId('generate-step-end')).toHaveAttribute('data-state', 'skipped');
  await inSight('generate-spent');
  await shot('stopped');
  // Meanwhile: a computer that was started ten minutes ago.
  await page.getByTestId('generate-go-on').click();
  await expect(page.getByTestId('generate-needs')).toBeVisible({ timeout: 30_000 });
  computer = await standIn({ model, workMs: 12_000 });
  record({ startedAt: new Date(Date.now() - 600_000).toISOString() });
  await expect(page.getByTestId('generate-step-model')).toHaveAttribute('data-state', 'running', { timeout: 30_000 });
  await expect(page.getByTestId('generate-spent')).toHaveText(/^\$0\.1\d of at most \$0\.40$/);
  await inSight('generate-spent', 'generate-stop');
  await shot('meanwhile');
  // After: what it cost, and that the computer is gone.
  await expect(page.getByTestId('generate-page')).toHaveCount(0, { timeout: 90_000 });
  await page.getByRole('button', { name: 'Receipt' }).click({ timeout: 90_000 });
  await expect(page.getByTestId('generate-total')).toHaveText(/^\$0\.1\d$/);
  await expect(page.getByTestId('generate-receipt')).toContainText('Stand-in, $0.59 an hour');
  await expect(page.getByTestId('generate-step-end')).toHaveAttribute('data-state', 'done');
  expect([lost, computer.how.gone, computer.seen.filter((s) => s.url === '/jobs').length]).toEqual([2, true, 1]);
  await expect(page.getByTestId('generate-spent')).toHaveText(/^\$0\.1\d of at most \$0\.40$/);
  await inSight('generate-spent', 'generate-total');
  await shot('after');
  // The two answers that were lost are errors of the browser, and none of the app.
  expect(errors.splice(0)).toEqual([1, 2].map(() => expect.stringContaining('502')));
});
