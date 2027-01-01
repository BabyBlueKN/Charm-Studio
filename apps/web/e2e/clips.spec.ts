/** The short clips of the tools (W-77): beside the button that is pointed at, by itself the first time a tool is chosen, behind the "?" on a phone. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { side } from './side';
import { openToy } from './toy';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.setTimeout(180_000);
const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const plays = (page: Page, name: string) => expect.poll(() => id(page, `clip-${name}`).evaluate((v: HTMLVideoElement) => v.readyState >= 2 && v.currentTime > 0 && v.muted && v.videoWidth === 480 && !v.error)).toBe(true);
/**
 * It lies in the view of the model, close to the tools: on none of them, not on the model and not on the panel. Where a wide model leaves less room
 * beside it than the smallest clip needs, it may lie on the panel, but still on none of the tools.
 */
async function clear(page: Page, button: string) {
  const over = await page.evaluate(async (button) => {
    const at = '/src/clips/ClipPop.tsx', { modelPlace } = (await import(at)) as { modelPlace: { of: () => DOMRect } };
    const box = (e: Element) => e.getBoundingClientRect(), one = document.querySelector(`[data-testid="${button}"]`)!, view = box(document.querySelector('.model-view')!), pop = box(document.querySelector('[data-testid="clip-pop"]')!), tools = box(one.closest('[role="group"], [role="tablist"]') ?? one);
    const hits = (b: DOMRect) => Math.min(pop.right, b.right) > Math.max(pop.left, b.left) && Math.min(pop.bottom, b.bottom) > Math.max(pop.top, b.top);
    const rail = document.querySelector('.model-view > .tool-rail-3d');
    return { tools: hits(tools) || (!!rail && hits(box(rail))), model: hits(modelPlace.of()), near: pop.left - Math.max(tools.right, view.left) < 20, out: modelPlace.of().left - Math.max(view.left, tools.right) >= 176 + 24 && (pop.left < view.left || pop.right > view.right || pop.top < view.top || pop.bottom > view.bottom) };
  }, button);
  expect(over).toEqual({ tools: false, model: false, near: true, out: false });
}

