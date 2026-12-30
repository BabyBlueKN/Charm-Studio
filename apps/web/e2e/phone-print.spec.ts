/**
 * The last step on the phone (W-27, W-65): time, filament, "Look at these", the layers with one slider, and the filament of each part, with a
 * stand-in for the owner's server. Bambu Studio is not needed. SHOTS=<folder> saves pictures.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { sampleCode } from '../src/printing/layersSample';
import { madeCode, type Body } from '../src/printing/madeCode';
import { settle } from './axe';
import { scan, unusable } from './phoneUse';

test.use({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, storageState: { cookies: [], origins: [] } });
test.setTimeout(240_000);

type Lit = { measure(): { geometries: number; lines: number; share: number }; ringAt(): object | null; camera: import('three').Camera & { position: import('three').Vector3 }; controls: { target: import('three').Vector3 } };
type W = { __charmStudio: { layers?: Lit; useApp: { getState(): { project: unknown; resultsProject: unknown } }; docStore: import('@charm-studio/document').DocumentStore } };
const id = (page: Page, name: string) => page.getByTestId(name), button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true }), JOB = 'e'.repeat(32);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await settle(page); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const rect = (x0: number, y0: number, x1: number, y1: number, more: Partial<Body> = {}): Body => ({ x0, y0, x1, y1, ...more });
/** A block, and beside it one that begins in the air. */
const FAULT = madeCode({ layers: 60, at: (z) => [rect(100, 100, 140, 140), ...(z > 5 && z < 9 ? [rect(60, 60, 72, 72, { id: 11 })] : [])] });

