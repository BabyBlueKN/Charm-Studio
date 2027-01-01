/** The sliders of a connector, and the chosen joint seen through its parts (CX-57). A plain block, made here. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { side } from './side';
import { toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 640 } });
test.setTimeout(150_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/join-${name}.png` }); };
const BLOCK = `${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${i & 1 ? 30 : 0} ${i & 4 ? 50 : 0} ${i & 2 ? 0 : 20} ${i & 4 ? '1 0.5 0' : '0 0.5 1'}`).join('\n')}\nf 1 3 4 2\nf 5 6 8 7\nf 1 2 6 5\nf 3 7 8 4\nf 1 5 7 3\nf 2 4 8 6\n`;
/** A round tube, 40 wide and 40 high, with a wall of 11: at each corner of its outline four points, outside and inside, below and above. */
const TUBE = ((n: number): string => {
  const points = Array.from({ length: n }, (_, i) => [20, 9].flatMap((r) => [0, 40].map((y) => `v ${(r * Math.cos((2 * Math.PI * i) / n)).toFixed(4)} ${y} ${(r * Math.sin((2 * Math.PI * i) / n)).toFixed(4)}`))).flat();
  return [...points, ...Array.from({ length: n }, (_, i) => { const a = 4 * i + 1, b = 4 * ((i + 1) % n) + 1; return [[a, a + 1, b + 1, b], [b + 2, b + 3, a + 3, a + 2], [a, b, b + 2, a + 2], [a + 3, b + 3, b + 1, a + 1]].map((f) => `f ${f.join(' ')}`); }).flat(), ''].join('\n');
})(48);
interface Seeing { model: number; focus: { near: string[]; shapes: string[]; plug: [number, number] | null; handle: [number, number] | null } | null }
interface Shown { live: boolean; stopped: boolean; ask: { kind: string; at: [number, number]; widthMm?: number; turnDeg?: number; tiltDeg?: number; towardDeg?: number } }
/** What is drawn can be read on the dev server only; the production build (127.0.0.1) is checked by its controls. */
const seeing = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio?: { splitter?: { seeing(): Seeing } } }).__charmStudio?.splitter?.seeing() ?? null);
const shown = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio?: { splitter?: { joint(): Shown | null } } }).__charmStudio?.splitter?.joint() ?? null);
async function two(page: Page, theme: 'light' | 'dark', model = BLOCK) {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'Block.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(model) });
  await side(page, 'ready', 'model-size');
  await expect(page.getByTestId('model-height')).toBeVisible();
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-flat').click();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2);
  await side(page, 'join', 'model-pegs');
  await page.getByTestId('join-all-peg').click();
  await ready(page);
  await page.getByTestId('peg-joint').click();
}
const ready = (page: Page) => expect(page.getByTestId('peg-joints')).toHaveAttribute('aria-busy', 'false');
const value = async (page: Page, id: string): Promise<number> => Number(await page.getByTestId(id).inputValue());
const type = async (page: Page, id: string, v: string) => { await page.getByTestId(id).fill(v); await page.getByTestId(id).press('Enter'); await ready(page); };
async function fits(page: Page) {
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}

test('a taper that comes to a point too soon is refused with the reason, and keeps its sliders to put it right', async ({ page }) => {
  await two(page, 'light', TUBE);
  await side(page, 'join', 'model-pegs');
  await page.getByTestId('join-one-taper').click();
  await ready(page);
  await type(page, 'joint-taper-coverShare', '10');
  await type(page, 'joint-taper-taperDeg', '30');
  await expect(page.getByTestId('joint-none')).toHaveText('Nothing here: leaning in this much, its side comes to a point too soon. Choose less Slant or a larger Size.');
  await expect(page.getByTestId('joint-taper-taperDeg')).toHaveValue('30');
  await shot(page, 'taper-sharp');
  await fits(page);
  await type(page, 'joint-taper-taperDeg', '8');
  await expect(page.getByTestId('joint-none')).toHaveCount(0);
  await expect(page.getByTestId('joint-taper-taperDeg')).toHaveValue('8');
});

