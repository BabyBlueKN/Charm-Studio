/** Phase 4: text tool, fonts, text stamps with backing shapes, 3D text. */
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { WITH_STEPS } from './ribbon';

// With the cookie cutter steps on, the 3D Editor offers text for a stamp and 3D letters; without them and without a stamp only 3D letters (editor-tab.spec.ts).
test.use({ storageState: WITH_STEPS });

const dejavu = fileURLToPath(new URL('../public/fonts/dejavu-sans/DejaVuSans.ttf', import.meta.url));
const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

interface Part {
  id: string;
  kind: string;
  bounds: { min: number[]; max: number[] } | null;
  error?: string;
  issues?: { severity: string; code: string }[];
  info?: Record<string, number>;
}

async function mark(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __charmStudio: { docStore: { project: unknown } }; __marked?: unknown };
    w.__marked = w.__charmStudio.docStore.project;
  });
}

async function parts(page: Page): Promise<Part[]> {
  return page.evaluate(async () => {
    type W = { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { kind: string }> } }; kernel: { whenIdle: () => Promise<void> }; useApp: { getState: () => { results: Map<string, Omit<Part, 'id' | 'kind'>>; resultsProject: unknown; project: unknown } } } };
    const w = window as unknown as W & { __marked?: unknown };
    // Up to 30 s: a slow CI runner can take longer than 5 s to add a part.
    for (let k = 0; k < 600 && w.__marked !== undefined && w.__charmStudio.docStore.project === w.__marked; k++) await new Promise((r) => setTimeout(r, 50));
    if (w.__marked !== undefined && w.__charmStudio.docStore.project === w.__marked) {
      // Say what the page showed, so an intermittent failure explains itself.
      const q = (sel: string) => document.querySelector(sel);
      const apply = q('[data-testid="text-apply"]') as HTMLButtonElement | null;
      const seen = {
        dialog: !!q('[data-testid="text-dialog"]'),
        apply: apply ? { text: apply.textContent, disabled: apply.disabled } : null,
        error: q('[data-testid="text-error"]')?.textContent ?? null,
        summary: q('[data-testid="text-summary"]')?.textContent ?? null,
        toasts: [...document.querySelectorAll('.toast')].map((t) => t.textContent),
      };
      throw new Error(`The edit never reached the document. Page: ${JSON.stringify(seen)}`);
    }
    w.__marked = undefined;
    for (let k = 0; k < 600; k++) {
      await w.__charmStudio.kernel.whenIdle();
      const st = w.__charmStudio.useApp.getState();
      if (st.resultsProject === st.project && w.__charmStudio.docStore.project.rootIds.every((id) => st.results.has(id))) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const p = w.__charmStudio.docStore.project;
    return p.rootIds.map((id) => {
      const r = w.__charmStudio.useApp.getState().results.get(id);
      return { id, kind: p.nodes[id]!.kind, bounds: r?.bounds ?? null, error: r?.error, issues: r?.issues, info: r?.info };
    });
  });
}

/** Waits until the dialog shows the checked (final) outlines. */
async function settled(page: Page): Promise<string> {
  const s = page.getByTestId('text-summary');
  await expect(s).toContainText(/\d+ ms$/, { timeout: 30_000 });
  return (await s.textContent()) ?? '';
}

test('a Bút Lụa text stamp: preview, thin-stroke options, heart backing, too-small manual size and the fix', async ({ page }) => {
  await page.getByTestId('new-menu').click();
  await page.getByTestId('add-text').click();
  await expect(page.getByTestId('font-but-lua')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('text-content').fill('Bánh quy');
  const summary = await settled(page);
  expect(summary).toContain('capitals 10 mm');
  expect(summary).toContain('Bút Lụa');
  await expect(page.getByTestId('text-preview')).toBeVisible();
  // Bút Lụa's hairlines (about 0.3 mm) are thinner than the 0.5 mm minimum (1 mm before 1.1.4):
  // warned, with a way to fix it.
  await expect(page.getByTestId('text-issues')).toContainText('thinner than 0.5 mm');
  await expect(page.getByTestId('text-fix-thin')).toBeVisible();
  await mark(page);
  await page.getByTestId('text-apply').click();
  let ps = await parts(page);
  const stamp = ps.find((p) => p.kind === 'stamp')!;
  expect(stamp.error).toBeUndefined();
  expect(stamp.bounds!.max[2] - stamp.bounds!.min[2]).toBeCloseTo(7, 6);
  expect(ps.find((p) => p.kind === 'cutter')!.error).toBeUndefined();

  await page.getByTestId('section-stamp-backing').click();
  await mark(page);
  await page.getByTestId('backing-shape').selectOption('heart');
  ps = await parts(page);
  const heart = ps.find((p) => p.kind === 'stamp')!;
  expect(heart.error).toBeUndefined();
  const minW = heart.info!.backingMinWidthMm!;
  expect(minW).toBeGreaterThan(40);

  await mark(page);
  await page.getByTestId('backing-manual').click();
  await parts(page);
  await mark(page);
  await page.getByTestId('backing-width').fill('30');
  await page.getByTestId('backing-width').press('Enter');
  ps = await parts(page);
  expect(ps.find((p) => p.kind === 'stamp')!.issues!.some((i) => i.code === 'backing-too-small')).toBe(true);
  await expect(page.getByTestId('backing-too-small')).toContainText('Smallest heart');
  await mark(page);
  await page.getByTestId('backing-use-min').click();
  ps = await parts(page);
  const fixed = ps.find((p) => p.kind === 'stamp')!;
  expect(fixed.error).toBeUndefined();
  expect(fixed.info!.widthMm).toBeGreaterThanOrEqual(minW - 0.01);

  // Edit the text in place; the stamp keeps its settings and is rebuilt.
  await page.getByTestId('stamp-edit-text').click();
  await page.getByTestId('text-content').fill('Bé');
  await settled(page);
  await mark(page);
  await page.getByTestId('text-apply').click();
  ps = await parts(page);
  expect(ps.find((p) => p.kind === 'stamp')!.error).toBeUndefined();
});

test('3D text on an arc in DejaVu Sans; an imported font is listed, used, and kept out of the project file', async ({ page }) => {
  await page.getByTestId('new-menu').click();
  await page.getByTestId('add-text').click();
  await page.getByTestId('font-file').setInputFiles(dejavu);
  const imported = page.locator('[data-testid^="font-user:"]');
  await expect(imported).toHaveCount(1, { timeout: 30_000 });
  await expect(imported).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('text-content').fill('TIỆM BÁNH');
  await page.getByTestId('section-text-curve').click();
  await page.getByTestId('curve-arc').click();
  await page.getByTestId('text-create').selectOption('text');
  await page.getByTestId('text-cap').fill('8');
  await page.getByTestId('text-cap').press('Enter');
  const summary = await settled(page);
  expect(summary).toContain('capitals 8 mm');
  await mark(page);
  await page.getByTestId('text-apply').click();
  const [t] = await parts(page);
  expect(t!.kind).toBe('text');
  expect(t!.error).toBeUndefined();
  expect(t!.bounds!.max[2] - t!.bounds!.min[2]).toBeCloseTo(3, 6);
  const file = await page.evaluate(() => {
    const w = window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { kind: string; text?: { fontId: string } }> } } } };
    return JSON.stringify(w.__charmStudio.docStore.project);
  });
  expect(file).toContain('"fontId":"user:');
  expect(file.length).toBeLessThan(2_000_000);
  expect(file).not.toContain('AAEAAAAS'); // no embedded TrueType data
  // The extrusion height is edited in the inspector.
  await mark(page);
  await page.getByTestId('text-height').fill('2');
  await page.getByTestId('text-height').press('Enter');
  const [t2] = await parts(page);
  expect(t2!.bounds!.max[2] - t2!.bounds!.min[2]).toBeCloseTo(2, 6);
});

