/** A plate of handles (owner, 2026-12-16): many at once, for stamps with the hole or with a flat back. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

interface Cs {
  docStore: { project: { name: string; rootIds: string[]; nodes: Record<string, { id: string; name: string; kind: string; settings?: { standard?: string } }> } };
  kernel: { whenIdle(): Promise<void> };
  useApp: { getState(): { project: unknown; resultsProject: unknown; results: Map<string, { error?: string; bounds?: { min: number[]; max: number[] } | null }> } };
}
type W = { __charmStudio: Cs };
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));
const shot = async (page: Page, name: string) => { const dir = process.env['SHOTS']; if (dir) await page.screenshot({ path: `${dir}/${name}.png` }); };
const built = (page: Page) => page.evaluate(async () => {
  const cs = (window as unknown as W).__charmStudio;
  for (let k = 0; k < 600; k++) {
    await cs.kernel.whenIdle();
    const s = cs.useApp.getState();
    if (s.resultsProject === s.project) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const p = cs.docStore.project;
  return { name: p.name, parts: p.rootIds.map((id) => { const r = cs.useApp.getState().results.get(id); return { kind: p.nodes[id]!.kind, standard: p.nodes[id]!.settings?.standard, error: r?.error ?? null, min: r?.bounds?.min ?? [0, 0, 0], max: r?.bounds?.max ?? [0, 0, 0] }; }) };
});

for (const theme of ['light', 'dark'] as const) {
  test(`a plate of handles is made as a design of its own (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
    await page.goto('/');
    await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio?.kernel);
    await page.getByTestId('welcome-empty').click();
    await page.getByTestId('new-menu').click();
    await page.getByTestId('create-handles').click();
    const dialog = page.getByTestId('handles-page');
    await expect(page.getByTestId('handles-hole')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('you-get')).toContainText('You get 12 handles');
    await shot(page, `handles-${theme}`);
    expect(await dialog.innerText()).not.toMatch(/deboss|emboss|backing|recess|\bV7|WedgeLock|3MF/i);
    const axe = await new AxeBuilder({ page }).include('[data-testid="handles-page"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((x) => x.target).join(' ')}`)).toEqual([]);

    await page.getByTestId('handles-6').click();
    await page.getByTestId('handles-make').click();
    await expect(dialog).toHaveCount(0);
    let r = await built(page);
    expect(r.name).toBe('6 handles');
    expect(r.parts.map((p) => p.standard)).toEqual(Array(6).fill('V7.1'));
    expect(r.parts.filter((p) => p.error)).toEqual([]);
    for (const [i, a] of r.parts.entries()) for (const b of r.parts.slice(i + 1)) expect([0, 1].some((k) => a.max[k]! <= b.min[k]! || b.max[k]! <= a.min[k]!)).toBe(true);
    await shot(page, `handles-made-${theme}`);

    // Again, flat this time: the six stay in My designs and these are a new design.
    await page.getByTestId('new-menu').click();
    await page.getByTestId('create-handles').click();
    await expect(page.getByTestId('you-get')).toContainText('stays in My designs');
    await page.getByTestId('handles-flat').click();
    await page.getByTestId('handles-count').fill('3');
    await page.getByTestId('handles-count').press('Enter');
    await page.getByTestId('handles-make').click();
    await expect(dialog).toHaveCount(0);
    r = await built(page);
    expect(r.name).toBe('3 flat handles');
    expect(r.parts.map((p) => p.standard)).toEqual(Array(3).fill('V7.1F'));
    expect(r.parts.filter((p) => p.error)).toEqual([]);
    for (const p of r.parts) expect(p.max[2]! - p.min[2]!).toBeCloseTo(15.1, 2);
  });
}
