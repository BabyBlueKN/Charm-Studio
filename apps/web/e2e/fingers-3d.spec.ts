/**
 * The 3D Splitter and Print with fingers, in the layout of a computer, on a phone and on a small tablet: what one finger does, two fingers
 * at the same time, and what must stay as it was then. Real touches. SHOTS=<folder> saves pictures.
 */
import { expect, test, type Page } from '@playwright/test';
import { split } from './balls';
import { add, hand, type Dot } from './hand';
import { toPrint } from './places';
import { axe, reach, settle } from './reach';
import { side } from './side';
import { openToy } from './toy';

test.use({ deviceScaleFactor: 2, hasTouch: true, isMobile: true, storageState: { cookies: [], origins: [] } });
test.setTimeout(240_000);
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('charm-studio:computer-layout', 'yes'));
});
test.afterEach(() => { expect(errors, 'page errors').toEqual([]); });

const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOTS}/fingers-3d-${name}.png` }); } };
type Hook = { dots(): { points: number[][] }; dotsShown(): { dots: ([number, number] | null)[] } | null; lookingFrom(): { way: number[]; mm: number } };
const hook = <T,>(page: Page, name: keyof Hook) => page.evaluate((n) => (window as unknown as { __charmStudio: { splitter: Record<string, () => unknown> } }).__charmStudio.splitter[n]!(), name) as Promise<T>;
const points = async (page: Page) => (await hook<ReturnType<Hook['dots']>>(page, 'dots')).points.map((p) => p.map((v) => v.toFixed(3)).join());
const seen = async (page: Page) => { const { way, mm } = await hook<ReturnType<Hook['lookingFrom']>>(page, 'lookingFrom'); return { way: way.map((v) => v.toFixed(3)).join(), mm: Math.round(mm) }; };
/** A block so wide, mm. */
const block = (mm: number) => `${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${i & 1 ? mm : 0} ${i & 2 ? mm : 0} ${i & 4 ? 8 : 0}`).join('\n')}\n${[[1, 3, 4, 2], [5, 6, 8, 7], [1, 2, 6, 5], [3, 7, 8, 4], [1, 5, 7, 3], [2, 4, 8, 6]].map((f) => `f ${f.join(' ')}`).join('\n')}\n`;

for (const [width, height] of [[390, 844], [820, 1180]] as const) test.describe(`${width} px wide`, () => {
  test.use({ viewport: { width, height } });

  test('Draw around it: taps put dots, two fingers turn and zoom and leave them, one finger moves a dot, and Undo takes it back', async ({ page }) => {
    await openToy(page, 3);
    // On a phone the tools are in the tile alone, not over the figure.
    await side(page, 'cut');
    await id(page, 'tool-draw').tap();
    await id(page, 'cube-front').tap();
    await page.waitForTimeout(700);
    await shot(page, `begin-${width}`);
    const h = await hand(page), box = (await id(page, 'parts-view').boundingBox())!, mid: Dot = [box.x + box.width / 2, box.y + box.height / 2], unit = Math.min(box.width, box.height) / 100;
    const tap = async (at: Dot) => { await h.down({ 1: at }); await h.up(); await page.waitForTimeout(250); };
    const shown = async (i: number): Promise<Dot> => { const at = (await hook<ReturnType<Hook['dotsShown']>>(page, 'dotsShown'))!.dots[i]!; return [box.x + at[0], box.y + at[1]]; };
    await tap(add(mid, -6 * unit, 2 * unit));
    await expect.poll(() => points(page)).toHaveLength(1);
    await tap(add(mid, 6 * unit, 2 * unit));
    await expect.poll(() => points(page)).toHaveLength(2);
    await tap(add(mid, 6 * unit, 16 * unit));
    await expect.poll(() => points(page)).toHaveLength(3);
    await shot(page, `dots-${width}`);
    const before = await points(page);

    // Two fingers: one rests, the other moves. The view comes nearer, and where the resting one lifts no dot is put.
    const near = (await seen(page)).mm, rest = add(mid, -3 * unit, 8 * unit), away = add(mid, 22 * unit, 8 * unit);
    await h.down({ 1: away });
    await h.down({ 1: away, 2: rest });
    for (let k = 1; k <= 6; k++) await h.move({ 1: add(away, 4 * k, 0), 2: rest });
    await h.up({ 2: rest });
    await h.up();
    await page.waitForTimeout(300);
    expect((await seen(page)).mm, 'two fingers zoom').toBeLessThan(near);
    expect(await points(page), 'a finger that rests').toEqual(before);

    // The first finger lands on a dot: still two fingers for the view.
    const nearer = (await seen(page)).mm, dot = await shown(1), other = add(dot, -30 * unit, 0);
    await h.down({ 1: dot });
    await h.down({ 1: dot, 2: other });
    for (let k = 1; k <= 6; k++) await h.move({ 1: add(dot, 5 * k, 0), 2: add(other, -5 * k, 0) });
    await h.up();
    await page.waitForTimeout(400);
    expect(await points(page), 'a dot under the first of two fingers').toEqual(before);
    expect((await seen(page)).mm, 'zoom from a dot').toBeLessThan(nearer);

    // Also when that finger has moved the dot already: it goes back, and that is no step (the two at the end find their dots).
    const held = await shown(1), second = add(held, -30 * unit, 0);
    await h.down({ 1: held });
    for (let k = 1; k <= 4; k++) { await h.move({ 1: add(held, -4 * k, 3 * k) }); await page.waitForTimeout(60); }
    await expect.poll(() => points(page), 'the dot goes along').not.toEqual(before);
    const there = add(held, -16, 12);
    await h.down({ 1: there, 2: second });
    for (let k = 1; k <= 6; k++) await h.move({ 1: add(there, 5 * k, 0), 2: add(second, -5 * k, 0) });
    await h.up();
    await expect.poll(() => points(page), 'a dot that was on its way').toEqual(before);
    await page.waitForTimeout(400);
    expect(await points(page)).toEqual(before);

    // One finger beside the figure turns the view, there and back again: no dot.
    const free: Dot = [box.x + box.width / 2, box.y + box.height * 0.5];
    await h.down({ 1: free });
    for (const k of [1, 2, 3, 4, 3, 2, 1, 0]) await h.move({ 1: add(free, 12 * k, 0) });
    await h.up();
    await page.waitForTimeout(300);
    expect(await points(page), 'a finger that comes back to where it was').toEqual(before);

    // One finger moves one dot, and Undo puts it back.
    const from = await shown(2);
    await h.down({ 1: from });
    for (let k = 1; k <= 5; k++) { await h.move({ 1: add(from, -4 * k, 0) }); await page.waitForTimeout(60); }
    await h.up();
    await expect.poll(async () => (await points(page))[2]).not.toBe(before[2]);
    const after = await points(page);
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
    await shot(page, `moved-${width}`);
    await id(page, 'tool-undo').tap();
    await expect.poll(() => points(page)).toEqual(before);
    await id(page, 'tool-undo').tap();
    await expect.poll(() => points(page)).toHaveLength(2);
  });

  test('Draw a line: a second finger gives the line up and turns the view; one finger draws again after it', async ({ page }) => {
    await openToy(page, 3);
    await side(page, 'cut', 'model-cut');
    await id(page, 'model-cut-draw').tap();
    const h = await hand(page), box = (await id(page, 'parts-view').boundingBox())!, a: Dot = [box.x + box.width * 0.25, box.y + box.height * 0.62], b = add(a, box.width * 0.4, 0), was = await seen(page);
    await h.down({ 1: a });
    await h.move({ 1: add(a, 20, 0) });
    await h.down({ 1: add(a, 20, 0), 2: b });
    for (let k = 1; k <= 6; k++) await h.move({ 1: add(a, 20 - 3 * k, 0), 2: add(b, 6 * k, 0) });
    await expect(page.locator('.parts-line')).toHaveCount(0);
    await h.up();
    await page.waitForTimeout(400);
    await expect(page.locator('.parts-line')).toHaveCount(0);
    expect(await seen(page), 'the view').not.toEqual(was);
    await expect(id(page, 'model-cut-go')).toHaveCount(0);
    await h.down({ 1: a });
    for (let k = 1; k <= 6; k++) await h.move({ 1: add(a, (box.width * 0.5 * k) / 6, 0) });
    await expect(page.locator('.parts-line')).toHaveCount(1);
    await h.up();
    await expect(id(page, 'model-cut-go')).toBeEnabled({ timeout: 30_000 });
  });

  test('Print: a held part goes to another plate, a quick finger scrolls, and a tap on the plate moves nothing', async ({ page }) => {
    await page.goto('/');
    await split(page);
    await toPrint(page);
    await id(page, 'print-printer').first().selectOption('N2S');
    const laid = async () => { await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 }); await expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 }); };
    await laid();
    const h = await hand(page);
    // A finger is never quite still: what it taps is chosen, and stays where it is.
    const view = (await id(page, 'print-view').boundingBox())!;
    for (const [x, y] of [[0.42, 0.55], [0.58, 0.55], [0.5, 0.5]] as const) {
      const at: Dot = [view.x + view.width * x, view.y + view.height * y];
      await h.down({ 1: at });
      await h.move({ 1: add(at, 3, 2) });
      await h.up();
      await page.waitForTimeout(400);
    }
    await expect(id(page, 'hand-plates')).toHaveCount(0);
    // Two fingers of which the first is on a part look nearer; the part stays.
    const mid: Dot = [view.x + view.width * 0.42, view.y + view.height * 0.55];
    await h.down({ 1: mid });
    await h.down({ 1: mid, 2: add(mid, 60, 0) });
    for (let k = 1; k <= 6; k++) await h.move({ 1: add(mid, -5 * k, 0), 2: add(mid, 60 + 5 * k, 0) });
    await h.up();
    await page.waitForTimeout(500);
    await expect(id(page, 'hand-plates')).toHaveCount(0);

    await id(page, 'view-all').tap();
    const cards = id(page, 'all-plate'), parts = page.locator('.plate-part'), list = id(page, 'all-plates');
    await expect(parts).toHaveCount(2);
    // A quick finger over a part scrolls and moves nothing.
    const part = (await parts.first().boundingBox())!, on: Dot = [part.x + part.width / 2, part.y + part.height / 2];
    await h.down({ 1: on });
    for (let k = 1; k <= 6; k++) await h.move({ 1: add(on, 0, -12 * k) });
    await h.up();
    await page.waitForTimeout(500);
    await expect(cards).toHaveCount(1);
    const slid = await list.evaluate((e) => ({ by: e.scrollTop, room: e.scrollHeight - e.clientHeight }));
    if (slid.room > 20) expect(slid.by).toBeGreaterThan(10);
    await list.evaluate((e) => { e.scrollTop = 0; });
    await page.waitForTimeout(300);
    // Held for a moment it comes along, to a plate that is not there yet.
    const name = (await parts.first().getAttribute('title'))!, now = (await parts.first().boundingBox())!, from: Dot = [now.x + now.width / 2, now.y + now.height / 2];
    // The page is busy meanwhile, as it is when plates are laid out: what counts is how long the finger rested.
    await h.down({ 1: from });
    await page.evaluate(() => { setTimeout(() => { const t = performance.now(); while (performance.now() - t < 900); }, 50); });
    await page.waitForTimeout(600);
    await h.move({ 1: add(from, 0, 40) });
    const add1 = id(page, 'all-plate-new');
    await shot(page, `held-${width}`);
    const to = (await add1.boundingBox())!, frame = (await list.boundingBox())!, end: Dot = [to.x + to.width / 2, Math.min(to.y + to.height / 2, frame.y + frame.height - 6)];
    for (let k = 1; k <= 8; k++) await h.move({ 1: [from[0] + ((end[0] - from[0]) * k) / 8, from[1] + ((end[1] - from[1]) * k) / 8] });
    // At the edge the list comes along until the place is there.
    await expect.poll(async () => { const b = (await add1.boundingBox())!; await h.move({ 1: [end[0], Math.min(b.y + b.height / 2, frame.y + frame.height - 6) + Math.random()] }); return add1.evaluate((e) => e.classList.contains('onto')); }, { timeout: 10_000 }).toBe(true);
    await shot(page, `over-${width}`);
    await h.up();
    await expect(cards).toHaveCount(2, { timeout: 60_000 });
    await laid();
    await expect(id(page, 'hand-plates')).toContainText(`You moved ${name}.`);
    await shot(page, `there-${width}`);
  });

  test('Print, several files: a finger on the names scrolls the list; a name that is held goes to another plate', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('charm-studio:splitter-printer', 'N2S'));
    await page.goto('/');
    await toPrint(page);
    await id(page, 'sheet-open').tap();
    await id(page, 'sheet-input').setInputFiles(Array.from({ length: 9 }, (_, k) => ({ name: `Block ${k + 1}.obj`, mimeType: 'application/octet-stream', buffer: Buffer.from(block(14 + k)) })));
    const lines = page.locator('.sheet-line'), plates = id(page, 'print-plate'), laid = async () => { await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 }); await expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 }); };
    await expect(lines).toHaveCount(9, { timeout: 60_000 });
    await laid();
    // On a phone the page scrolls as one, else the list beside the plate.
    const h = await hand(page), list = page.locator((await page.locator('.on-phone').count()) ? '.print-tab' : '.print-choices'), middle = async (n: number): Promise<Dot> => { const b = (await lines.nth(n).locator('.sheet-name').boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2]; };
    await lines.nth(4).scrollIntoViewIfNeeded();
    const was = await list.evaluate((e) => e.scrollTop), on = await middle(4), before = await lines.allInnerTexts();
    await h.down({ 1: on });
    for (let k = 1; k <= 6; k++) await h.move({ 1: add(on, 0, -12 * k) });
    await h.up();
    await page.waitForTimeout(600);
    expect(await list.evaluate((e) => e.scrollTop), 'the list scrolls').toBeGreaterThan(was + 10);
    expect(await lines.allInnerTexts(), 'and nothing is moved').toEqual(before);
    await expect(page.locator('.finger-drag')).toHaveCount(0);

    // To a second plate, made with the choice under the name; then back by its name.
    await lines.first().locator('.sheet-name').tap();
    await id(page, 'sheet-plate').selectOption({ label: 'New plate' });
    await expect(plates).toHaveCount(2, { timeout: 60_000 });
    await laid();
    await expect(lines.first()).toContainText('plate 2');
    await lines.first().scrollIntoViewIfNeeded();
    const from = await middle(0), to = plates.first(), frame = (await list.boundingBox())!;
    const over = async (): Promise<Dot> => { const b = (await to.boundingBox())!; return [b.x + b.width / 2, Math.max(b.y + b.height / 2, frame.y + 6)]; }, end = await over();
    await h.down({ 1: from });
    await page.waitForTimeout(600);
    await expect(page.locator('.finger-drag')).toHaveText('Block 1');
    for (let k = 1; k <= 8; k++) await h.move({ 1: [from[0] + ((end[0] - from[0]) * k) / 8, from[1] + ((end[1] - from[1]) * k) / 8] });
    // Where the plates have scrolled away, the page comes along at its upper edge until they are there and at rest.
    let last = NaN;
    await expect.poll(async () => {
      await h.move({ 1: add(await over(), 0, Math.random()) });
      const { y } = (await to.boundingBox())!, rests = y === last;
      last = y;
      return rests && to.evaluate((e) => e.classList.contains('onto'));
    }, { timeout: 15_000 }).toBe(true);
    await shot(page, `name-${width}`);
    await h.up();
    await expect(plates).toHaveCount(1, { timeout: 60_000 });
    await laid();
  });
});

