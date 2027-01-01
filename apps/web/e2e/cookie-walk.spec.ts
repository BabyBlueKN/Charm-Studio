/** What a walk from the start to the print file as a newcomer found (2026-12-29): the cookie beside its parts is in view, no word is hidden, a design is called like its file, and a missing handle is told before saving. */
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const goat = fileURLToPath(new URL('../../../fixtures/artwork/goat.png', import.meta.url));

test.setTimeout(180_000);
test.use({ storageState: { cookies: [], origins: [] } });
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

type Box = { min: number[]; max: number[] };
type W = { __charmStudio: {
  actions: { fitAll(): void };
  viewport: { cookieBox(): Box | null; screenPoint(p: number[]): [number, number]; container: HTMLElement; controls: { rotateLeft?(a: number): void } };
} };
async function open(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as Partial<{ __charmStudio: { kernel: unknown } }>).__charmStudio?.kernel);
}
/** How many of the 8 corners of the finished cookie are inside the view, and how wide the cookie is; null while there is none. */
const seen = (page: Page) => page.evaluate(() => {
  const vp = (window as unknown as W).__charmStudio.viewport, b = vp.cookieBox();
  if (!b) return null;
  const w = vp.container.clientWidth, h = vp.container.clientHeight;
  let inside = 0;
  for (let i = 0; i < 8; i++) {
    const [x, y] = vp.screenPoint([0, 1, 2].map((k) => (i & (1 << k) ? b.max[k]! : b.min[k]!)));
    if (x >= 0 && x <= w && y >= 0 && y <= h) inside++;
  }
  return { inside, wide: Math.round(b.max[0]! - b.min[0]!) };
});

test('a long name: the finished cookie comes into view, stays there when it grows, and every word can be read', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page);
  await page.getByTestId('welcome-name').click();
  await page.getByTestId('text-content').fill('Happy Birthday Emma');
  await page.getByTestId('text-apply').click();
  await expect.poll(async () => (await seen(page))?.inside, { timeout: 90_000 }).toBe(8);
  const box = page.getByTestId('words-content');
  await expect(box).toHaveValue('Happy Birthday Emma');
  expect(await box.evaluate((e) => e.scrollHeight - e.clientHeight), 'nothing of the words is hidden').toBeLessThanOrEqual(1);

  const was = (await seen(page))!.wide, size = page.getByTestId('words-size');
  await size.fill('16');
  await size.press('Enter');
  await expect.poll(async () => (await seen(page))?.wide, { timeout: 90_000 }).toBeGreaterThan(was + 20);
  await expect.poll(async () => (await seen(page))?.inside).toBe(8);

  // A cookie set has no handle unless one was asked for: that is said before the file is saved.
  await page.getByTestId('flow-export').click();
  await expect(page.getByTestId('export-no-handle')).toContainText('No handle is in this file. The stamp needs one');
  await page.getByTestId('export-no-handle').getByRole('button', { name: 'Make handles' }).click();
  await expect(page.locator('#handles-title')).toBeVisible();
});

test('while something has to be fixed before saving, the weight does not stay at "Working…"', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page);
  await page.getByTestId('welcome-name').click();
  await page.getByTestId('text-content').fill('Happy Birthday Emma');
  await page.getByTestId('text-apply').click();
  await expect.poll(async () => (await seen(page))?.inside, { timeout: 90_000 }).toBe(8);
  // Far larger than the plate.
  const size = page.getByTestId('words-size');
  await size.fill('80');
  await size.press('Enter');
  await expect.poll(async () => (await seen(page))?.wide, { timeout: 90_000 }).toBeGreaterThan(300);
  await page.getByTestId('flow-export').click();
  await expect(page.getByTestId('export-3mf')).toBeDisabled({ timeout: 90_000 });
  const card = page.locator('summary').filter({ hasText: 'Filament, cost and care card' });
  await expect(card).toContainText(/\d g|Weight unknown/, { timeout: 60_000 });
  await expect(card).not.toContainText('Working…');
});

