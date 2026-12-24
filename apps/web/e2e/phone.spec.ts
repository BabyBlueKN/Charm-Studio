/**
 * The Cookie Cutter tab on a phone (W-27), as a first-time user with one finger: choose a cookie, make
 * it yours, save it and pass it on to the computer.
 */
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import AxeBuilder from '@axe-core/playwright';
import { settle } from './reach';

test.use({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, storageState: { cookies: [], origins: [] } });
test.setTimeout(180_000);

const goat = fileURLToPath(new URL('../../../fixtures/artwork/goat.png', import.meta.url));
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
/** The main button of "Make it yours". */
const next = (page: Page) => page.getByTestId('phone-next');
const size = (page: Page) => page.getByTestId('phone-size');
/** The cookie is in the design with what was asked for last, and its parts are made. */
async function made(page: Page) {
  await expect(next(page)).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
  await page.waitForFunction(() => {
    const s = (window as unknown as W).__charmStudio.useApp.getState();
    return s.resultsProject === s.project;
  }, undefined, { timeout: 90_000 });
}
/** Give a number and leave its box. */
async function type(page: Page, id: string, value: string) {
  await page.getByTestId(id).fill(value);
  await page.getByTestId(id).press('Enter');
}
async function toSave(page: Page) {
  await made(page);
  await next(page).tap();
  await expect(page.getByTestId('phone-save')).toHaveAttribute('aria-disabled', 'false', { timeout: 60_000 });
}
async function chosen(page: Page, shape: string) {
  await page.getByTestId('phone-shapes').getByRole('button', { name: shape, exact: true }).tap();
  await expect(tab(page, 'Size')).toBeVisible();
}
const named = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1 })).toContainText(name);
async function menu(page: Page, item: string) {
  await page.getByTestId('phone-menu').tap();
  await page.getByRole('menu').getByText(item, { exact: true }).tap();
}

type W = { __charmStudio: { useApp: { getState(): { project: unknown; resultsProject: unknown } }; viewport: import('@charm-studio/render').Viewport; docStore: import('@charm-studio/document').DocumentStore } };
/** The open design: its name, its parts, and the length of the stamp's picture (mm). */
const design = (page: Page) => page.evaluate(() => {
  const p = (window as unknown as W).__charmStudio.docStore.project, nodes = Object.values(p.nodes);
  const stamps = nodes.flatMap((n) => (n.kind === 'stamp' ? [n] : [])), xs = stamps.flatMap((n) => n.artwork.silhouette.flatMap((r) => r.outer.flat()));
  // The area of the lines (mm²).
  const ring = (r: readonly (readonly [number, number])[]) => Math.abs(r.reduce((sum, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]!; return sum + x * v - u * y; }, 0)) / 2;
  const ink = stamps.flatMap((n) => n.artwork.detail).reduce((sum, g) => sum + ring(g.outer) - g.holes.reduce((a, h) => a + ring(h), 0), 0);
  return { name: p.name, ids: nodes.map((n) => n.id).sort(), stamps: stamps.length, across: Math.max(...xs) - Math.min(...xs), ink };
});

