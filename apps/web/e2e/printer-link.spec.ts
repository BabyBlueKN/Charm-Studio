/** The printers at home: their own tab, and what the Print page takes from them (W-85), with a stand-in for the owner's server: no printer is needed or asked. The server itself: tools/printers.test.ts. SHOTS=<folder> saves pictures. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { split } from './balls';
import { scan, unusable } from './phoneUse';
import { toSplit } from './places';
import { axe, reach, settle } from './reach';

test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await settle(page); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const roll = (slot: number, hex: string | null, line = '', left: number | null = null) => ({ ams: 1, slot, filled: !!hex, type: hex ? 'PLA' : '', line, code: '', hex, left });
const A1 = {
  id: 'p1', name: 'Workshop', model: 'A1', link: 'on', camera: true, status: { phase: 'printing', percent: 43, minutesLeft: 80, layer: 120, layers: 300, job: 'A bunny with a very long name that does not fit on one line', fault: false },
  temps: { nozzles: [{ now: 220, to: 220 }], bed: { now: 61, to: 65 }, chamber: null },
  rolls: [roll(1, '#a3d8e1', 'PLA Matte', 62), roll(2, null), roll(3, '#00ae42', 'PLA Basic', 90), { ...roll(4, null), filled: true }],
};
const X2D = { id: 'p2', name: 'X2D', model: 'X2D', link: 'on', status: { phase: 'idle', percent: null, minutesLeft: null, layer: null, layers: null, job: '', fault: false }, rolls: [roll(1, '#ffffff', 'PLA Basic', 12)], temps: { nozzles: [{ now: 28, to: null }, { now: 27, to: null }], bed: { now: 25, to: null }, chamber: { now: 26, to: null } } };

async function home(page: Page, printers: object[] | null) {
  const h = { list: printers, asked: 0, gone: false, pictures: 0, dark: false, no: false, noPicture: false, off: false };
  await page.context().route('**/__charm_status', (r) => (h.off ? r.abort() : r.fulfill({ json: h.list ? { printers: true } : {} })));
  // A picture of one colour, drawn by the browser of the test.
  await page.context().route('**/__charm_printers/p1/picture', async (r) => {
    h.pictures++;
    expect(r.request().headers()['x-charm-printers']).toBe('1');
    if (h.no || h.noPicture) return r.fulfill({ status: 403, json: { error: 'not-allowed' } });
    if (h.dark) return r.fulfill({ status: 503, json: { error: 'no-picture' } });
    const jpeg = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d')!; g.fillStyle = '#567'; g.fillRect(0, 0, 320, 180); g.fillStyle = '#fc6'; g.fillRect(120, 90, 80, 60); return c.toDataURL('image/jpeg').split(',')[1]!; });
    return r.fulfill({ status: 200, contentType: 'image/jpeg', body: Buffer.from(jpeg, 'base64') });
  });
  await page.context().route('**/__charm_printers', (r) => {
    h.asked++;
    expect(r.request().method()).toBe('GET');
    expect(r.request().headers()['x-charm-printers']).toBe('1');
    if (h.no) return r.fulfill({ status: 403, json: { error: 'not-allowed' } });
    return h.gone || h.off ? r.abort() : r.fulfill({ json: { printers: h.list } });
  });
  return h;
}

