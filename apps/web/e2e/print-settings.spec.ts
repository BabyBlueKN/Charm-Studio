/** The settings of the Print page (W-65): each starts at the profile, can be changed with mouse and keyboard and taken back, and is in the saved file. */
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { split } from './balls';
import { axe, reach, settle, textSize } from './reach';
import { toPrint } from './places';

type W = { __charmStudio: { actions: { newProject(): void }; docStore: { project: { rootIds: string[]; nodes: Record<string, { name: string; brim?: string; seam?: string }> } }; commands: Record<string, (...a: unknown[]) => unknown>; kernel: { whenIdle: () => Promise<boolean> } } };
test.use({ actionTimeout: 30_000, storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
const id = (page: Page, name: string): Locator => page.getByTestId(name);
const value = (page: Page, key: string): Locator => id(page, `set-${key}-value`);
const row = (page: Page, key: string): Locator => id(page, `set-${key}`);
async function type(page: Page, key: string, to: string) { await value(page, key).fill(to); await value(page, key).press('Enter'); }
/** What the saved file prints with: for all parts, and for each one. */
async function saved(page: Page): Promise<{ name: string; all: Record<string, string | string[]>; parts: string; bytes: number }> {
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]), bytes = readFileSync((await d.path())!), zip = unzipSync(bytes);
  return { name: d.suggestedFilename(), all: JSON.parse(strFromU8(zip['Metadata/project_settings.config']!)) as Record<string, string | string[]>, parts: strFromU8(zip['Metadata/model_settings.config']!), bytes: bytes.length };
}
async function design(page: Page, what: 'boxes' | 'cross', first = true) {
  if (first) await page.goto('/');
  await expect(id(page, 'kernel-status')).toContainText('Ready', { timeout: 60_000 });
  await page.evaluate(async (kind) => {
    const { docStore, commands, kernel } = (window as unknown as W).__charmStudio, r = (a: number, b: number, c: number, d: number) => ({ outer: [[a, b], [c, b], [c, d], [a, d]], holes: [] });
    if (kind === 'cross') commands.addCookieSet!(docStore, { name: 'Cross', artwork: { detail: [r(-1, -15, 1, 15), r(-12, -1, 12, 1)], silhouette: [r(-20, -25, 20, 25)], source: null } });
    else { commands.addPrimitive!(docStore, 'box'); commands.addPrimitive!(docStore, 'sphere'); }
    await kernel.whenIdle();
  }, what);
  await toPrint(page);
  await expect(id(page, 'set-layers')).toBeVisible({ timeout: 90_000 });
}

