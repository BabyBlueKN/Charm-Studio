/** What "Print several files" had not (the report of 2026-12-31): the nozzle in sight, "Position for me" and our own support; the last two also for a design that is open in Edit. A made-up bowl whose six petals begin in the air. */
import { mkdirSync, readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { petalBowl } from '../../../packages/bambu3mf/test/petalBowl';
import { openCheck } from './checks';
import { toPrint } from './places';
import { axe, reach, settle } from './reach';

test.use({ actionTimeout: 30_000, viewport: { width: 1440, height: 900 } });
const id = (page: Page, name: string): Locator => page.getByTestId(name), SHOTS = process.env.PRINT_SHOTS;
const stl = (name: string, { positions: p, indices: x }: { positions: number[]; indices: number[] }) => {
  const out = Buffer.alloc(84 + (x.length / 3) * 50);
  out.writeUInt32LE(x.length / 3, 80);
  for (let t = 0; t < x.length / 3; t++) for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) out.writeFloatLE(p[3 * x[3 * t + k]! + a]!, 84 + t * 50 + 12 + 12 * k + 4 * a);
  return { name, mimeType: 'model/stl', buffer: out };
};
/** A board that stands on its narrow end. */
const BOARD = { positions: [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => [k & 1 ? 20 : 0, k & 2 ? 4 : 0, k & 4 ? 60 : 0]), indices: [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5] };
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const ready = (page: Page) => expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
const part = (page: Page, name: string): Locator => id(page, 'pose-part').filter({ hasText: name });
async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}
async function lookSmall(page: Page, name: string): Promise<void> {
  for (const [width, height] of [[1440, 900], [1024, 768], [768, 1024]] as const) {
    await page.setViewportSize({ width, height });
    await settle(page);
    expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), `${name} at ${width}`).toEqual([]);
    await shot(page, `${name}-${width}`);
    // Other machines have wider letters.
    const letters = await page.addStyleTag({ content: 'body, body * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
    await settle(page);
    expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), `${name} at ${width}, wide letters`).toEqual([]);
    await letters.evaluate((e) => (e as HTMLElement).remove());
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

test('several files: the nozzle of an earlier print is said first, and petals in the air get our own support', async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('begun')) return;
    sessionStorage.setItem('begun', '1');
    localStorage.setItem('charm-studio:splitter-printer', 'N2S');
    // As another print left it.
    localStorage.setItem('charm-studio:splitter-profile', JSON.stringify({ strategy: 'balanced', nozzleMm: 0.2 }));
  });
  await page.goto('/');
  await toPrint(page);
  const chooser = page.waitForEvent('filechooser');
  await id(page, 'sheet-open').click();
  await (await chooser).setFiles([stl('Bowl.stl', petalBowl({ dropMm: 0.7 })), stl('Board.stl', BOARD)]);
  await expect(id(page, 'sheet-file')).toHaveCount(2, { timeout: 60_000 });
  await ready(page);

  await expect(id(page, 'left-nozzle')).toContainText('The 0.2 mm nozzle is still chosen from an earlier print.');
  await expect(page.locator('.print-from')).toContainText('0.2 mm nozzle');
  await expect(id(page, 'print-nozzle')).toHaveValue('0.2');
  await lookSmall(page, 'files-nozzle');
  await id(page, 'left-nozzle-usual').click();
  await expect(id(page, 'left-nozzle')).toHaveCount(0);
  await expect(id(page, 'print-nozzle')).toHaveValue('0.4');
  await ready(page);
  await expect(page.locator('.print-from')).toContainText('0.4 mm nozzle');
  // Chosen here: nothing more to say, also not of a fine one.
  await id(page, 'print-nozzle').selectOption('0.2');
  await ready(page);
  await expect(id(page, 'left-nozzle')).toHaveCount(0);
  await id(page, 'print-nozzle').selectOption('0.4');
  await ready(page);

  // The list lays a part the best way up when it comes in. Here both lie as in their files: the bowl on its foot, the board on its narrow end.
  for (const name of ['Bowl', 'Board']) {
    const at = id(page, 'sheet-name').filter({ hasText: name });
    await at.click();
    await id(page, 'sheet-flat').click();
    await expect(id(page, 'sheet-flat')).not.toBeChecked();
    await at.click();
    await ready(page);
  }
  // The petals join the bowl after 0.7 mm, and are named all the same.
  await openCheck(page, 'air');
  await expect(page.locator('[data-check="air"]')).toContainText(/6 pieces of Bowl begin in the air, \d+ mm up/);

  await id(page, 'pose-all').click();
  await expect(id(page, 'pose-said')).toHaveText(/^1 of 2 parts turned. 1 needs a look. Undo$/, { timeout: 90_000 });
  await ready(page);
  await expect(part(page, 'Bowl')).toHaveAttribute('data-stands', 'held');
  await expect(part(page, 'Bowl')).toContainText('6 pieces begin in the air.');
  await lookSmall(page, 'files-pose');
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  // Asked for twice: one Undo still goes back to how they lay first.
  await id(page, 'pose-all').click();
  await expect(id(page, 'pose-busy')).toHaveCount(0, { timeout: 90_000 });
  await expect(id(page, 'pose-said')).toHaveText(/^1 of 2 parts turned. 1 needs a look. Undo$/, { timeout: 90_000 });
  await id(page, 'pose-undo').click();
  await expect(id(page, 'pose-said')).toHaveCount(0);
  await ready(page);
  await id(page, 'sheet-name').filter({ hasText: 'Board' }).click();
  await expect(page.locator('.sheet-file').filter({ hasText: 'Board.stl' })).toContainText('20 × 4 × 60 mm');
  await id(page, 'sheet-name').filter({ hasText: 'Board' }).click();
  await id(page, 'pose-all').click();
  await expect(id(page, 'pose-said')).toBeVisible({ timeout: 90_000 });
  await ready(page);

  await part(page, 'Bowl').getByTestId('pose-ours').click();
  const row = id(page, 'own-support-row').filter({ hasText: 'Bowl' });
  await expect(row).toHaveAttribute('data-made', 'true', { timeout: 90_000 });
  await expect(row.getByTestId('own-support-on')).toBeChecked();
  // With that it is good: nothing is left to look at, and it is found with the others that are good.
  await expect(id(page, 'pose-look')).toHaveCount(0, { timeout: 90_000 });
  await id(page, 'pose-good').click();
  await expect(part(page, 'Bowl')).toContainText('Good, on smooth support');
  await ready(page);
  await expect(page.locator('[data-check="air"]')).toHaveAttribute('data-light', 'good');
  await row.scrollIntoViewIfNeeded();
  await lookSmall(page, 'files-support');

  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]);
  const z = unzipSync(new Uint8Array(readFileSync((await d.path())!))), s = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as { nozzle_diameter: string[] }, parts = strFromU8(z['Metadata/model_settings.config']!);
  expect(s.nozzle_diameter).toEqual(['0.4']);
  // One color is one object, and the support of the slicer is off for it.
  expect(parts.split('<object ').slice(1).map((o) => /key="enable_support" value="(\d)"/.exec(o)?.[1])).toEqual(['0']);
  // The bowl, the board, and our support as a body of its own.
  expect(parts.split('<part ').length - 1).toBe(3);

  await row.getByTestId('own-support-on').uncheck();
  await expect(row).toHaveAttribute('data-made', 'false', { timeout: 90_000 });
});