for (const theme of ['light', 'dark'] as const) {
  test(`each connector has its sliders at once, seen through the model while they move (${theme}, 1024 x 640)`, async ({ page, baseURL }) => {
    const dev = baseURL!.startsWith('http://localhost:');
    await two(page, theme);
    // A peg: four numbers and its place, without More options. It is a loose one, so both parts have a hole.
    await side(page, 'join', 'model-pegs');
    for (const k of ['widthMm', 'depthMm', 'gapMm', 'turnDeg', 'right', 'up']) await expect(page.getByTestId(`joint-peg-${k}-slider`)).toHaveCount(1);
    await expect(page.getByTestId('joint-more')).toBeVisible();
    if (dev) {
      await expect.poll(async () => (await seeing(page))?.focus?.shapes.map((s) => s.split(' ')[0]).sort()).toEqual(['face', 'face', 'hole', 'hole', 'plug']);
      await expect.poll(async () => (await seeing(page))?.model).toBe(0.25);
    }
    await side(page, 'join', 'model-pegs');
    const width = await value(page, 'joint-peg-widthMm'), slider = page.getByTestId('joint-peg-widthMm-slider'), b = (await slider.scrollIntoViewIfNeeded(), (await slider.boundingBox())!);
    // Dragged: the preview follows before it is let go, and nothing is made.
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.25, b.y + b.height / 2, { steps: 4 });
    if (dev) await expect.poll(async () => { const s = await shown(page); return s?.live && s.ask.widthMm; }).toBe(await value(page, 'joint-peg-widthMm'));
    await expect(page.getByTestId('undo')).toBeEnabled();
    await page.mouse.up();
    await ready(page);
    const less = await value(page, 'joint-peg-widthMm');
    expect(less).not.toBe(width);
    await shot(page, `peg-${theme}`);
    // One step back, and its reset does the same.
    await page.getByTestId('undo').click();
    await expect(page.getByTestId('joint-peg-widthMm')).toHaveValue(String(width));
    await page.getByTestId('redo').click();
    await expect(page.getByTestId('joint-peg-widthMm')).toHaveValue(String(less));
    await ready(page);
    await page.getByTestId('joint-peg-widthMm-reset').click();
    await expect(page.getByTestId('joint-peg-widthMm')).toHaveValue(String(width));
    await expect(page.getByTestId('joint-peg-widthMm-reset')).toBeDisabled();
    // By the keyboard.
    await page.getByTestId('joint-peg-turnDeg-slider').focus();
    const turned = await value(page, 'joint-peg-turnDeg');
    await page.keyboard.press(turned > 0 ? 'ArrowLeft' : 'ArrowRight');
    await page.keyboard.press('Tab');
    await expect.poll(() => value(page, 'joint-peg-turnDeg')).not.toBe(turned);
    await ready(page);
    // Too wide: the widest that fits, in words and on the slider.
    await type(page, 'joint-peg-widthMm', '20');
    await type(page, 'joint-peg-depthMm', '15');
    await type(page, 'joint-peg-right', String(Math.floor(Number(await page.getByTestId('joint-peg-right-slider').getAttribute('max')))));
    await expect(page.getByTestId('joint-peg-edge')).toContainText('It stops here');
    expect(await value(page, 'joint-peg-right')).toBeLessThan(Number(await page.getByTestId('joint-peg-right-slider').getAttribute('max')));
    await page.getByTestId('joint-peg-middle').click();
    await ready(page);
    expect(Math.abs(await value(page, 'joint-peg-right'))).toBeLessThan(0.1);
    await expect(page.getByTestId('joint-peg-edge')).toHaveCount(0);
    await fits(page);

    // Round pins: one or two, and how far apart.
    await page.getByTestId('join-one-dowel').click();
    await page.getByTestId('join-one-pin').click();
    await expect(page.getByTestId('joint-pin')).toBeVisible();
    await ready(page);
    await expect(page.getByTestId('joint-pin-count-2')).toHaveAttribute('aria-checked', 'true');
    await type(page, 'joint-pin-betweenMm', '12');
    await expect(page.getByTestId('joint-pin-betweenMm')).toHaveValue('12');
    if (dev) await expect.poll(async () => (await seeing(page))?.focus?.shapes.filter((s) => s.startsWith('plug')).length).toBe(2);
    await page.getByTestId('joint-pin').scrollIntoViewIfNeeded();
    await shot(page, `pin-${theme}`);
    await page.getByTestId('joint-pin-count-1').click();
    await expect(page.getByTestId('joint-pin-betweenMm')).toHaveCount(0);
    await ready(page);
    await expect(page.getByTestId('peg-joint')).toContainText(/one round pin/);
    await page.getByTestId('joint-more').click();
    const [piece] = await Promise.all([page.waitForEvent('download'), page.getByTestId('joint-test').click()]);
    expect(piece.suggestedFilename()).toMatch(/^Pin test piece [\d.]+ mm\.stl$/);
    await fits(page);

    // A taper as before, moved.
    await page.getByTestId('join-one-taper').click();
    await ready(page);
    await type(page, 'joint-taper-coverShare', '30');
    await type(page, 'joint-taper-up', '3');
    await expect(page.getByTestId('joint-taper-up')).toHaveValue('3');
    await page.getByTestId('joint-taper').scrollIntoViewIfNeeded();
    await shot(page, `taper-${theme}`);
    await fits(page);
  });

  test(`the chosen joint is seen through its parts, dragged there, and solid again when it is left (${theme}, 1024 x 640)`, async ({ page, baseURL }) => {
    test.skip(!baseURL!.startsWith('http://localhost:'), 'what is drawn can be read on the dev server only');
    await two(page, theme);
    const model = () => expect.poll(async () => (await seeing(page))?.model);
    await model().toBe(0.25);
    // Dragged on the model itself.
    await page.getByTestId('apart').fill('100');
    await page.waitForTimeout(600);
    const view = (await page.getByTestId('parts-view').boundingBox())!, at = (await seeing(page))!.focus!.plug!, before = (await shown(page))!.ask.at;
    await page.mouse.move(view.x + at[0], view.y + at[1]);
    await page.mouse.down();
    await page.mouse.move(view.x + at[0] + 25, view.y + at[1], { steps: 5 });
    await expect.poll(async () => { const s = await shown(page); return !!s?.live && Math.hypot(s.ask.at[0] - before[0], s.ask.at[1] - before[1]) > 0.5; }).toBe(true);
    await page.mouse.up();
    await side(page, 'join', 'model-pegs');
    await expect.poll(async () => Math.abs((await value(page, 'joint-peg-right')) - before[0])).toBeGreaterThan(0.5);
    await ready(page);
    await expect(page.getByTestId('peg-joint')).toContainText('set for this joint');
    await page.getByTestId('undo').click();
    await expect(page.getByTestId('peg-joint')).not.toContainText('set for this joint');
    await ready(page);
    // Every kind, magnets and none too, as long as the joint is chosen.
    for (const kind of ['dowel', 'pin', 'taper', 'none', 'peg'] as const) {
      await side(page, 'join', 'model-pegs');
      await page.getByTestId(`join-one-${kind}`).click();
      await ready(page);
      await expect.poll(async () => (await seeing(page))?.focus?.shapes.some((s) => s.startsWith('plug'))).toBe(kind !== 'none');
      await model().toBe(0.25);
    }
    await side(page, 'join', 'model-pegs');
    await page.getByTestId('join-one-magnet').click();
    await ready(page);
    await expect.poll(async () => (await seeing(page))?.focus?.shapes.filter((s) => s.startsWith('plug')).length ?? 0).toBeGreaterThanOrEqual(2);
    await shot(page, `magnets-${theme}`);
    // Another tool, the plate, and leaving the joint bring the solid model back; the first two only for as long as they are used.
    await page.getByTestId('model-part').first().click();
    await side(page, 'cut', 'model-cut');
    await page.getByTestId('model-cut-flat').click();
    await model().toBe(1);
    await page.keyboard.press('Escape');
    await model().toBe(0.25);
    await side(page, 'join', 'model-pegs');
    await page.getByTestId('peg-joint').click();
    await model().toBe(1);
    expect((await seeing(page))!.focus).toBeNull();
  });
}

