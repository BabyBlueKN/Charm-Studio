/** Supports of our own in the 3D Splitter: a shell printed tilted (CX-58), and parts that would fall over (CX-51). The models are made here. SHOTS=<folder> saves pictures. */
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { loadEngine } from '@charm-studio/mesh';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 640 } });
test.setTimeout(400_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/own-support-${name}.png` }); };

type Solid = { getMesh(): { vertProperties: Float32Array; triVerts: Uint32Array } };
/** As an OBJ, y up. `colour`: of a point. */
const obj = (m: Solid, colour?: (x: number, y: number, z: number) => readonly number[]): Buffer => {
  const g = m.getMesh(), p = g.vertProperties, lines: string[] = [];
  for (let i = 0; i < p.length; i += 3) lines.push(`v ${p[i]!.toFixed(3)} ${p[i + 2]!.toFixed(3)} ${(-p[i + 1]!).toFixed(3)} ${(colour?.(p[i]!, p[i + 1]!, p[i + 2]!) ?? []).join(' ')}`);
  for (let t = 0; t < g.triVerts.length; t += 3) lines.push(`f ${g.triVerts[t]! + 1} ${g.triVerts[t + 1]! + 1} ${g.triVerts[t + 2]! + 1}`);
  return Buffer.from(lines.join('\n'));
};
/** A blue body with a head and two legs, and on its back a brown dome with a cream bead round it, as in `worker.shell.test.ts`. */
async function turtle(): Promise<Buffer> {
  const engine = await loadEngine(), M = engine.Manifold, bead = engine.CrossSection.circle(6, 24).translate([31, 0]).revolve(72).rotate([90, 0, 0]).translate([0, 8, 0]);
  const dome = M.sphere(30, 72).scale([1, 0.75, 1]).trimByPlane([0, 1, 0], 0).translate([0, 8, 0]), legs = [-1, 1].map((s) => M.cylinder(30, 7, 7, 32).rotate([180, 0, 0]).translate([12 * s, -9, -20]));
  return obj(M.union([M.sphere(1, 72).scale([29, 22, 32]), M.sphere(18, 64).translate([0, -6, 46]), dome, bead, ...legs]).refineToLength(3), (x, y, z) => {
    const onBead = Math.abs(Math.hypot(Math.hypot(x, z) - 31, y - 8) - 6) < 0.2, onDome = y > 8 && Math.hypot(x, z) < 30 && Math.hypot(x, (y - 8) / 0.75, z) > 29;
    return onBead ? [0.95, 0.9, 0.7] : onDome ? [0.55, 0.35, 0.15] : [0.3, 0.55, 0.85];
  });
}
/** A block with an arm on it that leans far out over a small foot. */
async function leaning(): Promise<Buffer> {
  const { Manifold: M } = await loadEngine(), at = (x0: number, x1: number, z: number): [number, number, number][] => [[x0, 0, z], [x1, 0, z], [x1, 14, z], [x0, 14, z]];
  return obj(M.union([M.cube([40, 40, 59.9]).translate([-10, -13, 0]), M.hull([...at(0, 7, 59.9), ...at(0, 17, 70)]), M.hull([...at(0, 17, 70), ...at(55, 74, 120)])]));
}

async function open(page: Page, theme: 'light' | 'dark', name: string, buffer: Buffer): Promise<void> {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  // Wider letters than this computer has, as on other computers: labels have to grow with their text.
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontFamily = 'Verdana'; }));
  await page.goto('/');
  await page.getByTestId('tab-splitter').click();
  await page.getByTestId('model-input').setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
  await expect(page.getByTestId('model-height')).toBeVisible();
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
}
/** Nothing is cut off or runs out of its box in this section, and everything can be read. */
async function fits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect(await page.getByRole('group', { name: 'On the plate' }).evaluate((el) => {
    const list = [...el.querySelectorAll<HTMLElement>('label, button, small, strong, p, .hint, li > div')].filter((e) => e.offsetParent), box = el.getBoundingClientRect();
    return list.filter((e) => { const r = e.getBoundingClientRect(); return e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' || r.right > box.right + 1 || r.left < box.left - 1; }).map((e) => `${e.tagName} ${e.textContent!.slice(0, 40)}`);
  })).toEqual([]);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
const idle = (page: Page) => expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: 200_000 });
const saved = async (page: Page, button: string): Promise<Record<string, Uint8Array>> => {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 300_000 }), page.getByTestId(button).click()]);
  await idle(page);
  return unzipSync(new Uint8Array(readFileSync((await file.path())!)));
};
/** Of each object of a saved project: its own setting, or undefined where the project's applies. */
const settingOf = (z: Record<string, Uint8Array>, key: string): Record<string, string | undefined> => Object.fromEntries(strFromU8(z['Metadata/model_settings.config']!).split('<object ').slice(1).map((o) => [/key="name" value="([^"]+)"/.exec(o)![1]!, new RegExp(`key="${key}" value="([^"]+)"`).exec(o)?.[1]]));