test('the tab Printers: how each is, and what is in it; without printers there is no tab', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  const h = await home(page, [A1, X2D]);
  await page.goto('/');
  const tab = id(page, 'tab-printers'), all = id(page, 'printers'), a1 = id(page, 'printer-one').first();
  await expect(tab).toBeVisible();
  // The app is open, but nobody looks: no printer is asked, and no camera.
  await page.waitForTimeout(1000);
  expect([h.asked, h.pictures]).toEqual([0, 0]);
  // One tab more, which came after the bar was there: the bar still has room for all of it.
  const over = () => page.locator('.toolbar').evaluate((e) => e.scrollWidth - e.clientWidth);
  for (const width of [1100, 1024, 768]) {
    await page.setViewportSize({ width, height: 800 });
    for (const t of ['cookie', 'editor', 'print', 'printers']) {
      await id(page, `tab-${t}`).click();
      await settle(page);
      expect(await over(), `${t} at ${width}`).toBeLessThanOrEqual(1);
    }
    for (const t of ['cookie', 'editor']) {
      await id(page, `tab-${t}`).click();
      await page.evaluate(() => localStorage.removeItem('charm-studio:printers-added'));
      await page.reload();
      await expect(tab).toBeVisible();
      await settle(page);
      expect(await over(), `${t} at ${width}, opened`).toBeLessThanOrEqual(1);
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  // By keyboard, beside the Inventory. No design is open.
  await id(page, 'tab-inventory').click();
  await page.keyboard.press('ArrowRight');
  await expect(tab).toBeFocused();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(id(page, 'printer-state')).toHaveText(['Printing', 'Ready']);
  await expect(id(page, 'printer-percent')).toHaveText(['43 %']);
  await expect(id(page, 'printer-far')).toHaveText(['1 h 20 min leftLayer 120 of 300']);
  await expect(id(page, 'printer-temps')).toHaveText(['Nozzle220 °CPlate61 °C, heating to 65 °C', 'Left nozzle28 °CRight nozzle27 °CPlate25 °CChamber26 °C']);
  await expect(id(page, 'printer-roll')).toHaveText(['Slot 1PLA Matte, 62 % left', 'Slot 2Empty', 'Slot 3PLA Basic, 90 % left', 'Slot 4Not named on the printer', 'Slot 1PLA Basic, 12 % left']);
  // The camera of the A1 only: a new picture by itself.
  await expect(id(page, 'printer-camera')).toHaveCount(1);
  await expect.poll(() => id(page, 'printer-picture').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(320);
  const before = await id(page, 'printer-picture').getAttribute('src');
  await expect(id(page, 'printer-picture')).not.toHaveAttribute('src', before!);
  // Nothing on it can be pressed: it only shows.
  await expect(all.locator('button, a, input, select')).toHaveCount(0);
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => { document.documentElement.dataset['theme'] = t; }, theme);
    await shot(page, `printers-${theme}`);
    expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
    expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  }
  // On Print one short line says the same, and leads to it.
  await id(page, 'tab-print').click();
  await expect(id(page, 'printer-line')).toHaveText(['Workshop: printing, 43 %']);
  await shot(page, 'print-line');
  const seen = h.pictures;
  await page.waitForTimeout(2500);
  expect(h.pictures).toBe(seen);
  // A change comes by itself; a fault says where to look.
  h.list = [{ ...A1, status: { ...A1.status, phase: 'paused', fault: true, faultCode: '0300-400C' } }, { id: 'p2', name: 'X2D', model: 'X2D', link: 'code' }];
  await expect(id(page, 'printer-line')).toHaveText(['Workshop: problem, 43 %']);
  await id(page, 'my-printers').click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(id(page, 'printer-fault')).toHaveText('The printer reports a problem (0300-400C). Look at its screen.');
  await expect(all).toContainText('The access code has changed.');
  await shot(page, 'printers-fault');
  // Without a picture for a while the old one goes: it would look like now.
  h.dark = true;
  await expect(id(page, 'printer-camera')).toHaveText('No picture from the camera.', { timeout: 20_000 });
  h.gone = true;
  await expect(id(page, 'printers-wait')).toContainText('does not answer');
  await expect(a1).toHaveText('Workshop A1Not known now');
  // Opened anew while the computer does not answer: the tab is there, and goes on when it does.
  h.off = true;
  await page.reload();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(id(page, 'printers-wait')).toContainText('does not answer');
  [h.off, h.gone] = [false, false];
  await expect(a1).toContainText('Workshop', { timeout: 30_000 });
  // Not for this person any more: the names go, and the tab with them, back to where one was.
  h.no = true;
  await expect(tab).toHaveCount(0, { timeout: 20_000 });
  await expect(all).toHaveCount(0);
  await expect(id(page, 'tab-editor')).toHaveAttribute('aria-selected', 'true');

  h.no = false;
  h.list = null;
  await page.reload();
  await id(page, 'tab-print').click();
  await expect(id(page, 'print-nothing')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(id(page, 'my-printers')).toHaveCount(0);
  await expect(tab).toHaveCount(0);
  // One line in the settings says how to get it.
  await id(page, 'open-settings').click();
  await id(page, 'settings-printer').click();
  await expect(id(page, 'option-printers')).toContainText('npm run printers:add');
  await expect(id(page, 'set-printers')).toHaveCount(0);

  // A no that only the camera hears counts for all: the list itself would still answer.
  h.list = [A1, X2D];
  h.dark = false;
  await page.reload();
  await id(page, 'open-settings').click();
  await id(page, 'settings-printer').click();
  await id(page, 'set-printers').click();
  await expect(id(page, 'printer-picture')).toBeVisible();
  h.noPicture = true;
  await expect(all).toHaveCount(0);
  await page.waitForTimeout(5000);
  await expect(tab).toHaveCount(0);
});

test('the slot list takes over what is in the printer, by itself', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  const h = await home(page, [{ ...A1, rolls: [roll(1, null), roll(2, null), roll(3, null), roll(4, null)] }]);
  await page.goto('/');
  await split(page);
  await id(page, 'tab-print').click();
  await id(page, 'print-printer').first().selectOption('N2S');
  // In its colours: three filaments.
  await expect(id(page, 'print-order-choice')).toBeVisible({ timeout: 90_000 });
  await id(page, 'print-order-layers').click();
  const list = id(page, 'goes-where-list').first(), rows = list.locator('tr');
  await expect(rows).toHaveCount(3, { timeout: 90_000 });
  const all = await rows.count(), sum = id(page, 'load-sum');
  await expect(sum).toHaveText(`Put in ${all}.`);
  await expect(rows.locator('th').first()).toHaveText('Slot 1');
  await expect(id(page, 'goes-put').first()).toHaveText('Put it in');
  const first = await rows.first().evaluate((r) => { const [, a, b, c] = /(\d+), (\d+), (\d+)/.exec(getComputedStyle(r.querySelector('i')!).backgroundColor)!; return `#${[a, b, c].map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`; });
  const line = (await rows.first().locator('.goes-name > span').innerText()).split(', ')[0]!;
  // The first filament hangs in slot 4, and in the others are rolls that this plate does not need.
  h.list = [{ ...A1, rolls: [roll(1, '#123456', 'PLA Silk'), { ...roll(2, null), filled: true }, roll(3, null), roll(4, first, line)] }];
  await expect(rows.first().locator('th')).toHaveText('Slot 4');
  await expect(rows.first()).toContainText('In the printer');
  await expect(rows.nth(1).locator('th')).toHaveText('Slot 3');
  await expect(rows.nth(1)).toContainText('Put it in');
  await expect(sum).toHaveText(new RegExp(`^Put in ${all - 1}`));
  await id(page, 'goes-where').first().scrollIntoViewIfNeeded();
  await shot(page, 'slots-from-the-printer');
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  // A second one of the same model: neither is taken by itself, also when only one of them answers.
  const second = { ...A1, id: 'p2', name: 'Kitchen', rolls: [roll(1, null), roll(2, first, line), roll(3, null), roll(4, null)] };
  h.list = [{ id: 'p1', name: 'Workshop', model: 'A1', link: 'off' }, second];
  const which = id(page, 'which-printer').first();
  await expect(which).toBeVisible();
  await expect(id(page, 'goes-there')).toHaveCount(0);
  await expect(rows.first().locator('th')).toHaveText('Slot 1');
  await expect(sum).toHaveCount(0);
  // Nor can anything be said of them before it is known which is meant.
  await expect(id(page, 'say-loaded')).toHaveCount(0);
  await expect(id(page, 'loaded-these')).toHaveCount(0);
  await shot(page, 'which-printer');
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  // Of the one that is not heard the person says it, and that is not taken for the other.
  await which.selectOption({ label: 'Workshop' });
  await id(page, 'loaded-these').click();
  await expect(sum).toHaveText('Everything is loaded.');
  // The browser keeps it under the printer's number: no name stays in it.
  const kept = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect([kept.includes('A1: p1'), /Workshop|Kitchen/.test(kept)]).toEqual([true, false]);
  await which.selectOption({ label: 'Kitchen' });
  await expect(rows.first().locator('th')).toHaveText('Slot 2');
  await expect(sum).toHaveText(new RegExp(`^Put in ${all - 1}`));
  // Out of reach: the numbers of the file again.
  h.list = [{ id: 'p1', name: 'Workshop', model: 'A1', link: 'off' }];
  await expect(rows.first().locator('th')).toHaveText('Slot 1');
  await expect(id(page, 'goes-there')).toHaveCount(0);
  await expect(sum).toHaveCount(0);
  // Then the person can say what is in it: the first filament in slot 2.
  await id(page, 'say-loaded').locator('summary').click();
  const slot = id(page, 'say-slot');
  await expect(slot).toHaveCount(4);
  await slot.nth(1).selectOption({ index: 2 });
  await expect(id(page, 'goes-there')).toHaveCount(1);
  await expect(rows.filter({ has: page.getByTestId('goes-there') }).locator('th')).toHaveText('Slot 2');
  await id(page, 'goes-where').first().scrollIntoViewIfNeeded();
  await shot(page, 'said-by-the-person');
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
  // One press for all of the list, and back.
  await id(page, 'loaded-these').click();
  await expect(sum).toHaveText('Everything is loaded.');
  await expect(id(page, 'goes-there')).toHaveCount(all);
  await expect(id(page, 'loaded-these')).toHaveCount(0);
  await expect(id(page, 'loaded-undo')).toBeFocused();
  await shot(page, 'loaded-these');
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(id(page, 'goes-there')).toHaveCount(1);
  await expect(id(page, 'loaded-these')).toBeVisible();
  // What the printer says counts for more.
  h.list = [{ ...A1, rolls: [roll(1, null), roll(2, null), roll(3, null), roll(4, null)] }];
  await expect(sum).toHaveText(`Put in ${all}.`);
  await expect(id(page, 'say-loaded')).toHaveCount(0);
  await expect(id(page, 'loaded-these')).toHaveCount(0);

  // Said for this model: with another one open it is not taken back from there.
  h.list = [{ ...A1, link: 'off', rolls: [] }, { ...second, link: 'off', rolls: [] }];
  await which.selectOption({ label: 'Kitchen' });
  await id(page, 'loaded-these').click();
  await expect(id(page, 'loaded-undo')).toBeVisible();
  const again = async (): Promise<void> => {
    await split(page);
    await id(page, 'tab-print').click();
    await id(page, 'print-printer').first().selectOption('N2S');
    await id(page, 'print-order-layers').click({ timeout: 90_000 });
  };
  await toSplit(page);
  await id(page, 'model-close').click();
  await again();
  await expect(sum).toHaveText('Everything is loaded.', { timeout: 90_000 });
  await expect(id(page, 'loaded-undo')).toHaveCount(0);
  // The computer at home does not answer: it is still known that there are two, and which one was chosen.
  h.off = true;
  await page.reload();
  await again();
  await expect(id(page, 'which-unknown')).toContainText('that you chose last', { timeout: 90_000 });
  await expect(sum).toHaveText('Everything is loaded.');
  await shot(page, 'which-unknown');
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
});

