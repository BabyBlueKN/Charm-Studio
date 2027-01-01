/**
 * W-16b: the start pages for someone who has never used CAD. A first-time user (simple mode) makes a
 * set from a shape, a ready-made design, a picture and a name without opening "More options", and
 * gets exactly the set the same steps give in all-tools mode. docs/design/FRIENDLY_UI.md.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Browser, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { photoDefaults } from '@charm-studio/defaults';

test.use({ storageState: { cookies: [], origins: [] } });

const fixture = (n: string) => fileURLToPath(new URL(`../../../fixtures/artwork/${n}`, import.meta.url));
const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

type PageName = 'studio' | 'picture' | 'text';
interface Node { kind: string; id: string; name: string; visible: boolean; settings: unknown; stampId?: string; artwork?: { detail: unknown; silhouette: unknown; source: unknown; text: unknown } }

/** Fresh app in one mode, on a start page. The way to the page (welcome screen, menus) has its own tests. */
async function start(page: Page, mode: 'simple' | 'full', name: PageName, theme: 'light' | 'dark' = 'light') {
  await page.goto('/');
  await page.evaluate(([m, t]) => {
    localStorage.clear();
    // All tools opens in the 3D Editor, which makes cookie sets only with the cookie cutter steps on.
    localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t, ...(m === 'full' ? { stepsOpen: true } : {}) }));
    if (m === 'full') localStorage.setItem('charm-studio:mode', 'full');
  }, [mode, theme] as const);
  await page.reload();
  await page.waitForFunction(() => '__charmStudio' in window);
  await go(page, name);
}
async function go(page: Page, name: PageName) {
  await page.evaluate(async (id) => {
    const path = '/src/state/pages.ts';
    const m = (await import(/* @vite-ignore */ path)) as { openPage: (p: string) => void };
    m.openPage(id);
  }, name);
}

/** The same steps in all-tools mode, in a browser of their own (the first project would be offered back here). */
async function inAllTools(browser: Browser, name: PageName, steps: (p: Page) => Promise<void>) {
  const page = await browser.newPage({ baseURL: test.info().project.use.baseURL, viewport: { width: 1600, height: 900 } });
  try {
    await start(page, 'full', name);
    await steps(page);
    return await madeSet(page);
  } finally {
    await page.close();
  }
}

/** The finished set as it is in the document, without ids; fails if a part did not build. */
async function madeSet(page: Page) {
  await expect.poll(() => page.evaluate(() => (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[] } } } }).__charmStudio.docStore.project.rootIds.length), { timeout: 60_000 }).toBeGreaterThan(0);
  return page.evaluate(async () => {
    const cs = (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, Node> } }; kernel: { whenIdle: () => Promise<void> }; useApp: { getState: () => { results: Map<string, { error?: string; bounds?: { min: number[]; max: number[] } | null }> } } } }).__charmStudio;
    // Until every part is made and nothing has changed since: a part can still get its place after it is first made.
    let p = cs.docStore.project, results = cs.useApp.getState().results;
    for (let i = 0, still = 0; i < 600 && still < 5; i++) {
      await cs.kernel.whenIdle();
      const now = cs.docStore.project, r = cs.useApp.getState().results;
      still = now === p && r === results && now.rootIds.every((id) => !now.nodes[id]!.visible || r.has(id)) ? still + 1 : 0;
      p = now; results = r;
      await new Promise((ok) => setTimeout(ok, 100));
    }
    return p.rootIds.map((id) => {
      const n = p.nodes[id]!, r = cs.useApp.getState().results.get(id);
      return { kind: n.kind, name: n.name, visible: n.visible, settings: n.settings, artwork: n.artwork ?? null, error: r?.error ?? null, bounds: r?.bounds ?? null };
    });
  });
}

/** What a first-time user must not meet, and what must be there. */
async function expectFriendly(page: Page, testId = '.page .modal.simple') {
  const modal = page.locator(testId);
  const text = await modal.innerText();
  expect(text).not.toMatch(/deboss|emboss|footprint|backing|silhouette|contour|region|threshold|smoothing|kernel|profile|extrud|\bR23|\bV7|WedgeLock|3MF|geometry only/i);
  await expect(modal.locator('details.more-options[open]')).toHaveCount(0);
  // One main button.
  await expect(modal.locator('.btn-primary:visible')).toHaveCount(1);
}

