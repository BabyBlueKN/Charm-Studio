/**
 * Fingers, not a mouse: several at once, one the phone takes away in the middle, and a page the phone throws away.
 * Real touches, sent by the browser itself. SHOTS=<folder> saves pictures.
 */
import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { scan, unusable } from './phoneUse';

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, storageState: { cookies: [], origins: [] } };
test.use(PHONE);
test.setTimeout(120_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

const id = (page: Page, name: string) => page.getByTestId(name);
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/fingers-${name}.png` }); };
type Dot = readonly [number, number];
type Studio = {
  docStore: { project: { name: string; rootIds: string[]; nodes: Record<string, { artwork?: { design?: { entities: unknown[] } } }> } };
  commands: { addCookieSet(store: unknown, options: unknown): { stampId: string } };
  actions: { renameProject(name: string): void; setSelection(ids: string[]): void; fitAll(): void };
  kernel: { whenIdle(): Promise<unknown> };
  useApp: { getState(): { selection: string[]; project: unknown; resultsProject: unknown } };
  viewport: { camera: { quaternion: { toArray(): number[] } } };
};
type W = { __charmStudio: Studio };

/** Fingers by their number. `up` with one of them lifts only that one, `up()` all of them. */
async function hand(page: Page) {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel') => async (at: Record<number, Dot> = {}) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: Object.entries(at).map(([n, [x, y]]) => ({ id: Number(n), x, y })) });
    await page.waitForTimeout(30);
  };
  return { down: send('touchStart'), move: send('touchMove'), up: send('touchEnd'), taken: send('touchCancel') };
}
const add = ([x, y]: Dot, dx: number, dy: number): Dot => [x + dx, y + dy];

/** The layout of a computer, as someone on a phone or a tablet can ask for it. */
const computer = (page: Page, full = true) => page.addInitScript((all) => {
  localStorage.setItem('charm-studio:computer-layout', 'yes');
  if (all) localStorage.setItem('charm-studio:mode', 'full');
}, full);
const ready = (page: Page) => expect(id(page, 'kernel-status')).toHaveClass(/kernel-ready/, { timeout: 90_000 });
const idle = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());

async function bunny(page: Page) {
  await page.goto('/');
  await id(page, 'phone-shapes').getByRole('button', { name: 'Bunny', exact: true }).tap();
  await expect(id(page, 'phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
  await idle(page);
}

/**
 * A phone goes to another app, and throws the page away there: the page only hears that it is hidden. What a closing page is told
 * (`pagehide`, `beforeunload`) is kept from it, so nothing it does then can help.
 */
const untold = (page: Page) => page.addInitScript(() => {
  for (const what of ['pagehide', 'beforeunload']) window.addEventListener(what, (e) => e.stopImmediatePropagation(), { capture: true });
});
const hide = (page: Page) => page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
});

for (const layout of ['phone', 'computer'] as const) test(`the last change is there when the phone threw the page away right after it (${layout} layout)`, async ({ page }) => {
  await untold(page);
  await bunny(page);
  if (layout === 'computer') {
    await page.evaluate(() => localStorage.setItem('charm-studio:computer-layout', 'yes'));
    await page.reload();
    await ready(page);
  }
  // The design of before is stored, so only the change is at stake.
  await page.waitForTimeout(2500);
  await page.evaluate(() => (window as unknown as W).__charmStudio.actions.renameProject('Changed at the last moment'));
  await page.waitForTimeout(200);
  await hide(page);
  await page.reload();
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__charmStudio?.docStore.project.name), { timeout: 60_000 }).toBe('Changed at the last moment');
  // It is one design, not one more.
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => /last/.test(k) && /Changed at the last/.test(localStorage.getItem(k)!)).length), { timeout: 20_000 }).toBe(0);
});

test('words that are still being typed are there when the page was thrown away right after it, before and while they are drawn', async ({ page }) => {
  await untold(page);
  await computer(page, false);
  await page.goto('/');
  await id(page, 'welcome-name').tap();
  await id(page, 'text-content').fill('Emma');
  await id(page, 'text-apply').tap();
  await ready(page);
  await idle(page);
  const words = () => page.evaluate(() => Object.values((window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { artwork?: { text?: { content: string } | null } }> } } } }).__charmStudio?.docStore.project.nodes ?? {}).flatMap((n) => n.artwork?.text?.content ?? []));
  await expect.poll(words).toEqual(['Emma']);
  for (const [text, wait] of [['Mia', 0], ['Bánh quy', 900]] as const) {
    await expect(id(page, 'words-content')).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(2500);
    await page.evaluate(async () => {
      const path = '/src/text/fonts.ts', { fonts } = (await import(/* @vite-ignore */ path)) as { fonts(): { outlines(...a: unknown[]): Promise<unknown> } };
      const f = fonts(), real = f.outlines.bind(f);
      f.outlines = async (...of) => { await new Promise((ok) => setTimeout(ok, 4000)); return real(...of); };
    });
    await id(page, 'words-content').fill(text);
    await page.waitForTimeout(wait);
    await hide(page);
    await page.reload();
    await expect.poll(words, { timeout: 60_000 }).toEqual([text]);
    await ready(page);
    // Nothing is chosen after a reload.
    await page.evaluate(() => { const { docStore: { project: p }, actions } = (window as unknown as W).__charmStudio; actions.setSelection([Object.keys(p.nodes).find((k) => (p.nodes[k]!.artwork as { text?: unknown } | undefined)?.text)!]); });
  }
});

test('a second finger does not move the words that the first one holds', async ({ page }) => {
  await bunny(page);
  await page.getByRole('tab', { name: 'Words', exact: true }).tap();
  await id(page, 'phone-words').fill('Mia');
  await button(page, 'Add').tap();
  const word = page.locator('.phone-word'), at = async () => { const b = (await word.boundingBox())!; return [Math.round(b.x), Math.round(b.y)]; };
  await expect(word).toHaveCount(1);
  await word.scrollIntoViewIfNeeded();
  // The cookie has found its size on the page.
  await idle(page);
  let last = '';
  await expect.poll(async () => { const now = String(await at()), same = now === last; last = now; return same; }, { intervals: [500] }).toBe(true);
  const b = (await word.boundingBox())!, stage = (await id(page, 'phone-words-stage').boundingBox())!, was = await at(), h = await hand(page);
  const on: Dot = [b.x + b.width / 2, b.y + b.height / 2], beside: Dot = [stage.x + stage.width - 25, stage.y + 25];
  await h.down({ 0: on });
  await h.down({ 0: on, 1: beside });
  await h.move({ 0: on, 1: add(beside, -10, 10) });
  expect(await at(), 'while the second finger moves').toEqual(was);
  await h.up({ 1: add(beside, -10, 10) });
  expect(await at(), 'when it is lifted').toEqual(was);
  // The first one still has the word.
  for (const d of [10, 25, 40]) await h.move({ 0: add(on, 0, -d) });
  await shot(page, 'word-held-390');
  await h.up();
  await expect.poll(async () => was[1]! - (await at())[1]!).toBeGreaterThan(30);
});

test('Back gives up a new cookie that is not made yet, and the design of before is there', async ({ page }) => {
  await bunny(page);
  const name = () => page.evaluate(() => (window as unknown as W).__charmStudio.docStore.project.name), was = await name();
  await button(page, 'Back').tap();
  const goOn = button(page, /^Go on with/);
  await expect(goOn).toBeVisible();
  // A picture that takes its time: every file is read three seconds late.
  await page.evaluate(() => {
    for (const how of ['text', 'arrayBuffer'] as const) {
      const real = Blob.prototype[how] as () => Promise<unknown>;
      Object.assign(Blob.prototype, { async [how](this: Blob) { await new Promise((r) => setTimeout(r, 3000)); return real.call(this); } });
    }
  });
  await button(page, 'Use a picture').tap();
  const drawing = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path d="M4 4H36V36H4ZM12 12V28H28V12Z" fill-rule="evenodd"/></svg>');
  await id(page, 'phone-picture').setInputFiles({ name: 'square.svg', mimeType: 'image/svg+xml', buffer: drawing });
  await expect(id(page, 'phone')).toHaveAttribute('data-step', 'make');
  await button(page, 'Back').tap();
  await button(page, 'Pick a shape').tap();
  await expect(goOn).toBeVisible();
  await page.waitForTimeout(9000);
  expect(await name()).toBe(was);
  await expect(id(page, 'phone')).toHaveAttribute('data-step', 'cookie');
  // One that cannot be made does not stand in the way either.
  await button(page, 'Use a picture').tap();
  await id(page, 'phone-picture').setInputFiles({ name: 'broken.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"') });
  await expect(id(page, 'phone-error')).toBeVisible({ timeout: 30_000 });
  await button(page, 'Back').tap();
  await button(page, 'Pick a shape').tap();
  await expect(goOn).toBeVisible();
  await shot(page, 'back-390');
  expect(await unusable(page)).toEqual([]);
  await goOn.tap();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(was);
});

test.describe('the 3D view', () => {
  test.use({ viewport: { width: 1180, height: 820 } });
  const chosen = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.useApp.getState().selection.length);
  const turn = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.viewport.camera.quaternion.toArray());
  async function cube(page: Page): Promise<{ empty: Dot; middle: Dot }> {
    await computer(page, false);
    await page.goto('/');
    await ready(page);
    await id(page, 'tab-editor').tap();
    await id(page, 'start-box').tap();
    await idle(page);
    await page.evaluate(() => { const s = (window as unknown as W).__charmStudio; s.actions.fitAll(); s.actions.setSelection([...s.docStore.project.rootIds]); });
    await expect.poll(() => chosen(page)).toBe(1);
    const b = (await page.locator('.viewport canvas').first().boundingBox())!;
    return { empty: [b.x + b.width * 0.2, b.y + b.height * 0.8], middle: [b.x + b.width / 2, b.y + b.height / 2] };
  }
  const box = (page: Page) => page.locator('.viewport-marquee');

  test('one finger turns the view and leaves what is chosen alone; a tap still chooses', async ({ page }) => {
    const { empty } = await cube(page), h = await hand(page), was = await turn(page);
    await h.down({ 0: empty });
    for (const d of [10, 25, 40, 60]) await h.move({ 0: add(empty, d, 0) });
    await expect(box(page)).toHaveCount(0);
    await h.up();
    expect(await turn(page)).not.toEqual(was);
    expect(await chosen(page)).toBe(1);
    // Two fingers slide and zoom, and choose nothing either.
    await h.down({ 0: empty });
    await h.down({ 0: empty, 1: add(empty, 60, -60) });
    await h.move({ 0: add(empty, -30, 30), 1: add(empty, 90, -90) });
    await h.up({ 1: add(empty, 90, -90) });
    await h.move({ 0: add(empty, 20, 30) });
    await h.up();
    expect(await chosen(page)).toBe(1);
    await expect(box(page)).toHaveCount(0);
    await page.waitForTimeout(400);
    await page.touchscreen.tap(...empty);
    await expect.poll(() => chosen(page)).toBe(0);
  });

  test('a drag that is broken off leaves no rectangle, and the next tap chooses as usual', async ({ page }) => {
    const { empty } = await cube(page), h = await hand(page);
    await h.down({ 0: empty });
    for (const d of [10, 20, 30]) await h.move({ 0: add(empty, d, d) });
    await h.taken();
    await expect(box(page)).toHaveCount(0);
    expect(await chosen(page)).toBe(1);
    // The mouse still draws one, and loses it when the system takes the pointer away.
    await page.mouse.move(...empty);
    await page.mouse.down();
    await page.mouse.move(...add(empty, 40, 40), { steps: 4 });
    await expect(box(page)).toHaveCount(1);
    await page.locator('.viewport canvas').first().dispatchEvent('pointercancel', { pointerId: 1, pointerType: 'mouse', bubbles: true });
    await expect(box(page)).toHaveCount(0);
    await page.mouse.up();
    expect(await chosen(page)).toBe(1);
    await page.touchscreen.tap(...empty);
    await expect.poll(() => chosen(page)).toBe(0);
  });
});

/** A ring, a block, a bar and a dot in a round cookie, as pieces in the picture view. */
async function picture(page: Page, designs = 1) {
  await page.goto('/');
  await ready(page);
  for (let n = 0; n < designs; n++) await page.evaluate(async () => {
    const at = '/src/state/tabs.ts';
    ((await import(at)) as { roomForDesign(): void }).roomForDesign();
    const cs = (window as unknown as W).__charmStudio;
    const round = (cx: number, cy: number, r: number, n = 48) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((2 * Math.PI * i) / n), cy + r * Math.sin((2 * Math.PI * i) / n)]);
    const block = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const detail = [round(-12, 10, 7), block(4, 4, 16, 14), block(-18, -16, 18, -13), round(10, -4, 3)].map((outer) => ({ outer, holes: [] }));
    cs.commands.addCookieSet(cs.docStore, { name: 'Probe', mode: 'deboss', cutter: true, handle: true, artwork: { detail, silhouette: [{ outer: round(0, 0, 30, 96), holes: [] }], source: null } });
    await cs.kernel.whenIdle();
  });
}
const flatView = (page: Page) => page.evaluate(async () => { const at = '/src/state/workspace.ts'; ((await import(at)) as { setPrefs(p: { view: '2d' }): void }).setPrefs({ view: '2d' }); });
const art = (page: Page) => id(page, 'artwork-canvas');
async function shown(page: Page) {
  await expect(art(page)).toHaveAttribute('data-view', /\d/);
  const [cx, cy, s] = (await art(page).getAttribute('data-view'))!.split(' ').map(Number) as [number, number, number], b = (await art(page).boundingBox())!;
  const mid: Dot = [b.x + b.width / 2, b.y + b.height / 2];
  return { s, px: ([x, y]: Dot): Dot => [mid[0] + (x - cx) * s, mid[1] - (y - cy) * s], mm: ([x, y]: Dot): Dot => [cx + (x - mid[0]) / s, cy - (y - mid[1]) / s] };
}
/** The pieces as they are in the design: nothing may be changed by looking. */
const pieces = (page: Page) => page.evaluate(() => JSON.stringify(Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).map((n) => n.artwork?.design?.entities)));

test.describe('the picture', () => {
  test.use({ viewport: { width: 1180, height: 820 } });
  test('two fingers move it and zoom it, whatever tool is on, and change nothing', async ({ page }) => {
    await computer(page);
    await picture(page);
    await flatView(page);
    await id(page, 'artwork-make-pieces').tap();
    await expect(id(page, 'artwork-piece-3')).toBeVisible();
    const h = await hand(page), was = await pieces(page);
    for (const tool of ['select', 'erase', 'push', 'cut', 'points'] as const) {
      await id(page, 'artwork-fit').tap();
      await id(page, `artwork-tool-${tool}`).tap();
      // The first finger lands on the block, where a tool would take hold of it. The points tool has the block open, so it is its edge.
      if (tool === 'points') { const v = await shown(page); await page.touchscreen.tap(...v.px([10, 9])); }
      const chosen = await page.locator('.art-piece.on').count(), v = await shown(page), a = v.px(tool === 'points' ? [8, 14] : [10, 9]), b = add(a, 80, 0);
      await h.down({ 0: a });
      await h.move({ 0: add(a, 0, 2) });
      await h.down({ 0: a, 1: b });
      const held = v.mm(add(a, 40, 0));
      // Apart to twice as far, and 50 px down.
      for (const k of [0.5, 1]) await h.move({ 0: add(a, -40 * k, 50 * k), 1: add(b, 40 * k, 50 * k) });
      const now = await shown(page), at = now.mm(add(a, 40, 50));
      expect(now.s / v.s, `${tool}: zoomed`).toBeCloseTo(2, 1);
      expect(Math.hypot(at[0] - held[0], at[1] - held[1]), `${tool}: the picture stays under the fingers`).toBeLessThan(0.3);
      // The finger that is left does nothing until it is lifted as well.
      await h.up({ 1: add(b, 40, 50) });
      await h.move({ 0: add(a, 30, 90) });
      await h.up();
      expect((await shown(page)).s, tool).toBeCloseTo(now.s, 5);
      expect(await pieces(page), `${tool}: nothing changed`).toBe(was);
      expect(await page.locator('.art-piece.on').count(), `${tool}: what was chosen`).toBe(chosen);
    }
    // One finger works as before: a tap on an edge adds a point, and a piece is dragged.
    await id(page, 'artwork-fit').tap();
    const v = await shown(page);
    await page.touchscreen.tap(...v.px([8, 14]));
    await expect.poll(() => pieces(page)).not.toBe(was);
    const more = await pieces(page);
    await id(page, 'artwork-tool-select').tap();
    const dot = v.px([10, -4]);
    await h.down({ 0: dot });
    for (const d of [10, 25, 40]) await h.move({ 0: add(dot, -d, 0) });
    await h.up();
    await expect.poll(() => pieces(page)).not.toBe(more);
  });
});

test('at 390 px the picture keeps its button to show all of it', async ({ page }) => {
  await computer(page, false);
  await picture(page);
  await flatView(page);
  const fit = id(page, 'artwork-fit');
  await expect(art(page)).toBeVisible();
  await shot(page, 'picture-390');
  await expect(fit).toBeVisible();
  const { x, width, height } = (await fit.boundingBox())!;
  expect(Math.min(width, height)).toBeGreaterThanOrEqual(24);
  expect(x + width).toBeLessThanOrEqual(390);
  await expect(fit).toHaveAccessibleName('Show all');
  const v = await shown(page), h = await hand(page), a = v.px([0, 0]);
  await h.down({ 0: a });
  await h.down({ 0: a, 1: add(a, 60, 0) });
  await h.move({ 0: add(a, -40, 60), 1: add(a, 100, 60) });
  await h.up();
  expect((await shown(page)).s).toBeGreaterThan(v.s * 1.5);
  await fit.tap();
  await expect.poll(async () => Math.abs((await shown(page)).s - v.s)).toBeLessThan(0.01);
  await scan(page);
});

test('with three designs open, a tap opens the menu of the one in front, and closes the others', async ({ page }) => {
  await computer(page, false);
  await picture(page, 3);
  const tabs = id(page, 'doc-tab');
  await expect(tabs).toHaveCount(3);
  const more = id(page, 'doc-more');
  await expect(more).toHaveCount(1);
  await more.scrollIntoViewIfNeeded();
  await more.tap();
  const others = id(page, 'doc-menu-others');
  await expect(others).toBeVisible();
  await expect.poll(async () => { const b = (await others.boundingBox())!; return b.x + b.width; }).toBeLessThanOrEqual(390);
  await shot(page, 'tab-menu-390');
  await scan(page);
  await others.tap();
  await expect(tabs).toHaveCount(1);
});