interface Host { asked: string[]; sent: Buffer[]; code: string; hold: boolean; fail?: string }
async function host(page: Page, there = true): Promise<Host> {
  const h: Host = { asked: [], sent: [], code: sampleCode(), hold: false };
  await page.context().route('**/__charm_status', (r) => { h.asked.push('status'); return r.fulfill({ json: there ? { slicer: true } : {} }); });
  await page.context().route(/\/__charm_slicer/, async (r) => {
    const q = r.request(), path = new URL(q.url()).pathname;
    expect(q.headers()['x-charm-slicer']).toBe('1');
    h.asked.push(path);
    if (path.endsWith('/stop')) return r.fulfill({ json: { state: 'stopped', of: 1, plates: [] } });
    if (q.method() === 'POST') { h.sent.push(q.postDataBuffer()!); return r.fulfill({ status: 202, json: { job: JOB } }); }
    if (path.endsWith('/1')) { const body = Buffer.from(h.code); return r.fulfill({ body, headers: { 'content-type': 'application/octet-stream', 'content-length': String(body.length) } }); }
    return r.fulfill({ json: h.fail ? { state: 'failed', why: h.fail, of: 1, plates: [] } : h.hold ? { state: 'slicing', of: 1, plates: [] } : { state: 'done', of: 1, plates: [{ plate: 1, bytes: 1 }] } });
  });
  return h;
}
async function toSave(page: Page, shape = 'Bunny', handle = false) {
  await page.goto('/');
  await id(page, 'phone-shapes').getByRole('button', { name: shape, exact: true }).tap();
  await expect(id(page, 'phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
  if (handle) {
    await page.getByRole('tab', { name: 'Parts' }).tap();
    await page.getByText('Make a handle too', { exact: true }).tap();
    await expect(button(page, 'Handle')).toBeVisible({ timeout: 90_000 });
    await expect(id(page, 'phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
  }
  await id(page, 'phone-next').tap();
  await expect(id(page, 'phone-save')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
}
async function layers(page: Page) {
  await expect(id(page, 'layers-show')).toBeEnabled({ timeout: 90_000 });
  await id(page, 'layers-show').tap();
  await expect(id(page, 'phone-layers')).toBeVisible({ timeout: 60_000 });
}
const layer = async (page: Page) => Number(await id(page, 'layer-slider').inputValue());
/** The picture and the slider are never under a list, and nothing is too small or outside. */
async function fine(page: Page) {
  await settle(page);
  expect(await unusable(page)).toEqual([]);
  const stage = (await page.locator('.phone-stage:visible').boundingBox())!, sheet = await id(page, 'phone-sheet').count() ? await id(page, 'phone-sheet').boundingBox() : null, high = page.viewportSize()!.height;
  if (sheet) { expect(sheet.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1); expect(Math.round(sheet.y + sheet.height)).toBe(high); }
}
const close = (page: Page) => button(page, 'Close').tap();

for (const theme of ['light', 'dark'] as const) test('time, filament, what to look at and every layer, ' + theme, async ({ page, browserName }) => {
  await page.emulateMedia({ colorScheme: theme });
  const h = await host(page), errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  h.code = FAULT;
  await toSave(page);
  await expect(id(page, 'phone-no-layers')).toHaveCount(0);
  await fine(page);
  await layers(page);
  await shot(page, `layers-${theme}`);
  await expect(id(page, 'phone-time')).toContainText(/\d+ (h|min).*\d g of filament/);
  await expect(id(page, 'phone-look')).toContainText('to look at');
  await fine(page);
  await scan(page);
  expect(await layer(page)).toBe(60);
  // One long slider, with a button for one layer at each end of it.
  const [less, slider, more] = await Promise.all([button(page, 'One layer down'), id(page, 'layer-slider'), button(page, 'One layer up')].map(async (l) => (await l.boundingBox())!));
  expect(slider!.width).toBeGreaterThan(240);
  expect([Math.round(less!.y), Math.round(more!.y)]).toEqual([Math.round(slider!.y), Math.round(slider!.y)]);
  await button(page, 'One layer down').tap();
  await button(page, 'One layer down').tap();
  expect(await layer(page)).toBe(58);
  await button(page, 'One layer up').tap();
  await expect(id(page, 'layer-of')).toHaveText('59 of 60 · 11.8 mm');
  await id(page, 'layer-slider').press('ArrowLeft');
  expect(await layer(page)).toBe(58);

  // The list stays open while the picture above goes to the place.
  await id(page, 'phone-look').tap();
  await expect(id(page, 'look-row').first()).toContainText('in the air');
  await fine(page);
  await scan(page);
  await id(page, 'look-show').first().tap();
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__charmStudio.layers!.ringAt())).not.toBeNull();
  // The slider follows the ring a moment later on a slow computer.
  await expect.poll(() => layer(page)).toBeLessThan(40);
  await shot(page, `look-${theme}`);
  await expect(id(page, 'phone-sheet')).toBeVisible();
  await close(page);
  await expect(id(page, 'phone-look')).toBeFocused();

  for (const list of ['phone-time', 'phone-filament', 'phone-printer', 'phone-files']) {
    await id(page, list).tap();
    await expect(id(page, 'phone-sheet')).toBeVisible();
    await fine(page);
    await scan(page);
    await page.keyboard.press('Escape');
    await expect(id(page, 'phone-sheet')).toHaveCount(0);
  }
  if (browserName === 'chromium' && theme === 'light') await fingers(page);
  expect(errors).toEqual([]);

  // Leaving the step gives the memory back, on the graphics chip too.
  await button(page, 'Back').tap();
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__charmStudio.layers)).toBeUndefined();
  await id(page, 'phone-next').tap();
  await expect(id(page, 'layers-show')).toBeEnabled({ timeout: 60_000 });
  await expect(id(page, 'phone-time')).toHaveCount(0);
});

/** Real touches: one finger on the picture goes through the layers, two turn and zoom, and pulling the list down closes it. */
async function fingers(page: Page) {
  const cdp: CDPSession = await page.context().newCDPSession(page), box = (await page.locator('.phone-layers canvas').boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...at: [number, number][]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([a, b], i) => ({ x: x + a, y: y + b, id: i })) });
  const view = () => page.evaluate(() => { const { camera, controls } = (window as unknown as W).__charmStudio.layers!; return { angle: camera.quaternion.toArray(), far: camera.position.distanceTo(controls.target) }; });
  await button(page, 'Show everything').tap();
  const before = await layer(page), was = await view();
  await send('touchStart', [-50, 0]);
  for (const a of [-40, -20, 0, 20, 50]) await send('touchMove', [a, 0]);
  await send('touchEnd');
  const after = await layer(page);
  // 100 of 390 px is a quarter of the print.
  expect(after - before).toBeGreaterThan(12);
  expect(after - before).toBeLessThan(19);
  expect((await view()).angle).toEqual(was.angle);
  await send('touchStart', [-30, 0], [30, 0]);
  for (const a of [10, 20, 30]) await send('touchMove', [-30 - a, 0], [30 - a, 0]);
  await send('touchEnd');
  const turned = await view();
  expect(turned.angle).not.toEqual(was.angle);
  expect(await layer(page)).toBe(after);
  await send('touchStart', [-30, 0], [30, 0]);
  await send('touchMove', [-45, 0], [45, 0]);
  await send('touchMove', [-60, 0], [60, 0]);
  await page.waitForTimeout(60);
  await send('touchEnd');
  expect((await view()).far).toBeLessThan(turned.far * 0.8);

  // Straight after a gesture Chrome may swallow a tap, so a hand's moment lies between.
  await page.waitForTimeout(400);
  await id(page, 'phone-files').tap();
  await expect(id(page, 'phone-sheet')).toBeVisible();
  await settle(page);
  const head = (await page.locator('.phone-sheet-head h2').boundingBox())!, from = [head.x + 40 - x, head.y + 10 - y] as [number, number];
  await send('touchStart', from);
  // As slowly as a hand: after a flick at no time at all Chrome swallows the tap that comes next.
  for (let d = 5; d <= 120; d += 5) { await send('touchMove', [from[0], from[1] + d]); await page.waitForTimeout(16); }
  await page.waitForTimeout(60);
  await send('touchEnd');
  await expect(id(page, 'phone-sheet')).toHaveCount(0);
  await cdp.detach();
}