async function scan(page: Page) {
  // Buttons fade for a moment after a change of theme: their colours count once that is over.
  await settle(page);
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
  ...[...phone.querySelectorAll<HTMLElement>('button, input, select, textarea, summary')].filter((e) => e.checkVisibility()).flatMap((e) => {
    // A switch works on its whole line, and a number on the whole box around it.
    const b = (e.closest('.check, .field-input') ?? e).getBoundingClientRect(), text = parseFloat(getComputedStyle(e).fontSize);
    // An iPhone zooms in on anything smaller than 16 px that is typed in.
    return b.height < 44 || b.width < 44 || text < (e.matches('input, select, textarea') ? 16 : 14) || b.left < 0 || b.right > phone.clientWidth ? [`${e.textContent || e.getAttribute('aria-label')}: ${Math.round(b.width)}x${Math.round(b.height)}, ${text}px`] : [];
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
  const still = () => page.locator('.phone-app').evaluate((e) => [e.scrollTop, scrollY, visualViewport!.scale]);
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

const barAtBottom = async (page: Page) => {
  const at = await page.locator('.phone-bar').evaluate((bar) => {
    const b = bar.getBoundingClientRect(), panel = [...document.querySelectorAll('.phone-panel')].find((p) => p.checkVisibility())!.getBoundingClientRect(), main = bar.querySelector('.phone-primary, .btn-primary')!.getBoundingClientRect();
    return { below: Math.round(innerHeight - b.bottom), covers: Math.round(Math.max(0, panel.bottom - b.top)), inside: main.top >= b.top && main.bottom <= innerHeight };
  });
  expect(at).toEqual({ below: 0, covers: 0, inside: true });
};

for (const theme of ['light', 'dark'] as const) {
  test('phone cookie in ' + theme, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    expect(await unusable(page)).toEqual([]);
    await scan(page);
    await expect(page.getByRole('listitem').filter({ hasText: 'Cookie' }).first()).toHaveAttribute('aria-current', 'step');
    // The black lines of the shapes can be seen in both themes.
    await expect.poll(() => shades(page, page.getByTestId('phone-shapes').locator('img').first())).toBeGreaterThan(150);
    if (theme === 'light') {
      await chosen(page, 'Bunny');
      await made(page);
      await page.getByRole('slider').press('ArrowRight');
      await expect(size(page)).toHaveValue('66');
      await button(page, /Large/).tap();
      await expect(size(page)).toHaveValue('80');
    } else {
      await button(page, 'Write a name').tap();
      expect(await unusable(page)).toEqual([]);
      await page.getByLabel('Name', { exact: true }).fill('Mia');
      await button(page, 'Use this name').tap();
      await type(page, 'phone-size', '75');
      await expect(page.getByRole('slider')).toHaveValue('75');
    }
    await made(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    // The bar of the phone itself has the colour of the page.
    expect(await page.locator('meta[name="theme-color"]').first().getAttribute('content')).toBe(theme === 'light' ? '#ffffff' : '#1b1f26');
    for (const t of ['Size', 'Style', 'Parts', 'Words']) {
      await tab(page, t).tap();
      await expect(tab(page, t)).toHaveAttribute('aria-selected', 'true');
      for (const more of await page.getByRole('tabpanel').locator('summary').all()) await more.tap();
      expect(await unusable(page), t).toEqual([]);
      await barAtBottom(page);
      await scan(page);
    }
    // A drawing from the library is not a picture of one's own.
    await expect(tab(page, 'Picture')).toHaveCount(0);
    if (theme === 'light' && page.context().browser()?.browserType().name() === 'chromium') await gestures(page);
    await page.getByTestId('phone-menu').tap();
    expect(await unusable(page)).toEqual([]);
    await scan(page);
    await page.keyboard.press('Escape');
    await toSave(page);
    await expect(page.getByTestId('phone')).toContainText('Not checked in Bambu Studio yet');
    await page.getByTestId('phone-unchecked').locator('summary').tap();
    await expect(page.getByTestId('phone')).toContainText('The cookie only shows the result');
    expect(await unusable(page)).toEqual([]);
    await scan(page);
    if (theme === 'light') await page.getByTestId('phone-save').tap();
    else {
      await page.getByText('Other files', { exact: true }).tap();
      expect(await unusable(page)).toEqual([]);
      await button(page, /^STL file/).tap();
    }
    const ready = page.getByTestId('phone-ready');
    await expect(ready).toContainText('Then, on your computer', { timeout: 60000 });
    expect(await unusable(page)).toEqual([]);
    await barAtBottom(page);
    await scan(page);
    const download = page.waitForEvent('download');
    await button(page, 'Keep on this phone').tap();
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
    // Another size: the file from before is never offered as if it were this cookie.
    await button(page, 'Back').tap();
    await tab(page, 'Size').tap();
    await type(page, 'phone-size', '90');
    await toSave(page);
    await expect(ready).toHaveCount(0);
  });
}

test('upright and on its side: the parts are large and the main button is in reach at every step', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await chosen(page, 'Pumpkin');
  await made(page);
  const sizes = [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 844, height: 390 }, { width: 750, height: 340 }];
  for (const at of sizes) {
    await page.setViewportSize(at);
    const what = JSON.stringify(at);
    await expect(page.getByTestId('phone')).toBeVisible();
    await barAtBottom(page);
    await expect(button(page, 'Show everything')).toBeInViewport({ ratio: 1 });
    for (const part of ['Cookie', 'Stamp', 'Cutter', 'All']) {
      await button(page, part).tap();
      // As large as the view allows, also after the phone was turned.
      await expect.poll(async () => { const most = await filled(page); return most > 0.7 && most < 1; }, { message: `${what} ${part}` }).toBe(true);
    }
    expect(await unusable(page), what).toEqual([]);
    await toSave(page);
    await barAtBottom(page);
    expect(await unusable(page), what).toEqual([]);
    await button(page, 'Back').tap();
    await button(page, 'Back').tap();
    expect(await unusable(page), what).toEqual([]);
    await barAtBottom(page);
    await button(page, 'Go on with Pumpkin').tap();
  }
});

test('the keyboard of an upright phone leaves little height: still one column', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 553 });
  await page.goto('/');
  await chosen(page, 'Pumpkin');
  await made(page);
  await page.setViewportSize({ width: 375, height: 300 });
  await size(page).scrollIntoViewIfNeeded();
  const view = await page.locator('.phone-view').boundingBox(), box = await size(page).boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(view!.y + view!.height);
  await expect(next(page)).toBeInViewport({ ratio: 1 });
  expect(await unusable(page)).toEqual([]);
});

