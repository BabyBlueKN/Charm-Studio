/**
 * The computer layout on a phone (phone/small.css): 3D Imagine, Print, the Inventory and Settings with one finger, on the two usual sizes of a phone
 * and on its side. Nothing lies on a button or hangs out of the window, everything is large enough for a finger, and a part can be cut off by tapping it.
 */
import { expect, test, type Page } from '@playwright/test';
import { axe, reach } from './reach';
import { more, toPrint } from './places';
import { spot, toy } from './toy';

test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 1, storageState: { cookies: [], origins: [] } });
test.setTimeout(240_000);

const id = (page: Page, name: string) => page.getByTestId(name);
// 667, 640 and 568 high are what the bars of a browser leave of a phone.
const PHONES = [{ width: 375, height: 812 }, { width: 430, height: 932 }, { width: 375, height: 667 }, { width: 360, height: 640 }, { width: 320, height: 568 }, { width: 390, height: 844 }], SIDE = { width: 812, height: 375 };

/** What is smaller than a finger. The sides of the turning cube are as large as they are seen; the button under it does the same. */
const small = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, input:not([type="hidden"]), select, summary, a[href]')]
  .filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.closest('[inert], .view-cube, .sr-only') && !e.classList.contains('sr-only'))
  .flatMap((e) => {
    // The words of a check box or a switch work as well as its box.
    const line = e.closest('label, .check, .field-input') ?? (e as HTMLInputElement).labels?.[0]?.closest('.print-row, .set-row, .field') ?? e, { x, y, width, height } = line.getBoundingClientRect();
    // A switch also takes a finger a little beside it.
    const round = () => [-21, 21].every((d) => document.elementFromPoint(x + width / 2, y + height / 2 + d) === e && document.elementFromPoint(x + width / 2 + d, y + height / 2) === e);
    return width > 2 && (width < 43.5 || height < 43.5) && !(e.matches('.set-switch') && (y < 20 || y > innerHeight - 60 || round())) ? [`${e.dataset['testid'] ?? ''} "${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 30)}" ${Math.round(width)} x ${Math.round(height)}`] : [];
  }));
/** Everything has to fit also where the letters of a device are wide, on whatever computer this runs. */
const wide = (page: Page) => page.addStyleTag({ content: "* { font-family: 'DejaVu Sans', Verdana, sans-serif !important; }" });
async function good(page: Page, where: string) {
  await page.waitForTimeout(400);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${where.replaceAll(' ', '-')}-${page.viewportSize()!.width}.png` });
  expect.soft((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), where).toEqual([]);
  expect.soft(await small(page), where).toEqual([]);
}
/** From the phone page, through its menu. */
async function start(page: Page, theme: 'light' | 'dark' = 'light', joined = false) {
  await page.addInitScript((w) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify(w)); }, { theme, joined });
  await page.goto('/');
  await id(page, 'phone-menu').tap();
  await page.getByRole('menu').getByText('Computer layout', { exact: true }).tap();
  await id(page, 'tab-editor').tap();
  await expect(id(page, 'tab-editor')).toHaveAttribute('aria-selected', 'true');
  if (joined) {
    // One tab for everything begins with the question what it will be, under the steps of a cookie.
    const upright = page.viewportSize()!;
    await good(page, 'start joined');
    await page.setViewportSize(SIDE);
    await good(page, 'start joined');
    await page.setViewportSize(upright);
    await id(page, 'kind-editor').tap();
  }
  await expect(id(page, 'welcome-open')).toBeVisible();
}
async function open(page: Page) {
  await id(page, 'tile-split').tap();
  await id(page, 'model-input').setInputFiles({ name: 'Toy.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(await toy(3)) });
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0);
}

for (const [k, size] of PHONES.entries()) {
  test(`every tab and page fits a phone of ${size.width} x ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    // One printer at home, so all tabs are there. No printer is asked. The last phone has one tab for all work.
    const joined = size.width === 390;
    await page.context().route('**/__charm_status', (r) => r.fulfill({ json: { printers: true } }));
    await page.context().route('**/__charm_printers', (r) => r.fulfill({ json: { printers: [{ id: 'p1', name: 'Workshop', model: 'A1', link: 'on', status: { phase: 'idle', percent: null, minutesLeft: null, layer: null, layers: null, job: '', fault: false }, rolls: [] }] } }));
    await start(page, k % 2 ? 'dark' : 'light', joined);
    if (size.width === 320) await wide(page);
    await good(page, 'start 3d');
    // It says where a file goes, and nothing of a computer that is not there.
    await expect(page.locator('.center')).toContainText('It stays on this phone.');
    await expect(page.locator('.center')).not.toContainText(/this computer|drop it/);
    await id(page, 'generate-open').first().tap();
    await expect(id(page, 'generate-start')).toBeVisible();
    await good(page, 'from pictures');
    await page.keyboard.press('Escape');
    await expect(id(page, 'generate-start')).toHaveCount(0);
    for (const tab of [...(joined ? [] : ['cookie']), 'inventory', 'printers']) {
      await id(page, `tab-${tab}`).tap();
      await expect(id(page, `tab-${tab}`)).toHaveAttribute('aria-selected', 'true');
      await good(page, `start ${tab}`);
      if (tab !== 'cookie') continue;
      await toPrint(page);
      await good(page, 'start print');
    }
    expect(await axe(page)).toEqual([]);
    await more(page, 'open-settings');
    await good(page, 'settings');
    await page.getByRole('button', { name: 'Done', exact: true }).tap();
    await more(page, 'help');
    // No mouse and no keys here.
    await expect(id(page, 'shortcuts-panel')).toContainText('One finger');
    await expect(page.getByText('With the mouse')).toBeHidden();
    await good(page, 'help');
    await page.getByRole('button', { name: 'Close', exact: true }).tap();
    // A shape: what is chosen is below the view, not over it.
    await id(page, 'tab-editor').tap();
    await id(page, 'start-box').tap();
    await expect(id(page, 'part-name')).toBeVisible({ timeout: 60_000 });
    await good(page, 'a box');
    const [view, props] = [(await page.locator('.viewport').boundingBox())!, (await id(page, 'parts-window').boundingBox())!];
    expect(props.y).toBeGreaterThanOrEqual(view.y + view.height - 1);
    expect(props.width).toBeCloseTo(size.width, 0);
    // The way back covers nothing, and leads to the phone page.
    await page.getByRole('button', { name: 'Cookie in 3 steps' }).tap();
    await expect(id(page, 'phone')).toBeVisible();
  });
}

