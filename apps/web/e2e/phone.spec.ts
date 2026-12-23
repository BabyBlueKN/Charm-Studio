/**
 * The Cookie Cutter tab on a phone (W-27), as a first-time user with one finger: choose a cookie, its
 * size, look at it in 3D, save it and pass it on to the computer.
 */
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import AxeBuilder from '@axe-core/playwright';

test.use({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, storageState: { cookies: [], origins: [] } });
test.setTimeout(180_000);

const goat = fileURLToPath(new URL('../../../fixtures/artwork/goat.png', import.meta.url));
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const main = (page: Page) => page.getByTestId('phone-3d');
/** Tapped while the cookie is still being drawn: the tap counts. */
async function in3D(page: Page) {
  await main(page).tap();
  await expect(page.getByTestId('phone-save')).toBeEnabled({ timeout: 90_000 });
  await expect(page.getByTestId('phone-save')).toHaveAttribute('aria-disabled', 'false', { timeout: 60_000 });
}
async function chosen(page: Page, shape: string) {
  await page.getByTestId('phone-shapes').getByRole('button', { name: shape, exact: true }).tap();
  await expect(page.getByRole('heading', { name: 'Cookie size' })).toBeVisible();
}

type W = { __charmStudio: { viewport: import('@charm-studio/render').Viewport; docStore: import('@charm-studio/document').DocumentStore } };
/** The open design: its name, its parts, and the length of the stamp's picture (mm). */
const design = (page: Page) => page.evaluate(() => {
  const p = (window as unknown as W).__charmStudio.docStore.project, nodes = Object.values(p.nodes);
  const stamps = nodes.flatMap((n) => (n.kind === 'stamp' ? [n] : [])), xs = stamps.flatMap((n) => n.artwork.silhouette.flatMap((r) => r.outer.flat()));
  return { name: p.name, ids: nodes.map((n) => n.id).sort(), stamps: stamps.length, across: Math.max(...xs) - Math.min(...xs) };
});

async function scan(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  expect(violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
}

/** Difference between the lightest and the darkest dot of a picture on the screen (0 to 255). */
const shades = async (page: Page, of: import('@playwright/test').Locator) => page.evaluate(async (png) => {
  const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: 'image/png' }));
  const at = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')!;
  at.drawImage(image, 0, 0);
  const green = at.getImageData(0, 0, image.width, image.height).data.filter((_, i) => i % 4 === 1);
  return green.reduce((a, b) => Math.max(a, b)) - green.reduce((a, b) => Math.min(a, b));
}, (await of.screenshot()).toString('base64'));

/** What a finger or an eye cannot use: too small, or outside the page. */
const unusable = (page: Page) => page.getByTestId('phone').evaluate((phone) => [
  ...(phone.scrollWidth > phone.clientWidth ? ['the page is too wide'] : []),
  ...[...phone.querySelectorAll<HTMLElement>('button, input, select, summary')].filter((e) => e.checkVisibility()).flatMap((e) => {
    const b = e.getBoundingClientRect(), text = parseFloat(getComputedStyle(e).fontSize);
    // An iPhone zooms in on anything smaller than 16 px that is typed in.
    return b.height < 44 || b.width < 44 || text < (e.matches('input, select') ? 16 : 14) || b.left < 0 || b.right > phone.clientWidth ? [`${e.textContent || e.getAttribute('aria-label')}: ${Math.round(b.width)}x${Math.round(b.height)}, ${text}px`] : [];
  }),
]);