for (const [what, css] of [['twice as large', 'html { font-size: 200% !important; }'], ['in a wide font', '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }'],
  ['twice as large in a wide font', 'html { font-size: 200% !important; } * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }']] as const) {
  test('letters ' + what + ': nothing is cut off or outside the page', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    await page.addStyleTag({ content: css });
    /** Words that do not fit in their button. */
    const cut = () => page.getByTestId('phone').evaluate((phone) => [...phone.querySelectorAll<HTMLElement>('button, summary, .check, li')].filter((e) => e.checkVisibility() && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && !e.closest('h1')).map((e) => `${e.textContent}: ${e.scrollWidth}/${e.clientWidth} ${e.scrollHeight}/${e.clientHeight}`));
    const fine = async (at: string) => { expect(await unusable(page), at).toEqual([]); expect(await cut(), at).toEqual([]); };
    await fine('cookie');
    // The title stays beside the menu, and no step is broken inside a word.
    const beside = await page.getByTestId('phone').evaluate((p) => { const r = document.createRange(); r.selectNodeContents(p.querySelector('h1')!); return p.querySelector('header > button:last-of-type')!.getBoundingClientRect().left - r.getBoundingClientRect().right; });
    expect(beside).toBeGreaterThanOrEqual(0);
    const lines = await page.locator('.phone-steps li').evaluateAll((all) => all.map((li) => { const r = document.createRange(); r.selectNodeContents(li); return [li.textContent!, r.getBoundingClientRect().height / parseFloat(getComputedStyle(li).lineHeight)] as const; }));
    expect(lines.filter(([words, high]) => high > words.trim().split(' ').length + 0.3)).toEqual([]);
    await button(page, 'Use a picture').tap();
    await fine('picture');
    await page.getByTestId('phone-picture').setInputFiles(goat);
    await made(page);
    for (const t of ['Size', 'Style', 'Parts', 'Words', 'Picture']) {
      await tab(page, t).tap();
      await fine(t);
      await expect(next(page)).toBeInViewport({ ratio: 1 });
    }
    await toSave(page);
    await fine('save');
    await page.getByTestId('phone-save').tap();
    await expect(page.getByTestId('phone-ready')).toBeVisible({ timeout: 60_000 });
    await fine('ready');
  });
}

