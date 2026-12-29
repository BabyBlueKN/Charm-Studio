/**
 * The thin post beside a tip that may stay soft (W-70e): what it takes before one adds it, that it stands beside its part on the plate and in the file,
 * goes with it, and can be taken off. With a stand-in for the owner's server and made layers; what the post does to a print is read from sliced files
 * (tools/bambu/even-check.ts --post). PRINT_SHOTS=<folder> saves pictures.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { madeCode } from '../src/printing/madeCode';
import { split } from './balls';
import { axe, reach, settle, textSize } from './reach';
import { toPrint } from './places';

test.use({ actionTimeout: 30_000, storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
const id = (page: Page, name: string): Locator => page.getByTestId(name), JOB = 'e'.repeat(32), SHOTS = process.env.PRINT_SHOTS;
async function shot(page: Page, name: string) { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } }
/** Where the first object of a project stands on its plate, from the front left corner, and the number that its sliced lines carry. */
function firstAt(project: Uint8Array): [number, number, number] {
  const files = unzipSync(project), t = /<item [^>]*transform="([^"]+)"/.exec(strFromU8(files['3D/3dmodel.model']!))![1]!.split(' ').map(Number);
  return [t[9]!, t[10]!, Number(/key="identify_id" value="(\d+)"/.exec(strFromU8(files['Metadata/model_settings.config']!))![1])];
}
/** Stands for Bambu Studio: whatever is sent, its layers are a thin tip on a foot as wide as the first part, where that is. */
async function host(page: Page) {
  let code = '';
  await page.context().route('**/__charm_status', (r) => r.fulfill({ json: { slicer: true } }));
  await page.context().route(/\/__charm_slicer/, async (r) => {
    const q = r.request(), path = new URL(q.url()).pathname;
    if (path.endsWith('/stop')) return r.fulfill({ json: { state: 'stopped', of: 1, plates: [] } });
    if (q.method() === 'POST') {
      const [x, y, label] = firstAt(q.postDataBuffer()!);
      code = madeCode({ layers: 90, at: (z) => { const h = z < 3 ? 18 : 1.5; return [{ x0: x - h, y0: y - h, x1: x + h, y1: y + h, id: label }]; } });
      return r.fulfill({ status: 202, json: { job: JOB } });
    }
    if (path.endsWith('/1')) { const body = Buffer.from(code); return r.fulfill({ body, headers: { 'content-type': 'application/octet-stream', 'content-length': String(body.length) } }); }
    return r.fulfill({ json: { state: 'done', of: 1, plates: [{ plate: 1, bytes: 1 }] } });
  });
}
const laid = (page: Page) => expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 }), hot = (page: Page) => page.locator('[data-testid=look-row][data-kind=hot]').first();
async function start(page: Page) {
  await host(page);
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await laid(page);
  await layers(page);
}
async function layers(page: Page) {
  await expect(id(page, 'layers-show')).toBeEnabled({ timeout: 90_000 });
  await id(page, 'layers-show').click();
  await expect(id(page, 'layers-stage')).toHaveAttribute('data-old', 'false', { timeout: 60_000 });
}
/** The objects of the saved file that have a post. The stand-in's thin tip is one to look at first, so the file can wait for "Save anyway". */
async function posts(page: Page): Promise<number> {
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const saved = page.waitForEvent('download', { timeout: 120_000 }), held = id(page, 'save-held');
  await id(page, 'print-save').click();
  if (await Promise.race([saved.then(() => false), held.waitFor({ timeout: 120_000 }).then(() => true)])) {
    await expect(id(page, 'print-save')).toHaveText('Save anyway');
    await id(page, 'print-save').click();
  }
  const d = await saved;
  // What was found is shown on the layers; the plate is where the choices are.
  await id(page, 'view-choices').click();
  return strFromU8(unzipSync(readFileSync((await d.path())!))['Metadata/model_settings.config']!).split('<object ').slice(1).filter((o) => o.includes('value="Thin post"')).length;
}

test('one button adds a thin post, says what it takes, and it can be taken off again', async ({ page }) => {
  test.setTimeout(400_000);
  await start(page);
  const fix = hot(page).getByTestId('look-fix'), view = id(page, 'print-view');
  await expect(hot(page).locator('p').first()).toHaveText(/^Tip may stay soft/);
  await expect(fix).toHaveText('Add a thin post', { timeout: 60_000 });
  await expect(hot(page).getByTestId('look-cost')).toHaveText(/^≈ \d+ min, \d+ g$/);
  await hot(page).scrollIntoViewIfNeeded();
  await shot(page, '1-button');
  await fix.focus();
  await page.keyboard.press('Enter');
  // Said where it was added; the layers are from before.
  await expect(id(page, 'layers-stage')).toHaveAttribute('data-old', 'true');
  await expect(id(page, 'look-fix')).toHaveCount(0);
  await expect(id(page, 'post-rows')).toHaveCount(1);
  await expect(id(page, 'post-rows')).toContainText('Thin post beside');
  await id(page, 'view-choices').click();
  await expect(view).toHaveAttribute('data-posts', '1', { timeout: 90_000 });
  await expect(view).toHaveAttribute('aria-label', /thin post beside/);
  await expect(id(page, 'post-rows')).toHaveCount(1);
  await shot(page, '2-on-the-plate');
  expect(await posts(page)).toBe(1);
  // In every order it goes with its part.
  for (const order of ['normal', 'plates', 'plain']) {
    await id(page, `print-order-${order}`).click();
    await laid(page);
    await expect(view).toBeVisible();
    expect(await posts(page), order).toBe(1);
  }
  await id(page, 'post-remove').click();
  await expect(id(page, 'post-rows')).toHaveCount(0);
  await expect(view).toHaveAttribute('data-posts', '0', { timeout: 90_000 });
  expect(await posts(page)).toBe(0);
});

for (const theme of ['light', 'dark'] as const) test(`it can be read and reached in small windows, with a wide font and larger letters, ${theme}`, async ({ page }) => {
  test.setTimeout(500_000);
  await page.addInitScript((t) => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
  await start(page);
  await expect(id(page, 'look-cost')).toBeVisible({ timeout: 60_000 });
  const everywhere = async (what: string) => {
    expect((await axe(page)).map((f) => `${f.what}: ${f.why}`), what).toEqual([]);
    for (const wide of [false, true]) {
      const font = wide ? await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' }) : null;
      for (const scale of [1, 1.25]) {
        await textSize(page, scale);
        for (const [width, height] of [[1440, 900], [1024, 768], [768, 1024]] as const) {
          await page.setViewportSize({ width, height });
          await settle(page);
          expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), `${what}, ${width} x ${height}${wide ? ', Verdana' : ''}, letters ${100 * scale} %`).toEqual([]);
        }
      }
      if (wide) await shot(page, `3-${what}-${theme}`);
      await textSize(page, 1);
      await font?.evaluate((e) => (e as Element).remove());
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  };
  await everywhere('button');
  await id(page, 'look-fix').click();
  await expect(id(page, 'post-rows')).toBeVisible();
  await everywhere('added');
});