test('the names of the sliders grow with their text', async ({ page }) => {
  await two(page, 'light');
  await page.addStyleTag({ content: '.peg-panel, .peg-panel * { letter-spacing: 0.12em !important; }' });
  for (const kind of ['peg', 'dowel', 'pin', 'taper'] as const) {
    await side(page, 'join', 'model-pegs');
    await page.getByTestId(`join-one-${kind}`).click();
    await ready(page);
    // Nothing is cut off or runs over what is beside it.
    expect(await page.getByTestId(`joint-${kind}`).evaluate((e) => [...e.querySelectorAll<HTMLElement>('.taper-row, .taper-row .btn, .field > span, .hint, .btn')].filter((q) => q.scrollWidth > q.clientWidth + 1 && getComputedStyle(q).display !== 'inline').map((q) => q.textContent))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
});

test('a connector is leaned by its sliders and by the handle at its end (1024 x 640)', async ({ page, baseURL }) => {
  const dev = baseURL!.startsWith('http://localhost:');
  await two(page, 'light');
  await side(page, 'join', 'model-pegs');
  await expect(page.getByTestId('joint-peg-tiltDeg')).toHaveValue('0');
  await expect(page.getByTestId('joint-peg-towardDeg')).toHaveCount(0);
  // Stays at every 15 degrees when it comes near.
  await type(page, 'joint-peg-tiltDeg', '14');
  await expect(page.getByTestId('joint-peg-tiltDeg')).toHaveValue('15');
  await expect(page.getByTestId('peg-joint')).toContainText('set for this joint');
  await type(page, 'joint-peg-towardDeg', '90');
  await expect(page.getByTestId('joint-peg')).toContainText('The parts go together along the connector');
  await fits(page);
  if (dev) {
    await expect.poll(async () => (await shown(page))?.live).toBe(false);
    expect((await shown(page))!.ask).toMatchObject({ tiltDeg: 15, towardDeg: 90 });
    // The handle: dragged to the side it leans that way, before it is let go and after.
    await page.getByTestId('apart').fill('100');
    await page.waitForTimeout(700);
    await shot(page, 'tilt');
    const view = (await page.getByTestId('parts-view').boundingBox())!, at = (await seeing(page))!.focus!.handle!;
    await page.mouse.move(view.x + at[0], view.y + at[1]);
    await page.mouse.down();
    await page.mouse.move(view.x + at[0] + 25, view.y + at[1] + 4, { steps: 5 });
    await expect.poll(async () => { const s = await shown(page); return !!s?.live && (s.ask.tiltDeg !== 15 || s.ask.towardDeg !== 90); }).toBe(true);
    await page.mouse.up();
    await ready(page);
    await side(page, 'join', 'model-pegs');
    const toward = await value(page, 'joint-peg-towardDeg');
    expect(toward).not.toBe(90);
    await page.getByTestId('undo').click();
    await expect(page.getByTestId('joint-peg-towardDeg')).toHaveValue('90');
    await ready(page);
  }
  // Its reset stands it up again, both numbers in one step.
  await side(page, 'join', 'model-pegs');
  await page.getByTestId('joint-peg-tiltDeg-reset').click();
  await expect(page.getByTestId('joint-peg-tiltDeg')).toHaveValue('0');
  await expect(page.getByTestId('joint-peg-towardDeg')).toHaveCount(0);
  await expect(page.getByTestId('peg-joint')).not.toContainText('set for this joint');
});