test('trying sizes keeps one design; My designs and a reload go on with it', async ({ page }) => {
  const pictures = new Set<string>();
  page.on('request', (r) => { if (/library.*[.]svg/.test(r.url())) pictures.add(r.url()); });
  await page.goto('/');
  await expect(page.getByTestId('phone-shapes').getByRole('button')).toHaveCount(9);
  // Only what is on the screen is loaded.
  await expect.poll(() => pictures.size).toBe(9);
  await chosen(page, 'Bunny');
  await made(page);
  const first = await design(page);
  await button(page, /Small/).tap();
  await made(page);
  const second = await design(page);
  expect(second).toMatchObject({ name: 'Bunny', ids: first.ids, stamps: 1 });
  expect(second.across).toBeLessThan(first.across - 5);

  await button(page, 'Back').tap();
  await expect(button(page, 'Go on with Bunny')).toBeVisible();
  await button(page, 'Write a name').tap();
  await page.getByLabel('Name', { exact: true }).fill('Mia 🐰');
  await page.getByLabel('Name', { exact: true }).press('Enter');
  await made(page);
  // Putting its parts on the plate is not something the person did.
  await page.waitForTimeout(1500);
  await expect(button(page, 'Undo')).toBeDisabled();
  await page.getByTestId('phone-notes').locator('summary').tap();
  await expect(page.getByTestId('phone-notes')).toContainText('cannot be drawn on a cookie');
  expect((await design(page)).ids).not.toEqual(first.ids);

  await menu(page, 'My designs');
  const mine = page.getByTestId('phone-designs').getByRole('button');
  await expect(mine).toHaveCount(2);
  await expect(mine.first()).toContainText('Open now');
  expect(await unusable(page)).toEqual([]);
  await scan(page);
  await mine.nth(1).tap();
  await named(page, 'Bunny');
  await expect(size(page)).toHaveValue('50', { timeout: 60000 });
  await made(page);
  expect(await design(page)).toEqual(second);
  await button(page, /Medium/).tap();
  await made(page);
  expect((await design(page)).across).toBeCloseTo(first.across, 0);
  expect((await design(page)).ids).toEqual(first.ids);

  // The design is kept by itself a moment after every change.
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).length)).toBeGreaterThan(0);
  await page.waitForTimeout(2500);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Bunny', { timeout: 60000 });
  await expect(size(page)).toHaveValue('65', { timeout: 60000 });
  await toSave(page);
  for (const [quality, says] of [['fine', 'Fine detail print settings'], ['fast', 'Fast print settings'], ['shapes', 'Shapes only, with no print settings']] as const) {
    await page.getByTestId('phone-quality').selectOption(quality);
    await expect(page.getByTestId('phone')).toContainText(says);
    // The same choice as on the computer.
    expect(await page.evaluate(() => localStorage.getItem('charm-studio:export-quality'))).toBe(quality);
  }
});