test('the file that is saved is the one whose layers were shown; a filament for the stamp alone shows at once and asks for new layers', async ({ page }) => {
  const h = await host(page);
  await toSave(page);
  await layers(page);
  expect(h.sent).toHaveLength(1);
  await id(page, 'phone-save').tap();
  await expect(id(page, 'phone-ready')).toBeVisible({ timeout: 60_000 });
  const download = page.waitForEvent('download');
  await button(page, 'Keep on phone').tap();
  expect(Buffer.compare(readFileSync(await (await download).path()), h.sent[0]!)).toBe(0);
  await fine(page);

  // Back goes to what can be chosen, with the layers still there.
  await button(page, 'Back').tap();
  await expect(id(page, 'phone-time')).toBeVisible();
  await expect(id(page, 'phone-layers')).toBeVisible();
  await id(page, 'phone-filament').tap();
  await expect(id(page, 'phone-spool')).toHaveText([/^Stamp/, /^Cookie cutter/, /^All parts/]);
  await id(page, 'phone-spool').first().tap();
  await fine(page);
  await scan(page);
  await id(page, 'choice-search').fill('Bambu PLA Basic Red');
  await page.locator('.filament-colour').first().tap();
  // Back in the list, with the new one; the old layers are gone, and the parts are in sight in their colours.
  await expect(id(page, 'phone-spool').first()).toContainText('PLA Basic');
  await expect(id(page, 'phone-layers')).toHaveCount(0);
  await expect(page.locator('.phone-view canvas')).toBeInViewport();
  const slots = () => page.evaluate(() => { const p = (window as unknown as W).__charmStudio.docStore.project; return Object.values(p.nodes).filter((n) => n.kind === 'stamp' || n.kind === 'cutter').map((n) => [n.kind, p.printing.filaments.find((f) => f.id === (n as { filamentId?: string }).filamentId)?.name ?? null]); });
  expect(Object.fromEntries(await slots())).toMatchObject({ stamp: 'Bambu PLA Basic' });
  await close(page);
  await expect(id(page, 'layers-show')).toBeEnabled({ timeout: 60_000 });
  await shot(page, 'filament-chosen');
  await button(page, 'Undo').tap();
  await expect(id(page, 'phone-filament')).not.toContainText('Red');
});

test('without Bambu Studio the step is as it was, with one short line, and nothing is asked but whether it is there', async ({ page }) => {
  const h = await host(page, false);
  await toSave(page, 'Bunny', true);
  // Every part has its own filament, here too.
  await id(page, 'phone-filament').tap();
  await expect(id(page, 'phone-spool')).toHaveText([/^Stamp/, /^Cookie cutter/, /^Handle/, /^All parts/]);
  await close(page);
  await expect(id(page, 'phone-no-layers')).toContainText('Your computer shows how long it prints');
  await expect(id(page, 'phone-not-looked')).toContainText('Does a part need support? See the Print page');
  await expect(id(page, 'layers-show')).toHaveCount(0);
  await fine(page);
  await scan(page);
  await button(page, 'Where can I see the print time?').tap();
  await expect(id(page, 'help-text')).toContainText('the computer that has Bambu Studio');
  await page.keyboard.press('Escape');
  await id(page, 'phone-save').tap();
  await expect(id(page, 'phone-ready')).toBeVisible({ timeout: 60_000 });
  expect(h.asked.filter((a) => a !== 'status')).toEqual([]);
});