test('in a small window the question mark of a setting stands beside its choice, not on it, also in wide letters', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await design(page, 'boxes');
  await id(page, 'print-support').selectOption('normal');
  await id(page, 'support-more').locator('summary').click();
  await expect(row(page, 'support_on_build_plate_only')).toBeVisible();
  const on = () => page.evaluate(() => [...document.querySelectorAll('.print-set-row .print-row:has(> select)')].filter((e) => e.checkVisibility()).map((e) => ({ name: e.querySelector('label')!.textContent, room: e.querySelector('select')!.getBoundingClientRect().left - e.querySelector('.help-mark')!.getBoundingClientRect().right })));
  expect((await on()).length).toBeGreaterThan(3);
  expect((await on()).filter((r) => r.room < 0)).toEqual([]);
  await page.addStyleTag({ content: 'body, body * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  await page.waitForTimeout(400);
  expect((await on()).filter((r) => r.room < 0)).toEqual([]);
});

test('a design: changed with mouse and keyboard, in the file, for one part alone, and back to the profile', async ({ page }) => {
  test.setTimeout(400_000);
  await design(page, 'boxes');
  await id(page, 'print-nozzle').selectOption('0.4');
  await id(page, 'print-quality-balanced').click();
  const before = await saved(page);
  expect(before.all).toMatchObject({ layer_height: '0.2', wall_loops: '3', sparse_infill_density: '15%', seam_position: 'aligned' });
  expect(before.name).not.toContain('OwnSettings');
  await expect(id(page, 'set-changed')).toHaveCount(0);

  // The slider with the keyboard: two steps, and the number beside it follows.
  await expect(value(page, 'wall_loops')).toHaveValue('3');
  await id(page, 'set-wall_loops-value-slider').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(value(page, 'wall_loops')).toHaveValue('5');
  await expect(row(page, 'wall_loops')).toHaveAttribute('data-changed', 'true');
  // A nozzle of 0.4 mm prints no layer of half a millimetre.
  await type(page, 'layer_height', '0.5');
  await expect(row(page, 'layer_height').getByRole('alert')).toHaveText(/Maximum is 0.28/);
  await type(page, 'layer_height', '0.16');
  await type(page, 'initial_layer_speed', '30');
  await type(page, 'sparse_infill_density', '30');
  await value(page, 'sparse_infill_pattern').selectOption('gyroid');
  await type(page, 'top_shell_layers', '6');
  await value(page, 'seam_position').selectOption('back');
  await value(page, 'ironing_type').selectOption('topmost');
  await value(page, 'brim_type').selectOption('outer_only');
  await type(page, 'brim_width', '8');
  await value(page, 'speed').getByRole('radio', { name: 'Slower' }).click();
  await id(page, 'print-support').selectOption('normal');
  await id(page, 'support-more').locator('summary').click();
  await value(page, 'support_on_build_plate_only').selectOption('1');
  await type(page, 'support_threshold_angle', '45');
  await type(page, 'support_top_z_distance', '0.3');
  await type(page, 'support_interface_top_layers', '4');
  await expect(id(page, 'set-changed')).toContainText('15 settings changed');
  await expect(id(page, 'set-untested')).toHaveCount(0);
  const after = await saved(page);
  // Only the files of cookie parts name their settings.
  expect(after.name).toBe(before.name);
  expect(after.all).toMatchObject({ layer_height: '0.16', wall_loops: '5', sparse_infill_density: '30%', sparse_infill_pattern: 'gyroid', top_shell_layers: '6', top_shell_thickness: '0', brim_width: '8', support_on_build_plate_only: '1', support_threshold_angle: '45', support_top_z_distance: '0.3', support_interface_top_layers: '4' });
  expect([after.all.initial_layer_speed].flat()[0]).toBe('30');
  expect(Number([after.all.outer_wall_speed].flat()[0])).toBeCloseTo(0.7 * Number([before.all.outer_wall_speed].flat()[0]), 0);
  // Seam, smoothing and brim live in the parts, as before.
  for (const [k, v] of [['seam_position', 'back'], ['ironing_type', 'topmost'], ['brim_type', 'outer_only']]) expect(after.parts.split(`key="${k}" value="${v}"`)).toHaveLength(3);

  // Solid through and through takes only few patterns, and has no solid layers to choose.
  await type(page, 'sparse_infill_density', '100');
  await expect(value(page, 'sparse_infill_pattern').locator('option')).toHaveText(['Straight lines', 'Rings']);
  await expect(row(page, 'top_shell_layers')).toHaveCount(0);
  // One setting back, by its own button.
  await row(page, 'sparse_infill_density').getByRole('button', { name: 'Filling: back to 15 %' }).click();
  await expect(value(page, 'sparse_infill_density')).toHaveValue('15');

  // One part alone.
  await id(page, 'set-part-choice').selectOption({ index: 2 });
  const one = id(page, 'part-wall_loops-value');
  await expect(one).toHaveValue('5');
  await one.fill('7');
  await one.press('Enter');
  await expect(id(page, 'set-part-choice').locator('option').nth(2)).toHaveText(/\(1 changed\)/);
  const alone = await saved(page);
  expect(alone.all.wall_loops).toBe('5');
  expect(alone.parts.split('key="wall_loops" value="7"')).toHaveLength(2);

  // Still there after the page was opened anew, unlike the profile's own.
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(id(page, 'kernel-status')).toContainText('Ready', { timeout: 60_000 });
  await toPrint(page);
  await expect(value(page, 'layer_height')).toHaveValue('0.16', { timeout: 90_000 });

  await id(page, 'print-support').selectOption('off');
  await id(page, 'set-back-all').click();
  await expect(id(page, 'set-changed')).toHaveCount(0);
  await expect(value(page, 'wall_loops')).toHaveValue('3');
  const back = await saved(page);
  expect(back.all).toEqual(before.all);
  expect(back.parts).toBe(before.parts);
  // And that can be undone.
  await id(page, 'set-undo').click();
  await expect(value(page, 'layer_height')).toHaveValue('0.16');
  await expect(value(page, 'seam_position')).toHaveValue('back');
});

test('a cookie set: another setting is said, the standard ones stay, and settings under a name are there for the next design', async ({ page }) => {
  test.setTimeout(400_000);
  await design(page, 'cross');
  const before = await saved(page);
  await expect(id(page, 'set-untested')).toHaveCount(0);
  await type(page, 'wall_loops', '5');
  await expect(id(page, 'set-changed')).toContainText('One setting changed');
  await expect(id(page, 'set-untested')).toContainText('Not the tested settings');
  const after = await saved(page), differ = Object.keys(before.all).filter((k) => JSON.stringify(before.all[k]) !== JSON.stringify(after.all[k]));
  expect(differ.filter((k) => !['wall_loops', 'different_settings_to_system'].includes(k))).toEqual([]);
  expect(after.name).toMatch(/OwnSettings-NotSliced\.3mf$/);
  // With the keyboard alone: a name, then Enter.
  await id(page, 'my-settings-name').focus();
  await page.keyboard.press('Enter');
  await expect(id(page, 'my-settings-text')).toBeFocused();
  await page.keyboard.type('Sturdy');
  await page.keyboard.press('Enter');
  await expect(id(page, 'my-settings-choice')).toHaveValue('Sturdy');
  // The keyboard goes on where the pressed button was, not in the picture.
  await expect(id(page, 'my-settings-choice')).toBeFocused();
  await id(page, 'set-wall_loops-back').focus();
  await page.keyboard.press('Enter');
  await expect(value(page, 'wall_loops')).toHaveValue('3');
  await expect(value(page, 'wall_loops')).toBeFocused();
  await type(page, 'wall_loops', '5');
  await id(page, 'set-back-all').focus();
  await page.keyboard.press('Enter');
  await expect(id(page, 'set-undo')).toBeFocused();
  await expect(value(page, 'wall_loops')).toHaveValue('3');
  await expect(id(page, 'my-settings-choice')).toHaveValue('');
  // Another design starts from its own profile.
  await page.evaluate(() => (window as unknown as W).__charmStudio.actions.newProject());
  await design(page, 'boxes', false);
  await expect(value(page, 'wall_loops')).not.toHaveValue('5');
  await id(page, 'my-settings-choice').selectOption('Sturdy');
  await expect(value(page, 'wall_loops')).toHaveValue('5');
  await id(page, 'my-settings-remove').click();
  await expect(id(page, 'my-settings')).toHaveCount(0);
  await expect(value(page, 'wall_loops')).toHaveValue('5');
});

test('a split figure: profile, nozzle, plate and settings, for all parts and for one', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await split(page);
  await toPrint(page);
  await id(page, 'print-printer').first().selectOption('N2S');
  await id(page, 'print-order-layers').click();
  await expect(value(page, 'layer_height')).toHaveValue('0.16', { timeout: 90_000 });
  await expect(value(page, 'enable_prime_tower')).toBeChecked();
  await value(page, 'enable_prime_tower').uncheck();
  await value(page, 'flush_into_infill').check();
  await type(page, 'sparse_infill_density', '25');
  await value(page, 'brim_type').selectOption('no_brim');
  await id(page, 'set-part-choice').selectOption({ index: 1 });
  const one = id(page, 'part-sparse_infill_density-value');
  await one.fill('60');
  await one.press('Enter');
  await id(page, 'print-bed').selectOption('Cool Plate');
  await expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
  const a = await saved(page);
  expect(a.all).toMatchObject({ enable_prime_tower: '0', flush_into_infill: '1', sparse_infill_density: '25%', brim_type: 'no_brim', curr_bed_type: 'Cool Plate' });
  expect(a.parts.split('key="sparse_infill_density" value="60%"')).toHaveLength(2);
  // Another profile and nozzle: their own values, and what was changed stays. One of 0.2 mm has thinner layers.
  await type(page, 'layer_height', '0.24');
  await id(page, 'print-nozzle').selectOption('0.2');
  await expect(id(page, 'set-waiting')).toContainText('One of your settings does not fit this nozzle', { timeout: 90_000 });
  await id(page, 'print-quality-figure-ultra').click();
  await expect(id(page, 'print-stage-note')).toBeHidden({ timeout: 90_000 });
  const b = await saved(page);
  expect(Number(b.all.layer_height)).toBeLessThan(0.1);
  expect(b.all).toMatchObject({ sparse_infill_density: '25%' });
  expect([b.all.nozzle_diameter].flat()[0]).toBe('0.2');
});

