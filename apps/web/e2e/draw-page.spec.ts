/** Drawing in the whole window (W-63, slice 4): the page, dragging, and that a drawing stays with its design. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openSketch } from './ribbon';

const errors: string[] = [];
async function start(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toHaveText(/^(Kernel ready|Ready)/, { timeout: 60_000 });
}
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

const id = (page: Page, name: string) => page.getByTestId(name);
const px = (page: Page, x: number, y: number) => id(page, 'sketch-canvas').evaluate((svg: SVGSVGElement, [x, y]) => {
  const p = svg.createSVGPoint();
  p.x = x!; p.y = -y!;
  const q = p.matrixTransform(svg.getScreenCTM()!);
  return [q.x, q.y] as [number, number];
}, [x, y]);
const click = async (page: Page, ...pts: Array<[number, number]>) => { for (const p of pts) await page.mouse.click(...(await px(page, ...p))); };
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await px(page, ...from), b = await px(page, ...to);
  await page.mouse.move(...a);
  await page.mouse.down();
  await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  await page.mouse.move(...b);
  await page.mouse.up();
  await expect(id(page, 'sk-status')).not.toContainText('Moving');
}
const lines = (page: Page) => page.locator('[data-testid="sketch-canvas"] .sk-ent');
const line = (page: Page, name: string) => page.locator(`[data-testid="sketch-canvas"] .sk-ent[data-id="${name}"]`).evaluate((l) => ['x1', 'y1', 'x2', 'y2'].map((k, i) => Number(l.getAttribute(k)) * (i % 2 ? -1 : 1) + 0));
const close = (...v: number[]) => v.map((x) => expect.closeTo(x, 5));
const view = async (page: Page) => JSON.parse((await id(page, 'sketch-canvas').getAttribute('data-view'))!) as { cx: number; cy: number; span: number };
const HOUSE: Array<[number, number]> = [[0, 0], [30, 0], [30, 20], [15, 30], [0, 20]];
const tabs = (page: Page) => page.getByTestId('doc-tab');

test('the list of shapes: a row for each, one in amber, and pointing at it lights the shape up', async ({ page }) => {
  await start(page);
  await openSketch(page, 'sketch');
  await expect(id(page, 'sk-start')).toContainText('Click to put down corners.');
  await expect(id(page, 'sk-shape')).toHaveCount(0);
  await click(page, ...HOUSE);
  await expect(id(page, 'sk-start')).toHaveCount(0);
  await expect(id(page, 'sk-shape')).toHaveText(['Not closed yet']);
  await id(page, 'sk-close').click();
  await expect(id(page, 'sk-shape')).toHaveText(['Shape 1']);
  await id(page, 'sk-tool-rect').click();
  await click(page, [10, 5], [20, 12]);
  await id(page, 'sk-tool-circle').click();
  await click(page, [45, 10], [50, 10]);
  await expect(id(page, 'sk-shape')).toHaveText(['Shape 1with a hole', 'Circle']);

  await id(page, 'sk-shape').first().hover();
  await expect(id(page, 'sk-lit')).toBeAttached();
  await expect(page.locator('.sk-ent.over')).toHaveCount(9);
  await id(page, 'sk-tool-select').hover();
  await expect(id(page, 'sk-lit')).toHaveCount(0);

  // Chosen from the list, its hole is sized with it. Undo works with the focus still in the field.
  await id(page, 'sk-shape').first().click();
  await expect(id(page, 'sk-shape').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(id(page, 'sk-shape-size')).toContainText('The chosen shape');
  const wide = id(page, 'sk-wide');
  await wide.fill('60');
  await wide.press('Enter');
  await expect.poll(() => line(page, 'l6')).toEqual(close(20, 10, 40, 10));
  await expect(wide).toBeFocused();
  await page.keyboard.press('Control+z');
  await expect.poll(() => line(page, 'l6')).toEqual(close(10, 5, 20, 5));
  await expect(wide).toHaveValue('30');
  // A number that is being typed keeps its own undo.
  await wide.pressSequentially('44');
  await page.keyboard.press('Control+z');
  await expect(id(page, 'sk-shape')).toHaveCount(2);
  await wide.press('Escape');
  // The hole alone, by one of its lines.
  await click(page, [12, 5]);
  await expect(id(page, 'sk-shape-size')).toContainText('The chosen hole');
});

test('Change drags a line and a whole shape; the space bar, the right button and the wheel move the picture', async ({ page }) => {
  await start(page);
  await openSketch(page, 'sketch');
  await id(page, 'sk-tool-rect').click();
  await click(page, [0, 0], [30, 20], [10, 5], [20, 12]);
  await id(page, 'sk-tool-select').click();
  // The top goes up; the sides stay upright.
  await drag(page, [6, 20], [6, 25]);
  await expect.poll(() => line(page, 'l3')).toEqual(close(30, 25, 0, 25));
  // A shape from its inside, with its hole. One step back.
  await drag(page, [5, 15], [12, 18]);
  await expect.poll(() => line(page, 'l1')).toEqual(close(7, 3, 37, 3));
  expect(await line(page, 'l5')).toEqual(close(17, 8, 27, 8));
  await expect(id(page, 'sk-shape').first()).toHaveAttribute('aria-pressed', 'true');
  await id(page, 'undo').click();
  await expect.poll(() => line(page, 'l1')).toEqual(close(0, 0, 30, 0));
  // The hole alone, from its inside.
  await drag(page, [15, 8], [15, 10]);
  await expect.poll(() => line(page, 'l5')).toEqual(close(10, 7, 20, 7));
  expect(await line(page, 'l1')).toEqual(close(0, 0, 30, 0));

  // Sliding changes no line, and the click after it chooses nothing.
  const before = await view(page), sliding = async (button: 'left' | 'right') => {
    const [x, y] = await px(page, 50, 10);
    await page.mouse.move(x, y);
    await page.mouse.down({ button });
    await page.mouse.move(x - 60, y - 30);
    await page.mouse.up({ button });
  };
  await sliding('right');
  const one = await view(page);
  expect(one.cx).toBeGreaterThan(before.cx + 1);
  expect(one.cy).toBeLessThan(before.cy - 1);
  await id(page, 'sk-tool-line').click();
  await page.keyboard.down('Space');
  await sliding('left');
  await page.keyboard.up('Space');
  expect((await view(page)).cx).toBeGreaterThan(one.cx + 1);
  await expect(lines(page)).toHaveCount(8);
  await expect(page.locator('.sk-pt')).toHaveCount(8);
  await expect(page.locator('.ctx-menu')).toHaveCount(0);
  await page.mouse.wheel(0, 300);
  await expect.poll(async () => (await view(page)).span).toBeGreaterThan(one.span);
  const span = (await view(page)).span;
  await id(page, 'sk-zoom-in').click();
  expect((await view(page)).span).toBeLessThan(span);

  // A pinned shape stays, and it is said.
  await id(page, 'sk-fit').click();
  await id(page, 'sk-tool-select').click();
  await click(page, [0, 0]);
  await id(page, 'sk-more').click();
  await id(page, 'sk-c-fixed').click();
  await drag(page, [5, 15], [12, 18]);
  await expect(id(page, 'sk-message')).toContainText('This is pinned');
  expect(await line(page, 'l1')).toEqual(close(0, 0, 30, 0));
});

test('changing a drawing: left half done it is kept beside the part, goes with the later sizes of the part, and is saved', async ({ page }) => {
  await start(page);
  await openSketch(page, 'sketch');
  await id(page, 'sk-tool-rect').click();
  await click(page, [0, 0], [30, 20]);
  await id(page, 'sketch-save').click();
  const part = () => page.evaluate(() => Object.values(window.__charmStudio!.docStore!.project.nodes)[0] as unknown as { sketch: { entities: unknown[] }; operation: { depthMm: number } });
  await id(page, 'edit-sketch').click();
  await id(page, 'sk-tool-circle').click();
  await click(page, [15, 10], [18, 10]);
  await id(page, 'sketch-close').click();
  expect((await part()).sketch.entities).toHaveLength(4);
  await id(page, 'sketch-depth').fill('7');
  await id(page, 'sketch-depth').press('Enter');
  await id(page, 'edit-sketch').click();
  await expect(lines(page)).toHaveCount(5);
  await expect(id(page, 'op-depth')).toHaveValue('7');
  await id(page, 'sketch-clear').click();
  await expect(lines(page)).toHaveCount(4);
  await id(page, 'undo').click();
  await id(page, 'sketch-save').click();
  await expect(id(page, 'sketch-dialog')).toHaveCount(0);
  expect((await part()).sketch.entities).toHaveLength(5);
  expect((await part()).operation.depthMm).toBe(7);
  // Saved: nothing is waiting any more.
  await id(page, 'edit-sketch').click();
  await expect(id(page, 'undo')).toBeDisabled();
});

test('a drawing on a side of a part keeps its place, whatever is built on meanwhile and over a reload', async ({ page }) => {
  await start(page);
  const plane = (z: number | null) => page.evaluate((z) => {
    const { commands, docStore } = window.__charmStudio as unknown as { docStore: unknown; commands: { setWorkplane: (d: unknown, w: unknown) => void } };
    commands.setWorkplane(docStore, z === null ? null : { origin: [0, 0, z], normal: [0, 0, 1], xDir: [1, 0, 0] });
  }, z);
  await page.evaluate(() => (window.__charmStudio!.actions as unknown as { addPrimitive: (k: string) => Promise<unknown> }).addPrimitive('box'));
  await plane(12);
  await openSketch(page, 'sketch');
  await click(page, [0, 0], [30, 0], [30, 20]);
  await id(page, 'sketch-close').click();
  await plane(null);
  await page.waitForFunction(() => !!(window.__charmStudio!.useApp as unknown as { getState: () => { autosavedAt: string | null } }).getState().autosavedAt);
  await page.reload();
  await expect(id(page, 'sketch-sketch')).toContainText('Go on drawing', { timeout: 60_000 });
  // Left with Back, so it does not open by itself.
  await expect(id(page, 'sketch-dialog')).toHaveCount(0);
  await id(page, 'sketch-sketch').click();
  await id(page, 'sk-close').click();
  await id(page, 'sketch-save').click();
  const made = await page.evaluate(() => (Object.values(window.__charmStudio!.docStore!.project.nodes) as unknown as { kind: string; transform: { position: number[] } }[]).find((n) => n.kind === 'sketch')!.transform.position);
  // Where it lies on the plate is up to the plate: a new part gets a free spot there.
  expect(made[2]).toBe(12);
  await expect(id(page, 'sketch-start')).toHaveCount(0);
});

test.describe('in the Cookie Cutter, for the first time', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('Back, another workspace and a reload: the drawing is there again, also with a line that was not finished', async ({ page }) => {
    await start(page);
    await id(page, 'welcome-draw').click();
    await click(page, ...HOUSE);
    await id(page, 'sketch-close').click();
    await expect(id(page, 'welcome-draw')).toContainText('Go on drawing');
    await id(page, 'welcome-draw').click();
    // Drawing goes on from the last corner.
    await click(page, [0, 0]);
    await expect(id(page, 'sk-status')).toHaveText('The shape is closed.');
    await id(page, 'undo').click();
    await expect(lines(page)).toHaveCount(4);

    // Its design has a tab of its own here; the other workspace starts empty.
    await id(page, 'tab-editor').click();
    await expect(id(page, 'sketch-dialog')).toHaveCount(0);
    await id(page, 'tab-sketch').click();
    await expect(id(page, 'sketch-sketch')).toContainText('Draw a shape');
    await id(page, 'tab-cookie').click();
    await expect(lines(page)).toHaveCount(4);

    await page.reload();
    await expect(lines(page)).toHaveCount(4, { timeout: 60_000 });
    await expect(id(page, 'sk-status')).toHaveText('Not closed yet.');
    await id(page, 'sk-close').click();
    await id(page, 'sketch-save').click();
    await id(page, 'studio-create').click();
    await expect(id(page, 'studio-create')).toHaveCount(0);
    // Made: nothing is left of it, also after a reload.
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('charm-studio:drawing:')))).toEqual([]);
  });

  test('two designs with a drawing each: each tab shows its own, also after a reload, and closing one asks', async ({ page }) => {
    await start(page);
    await id(page, 'welcome-draw').click();
    await click(page, ...HOUSE);
    await id(page, 'doc-new').click();
    await expect(tabs(page)).toHaveCount(2);
    await expect(id(page, 'sketch-dialog')).toHaveCount(0);
    await expect(id(page, 'welcome-draw')).toContainText('Draw a shape');
    await id(page, 'welcome-draw').click();
    await expect(id(page, 'sk-status')).toHaveText('Nothing drawn yet.');
    await id(page, 'sk-tool-circle').click();
    await click(page, [20, 10], [30, 10]);
    const name = (i: number) => tabs(page).nth(i).getByTestId('doc-name');
    await name(0).click();
    await expect(lines(page)).toHaveCount(4);
    await name(1).click();
    await expect(lines(page)).toHaveCount(1);

    await page.reload();
    await expect(tabs(page)).toHaveCount(2, { timeout: 60_000 });
    await expect(lines(page)).toHaveCount(1);
    await name(0).click();
    await expect(lines(page)).toHaveCount(4);

    // The page with the size belongs to its own design as well.
    await id(page, 'sk-close').click();
    await id(page, 'sketch-save').click();
    await expect(id(page, 'studio-drawn')).toBeVisible();
    await name(1).click();
    await id(page, 'sketch-close').click();
    await id(page, 'welcome-shape').click();
    await expect(id(page, 'studio')).toBeVisible();
    await expect(id(page, 'studio-drawn')).toHaveCount(0);

    let asked = '';
    page.once('dialog', (d) => { asked = d.message(); void d.dismiss(); });
    await tabs(page).nth(1).getByTestId('doc-close').click();
    await expect.poll(() => asked).toContain('A drawing in it is not finished');
    await expect(tabs(page)).toHaveCount(2);
    page.once('dialog', (d) => void d.accept());
    await tabs(page).nth(1).getByTestId('doc-close').click();
    await expect(tabs(page)).toHaveCount(1);
  });

  test('a window that was closed with only a drawing in it: the next one has it', async ({ context, page }) => {
    await start(page);
    await id(page, 'welcome-draw').click();
    await click(page, ...HOUSE);
    await page.close({ runBeforeUnload: true });
    const next = await context.newPage();
    await start(next);
    await expect(lines(next)).toHaveCount(4);
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`it fits small windows and is accessible, in ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 1024, height: 640 });
      await start(page);
      const look = async (state: string) => {
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect.soft(violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary])), state).toEqual([]);
        const out = await page.evaluate(() => {
          const shown = [...document.querySelectorAll<HTMLElement>('[data-testid="sketch-dialog"] button, [data-testid="sketch-dialog"] input')].filter((b) => b.checkVisibility({ visibilityProperty: true }) && !b.closest('.draw-side, .sk-sizes'));
          return { wide: document.documentElement.scrollWidth - innerWidth, cut: shown.filter((b) => { const r = b.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || b.scrollWidth > b.clientWidth + 1; }).map((b) => b.dataset.testid ?? b.textContent) };
        });
        expect.soft(out, state).toEqual({ wide: 0, cut: [] });
        // The drawing keeps at least half the height.
        const box = (await id(page, 'sketch-canvas').boundingBox())!;
        expect.soft(box.height / page.viewportSize()!.height, state).toBeGreaterThan(0.5);
      };
      await id(page, 'welcome-draw').click();
      await look('empty cookie drawing');
      await click(page, ...HOUSE);
      await look('open line');
      await id(page, 'sketch-close').click();
      await id(page, 'tab-editor').click();
      await id(page, 'tab-sketch').click();
      await id(page, 'sketch-sketch').click();
      await id(page, 'sk-tool-rect').click();
      await click(page, [0, 0], [30, 20]);
      await id(page, 'sk-shape').click();
      await look('a shape chosen');
      await id(page, 'sk-more').click();
      await look('More open');
      await page.setViewportSize({ width: 900, height: 640 });
      await look('900 wide');
      await page.setViewportSize({ width: 880, height: 640 });
      await expect(id(page, 'sk-shape')).toBeHidden();
      await look('narrower: the list is behind a button');
      await id(page, 'sk-side').click();
      await expect(id(page, 'sk-shape')).toBeVisible();
    });
  }

  test('by keyboard: the tools, the list and Back are reached with Tab, and the focus goes back', async ({ page }) => {
    await start(page);
    const to = async (name: string) => {
      for (let i = 0; i < 80; i++) {
        if (await id(page, name).first().evaluate((el) => el === document.activeElement)) return;
        await page.keyboard.press('Tab');
      }
      throw new Error(`Cannot tab to ${name}`);
    };
    await to('welcome-draw');
    await page.keyboard.press('Enter');
    await to('sk-tool-rect');
    // The space bar still presses a button that has the focus.
    await page.keyboard.press('Space');
    await expect(id(page, 'sk-tool-rect')).toHaveAttribute('aria-pressed', 'true');
    await expect(id(page, 'sk-tool-rect')).toBeFocused();
    await click(page, [0, 0], [30, 20]);
    await to('sk-shape');
    await expect(id(page, 'sk-lit')).toBeAttached();
    await page.keyboard.press('Enter');
    await expect(id(page, 'sk-shape')).toHaveAttribute('aria-pressed', 'true');
    // Escape does not close a page with a drawing on it.
    for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
    await expect(id(page, 'sketch-dialog')).toBeVisible();
    await to('sketch-close');
    await page.keyboard.press('Enter');
    await expect(id(page, 'welcome-draw')).toBeFocused();
  });
});