/** One finger turns, two zoom and move, and the page itself stays where it is. */
async function gestures(page: Page) {
  const session = await page.context().newCDPSession(page);
  const box = (await page.locator('.phone-view canvas').boundingBox())!, y = box.y + box.height / 2, x = box.x + box.width / 2;
  const view = () => page.evaluate(() => {
    const { camera, controls } = (window as unknown as W).__charmStudio.viewport;
    return { angle: camera.quaternion.toArray(), distance: camera.position.distanceTo(controls.target), target: controls.target.toArray() };
  });
  const still = () => page.getByTestId('phone').evaluate((e) => [e.scrollTop, scrollY, visualViewport!.scale]);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...at: [number, number][]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([dx, dy], id) => ({ id, x: x + dx, y: y + dy })) });
  const initial = await view(), page0 = await still();
  await touch('touchStart', [-60, 0]);
  await touch('touchMove', [0, 40]);
  await touch('touchEnd');
  const turned = await view();
  expect(turned.angle).not.toEqual(initial.angle);
  await touch('touchStart', [-40, 0], [40, 0]);
  await touch('touchMove', [-90, 0], [90, 0]);
  await touch('touchEnd');
  const zoomed = await view();
  expect(zoomed.distance).toBeLessThan(turned.distance);
  await touch('touchStart', [-40, 0], [40, 0]);
  await touch('touchMove', [-20, 60], [60, 60]);
  await touch('touchEnd');
  const moved = await view();
  expect(moved.target).not.toEqual(zoomed.target);
  expect(moved.distance / zoomed.distance).toBeCloseTo(1, 1);
  expect(await still()).toEqual(page0);
  await session.detach();
}

/** How far the parts and the cookie reach in the 3D view: 1 is to its edge. */
const filled = (page: Page) => page.evaluate(() => {
  const { camera, objects, cookies } = (window as unknown as W).__charmStudio.viewport as unknown as { camera: import('three').Camera; objects: import('three').Group; cookies: import('three').Group };
  let most = 0;
  for (const group of [objects, cookies]) group.traverse((o) => {
    const mesh = o as import('three').Mesh, at = mesh.isMesh ? mesh.geometry.getAttribute('position') : undefined;
    for (let i = 0; at && i < at.count; i += 7) {
      const v = camera.position.clone().fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld).project(camera);
      most = Math.max(most, Math.abs(v.x), Math.abs(v.y));
    }
  });
  return most;
});

