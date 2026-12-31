/** Go over the parts: a plan of Split it for me looked at part by part and put right before it is cut. The doll is made here. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { planCut, side } from './side';
import { loadEngine } from '@charm-studio/mesh';
import { makeDoll } from '../../../packages/mesh/test/doll';
import { toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(600_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/walk-${name}.png` }); };
const id = (page: Page, i: string) => page.getByTestId(i);
const SIZE = /^(Too large: )?about \d+\.\d × \d+\.\d × \d+\.\d mm$/, box = (page: Page) => page.locator('.parts-canvas').getAttribute('data-sizes');
async function doll(): Promise<Buffer> {
  const { mesh: { positions: p, indices: x }, rgb } = makeDoll(await loadEngine(), 'tall', { edgeMm: 1.3 }), v: string[] = [], f: string[] = [];
  x.forEach((c, i) => {
    v.push(`v ${p[3 * c]!.toFixed(4)} ${p[3 * c + 2]!.toFixed(4)} ${(-p[3 * c + 1]!).toFixed(4)} ${[0, 1, 2].map((k) => (rgb[3 * Math.floor(i / 3) + k]! / 255).toFixed(4)).join(' ')}`);
    if (i % 3 === 2) f.push(`f ${i - 1} ${i} ${i + 1}`);
  });
  return Buffer.from([...v, ...f].join('\n'));
}
async function plan(page: Page): Promise<void> {
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'doll.obj', mimeType: 'text/plain', buffer: await doll() });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 100_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 100_000 });
  await side(page, 'cut', 'model-auto');
  await id(page, 'tool-split').click();
  await expect(id(page, 'plan-list')).toBeVisible({ timeout: 200_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
}
/** The plan as the app has it: names, whether they are in, and what each takes. On the dev server only. */
const items = (page: Page) => page.evaluate(async () => { const { useModel } = await import('/src/split/model.ts' as string); return (useModel.getState().plan?.items ?? []).map((i: { id: string; name: string; on: boolean; object: string; locked?: true }) => ({ id: i.id, name: i.name, on: i.on, object: i.object, locked: !!i.locked })) as { id: string; name: string; on: boolean; object: string; locked: boolean }[]; });
const settled = async (page: Page): Promise<void> => { await page.evaluate(async () => { const { planFixed } = await import('/src/split/model.ts' as string), { useWalk } = await import('/src/split/walk.ts' as string); await planFixed(); while (useWalk.getState().waiting) await new Promise((r) => setTimeout(r, 30)); }); };
/** Goes to a part by its name, past the places to look at. */
async function goTo(page: Page, name: string): Promise<void> {
  for (let i = 0; i < 40; i++) {
    if ((await id(page, 'walk-name').inputValue()) === name && !(await id(page, 'walk-doubt').count())) return void (await page.waitForTimeout(500)); // the view turns
    await id(page, 'walk-next').click();
  }
  throw new Error(`No part is called ${name}`);
}
const middle = async (page: Page): Promise<[number, number]> => { const b = (await page.locator('.parts-canvas').boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2]; };

