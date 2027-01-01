/** Locking a finished part: the lock in the list of parts, what is refused for the sake of it and Undo. What is saved and opened again is in lock.test.ts. SHOTS=<folder> saves pictures. */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { side } from './side';
import { openToy } from './toy';

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(240_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

async function fits(page: Page) {
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
/** A straight cut through the chosen part. */
async function cut(page: Page, way: 'flat' | 'side') {
  await side(page, 'cut', 'model-cut');
  await page.getByTestId(`model-cut-${way}`).click();
  await expect(page.getByTestId('model-cut-go')).toBeEnabled();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
}

for (const [theme, width, height] of [['light', 1440, 900], ['dark', 768, 1024]] as const) {
  test(`a locked part stays, and says so (${theme}, ${width} px)`, async ({ page }) => {
    const shot = async (name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lock-${name}-${theme}-${width}.png` }); };
    await page.setViewportSize({ width, height });
    await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
    await openToy(page, 3);
    const parts = page.getByTestId('model-part'), locks = page.getByTestId('part-lock'), problem = page.getByTestId('model-problem'), offer = problem.getByTestId('unlock-offer');
    // The upper half, the lower half and the tip of the tail.
    await cut(page, 'flat');
    await expect(parts).toHaveCount(3);
    // After a straight cut the faces are flat until a connector is chosen.
    await side(page, 'join', 'model-pegs');
    await page.getByTestId('join-all-peg').click();
    await expect(page.getByTestId('pegs-found')).toContainText(/loose pegs?|Pegs, pins or a side/, { timeout: 60_000 });
    await side(page, 'cut');

    // With the keyboard, as any button.
    await locks.first().focus();
    await page.keyboard.press('Enter');
    await expect(locks.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(locks.nth(1)).toHaveAttribute('aria-pressed', 'false');
    // No button of a part lies over its size, of which the last numbers would be hidden.
    expect(await page.getByTestId('model-parts').locator('li').evaluateAll((rows) => rows.flatMap((row) => {
      const text = document.createRange(), size = row.querySelector('[data-testid="part-size"]')!;
      text.selectNodeContents(size);
      const s = text.getBoundingClientRect();
      return [...row.querySelectorAll('.icon-btn')].filter((b) => { const r = b.getBoundingClientRect(); return r.left < s.right - 1 && r.right > s.left + 1 && r.top < s.bottom - 1 && r.bottom > s.top + 1; }).map((b) => `${size.textContent}: ${b.getAttribute('aria-label')}`);
    }))).toEqual([]);
    await shot('on');
    await fits(page);

    // The other part, right through the connector between the two.
    await parts.nth(1).click();
    await cut(page, 'side');
    await expect(problem).toContainText('goes through a connector of');
    await expect(parts).toHaveCount(3);
    await expect(offer).toBeVisible();
    await shot('refused');
    await fits(page);

    // The locked part itself: a tool does not even start on it.
    await parts.first().click();
    await page.getByTestId('tool-click').click();
    await expect(problem).toContainText('is locked, so nothing was changed.');
    await expect(page.getByTestId('tool-panel')).toHaveCount(0);

    // Unlocked right there, which Undo takes back.
    await offer.click();
    await expect(problem).toHaveCount(0);
    await expect(locks.first()).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('parts-view').focus();
    await page.keyboard.press('Control+z');
    await expect(locks.first()).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Control+y');
    await expect(locks.first()).toHaveAttribute('aria-pressed', 'false');
  });
}