test('a set from a shape in two clicks is the same set all-tools mode makes', async ({ page, browser }) => {
  await start(page, 'simple', 'studio');
  await page.getByTestId('studio-shape-heart').click();
  await expect(page.getByTestId('studio-create')).toBeEnabled();
  await expect(page.getByTestId('studio-create')).toHaveText('Make my cookie cutter');
  await expect(page.getByTestId('you-get')).toContainText('The stamp has a hole for a handle');
  await expect(page.getByTestId('studio-height')).toHaveCount(0);
  await expectFriendly(page);
  await page.getByTestId('studio-create').click();
  const simple = await madeSet(page);

  const full = await inAllTools(browser, 'studio', async (page) => {
    await page.getByTestId('studio-shape-heart').click();
    await expect(page.getByTestId('studio-create')).toBeEnabled();
    await page.getByTestId('studio-create').click();
  });
  expect(simple.map((n) => n.kind)).toEqual(['stamp', 'cutter']);
  expect(simple.filter((n) => n.error)).toEqual([]);
  expect(simple).toEqual(full);
});

test('a ready-made design becomes a set on the shape page, the same as through the picture import', async ({ page, browser }) => {
  await start(page, 'simple', 'studio');
  await page.getByTestId('studio-search').fill('easter');
  await expect(page.getByTestId('studio-shape-heart')).toHaveCount(0);
  await page.getByTestId('studio-search').fill('bunny');
  await page.getByTestId('studio-library-bunny').click();
  const t0 = Date.now();
  await expect(page.getByTestId('studio-picture-of')).toBeVisible();
  await expect(page.getByTestId('studio-create')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('studio-create').click();
  const simple = await madeSet(page);
  const ms = Date.now() - t0;
  console.log(`SIMPLE ready-made design to 3D: ${ms} ms`);
  expect(ms).toBeLessThan(10_000);
  expect(simple.filter((n) => n.error)).toEqual([]);

  // The Add panel's way: the design opens in the picture import.
  const full = await inAllTools(browser, 'picture', async (page) => {
    await page.evaluate(async () => {
      const paths = ['/src/state/pages.ts', '/src/state/cookieLibrary.ts'];
      const [pages, lib] = (await Promise.all(paths.map((p) => import(/* @vite-ignore */ p)))) as [{ openImport: (p: unknown) => void }, { libraryFile: (id: string) => Promise<File> }];
      pages.openImport({ file: await lib.libraryFile('bunny'), name: 'Bunny', longestMm: 65 });
    });
    await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
    await page.getByTestId('import-add').click();
  });
  expect(simple).toEqual(full);
});

test('a set from a picture: plain words, both previews, and the same set as all-tools mode', async ({ page, browser }) => {
  test.setTimeout(180_000);
  await start(page, 'simple', 'picture');
  await expect(page.getByTestId('import-drop')).toContainText('Drop a picture here');
  await expectFriendly(page);
  await page.getByTestId('import-file').setInputFiles(fixture('jumpsuit.jpg'));
  const t0 = Date.now();
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  const preview = Date.now() - t0;
  await expect(page.getByTestId('import-add')).toHaveText('Make my cookie cutter');
  await expect(page.getByTestId('import-notes')).toContainText('Some lines were too thin to print. We made them thicker.');
  await expect(page.getByTestId('import-summary')).toContainText('Your cookie will be 65 mm long');
  await expectFriendly(page);
  // The engine's own words are still there for who wants them.
  await page.getByTestId('import-notes-details').locator('summary').click();
  await expect(page.getByTestId('import-notes-details')).toContainText('because thin parts at its outer edge grew');
  const t1 = Date.now();
  await page.getByTestId('import-add').click();
  const simple = await madeSet(page);
  console.log(`SIMPLE jumpsuit: ready ${preview} ms, build ${Date.now() - t1} ms`);

  const full = await inAllTools(browser, 'picture', async (page) => {
    await page.getByTestId('import-file').setInputFiles(fixture('jumpsuit.jpg'));
    await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
    await page.getByTestId('import-add').click();
  });
  expect(simple.map((n) => n.kind)).toEqual(['stamp', 'cutter']);
  expect(simple.filter((n) => n.error)).toEqual([]);
  expect(simple).toEqual(full);
});

test('a set from a name, with the font shown in the user\'s own words', async ({ page, browser }) => {
  await start(page, 'simple', 'text');
  await expect(page.getByTestId('text-apply')).toBeEnabled();
  // The example is selected, so typing replaces it.
  await page.keyboard.type('Emma');
  await expect(page.getByTestId('text-content')).toHaveValue('Emma');
  await expect(page.getByTestId('font-but-lua')).toContainText('Emma');
  await expect(page.getByTestId('text-cookie-size')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('text-apply')).toBeEnabled();
  await expectFriendly(page);
  await page.getByTestId('text-apply').click();
  const simple = await madeSet(page);

  const full = await inAllTools(browser, 'text', async (page) => {
    await page.getByTestId('text-content').fill('Emma');
    await expect(page.getByTestId('text-summary')).toContainText(/\d+ ms$/, { timeout: 30_000 });
    await page.getByTestId('text-apply').click();
  });
  expect(simple.map((n) => n.kind)).toEqual(['stamp', 'cutter']);
  expect(simple.filter((n) => n.error)).toEqual([]);
  expect(simple).toEqual(full);
});

test('size, rub out and undo on a picture work without any technical setting', async ({ page }) => {
  test.setTimeout(180_000);
  await start(page, 'simple', 'picture');
  await page.getByTestId('import-file').setInputFiles(fixture('goat.png'));
  const ready = async () => expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  await ready();
  await page.getByTestId('import-longest-small').click();
  await expect(page.getByTestId('import-summary')).toContainText('50 mm long', { timeout: 60_000 });
  await ready();
  // Drawing a loop around the middle of the cookie rubs it out; undo puts it back.
  await page.getByTestId('import-tool-remove').click();
  const box = (await page.getByTestId('import-after').boundingBox())!;
  const at = (fx: number, fy: number) => [box.x + box.width * fx, box.y + box.height * fy] as const;
  const [first, ...rest] = [at(0.4, 0.4), at(0.6, 0.4), at(0.6, 0.6), at(0.4, 0.6)];
  await page.mouse.move(...first!);
  await page.mouse.down();
  for (const p of rest) await page.mouse.move(...p, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId('import-edit-undo')).toBeVisible();
  await ready();
  await page.getByTestId('import-edit-undo').click();
  await expect(page.getByTestId('import-edit-undo')).toHaveCount(0);
  await ready();
  // A setting changed in all-tools mode is kept and said, not silently dropped.
  await expect(page.getByTestId('hidden-settings')).toHaveCount(0);
  await page.getByTestId('more-options').locator('summary').click();
  await page.getByTestId('start-all-tools').click();
  await expect(page.getByTestId('import-longest')).toHaveValue('50');
  await page.getByTestId('import-background').selectOption('none');
  await page.evaluate(async () => {
    const path = '/src/state/uiMode.ts';
    ((await import(/* @vite-ignore */ path)) as { setUiMode: (m: string) => void }).setUiMode('simple');
  });
  await expect(page.getByTestId('hidden-settings')).toBeVisible();
});

test('a picture that cannot be used says so in plain words, with what to do', async ({ page }) => {
  await start(page, 'simple', 'picture');
  await page.getByTestId('import-file').setInputFiles({ name: 'blank.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>') });
  await expect(page.getByRole('alert')).toContainText('We could not find a drawing in this picture. Try one with clear, dark lines', { timeout: 30_000 });
  await expect(page.getByTestId('import-add')).toBeDisabled();
});