test('a name cookie without the twist lock gets the plain handle', async ({ page }) => {
  await page.getByTestId('new-menu').click();
  await page.getByTestId('add-text').click();
  await page.getByTestId('text-content').fill('Emma');
  await settled(page);
  await page.getByTestId('text-handle-type').click();
  await page.getByTestId('handle-type-pin').click();
  await page.getByTestId('text-with-handle').check();
  await settled(page);
  await mark(page);
  await page.getByTestId('text-apply').click();
  for (const p of await parts(page)) expect(p.error).toBeUndefined();
  const standard = await page.evaluate(() => {
    const w = window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { kind: string; settings?: { standard?: string } }> } } } };
    return Object.values(w.__charmStudio.docStore.project.nodes).find((n) => n.kind === 'handle')?.settings?.standard;
  });
  expect(standard).toBe('R23.3-P1');
});

test('a font is picked with the keyboard, drawn in its bold weight, and built on a heart', async ({ page }) => {
  await page.getByTestId('new-menu').click();
  await page.getByTestId('add-text').click();
  await settled(page);
  await page.getByTestId('font-but-lua').focus();
  await page.keyboard.press('ArrowRight');
  const baloo = page.getByTestId('font-baloo-2');
  await expect(baloo).toBeFocused();
  await expect(baloo).toHaveAttribute('aria-selected', 'true');
  await expect(baloo.locator('.font-sample')).toHaveCSS('font-weight', '700');
  await expect(page.getByTestId('text-summary')).toContainText('Baloo 2');
  await settled(page);
  await expect(page.getByTestId('text-fix-thin')).toHaveCount(0);

  await page.getByTestId('text-backing-shape-heart').click();
  await mark(page);
  await page.getByTestId('text-apply').click();
  const ps = await parts(page);
  expect(ps.every((p) => p.error === undefined)).toBe(true);
});

test('typing on while the words before are still being drawn: Apply takes the letters that are there now', async ({ page }) => {
  // The drawing of the words before can come in at any time after the change. It was taken for the new one: the click was lost, or the
  // stamp got the old letters under the new name.
  for (const wait of [200, 220, 240, 260, 280, 320]) {
    await page.getByTestId('new-menu').click();
    await page.getByTestId('add-text').click();
    await settled(page);
    await mark(page);
    await page.getByTestId('text-content').fill('Bánh quy bơ');
    await page.waitForTimeout(wait);
    await page.getByTestId('text-content').fill('Bé');
    await page.getByTestId('text-apply').click();
    await expect(page.getByTestId('text-dialog')).toHaveCount(0, { timeout: 15_000 });
    const made = await page.evaluate(() => {
      type Node = { kind: string; artwork?: { text?: { content: string }; detail: { outer: [number, number][] }[] } };
      const { project } = (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, Node> } } } }).__charmStudio.docStore;
      const { artwork } = project.rootIds.map((id) => project.nodes[id]!).filter((q) => q.kind === 'stamp').at(-1)!, xs = artwork!.detail.flatMap((r) => r.outer.map(([a]) => a));
      return { words: artwork!.text?.content, wideMm: Math.max(...xs) - Math.min(...xs) };
    });
    expect(made.words).toBe('Bé');
    expect(made.wideMm).toBeLessThan(30);
  }
});
