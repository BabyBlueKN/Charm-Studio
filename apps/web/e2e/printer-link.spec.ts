/** The printers at home on the Print page (W-85), with a stand-in for the owner's server: no printer is needed or asked. The server itself: tools/printers.test.ts. SHOTS=<folder> saves pictures. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { split } from './balls';
import { axe, reach, settle } from './reach';

test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await settle(page); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const roll = (slot: number, hex: string | null, line = '', left: number | null = null) => ({ ams: 1, slot, filled: !!hex, type: hex ? 'PLA' : '', line, code: '', hex, left });
const A1 = {
  id: 'p1', name: 'Workshop', model: 'A1', link: 'on', camera: true, status: { phase: 'printing', percent: 43, minutesLeft: 80, layer: 120, layers: 300, job: 'A bunny with a very long name that does not fit on one line', fault: false },
  rolls: [roll(1, '#a3d8e1', 'PLA Matte', 62), roll(2, null), roll(3, '#00ae42', 'PLA Basic', 90), { ...roll(4, null), filled: true }],
};
const X2D = { id: 'p2', name: 'X2D', model: 'X2D', link: 'on', status: { phase: 'idle', percent: null, minutesLeft: null, layer: null, layers: null, job: '', fault: false }, rolls: [roll(1, '#ffffff', 'PLA Basic', 12)] };

async function home(page: Page, printers: object[] | null) {
  const h = { list: printers, asked: 0, gone: false, pictures: 0, dark: false };
  await page.context().route('**/__charm_status', (r) => r.fulfill({ json: h.list ? { printers: true } : {} }));
  // A picture of one colour, drawn by the browser of the test.
  await page.context().route('**/__charm_printers/p1/picture', async (r) => {
    h.pictures++;
    expect(r.request().headers()['x-charm-printers']).toBe('1');
    if (h.dark) return r.fulfill({ status: 503, json: { error: 'no-picture' } });
    const jpeg = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d')!; g.fillStyle = '#567'; g.fillRect(0, 0, 320, 180); g.fillStyle = '#fc6'; g.fillRect(120, 90, 80, 60); return c.toDataURL('image/jpeg').split(',')[1]!; });
    return r.fulfill({ status: 200, contentType: 'image/jpeg', body: Buffer.from(jpeg, 'base64') });
  });
  await page.context().route('**/__charm_printers', (r) => {
    h.asked++;
    expect(r.request().method()).toBe('GET');
    expect(r.request().headers()['x-charm-printers']).toBe('1');
    return h.gone ? r.abort() : r.fulfill({ json: { printers: h.list } });
  });
  return h;
}

test('how the printers are, and what is in every slot; without printers nothing is there', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const h = await home(page, [A1, X2D]);
  await page.goto('/');
  await id(page, 'tab-print').click();
  await expect(id(page, 'printer-line')).toHaveText(['WorkshopPrinting 43 %, 1 h 20 min left', 'X2DReady']);
  await expect(id(page, 'printers-box')).toBeHidden();
  // The camera is not asked before somebody looks.
  expect(h.pictures).toBe(0);
  // By keyboard, and closed again with Escape.
  await id(page, 'my-printers-open').focus();
  await page.keyboard.press('Enter');
  const box = id(page, 'printers-box');
  await expect(box).toBeVisible();
  await expect(id(page, 'printer-roll')).toHaveText(['Slot 1PLA Matte, 62 % left', 'Slot 2Empty', 'Slot 3PLA Basic, 90 % left', 'Slot 4Not named on the printer', 'Slot 1PLA Basic, 12 % left']);
  await expect(box).toContainText('Layer 120 of 300, ready in 1 h 20 min');
  // The camera of the A1 only: a new picture by itself.
  await expect(id(page, 'printer-camera')).toHaveCount(1);
  await expect.poll(() => id(page, 'printer-picture').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(320);
  const before = await id(page, 'printer-picture').getAttribute('src');
  await expect(id(page, 'printer-picture')).not.toHaveAttribute('src', before!);
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => { document.documentElement.dataset['theme'] = t; }, theme);
    await shot(page, `printers-${theme}`);
    expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  }
  // The open list lies over the page, as a menu does, but not over the tabs; the page under it is looked at when it is closed.
  expect((await reach(page)).filter((f) => f.kind !== 'covered' || f.what.startsWith('#tab-')).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  // A change comes by itself; a fault says where to look.
  h.list = [{ ...A1, status: { ...A1.status, phase: 'paused', fault: true } }, { id: 'p2', name: 'X2D', model: 'X2D', link: 'code' }];
  await expect(id(page, 'printer-fault')).toHaveText('The printer reports something. Look at its screen.');
  await expect(box).toContainText('The access code has changed.');
  await shot(page, 'printers-fault');
  // Without a picture for a while the old one goes: it would look like now.
  h.dark = true;
  await expect(id(page, 'printer-camera')).toHaveText('No picture from the camera.', { timeout: 20_000 });
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  await expect(id(page, 'printer-camera')).toHaveCount(0);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  h.gone = true;
  await expect(id(page, 'printer-line').first()).toHaveText('WorkshopComputer not reachable');

  h.gone = false;
  h.list = null;
  await page.reload();
  await id(page, 'tab-print').click();
  await expect(id(page, 'print-nothing')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(id(page, 'my-printers')).toHaveCount(0);
});