for (const theme of ['light', 'dark'] as const) {
  test(`the start pages fit 1024 × 768 and pass WCAG contrast (${theme})`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1024, height: 768 });
    const bad: string[] = [];
    const check = async (label: string) => {
      const r = await new AxeBuilder({ page }).include('.page .modal').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      bad.push(...r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`));
      const wide = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.page .modal, .import-controls, .studio-side, .gallery, .import-preview, .studio-preview, .size-picker, .modal-actions')]
        .filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className));
      bad.push(...wide.map((w) => `${label}: wider than its box: ${w}`));
      // The preview side never scrolls, and text is at least 12 px.
      const tall = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.import-preview, .studio-preview')].filter((e) => e.scrollHeight > e.clientHeight + 1).length);
      if (tall) bad.push(`${label}: the preview side scrolls`);
      const tiny = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.page .modal *')].filter((e) => e.offsetParent && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).map((e) => e.textContent!.slice(0, 30)));
      bad.push(...tiny.map((t) => `${label}: small text: ${t}`));
      const main = page.locator('.page .modal .btn-primary:visible');
      await expect(main).toBeInViewport({ ratio: 1 });
      expect((await main.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    };
    const options = page.getByTestId('more-options').locator('> summary');
    await start(page, 'simple', 'studio', theme);
    await page.getByTestId('studio-library-bunny').click();
    await expect(page.getByTestId('studio-create')).toBeEnabled({ timeout: 30_000 });
    await check('shape');
    await options.click();
    await check('shape, more options');
    await go(page, 'picture');
    await check('picture start');
    await page.getByTestId('import-file').setInputFiles(fixture('jumpsuit.jpg'));
    await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
    await check('picture');
    await options.click();
    await check('picture, more options');
    await go(page, 'text');
    await expect(page.getByTestId('text-cookie-size')).toBeVisible({ timeout: 30_000 });
    await check('text');
    await options.click();
    await check('text, more options');
    expect(bad).toEqual([]);
  });
}

test('a photo: says where it goes, how long it takes and how many tries, then the drawing becomes a set', async ({ page }) => {
  test.setTimeout(120_000);
  // The helper is pretended: nothing is sent and no image model runs.
  let sent: Record<string, unknown> = {};
  await page.route('**/__charm_status', (r) => r.fulfill({ json: { redraw: true } }));
  await page.route('**/__charm_redraw', (r) => {
    const body = r.request().postDataJSON() as { action: string };
    if (body.action === 'start') { sent = body; return r.fulfill({ json: { job: 'test' } }); }
    return r.fulfill({ json: { state: 'done', failed: [], items: [{ name: 'goat', image: readFileSync(fixture('goat.png')).toString('base64'), angle: 0, report: { rounds: 1, checked: true, pass: true, hard: [], soft: [] } }] } });
  });
  await page.addInitScript(() => localStorage.setItem('charm.mcp.pairing', 'pretend-pairing-code-for-this-test-only'));
  await start(page, 'simple', 'picture');
  const box = page.getByTestId('redraw-disclosure');
  await box.locator('summary').first().click();
  await expect(box).toContainText('Your photo goes to ChatGPT with your own ChatGPT sign-in. Each drawing uses some of your ChatGPT allowance.');
  await expect(box).toContainText('a few minutes for each cookie');
  await expect(box).toContainText('up to 3 rounds');
  await expect(page.getByTestId('redraw-basis')).toHaveCount(0);
  await expect(page.getByTestId('redraw-run')).toBeDisabled();
  // Colours are judged when they have finished fading.
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
  const r = await new AxeBuilder({ page }).include('.page .modal').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id} ${v.nodes[0]!.target.join(' ')}`)).toEqual([]);
  await page.getByTestId('redraw-photo').setInputFiles(fixture('goat.png'));
  await page.getByTestId('redraw-request').fill('the goat');
  await page.getByTestId('redraw-size').fill('70');
  await page.getByTestId('redraw-run').click();
  await expect(page.getByTestId('redraw-result')).toBeVisible({ timeout: 20_000 });
  expect(sent).toMatchObject({ provider: 'ChatGPT', longestMm: 70, request: 'the goat' });
  await page.getByTestId('redraw-use').click();
  await expect(page.getByTestId('import-summary')).toContainText('70 mm long', { timeout: 60_000 });
});