for (const theme of ['light', 'dark'] as const) test(`every setting can be read and reached in small windows, with a wide font and larger letters, ${theme}`, async ({ page }) => {
  test.setTimeout(500_000);
  await page.addInitScript((t) => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
  await design(page, 'cross');
  await type(page, 'wall_loops', '4');
  await value(page, 'brim_type').selectOption('outer_only');
  await value(page, 'speed').getByRole('radio', { name: 'Faster' }).click();
  await id(page, 'my-settings-name').click();
  await expect(id(page, 'my-settings-text')).toBeFocused();
  await page.keyboard.type('Sturdy');
  await page.keyboard.press('Enter');
  // The keyboard goes on at the choice a moment after the name is saved; nobody types a value before that.
  await expect(id(page, 'my-settings-choice')).toBeFocused();
  await type(page, 'brim_width', '7');
  await id(page, 'my-settings-name').click();
  await id(page, 'set-part-choice').selectOption({ index: 1 });
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
  const look = async (what: string) => { await settle(page); expect((await reach(page)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), what).toEqual([]); };
  for (const wide of [false, true]) {
    if (wide) await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
    for (const scale of [1, 1.25]) {
      await textSize(page, scale);
      for (const [width, height] of [[1440, 900], [1280, 720], [1024, 768], [900, 700], [768, 1024]] as const) {
        await page.setViewportSize({ width, height });
        await look(`${width} x ${height}${wide ? ', Verdana' : ''}, letters ${100 * scale} %`);
      }
    }
  }
});

test('a number typed right after saving settings under a name is not lost, also when the page is slow', async ({ page }) => {
  await design(page, 'cross');
  await value(page, 'brim_type').selectOption('outer_only');
  await id(page, 'my-settings-name').click();
  await expect(id(page, 'my-settings-text')).toBeFocused();
  await page.keyboard.type('Sturdy');
  // A slow page: what waits for the next picture on the screen comes when somebody is already in the next box.
  await page.evaluate(() => { const w = window as unknown as { held: FrameRequestCallback[]; real: typeof requestAnimationFrame }; w.held = []; w.real = window.requestAnimationFrame; window.requestAnimationFrame = (f) => w.held.push(f); });
  const next = () => page.evaluate(() => { const w = window as unknown as { held: FrameRequestCallback[]; real: typeof requestAnimationFrame }; window.requestAnimationFrame = w.real; for (const f of w.held) f(performance.now()); });
  await page.keyboard.press('Enter');
  await value(page, 'brim_width').focus();
  await next();
  await page.keyboard.insertText('7');
  await value(page, 'brim_width').press('Enter');
  await expect(value(page, 'brim_width')).toHaveValue('7', { timeout: 5000 });
  await expect(row(page, 'brim_width')).toHaveAttribute('data-changed', 'true');
  // With nobody in another box, the keyboard goes on at the choice as before.
  await id(page, 'my-settings-name').click();
  await page.keyboard.type('Wide');
  await page.keyboard.press('Enter');
  await expect(id(page, 'my-settings-choice')).toBeFocused();
});