test('a 3D file is opened, an arm is cut off by tapping it, and Print has it, on a phone', async ({ page }) => {
  await page.setViewportSize(PHONES[0]!);
  await start(page);
  await open(page);
  for (const tile of ['prepare', 'paint', 'join', 'print', 'split']) { await id(page, `tile-${tile}`).tap(); await good(page, `tile ${tile}`); }
  // The model has the whole width.
  expect((await id(page, 'parts-view').boundingBox())!.width).toBeCloseTo(375, 0);
  await expect(id(page, 'tool-click')).toBeEnabled({ timeout: 60_000 });
  await id(page, 'tool-click').tap();
  const arm = await spot(page, 0.71, 0.465);
  await page.touchscreen.tap(arm.x, arm.y);
  await expect(id(page, 'tool-go')).toBeEnabled({ timeout: 60_000 });
  await good(page, 'cut chosen');
  await id(page, 'tool-go').tap();
  await expect(page.getByRole('button', { name: 'Cut it off' })).toBeEnabled({ timeout: 60_000 });
  await good(page, 'cut checked');
  await id(page, 'tool-go').tap();
  await id(page, 'tool-finish').tap({ timeout: 90_000 });
  await expect(id(page, 'model-part')).toHaveCount(2);
  await good(page, 'cut done');
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  const save = id(page, 'print-save');
  await expect(save).toBeEnabled({ timeout: 90_000 });
  expect((await page.locator('.print-stage').boundingBox())!.width).toBeCloseTo(375, 0);
  // One page to scroll; the button to save is always there.
  await expect(save).toBeInViewport({ ratio: 1 });
  await id(page, 'print-tab').evaluate((e) => { e.scrollTop = e.scrollHeight; });
  await expect(save).toBeInViewport({ ratio: 1 });
  await good(page, 'print');
  const file = page.waitForEvent('download', { timeout: 120_000 });
  await save.tap();
  expect((await file).suggestedFilename()).toMatch(/\.3mf$/);
});

