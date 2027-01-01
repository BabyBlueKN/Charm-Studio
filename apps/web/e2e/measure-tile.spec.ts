import { expect, test } from '@playwright/test';
import { BoxGeometry, CylinderGeometry, Mesh } from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { writeGlb } from '@charm-studio/io';
import { toEdit } from './places';

test('A new exact box in Edit', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('ready', { timeout: 60000 });
  await toEdit(page);
  await page.getByTestId('rb-box').press('Enter');
  await page.getByTestId('tile-measure').click();
  const desk = page.getByTestId('measure-desk');
  await desk.getByText('Wall thickness').click();
  await expect(desk).toContainText('Click a wall');
  // The inspector opens and moves the canvas when the first part is added.
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
  await page.waitForFunction(() => {
    const v = window.__charmStudio!.viewport as unknown as {
      screenPoint(p: number[]): number[];
      renderer: { domElement: HTMLElement };
      pick(e: {clientX:number;clientY:number}): unknown;
    };
    const r = v.renderer.domElement.getBoundingClientRect(), p = v.screenPoint([0, -10, 10]);
    return !!v.pick({clientX:p[0]! + r.left,clientY:p[1]! + r.top});
  });
  const centre = await page.evaluate(() => {
    const v = window.__charmStudio!.viewport as unknown as { screenPoint(p: number[]): number[]; renderer: { domElement: HTMLElement } };
    const r = v.renderer.domElement.getBoundingClientRect(), p = v.screenPoint([0, -10, 10]);
    return [p[0]! + r.left, p[1]! + r.top];
  });
  await page.mouse.click(centre[0]!, centre[1]!);
  await expect(desk).toContainText('20 mm');
  // The part is read anew after each change of what is measured. A click that comes before that is done is answered all the same.
  await desk.getByText('Distance').click();
  await expect(desk).toContainText('Click the first place');
  const early = await page.evaluate(async ([x, y]) => {
    const desk = document.querySelector('[data-testid=measure-desk]')!, canvas = (window.__charmStudio!.viewport as unknown as { renderer: { domElement: HTMLElement } }).renderer.domElement;
    const waits = (): boolean => desk.textContent!.includes('Getting ready');
    [...desk.querySelectorAll('button')].find((b) => b.textContent === 'Wall thickness')!.click();
    for (let i = 0; i < 400 && !waits(); i++) await (i < 50 ? Promise.resolve() : new Promise((r) => setTimeout(r)));
    const was = waits(), of = { bubbles: true, clientX: x!, clientY: y!, button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    canvas.dispatchEvent(new PointerEvent('pointerdown', { ...of, buttons: 1 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', of));
    return was;
  }, centre);
  expect(early).toBe(true);
  await expect(desk).toContainText('20 mm');
  await desk.getByText('Show thin places').click();
  await expect(desk).toContainText('No thin places found');
  // In inches when they are chosen: the limit, and what is found.
  await page.evaluate(async () => (await import('/src/state/workspace.ts' as string)).useWorkspace.setState({ units: 'in' }));
  await desk.getByText('Wall thickness').click();
  await expect(desk.getByRole('spinbutton')).toHaveValue('0.0315');
  await desk.getByText('Show thin places').click();
  await expect(desk).toContainText('≈ 0.787 in');
  await page.evaluate(async () => (await import('/src/state/workspace.ts' as string)).useWorkspace.setState({ units: 'mm' }));
  await page.keyboard.press('Escape');
  await expect(desk).toHaveCount(0);
});

for (const theme of ['light', 'dark']) for (const width of [1440, 768]) {
  test('Measure an opened wall ' + theme + ' ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 768 ? 1024 : 900 });
    await page.addInitScript(t => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
    await page.goto('/');
    await expect(page.getByTestId('kernel-status')).toContainText('ready', { timeout: 60000 });
    await toEdit(page);
    const geometry = new BoxGeometry(40, 0.6, 36);
    const format = theme === 'light' ? 'stl' : width === 1440 ? 'obj' : 'glb';
    // OBJ is opened Y-up. Give it the same standing wall as the Z-up STL.
    if (format === 'obj') geometry.rotateX(-Math.PI / 2);
    const buffer = format === 'glb'
      ? Buffer.from(writeGlb([{ positions: new Float32Array(geometry.getAttribute('position').array), indices: new Uint32Array(geometry.index!.array) }]))
      : Buffer.from((format === 'obj' ? new OBJExporter() : new STLExporter()).parse(new Mesh(geometry)));
    await page.getByTestId('open-input').setInputFiles({ name: 'Wall.' + format, mimeType: 'application/octet-stream', buffer });
    await page.getByTestId('open-shapes').click();
    const tile = page.getByTestId('tile-measure'), desk = page.getByTestId('measure-desk');
    await expect(tile).toBeEnabled();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const snapshot = () => page.evaluate(() => {
      const store = window.__charmStudio!.docStore! as unknown as { project: unknown; historyMark(): unknown };
      return JSON.stringify([store.project, store.historyMark()]);
    });
    const before = await snapshot();
    await tile.click();
    await expect(desk).toContainText('Click the first');
    const click = async (x: number) => {
      const point = await page.evaluate(x => {
        const v = window.__charmStudio!.viewport as unknown as { screenPoint(p: number[]): number[]; renderer: { domElement: HTMLElement } };
        const r = v.renderer.domElement.getBoundingClientRect(), p = v.screenPoint([x, -0.3, 18]);
        return [p[0]! + r.left, p[1]! + r.top];
      }, x);
      await page.mouse.click(point[0]!, point[1]!);
    };
    await click(-8);
    await expect(desk).toContainText('next place');
    await click(8);
    await expect(desk).toContainText('Across');
    await expect(desk).toContainText('16 mm');
    await expect(page.getByTestId('measure-label')).toBeVisible();
    await page.screenshot({ path: 'test-results/measure-distance-' + theme + '-' + width + '.png' });
    await desk.getByText('Wall thickness').click();
    await expect(desk).toContainText('Click a wall');
    await click(0);
    await expect(desk).toContainText('0.6 mm');
    await desk.getByText('Show thin places').click();
    await expect(desk).toContainText('Thinnest wall');
    await page.screenshot({ path: 'test-results/measure-wall-' + theme + '-' + width + '.png' });
    await desk.getByText('Look here').click();
    await desk.getByRole('spinbutton').fill('0.4');
    await desk.getByText('Show thin places').click();
    await expect(desk).toContainText('No thin places found');
    await page.keyboard.press('Escape');
    await expect(desk).toHaveCount(0);
    expect(await snapshot()).toBe(before);
  });
}

test('Arm or leg: a ring under the pointer says how thick it is there, and a click keeps it', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('ready', { timeout: 60000, ignoreCase: true });
  await toEdit(page);
  await page.getByTestId('open-input').setInputFiles({ name: 'Arm.stl', mimeType: 'application/octet-stream', buffer: Buffer.from(new STLExporter().parse(new Mesh(new CylinderGeometry(4, 4, 40, 64, 10).rotateX(Math.PI / 2)))) });
  await page.getByTestId('open-shapes').click();
  await page.getByTestId('tile-measure').click();
  const desk = page.getByTestId('measure-desk'), thick = page.getByTestId('measure-around'), label = page.getByTestId('measure-label');
  await desk.getByRole('button', { name: 'Arm or leg' }).click();
  await expect(desk).toContainText('Point at an arm, a leg or a braid');
  const at = (z: number) => page.evaluate((z) => {
    const v = window.__charmStudio!.viewport as unknown as { screenPoint(p: number[]): number[]; renderer: { domElement: HTMLElement } };
    const r = v.renderer.domElement.getBoundingClientRect(), p = v.screenPoint([0, -4, z]);
    return [p[0]! + r.left, p[1]! + r.top] as const;
  }, z);
  await expect(async () => { await page.mouse.move(...await at(18)); await page.mouse.move(...await at(20)); await expect(thick).toHaveText(/^≈ (7\.9\d|8) mm$/, { timeout: 1000 }); }).toPass({ timeout: 30_000 });
  await expect(label).toHaveText(await thick.innerText());
  // Away from the model it goes, unless it was kept.
  await page.mouse.move(...await at(80));
  await expect(thick).toHaveCount(0);
  // Chosen anew it reads the part again: one move of the pointer meanwhile is answered as soon as that is done, without another.
  await desk.getByRole('button', { name: 'Distance' }).click();
  await expect(desk).toContainText('Click the first place');
  const [x, y] = await at(20);
  await desk.getByRole('button', { name: 'Arm or leg' }).press('Enter');
  await page.mouse.move(x, y);
  await expect(thick).toHaveText(/^≈ (7\.9\d|8) mm$/);
  await page.mouse.click(...await at(20));
  await expect(desk).toContainText('1 kept');
  await page.mouse.click(...await at(28));
  await expect(desk).toContainText('2 kept');
  await page.mouse.move(...await at(80));
  await expect(thick).toHaveText(/ mm$/);
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    expect(await desk.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    await page.screenshot({ path: `test-results/measure-around-${theme}.png` });
  }
  await desk.getByRole('button', { name: 'Remove the rings' }).click();
  await expect(thick).toHaveCount(0);
  await expect(label).toHaveCount(0);
});