test('a picture from the phone', async ({ page }) => {
  await page.goto('/');
  await button(page, 'Use a picture').tap();
  await page.getByText('A photo of a person, a pet or a cookie?').tap();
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
  await named(page, 'My picture');
  await made(page);
  expect((await design(page)).stamps).toBe(1);

  const bad = async (name: string, mimeType: string, content: Buffer, says: string) => {
    await button(page, 'Back').tap();
    await input.setInputFiles({ name, mimeType, buffer: content });
    await expect(page.getByTestId('phone-error')).toContainText(says, { timeout: 60000 });
    await expect(next(page)).toBeDisabled();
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
  await expect(page.getByTestId('phone')).toContainText('Kept on this phone only');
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
  await named(page, 'Two cookies');
  await expect(page.getByTestId('phone')).toContainText('To change it, open it on a computer.');
  await expect(page.getByRole('tab')).toHaveCount(0);
  await toSave(page);

  await menu(page, 'My designs');
  await input.setInputFiles({ name: 'bear.stl', mimeType: 'model/stl', buffer: Buffer.from('solid bear') });
  await expect(page.locator('.toast', { hasText: '3D models open on a computer.' })).toBeVisible();
  await input.setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7') });
  await expect(page.locator('.toast', { hasText: 'This file cannot be opened here.' })).toBeVisible();
  await mine.tap();
  await named(page, 'Square');
  await made(page);
  await button(page, 'Back').tap();
  await input.setInputFiles(goat);
  await named(page, 'goat');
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
  await toSave(page);
  await page.getByTestId('phone-save').tap();
  const ready = page.getByTestId('phone-ready'), send = button(page, 'Send to my computer');
  await send.tap();
  const toast = page.locator('.toast');
  // The menu was closed again: nothing is wrong.
  await expect.poll(() => page.evaluate(() => (window as unknown as { sent: string[] }).sent)).toEqual(['Snowflake-FineDetail-NotSliced.3mf model/3mf true']);
  await expect(toast).toHaveCount(0);
  await send.tap();
  await expect(toast).toContainText('The phone could not send it. Use “Keep on this phone”.');
  await expect(ready).toContainText('Find Snowflake-FineDetail-NotSliced.3mf in your Downloads folder');

  // Back and forth: the file is still this cookie's.
  await button(page, 'Back').tap();
  await tab(page, 'Style').tap();
  await page.getByTestId('stamp-mode-emboss').tap();
  await toSave(page);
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
  await made(page);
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
  await menu(page, 'Computer layout');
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
    await made(page);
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

type Node = Record<string, unknown> & { kind: string };
/** The set as it is in the design, without what is new for every design: its parts, their settings, their sizes and the drawing. */
const setOf = (page: Page) => page.evaluate(() => {
  const s = (window as unknown as { __charmStudio: { useApp: { getState(): { project: { nodes: Record<string, Node> }; results: Map<string, { bounds?: { min: number[]; max: number[] } }> } } } }).__charmStudio.useApp.getState();
  return Object.entries(s.project.nodes).map(([id, n]) => {
    const { artwork, settings, kind, name, visible } = n as Node & { artwork?: { detail: unknown; silhouette: unknown }; settings: unknown }, b = s.results.get(id)?.bounds;
    return { kind, name, visible, settings, artwork: artwork && { detail: artwork.detail, silhouette: artwork.silhouette }, size: b?.max.map((v, i) => Math.round((v - b.min[i]!) * 100) / 100) };
  }).sort((a, b) => a.kind.localeCompare(b.kind));
});

test('the goat set, changed on the phone, is the set the computer makes with the same choices', async ({ page, browser }) => {
  await page.goto('/');
  await button(page, 'Use a picture').tap();
  await page.getByTestId('phone-picture').setInputFiles(goat);
  await made(page);
  const plain = await setOf(page);
  await tab(page, 'Style').tap();
  await page.getByTestId('stamp-mode-emboss').tap();
  await type(page, 'picture-depth', '2.5');
  await page.getByTestId('stamp-mirror').tap();
  await page.getByText('More', { exact: true }).tap();
  await type(page, 'stamp-backingMm', '5');
  await type(page, 'cutter-heightMm', '16');
  await tab(page, 'Parts').tap();
  await page.getByTestId('phone-handle-size-more').tap();
  await page.getByTestId('phone-with-handle').tap();
  await page.getByTestId('set-with-duolock').tap();
  await made(page);
  const changed = await setOf(page);

  const computer = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false, storageState: { cookies: [], origins: [] } })).newPage();
  await computer.goto('/');
  await computer.getByTestId('welcome-picture').click();
  await computer.getByTestId('import-file').setInputFiles(goat);
  await expect(computer.getByTestId('import-add')).toBeEnabled({ timeout: 90_000 });
  await computer.getByTestId('import-add').click();
  const built = () => computer.waitForFunction(() => { const s = (window as unknown as W).__charmStudio.useApp.getState(); return s.resultsProject === s.project; }, undefined, { timeout: 90_000 });
  await expect.poll(async () => (await setOf(computer)).length, { timeout: 60_000 }).toBe(2);
  await built();
  expect(plain).toEqual(await setOf(computer));
  // The same commands as the panel of the computer, which has its own tests.
  await computer.evaluate(async () => {
    const { commands, docStore } = (window as unknown as { __charmStudio: { commands: typeof import('@charm-studio/document').commands; docStore: import('@charm-studio/document').DocumentStore } }).__charmStudio;
    const nodes = Object.values(docStore.project.nodes), stamp = nodes.find((n) => n.kind === 'stamp')!, cutter = nodes.find((n) => n.kind === 'cutter')!;
    if (stamp.kind !== 'stamp') return;
    commands.setStampSettings(docStore, stamp.id, { mode: 'emboss' });
    commands.setStampSettings(docStore, stamp.id, { detailMm: 2.5 });
    commands.setStampSettings(docStore, stamp.id, { mirror: !stamp.settings.mirror });
    commands.setStampSettings(docStore, stamp.id, { backingMm: 5 });
    commands.setCutterSettings(docStore, cutter.id, { heightMm: 16 });
    commands.setSetParts(docStore, stamp.id, { sizeMm: 16 });
    commands.setSetParts(docStore, stamp.id, { handle: true });
    commands.setSetParts(docStore, stamp.id, { duoLock: true });
  });
  await built();
  expect(changed).toEqual(await setOf(computer));
  expect(changed).not.toEqual(plain);
  await computer.context().close();
});