for (const theme of ['light', 'dark'] as const) {
  test('phone cookie in ' + theme, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    expect(await unusable(page)).toEqual([]);
    await scan(page);
    // The black lines of the shapes can be seen in both themes.
    await expect.poll(() => shades(page, page.getByTestId('phone-shapes').locator('img').first())).toBeGreaterThan(150);
    if (theme === 'light') {
      await chosen(page, 'Bunny');
      await page.getByRole('slider').press('ArrowRight');
      await expect(page.getByRole('spinbutton')).toHaveValue('66');
      await button(page, /Large/).tap();
      await expect(page.getByRole('spinbutton')).toHaveValue('80');
    } else {
      await button(page, 'Write a name').tap();
      expect(await unusable(page)).toEqual([]);
      await page.getByLabel('Name', { exact: true }).fill('Mia');
      await button(page, 'Use this name').tap();
      await page.getByRole('spinbutton').fill('75');
      await expect(page.getByRole('slider')).toHaveValue('75');
    }
    await expect(page.getByRole('img', { name: /cookie$/ })).toBeVisible({ timeout: 60000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(main(page)).toHaveAttribute('aria-disabled', 'false', { timeout: 60000 });
    expect(await unusable(page)).toEqual([]);
    await page.screenshot({ path: 'test-results/cx23/' + theme + '-picture.png' });
    await scan(page);
    await in3D(page);
    await expect(page.getByRole('heading', { name: 'Look at it in 3D' })).toBeInViewport();
    await expect(page.getByTestId('phone-save')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('phone')).toContainText('The cookie only shows the result');
    expect(await unusable(page)).toEqual([]);
    await page.screenshot({ path: 'test-results/cx23/' + theme + '-3d.png' });
    await scan(page);
    if (theme === 'light' && page.context().browser()?.browserType().name() === 'chromium') await gestures(page);
    if (theme === 'light') await page.getByTestId('phone-save').tap();
    else {
      await page.getByText('Other files', { exact: true }).tap();
      expect(await unusable(page)).toEqual([]);
      await button(page, /^STL file/).tap();
    }
    const ready = page.getByTestId('phone-ready');
    await expect(ready.getByRole('heading', { name: /Your files? (is|are) ready/ })).toBeInViewport({ timeout: 60000 });
    await expect(ready).toContainText('Then, on your computer');
    expect(await unusable(page)).toEqual([]);
    await scan(page);
    const download = page.waitForEvent('download');
    await ready.getByRole('button', { name: 'Keep on this phone' }).tap();
    const file = await download;
    await expect(ready).toContainText('Look in Downloads. On an iPhone that is in the Files app.');
    const bytes = readFileSync(await file.path());
    if (theme === 'light') {
      // Fine detail print settings by default (owner, 2026-12-19).
      expect(file.suggestedFilename()).toMatch(/^Bunny.*-FineDetail-NotSliced[.]3mf$/);
      await expect(ready).toContainText('Bambu Studio does not run on a phone.');
      const zip = unzipSync(bytes);
      expect(zip['3D/3dmodel.model']).toBeDefined();
      expect(zip['Metadata/project_settings.config']).toBeDefined();
    } else {
      expect(file.suggestedFilename()).toMatch(/[.]stl$/i);
      expect(bytes.length).toBeGreaterThan(84);
    }
    expect(await file.failure()).toBeNull();
    // Another size: what is on the page is never the cookie from before.
    await page.getByRole('spinbutton').fill('90');
    await expect(ready).toHaveCount(0);
    await expect(page.locator('.phone-view')).toBeHidden();
  });
}

test('on its side: the same page, and the main button in view at every step', async ({ page }) => {
  // The page of an iPhone 14 on its side is wider than a small window; an iPhone SE upright is the smallest.
  await page.setViewportSize({ width: 750, height: 340 });
  await page.goto('/');
  await expect(page.getByTestId('phone')).toBeVisible();
  expect(await unusable(page)).toEqual([]);
  await chosen(page, 'Pumpkin');
  for (const size of [{ width: 375, height: 553 }, { width: 844, height: 390 }, { width: 750, height: 340 }]) {
    await page.setViewportSize(size);
    await page.getByRole('heading', { name: 'Cookie size' }).evaluate((e) => e.closest('section')!.scrollIntoView());
    await expect(main(page), JSON.stringify(size)).toBeInViewport({ ratio: 1 });
    expect(await unusable(page)).toEqual([]);
  }
  await in3D(page);
  for (const size of [{ width: 750, height: 340 }, { width: 375, height: 553 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(size);
    await page.getByRole('heading', { name: 'Look at it in 3D' }).evaluate((e) => e.closest('section')!.scrollIntoView());
    await expect(page.getByTestId('phone-save'), JSON.stringify(size)).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Show everything')).toBeInViewport({ ratio: 1 });
    // The parts are as large as the view allows, also after the phone was turned.
    await expect.poll(() => filled(page), { message: JSON.stringify(size) }).toBeGreaterThan(0.7);
    expect(await filled(page), JSON.stringify(size)).toBeLessThan(1);
    expect(await unusable(page)).toEqual([]);
  }
});

test('the keyboard of an upright phone leaves little height: still one column', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 553 });
  await page.goto('/');
  await chosen(page, 'Pumpkin');
  await page.setViewportSize({ width: 375, height: 300 });
  const picture = await page.getByRole('img', { name: /cookie$/i }).boundingBox(), size = await page.getByRole('spinbutton').boundingBox();
  expect(size!.y).toBeGreaterThanOrEqual(picture!.y + picture!.height);
  expect(await unusable(page)).toEqual([]);
});