test('from a picture to the saved file nothing has to be looked at twice', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const id = (name: string) => page.getByTestId(name), views = id('view-switch');
  // Nothing is there to save yet, and Save says so. The last step has its number, and the links stand evenly.
  await expect(id('save')).toHaveAttribute('aria-disabled', 'true');
  await id('save').click({ force: true });
  await expect(page.getByText('Nothing to save yet. Choose a cookie first.').first()).toBeVisible();
  await expect(id('flow-print')).toHaveText(/^6\s*Print$/);
  const rows = await page.locator('.welcome-more > section:last-child > .link-btn').evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(rows[2]! - rows[1]!).toBe(rows[1]! - rows[0]!);
  await id('welcome-picture').click();
  await expect(id('flow-start')).not.toContainText('Start here');
  await id('import-file').setInputFiles(goat);
  await expect(id('import-add')).toBeEnabled({ timeout: 90_000 });
  // One switch on the page: the one over the pictures.
  await expect(views).toHaveCount(0);
  await expect(id('you-get')).toContainText('Add the handle under “More options”');
  await id('import-add').click();
  await expect(id('flow-export')).toContainText('Next step', { timeout: 90_000 });
  await expect(id('save')).not.toHaveAttribute('aria-disabled');
  await expect(views).toBeVisible();

  // Picture brings the drawing, and Cutter takes it away again; a drawing somebody opened stays.
  await id('flow-artwork').click();
  await expect(id('view-split')).toHaveAttribute('aria-checked', 'true');
  await id('flow-cutter').click();
  await expect(id('view-3d')).toHaveAttribute('aria-checked', 'true');
  await id('view-split').click();
  await id('flow-cutter').click();
  await expect(id('view-split')).toHaveAttribute('aria-checked', 'true');

  // The step Check says what the page of the picture said.
  await id('flow-check').click();
  await expect(id('flow-close-lines')).toContainText('A larger cookie gives them more room.');
  await id('flow-export').click();
  await expect(id('flow-export')).not.toContainText('Next step');
  await expect(id('export-menu'), 'the button that saves is on the page').toHaveCount(0);

  // The handle with one press, and out again.
  const cards = id('export-parts').getByRole('listitem'), one = id('export-one-handle');
  await expect(cards).toHaveCount(2);
  await one.press('Enter');
  await expect(cards).toHaveCount(3);
  await expect(id('export-no-handle')).toContainText('A handle for this stamp is in the file now.');
  await expect(one).toBeFocused();
  await one.press('Enter');
  await expect(cards).toHaveCount(2);
  await expect(id('export-no-handle')).toContainText('No handle is in this file.');

  const down = page.waitForEvent('download');
  await id('export-3mf').click();
  await down;
  // One weight on the page: that of the file.
  const grams = async (name: string) => /([\d.]+) g/.exec(await id(name).innerText())?.[1];
  await expect.poll(() => grams('save-extras'), { timeout: 60_000 }).toBeTruthy();
  expect(await grams('save-extras')).toBe(await grams('waiting-here'));
  // First how to print it, then whether it is printed.
  const steps = (await id('export-next-steps').boundingBox())!, asked = (await id('waiting-here').boundingBox())!;
  expect(asked.y).toBeGreaterThanOrEqual(steps.y + steps.height);
  await id('export-next-steps').getByRole('button', { name: 'Make handles' }).click();
  await expect(page.locator('#handles-title')).toBeVisible();
});

test('a design of several names is called like its file', async ({ page }) => {
  await open(page);
  await page.getByTestId('welcome-name').click();
  await page.getByTestId('text-several').click();
  await page.getByTestId('names-list').fill('Lily\nNoah\nAnna');
  await expect(page.getByTestId('names-status')).toContainText('Every cookie is about', { timeout: 60_000 });
  await page.getByTestId('names-apply').click();
  await expect(page.getByTestId('doc-tab').first()).toContainText('Lily and 2 more');
});