test('the slot list takes over what is in the printer, by itself', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  const h = await home(page, [{ ...A1, rolls: [roll(1, null), roll(2, null), roll(3, null), roll(4, null)] }]);
  await page.goto('/');
  await split(page);
  await id(page, 'tab-print').click();
  await id(page, 'print-printer').first().selectOption('N2S');
  const list = id(page, 'goes-where-list').first(), rows = list.locator('tr');
  await expect(rows.first()).toBeVisible({ timeout: 120_000 });
  await expect(rows.locator('th').first()).toHaveText('Slot 1');
  await expect(id(page, 'goes-put').first()).toHaveText('Put it in');
  const first = await rows.first().evaluate((r) => { const [, a, b, c] = /(\d+), (\d+), (\d+)/.exec(getComputedStyle(r.querySelector('i')!).backgroundColor)!; return `#${[a, b, c].map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`; });
  // The first filament hangs in slot 4, and in the others are rolls that this plate does not need.
  h.list = [{ ...A1, rolls: [roll(1, '#123456', 'PLA Silk'), { ...roll(2, null), filled: true }, roll(3, null), roll(4, first)] }];
  await expect(rows.first().locator('th')).toHaveText('Slot 4');
  await expect(rows.first()).toContainText('In the printer');
  await expect(rows.nth(1).locator('th')).toHaveText('Slot 3');
  await expect(rows.nth(1)).toContainText('Put it in');
  await id(page, 'goes-where').first().scrollIntoViewIfNeeded();
  await shot(page, 'slots-from-the-printer');
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  // Out of reach: the numbers of the file again.
  h.list = [{ id: 'p1', name: 'Workshop', model: 'A1', link: 'off' }];
  await expect(rows.first().locator('th')).toHaveText('Slot 1');
  await expect(id(page, 'goes-there')).toHaveCount(0);
});

test('"Open on the computer" hands over the very file, and says what to look at before printing', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1024, height: 768 });
  const sent: { name: string; bytes: number; start: string }[] = [], downloads: string[] = [];
  let answer: { status: number; json: object } = { status: 200, json: { opened: true } }, go: () => void = () => undefined;
  const wait = new Promise<void>((done) => { go = done; });
  await page.context().route('**/__charm_status', (r) => r.fulfill({ json: { studio: true } }));
  await page.context().route('**/__charm_studio', async (r) => {
    const q = r.request(), body = q.postDataBuffer();
    expect([q.method(), q.headers()['x-charm-studio'], q.headers()['content-type']]).toEqual(['POST', '1', 'model/3mf']);
    sent.push({ name: decodeURIComponent(q.headers()['x-charm-name'] ?? ''), bytes: body?.length ?? 0, start: body?.toString('latin1', 0, 2) ?? '' });
    if (sent.length === 1) await wait;
    await r.fulfill(answer);
  });
  page.on('download', (d) => downloads.push(d.suggestedFilename()));
  await page.goto('/');
  await split(page);
  await id(page, 'tab-print').click();
  await id(page, 'print-printer').first().selectOption('N2S');
  const open = id(page, 'print-open-there'), save = id(page, 'print-save'), said = id(page, 'print-said');
  await expect(open).toBeEnabled({ timeout: 120_000 });
  await expect(open).toHaveText('Open on the computer');
  for (const theme of ['dark', 'light']) {
    await page.evaluate((t) => { document.documentElement.dataset['theme'] = t; }, theme);
    await shot(page, `open-there-${theme}`);
    expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  }
  await open.click();
  await expect(open).toHaveText('Opening…');
  await expect(save).toBeDisabled();
  go();
  await expect(said).toHaveText(/^Open in Bambu Studio on the computer\. Before you press Print there: is it the right printer, is its plate empty/);
  expect(sent).toEqual([{ name: expect.stringMatching(/\.3mf$/) as string, bytes: expect.any(Number) as number, start: 'PK' }]);
  expect(sent[0]!.bytes).toBeGreaterThan(1000);
  expect(downloads).toEqual([]);
  await shot(page, 'open-there-done');
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);

  // It did not open: said in plain words, and the usual Save still works and is what counts then.
  answer = { status: 503, json: { error: 'no-studio' } };
  await open.click();
  await expect(said).toHaveText(/^Bambu Studio is not on the computer any more/, { timeout: 60_000 });
  const saved = page.waitForEvent('download');
  await save.click();
  await saved;
  await expect(said).toHaveText(/^Saved/);
  expect([sent.length, downloads.length]).toEqual([2, 1]);
});