test('trying sizes keeps one design; My designs and a reload go on with it', async ({ page }) => {
  const pictures = new Set<string>();
  page.on('request', (r) => { if (/library.*[.]svg/.test(r.url())) pictures.add(r.url()); });
  await page.goto('/');
  await expect(page.getByTestId('phone-shapes').getByRole('button')).toHaveCount(9);
  // Only what is on the screen is loaded.
  await expect.poll(() => pictures.size).toBe(9);
  await chosen(page, 'Bunny');
  await in3D(page);
  const first = await design(page);
  await button(page, /Small/).tap();
  await expect(page.locator('.phone-view')).toBeHidden();
  await in3D(page);
  const second = await design(page);
  expect(second).toMatchObject({ name: 'Bunny', ids: first.ids, stamps: 1 });
  expect(second.across).toBeLessThan(first.across - 5);

  await button(page, 'Choose another').tap();
  await expect(button(page, 'Back to Bunny')).toBeVisible();
  await button(page, 'Write a name').tap();
  await page.getByLabel('Name', { exact: true }).fill('Mia 🐰');
  await page.getByLabel('Name', { exact: true }).press('Enter');
  await expect(page.getByTestId('phone-notes')).toContainText('cannot be drawn on a cookie', { timeout: 60000 });
  await in3D(page);
  expect((await design(page)).ids).not.toEqual(first.ids);

  await button(page, 'Choose another').tap();
  await button(page, 'My designs').tap();
  const mine = page.getByTestId('phone-designs').getByRole('button');
  await expect(mine).toHaveCount(2);
  await expect(mine.first()).toContainText('Open now');
  expect(await unusable(page)).toEqual([]);
  await scan(page);
  await mine.nth(1).tap();
  await expect(page.getByRole('heading', { name: 'Bunny', level: 2 })).toBeVisible();
  await expect(page.getByRole('spinbutton')).toHaveValue('50', { timeout: 60000 });
  await expect(page.getByTestId('phone-save')).toHaveAttribute('aria-disabled', 'false', { timeout: 60000 });
  expect(await design(page)).toEqual(second);
  await button(page, /Medium/).tap();
  await in3D(page);
  expect((await design(page)).across).toBeCloseTo(first.across, 0);
  expect((await design(page)).ids).toEqual(first.ids);

  // The design is kept by itself a moment after every change.
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).length)).toBeGreaterThan(0);
  await page.waitForTimeout(2500);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Bunny', level: 2 })).toBeVisible({ timeout: 60000 });
  await expect(page.getByRole('spinbutton')).toHaveValue('65', { timeout: 60000 });
  await expect(page.getByTestId('phone-save')).toHaveAttribute('aria-disabled', 'false', { timeout: 60000 });
  for (const [quality, says] of [['fine', 'has Fine detail print settings'], ['fast', 'has Fast print settings'], ['shapes', 'holds the shapes only, with no print settings']] as const) {
    await page.evaluate((v) => localStorage.setItem('charm-studio:export-quality', v), quality);
    await page.reload();
    await expect(page.getByTestId('phone')).toContainText(says, { timeout: 60000 });
  }
});

test('a picture from the phone', async ({ page }) => {
  await page.goto('/');
  await button(page, 'Use a picture').tap();
  await expect(page.getByTestId('phone')).toContainText('ChatGPT does that, on your computer only');
  expect(await unusable(page)).toEqual([]);
  const input = page.getByTestId('phone-picture');
  // With "any picture" an iPhone would send its own kind of photo, which most programs cannot read.
  expect(await input.getAttribute('accept')).not.toContain('image/*');
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'Choose a picture').tap();
  // A photo the size an iPhone takes now, larger than the tracer accepts, of a drawing on white paper.
  const photo = await page.evaluate(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 5712, height: 4284 }), g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.lineWidth = 160;
    g.beginPath();
    g.ellipse(2856, 2142, 1500, 1200, 0, 0, 7);
    g.stroke();
    g.beginPath();
    g.ellipse(2400, 1900, 200, 200, 0, 0, 7);
    g.ellipse(3300, 1900, 200, 200, 0, 0, 7);
    g.fill();
    const blob = await new Promise<Blob>((done) => c.toBlob((b) => done(b!), 'image/jpeg', 0.8)), bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  });
  await (await chooser).setFiles({ name: 'image.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo, 'base64') });
  await expect(page.getByRole('heading', { name: 'My picture', level: 2 })).toBeVisible();
  await in3D(page);
  expect((await design(page)).stamps).toBe(1);

  const bad = async (name: string, mimeType: string, content: Buffer, says: string) => {
    await button(page, 'Choose another').tap();
    await input.setInputFiles({ name, mimeType, buffer: content });
    await expect(page.getByTestId('phone-error')).toContainText(says, { timeout: 60000 });
    await expect(main(page)).toBeDisabled();
    // The cookie from before is not shown as if it were this one.
    await expect(page.locator('.phone-view')).toBeHidden();
  };
  await bad('IMG_1.HEIC', 'image/heic', Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic\0\0\0\0mif1heic'), Buffer.alloc(64)]), 'Take a screenshot of the photo, then choose the screenshot.');
  await bad('letter.jpg', 'image/jpeg', Buffer.from('%PDF-1.7'), 'This file is not a picture. Choose a photo or a drawing.');
  await bad('empty.png', 'image/png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'), 'picture');
});

