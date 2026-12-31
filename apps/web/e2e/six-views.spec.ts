/**
 * The model from six sides, at the bottom right of the 3D Splitter: by click and by key, with a sensible distance, and beside everything else that
 * lies over the model at every size. On a made-up figure. SHOTS=<folder> saves pictures, FONT=<name> runs it in that font.
 */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { side } from './side';
import { openToy } from './toy';

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  if (process.env.FONT) await page.addInitScript((f) => { const s = document.createElement('style'); s.textContent = `* { font-family: ${f} !important; }`; document.addEventListener('DOMContentLoaded', () => document.head.append(s)); }, process.env.FONT);
});
test.afterEach(() => { expect(errors, 'errors on the page').toEqual([]); });

const id = (page: Page, name: string) => page.getByTestId(name);
const eye = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: { splitter: { lookingFrom(): { way: [number, number, number]; mm: number } } } }).__charmStudio.splitter.lookingFrom());
/** Looks from there, within 10 degrees. */
const from = async (page: Page, way: readonly [number, number, number]) => expect.poll(async () => { const e = await eye(page); return e.way.reduce((s, v, i) => s + v * way[i]!, 0); }).toBeGreaterThan(0.985);
const SIDES = [['front', [0, -1, 0]], ['back', [0, 1, 0]], ['left', [-1, 0, 0]], ['right', [1, 0, 0]], ['top', [0, 0, 1]], ['bottom', [0, 0, -1]]] as const;
/** Everything that lies over the model (in the tile Split its tools are in the panel) is inside the view, and none of it over another. */
async function apart(page: Page, what: string) {
  const wrong = await page.evaluate(() => {
    const view = document.querySelector('.model-view')!.getBoundingClientRect(), all = ['.six-views', '.model-bar', '.model-view > .tool-rail-3d', '.view-cube-corner', '.model-side:not([hidden])', '.tool-panel', '.tool-top', '.chat-bubble'].flatMap((q) => [...document.querySelectorAll<HTMLElement>(q)].filter((e) => e.checkVisibility()).map((e) => ({ q, r: e.getBoundingClientRect() }))), out: string[] = [];
    for (const [i, a] of all.entries()) {
      if (['.six-views', '.model-bar', '.model-view > .tool-rail-3d'].includes(a.q) && (a.r.left < view.left || a.r.right > view.right || a.r.top < view.top || a.r.bottom > view.bottom)) out.push(`${a.q} sticks out`);
      for (const b of all.slice(i + 1)) if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 1) out.push(`${a.q} over ${b.q}`);
    }
    if (!all.some((a) => a.q === '.six-views')) out.push('no six views');
    const bar = document.querySelector<HTMLElement>('.model-bar'), slider = bar?.querySelector<HTMLElement>('input');
    if (bar && bar.scrollWidth > bar.clientWidth) out.push('the bar is cut off');
    if (slider && slider.getBoundingClientRect().width < 100) out.push('the slider is too short');
    return out;
  });
  expect(wrong, what).toEqual([]);
}