test('every choice can be taken back, and words and areas are changed with a finger', async ({ page, browserName }) => {
  await page.goto('/');
  await button(page, 'Use a picture').tap();
  await page.getByTestId('phone-picture').setInputFiles(goat);
  await made(page);
  const undo = button(page, 'Undo'), redo = button(page, 'Redo'), first = await setOf(page);
  // Undo goes back to the cookie as it was made, never to an empty design.
  await expect(undo).toBeDisabled();
  await button(page, 'goat, change the name').tap();
  await page.getByLabel('Name of the design').fill('Billy');
  await page.getByLabel('Name of the design').press('Enter');
  await named(page, 'Billy');
  await undo.tap();
  await named(page, 'goat');

  await button(page, /Small/).tap();
  await made(page);
  const small = await setOf(page);
  expect(small).not.toEqual(first);
  await undo.tap();
  await made(page);
  expect(await setOf(page)).toEqual(first);
  await expect(size(page)).toHaveValue('65');
  await expect(undo).toBeDisabled();
  await redo.tap();
  await made(page);
  expect(await setOf(page)).toEqual(small);
  await undo.tap();
  await made(page);

  // Words: on the cookie, moved with a finger, and still there in another size and after the picture was changed.
  await tab(page, 'Words').tap();
  await page.getByTestId('phone-words').fill('Mia');
  await button(page, 'Add').tap();
  const stage = page.getByTestId('phone-words-stage'), word = stage.locator('.phone-word');
  await expect(word).toHaveCount(1);
  const was = (await word.boundingBox())!;
  await page.mouse.move(was.x + was.width / 2, was.y + was.height / 2);
  await page.mouse.down();
  await page.mouse.move(was.x + was.width / 2, was.y + was.height / 2 - 40, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Math.round(was.y - (await word.boundingBox())!.y)).toBeGreaterThan(25);
  await button(page, 'Up 1 mm').tap();
  expect(await unusable(page)).toEqual([]);
  await scan(page);
  await made(page);
  await tab(page, 'Size').tap();
  await button(page, /Large/).tap();
  await made(page);
  await tab(page, 'Picture').tap();
  expect(await unusable(page)).toEqual([]);
  await scan(page);
  await button(page, 'Your picture').tap();
  await expect(page.getByRole('img', { name: 'Your picture' })).toBeVisible();
  const ink = async () => (await design(page)).ink, before = await ink();
  await button(page, 'Take out').tap();
  const canvas = (await page.getByTestId('import-after').boundingBox())!, x = canvas.x + canvas.width / 2, y = canvas.y + canvas.height * 0.3;
  await page.mouse.move(x - 40, y - 25);
  await page.mouse.down();
  for (const [dx, dy] of [[40, -25], [40, 25], [-40, 25], [-40, -20]] as const) await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.mouse.up();
  await expect.poll(ink, { timeout: 60_000 }).toBeLessThan(before - 5);
  await made(page);
  await button(page, 'Last one back').tap();
  await expect.poll(async () => Math.abs((await ink()) - before), { timeout: 60_000 }).toBeLessThan(1);
  await made(page);
  await tab(page, 'Words').tap();
  await expect(word).toHaveCount(1);
  await button(page, 'Remove').tap();
  await expect(word).toHaveCount(0);

  await tab(page, 'Parts').tap();
  await made(page);
  await button(page, 'Only a cutter').tap();
  await made(page);
  await expect(button(page, 'Stamp')).toHaveCount(0);
  await toSave(page);
  await expect(page.getByRole('list', { name: 'In the file' }).getByRole('listitem')).toHaveText(['goat cutter']);
  await button(page, 'Back').tap();
  await menu(page, 'Dark theme');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  if (browserName === 'chromium') await scan(page);
});