test('designs and shapes from Files', async ({ page }) => {
  await page.goto('/');
  await button(page, 'My designs').tap();
  await expect(page.getByTestId('phone')).toContainText('Nothing here yet');
  await expect(page.getByTestId('phone')).toContainText('on this phone only');
  const input = page.getByTestId('phone-file');
  // An iPhone does not know what a design file is and would not let it be chosen from a list of types.
  expect(await input.getAttribute('accept')).toBeNull();
  const files = await page.evaluate(async () => {
    const { commands, createProject, DocumentStore, serializeProject } = await import(/* @vite-ignore */ '/@id/@charm-studio/document' as string) as typeof import('@charm-studio/document');
    const { piecesShapeOf, shapesFileText } = await import(/* @vite-ignore */ '/src/state/shapesFile.ts' as string) as typeof import('../src/state/shapesFile');
    const square = (x: number, r: number) => ({ outer: [[x - r, -r], [x + r, -r], [x + r, r], [x - r, r]] as [number, number][], holes: [] });
    const store = new DocumentStore(createProject('Two cookies'));
    for (const name of ['One', 'Two']) commands.addCookieSet(store, { name, artwork: { detail: [square(0, 8)], silhouette: [square(0, 20)], source: null }, handle: false, hole: false });
    return { design: serializeProject(store.project), shapes: shapesFileText([piecesShapeOf([square(0, 20)], 'Square', new Date())], new Date()) };
  });
  await input.setInputFiles({ name: 'shapes.json', mimeType: 'application/json', buffer: Buffer.from(files.shapes) });
  await expect(page.locator('.toast')).toContainText('1 shape added to My shapes.');
  const mine = page.getByTestId('phone-my-shapes').getByRole('button', { name: 'Square' });
  await expect(mine).toBeVisible();
  expect(await unusable(page)).toEqual([]);

  await input.setInputFiles({ name: 'Two cookies.wcad', mimeType: '', buffer: Buffer.from(files.design) });
  await expect(page.getByRole('heading', { name: 'Two cookies', level: 2 })).toBeVisible();
  await expect(page.getByTestId('phone')).toContainText('To change it, open it on a computer.');
  await expect(page.getByRole('spinbutton')).toHaveCount(0);
  await expect(page.getByTestId('phone-save')).toHaveAttribute('aria-disabled', 'false', { timeout: 60000 });

  await button(page, 'Choose another').tap();
  await input.setInputFiles({ name: 'bear.stl', mimeType: 'model/stl', buffer: Buffer.from('solid bear') });
  await expect(page.locator('.toast', { hasText: '3D models open on a computer.' })).toBeVisible();
  await input.setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7') });
  await expect(page.locator('.toast', { hasText: 'This file cannot be opened here.' })).toBeVisible();
  await mine.tap();
  await expect(page.getByRole('heading', { name: 'Square', level: 2 })).toBeVisible();
  await in3D(page);
  await button(page, 'Choose another').tap();
  await input.setInputFiles(goat);
  await expect(page.getByRole('heading', { name: 'goat', level: 2 })).toBeVisible();
});

test('sends the file to the computer with the phone’s own menu', async ({ page }) => {
  await page.addInitScript(() => {
    const sent: string[] = [];
    const answers = ['AbortError', 'DataError', ''];
    Object.assign(window, { sent });
    Object.assign(navigator, {
      canShare: ({ files }: { files: File[] }) => files.length > 0,
      share: async ({ files }: { files: File[] }) => {
        if (!navigator.userActivation.isActive) throw new DOMException('', 'NotAllowedError');
        sent.push(...files.map((f) => `${f.name} ${f.type} ${f.size > 1000}`));
        const name = answers.shift();
        if (name) throw new DOMException('', name);
      },
    });
  });
  await page.goto('/');
  await chosen(page, 'Snowflake');
  await in3D(page);
  await page.getByTestId('phone-save').tap();
  const ready = page.getByTestId('phone-ready'), send = ready.getByRole('button', { name: 'Send to my computer' });
  await send.tap();
  const toast = page.locator('.toast');
  // The menu was closed again: nothing is wrong.
  await expect.poll(() => page.evaluate(() => (window as unknown as { sent: string[] }).sent)).toEqual(['Snowflake-FineDetail-NotSliced.3mf model/3mf true']);
  await expect(toast).toHaveCount(0);
  await send.tap();
  await expect(toast).toContainText('The phone could not send it. Use “Keep on this phone”.');
  await expect(ready).toContainText('Find Snowflake-FineDetail-NotSliced.3mf in your Downloads folder');

  await page.getByText('Other files', { exact: true }).tap();
  await button(page, /^The design itself/).tap();
  await expect(ready).toContainText('Snowflake.wcad');
  await expect(ready).toContainText('choose My designs, then “Open a file”');
  await send.tap();
  await expect.poll(() => page.evaluate(() => (window as unknown as { sent: string[] }).sent.at(-1))).toBe('Snowflake.wcad application/octet-stream true');
});