test('six sides by click and by key, beside everything else at every size', async ({ page }) => {
  test.setTimeout(240_000);
  await openToy(page);
  // Each shows the model as it looks from there, and says its key.
  await expect(id(page, 'six-views').locator('img')).toHaveCount(6);
  await expect(id(page, 'view-front')).toHaveAttribute('title', 'Front (1)');
  // Large enough to tell the sides apart, each with its name in one line.
  await expect(id(page, 'six-views').getByRole('button')).toHaveText(['Front', 'Back', 'Left', 'Right', 'Top', 'Bottom']);
  expect((await id(page, 'view-front').locator('img').boundingBox())!.width).toBeGreaterThanOrEqual(44);
  await expect(page.getByRole('group', { name: 'Look from' }).getByRole('button')).toHaveCount(6);
  await id(page, 'view-front').click();
  const whole = (await eye(page)).mm;
  for (const [i, [name, way]] of SIDES.entries()) {
    // Close by before: all of the model is seen again.
    await page.mouse.move(500, 450);
    await page.mouse.wheel(0, -600);
    await expect.poll(async () => (await eye(page)).mm).toBeLessThan(0.9 * whole);
    if (i % 2) await id(page, `view-${name}`).click(); else await page.keyboard.press(String(i + 1));
    await from(page, way);
    await expect.poll(async () => (await eye(page)).mm).toBeCloseTo(whole, 0);
  }
  // A number that is typed is a number.
  await id(page, 'tile-prepare').click();
  await id(page, 'model-height').focus();
  await page.keyboard.press('1');
  await page.waitForTimeout(500);
  await from(page, [0, 0, -1]);
  await page.keyboard.press('Escape');
  await id(page, 'tile-split').click();

  // While a cut is checked, the cut stays in the middle and as near as it was.
  await id(page, 'tool-click').click();
  await apart(page, 'choosing');
  await id(page, 'tool-named').selectOption({ label: 'Left arm' }, { timeout: 60_000 });
  await expect(id(page, 'tool-chosen')).toHaveText('Left arm is chosen.');
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-join')).toBeVisible();
  await expect(id(page, 'tool-go')).toBeEnabled();
  await page.waitForTimeout(600);
  const near = (await eye(page)).mm;
  expect(near).toBeLessThan(0.8 * whole);
  await id(page, 'view-top').click();
  await from(page, [0, 0, 1]);
  await page.waitForTimeout(500);
  expect((await eye(page)).mm).toBeCloseTo(near, 0);
  await apart(page, 'checking');
  await id(page, 'tool-go').click();
  await expect(id(page, 'tool-name')).toBeVisible({ timeout: 60_000 });
  await id(page, 'tool-finish').click();

  // The panel comes back at the step the tools belong to.
  await expect(id(page, 'tile-split')).toHaveAttribute('aria-selected', 'true');

  // Two parts: the whole bar is there. 1152 and 819 are what 125 % leaves of 1440 and 1024.
  await expect(id(page, 'by-part')).toBeVisible();
  for (const [width, height] of [[1440, 900], [1152, 720], [1024, 768], [819, 614], [768, 1024]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(300);
    for (const step of ['ready', 'cut', 'join', 'save'] as const) {
      await side(page, step);
      await apart(page, `${width} x ${height}, step ${step}`);
    }
    await id(page, 'tile-split').click();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/six-views-${process.env.FONT ? `${process.env.FONT}-` : ''}${width}.png` });
  }
  // While a line is drawn across it with the pointer, the tools are not in its way.
  await expect(id(page, 'split-rail')).toBeVisible();
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-divide').click();
  await expect(id(page, 'divide-hint')).toBeVisible();
  await expect(id(page, 'split-rail')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(id(page, 'split-rail')).toBeVisible();
  // Not the turned sides of the cube, of which some are always narrow: the six views do the same at full size (WCAG 2.5.8, equivalent).
  const { violations } = await new AxeBuilder({ page }).include('.model-view').exclude('.view-cube').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
});

test('the AI button lies on no tool and on no message with its Cancel, also when one comes and goes', async ({ page }) => {
  await openToy(page);
  /** What the button lies on, or that it is not there. */
  const under = () => page.evaluate(() => {
    const b = document.querySelector<HTMLElement>('.chat-bubble')!, r = b.getBoundingClientRect(), view = document.querySelector('.model-view')!.getBoundingClientRect();
    if (!b.checkVisibility({ visibilityProperty: true })) return ['not there'];
    return ['.model-note > *', '.model-view > .tool-rail-3d', '.model-foot > *', '.view-cube-corner'].filter((q) => [...document.querySelectorAll(q)].some((e) => { const o = e.getBoundingClientRect(); return o.height && o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top; }))
      .concat(r.left < view.left || r.right > view.right || r.top < view.top || r.bottom > view.bottom ? ['outside'] : []);
  });
  for (const [width, height] of [[1440, 900], [1024, 768], [900, 700], [819, 614], [768, 1024]] as const) {
    await page.setViewportSize({ width, height });
    for (const step of ['ready', 'cut'] as const) {
      await side(page, step);
      const look = (what: string) => expect.poll(under, `${width} x ${height}, step ${step}, ${what}`).toEqual([]);
      await look('no message');
      // One as the app shows while it works.
      await page.evaluate(() => { const m = document.createElement('span'); m.className = 'model-busy'; m.id = 'said'; m.innerHTML = 'Looking the model over… <button type="button" class="btn">Cancel</button>'; document.querySelector('.model-note')!.append(m); });
      await page.waitForTimeout(100);
      await look('a message');
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ai-${process.env.FONT ? 'wide-' : ''}${width}-${step}.png` });
      await page.evaluate(() => document.getElementById('said')!.remove());
      await page.waitForTimeout(100);
      await look('the message gone');
    }
  }
});
