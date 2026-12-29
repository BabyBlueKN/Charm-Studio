/** W-16a: a first-time user, in simple mode: the welcome screen, a ready-made shape, a finished set; then the 3D Editor and back. */
import { openInEditor } from './openIn';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { toEdit, toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 768 } });

const ready = (page: Page) => expect(page.getByTestId('kernel-status')).toContainText('Ready', { timeout: 60_000 });

/** Words that FRIENDLY_UI.md keeps out of simple mode, in the parts W-16a owns. */
const TECHNICAL = /kernel|geometry|autosave|workplane|rotate|transform|duplicate|export|3mf|artwork|debossing|entities|\bedge\b|indexeddb/i;

async function scan(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

/** The bars hold everything they show: nothing cut off, nothing on top of its neighbour. */
async function expectBarsFit(page: Page) {
  const bad = await page.evaluate(() => {
    const out: string[] = [];
    for (const sel of ['.toolbar', '.flowbar ol', '.tool-rail', '.statusbar', '.welcome']) {
      const bar = document.querySelector<HTMLElement>(sel);
      if (bar && bar.scrollWidth > bar.clientWidth + 1) out.push(`${sel} ${bar.scrollWidth} > ${bar.clientWidth}`);
    }
    const kids = [...document.querySelectorAll<HTMLElement>('.toolbar > *')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
    kids.forEach((r, i) => { if (i && r.left < kids[i - 1]!.right - 0.5) out.push(`toolbar child ${i} overlaps`); });
    return out;
  });
  expect(bad).toEqual([]);
}

const shownWords = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.toolbar, .flowbar, .tool-rail, .statusbar, .welcome')].map((e) => e.innerText).join('\n'));

test('first visit: welcome screen, one click on a ready-made shape, a set, the 3D Editor and back', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'What cookie would you like to make?' })).toBeVisible();
  for (const id of ['shape', 'draw', 'picture', 'photo', 'name', 'open', 'empty']) await expect(page.getByTestId(`welcome-${id}`)).toBeInViewport({ ratio: 1 });
  await ready(page);
  await expectBarsFit(page);
  expect(await shownWords(page)).not.toMatch(TECHNICAL);

  await page.getByTestId('welcome-shape-bunny').click();
  await expect(page.getByTestId('welcome')).toHaveCount(0);
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('import-add').click();
  await expect(page.getByTestId('flow-check')).toContainText('No problems found', { timeout: 60_000 });
  await ready(page);
  await expect(page.getByTestId('welcome')).toHaveCount(0);
  expect(await page.evaluate(() => Object.values(window.__charmStudio!.docStore!.project.nodes).map((n) => n.kind).sort())).toEqual(['cutter', 'stamp']);
  await expect(page.getByTestId('selection-size')).toContainText('Selected:');
  await expect(page.getByTestId('save-status')).toContainText('Saved on this computer');
  await expectBarsFit(page);
  expect(await shownWords(page)).not.toMatch(TECHNICAL);
  // The steps say what comes next, and the rail names its tools.
  await expect(page.getByTestId('flow-export')).toContainText('Next step');
  await expect(page.getByTestId('tool-rail').getByRole('button')).toHaveText(['Add', 'Move', 'Turn', 'Resize', 'Copy', 'Delete', 'Group', 'Ungroup', 'Handles']);

  // 3D Editor: everything is there, and the design is the same.
  const before = await page.evaluate(() => JSON.stringify(window.__charmStudio!.docStore!.project));
  await expect(page.getByTestId('tab-cookie')).toHaveAttribute('aria-selected', 'true');
  await openInEditor(page);
  await expect(page.getByTestId('tab-editor')).toHaveAttribute('aria-selected', 'true');
  for (const id of ['tool-rail', 'rb-fold-view', 'tab-sketch', 'rb-measure', 'snap-select', 'place-mode']) await expect(page.getByTestId(id)).toBeVisible();
  await page.getByTestId('rb-fold-view').click();
  for (const id of ['layouts', 'render-mode', 'detail-level']) await expect(page.getByTestId(id)).toBeVisible();
  await page.keyboard.press('Escape');
  await expectBarsFit(page);
  await page.getByTestId('tab-cookie').click();
  await expect(page.getByTestId('tab-sketch')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify(window.__charmStudio!.docStore!.project))).toBe(before);

  // A part that cannot be made: plain words, the engine's message under Details, and a way to it.
  await page.evaluate(() => {
    const { useApp, docStore } = window.__charmStudio! as unknown as { useApp: { getState: () => { results: Map<string, object> }; setState: (s: object) => void }; docStore: { project: { nodes: Record<string, { id: string; kind: string }> } } };
    const results = new Map(useApp.getState().results);
    const cutter = Object.values(docStore.project.nodes).find((n) => n.kind === 'cutter')!.id;
    results.set(cutter, { ...results.get(cutter), error: 'BRep offset failed' });
    useApp.setState({ results });
  });
  await expect(page.getByTestId('problems')).toHaveText(/1 thing to fix/);
  await expect(page.getByTestId('flow-check')).toContainText('1 thing to fix');
  await page.getByTestId('flow-check').click();
  const list = page.getByTestId('flow-check-list');
  await expect(list.getByText('BRep offset failed')).toBeHidden();
  await list.getByText('Details').click();
  await expect(list.getByText('BRep offset failed')).toBeVisible();
  await list.getByRole('button', { name: 'Show me' }).click();
  await expect(list).toHaveCount(0);
  await expect(page.getByTestId('flow-cutter')).toHaveAttribute('aria-current', 'step');

  // The choice is kept, and the saved design comes back without the welcome screen.
  await page.reload();
  await ready(page);
  await expect(page.getByTestId('flow-check')).toContainText('No problems found', { timeout: 60_000 });
  await expect(page.getByTestId('welcome')).toHaveCount(0);
  await expect(page.getByTestId('tool-rail').getByRole('button')).toHaveCount(9);
});