test('trying shapes keeps only what was changed in My designs', async ({ page }) => {
  await page.goto('/');
  for (const shape of ['Bunny', 'Pumpkin', 'Snowman']) {
    await chosen(page, shape);
    await made(page);
    if (shape === 'Pumpkin') await button(page, /Large/).tap();
    await made(page);
    if (shape !== 'Snowman') await button(page, 'Back').tap();
  }
  await menu(page, 'My designs');
  await expect(page.getByTestId('phone-designs').getByRole('button')).toHaveText([/^Snowman/, /^Pumpkin/]);
});

test('on the Home Screen: a manifest with icons that load, and the steps in the menu until it is there', async ({ page }) => {
  await page.goto('/');
  const icons = await page.evaluate(async () => {
    const link = (rel: string) => document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`)!.href, said = await (await fetch(link('manifest'))).json() as { display: string; icons: { src: string; sizes: string }[] };
    if (said.display !== 'standalone') throw new Error(said.display);
    return Promise.all([...said.icons, { src: link('apple-touch-icon'), sizes: '180x180' }].map(async ({ src, sizes }) => {
      const i = Object.assign(new Image(), { src });
      await i.decode();
      return `${i.naturalWidth}x${i.naturalHeight}` === sizes;
    }));
  });
  expect(icons).toEqual([true, true, true, true]);
  await menu(page, 'Put on Home Screen');
  const steps = page.getByRole('dialog', { name: 'Put on Home Screen' });
  await expect(steps).toContainText('designs you made in Safari before do not move along by themselves');
  expect(await unusable(page)).toEqual([]);
  await scan(page);
  await button(page, 'Done').tap();
  await expect(steps).toHaveCount(0);
  await expect(page.getByTestId('phone-menu')).toBeFocused();
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  await page.reload();
  await page.getByTestId('phone-menu').tap();
  await expect(page.getByRole('menu')).toContainText('New cookie');
  await expect(page.getByRole('menu')).not.toContainText('Home Screen');
});