test('goes over the parts, puts them right with each tool, undoes, locks, plans again and cuts', async ({ page }) => {
  await plan(page);
  const first = await items(page);
  await id(page, 'plan-walk').click();
  await expect(id(page, 'walk')).toBeVisible();
  await settled(page);
  await shot(page, 'start');
  // Forth and back, by key as well, and a name.
  const seen = await id(page, 'walk-count').innerText();
  await id(page, 'walk-next').focus();
  await page.keyboard.press('Enter');
  await expect(id(page, 'walk-count')).not.toHaveText(seen);
  await id(page, 'walk-previous').click();
  await expect(id(page, 'walk-count')).toHaveText(seen);
  await goTo(page, 'Hair');
  await shot(page, 'hair');
  // A name is taken once the field is left or Enter is pressed: one step, not one for each letter.
  await id(page, 'walk-name').fill('Long hair');
  await id(page, 'walk-name').press('Enter');
  const of = async (name: string) => (await items(page)).find((i) => i.name === name)!, hair = async () => (await of('Long hair')).object, was = await hair();

  // The edge out by a slider, back to nothing, and by one step of Undo.
  const size = await id(page, 'walk-size').innerText();
  expect(size).toMatch(SIZE);
  await id(page, 'walk-edge').fill('1');
  await id(page, 'walk-edge').press('Enter');
  await settled(page);
  const wide = await hair();
  // The size is that of the skin it has now, also where the edge is not at its far ends.
  const measured = (): Promise<string> => page.evaluate(async () => { const { askModel, plannedParts, useModel } = await import('/src/split/model.ts' as string), { sizeOf } = await import('/src/split/partSize.ts' as string), plan = useModel.getState().plan!, box = (await askModel((a: never) => (a as { planSizes(k: string, p: unknown): unknown }).planSizes(plan.part, plannedParts(plan.items))))[plan.items.findIndex((i: { id: string }) => i.id === plan.walk)]; return `about ${sizeOf(box).map((v: number) => v.toFixed(1)).join(' × ')} mm`; });
  await expect.poll(async () => (await id(page, 'walk-size').innerText()) === (await measured())).toBe(true);
  expect(wide).not.toBe(was);
  await id(page, 'walk-edge').fill('0');
  await id(page, 'walk-edge').press('Enter');
  await settled(page);
  expect(await hair()).toBe(was);
  await id(page, 'walk-edge').fill('-0.8');
  await id(page, 'walk-edge').press('Enter');
  await settled(page);
  expect(await hair()).not.toBe(was);
  await id(page, 'walk-undo').click();
  await settled(page);
  expect(await hair()).toBe(was);
  expect(await of('Long hair')).toBeTruthy();
  await id(page, 'walk-redo').click();
  await settled(page);
  expect(await hair()).not.toBe(was);
  await page.keyboard.press('Control+z');
  await settled(page);
  expect(await hair()).toBe(was);

  // A stroke of the brush takes skin from the hair, and gives it back.
  const [x, y] = await middle(page);
  await id(page, 'walk-does-take').click();
  await page.mouse.move(x - 30, y);
  await page.mouse.down();
  for (let i = -30; i <= 30; i += 6) await page.mouse.move(x + i, y);
  await page.mouse.up();
  await settled(page);
  expect(await hair()).not.toBe(was);
  await shot(page, 'brush');
  await id(page, 'walk-undo').click();
  await settled(page);
  expect(await hair()).toBe(was);

  // A click on the face gives a patch of it to the hair; the slider makes it another size.
  await goTo(page, 'Face');
  const face = async () => (await of('Face')).object, faceWas = await face();
  await id(page, 'walk-way-click').click();
  await id(page, 'walk-does-take').click();
  await page.mouse.click(...(await middle(page)));
  await settled(page);
  if ((await page.getByTestId('model-problem').count()) === 0) {
    expect(await face()).not.toBe(faceWas);
    const size = id(page, 'walk-area');
    if (await size.isEnabled()) { await size.press('Home'); await settled(page); }
    await shot(page, 'click');
    await id(page, 'walk-undo').click();
    await settled(page);
  }
  expect(await face()).toBe(faceWas);

  // Its edge by dots.
  await id(page, 'walk-line').click();
  await expect(id(page, 'dots-keep')).toBeEnabled({ timeout: 60_000 });
  await shot(page, 'line');
  await id(page, 'dots-dot-0').click();
  await id(page, 'dots-remove').click();
  await expect(id(page, 'dots-keep')).toBeEnabled({ timeout: 60_000 });
  await id(page, 'dots-keep').click();
  await expect(id(page, 'walk')).toBeVisible({ timeout: 60_000 });
  await settled(page);
  expect(await id(page, 'walk-name').inputValue()).toBe('Face');

  // A part of its own by a click: the tool shows it with its size, and it goes into the plan with one button; Cancel leaves the plan as it was.
  const before = await page.getByTestId('walk-count').innerText();
  await id(page, 'walk-new').click();
  await expect(id(page, 'tool-panel')).toBeVisible();
  await id(page, 'tool-back').click();
  await expect(id(page, 'walk-name')).toHaveValue('Face');
  expect(await page.getByTestId('walk-count').innerText()).toBe(before);
  await id(page, 'walk-new').click();
  await page.mouse.click(...(await middle(page)));
  await expect(id(page, 'tool-size')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'tool-go')).toHaveText(/Make it a part/);
  await shot(page, 'click-new');
  await id(page, 'tool-go').click();
  await expect(id(page, 'walk')).toBeVisible({ timeout: 60_000 });
  await settled(page);
  expect(await id(page, 'walk-name').inputValue()).not.toBe('Face');
  await shot(page, 'click-new-part');
  await id(page, 'walk-undo').click();
  await settled(page);
  await goTo(page, 'Face');

  // A part of its own: three dots round something on the skirt or whatever is in front.
  await id(page, 'walk-own').click();
  await page.waitForTimeout(500); // the view turns
  const [cx, cy] = await middle(page);
  for (const [dx, dy] of [[-28, 24], [28, 24], [0, -26]] as const) { await page.mouse.click(cx + dx, cy + dy); await page.waitForTimeout(400); }
  await expect(id(page, 'dots-close')).toBeEnabled({ timeout: 30_000 });
  await id(page, 'dots-close').click();
  await expect(id(page, 'dots-keep')).toBeEnabled({ timeout: 60_000 });
  await id(page, 'dots-keep').click();
  await expect(id(page, 'walk-name')).toHaveValue('New part', { timeout: 60_000 });
  await settled(page);
  await shot(page, 'own');
  // Joined with the hair, it is gone again.
  await id(page, 'walk-join').selectOption({ label: 'Long hair' });
  await expect(id(page, 'walk-name')).toHaveValue('Long hair');
  await settled(page);
  expect((await of('New part')).on).toBe(false);

  // Locked: the tools rest, and it stays when the rest is planned again.
  const kept = await hair();
  await id(page, 'walk-lock').click();
  await expect(id(page, 'walk-edge')).toBeDisabled();
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    expect((await new AxeBuilder({ page }).include('[data-testid="walk"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  }
  for (const width of [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await id(page, 'walk').evaluate((e) => e.scrollWidth - e.clientWidth), `${width}`).toBeLessThanOrEqual(1);
    await shot(page, `wide-${width}`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  // Escape leaves the walk, not the plan.
  await page.locator('.parts-canvas').focus();
  await page.keyboard.press('Escape');
  await expect(id(page, 'plan-list')).toBeVisible();
  await id(page, 'plan-again').click();
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 200_000 });
  await expect(id(page, 'plan-list')).toBeVisible({ timeout: 200_000 });
  await expect.poll(async () => (await items(page)).filter((i) => i.locked).length).toBe(1);
  expect(await hair()).toBe(kept);
  const again = await items(page);
  expect(again.filter((i) => i.on).map((i) => i.name)).toContain('Face');
  expect(again.filter((i) => /hair/i.test(i.name) && i.on)).toHaveLength(1);
  expect(first.length).toBeGreaterThan(3);
});

test('after the cut one part is changed and only that is cut again; Undo brings the old one back', async ({ page }) => {
  await plan(page);
  // Cut it stays in view over the list. A click just above it, on a row that lies half under it, does nothing: it never cuts.
  const ticks = () => page.evaluate(() => [...document.querySelectorAll<HTMLInputElement>('[data-testid=plan-item] input[type=checkbox]')].map((b) => b.checked)), all = await ticks();
  for (const height of [800, 790, 780, 770, 760]) {
    await page.setViewportSize({ width: 1280, height });
    // Measured once the window of that height is drawn. The button itself takes clicks up to a pixel beyond its edge.
    const cut = await page.evaluate(async (h) => {
      do await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go))); while (innerHeight !== h);
      return document.querySelector('[data-testid=plan-cut]')!.getBoundingClientRect().toJSON() as { x: number; y: number };
    }, height);
    for (const up of [3, 5, 8]) await page.mouse.click(cut.x + 7, cut.y - up);
    expect(await ticks()).toEqual(all);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  // Three parts, to keep it short.
  for (const row of await id(page, 'plan-item').all()) {
    const name = await row.locator('.plan-name').inputValue(), box = row.getByRole('checkbox').first();
    if ((await box.isEnabled()) && (await box.isChecked()) !== /sleeve|Hair$/.test(name)) await box.click();
  }
  // Every part says how large it is before anything is cut, and the one pointed at has a box with its measures.
  for (const row of await id(page, 'plan-item').all()) if (await row.locator('.plan-name').evaluate((e) => e.tagName === 'INPUT')) await expect(row.getByTestId('plan-size')).toHaveText(/^(Too large: )?\d+\.\d × \d+\.\d × \d+\.\d mm$/);
  await id(page, 'plan-item').first().hover();
  await expect.poll(() => box(page)).toMatch(/\d mm × .*\d mm/);
  await shot(page, 'plan-sizes');
  await id(page, 'plan-cut').click();
  await planCut(page);
  const parts = () => page.evaluate(async () => { const { useModel } = await import('/src/split/model.ts' as string), s = useModel.getState(); return s.now.parts.map((p: { key: string; volumeMm3: number }) => [s.names[p.key] ?? '', p.key, p.volumeMm3]) as [string, string, number][]; }), was = await parts();
  await expect(id(page, 'part-size')).toHaveCount(was.length);
  await expect(id(page, 'part-size').first()).toHaveText(/^\d+\.\d × \d+\.\d × \d+\.\d mm$/);
  await id(page, 'model-part').nth(1).click();
  await expect.poll(() => box(page)).toBe((await id(page, 'part-size').nth(1).innerText()).replace(' mm', '').split(' × ').map((v) => `${v} mm`).join(' × '));
  await shot(page, 'part-sizes');
  // In a small window too, and with large text, neither the name nor the size is cut.
  await page.setViewportSize({ width: 768, height: 800 });
  for (const size of ['', '125%']) {
    await page.evaluate((v) => { document.documentElement.style.fontSize = v; }, size);
    await expect.poll(() => id(page, 'model-part').evaluateAll((rows) => rows.flatMap((r) => [r, ...r.querySelectorAll('span, small, bdi')]).filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => `${e.tagName} ${e.textContent} ${e.scrollWidth} in ${e.clientWidth}`))).toEqual([]);
    await shot(page, `part-sizes-small${size.replace('%', '')}`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await side(page, 'cut', 'model-auto');
  await id(page, 'walk-cut').click();
  await expect(id(page, 'walk')).toBeVisible();
  await settled(page);
  await expect(id(page, 'walk-recut')).toHaveText(/Done/);
  await goTo(page, 'Left sleeve');
  await id(page, 'walk-edge').fill('-0.6');
  await id(page, 'walk-edge').press('Enter');
  await settled(page);
  await expect(id(page, 'walk-recut')).toHaveText(/Cut 1 again/);
  // Escape does not throw the correction away.
  await page.locator('.parts-canvas').focus();
  await page.keyboard.press('Escape');
  await expect(id(page, 'walk')).toBeVisible();
  await shot(page, 'recut');
  await id(page, 'walk-recut').click();
  await expect(id(page, 'walk')).toHaveCount(0, { timeout: 60_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 300_000 });
  await expect(id(page, 'model-problem')).toHaveCount(0);
  const now = await parts(), of = (l: typeof was, n: string) => l.find((p) => p[0] === n)!;
  expect(now).toHaveLength(was.length);
  for (const n of ['Hair', 'Right sleeve']) expect(of(now, n)).toEqual(of(was, n));
  expect(of(now, 'Left sleeve')).not.toEqual(of(was, 'Left sleeve'));
  await shot(page, 'recut-done');
  await page.locator('.parts-canvas').focus();
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await parts()).map((p) => p[1]).sort()).toEqual(was.map((p) => p[1]).sort());
  // Joined until nothing is left to go over, it says so, and that can be taken back.
  await side(page, 'cut', 'model-auto');
  await id(page, 'walk-cut').click();
  await settled(page);
  for (let k = 0; k < 3; k++) {
    await id(page, 'walk-join').selectOption('body');
    await settled(page);
  }
  await expect(id(page, 'walk-empty')).toBeVisible();
  await shot(page, 'all-joined');
  await id(page, 'walk-undo').click();
  await settled(page);
  await expect(id(page, 'walk-name')).toBeVisible();
  await id(page, 'walk-leave').click();
  await expect.poll(async () => (await parts()).map((p) => p[1]).sort()).toEqual(was.map((p) => p[1]).sort());
});

test('a name just given in the plan is not lost when the window is closed at once', async ({ page, context }) => {
  await plan(page);
  await id(page, 'plan-walk').click();
  await settled(page);
  await goTo(page, 'Hair');
  const kept = () => page.evaluate(async () => { const { useModel, modelLibrary } = await import('/src/split/model.ts' as string), { id: which, keeping } = useModel.getState(); return keeping ? null : ((await modelLibrary.open(which)).recipe.plan?.items ?? []).map((i: { name: string }) => i.name); });
  await expect.poll(kept).toContain('Hair');
  await id(page, 'walk-name').fill('Long hair');
  await id(page, 'walk-name').press('Enter');
  const asked = page.waitForEvent('dialog');
  await page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await expect.poll(kept).toContain('Long hair');
  // Now it is kept, so the window closes without a question, and the name is there when the model is opened again.
  const again = await context.newPage();
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => context.pages().length).toBe(1);
  await again.goto('/');
  await toSplit(again);
  await id(again, 'kept-model').first().click();
  await expect(id(again, 'model-busy')).toHaveCount(0, { timeout: 100_000 });
  await expect.poll(async () => (await items(again)).map((i: { name: string }) => i.name)).toContain('Long hair');
});