for (const theme of ['light', 'dark'] as const) {
  test(`a dome is printed tilted with its own support, or the usual way (${theme})`, async ({ page }) => {
    await open(page, theme, 'turtle.obj', await turtle());
    await page.getByTestId('auto-plan').click();
    await expect(page.getByTestId('plan-list')).toBeVisible({ timeout: 200_000 });
    await idle(page);
    // Only the shell, so that the rest takes no time.
    for (const item of await page.getByTestId('plan-item').all()) await item.getByRole('checkbox').first().setChecked((await item.locator('.plan-name').first().evaluate((e) => (e as HTMLInputElement).value ?? e.textContent)) === 'Shell');
    await page.getByTestId('plan-cut').click();
    await expect(page.getByTestId('plan-list')).toHaveCount(0, { timeout: 200_000 });
    await idle(page);
    const part = (name: string) => page.getByTestId('lay-part').filter({ has: page.locator('strong').getByText(name, { exact: true }) });
    const dome = part('Body'), own = dome.getByTestId('tilt-own'), usual = dome.getByTestId('tilt-usual');
    // The shell of a plan is tilted unless that is not worth it, as here: its pins leave no place for a support on a shell this small.
    // It is worked out while everything else goes on, and says so.
    await expect(part('Shell').getByTestId('tilt-wait')).toContainText('you can go on meanwhile');
    await expect(page.getByTestId('before-print-go')).toBeEnabled();
    await expect(part('Shell').getByTestId('tilt-not')).toContainText('It lies the usual way up.', { timeout: 200_000 });
    // The body without its shell is a dome too. It was not asked for, so it lies the usual way until it is chosen.
    await expect(usual).toBeChecked({ timeout: 200_000 });
    await own.check();
    await expect(dome).toContainText('Tilted 45°, with its own support');
    await expect(dome.getByTestId('tilt-notes')).toContainText('No print has tested this yet');
    await dome.scrollIntoViewIfNeeded();
    await shot(page, `choice-${theme}`);
    await fits(page);
    await page.getByTestId('lay-show').click();
    await expect(page.getByTestId('own-support-key')).toBeVisible();
    await page.waitForTimeout(600);
    await shot(page, `plate-${theme}`);
    await page.getByTestId('lay-show').click();
    // The check does not take our support for a fault of the part.
    await page.getByTestId('before-print-go').click();
    await expect(page.getByTestId('before-print-verdict')).toContainText('Nothing found', { timeout: 120_000 });
    expect(Object.keys(await saved(page, 'save-parts'))).toContain('Body (own support).stl');
    // The other way, and back with Undo.
    await usual.check();
    await expect(dome).not.toContainText('with its own support:');
    expect(Object.keys(await saved(page, 'save-parts'))).toContain('Body.stl');
    await page.getByTestId('undo').click();
    await expect(own).toBeChecked();
    // In the project the slicer's supports are off for the tilted part only.
    await page.getByTestId('inks-start').click();
    await page.getByTestId('project-printer').selectOption('N2S');
    const project = await saved(page, 'project-save'), support = settingOf(project, 'enable_support');
    expect(support['Body']).toBe('0');
    expect(support['Shell']).toBeUndefined();
    // Kept with the split.
    await page.waitForTimeout(600);
    await page.reload();
    await page.getByTestId('tab-splitter').click();
    await page.getByRole('button', { name: /turtle/ }).first().click();
    await expect(page.getByTestId('tilt-own')).toBeChecked({ timeout: 300_000 });
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`a part that would fall over gets props, and can go without (${theme})`, async ({ page }) => {
    await open(page, theme, 'arm.obj', await leaning());
    await page.getByTestId('model-cut-flat').click();
    await page.getByTestId('model-cut-go').click();
    await expect(page.getByTestId('model-part')).toHaveCount(2);
    await idle(page);
    const on = page.getByTestId('lay-on'), props = page.getByTestId('props-on'), stands = page.getByTestId('stands');
    if (!(await on.isChecked())) await on.setChecked(true, { force: true });
    await expect(stands).toHaveCount(2, { timeout: 120_000 });
    // The block stands. The arm is laid on another side, where it stands too; left as it is, it needs props.
    await expect(stands.filter({ hasText: 'Stands by itself while it prints.' })).toHaveCount(1);
    await expect(stands.filter({ hasText: 'Turned on another side, where it stands by itself.' })).toHaveCount(1);
    const leave = page.getByTestId('lay-turn').filter({ hasText: 'Leave it' });
    expect(await leave.count()).toBeGreaterThan(0);
    while (await leave.count()) await leave.first().click();
    const held = stands.filter({ hasText: /Gets (one|two|three|four) small props? \(/ });
    await expect(held).toHaveCount(1, { timeout: 120_000 });
    await expect(held).toContainText(/it could (fall over|wobble) from \d+ mm up\. Break (it|them) off by hand/);
    await expect(props).toBeChecked();
    await expect(page.getByTestId('props-hint')).toContainText('of filament');
    await props.scrollIntoViewIfNeeded();
    await shot(page, `props-${theme}`);
    await fits(page);
    await page.getByTestId('lay-show').click();
    await expect(page.getByTestId('own-support-key')).toBeVisible();
    await page.waitForTimeout(600);
    await shot(page, `props-plate-${theme}`);
    const size = async (): Promise<number> => Object.values(await saved(page, 'save-parts')).reduce((n, f) => n + f.length, 0), withProps = await size();
    // Our own props are no fault of the part, and the sheet says to break them off.
    await page.getByTestId('before-print-go').click();
    await expect(page.getByTestId('before-print-verdict')).toContainText('Nothing found', { timeout: 120_000 });
    const [sheet] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByTestId('save-sheet').click()]);
    expect(readFileSync((await sheet.path())!, 'utf8')).toMatch(/Break off by hand what was printed to hold a part up: .*small prop/);
    await idle(page);
    await props.uncheck();
    await expect(stands.filter({ hasText: /^Could (fall over|wobble) from/ })).toHaveCount(1);
    await expect(page.getByTestId('own-support-key')).toHaveCount(0);
    expect(await size()).toBeLessThan(withProps);
    await page.getByTestId('undo').click();
    await expect(props).toBeChecked();
    await expect(held).toHaveCount(1);
  });
}