test('The words say Tap to a finger and Click to a mouse, by what was used last', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await openToy(page, 3);
  await id(page, 'cube-front').tap(); // the figure was opened with a mouse
  await expect(id(page, 'tool-click')).toHaveText('Tap a part');
  await id(page, 'tool-click').tap();
  const panel = id(page, 'tool-panel'), title = id(page, 'tool-top').locator('h2'), says = id(page, 'tool-says');
  await expect(title).toHaveText('Tap a part');
  await expect(says).toHaveText('Tap what should come off.');
  await expect(panel).toHaveAttribute('aria-label', 'Tap a part');
  expect(await panel.innerText()).not.toMatch(/click/i);
  await id(page, 'tool-help').tap();
  const help = await id(page, 'help-text').innerText();
  expect(help).toMatch(/\btap/i);
  await shot(page, 'words-finger');

  // A mouse beside it: the same places, the other word. The keyboard changes nothing.
  const at = (await title.boundingBox())!;
  await page.mouse.click(at.x + 5, at.y + 5);
  await expect(title).toHaveText('Click a part');
  await expect(says).toHaveText('Click what should come off.');
  await id(page, 'tool-help').focus();
  await page.keyboard.press('Enter');
  await expect(id(page, 'help-text')).not.toHaveText(help);
  await expect(id(page, 'help-text')).not.toContainText(/\btap/i);
  await expect(title).toHaveText('Click a part');
  await shot(page, 'words-mouse');
  await title.tap();
  await expect(title).toHaveText('Tap a part');
});

