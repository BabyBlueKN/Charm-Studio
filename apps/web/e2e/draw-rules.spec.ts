/** Rules offered beside what is chosen, their signs, and the way out of a clash (W-63, slice 5). */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { openRules, openSketch } from './ribbon';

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
const click = async (page: Page, ...pts: Array<[number, number]>) => { for (const p of pts) await page.mouse.click(...(await px(page, ...p))); };
async function shiftClick(page: Page, ...pts: Array<[number, number]>) {
  await page.keyboard.down('Shift');
  await click(page, ...pts);
  await page.keyboard.up('Shift');
}
const line = (page: Page, name: string) => page.locator(`[data-testid="sketch-canvas"] .sk-ent[data-id="${name}"]`).evaluate((l) => ['x1', 'y1', 'x2', 'y2'].map((k, i) => Number(l.getAttribute(k)) * (i % 2 ? -1 : 1) + 0));
const close = (...v: number[]) => v.map((x) => expect.closeTo(x, 5));
const offers = (page: Page) => id(page, 'sk-offers').getByRole('button');
const box = async (page: Page) => { await id(page, 'sk-tool-rect').click(); await click(page, [0, 0], [30, 20]); await id(page, 'sk-tool-select').click(); };

test('same length: a line, another one, and the button beside them; its sign takes it away', async ({ page }) => {
  await start(page);
  await openSketch(page, 'sketch');
  await box(page);
  await expect(id(page, 'sk-offers')).toHaveCount(0);
  // A shape chosen from its inside is one thing: no rules are offered.
  await click(page, [15, 10]);
  await expect(page.locator('.sk-ent.sel')).toHaveCount(4);
  await expect(id(page, 'sk-offers')).toHaveCount(0);
  await click(page, [8, 0]);
  await expect(id(page, 'sk-offers')).toHaveCount(0);
  await expect(id(page, 'sk-sign-level')).toHaveCount(1);
  await shiftClick(page, [30, 6]);
  await expect(offers(page)).toHaveText(['Same length']);
  await id(page, 'sk-offer-sameLength').click();
  // The first one stays.
  await expect.poll(() => line(page, 'l2')).toEqual(close(30, 0, 30, 30));
  await expect(id(page, 'sk-offers')).toHaveCount(0);
  await expect(id(page, 'sk-sign-sameLength')).toHaveCount(2);

  // Only on the lines it is about, and only when they are chosen or pointed at.
  await page.keyboard.press('Escape');
  await expect(id(page, 'sk-sign-sameLength')).toHaveCount(0);
  const at = await px(page, 6, 0);
  await page.mouse.move(...at);
  await expect(id(page, 'sk-sign-sameLength')).toHaveCount(1);
  // The pointer gets from the line to the sign without losing it.
  const sign = (await id(page, 'sk-sign-sameLength').boundingBox())!, to = [sign.x + sign.width / 2, sign.y + sign.height / 2] as const;
  const middle = await px(page, 15, 0);
  await page.mouse.move(to[0], middle[1]);
  for (let i = 1; i <= 6; i++) await page.mouse.move(to[0], middle[1] + ((to[1] - middle[1]) * i) / 6);
  await expect(id(page, 'sk-sign-sameLength')).toHaveAttribute('title', 'Same length. Click to take this rule away');
  await expect(page.locator('.sk-ent.over')).toHaveCount(2);
  await page.mouse.click(...to);
  await expect(id(page, 'sk-message')).toHaveText('“Same length” is taken away. Undo brings it back.');
  await expect(id(page, 'sk-sign-sameLength')).toHaveCount(0);
  await id(page, 'undo').click();
  await click(page, [30, 6]);
  await expect(id(page, 'sk-sign-sameLength')).toHaveCount(1);
});

test('without Shift: the + beside a chosen thing; a roof becomes a mirror image, one rule with one sign', async ({ page }) => {
  await start(page);
  await openSketch(page, 'sketch');
  await click(page, [0, 0], [30, 0], [30, 20], [14, 32], [0, 18], [0, 0]);
  await click(page, [6, 23.2]);
  await id(page, 'sk-add').click();
  await expect(id(page, 'sk-message')).toHaveText('Now choose the other one.');
  // Beside it nothing is lost.
  await click(page, [15, 10]);
  await expect(id(page, 'sk-add')).toHaveAttribute('aria-pressed', 'true');
  await click(page, [24, 24.5]);
  await expect(offers(page)).toHaveText(['Square corner', 'Same length', 'Mirror image']);
  await id(page, 'sk-offer-mirror').click();
  await expect(id(page, 'sk-sign-mirror')).toHaveCount(2);
  const [x1, y1, x2, y2] = await line(page, 'l3') as [number, number, number, number], [, , x4, y4] = await line(page, 'l4') as [number, number, number, number];
  expect(y1).toBeCloseTo(y4, 5);
  expect(x1 - x2).toBeCloseTo(x2 - x4, 5);
  expect(y2).toBeGreaterThan(y1);
  await id(page, 'sk-sign-mirror').first().click();
  await expect(id(page, 'sk-sign-mirror')).toHaveCount(0);
});

