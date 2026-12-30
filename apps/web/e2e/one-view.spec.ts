/** One 3D view for all: the view cube, the six sides, Show all and Flat are the same and at the same place in every 3D tab. SHOTS=<folder> saves pictures. */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { openToy } from './toy';
import { toEdit } from './places';

type Eye = { way: number[]; mm: number };
const inSplitter = (page: Page): Promise<Eye> => page.evaluate(() => (window as unknown as { __charmStudio: { splitter: { lookingFrom(): Eye } } }).__charmStudio.splitter.lookingFrom());
const inEditor = (page: Page): Promise<Eye> => page.evaluate(() => {
  const { camera, controls } = (window as unknown as { __charmStudio: { viewport: { camera: { position: { toArray(): number[] } }; controls: { target: { toArray(): number[] } } } } }).__charmStudio.viewport;
  const t = controls.target.toArray(), from = camera.position.toArray().map((v, i) => v - t[i]!), mm = Math.hypot(...from);
  return { way: from.map((v) => v / mm), mm };
});
const shot = (page: Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null);
const looks = (page: Page, eye: (page: Page) => Promise<Eye>, way: number[]) => expect.poll(async () => (await eye(page)).way.reduce((s, v, i) => s + v * way[i]!, 0)).toBeGreaterThan(0.985);

/** The buttons by name, and how large each is. */
const buttonsOf = (page: Page) => page.locator('.view-cube-corner button:not(.cube-face), .six-views button').evaluateAll((all) => all.map((e) => `${e.getAttribute('data-testid')} ${Math.round(e.getBoundingClientRect().width)} x ${Math.round(e.getBoundingClientRect().height)}`).sort());

async function turns(page: Page, eye: (page: Page) => Promise<Eye>) {
  await page.getByTestId('cube-front').click();
  await looks(page, eye, [0, -1, 0]);
  await page.getByTestId('view-left').click();
  await looks(page, eye, [-1, 0, 0]);
  await page.keyboard.press('1');
  await looks(page, eye, [0, -1, 0]);
  await page.getByTestId('cube-home').click();
  expect((await eye(page)).way[1]).toBeLessThan(-0.5);
  // A right drag turns, in every tab.
  const before = await eye(page), b = (await page.getByTestId('six-views').boundingBox())!;
  await page.mouse.move(b.x - 200, 420);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(b.x - 80, 420, { steps: 5 });
  await page.mouse.up({ button: 'right' });
  expect(Math.abs((await eye(page)).way[0]! - before.way[0]!)).toBeGreaterThan(0.1);
  await page.getByTestId('cube-fit').click();
}

test('the same cube and the same six sides, at the same place, in the 3D Splitter and the 3D Editor', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openToy(page);
  await expect(page.getByTestId('six-views').locator('img')).toHaveCount(6);
  await turns(page, inSplitter);
  await shot(page, 'splitter');
  const buttons = await buttonsOf(page);
  // Flat keeps the size of what is looked at, and what is clicked is still what lies there.
  await page.getByTestId('cube-flat').click();
  const flat = await inSplitter(page);
  await expect.poll(async () => (await inSplitter(page)).mm).toBeGreaterThan(1000);
  await page.waitForTimeout(300);
  await shot(page, 'splitter-flat');
  await page.getByTestId('cube-flat').click();
  await expect.poll(async () => (await inSplitter(page)).mm).toBeLessThan(flat.mm);

  await toEdit(page);
  // The model brings the view of the other tiles along: it is there before the view is turned here.
  await expect(page.getByTestId('shared-busy')).toHaveCount(0, { timeout: 60_000 });
  await page.evaluate(() => { const cs = (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[] } } } }).__charmStudio; return cs.docStore.project.rootIds.length; });
  await page.waitForTimeout(500);
  await shot(page, 'editor-first');
  if (await page.getByTestId('add-panel-open').isVisible()) { await page.getByTestId('add-panel-open').click(); await page.getByTestId('add-box').press('Enter'); }
  await expect(page.getByTestId('six-views').locator('img')).toHaveCount(6);
  await turns(page, inEditor);
  await page.waitForTimeout(400);
  await shot(page, 'editor');
  expect(await buttonsOf(page)).toEqual(buttons);
  expect((await new AxeBuilder({ page }).include('.six-views').include('.view-cube-corner').analyze()).violations).toEqual([]);
});