test('on the phone the printers are one tap away, large enough for a finger', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const h = await home(page, [{ ...A1, status: { ...A1.status, phase: 'paused', fault: true, faultCode: '0300-400C' } }, X2D]);
  await page.goto('/');
  await expect(id(page, 'printer-line')).toHaveText(['WorkshopProblem. Paused 43 %, 1 h 20 min left', 'X2DReady']);
  await shot(page, 'phone-start');
  expect(await unusable(page)).toEqual([]);
  await id(page, 'my-printers').click();
  const all = id(page, 'printers');
  await expect(all).toBeVisible();
  await expect(id(page, 'printer-fault')).toContainText('0300-400C');
  h.list = [A1, X2D];
  await expect(id(page, 'printer-fault')).toHaveCount(0);
  await expect.poll(() => id(page, 'printer-picture').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(320);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => { document.documentElement.dataset['theme'] = t; }, theme);
      await shot(page, `phone-printers-${width}-${theme}`);
      await scan(page);
    }
    expect(await all.locator('.printers-page').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
  }
  expect(await unusable(page)).toEqual([]);
  // Back to the first page; then nobody looks at the camera any more.
  await id(page, 'printers-close').click();
  await expect(all).toHaveCount(0);
  await expect(id(page, 'my-printers')).toBeVisible();
  // Also from the menu, and closed by a no.
  await id(page, 'phone-menu').click();
  await page.getByRole('menuitem', { name: /^Printers/ }).click();
  await expect(all).toBeVisible();
  h.no = true;
  await expect(all).toHaveCount(0, { timeout: 20_000 });
  await expect(id(page, 'my-printers')).toHaveCount(0);
});