test('every way in from the welcome screen opens its page, and it can be left', async ({ page }) => {
  await page.goto('/');
  const welcome = page.getByTestId('welcome');
  for (const [id, shows] of [['shape', 'studio-create'], ['picture', 'import-choose'], ['name', 'text-content']] as const) {
    await page.getByTestId(`welcome-${id}`).click();
    await expect(page.getByTestId(shows)).toBeVisible();
    await expect(welcome).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(welcome).toBeVisible();
  }
  await page.getByTestId('welcome-photo').click();
  await expect(page.getByTestId('redraw-disclosure')).toHaveAttribute('open', '');
  await page.keyboard.press('Escape');

  // A picture dropped on the screen is taken as one.
  const data = await page.evaluateHandle(async () => {
    const d = new DataTransfer();
    d.items.add(new File([await (await fetch('/library/bunny.svg')).blob()], 'Bunny.svg', { type: 'image/svg+xml' }));
    return d;
  });
  await welcome.dispatchEvent('drop', { dataTransfer: data });
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
  await page.keyboard.press('Escape');

  await page.getByTestId('welcome-empty').click();
  await expect(welcome).toHaveCount(0);
  await expect(page.getByTestId('view-switch')).toBeVisible();
  // A new project starts at the beginning again.
  // Where the bar is too narrow (or the font is wide), New is in the File menu.
  if (await page.getByTestId('project-menu').isVisible()) await page.getByTestId('project-menu').click();
  await page.getByTestId('new-project').click();
  await expect(welcome).toBeVisible();
});

test('3D Editor: the welcome card steps aside for a drag and leaves the 3D view in use', async ({ page }) => {
  await page.goto('/');
  await toEdit(page);
  const card = page.getByTestId('welcome');
  await expect(card).toBeVisible();
  const data = await page.evaluateHandle(() => new DataTransfer());
  await page.locator('body').dispatchEvent('dragenter', { dataTransfer: data });
  await expect(card).toHaveCount(0);
  await page.locator('body').dispatchEvent('dragend', { dataTransfer: data });
  await expect(card).toBeVisible();
  await page.getByTestId('add-panel-open').click();
  await page.getByTestId('add-box').press('Enter');
  await expect(card).toHaveCount(0);
});

test('help in simple mode is a short guide, with the full list one click away', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('help').click();
  const panel = page.getByTestId('shortcuts-panel');
  await expect(panel).toContainText('From idea to cookie');
  expect(await panel.innerText()).not.toMatch(TECHNICAL);
  await page.getByTestId('help-all').click();
  await expect(page.getByTestId('shortcuts-search')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('tab-editor')).toHaveAttribute('aria-selected', 'true');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`${colorScheme} theme at 1024 × 768: the screens fit and pass WCAG contrast`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/');
    await ready(page);
    await expect(page.getByTestId('welcome-shape-bunny').locator('svg')).toBeVisible();
    const bad = await scan(page, 'welcome');
    expect(await page.locator('.welcome').evaluate((e) => e.scrollHeight - e.clientHeight), 'no scrolling').toBeLessThanOrEqual(1);
    await page.getByTestId('help').click();
    bad.push(...(await scan(page, 'help')));
    await page.keyboard.press('Escape');
    for (const tab of ['splitter', 'editor', 'sketch', 'cookie']) {
      if (tab === 'splitter') await toSplit(page); else if (tab === 'editor') await toEdit(page); else await page.getByTestId(`tab-${tab}`).click();
      await expectBarsFit(page);
      bad.push(...(await scan(page, tab)));
    }
    await page.getByTestId('welcome-shape-bunny').click();
    await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 60_000 });
    await page.getByTestId('import-add').click();
    await expect(page.getByTestId('flow-check')).toContainText('No problems found', { timeout: 60_000 });
    await page.getByTestId('flow-check').click();
    await expectBarsFit(page);
    // Only the parts this screen owns: the panels have their own tests.
    const r = await new AxeBuilder({ page }).include('.toolbar').include('.flowbar').include('.tool-rail').include('.statusbar').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    bad.push(...r.violations.map((v) => `set: ${v.id} ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`));
    expect(bad).toEqual([]);
  });
}