test('pointed at, a tool shows its clip beside it; chosen for the first time too; and it can be switched off', async ({ page }) => {
  await openToy(page);
  // The panel gets longer when the model has been looked at, and a button under the pointer moves away.
  await expect(page.getByText('Looking at what this model needs')).toHaveCount(0, { timeout: 60_000 });
  for (const [name, button] of [['split', 'tool-split'], ['click', 'tool-click'], ['sculpt', 'sculpt-start'], ['paint', 'tile-paint']] as const) {
    // The brushes are in Prepare, the splitting tools in Split.
    if (name === 'sculpt') await id(page, 'tile-prepare').click();
    await id(page, button).hover();
    await expect(id(page, 'clip-pop')).toBeVisible();
    await plays(page, name);
    await clear(page, button);
    await shot(page, `pop-${name}`);
  }
  await id(page, 'tile-split').click();
  expect((await new AxeBuilder({ page }).include('[data-testid="split-rail"]').analyze()).violations).toEqual([]);
  // Away from it, it goes; Escape takes it away too.
  await page.mouse.move(700, 880);
  await expect(id(page, 'clip-pop')).toHaveCount(0);
  await id(page, 'tool-draw').hover();
  await expect(id(page, 'clip-pop')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(id(page, 'clip-pop')).toHaveCount(0);
  // Chosen for the first time it comes by itself, on top of nothing one needs, and any press takes it away.
  await id(page, 'tile-paint').click();
  await expect(id(page, 'clip-pop')).toBeVisible();
  await clear(page, 'tile-paint');
  // It came by itself, and the next press is in the panel: it hides nothing that can be pressed there, nor is it far from its button.
  const lies = () => page.evaluate(() => {
    const box = (e: Element) => e.getBoundingClientRect(), pop = box(document.querySelector('[data-testid="clip-pop"]')!), tile = box(document.querySelector('[data-testid="tile-paint"]')!);
    const hidden = [...document.querySelectorAll('.model-side :is(button, a[href], input, select, textarea, summary, label)')].filter((e) => { const b = box(e); return b.width > 0 && Math.min(pop.right, b.right) > Math.max(pop.left, b.left) && Math.min(pop.bottom, b.bottom) > Math.max(pop.top, b.top); });
    return { hidden: hidden.map((e) => e.textContent), beside: pop.left - tile.right < 30 || pop.left - box(document.querySelector('.model-view')!).left < 30 };
  });
  await expect.poll(lies).toEqual({ hidden: [], beside: true });
  await shot(page, 'chosen-paint');
  await id(page, 'paint-done').click();
  await expect(id(page, 'clip-pop')).toHaveCount(0);
  // In the tile Split the tools are in the panel.
  await id(page, 'tile-split').click();
  await id(page, 'tool-straight').hover();
  await expect(id(page, 'clip-pop')).toBeVisible();
  await clear(page, 'tool-straight');
  await shot(page, 'pop-straight');
  // The window of a tool shows it in its card.
  await id(page, 'tool-click').click();
  await expect(id(page, 'tool-card').getByTestId('clip-click')).toBeVisible();
  await expect(id(page, 'clip-pop')).toHaveCount(0);
  await shot(page, 'card-click');
  await id(page, 'tool-back').click();
  // Off: in the panel there are only the words, and the window of a tool has its small drawing.
  await id(page, 'clips-ask').click();
  await plays(page, 'split');
  await id(page, 'clips-on').uncheck();
  await id(page, 'clips-close').click();
  await id(page, 'tool-draw').hover();
  await expect(page.locator('.tool-choice:has([data-testid="tool-draw"]) .tool-about')).toBeVisible();
  await page.waitForTimeout(600);
  await expect(id(page, 'clip-pop')).toHaveCount(0);
  await id(page, 'tool-draw').click();
  await expect(id(page, 'tool-card').locator('.tool-picture')).toBeVisible();
});

test('where there is no room for it, a clip that did not come counts as not seen, and comes in a wider window', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openToy(page);
  await expect(page.getByText('Looking at what this model needs')).toHaveCount(0, { timeout: 60_000 });
  const seen = () => page.evaluate(() => (JSON.parse(localStorage.getItem('charm-studio:clips-seen') ?? '[]') as string[]).includes('paint'));
  await id(page, 'tile-paint').click();
  await expect(id(page, 'paint-done')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(id(page, 'clip-pop')).not.toBeVisible();
  expect(await seen()).toBe(false);
  await id(page, 'paint-done').click();
  await page.setViewportSize({ width: 1920, height: 1080 });
  await id(page, 'tile-paint').click();
  await expect(id(page, 'clip-pop')).toBeVisible();
  await expect.poll(seen).toBe(true);
  // It has to make room while it still plays, as when the panel grows once the colors of the model are known: not seen after all.
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(id(page, 'clip-pop')).not.toBeVisible();
  await expect.poll(seen).toBe(false);
  await id(page, 'paint-done').click();
  await page.setViewportSize({ width: 1920, height: 1080 });
  await id(page, 'tile-paint').click();
  await expect(id(page, 'clip-pop')).toBeVisible();
  await expect.poll(seen).toBe(true);
  // Once is enough.
  await id(page, 'paint-done').click();
  await id(page, 'tile-split').click();
  await id(page, 'tile-paint').click();
  await page.mouse.move(900, 1000);
  await page.waitForTimeout(1000);
  await expect(id(page, 'clip-pop')).toHaveCount(0);
});

test('with reduced motion it is a still picture, and light and dark have their own', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await openToy(page);
  await id(page, 'tool-click').hover();
  const still = id(page, 'clip-still-click');
  await expect(still).toHaveAttribute('src', /click-dark/);
  await expect.poll(() => still.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(480);
  await expect(page.locator('video')).toHaveCount(0);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(still).toHaveAttribute('src', /click-light/);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  test('a tap on "?" shows what each tool does', async ({ page }) => {
    // The tools of the Splitter are in the layout for computers.
    await page.addInitScript(() => { try { localStorage.setItem('charm-studio:computer-layout', 'yes'); } catch { /* none then */ } });
    await openToy(page);
    await side(page, 'cut');
    await id(page, 'clips-ask').tap();
    await expect(id(page, 'clips-window')).toBeVisible();
    await plays(page, 'split');
    await id(page, 'clips-show-straight').tap();
    await expect(id(page, 'clips-about')).toContainText('Cut straight through');
    await plays(page, 'straight');
    await shot(page, 'phone');
    const { violations } = await new AxeBuilder({ page }).include('[data-testid="clips-window"]').withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(await id(page, 'clips-window').evaluate((e) => e.scrollHeight - e.clientHeight), 'nothing to scroll').toBeLessThanOrEqual(1);
    await id(page, 'clips-close').tap();
    await expect(id(page, 'clips-window')).toHaveCount(0);
  });
});