test('a cookie of the phone page is in the middle of the view in the tabs', async ({ page }) => {
  await page.setViewportSize(PHONES[0]!);
  await page.goto('/');
  await page.getByRole('button', { name: 'Bunny', exact: true }).tap();
  await expect(id(page, 'phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
  for (const back of [false, true]) {
    if (back) { await page.getByRole('button', { name: 'Cookie in 3 steps' }).tap(); await expect(id(page, 'phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 }); }
    await id(page, 'phone-menu').tap();
    await page.getByRole('menu').getByText('Computer layout', { exact: true }).tap();
    await expect(page.locator('.on-phone .viewport canvas').first()).toBeVisible();
    // Where the corners of all parts are, as shares of the view.
    const seen = () => page.evaluate(async () => {
      const { viewportRef, useApp } = await import('/src/state/app.ts' as string), v = viewportRef.current, box = v?.renderer.domElement.getBoundingClientRect(), { project, results } = useApp.getState();
      const at = project.rootIds.flatMap((n: string) => { const b = results.get(n)?.bounds; return b ? [0, 1, 2, 3, 4, 5, 6, 7].map((i) => v.screenPoint([i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]])) : []; });
      const x = at.map((p: number[]) => p[0]! / box.width), y = at.map((p: number[]) => p[1]! / box.height);
      return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) };
    });
    await expect.poll(async () => { const b = await seen(); return b.left > 0 && b.right < 1 && b.top > 0 && b.bottom < 1 && Math.abs((b.left + b.right) / 2 - 0.5) < 0.12; }, { timeout: 60_000 }).toBe(true);
    await good(page, `cookie in tabs${back ? ' again' : ''}`);
  }
  // The stamp is chosen: its settings are below the view, or beside it on its side, and what floats over the view lies on nothing else.
  await page.evaluate(async () => {
    const { useApp } = await import('/src/state/app.ts' as string), { project } = useApp.getState();
    useApp.setState({ selection: [Object.values(project.nodes as Record<string, { id: string; kind: string }>).find((n) => n.kind === 'stamp')!.id] });
  });
  await expect(page.locator('.picture-bar')).toBeVisible();
  await wide(page);
  for (const size of [...PHONES, { width: 667, height: 375 }]) {
    await page.setViewportSize(size);
    await good(page, `stamp chosen ${size.width}x${size.height}`);
    const [view, props] = [(await page.locator('.viewport').boundingBox())!, (await page.locator('.props-window').boundingBox())!];
    if (size.width < size.height) { expect(props.y).toBeGreaterThanOrEqual(view.y + view.height - 1); expect(props.width).toBeCloseTo(size.width, 0); }
    else expect(props.x).toBeGreaterThanOrEqual(view.x + view.width - 1);
    expect(await page.evaluate(() => {
      const all = [...document.querySelectorAll('.picture-bar button, .chat-bubble, .cube-home, .view-cube, .plate-bar button, .parts-tile')].filter((e) => e.checkVisibility()).map((e) => ({ name: (e.textContent || e.className).trim(), r: e.getBoundingClientRect() }));
      return all.flatMap((a, i) => all.slice(i + 1).filter((b) => Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 1).map((b) => `${a.name} / ${b.name}`));
    }), `${size.width} x ${size.height}`).toEqual([]);
  }
});

test('on its side the model and its tools are beside each other', async ({ page }) => {
  await page.setViewportSize(SIDE);
  await start(page);
  await good(page, 'side start');
  await open(page);
  for (const letters of ['', ' wide']) {
    if (letters) await wide(page);
    for (const tile of ['split', 'paint', 'print', 'edit']) { await id(page, `tile-${tile}`).tap(); await good(page, `side ${tile}${letters}`); }
  }
  await id(page, 'tile-split').tap();
  const [view, tools] = [(await id(page, 'parts-view').boundingBox())!, (await page.locator('.model-side:not(.parts-side)').boundingBox())!];
  expect(tools.x).toBeGreaterThanOrEqual(view.x + view.width - 1);
  expect(view.height).toBeGreaterThan(220);
});

test.describe('a computer', () => {
  test.use({ hasTouch: false, isMobile: false, viewport: { width: 1024, height: 768 } });
  test('has none of it', async ({ page }) => {
    await page.goto('/');
    await expect(id(page, 'tab-editor')).toBeVisible();
    await expect(page.locator('.on-phone')).toHaveCount(0);
    await expect(page.locator('.app-tab .lucide').first()).toBeHidden();
    expect((await page.locator('.app-tabs').boundingBox())!.y).toBeLessThan(10);
  });
});
