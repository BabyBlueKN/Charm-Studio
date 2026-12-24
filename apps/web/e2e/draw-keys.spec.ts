/** Drawing without a mouse and with fingers (W-63, slice 7). */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { openSketch } from './ribbon';

const errors: string[] = [];
async function start(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toHaveText(/^(Kernel ready|Ready)/, { timeout: 60_000 });
}
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

const id = (page: Page, name: string) => page.getByTestId(name);
const px = (page: Page, x: number, y: number) => id(page, 'sketch-canvas').evaluate((svg: SVGSVGElement, [x, y]) => {
  const p = svg.createSVGPoint();
  p.x = x!; p.y = -y!;
  const q = p.matrixTransform(svg.getScreenCTM()!);
  return [q.x, q.y] as [number, number];
}, [x, y]);
const lines = (page: Page) => page.locator('[data-testid="sketch-canvas"] .sk-ent');
const points = (page: Page) => page.locator('[data-testid="sketch-canvas"] .sk-pt');
const line = (page: Page, name: string) => page.locator(`[data-testid="sketch-canvas"] .sk-ent[data-id="${name}"]`).evaluate((l) => ['x1', 'y1', 'x2', 'y2'].map((k, i) => Number(l.getAttribute(k)) * (i % 2 ? -1 : 1) + 0));
const close = (...v: number[]) => v.map((x) => expect.closeTo(x, 5));
const view = async (page: Page) => JSON.parse((await id(page, 'sketch-canvas').getAttribute('data-view'))!) as { cx: number; cy: number; span: number };
const press = async (page: Page, ...keys: string[]) => { for (const k of keys) await page.keyboard.press(k); };
/** Tab until something has the focus. */
async function to(page: Page, name: string) {
  for (let i = 0; i < 300; i++) {
    if (await id(page, name).first().evaluate((el) => el === document.activeElement).catch(() => false)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Cannot tab to ${name}`);
}
const said = (page: Page) => id(page, 'sk-say');
/** Every word is there in a wide font too, and nothing leaves the picture. */
async function fits(page: Page, state: string) {
  const bad = await page.evaluate(() => {
    const s = document.querySelector('.sketch-stage')!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>('.sk-offers, .sk-offers button, .sk-signs, .sk-size-field, .sk-size-field input, .draw-tools button')].filter((b) => {
      const r = b.getBoundingClientRect();
      return b.scrollWidth > b.clientWidth + 1 || (!b.closest('.draw-tools') && (r.left < s.left - 1 || r.right > s.right + 1 || r.top < s.top - 1 || r.bottom > s.bottom + 1));
    }).map((b) => `${b.className} ${b.textContent}`);
  });
  expect.soft(bad, state).toEqual([]);
}

test.describe('without a mouse', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the size of the next line is ready to be typed over, however busy the page is', async ({ page }) => {
    await start(page);
    await to(page, 'welcome-draw');
    await press(page, 'Enter', 'b', 'Enter', 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowDown', 'Enter', 'Shift+ArrowRight', 'Shift+ArrowRight', 'Shift+ArrowRight', 'Shift+ArrowUp', 'Shift+ArrowUp', 'Enter');
    await expect(said(page)).toHaveText('Box, 30 by 20 mm.');
    await press(page, 'v', 'n');
    await expect(id(page, 'sk-size-field')).toBeFocused();
    // The pointer moves and the key comes at the same moment: the number stood there, but typing went behind it (20 and 45 made 2045).
    const seen = await page.evaluate(async () => {
      const svg = document.querySelector('[data-testid="sketch-canvas"]')!, box = svg.getBoundingClientRect(), behind: string[] = [];
      let fields = 0;
      for (let n = 0; n < 120; n++) {
        svg.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerType: 'mouse', pointerId: 1, isPrimary: true, clientX: box.x + box.width * (0.2 + (n * 0.37) % 0.6), clientY: box.y + box.height * (0.2 + (n * 0.23) % 0.6) }));
        for (let i = 0; i < n % 5; i++) await new Promise<void>((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => ok(); c.port2.postMessage(0); });
        document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', code: 'KeyN', bubbles: true, cancelable: true }));
        await new Promise((ok) => setTimeout(ok, 40));
        // A corner has no size to type, so there the drawing keeps the keys.
        const f = document.activeElement;
        if (!(f instanceof HTMLInputElement)) continue;
        fields++;
        if (f.selectionStart !== 0 || f.selectionEnd !== f.value.length) behind.push(`${n}: ${f.selectionStart} to ${f.selectionEnd} of ${f.value}`);
      }
      return { fields, behind };
    });
    expect(seen.behind).toEqual([]);
    expect(seen.fields).toBeGreaterThan(30);
  });

  test('a box with a size, a round corner and a bent side, to the finished cutter', async ({ page }) => {
    await start(page);
    await to(page, 'welcome-draw');
    await press(page, 'Enter');
    await expect(id(page, 'sketch-dialog')).toBeVisible();
    // The keys work at once, before anything on the page has the focus.
    await press(page, 'b');
    await expect(id(page, 'sk-tool-rect')).toHaveAttribute('aria-pressed', 'true');
    await expect(id(page, 'sketch-canvas')).toBeFocused();
    await expect(said(page)).toContainText('Box. Click one corner');
    await press(page, 'Enter');
    await expect(id(page, 'sk-cross')).toBeAttached();
    await expect(said(page)).toHaveText('20, 10 mm.');
    await press(page, 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowDown');
    await expect(said(page)).toHaveText('0, 0 mm.');
    await press(page, 'Enter');
    await expect(said(page)).toHaveText('First corner at 0, 0 mm.');
    await press(page, 'Shift+ArrowRight', 'Shift+ArrowRight', 'Shift+ArrowRight', 'Shift+ArrowUp', 'Shift+ArrowUp', 'Enter');
    await expect(said(page)).toHaveText('Box, 30 by 20 mm.');
    await expect(lines(page)).toHaveCount(4);

    // Next goes from line to line, and a number is its length.
    await press(page, 'v', 'n');
    await expect(id(page, 'sk-size-field')).toBeFocused();
    await expect(said(page)).toHaveText('Line 1, 30 mm, Level is chosen.');
    await page.keyboard.type('60');
    await press(page, 'Enter');
    await expect.poll(() => line(page, 'l1')).toEqual(close(0, 0, 60, 0));
    await press(page, 'n');
    await page.keyboard.type('45');
    await press(page, 'Enter');
    await expect.poll(() => line(page, 'l2')).toEqual(close(60, 0, 60, 45));
    // A line is bent by a number; 0 makes it straight, and below 0 it goes inwards.
    await press(page, 'n', 'Shift+B');
    await expect(id(page, 'sk-size-field')).toHaveAttribute('aria-label', 'How far this line bends, mm. Below 0 it bends inwards');
    await page.keyboard.type('6');
    await press(page, 'Enter');
    const curve = page.locator('[data-testid="sketch-canvas"] polyline.sk-ent');
    await expect(curve).toHaveCount(1);
    expect(await id(page, 'sk-bend').evaluate((c) => -Number(c.getAttribute('cy')))).toBeCloseTo(51, 5);
    await press(page, 'Shift+B');
    await expect(id(page, 'sk-size-field')).toHaveValue('6');
    await page.keyboard.type('-3');
    await press(page, 'Enter');
    await expect.poll(() => id(page, 'sk-bend').evaluate((c) => -Number(c.getAttribute('cy')))).toBeCloseTo(42, 5);
    await press(page, 'Control+z');
    await expect(said(page)).toHaveText('One step back or forward. 4 lines and curves in the drawing.');
    // Past the fourth line come the corners.
    await press(page, 'n', 'n');
    await expect(id(page, 'sk-size-field')).toHaveAttribute('aria-label', 'How round this corner is, mm');
    await expect(said(page)).toHaveText('Corner at 0, 0 mm is chosen.');
    await page.keyboard.type('8');
    await press(page, 'Enter');
    await expect(curve).toHaveCount(2);

    // On to the set.
    await to(page, 'sketch-save');
    await press(page, 'Enter');
    await expect(id(page, 'studio-create')).toBeEnabled();
    await to(page, 'studio-create');
    await press(page, 'Enter');
    await expect(id(page, 'studio-create')).toHaveCount(0);
    expect(await page.evaluate(() => Object.values(window.__charmStudio!.docStore!.project.nodes).map((n) => n.kind).sort())).toEqual(['cutter', 'stamp']);
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`a line, moving, a rule for two, deleting and the list, at 1024 by 640, accessible, in ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 1024, height: 640 });
      await start(page);
      await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans" !important }' });
      await to(page, 'welcome-draw');
      await press(page, 'Enter');
      const look = async (state: string) => {
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect.soft(violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary])), state).toEqual([]);
        await fits(page, state);
      };
      // From the button of the tool the arrows go on in the drawing.
      await to(page, 'sk-tool-line');
      await press(page, 'Enter', 'ArrowRight');
      await expect(id(page, 'sketch-canvas')).toBeFocused();
      await press(page, 'Enter');
      await expect(points(page)).toHaveCount(1);
      await press(page, 'Shift+ArrowRight', 'Enter', 'Shift+ArrowUp', 'ArrowUp', 'ArrowUp', 'Enter', 'Shift+ArrowLeft', 'ArrowRight', 'Enter');
      await expect(lines(page)).toHaveCount(3);
      await look('a line is being drawn');
      // A typed length goes towards the cross.
      await press(page, 'ArrowDown');
      await page.keyboard.type('5');
      await press(page, 'Enter');
      await expect(said(page)).toHaveText('Line, 5 mm.');
      await expect(lines(page)).toHaveCount(4);
      await press(page, 'Control+z', 'Escape');
      await expect(lines(page)).toHaveCount(3);

      // Two lines, one more with the plus key, and the offers with Tab.
      await press(page, 'v', 'n');
      await look('a line is chosen');
      await press(page, '+', 'n');
      await expect(id(page, 'sk-cross')).toBeAttached();
      await press(page, 'Enter');
      await expect(said(page)).toContainText('2 chosen. Offered: Same length. Tab goes there.');
      await look('an offer');
      await press(page, 'Tab');
      await expect(id(page, 'sk-offer-sameLength')).toBeFocused();
      await press(page, 'Enter');
      await expect(said(page)).toHaveText('Same length: done.');
      await expect(id(page, 'sketch-canvas')).toBeFocused();
      await expect.poll(async () => { const [, y1, , y2] = await line(page, 'l2'); return Math.abs(y2! - y1!); }).toBeCloseTo(10, 5);
      await look('the signs');
      // Its sign is reached as well.
      await to(page, 'sk-sign-sameLength');
      await press(page, 'Enter');
      await expect(id(page, 'sk-sign-sameLength')).toHaveCount(0);

      // One line moved; held down it is one step.
      await press(page, 'Escape', 'n');
      const before = await line(page, 'l1');
      await page.keyboard.down('ArrowDown');
      await page.keyboard.down('ArrowDown');
      await page.keyboard.down('ArrowDown');
      await page.keyboard.up('ArrowDown');
      await expect.poll(() => line(page, 'l1')).toEqual(close(before[0]!, before[1]! - 3, before[2]!, before[3]! - 3));
      await press(page, 'Control+z');
      await expect.poll(() => line(page, 'l1')).toEqual(close(...before));
      // Bending is reached with Tab too.
      await to(page, 'sk-bend-type');
      await look('the button to bend');
      await press(page, 'Enter');
      await expect(id(page, 'sk-size-field')).toBeFocused();
      await look('how far it bends');
      await press(page, 'Escape');
      // The button goes with the choice, and the keys still work.
      await to(page, 'sk-bend-type');
      await press(page, 'Escape');
      await expect(id(page, 'sketch-canvas')).toBeFocused();
      await press(page, 'n', 'Delete');
      await expect(lines(page)).toHaveCount(2);
      await expect(said(page)).toHaveText('Deleted. Undo brings it back.');

      // Every row of the list.
      await press(page, 'r');
      await expect(id(page, 'sk-ready-heart')).toBeFocused();
      await press(page, 'Enter');
      await expect(id(page, 'sk-shape')).toHaveCount(2);
      await to(page, 'sk-shape');
      await press(page, 'ArrowDown');
      await expect(id(page, 'sk-shape').nth(1)).toBeFocused();
      await press(page, 'Home', 'Enter');
      await expect(id(page, 'sk-shape').first()).toHaveAttribute('aria-pressed', 'true');
    });
  }

  test('the keys can be changed, and typing in a field is left alone', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('charm-studio:shortcuts', '{"sketchBox":["K"]}'));
    await start(page);
    await id(page, 'welcome-draw').click();
    await press(page, 'k');
    await expect(id(page, 'sk-tool-rect')).toHaveAttribute('aria-pressed', 'true');
    await expect(id(page, 'sk-tool-rect')).toHaveAttribute('title', /^Box \(K\)\./);
    await press(page, 'v', 'b');
    await expect(id(page, 'sk-tool-select')).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('with fingers', () => {
  test.use({ hasTouch: true, viewport: { width: 1180, height: 820 } });
  type Dot = [number, number];
  const touch = (c: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', ...at: Dot[]) => c.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y], i) => ({ x, y, id: i })) });
  async function stroke(page: Page, c: CDPSession, a: Dot, b: Dot) {
    await touch(c, 'touchStart', a);
    for (let i = 1; i <= 5; i++) await touch(c, 'touchMove', [a[0] + ((b[0] - a[0]) * i) / 5, a[1] + ((b[1] - a[1]) * i) / 5]);
    await touch(c, 'touchEnd');
    await expect(id(page, 'sk-status')).not.toContainText('Moving');
  }
  const off = ([x, y]: Dot, dx: number, dy: number): Dot => [x + dx, y + dy];

  test('one finger draws and drags, from 18 px away; two slide and zoom, and leave nothing behind', async ({ page, context }) => {
    await start(page);
    await openSketch(page, 'sketch');
    const c = await context.newCDPSession(page);
    // Tapped, and closed from beside the first corner.
    for (const [x, y] of [[0, 0], [30, 0], [30, 20], [0, 20]] as Dot[]) await page.touchscreen.tap(...(await px(page, x, y)));
    await page.touchscreen.tap(...off(await px(page, 0, 0), 12, 13));
    await expect(id(page, 'sk-status')).toHaveText('The shape is closed.');
    await expect(lines(page)).toHaveCount(4);
    // A line is dragged by a finger that is not quite on it; so is a corner.
    await stroke(page, c, off(await px(page, 8, 20), 0, 16), off(await px(page, 8, 25), 0, 16));
    await expect.poll(async () => (await line(page, 'l3'))[1]).toBeCloseTo(25, 5);
    await stroke(page, c, off(await px(page, 30, 25), 13, -12), off(await px(page, 34, 27), 13, -12));
    await expect.poll(async () => (await line(page, 'l3')).slice(0, 2)).toEqual(close(34, 27));
    // The dot of the chosen line bends it.
    await page.touchscreen.tap(...(await px(page, 8, 0)));
    const dot = await id(page, 'sk-bend').evaluate((k) => [Number(k.getAttribute('cx')), -Number(k.getAttribute('cy'))]) as Dot;
    await stroke(page, c, off(await px(page, ...dot), 6, 15), off(await px(page, dot[0], dot[1] - 6), 6, 15));
    await expect(page.locator('[data-testid="sketch-canvas"] polyline.sk-ent')).toHaveCount(1);
    // What is offered needs no Shift and no pointing.
    await page.touchscreen.tap(...(await px(page, 34, 8)));
    const add = (await id(page, 'sk-add').boundingBox())!;
    await page.touchscreen.tap(add.x + add.width / 2, add.y - 6);
    await expect(id(page, 'sk-add')).toHaveAttribute('aria-pressed', 'true');
    await page.touchscreen.tap(...(await px(page, 0, 8)));
    await expect(page.locator('.sk-ent.sel')).toHaveCount(2);
    for (const b of await id(page, 'sk-offers').getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(40);

    // A box in one stroke.
    await id(page, 'sk-tool-rect').tap();
    await stroke(page, c, await px(page, 5, 5), await px(page, 12, 10));
    await expect(lines(page)).toHaveCount(8);
    // Two fingers: the place between them stays there, and nothing is drawn, even when the first had begun.
    const v = await view(page), n = await points(page).count(), at = await px(page, 20, 15);
    await touch(c, 'touchStart', off(at, -50, 0));
    await touch(c, 'touchMove', off(at, -65, 0));
    await touch(c, 'touchStart', off(at, -65, 0), off(at, 65, 0));
    for (const k of [80, 100, 130]) await touch(c, 'touchMove', off(at, 40 - k, 30), off(at, 40 + k, 30));
    await touch(c, 'touchEnd');
    const w = await view(page), now = await px(page, 20, 15);
    expect(w.span).toBeCloseTo(v.span / 2, 0);
    // Touches come in whole pixels.
    expect(Math.abs(now[0] - at[0] - 40)).toBeLessThanOrEqual(1);
    expect(Math.abs(now[1] - at[1] - 30)).toBeLessThanOrEqual(1);
    await expect(points(page)).toHaveCount(n);
    await expect(lines(page)).toHaveCount(8);
    // The next tap draws again.
    await stroke(page, c, await px(page, 16, 8), await px(page, 20, 12));
    await expect(lines(page)).toHaveCount(12);
  });
});
