/**
 * W-38 short lessons: every lesson is done here by really doing each step, in the list's order. At each step the ring must
 * be around the control the lesson names first, so a control that was moved, renamed or taken away fails here. A new
 * lesson needs its own walk below. SHOTS=<folder> saves a picture of each card.
 */
import AxeBuilder from './axe';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { side } from './side';
import { DOT, LESSONS, lessonOf, PRACTICE_COOKIE } from '../src/lessons/lessons';
import { toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.setTimeout(180_000);
test.use({ actionTimeout: 60_000 });
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const card = (page: Page) => page.getByTestId('lesson-card'), ring = (page: Page) => page.getByTestId('lesson-ring');
async function open(page: Page, theme: 'light' | 'dark' = 'light') {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Ready', { timeout: 60_000 });
}
async function learn(page: Page, id: string) {
  await page.getByTestId('learn-open').click();
  await page.getByTestId(`learn-${id}`).click();
}
async function fits(page: Page) {
  expect((await new AxeBuilder({ page }).include('[data-testid="lesson-card"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}

/** The card shows this step, the ring is around the control it names, and the card covers neither the control nor the end of the window. */
async function atStep(page: Page, id: string, step: number, picture = ''): Promise<Locator> {
  const lesson = lessonOf(id)!, [target] = lesson.steps[step]!.target, c = card(page);
  await expect(c).toHaveAttribute('data-lesson', id);
  await expect(c).toHaveAttribute('data-step', String(step), { timeout: 60_000 });
  await expect(page.getByTestId('lesson-say')).toContainText(lesson.steps[step]!.text);
  await expect(ring(page), `${id}, step ${step + 1}: the control is on the page`).toHaveAttribute('data-target', target, { timeout: 60_000 });
  const el = target === DOT ? page.getByTestId('parts-view') : page.locator(target).first();
  await expect(el).toBeVisible();
  await expect(async () => {
    const r = (await ring(page).boundingBox())!, k = (await c.boundingBox())!, e = (await el.boundingBox())!, view = page.viewportSize()!;
    expect(r.x + r.width / 2 > e.x && r.x + r.width / 2 < e.x + e.width && r.y + r.height / 2 > e.y && r.y + r.height / 2 < e.y + e.height, 'the ring is on the control').toBe(true);
    expect(k.x + k.width <= r.x || r.x + r.width <= k.x || k.y + k.height <= r.y || r.y + r.height <= k.y, 'the card leaves the control free').toBe(true);
    expect(k.x >= 0 && k.y >= 0 && k.x + k.width <= view.width && k.y + k.height <= view.height, 'the card is in the window').toBe(true);
  }).toPass({ timeout: 10_000 });
  await fits(page);
  if (picture) await shot(page, `${picture}-${step + 1}`);
  return el;
}
async function atEnd(page: Page, id: string, picture = '') {
  const lesson = lessonOf(id)!;
  await expect(card(page)).toHaveAttribute('data-step', String(lesson.steps.length), { timeout: 60_000 });
  await expect(page.getByTestId('lesson-say')).toContainText(lesson.end);
  await expect(ring(page)).toHaveCount(0);
  await fits(page);
  if (picture) await shot(page, `${picture}-done`);
}
async function dragDot(page: Page, by: number) {
  const r = (await ring(page).boundingBox())!, x = r.x + r.width / 2, y = r.y + r.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + by / 2, { steps: 4 });
  await page.mouse.move(x, y + by, { steps: 4 });
  await page.waitForTimeout(300);
  await page.mouse.up();
}

/** What a person does at each step, with the control the ring is around. */
const WALKS: Record<string, ((page: Page, el: Locator) => Promise<unknown>)[]> = {
  shape: [(_, el) => el.click(), (page) => page.getByTestId('studio-library-bunny').click(), (_, el) => el.click()],
  name: [(_, el) => el.click(), (_, el) => el.fill('Emma'), (_, el) => el.click()],
  size: [(_, el) => el.click(), async (page) => { const f = page.getByTestId('cookie-size'); await f.fill('80'); await f.press('Enter'); }],
  save: [(_, el) => el.click(), async (page, el) => { const file = page.waitForEvent('download', { timeout: 90_000 }); await el.click(); expect((await file).suggestedFilename()).toContain(PRACTICE_COOKIE); }],
  split: [(_, el) => el.click(), (_, el) => el.click(), (_, el) => el.fill('45')],
  dots: [(page) => dragDot(page, 30), (_, el) => el.click(), (_, el) => el.click()],
};

for (const theme of ['light', 'dark'] as const) {
  test(`all lessons, one after the other, by doing each step (${theme})`, async ({ page }) => {
    await open(page, theme);
    // Nothing comes up by itself.
    await expect(page.getByTestId('welcome')).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    await expect(page.getByTestId('learn-panel')).toHaveCount(0);
    await page.getByTestId('learn-open').click();
    await expect(page.getByTestId('learn-count')).toHaveText(`0 of ${LESSONS.length} done`);
    await shot(page, `${theme}-list`);
    await page.getByTestId(`learn-${LESSONS[0]!.id}`).click();
    for (const [n, lesson] of LESSONS.entries()) {
      const walk = WALKS[lesson.id], picture = `${theme}-${n + 1}-${lesson.id}`;
      expect(walk, `${lesson.id} has a walk`).toHaveLength(lesson.steps.length);
      for (const [i, act] of walk!.entries()) {
        if ((await card(page).getAttribute('data-step')) === String(lesson.steps.length)) break;
        // A line that bends is cut at once: then "Cut here" is not asked for.
        if (lesson.id === 'dots' && i === 2) {
          await expect(card(page)).not.toHaveAttribute('data-step', '1', { timeout: 60_000 });
          if ((await card(page).getAttribute('data-step')) === '3') break;
        }
        await act(page, await atStep(page, lesson.id, i, picture));
      }
      await atEnd(page, lesson.id, picture);
      const next = page.getByTestId('lesson-next');
      if (n + 1 < LESSONS.length) await next.click();
      else await expect(next).toHaveCount(0);
    }
    // Ticked, also after a reload; and no lesson starts by itself.
    await page.getByTestId('lesson-stop').click();
    await page.reload();
    // The last lesson ends in Split, and a reload stays in that step, with the model open.
    await expect(page.getByTestId('help')).toBeVisible({ timeout: 60_000 });
    await expect(card(page)).toHaveCount(0);
    await page.getByTestId('help').click();
    await page.getByTestId('learn-panel').or(page.getByTestId('shortcuts-panel')).getByTestId('learn-open').click();
    await expect(page.getByTestId('learn-count')).toHaveText(`${LESSONS.length} of ${LESSONS.length} done`);
    await expect(page.getByTestId('learn-panel').locator('button.done')).toHaveCount(LESSONS.length);
    // Help is there before the app is ready: a lesson that starts late would be here by now.
    await expect(card(page)).toHaveCount(0);
    await shot(page, `${theme}-list-done`);
    expect((await new AxeBuilder({ page }).include('[data-testid="learn-panel"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([]);
  });
}

const project = (page: Page) => page.evaluate(() => { const p = (window as never as { __charmStudio: { docStore: { project: { id: string; name: string; nodes: object } } } }).__charmStudio.docStore.project; return { id: p.id, name: p.name, nodes: JSON.stringify(p.nodes) }; });

test('the open design stays as it is; a lesson can be stopped, gone on with, and left for that design', async ({ page }) => {
  await open(page);
  await page.getByTestId('welcome-shape-bunny').click();
  await page.getByTestId('import-add').click({ timeout: 60_000 });
  await expect(page.getByTestId('save-status')).toContainText('Saved', { timeout: 60_000 });
  const mine = await project(page);
  await page.getByTestId('help').click();
  await learn(page, 'size');
  await (await atStep(page, 'size', 0)).click();
  await atStep(page, 'size', 1);
  expect((await project(page)).id).not.toBe(mine.id);

  // Looking at the own design in between: the lesson waits, and leads back.
  await page.getByTestId('doc-name').filter({ hasText: 'Bunny' }).click();
  await expect(card(page)).toHaveAttribute('data-where', 'away');
  await expect(ring(page)).toHaveCount(0);
  await shot(page, 'away');
  await page.getByTestId('lesson-return').click();
  await atStep(page, 'size', 1);

  // Stopped: nothing is ticked, and it goes on at the same step.
  await page.getByTestId('lesson-stop').click();
  await expect(card(page)).toHaveCount(0);
  await page.getByTestId('help').click();
  await page.getByTestId('learn-open').click();
  await expect(page.getByTestId('learn-size')).toContainText('Go on');
  await expect(page.getByTestId('learn-count')).toHaveText(`0 of ${LESSONS.length} done`);
  await page.getByTestId('learn-size').click();
  await atStep(page, 'size', 1);
  await WALKS.size![1]!(page, page.locator('body'));
  await atEnd(page, 'size');
  await page.getByTestId('lesson-back').click();
  await expect(card(page)).toHaveCount(0);
  await expect.poll(() => project(page)).toEqual(mine);
});

test('by keyboard only, in a narrow window and with less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page, 'dark');
  await page.getByTestId('learn-open').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('learn-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('learn-panel')).toHaveCount(0);
  await page.getByTestId('learn-open').focus();
  await page.keyboard.press('Enter');
  await page.getByTestId('learn-name').focus();
  await page.keyboard.press('Enter');
  await atStep(page, 'name', 0, 'narrow-name');
  await expect(card(page)).toBeFocused();
  expect(await ring(page).evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
  // "Show me where" puts the keyboard on the control; pressing it there is the step.
  const show = async () => { await page.getByTestId('lesson-show').focus(); await page.keyboard.press('Enter'); };
  await show();
  await expect(page.getByTestId('welcome-name')).toBeFocused();
  await page.keyboard.press('Enter');
  await atStep(page, 'name', 1, 'narrow-name');
  await show();
  await expect(page.getByTestId('text-content')).toBeFocused();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('Emma');
  await atStep(page, 'name', 2, 'narrow-name');
  await expect(page.getByTestId('text-apply')).toBeEnabled({ timeout: 60_000 });
  await show();
  await page.keyboard.press('Enter');
  await atEnd(page, 'name', 'narrow-name');
  // The splitter too: a dot can be taken away by keyboard.
  await page.getByTestId('lesson-stop').click();
  await page.getByTestId('help').click();
  await learn(page, 'dots');
  await atStep(page, 'dots', 0, 'narrow-dots');
  // The properties of the chosen stamp do not lie over the 3D model.
  await expect(page.locator('.props-window')).toHaveCount(0);
  await show();
  await expect(page.getByTestId('dots-dot-0')).toBeFocused();
  await page.keyboard.press('Delete');
  await atStep(page, 'dots', 1, 'narrow-dots');
  // Narrower still (a phone has a page of its own, without lessons): the card is still whole and in the window.
  await page.setViewportSize({ width: 800, height: 600 });
  await atStep(page, 'dots', 1);
  await expect(async () => {
    const k = (await card(page).boundingBox())!;
    expect(k.x >= 0 && k.y >= 0 && k.x + k.width <= 800 && k.y + k.height <= 600, JSON.stringify(k)).toBe(true);
  }).toPass({ timeout: 10_000 });
  await shot(page, 'very-narrow');
});

test('a control that is not on the page is said so, never pointed at', async ({ page }) => {
  await open(page);
  await learn(page, 'shape');
  await atStep(page, 'shape', 0);
  await page.getByRole('button', { name: 'Start with an empty workspace' }).click();
  await expect(card(page)).toHaveAttribute('data-where', 'missing');
  await expect(ring(page)).toHaveCount(0);
  await expect(page.getByTestId('lesson-again')).toBeVisible();
  await fits(page);
  await shot(page, 'missing');
  await page.getByTestId('lesson-again').click();
  await atStep(page, 'shape', 0);
});

test('a ready-made cookie on the start page is another way through the first lesson', async ({ page }) => {
  await open(page);
  await learn(page, 'shape');
  await atStep(page, 'shape', 0);
  await page.getByTestId('welcome-shape-butterfly').click();
  await expect(card(page)).toHaveAttribute('data-step', '2');
  await expect(ring(page)).toHaveAttribute('data-target', lessonOf('shape')!.steps[2]!.target[1]!);
  await page.getByTestId('import-add').click({ timeout: 60_000 });
  await atEnd(page, 'shape');
});

test('an open 3D model makes way for a lesson as it is, and comes back', async ({ page }) => {
  await open(page);
  await toSplit(page);
  // A block of 20 × 20 × 40 mm.
  const v = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${i & 1 ? 20 : 0} ${i & 4 ? 40 : 0} ${i & 2 ? 20 : 0}`), quads = [[1, 2, 4, 3], [5, 7, 8, 6], [1, 5, 6, 2], [3, 4, 8, 7], [1, 3, 7, 5], [2, 6, 8, 4]];
  await page.getByTestId('model-input').setInputFiles({ name: 'My block.obj', mimeType: 'model/obj', buffer: Buffer.from([...v, ...quads.map((q) => `f ${q.join(' ')}`)].join('\n')) });
  await expect(page.getByTestId('model-split')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('status-model').or(page.locator('.statusbar'))).toContainText('Kept on this computer', { timeout: 60_000 });
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-flat').click();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2, { timeout: 60_000 });
  // In the middle of drawing: the lesson does not throw that away.
  await page.getByTestId('model-cut-dots').click();
  await page.getByTestId('help').click();
  await learn(page, 'split');
  await expect(page.getByText('You are in the middle of something with “My block”')).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await page.getByTestId('learn-panel').getByRole('button', { name: 'Close' }).click();
  await page.getByTestId('model-cut-dots').click();
  await expect(page.getByTestId('dots-panel')).toHaveCount(0);
  await page.getByTestId('help').click();
  await learn(page, 'split');
  for (const [i, act] of WALKS.split!.entries()) await act(page, await atStep(page, 'split', i));
  await atEnd(page, 'split');
  await page.getByTestId('lesson-back').click();
  await expect(page.getByTestId('model-tab')).toContainText('My block', { timeout: 60_000 });
  await expect(page.getByTestId('model-part')).toHaveCount(2, { timeout: 60_000 });
});
