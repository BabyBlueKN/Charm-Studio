/** A picture with two cookies: the panel says they were joined, and one button gives each its own stamp and cutter. */
import { expect, test, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(180_000);

type Box = { min: number[]; max: number[] };
type W = { __charmStudio: { docStore: { undo(): void; project: { nodes: Record<string, { id: string; kind: string }> } }; kernel: { whenIdle(): Promise<unknown> }; useApp: { getState(): { project: unknown; resultsProject: unknown; results: Map<string, { error?: string; bounds: Box }> } }; actions: { setSelection(ids: string[]): void } } };

/** Every built part, once the geometry is up to date. */
const parts = (page: Page) => page.evaluate(async () => {
  const cs = (window as unknown as W).__charmStudio;
  for (let k = 0; k < 600; k++) {
    await cs.kernel.whenIdle();
    const s = cs.useApp.getState();
    if (s.resultsProject === s.project) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  const { results } = cs.useApp.getState();
  return Object.values(cs.docStore.project.nodes).map((n) => ({ id: n.id, kind: n.kind, error: results.get(n.id)?.error, box: results.get(n.id)!.bounds }));
});

const face = (x: number) => `<circle cx="${x}" cy="100" r="80" fill="#fff" stroke="#000" stroke-width="9"/><circle cx="${x - 28}" cy="85" r="9"/><circle cx="${x + 28}" cy="85" r="9"/>`;
const TWO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 200" width="390" height="200">${face(100)}${face(290)}</svg>`;

test('two cookies in one picture become two sets with one button, and one undo joins them again', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio?.kernel);
  await page.getByTestId('welcome-picture').click();
  await page.getByTestId('import-file').setInputFiles({ name: 'two.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(TWO) });
  await page.getByTestId('import-add').click({ timeout: 120_000 });
  await expect(page.getByTestId('import-add')).toHaveCount(0);
  const one = await parts(page), cutter = one.find((p) => p.kind === 'cutter')!;
  await page.evaluate((id) => (window as unknown as W).__charmStudio.actions.setSelection([id]), cutter.id);
  const note = page.getByTestId('part-notes').filter({ hasText: 'more than one cookie' });
  await expect(note).toBeVisible();
  await note.getByTestId('notice-fix-apart').scrollIntoViewIfNeeded();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/two-cookies-before.png` });
  await note.getByTestId('notice-fix-apart').click();

  const two = await parts(page);
  expect(two.filter((p) => p.error)).toEqual([]);
  expect(two).toHaveLength(2 * one.length);
  const cutters = two.filter((p) => p.kind === 'cutter');
  for (const c of cutters) expect(c.box.max[0]! - c.box.min[0]!).toBeLessThan(0.6 * (cutter.box.max[0]! - cutter.box.min[0]!));
  // No part stands in another.
  for (const [i, a] of two.entries()) for (const b of two.slice(i + 1))
    expect([0, 1].some((k) => a.box.max[k]! <= b.box.min[k]! || b.box.max[k]! <= a.box.min[k]!), `${a.kind} and ${b.kind}`).toBe(true);
  await expect(page.getByTestId('notice-fix-apart')).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/two-cookies-after.png` });

  await page.evaluate(() => (window as unknown as W).__charmStudio.docStore.undo());
  expect(await parts(page)).toHaveLength(one.length);
});
