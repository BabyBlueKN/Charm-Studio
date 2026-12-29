/** Many files, many plates (W-83 a): parts of several files on shared plates, moved, held and left out, in one project. */
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { axe, reach, settle } from './reach';
import { toPrint } from './places';
test.use({ actionTimeout: 30_000 });
const id = (page: Page, name: string): Locator => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.PRINT_SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.PRINT_SHOTS}/${name}.png` }); } };
const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7], FACES = [[1, 3, 4], [1, 4, 2], [5, 6, 8], [5, 8, 7], [1, 2, 6], [1, 6, 5], [3, 7, 8], [3, 8, 4], [1, 5, 7], [1, 7, 3], [2, 4, 8], [2, 8, 6]];
const corner = (i: number, [w, d, h]: number[]): number[] => [i & 1 ? w! : 0, i & 2 ? d! : 0, i & 4 ? h! : 0];
const obj = (name: string, size: number[], rgb: string) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from([...CORNERS.map((i) => `v ${corner(i, size).join(' ')} ${rgb}`), ...FACES.map((f) => `f ${f.join(' ')}`)].join('\n')) });
const stl = (name: string, size: number[]) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(`solid a\n${FACES.map((f) => `facet normal 0 0 0\nouter loop\n${f.map((v) => `vertex ${corner(v - 1, size).join(' ')}`).join('\n')}\nendloop\nendfacet`).join('\n')}\nendsolid a`) });
const FILES = [obj('Red box.obj', [30, 30, 12], '0.9 0.1 0.1'), obj('Blue box.obj', [20, 40, 8], '0.1 0.2 0.9'), stl('Plain block.stl', [25, 25, 20])];
const ready = (page: Page) => expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
const row = (page: Page, name: string) => id(page, 'sheet-part').filter({ hasText: name });
const plates = (page: Page) => page.locator('.plate-list button');
async function saved(page: Page): Promise<Record<string, Uint8Array>> {
  await ready(page);
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]);
  return unzipSync(new Uint8Array(readFileSync((await d.path())!)));
}
async function names(page: Page): Promise<string[]> {
  const z = await saved(page);
  return strFromU8(z['Metadata/model_settings.config']!).split('<part ').slice(1).map((p) => /key="name" value="([^"]+)"/.exec(p)![1]!).sort();
}
async function open(page: Page, theme = 'light') {
  await page.addInitScript((t) => { localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); localStorage.setItem('charm-studio:splitter-printer', 'N2S'); }, theme);
  await page.goto('/');
  await toPrint(page);
  await id(page, 'sheet-open').click();
  await expect(id(page, 'sheet-start')).toBeVisible();
}

test('several files at once: one project, a part on another plate, held there, copies, and one that is printed already', async ({ page }) => {
  test.setTimeout(400_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await id(page, 'sheet-input').setInputFiles([...FILES, { name: 'Notes.txt', mimeType: 'text/plain', buffer: Buffer.from('no') }]);
  await expect(id(page, 'sheet-file')).toHaveCount(3, { timeout: 60_000 });
  await expect(id(page, 'sheet-problem')).toContainText('Notes.txt');
  await expect(id(page, 'print-filament')).toHaveCount(3);
  await ready(page);
  await expect(plates(page)).toHaveCount(1);
  await shot(page, 'files-light');
  const all = await names(page);
  expect(all).toHaveLength(3);

  // To a plate of its own, and it stays there when the rest is arranged again.
  await row(page, 'Red box').getByTestId('sheet-name').click();
  await id(page, 'sheet-plate').selectOption({ label: 'New plate' });
  await expect(plates(page)).toHaveCount(2, { timeout: 60_000 });
  await ready(page);
  const red = plates(page).nth(Number((await row(page, 'Red box').innerText()).match(/plate (\d)/)![1]) - 1);
  await red.click();
  await id(page, 'sheet-hold-plate').check();
  await id(page, 'sheet-arrange').click();
  await ready(page);
  await expect(plates(page)).toHaveCount(2);
  await expect(row(page, 'Red box')).toContainText('held');
  await shot(page, 'files-held');
  // Only the part is held: the others come beside it again.
  await id(page, 'sheet-hold-plate').uncheck();
  await id(page, 'sheet-hold').check();
  await id(page, 'sheet-arrange').click();
  await expect(plates(page)).toHaveCount(1, { timeout: 60_000 });

  // Three of one, none of another.
  await id(page, 'sheet-copies').fill('3');
  await id(page, 'sheet-copies').press('Enter');
  await row(page, 'Blue box').getByTestId('sheet-print').uncheck();
  await expect(row(page, 'Blue box')).toContainText('printed already');
  const some = await names(page);
  expect(some).toHaveLength(4);
  expect(some.some((n) => n.includes('Blue box'))).toBe(false);

  await page.getByRole('button', { name: 'Remove Plain block.stl' }).click();
  await expect(id(page, 'sheet-file')).toHaveCount(2);
  await id(page, 'print-back').click();
  await expect(id(page, 'print-nothing')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a part is moved by dragging its name to another plate, and on the plate itself', async ({ page }) => {
  test.setTimeout(300_000);
  await open(page);
  await id(page, 'sheet-input').setInputFiles(FILES);
  await expect(id(page, 'sheet-file')).toHaveCount(3, { timeout: 60_000 });
  await ready(page);
  await row(page, 'Red box').getByTestId('sheet-name').click();
  await id(page, 'sheet-plate').selectOption({ label: 'New plate' });
  await expect(plates(page)).toHaveCount(2, { timeout: 60_000 });
  await ready(page);
  const at = (await row(page, 'Red box').innerText()).match(/plate (\d)/)![1]!, blue = (await row(page, 'Blue box').innerText()).match(/plate (\d)/)![1]!;
  expect(at).not.toBe(blue);
  // By itself on a plate it stands in the middle, and goes where the mouse takes it.
  await plates(page).nth(Number(at) - 1).click();
  const places = async () => { const z = await saved(page); return [...strFromU8(z['3D/3dmodel.model']!).matchAll(/<item [^>]*transform="([^"]+)"/g)].map((m) => m[1]!).sort(); }, before = await places(), box = (await page.locator('.print-stage canvas').first().boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 10, { steps: 6 });
  await page.mouse.move(x + 120, y + 20, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  const after = await places();
  expect(after).toHaveLength(3);
  expect(after.filter((t) => !before.includes(t)), 'only the one that was dragged').toHaveLength(1);
  await row(page, 'Blue box').locator('.sheet-line').dragTo(plates(page).nth(Number(at) - 1));
  await expect.poll(async () => { const of = async (n: string) => (await row(page, n).innerText()).match(/plate (\d)/)?.[1]; return (await of('Blue box')) === (await of('Red box')); }, { timeout: 60_000 }).toBe(true);
  await ready(page);
});

for (const [theme, width, height] of [['light', 1440, 900], ['dark', 1024, 700]] as const) test(`everything can be read and reached, ${theme}, ${width} wide`, async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width, height });
  await open(page, theme);
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  await id(page, 'sheet-input').setInputFiles(FILES);
  await expect(id(page, 'sheet-file')).toHaveCount(3, { timeout: 60_000 });
  await ready(page);
  await row(page, 'Red box').getByTestId('sheet-name').click();
  await settle(page);
  await shot(page, `files-${theme}-${width}`);
  expect([...await axe(page), ...await reach(page)].map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
});
