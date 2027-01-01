/** The plan of Split it for me with the panel to itself, flowers that look alike in one line, plain words for joints, and Print that says in one place what it is doing. The doll is invented and made here. */
import { expect, test, type Page } from '@playwright/test';
import { loadEngine } from '@charm-studio/mesh';
import { makeDoll } from '../../../packages/mesh/test/doll';
import AxeBuilder from './axe';
import { toPrint, toSplit } from './places';
import { side } from './side';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/easy-plan-${name}.png` }); };
const both = async (page: Page, name: string, look: () => Promise<void>) => {
  for (const colorScheme of ['light', 'dark'] as const) { await page.emulateMedia({ colorScheme }); await page.waitForTimeout(300); await look(); await shot(page, `${name}-${colorScheme}`); }
  await page.emulateMedia({ colorScheme: 'light' });
};

/** A doll with a braid and three yellow flowers, as an OBJ, y up. */
async function doll(): Promise<Buffer> {
  const { mesh: { positions: p, indices: x }, rgb } = makeDoll(await loadEngine(), 'round', { edgeMm: 1.4 }), v: string[] = [], f: string[] = [];
  x.forEach((c, i) => {
    v.push(`v ${p[3 * c]!.toFixed(4)} ${p[3 * c + 2]!.toFixed(4)} ${(-p[3 * c + 1]!).toFixed(4)} ${[0, 1, 2].map((k) => (rgb[3 * Math.floor(i / 3) + k]! / 255).toFixed(4)).join(' ')}`);
    if (i % 3 === 2) f.push(`f ${i - 1} ${i} ${i + 1}`);
  });
  return Buffer.from([...v, ...f].join('\n'));
}

test('a plan has the panel to itself, with the flowers in one line; then the joints say it plainly', async ({ page }) => {
  test.setTimeout(900_000);
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'doll.obj', mimeType: 'text/plain', buffer: await doll() });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 100_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 100_000 });
  await side(page, 'cut', 'model-auto');
  const others = [id(page, 'tool-click'), id(page, 'tool-draw'), id(page, 'tool-straight'), id(page, 'tool-split'), id(page, 'section-model-object'), id(page, 'section-model-cut'), id(page, 'section-model-hollow')];
  for (const o of others) await expect(o).toBeVisible();
  await id(page, 'tool-split').click();
  await expect(id(page, 'plan-list')).toBeVisible({ timeout: 200_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });

  // The plan alone.
  for (const o of others) await expect(o).toBeHidden();
  const line = id(page, 'plan-alike'), rows = id(page, 'plan-item');
  await expect(line).toHaveCount(1, { timeout: 60_000 });
  await expect(line).toContainText('Yellow, 3 pieces');
  const few = await rows.count();
  await both(page, 'plan', async () => {
    const found = await new AxeBuilder({ page }).include('.model-side').analyze();
    expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join()}`)).toEqual([]);
  });
  // It opens to its pieces, each with its own joint, and closes again.
  await id(page, 'plan-alike-open').click();
  await expect(rows).toHaveCount(few + 3);
  await shot(page, 'open');
  await id(page, 'plan-alike-open').click();
  await expect(rows).toHaveCount(few);
  // One tick for all three, taken back by one step.
  const on = () => page.evaluate(async () => { const { useModel } = await import('/src/split/model.ts' as string); return useModel.getState().plan.items.filter((i: { name: string; on: boolean }) => /^Yellow/.test(i.name) && i.on).length as number; });
  expect(await on()).toBe(3);
  await line.getByRole('checkbox').click();
  await expect.poll(on).toBe(0);
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  await page.keyboard.press('Control+z');
  await expect.poll(on).toBe(3);
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  // A new part can be clicked from here; canceled, the plan is there as it was, and the button has the keyboard again.
  await id(page, 'plan-new').click();
  await expect(id(page, 'tool-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(id(page, 'tool-panel')).toHaveCount(0);
  await expect(line).toBeVisible();
  // Canceled, the other ways are back.
  await id(page, 'plan-cancel').click();
  for (const o of others) await expect(o).toBeVisible();

  await id(page, 'tool-split').click();
  await expect(id(page, 'plan-cut')).toBeEnabled({ timeout: 200_000 });
  await id(page, 'plan-cut').click();
  await expect(id(page, 'auto-stop')).toBeVisible();
  // What was done stands with a check mark above what is being done, and the seconds run.
  await expect(id(page, 'model-busy')).toContainText(/\d+ s/, { timeout: 60_000 });
  await expect(id(page, 'work-steps').locator('li').first()).toBeVisible({ timeout: 200_000 });
  for (const o of others) await expect(o).toBeHidden();
  await shot(page, 'cutting');
  await expect(id(page, 'auto-stop')).toHaveCount(0, { timeout: 400_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 200_000 });

  // The joints in plain words.
  await side(page, 'join', 'model-pegs');
  await expect(id(page, 'join-all').getByRole('radio').first()).toHaveText('Slides in');
  await expect(page.getByRole('group', { name: 'Connectors', exact: true })).toContainText('some parts slide in');
  await id(page, 'joints-eyes').click();
  await expect(id(page, 'peg-joints').getByRole('button').first()).toBeVisible({ timeout: 100_000 });
  await expect(id(page, 'peg-joints')).not.toContainText(/taper/i);
  await both(page, 'join', async () => undefined);
});

test('Print says in one place what it is working on: over the plate, never beside Save, and the status bar says the same', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await toSplit(page);
  // A box of 40 mm.
  const box = [...Array.from({ length: 8 }, (_, i) => `v ${i & 1 ? 20 : -20} ${i & 2 ? 40 : 0} ${i & 4 ? 20 : -20} 0.9 0.1 0.1`), 'f 1 3 4 2', 'f 5 6 8 7', 'f 1 2 6 5', 'f 3 7 8 4', 'f 1 5 7 3', 'f 2 4 8 6'].join('\n');
  await id(page, 'model-input').setInputFiles({ name: 'box.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(box) });
  await expect(id(page, 'model-kept')).toBeVisible({ timeout: 60_000 });
  // Print: every word that says it is working stands over the plate, never beside Save, and the status bar says the same.
  await page.evaluate(() => {
    const seen: { over: string; said: string; bar: string; save: boolean }[] = [], text = (n: string): string => { const e = document.querySelector<HTMLElement>(`[data-testid="${n}"]`); return e?.checkVisibility() ? e.innerText.trim() : ''; };
    (window as unknown as { seen: typeof seen }).seen = seen;
    new MutationObserver(() => {
      const note = document.querySelector<HTMLElement>('[data-testid="print-stage-note"][data-working="true"]'), save = document.querySelector<HTMLButtonElement>('[data-testid="print-save"]');
      if (note?.checkVisibility() && save) seen.push({ over: note.innerText.trim(), said: text('print-said'), bar: text('kernel-status'), save: save.disabled });
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  });
  await toPrint(page);
  await id(page, 'print-printer').selectOption('N2S');
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  await expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 60_000 });
  const seen = await page.evaluate(() => (window as unknown as { seen: { over: string; said: string; bar: string; save: boolean }[] }).seen);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.every((s) => s.save), 'Save rests while it works').toBe(true);
  expect(seen.filter((s) => s.said.endsWith('…'))).toEqual([]);
  expect(seen.filter((s) => s.bar === 'Ready').length, 'the status bar never says Ready for long').toBeLessThan(seen.length / 2);
  await expect(id(page, 'kernel-status')).toHaveText('Ready');
  await expect(id(page, 'print-save')).toBeEnabled();
  await shot(page, 'print-ready');
});
