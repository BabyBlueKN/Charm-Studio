/** A plan that is stopped, or of which a part cannot be cut: what is finished stays, and the rest has a button of its own. What is kept, stored and undone is in keepCut.test.ts. SHOTS=<folder> saves pictures. */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { side } from './side';
import { openToy } from './toy';

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(600_000);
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
for (const [theme, width, height] of [['light', 1440, 900], ['dark', 768, 1024]] as const) {
  test(`a cut that is stopped keeps its parts (${theme}, ${width} px)`, async ({ page }) => {
    const shot = async (name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/keep-${name}-${theme}-${width}.png` }); }, id = (i: string) => page.getByTestId(i);
    await page.setViewportSize({ width, height });
    await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
    await openToy(page, 3);
    await side(page, 'cut', 'model-auto');
    await id('tool-split').click();
    await expect(id('plan-list')).toBeVisible({ timeout: 200_000 });
    await id('plan-cut').click();
    await expect(id('quick-count')).toHaveText(/^[1-9]/, { timeout: 200_000 });
    await id('auto-stop').click();
    const open = id('cut-open');
    await expect(open).toBeVisible({ timeout: 200_000 });
    await expect(id('plan-list')).toHaveCount(0);
    await expect(open).toContainText(/^[1-9]\d* of \d+ cuts are made/);
    await expect(id('cut-rest')).toBeEnabled();
    const parts = id('model-part'), some = await parts.count();
    expect(some).toBeGreaterThan(1);
    await expect(page.getByTestId('cut-rough')).toContainText('The seams are still rough');
    await shot('stopped');
    await fits(page);

    // One that could not be cut, with the reason a cut gives.
    const name = await page.evaluate(async () => {
      const { cutPlanOf, useModel } = await import('/src/split/model.ts' as string), [one] = cutPlanOf(useModel.getState()).open;
      Object.assign(one, { why: 'failed', text: 'Something else lies so near this part that it would come off as well.' });
      useModel.setState((n: { cutPlans: number }) => ({ cutPlans: n.cutPlans + 1 }));
      return one.name as string;
    });
    await expect(id('cut-broken')).toContainText(name);
    await shot('failed');
    await fits(page);
    if (await id('cut-rest').count()) await id('cut-rest').click();
    await expect(id('model-busy')).toHaveCount(0, { timeout: 300_000 });
    await expect(id('cut-rest')).toHaveCount(0);
    expect(await parts.count()).toBeGreaterThanOrEqual(some);

    // Fix goes to that part on the model, and says why.
    await id('cut-fix').click();
    await expect(id('walk')).toBeVisible();
    await expect(id('walk-name')).toHaveValue(name);
    await expect(id('walk')).toContainText('Something else lies so near this part');
    await shot('fix');
  });
}