test('A cutting tool on a narrow screen: the figure has room, and nothing lies over anything else', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openToy(page, 3);
  await side(page, 'cut');
  await id(page, 'tool-draw').tap();
  // Also where the letters of a device are wide, on whatever computer this runs.
  for (const letters of ['', ' wide']) {
    if (letters) await page.addStyleTag({ content: "* { font-family: 'DejaVu Sans', Verdana, sans-serif !important; }" });
    for (const [width, height] of [[390, 844], [320, 568], [640, 900], [844, 390], [820, 1180]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(500);
      const view = (await id(page, 'parts-view').boundingBox())!;
      expect(Math.min(view.width, view.height), `the figure at ${width}${letters}`).toBeGreaterThan(230);
      const over = await page.locator('.tool-top').evaluate((bar) => {
        const boxes = [...bar.querySelectorAll('h2, button, .tool-steps li.now i, .tool-steps li.now span')].map((e) => ({ what: e.textContent || e.getAttribute('aria-label'), r: e.getBoundingClientRect() })), out: string[] = [];
        boxes.forEach((a, i) => { if (a.r.right > innerWidth + 0.5) out.push(`${a.what} is outside`); for (const b of boxes.slice(i + 1)) if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 1) out.push(`${a.what} over ${b.what}`); });
        return out;
      });
      expect(over, `the bar at ${width}${letters}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}`).toBeLessThanOrEqual(0);
      await shot(page, `tool-${width}${letters.replace(' ', '-')}`);
      if (width !== 320) await expect(id(page, 'tool-says')).toBeInViewport({ ratio: 1 });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(id(page, 'tool-snap')).toBeInViewport();
  await settle(page);
  expect([...await axe(page), ...await reach(page)].map((f) => `${f.kind}: ${f.what}: ${f.why}`)).toEqual([]);
});