test('a new name has no warning, and a large cookie says so and goes on more lines when asked', async ({ page }) => {
  await open(page);
  await page.getByTestId('welcome-name').click();
  const size = page.getByTestId('text-cookie-size'), notes = page.getByTestId('text-notes');
  await expect(size).toBeVisible({ timeout: 60_000 });
  await expect(notes).toContainText('Thin parts of the letters are now thicker.');
  await expect(notes.locator('.note-look')).toHaveCount(0);
  await expect(page.getByTestId('text-large')).toHaveCount(0);
  await page.getByTestId('text-content').fill('Happy Birthday Emma');
  const large = page.getByTestId('text-large');
  await expect(large).toContainText(/This cookie will be 1\d\d mm wide\./, { timeout: 60_000 });
  await expect(page.getByTestId('text-content')).toHaveValue('Happy Birthday Emma');
  await page.getByTestId('text-more-lines').click();
  await expect(page.getByTestId('text-content')).toHaveValue(/^Happy\n.*Emma$/s);
  await expect(size).toBeVisible({ timeout: 60_000 });
  await expect(large).toHaveCount(0);
  // Letters that are thick by themselves are not said to be changed.
  await page.getByTestId('font-baloo-2').click();
  await expect(size).toBeVisible({ timeout: 60_000 });
  await expect(notes).toHaveCount(0);
});

test('all ready-made shapes are on the page for shapes', async ({ page }) => {
  await open(page);
  await page.getByTestId('welcome-all').click();
  await expect(page.getByTestId('studio')).toBeVisible();
  await expect(page.getByTestId('add-panel')).toHaveCount(0);
});

test.describe('on the phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  test('a missing handle is told before saving, and not once there is one', async ({ page }) => {
    await open(page);
    await page.getByTestId('phone-shapes').getByRole('button').first().tap();
    await expect(page.getByTestId('phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
    await page.getByTestId('phone-next').tap();
    await expect(page.getByTestId('phone-no-handle')).toContainText('No handle is in this file.');
    await page.getByRole('button', { name: 'Back', exact: true }).tap();
    await page.getByRole('tab', { name: 'Parts', exact: true }).tap();
    await page.getByTestId('phone-with-handle').tap();
    await page.getByTestId('phone-next').tap();
    await expect(page.getByTestId('phone-save')).toBeVisible();
    await expect(page.getByTestId('phone-no-handle')).toHaveCount(0);
  });
});

test('the words page is never empty: the letters stand there until their cookie is known, and when it cannot be made', async ({ page }) => {
  await open(page);
  type K = { __charmStudio: { kernel: { cookiePreview?: unknown } } };
  const answers = (how: 'never' | 'no' | 'yes') => page.evaluate((how) => {
    const { kernel } = (window as unknown as K).__charmStudio;
    if (how === 'yes') delete kernel.cookiePreview;
    else kernel.cookiePreview = how === 'never' ? () => new Promise(() => undefined) : () => Promise.reject(new Error('no'));
  }, how);
  const picture = page.getByTestId('text-preview'), dough = picture.locator('.cp-dough'), letters = picture.locator('.cp-art'), words = page.getByTestId('text-content');
  await answers('never');
  await page.getByTestId('welcome-name').click();
  await words.fill('F');
  await expect(letters).toBeVisible({ timeout: 60_000 });
  await expect(dough).toHaveCount(0);
  await answers('yes');
  await words.fill('FE');
  await expect(dough).toBeVisible({ timeout: 60_000 });
  // The last good picture stays while the next one is worked out.
  const was = await dough.getAttribute('d');
  await answers('never');
  await words.fill('FEL');
  await expect(picture).toHaveAccessibleName('Cookie that says FEL');
  await page.waitForTimeout(1500);
  expect(await dough.getAttribute('d')).toBe(was);
  await answers('no');
  await words.fill('FELT');
  await expect(dough).toHaveCount(0, { timeout: 60_000 });
  await expect(letters).toBeVisible();
});