test('the 3D view is sharp and quiet at rest, and comes back after the phone took its picture away', async ({ page, browserName }) => {
  await page.goto('/');
  await chosen(page, 'Bunny');
  await in3D(page);
  // A phone that is busy draws slowly while a finger turns the cookie, so the view is less sharp for that long.
  const rest = await page.evaluate(async () => {
    const { viewport: v } = (window as unknown as W).__charmStudio, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 12; i++) {
      v.requestRender();
      await new Promise(requestAnimationFrame);
      const t = performance.now();
      while (performance.now() - t < 40);
    }
    const moving = v.renderer.getPixelRatio();
    await wait(800);
    const drawn = v.renderer.info.render.frame;
    await wait(1500);
    return { moving, after: v.renderer.getPixelRatio(), drawnAgain: v.renderer.info.render.frame - drawn };
  });
  expect(rest).toEqual({ moving: 1, after: Math.min(await page.evaluate(() => devicePixelRatio), 2), drawnAgain: 0 });

  test.skip(browserName !== 'chromium', 'Other browsers keep showing the lost picture.');
  const view = page.locator('.phone-view canvas');
  const lose = (how: 'loseContext' | 'restoreContext') => view.evaluate((c: HTMLCanvasElement, how) => {
    const w = window as unknown as { lost?: WEBGL_lose_context };
    (w.lost ??= (c.getContext('webgl2') as WebGL2RenderingContext).getExtension('WEBGL_lose_context')!)[how]();
  }, how);
  await page.waitForTimeout(1000);
  const before = (await view.screenshot()).toString('base64');
  /** The share of the picture that looks different. */
  const changed = async () => page.evaluate(async (pictures) => {
    const [a, b] = await Promise.all(pictures.map(async (p) => {
      const i = Object.assign(new Image(), { src: 'data:image/png;base64,' + p });
      await i.decode();
      const g = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }).getContext('2d')!;
      g.drawImage(i, 0, 0);
      return g.getImageData(0, 0, i.width, i.height).data;
    }));
    return a!.reduce((n, v, i) => n + Number(Math.abs(v - b![i]!) > 4), 0) / a!.length;
  }, [before, (await view.screenshot()).toString('base64')]);
  await lose('loseContext');
  await expect.poll(changed).toBeGreaterThan(0.1);
  await lose('restoreContext');
  await expect.poll(changed).toBeLessThan(0.001);
});

test('phone breakpoint, the remembered computer layout and the way back', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByTestId('welcome')).toBeVisible();
  await page.setViewportSize({ width: 768, height: 900 });
  await expect(page.getByTestId('welcome')).toBeVisible();
  await expect(button(page, 'Phone layout')).toHaveCount(0);
  await page.setViewportSize({ width: 767, height: 900 });
  await page.getByText('Use the computer layout').tap();
  await expect(page.getByTestId('welcome')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('welcome')).toBeVisible();
  await button(page, 'Phone layout').tap();
  await expect(page.getByTestId('phone')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('phone')).toBeVisible();
});

for (const name of ['Mia', 'Emma', 'Bao', 'Ánh', 'Nguyễn']) {
  test('phone name strokes ' + name, async ({ page }) => {
    await page.goto('/');
    await button(page, 'Write a name').tap();
    const start = Date.now();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await button(page, 'Use this name').tap();
    await in3D(page);
    console.log(name, Date.now() - start, 'ms to 3D');
    // Run the pieces panel's check against the actual phone stamp.
    const thin = await page.evaluate(async () => {
      const state = (file: string) => import('/src/state/' + file + '.ts');
      const stamp = Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).find(n => n.kind === 'stamp');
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