test('a design open in Edit: its parts are laid in one step, and our support is one press away', async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() => localStorage.setItem('charm-studio:splitter-printer', 'N2S'));
  await page.goto('/');
  await id(page, 'open-input').setInputFiles([stl('Board.stl', BOARD)]);
  // Its size is asked first.
  await id(page, 'open-shapes').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[] } } } }).__charmStudio.docStore.project.rootIds.length), { timeout: 60_000 }).toBe(1);
  await toPrint(page);
  await id(page, 'print-printer').selectOption('N2S');
  await expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
  const steps = () => page.evaluate(() => { const { docStore } = (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { transform: { position: number[]; rotation: number[] } }> } } } }).__charmStudio, p = docStore.project; return p.rootIds.map((i) => p.nodes[i]!.transform.rotation.map((v) => Math.round(v))); });
  const before = await steps();
  await id(page, 'pose-all').click();
  await expect(id(page, 'pose-said')).toHaveText('Turned. Undo', { timeout: 90_000 });
  expect(await steps()).not.toEqual(before);
  await expect(id(page, 'pose-part')).toContainText('4 mm high');
  await lookSmall(page, 'design-pose');
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await id(page, 'pose-all').click();
  await expect(id(page, 'pose-busy')).toHaveCount(0, { timeout: 90_000 });
  await expect(id(page, 'pose-said')).toHaveText('Turned. Undo', { timeout: 90_000 });
  await id(page, 'pose-undo').click();
  await expect.poll(steps).toEqual(before);
  await expect(id(page, 'pose-said')).toHaveCount(0);

  // Our support is made on the page for several files, which takes the design as it is, and only once: what was chosen for it there stays.
  const there = async (said: number): Promise<void> => {
    await id(page, 'design-ours').click();
    await expect(id(page, 'sheet-page')).toBeVisible();
    await expect(id(page, 'sheet-file')).toHaveCount(1, { timeout: 60_000 });
    await expect(id(page, 'sheet-problem')).toHaveCount(said);
    await ready(page);
  };
  const back = async (): Promise<void> => { await id(page, 'print-back').click(); await expect(id(page, 'design-ours')).toBeVisible(); };
  await there(0);
  await id(page, 'sheet-name').first().click();
  await id(page, 'sheet-copies').fill('2');
  await id(page, 'sheet-copies').press('Enter');
  await ready(page);
  await expect(page.locator('.plate-list')).toContainText('2 parts');
  await back();
  await there(0);
  await expect(page.locator('.plate-list')).toContainText('2 parts');
  await back();
  // Changed in Edit since: taken again, and said.
  await id(page, 'pose-all').click();
  await expect(id(page, 'pose-said')).toHaveText('Turned. Undo', { timeout: 90_000 });
  await there(1);
  await expect(id(page, 'sheet-problem')).toContainText('was changed in Edit, so it was taken again');
});
