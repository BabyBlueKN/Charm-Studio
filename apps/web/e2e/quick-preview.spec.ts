/** The quick preview of a plan: pieces to pull apart, renewed by a correction, given way to the exact parts, kept by Stop, and never saved. The doll is made here. SHOTS=<folder> saves pictures. */
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { side } from './side';
import { loadEngine } from '@charm-studio/mesh';
import { makeDoll } from '../../../packages/mesh/test/doll';
import { toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(900_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const id = (page: Page, i: string) => page.getByTestId(i);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/quick-${name}.png` }); };
async function doll(): Promise<Buffer> {
  const { mesh: { positions: p, indices: x }, rgb } = makeDoll(await loadEngine(), 'tall', { edgeMm: 1.3 }), v: string[] = [], f: string[] = [];
  x.forEach((c, i) => {
    v.push(`v ${p[3 * c]!.toFixed(4)} ${p[3 * c + 2]!.toFixed(4)} ${(-p[3 * c + 1]!).toFixed(4)} ${[0, 1, 2].map((k) => (rgb[3 * Math.floor(i / 3) + k]! / 255).toFixed(4)).join(' ')}`);
    if (i % 3 === 2) f.push(`f ${i - 1} ${i} ${i + 1}`);
  });
  return Buffer.from([...v, ...f].join('\n'));
}
/** The pieces of the preview as the app has them, and whether it shows them. On the dev server only. */
const quick = (page: Page) => page.evaluate(async () => {
  const { useModel } = await import('/src/split/model.ts' as string), { quickShown, quickReady } = await import('/src/split/quick.ts' as string);
  await quickReady();
  const s = useModel.getState(), q = s.quick;
  return { shown: !!quickShown(s), parts: s.now.parts.length, items: (s.plan?.items ?? []).filter((i: { on: boolean; object: string }) => i.on && i.object).map((i: { id: string; name: string }) => ({ id: i.id, name: i.name })) as { id: string; name: string }[], pieces: (q?.pieces ?? []).map((p: { id: string; volumeMm3: number }) => [p.id, p.volumeMm3]) as [string, number][] };
});

test('shows the parts of a plan at once, renews what is changed, and is never saved; Stop keeps it and the cut takes its place', async ({ page }) => {
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'doll.obj', mimeType: 'text/plain', buffer: await doll() });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 100_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 100_000 });
  // Painted before: "As printed" makes way for the preview, and is there again after the cut.
  await page.evaluate(async () => { const m = await import('/src/split/model.ts' as string); m.changePaint({ on: true }); });
  await expect(id(page, 'look-printed')).toBeVisible();
  await side(page, 'cut', 'model-auto');
  await id(page, 'tool-split').click();
  await expect(id(page, 'plan-list')).toBeVisible({ timeout: 200_000 });
  await expect(id(page, 'quick-note')).toContainText('edges, pegs and part count may still change', { timeout: 60_000 });
  const first = await quick(page);
  expect(first.shown).toBe(true);
  await expect(id(page, 'look-printed')).toHaveCount(0);
  expect(first.parts).toBe(1);
  expect(first.pieces.map((p) => p[0]).sort()).toEqual([...first.items.map((i) => i.id), 'body'].sort());
  // Pulled apart and together.
  await id(page, 'apart').fill('100');
  await shot(page, 'apart');
  await id(page, 'apart').fill('0');
  await shot(page, 'together');
  await id(page, 'apart').fill('60');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    expect((await new AxeBuilder({ page }).include('.model-split').analyze()).violations).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 768, height: 800 });
  await shot(page, '768');
  const note = (await id(page, 'quick-note').boundingBox())!, view = (await id(page, 'parts-view').boundingBox())!;
  expect(note.x).toBeGreaterThanOrEqual(view.x);
  expect(note.x + note.width).toBeLessThanOrEqual(view.x + view.width + 1);
  // Beside the tools and the view cube, not under them.
  for (const other of ['split-rail', 'view-cube']) {
    const o = (await id(page, other).boundingBox())!;
    expect(note.x >= o.x + o.width || note.x + note.width <= o.x || note.y >= o.y + o.height, other).toBe(true);
  }
  await page.setViewportSize({ width: 1280, height: 800 });

  // Nothing of it can be saved: the ways out say why.
  const says = page.getByText('This is only a quick preview.', { exact: false }).first();
  for (const way of ['saveParts', 'saveSheet'] as const) {
    await page.evaluate(async (name) => { const m = await import('/src/split/model.ts' as string); await m[name](); }, way);
    await expect(says).toBeVisible();
  }
  expect(await page.evaluate(async () => { const m = await import('/src/split/model.ts' as string); return [await m.makeProject({}), await m.partsToPrint({}).then(() => 'made', (e: Error) => e.message), await m.sheetInput().then(() => 'made', (e: Error) => e.message)]; })).toEqual([null, expect.stringContaining('quick preview'), expect.stringContaining('quick preview')]);

  // A correction changes only the pieces it touches.
  await id(page, 'plan-walk').click();
  await expect(id(page, 'walk')).toBeVisible();
  await page.evaluate(async () => { const { planFixed } = await import('/src/split/model.ts' as string); await planFixed(); });
  const name = await id(page, 'walk-name').inputValue(), of = first.items.find((i) => i.name === name)!.id;
  await id(page, 'walk-edge').fill('-0.8');
  await id(page, 'walk-edge').press('Enter');
  await expect.poll(async () => { await page.evaluate(async () => { const { planFixed } = await import('/src/split/model.ts' as string); await planFixed(); }); return new Map((await quick(page)).pieces).get(of); }).not.toBe(new Map(first.pieces).get(of));
  await shot(page, 'corrected');
  await id(page, 'walk-done').click();
  const fixed = await quick(page);

  // Three parts, to keep it short. A part that is left out is on the body again.
  for (const row of await id(page, 'plan-item').all()) {
    const what = await row.locator('.plan-name').inputValue(), box = row.getByRole('checkbox').first();
    if ((await box.isEnabled()) && (await box.isChecked()) !== /sleeve|Hair$/.test(what)) await box.click();
  }
  // One that comes as several pieces is there several times, as `id~2` and so on.
  await expect.poll(async () => new Set((await quick(page)).pieces.map(([part]) => part.split('~')[0])).size).toBe(4);
  expect(fixed.pieces.length).toBe(first.pieces.length);
  // A row that is pointed at and not ticked shows its area on the whole model instead.
  await page.mouse.move(2, 2);
  await expect.poll(async () => (await quick(page)).shown).toBe(true);
  const before = await quick(page);

  // Stopped before its first part is finished, the plan and its preview are as they were. Stopped later: keep-cut.spec.ts.
  await page.evaluate(async () => { const { useModel, stopSplitting } = await import('/src/split/model.ts' as string), off = useModel.subscribe((n: { splitting: string | null }) => { if (n.splitting === 'on') { off(); stopSplitting(); } }); });
  await id(page, 'plan-cut').click();
  await expect(id(page, 'plan-list')).toBeVisible({ timeout: 300_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  // The pointer rests where "Cut it" was, which can be a row of the list by now: that would show its area (see above).
  await page.mouse.move(2, 2);
  await expect.poll(async () => (await quick(page)).shown).toBe(true);
  expect(await quick(page)).toEqual(before);

  // Cut: each piece gives way to its exact part.
  await id(page, 'plan-cut').click();
  await expect(id(page, 'quick-count')).toHaveText(/^[12] of 3 parts ready$/, { timeout: 400_000 });
  await shot(page, 'cutting');
  await expect(id(page, 'quick-note')).toHaveCount(0, { timeout: 400_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 200_000 });
  await expect(id(page, 'model-problem')).toHaveCount(0);
  const after = await quick(page);
  expect(after).toMatchObject({ shown: false, pieces: [] });
  expect(after.parts).toBeGreaterThanOrEqual(4);
  await expect(id(page, 'look-printed')).toBeVisible();
  await shot(page, 'cut');
});