test('what is not looked at says so, with the way to the Print page; with its layers there it does not', async ({ page }) => {
  await host(page);
  await toSave(page, 'Bunny');
  await expect(id(page, 'layers-show')).toBeEnabled({ timeout: 90_000 });
  await id(page, 'phone-not-looked').getByRole('button').tap();
  await expect(id(page, 'print-save')).toBeVisible({ timeout: 30_000 });
  // The way back stands below the page and covers nothing of it.
  const way = (await button(page, 'Phone layout').boundingBox())!, side = (await page.locator('.print-side').boundingBox())!;
  expect(way.y).toBeGreaterThanOrEqual(side.y + side.height - 0.5);
  expect(way.y + way.height).toBeLessThanOrEqual(664);
  // Nothing of the page behind shows beside it, and the name of the design is not cut off above.
  expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x!, y!)?.closest('.print-place'), [way.x - 20, way.y + way.height / 2])).toBe(true);
  expect(await page.locator('.print-place').evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  expect((await page.locator('.print-from strong').boundingBox())!.y).toBeGreaterThanOrEqual((await page.locator('.print-top').boundingBox())!.y);
  if (process.env['SHOTS']) await page.screenshot({ path: `${process.env['SHOTS']}/phone-print-way-back.png` });
  // Back on the phone the design is still there.
  await button(page, 'Phone layout').tap();
  await expect(id(page, 'phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
  await id(page, 'phone-next').tap();
  await expect(id(page, 'layers-show')).toBeEnabled({ timeout: 90_000 });
  await id(page, 'layers-show').tap();
  await expect(id(page, 'phone-same-file')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'phone-not-looked')).toHaveCount(0);
});

test('it can be stopped, and what goes wrong is said', async ({ page }) => {
  const h = await host(page);
  h.hold = true;
  await toSave(page);
  await id(page, 'layers-show').tap();
  await expect(id(page, 'layers-says')).toContainText('Bambu Studio is working out the layers');
  await fine(page);
  await scan(page);
  await id(page, 'layers-stop').tap();
  await expect(id(page, 'layers-run')).toHaveCount(0);
  await expect.poll(() => h.asked.filter((a) => a.endsWith('/stop')).length).toBeGreaterThan(0);
  h.hold = false;
  h.fail = 'too-long';
  await id(page, 'layers-show').tap();
  await expect(id(page, 'layers-problem')).toContainText('longer than ten minutes');
  await fine(page);
  // Leaving while it works stops it on the computer too.
  delete h.fail;
  h.hold = true;
  await id(page, 'layers-show').tap();
  await expect(id(page, 'layers-says')).toContainText('Bambu Studio is working out the layers');
  const stops = h.asked.filter((a) => a.endsWith('/stop')).length;
  await button(page, 'Back').tap();
  await expect.poll(() => h.asked.filter((a) => a.endsWith('/stop')).length).toBeGreaterThan(stops);
});

for (const [what, css] of [['twice as large', 'html { font-size: 200% !important; }'], ['in a wide font', '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }']] as const) test('layers with letters ' + what, async ({ page }) => {
  await host(page);
  await toSave(page);
  await page.addStyleTag({ content: css });
  for (const size of [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(size);
    await settle(page);
    if (await id(page, 'layers-show').count()) await layers(page);
    await page.locator('.phone-slider').scrollIntoViewIfNeeded();
    expect(await unusable(page), JSON.stringify(size)).toEqual([]);
    await expect(id(page, 'phone-save')).toBeInViewport({ ratio: 1 });
    // The picture is large enough to see something in it.
    expect((await page.locator('.phone-layers canvas').boundingBox())!.height, JSON.stringify(size)).toBeGreaterThan(110);
    for (const list of ['phone-time', 'phone-filament', 'phone-printer']) {
      await id(page, list).tap();
      await settle(page);
      expect(await unusable(page), `${JSON.stringify(size)} ${list}`).toEqual([]);
      await shot(page, `${what.replaceAll(' ', '-')}-${size.width}-${list}`);
      await close(page);
    }
  }
});

test('a name of one’s own stays in My designs when the next cookie is begun', async ({ page }) => {
  await page.goto('/');
  await button(page, 'Write a name').tap();
  await page.getByLabel('Name', { exact: true }).fill('Mia');
  await expect(id(page, 'phone-name-cookie')).toBeVisible();
  await button(page, 'Use this name').tap();
  await expect(id(page, 'phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
  await button(page, 'Back').tap();
  await button(page, 'Pick a shape').tap();
  await id(page, 'phone-shapes').getByRole('button', { name: 'Bunny', exact: true }).tap();
  await expect(id(page, 'phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
  await button(page, 'Back').tap();
  await button(page, 'My designs').tap();
  await expect(id(page, 'phone-designs').getByRole('button')).toHaveText([/^Bunny/, /^Mia/]);
});
