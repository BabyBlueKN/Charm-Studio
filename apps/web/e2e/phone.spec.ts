import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import AxeBuilder from '@axe-core/playwright';

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, storageState: { cookies: [], origins: [] } });

async function scan(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  expect(violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
}

async function gestures(page: Page) {
  const session = await page.context().newCDPSession(page);
  const view = () => page.evaluate(() => {
    const { camera, controls } = (window as unknown as { __charmStudio: { viewport: import('@charm-studio/render').Viewport } }).__charmStudio.viewport;
    return { angle: camera.quaternion.toArray(), distance: camera.position.distanceTo(controls.target), target: controls.target.toArray() };
  });
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...xs: number[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: xs.map((x,id) => ({ id, x, y: 290 })) });
  const initial = await view();
  await touch('touchStart', 130);
  await touch('touchMove', 190);
  await touch('touchEnd');
  const turned = await view();
  expect(turned.angle).not.toEqual(initial.angle);
  await touch('touchStart', 130, 210);
  await touch('touchMove', 100, 280);
  await touch('touchEnd');
  const zoomed = await view();
  expect(zoomed.distance).toBeLessThan(turned.distance);
  expect(zoomed.target).not.toEqual(turned.target);
  await session.detach();
}

for (const theme of ['light', 'dark'] as const) {
  test('phone cookie in ' + theme, async ({ page }) => {
    test.setTimeout(180000);
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    if (theme === 'light') {
      await button('Bunny').tap();
      await page.getByRole('slider').press('ArrowRight');
      await expect(page.getByRole('spinbutton')).toHaveValue('66');
      await page.getByRole('button', { name: /Large/ }).tap();
      await expect(page.getByRole('spinbutton')).toHaveValue('80');
    } else {
      await button('Type a name').tap();
      await page.getByLabel('Name', { exact: true }).fill('Mia');
      await page.getByRole('spinbutton').fill('75');
      await expect(page.getByRole('slider')).toHaveValue('75');
    }
    await expect(page.getByRole('img', { name: /cookie$/ })).toBeVisible({ timeout: 60000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await page.getByTestId('phone').evaluate(el => el.scrollTop = 0);
    expect(await page.locator('.phone main :is(button,input)').evaluateAll(controls =>
      controls.every(el => el.getBoundingClientRect().height >= 44 && parseFloat(getComputedStyle(el).fontSize) >= 14))).toBe(true);
    await page.screenshot({ path: 'test-results/cx23/' + theme + '-picture.png' });
    await scan(page);
    await button('See in 3D').tap();
    await expect(page.getByTestId('viewport').locator(':scope > canvas')).toBeVisible();
    await expect(button('Save 3MF')).toBeEnabled({ timeout: 60000 });
    await page.getByRole('heading', { name: 'Check' }).evaluate(el => el.scrollIntoView());
    await page.screenshot({ path: 'test-results/cx23/' + theme + '-check.png' });
    await scan(page);
    if (theme === 'light' && page.context().browser()?.browserType().name() === 'chromium') await gestures(page);
    await button('Save').tap();
    const download = page.waitForEvent('download');
    const format = theme === 'light' ? '3MF' : 'STL';
    await button('Save ' + format).tap();
    const file = await download;
    const bytes = readFileSync(await file.path());
    if (format === '3MF') {
      // Fine detail print settings by default (owner, 2026-12-19).
      expect(file.suggestedFilename()).toMatch(/-FineDetail-NotSliced[.]3mf$/);
      const zip = unzipSync(bytes);
      expect(zip['3D/3dmodel.model']).toBeDefined();
      expect(zip['Metadata/project_settings.config']).toBeDefined();
    } else {
      expect(file.suggestedFilename()).toMatch(/[.]stl$/i);
      expect(bytes.length).toBeGreaterThan(84);
    }
    expect(await file.failure()).toBeNull();
    await page.getByRole('spinbutton').fill('90');
    await expect(button('Save 3MF')).toBeDisabled();
  });
}

test('the phone page names the quality the file is saved with', async ({ page }) => {
  const remembered = async (q: string) => { await page.evaluate((v) => localStorage.setItem('charm-studio:export-quality', v), q); await page.reload(); };
  await page.goto('/');
  await expect(page.getByTestId('phone')).toContainText('has Fine detail print settings');
  await remembered('fast');
  await expect(page.getByTestId('phone')).toContainText('has Fast print settings');
  await remembered('shapes');
  await expect(page.getByTestId('phone')).toContainText('holds the shapes only, with no print settings');
  await expect(page.getByRole('button', { name: 'Save shapes', exact: true })).toBeVisible();
});

test('phone breakpoint and remembered computer layout', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByTestId('welcome')).toBeVisible();
  await page.setViewportSize({ width: 768, height: 900 });
  await expect(page.getByTestId('welcome')).toBeVisible();
  await page.setViewportSize({ width: 767, height: 900 });
  await page.getByText('Use the computer layout').tap();
  await expect(page.getByTestId('welcome')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('welcome')).toBeVisible();
});

for (const name of ['Mia', 'Emma', 'Bao', 'Ánh', 'Nguyễn']) {
  test('phone name strokes ' + name, async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Type a name' }).tap();
    const start = Date.now();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await expect(page.getByRole('img', { name: /cookie$/ })).toBeVisible();
    await page.getByRole('button', { name: 'See in 3D' }).tap();
    await expect(page.getByTestId('viewport').locator(':scope > canvas')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save 3MF' })).toBeEnabled();
    console.log(name, Date.now() - start, 'ms to 3D');
    // Run the pieces panel's check against the actual phone stamp.
    const thin = await page.evaluate(async () => {
      const state = (file: string) => import('/src/state/' + file + '.ts');
      const { docStore } = await state('app');
      const stamp = Object.values(docStore.project.nodes as Record<string, { kind: string }>).find(n => n.kind === 'stamp');
      return (await state('artworkSources')).designChecks().thinPieces((await state('artwork')).designOf(stamp));
    });
    expect(thin).toEqual([]);
  });
}

test('chat name cookie is one undo step and retains the warning when growth is blocked', async ({ page }) => {
  await page.goto('/');
  for (const sizeMm of [65, 30]) {
    const result = await page.evaluate(async sizeMm => {
      const load = (path: string) => import('/src/' + path + '.ts');
      const { draftCookie } = await load('ai/makeCookie');
      const { docStore } = await load('state/app');
      const { designChecks, textRegions } = await load('state/artworkSources');
      const { designOf } = await load('state/artwork');
      const before = docStore.project.rootIds;
      const draft = await draftCookie(docStore, docStore.revision, { shape: null, text: 'Mia', sizeMm }, textRegions);
      const { stampId } = draft.commit();
      const stamp = docStore.project.nodes[stampId];
      const thin = await designChecks().thinPieces(designOf(stamp));
      docStore.undo();
      return { before, after: docStore.project.rootIds, thin: thin.length, thickened: stamp.artwork.text.thicken.enabled };
    }, sizeMm);
    expect(result.after).toEqual(result.before);
    expect(result.thickened).toBe(sizeMm === 65);
    if (sizeMm === 65) expect(result.thin).toBe(0);
    else expect(result.thin).toBeGreaterThan(0);
  }
});