for (const [name, field, button, typed] of [['text', 'text-cap', 'text-apply', '9'], ['studio', 'studio-size', 'studio-create', '80'], ['picture', 'import-longest', 'import-add', '80']] as const)
  test(`typing a size and clicking the button straight away makes the cookie at that size (${name})`, async ({ page }) => {
    await start(page, name === 'studio' ? 'simple' : 'full', name);
    if (name === 'picture') await page.getByTestId('import-file').setInputFiles(fixture('goat.png'));
    const b = page.getByTestId(button);
    await expect(b).toBeEnabled({ timeout: 60_000 });
    await page.getByTestId(field).fill(typed);
    // One real click: the mouse goes down, the size box loses the focus, and the mouse comes up.
    const at = (await b.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(90);
    await page.mouse.up();
    const set = await madeSet(page);
    expect(set.filter((n) => n.error)).toEqual([]);
    const stamp = set.find((n) => n.kind === 'stamp')!, box = stamp.bounds!;
    if (name === 'text') expect((stamp.artwork!.text as { capHeightMm: number }).capHeightMm).toBe(9);
    else expect(Math.max(box.max[0]! - box.min[0]!, box.max[1]! - box.min[1]!)).toBeCloseTo(80, 1);
  });

test('without a photo helper the page says what to install, and a drawing can still be chosen', async ({ page }) => {
  await page.route('**/__charm_status', r => r.fulfill({ json: { redraw: false, redrawProviders: [] } }));
  await page.addInitScript(() => localStorage.setItem('charm.mcp.pairing', 'pretend-pairing-code-for-this-test-only'));
  await start(page, 'simple', 'picture');
  await page.getByTestId('redraw-disclosure').locator('summary').first().click();
  const none = page.getByTestId('redraw-unavailable');
  await expect(none).toContainText('No photo helper found.');
  await none.getByLabel('How to set up photo redraw').click();
  await expect(none.getByText('Install Codex or Claude Code on this computer and sign in.')).toBeVisible();
  await expect(page.getByTestId('redraw-provider')).toHaveCount(0);
  await expect(page.getByTestId('import-choose')).toBeEnabled();
});

test('photo helpers remember the choice, disclose the recipient and use the only helper', async ({ page }) => {
  let providers = ['ChatGPT', 'Claude'];
  let result = { pass: false, hard: ['Two lines are too close.'], soft: [] as string[] };
  let sent: Record<string, unknown> | undefined, finished: Record<string, unknown> | undefined;
  await page.route('**/__charm_status', r => r.fulfill({ json: { redraw: true, redrawProviders: providers } }));
  await page.route('**/__charm_redraw', r => {
    const body = r.request().postDataJSON();
    if (body.action === 'start') { sent = body; return r.fulfill({ json: { job: 'fake' } }); }
    if (body.action === 'finish') {
      finished = body;
      return r.fulfill({ json: { name: '', image: '', angle: 0, report: { rounds: 1, checked: false, measured: true, ...result } } });
    }
    return r.fulfill({ json: { state: 'done', svg: 'Here it is\n<svg viewBox="0 0 100 100"><defs><clipPath id="c"><rect x="-50" y="-50" width="100" height="100"/></clipPath></defs><g clip-path="url(#c)" transform="translate(50 50)"><circle r="40" fill="none" stroke="black" stroke-width="2"/><path d="M0 0 L10 10" stroke="black"/></g></svg>' } });
  });
  await page.addInitScript(() => localStorage.setItem('charm.mcp.pairing', 'pretend-pairing-code-for-this-test-only'));
  await start(page, 'simple', 'picture');
  const open = () => page.getByTestId('redraw-disclosure').locator('summary').first().click();
  await open();
  const select = page.getByTestId('redraw-provider');
  await select.selectOption('Claude');
  await page.reload();
  await page.waitForFunction(() => '__charmStudio' in window);
  await go(page, 'picture');
  await open();
  await expect(select).toHaveValue('Claude');
  await expect(page.getByText('Your photo goes to Claude with your own Claude sign-in. Each drawing uses some of your Claude allowance.')).toBeVisible();
  await expect(page.getByTestId('redraw-untried')).toContainText('not been tried with a real photo yet');
  await expect(page.getByTestId('redraw-reference')).toHaveCount(0);
  await page.getByTestId('redraw-photo').setInputFiles(fixture('goat.png'));
  await page.getByTestId('redraw-request').fill('the goat');
  expect(sent).toBeUndefined();
  await page.getByTestId('redraw-run').click();
  const img = page.getByTestId('redraw-result');
  await expect(img).toBeVisible();
  expect(sent).toMatchObject({ provider: 'Claude' });
  expect(sent).not.toHaveProperty('reference');
  // The picture made here goes back to be kept and measured, and the page says what came of it.
  expect(finished).toMatchObject({ job: 'fake', image: expect.stringMatching(/^iVBORw0KGgo/) });
  await expect(page.getByTestId('redraw-report')).toContainText('Two lines are too close.');
  expect(await img.evaluate(async el => {
    const image = el as HTMLImageElement;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 100;
    const g = canvas.getContext('2d')!;
    g.drawImage(image, 0, 0, 100, 100);
    return [g.getImageData(0, 0, 1, 1).data[0], g.getImageData(50, 10, 1, 1).data[0]];
  })).toEqual([255, 0]);
  await expect(page.getByTestId('redraw-use')).toBeEnabled();
  // Wide gaps do not mean that thin lines are fine too.
  result = { pass: true, hard: [], soft: ['1 line is thinner than 0.8 mm.'] };
  await page.getByTestId('redraw-run').click();
  await expect(page.getByTestId('redraw-report')).toContainText('Only the gaps between the lines were judged. They are wide enough to print. Look at the style notes too.');
  providers = ['ChatGPT'];
  await page.reload();
  await page.waitForFunction(() => '__charmStudio' in window);
  await go(page, 'picture');
  await open();
  await expect(page.getByText('Your photo goes to ChatGPT', { exact: false })).toBeVisible();
  await expect(page.getByTestId('redraw-untried')).toHaveCount(0);
  await expect(select).toHaveCount(0);
});

test('photo SVG filter rejects active, external, broken and oversized content', async ({ page }) => {
  await page.goto('/');
  const accepted = await page.evaluate(async () => {
    const path = '/src/ai/redrawSvg.ts';
    const { cleanDrawing } = await import(/* @vite-ignore */ path);
    const bad = [
      '<script>alert(1)</script>', '<foreignObject/>', '<image href="x"/>', '<use href="#x"/>',
      '<style>@import "x"</style>', '<g onclick="alert(1)"/>', '<g style="fill:red"/>',
      '<path fill="url(https://invalid.example/x)"/>', '<g clip-path="url(//x)"/>',
      '<g clip-path="url(#missing)"/>', '<g transform="scale(1e99)"/>', '<g>',
      '<clipPath id="c"><g clip-path="url(#c)"/></clipPath>', '<path d="M1 2"/>'.repeat(600),
      '<g>'.repeat(30) + '</g>'.repeat(30), ' '.repeat(100_000), '<animate/>', '<?xml-stylesheet href="x"?>',
      '<a href="x"><path d="M1 2"/></a>', '<path href="x" d="M1 2"/>', '<title><script/></title>', '<path d="M1 2" mask="url(#m)"/>',
      '<path d="M1 2" stroke="#777"/>', '<path d="M1 2" stroke="rgb(200,0,0)"/>', '<path d="M1 2" opacity="0.3"/>', '<path d="M1 2" stroke-width="2mm"/>', '&own;',
      '<path d="M1 2" paint-order="stroke"/>', '<g transform-box="fill-box"/>', '<g transform-origin="1e99 0"/>', '<g transform-origin="calc(1px) 0"/>',
      '<g color="red"><path d="M1 2" fill="currentColor"/></g>', '<g fill="currentColor"><path d="M1 2" color="red"/></g>', '<path d="M1 2" systemLanguage="fr"/>',
    ];
    return bad.filter(part => {
      try { cleanDrawing('<svg viewBox="0 0 100 100"><circle r="2"/>' + part + '</svg>'); return true; }
      catch { return false; }
    });
  });
  expect(accepted).toEqual([]);
});

test('photo SVG filter leaves harmless extras out and still draws the picture', async ({ page }) => {
  await page.goto('/');
  const failed = await page.evaluate(async () => {
    const path = '/src/ai/redrawSvg.ts';
    const { cleanDrawing, drawingPng } = await import(/* @vite-ignore */ path);
    const box = 'viewBox="0 0 100 100"', dot = '<circle cx="50" cy="50" r="20"/>';
    const good: Record<string, string> = {
      plain: `<svg ${box}>${dot}</svg>`,
      version: `<svg ${box} version="1.1">${dot}</svg>`,
      'width in percent': `<svg ${box} width="100%" height="100%">${dot}</svg>`,
      'width in px': `<svg ${box} width="500px" height="500px">${dot}</svg>`,
      'width in mm': `<svg ${box} width="80mm" height="80mm">${dot}</svg>`,
      'px without a viewBox': `<svg width="100px" height="100px">${dot}</svg>`,
      preserveAspectRatio: `<svg ${box} preserveAspectRatio="xMidYMid meet">${dot}</svg>`,
      'xmlns:xlink': `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ${box}>${dot}</svg>`,
      'class on a group': `<svg ${box}><g class="lines" id="left ear" data-part="1">${dot}</g></svg>`,
      title: `<svg ${box} role="img" aria-label="Bear"><title>Bear &amp; bow</title>${dot}</svg>`,
      desc: `<svg ${box}><desc>A bear</desc>${dot}</svg>`,
      'stroke-width in px': `<svg ${box}><circle cx="50" cy="50" r="20" stroke="black" stroke-width="2px"/></svg>`,
      '#111': `<svg ${box}><circle cx="50" cy="50" r="20" fill="#111"/></svg>`,
      'rgb(0,0,0)': `<svg ${box}><circle cx="50" cy="50" r="20" fill="rgb(0,0,0)"/></svg>`,
      'white ground in percent': `<svg ${box}><rect width="100%" height="100%" fill="#fefefe"/>${dot}</svg>`,
      'nothing see-through': `<svg ${box} opacity="1"><circle cx="50" cy="50" r="20" stroke-dasharray="none"/></svg>`,
    };
    const wrong: string[] = [];
    for (const [name, svg] of Object.entries(good)) {
      try {
        const clean: string = cleanDrawing(svg);
        if (/version|preserve|xlink|class|title|desc|role|aria|data-|px|mm|#|rgb|opacity|dash/.test(clean)) wrong.push(name + ': kept an extra: ' + clean);
        const picture = await createImageBitmap(await drawingPng(svg)), canvas = document.createElement('canvas');
        canvas.width = canvas.height = 100;
        const g = canvas.getContext('2d')!;
        g.drawImage(picture, 0, 0, 100, 100);
        const at = (x: number, y: number) => g.getImageData(x, y, 1, 1).data[0]!;
        if (at(50, 50) > 5 || at(5, 5) < 250 || at(50, 20) < 250) wrong.push(`${name}: drawn wrongly (${at(50, 50)}, ${at(5, 5)}, ${at(50, 20)})`);
      } catch (e) { wrong.push(name + ': ' + String(e)); }
    }
    return wrong;
  });
  expect(failed).toEqual([]);
});

test('photo SVG filter draws what is turned, mirrored or in the current color as it was meant', async ({ page }) => {
  await page.goto('/');
  const changed = await page.evaluate(async () => {
    const path = '/src/ai/redrawSvg.ts';
    const { drawingPng } = await import(/* @vite-ignore */ path);
    const bar = '<rect x="20" y="40" width="50" height="8"', ear = '<path d="M10 10 L30 10 L20 35 Z"/>';
    const drawings: Record<string, string> = {
      'a turned bar': `${bar} transform="rotate(40)" transform-origin="50 50"/>`,
      'a turned bar, in px': `${bar} transform="rotate(40)" transform-origin="50px 50px"/>`,
      'a turned bar, by words': `${bar} transform="rotate(40)" transform-origin="center"/>`,
      'a mirrored ear': `${ear}<g transform="scale(-1 1)" transform-origin="50% 50%">${ear}</g>`,
      'a usual box and order': `<g transform-box="view-box" paint-order="normal">${bar} transform="rotate(20)" transform-origin="50 50" stroke="black" stroke-width="4" fill="white"/></g>`,
      'white from the group': `<rect width="100" height="100"/><g color="white">${bar} fill="currentColor"/></g>`,
      'black nearer than white': `<g color="white"><g color="#000">${bar} fill="currentColor"/></g></g>`,
      'white as the group has it': `<rect width="100" height="100"/><g color="white">${bar} color="inherit" fill="currentColor"/></g>`,
      'white on a part, the current color on its group': `<rect width="100" height="100"/><g fill="currentColor" stroke="currentColor" stroke-width="3"><circle cx="75" cy="75" r="15" color="black" stroke="white"/>${bar} color="white"/></g>`,
      'a color that nothing uses': `<g color="red">${bar}/></g>`,
    };
    const points = async (svg: Blob) => {
      const img = new Image();
      img.src = URL.createObjectURL(svg);
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 512;
      const g = canvas.getContext('2d')!;
      g.fillStyle = 'white';
      g.fillRect(0, 0, 512, 512);
      g.drawImage(img, 0, 0, 512, 512);
      return g.getImageData(0, 0, 512, 512).data;
    };
    const wrong: string[] = [];
    for (const [name, inside] of Object.entries(drawings)) {
      try {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="512" height="512">${inside}</svg>`;
        const meant = await points(new Blob([svg], { type: 'image/svg+xml' })), drawn = await points(await drawingPng(svg));
        // The picture is made larger and small again, so only the soft edge of a line may differ a little.
        let other = 0, dark = 0;
        for (let i = 0; i < meant.length; i += 4) { if (Math.abs(meant[i]! - drawn[i]!) > 128) other++; if (meant[i]! < 128) dark++; }
        if (other > 20 || !dark) wrong.push(`${name}: ${other} points differ, ${dark} are dark`);
      } catch (e) { wrong.push(name + ': ' + String(e)); }
    }
    return wrong;
  });
  expect(changed).toEqual([]);
});

test('a large photo is made small enough before it is sent, a small one keeps its size', async ({ page }) => {
  await page.goto('/');
  const got = await page.evaluate(async () => {
    const path = '/src/ai/sendPhoto.ts';
    const { readyPhoto } = await import(/* @vite-ignore */ path);
    // Noise is what a picture format makes least smaller.
    const photo = async (w: number, h: number, type: string) => {
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const g = canvas.getContext('2d')!, d = g.createImageData(w, h);
      let seed = 1;
      for (let i = 0; i < d.data.length; i++) { seed = (seed * 48271) % 2147483647; d.data[i] = i % 4 === 3 ? 255 : seed & 255; }
      g.putImageData(d, 0, 0);
      return new Promise<Blob>(done => canvas.toBlob(b => done(b!), type, 1));
    };
    const read = async (file: Blob, limits?: object) => {
      const r = await readyPhoto(file, limits), data = Uint8Array.from(atob(r.image), c => c.charCodeAt(0));
      const image = await createImageBitmap(new Blob([data], { type: r.type }));
      return { type: r.type, w: image.width, h: image.height, bytes: data.length };
    };
    return {
      large: await read(await photo(3200, 1600, 'image/jpeg')),
      small: await read(await photo(300, 200, 'image/png')),
      heavy: await read(await photo(300, 200, 'image/png'), { sendSide: 300, sendBytes: 20_000 }),
      broken: await readyPhoto(new Blob(['no photo'], { type: 'image/png' })).then(() => '', (e: Error) => e.message),
    };
  });
  expect(got.large.type).toBe('image/jpeg');
  expect(got.large.w).toBeLessThanOrEqual(photoDefaults.sendSide);
  expect(got.large.w / got.large.h).toBeCloseTo(2, 1);
  expect(got.large.bytes).toBeLessThanOrEqual(photoDefaults.sendBytes);
  expect(got.small).toMatchObject({ type: 'image/png', w: 300, h: 200 });
  expect(got.heavy.type).toBe('image/jpeg');
  expect(got.heavy.w).toBeLessThan(300);
  expect(got.heavy.bytes).toBeLessThanOrEqual(20_000);
  expect(got.broken).toContain('cannot be opened');
});