test('a rule or size that cannot be: nothing changes, what is in the way is said, and one button lets go of it', async ({ page }) => {
  await start(page);
  await openSketch(page, 'sketch');
  await box(page);
  for (const [at, mm] of [[[8, 0], '30'], [[30, 6], '20']] as Array<[[number, number], string]>) {
    await click(page, at);
    await page.keyboard.type(mm);
    await page.keyboard.press('Enter');
  }
  await page.keyboard.press('Escape');
  // Both sizes are typed, so the same length is not offered. Asked for under More, it says why.
  await click(page, [8, 0]);
  await shiftClick(page, [30, 6]);
  await expect(page.locator('.sk-ent.sel')).toHaveCount(2);
  await expect(id(page, 'sk-offers')).toHaveCount(0);
  await openRules(page);
  await id(page, 'sk-c-equal').click();
  await expect(id(page, 'sk-message')).toContainText('“Same length” does not go with the 20 mm you typed. Nothing was changed.');
  expect(await line(page, 'l2')).toEqual(close(30, 0, 30, 20));
  await id(page, 'sk-let-go').click();
  await expect.poll(() => line(page, 'l2')).toEqual(close(30, 0, 30, 30));
  // A rule against a rule: its sign turns red, and the same button lets go of it.
  await id(page, 'sk-tool-line').click();
  await click(page, [40, 0], [52, 0]);
  await page.keyboard.press('Escape');
  await id(page, 'sk-tool-select').click();
  await click(page, [43, 0]);
  await id(page, 'sk-c-vertical').click();
  await expect(id(page, 'sk-message')).toContainText('“Upright” does not go with the rule “Level”. Nothing was changed.');
  await expect(page.locator('.sk-sign.clash')).toHaveCount(1);
  await expect(id(page, 'sk-let-go')).toHaveText('Let go of “Level”');
  await id(page, 'sk-let-go').click();
  await expect(id(page, 'sk-message')).toHaveCount(0);
  await expect.poll(() => line(page, 'l5')).toEqual(close(40, 0, 40, 12));
});

test('a rule under More goes to every line that is chosen, in one step', async ({ page }) => {
  await start(page);
  await openSketch(page, 'sketch');
  for (const [a, b] of [[[0, 0], [12, 4]], [[0, 10], [12, 14]], [[0, 20], [12, 24]]] as Array<[[number, number], [number, number]]>) {
    await id(page, 'sk-tool-line').click();
    await click(page, a, b);
    await page.keyboard.press('Escape');
  }
  await id(page, 'sk-tool-select').click();
  await click(page, [3, 1]);
  await shiftClick(page, [3, 11], [3, 21]);
  await expect(page.locator('.sk-ent.sel')).toHaveCount(3);
  await openRules(page);
  await id(page, 'sk-c-horizontal').click();
  const steep = async () => Promise.all(['l1', 'l2', 'l3'].map(async (l) => { const [, y1, , y2] = await line(page, l); return Math.abs(y2! - y1!); }));
  await expect.poll(steep).toEqual(close(0, 0, 0));
  await page.keyboard.press('Control+z');
  await expect.poll(steep).toEqual(close(4, 4, 4));
});

test.describe('a cookie, for the first time', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const theme of ['light', 'dark'] as const) {
    test(`two eyes made the same, at 1024 by 640, accessible, in ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 1024, height: 640 });
      await start(page);
      await id(page, 'welcome-draw').click();
      await box(page);
      await id(page, 'sk-tool-circle').click();
      await click(page, [8, 13], [10, 13], [22, 12], [25, 12]);
      await id(page, 'sk-tool-select').click();
      await click(page, [8, 15]);
      await shiftClick(page, [22, 15]);
      await expect(offers(page)).toHaveText(['Same size', 'Level']);
      const look = async (state: string) => {
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect.soft(violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary])), state).toEqual([]);
        const out = await page.evaluate(() => { const s = document.querySelector('.sketch-stage')!.getBoundingClientRect(); return [...document.querySelectorAll('.sk-offers, .sk-signs, .sk-size-field')].filter((b) => { const r = b.getBoundingClientRect(); return r.left < s.left || r.right > s.right || r.top < s.top || r.bottom > s.bottom; }).length; });
        expect.soft(out, state).toBe(0);
      };
      await look('the offers');
      await id(page, 'sk-offer-sameSize').click();
      await id(page, 'sk-offer-level').click();
      await expect(id(page, 'sk-offers')).toHaveCount(0);
      await expect(id(page, 'sk-sign-level')).toHaveCount(2);
      await look('the signs');
      await expect(page.locator('.sk-ent[data-id="c2"]')).toHaveAttribute('r', /^(2|2\.0000.*|1\.9999.*)$/);
    });
  }
});
