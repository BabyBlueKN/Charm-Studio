/** "Will it cut?" (W-29): a thin part of the cookie is named, shown in red and made wider with one button. */
import { expect, test, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });

type Ring = [number, number][];
type Node = { id: string; kind: string; artwork?: { detail: unknown; silhouette: { outer: Ring }[] } };
type W = { __charmStudio: { commands: { addCookieSet: (s: unknown, o: unknown) => { stampId: string; cutterId: string } }; docStore: { project: { nodes: Record<string, Node> }; undo: () => void }; kernel: { whenIdle: () => Promise<unknown> }; actions: { setSelection: (ids: string[]) => void }; useApp: { getState: () => { project: unknown; resultsProject: unknown; results: Map<string, { issues?: { code: string; message: string }[] }> } } } };

/** The codes the cutter reports, once the geometry is up to date. */
const cutterCodes = (page: Page) => page.evaluate(async () => {
  const cs = (window as unknown as W).__charmStudio;
  for (let k = 0; k < 400; k++) {
    await cs.kernel.whenIdle();
    const s = cs.useApp.getState();
    if (s.resultsProject === s.project) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  const id = Object.values(cs.docStore.project.nodes).find((n) => n.kind === 'cutter')!.id;
  return (cs.useApp.getState().results.get(id)!.issues ?? []).map((i) => i.code);
});

/** A round cookie with a tail of the given width, and a small line as the picture. */
async function makeSet(page: Page, tailMm: number) {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as W).__charmStudio?.kernel);
  await page.evaluate((t) => {
    const cs = (window as unknown as W).__charmStudio;
    const outer: Ring = [];
    const a0 = Math.asin(t / 2 / 22);
    for (let i = 0; i <= 120; i++) { const a = a0 + ((2 * Math.PI - 2 * a0) * i) / 120; outer.push([22 * Math.cos(a), 22 * Math.sin(a)]); }
    outer.push([45, -t / 2], [45, t / 2]);
    const r = cs.commands.addCookieSet(cs.docStore, { name: 'Mouse', artwork: { detail: [{ outer: [[-9, -1], [9, -1], [9, 1], [-9, 1]], holes: [] }], silhouette: [{ outer, holes: [] }], source: null }, stampSettings: { backingClearanceMm: 0 } });
    cs.actions.setSelection([r.cutterId]);
  }, tailMm);
}

test('a thin tail is named, and one button makes it wider without touching the picture', async ({ page }) => {
  await makeSet(page, 0.6);
  expect(await cutterCodes(page)).toContain('thin-dough');
  const note = page.getByTestId('part-issues');
  await expect(note).toContainText('very thin, and the dough may tear there');
  await expect(page.getByText('1 thing to look at').first()).toBeVisible();
  if (process.env.SHOTS) { await page.waitForTimeout(800); await page.screenshot({ path: `${process.env.SHOTS}/cut-before.png` }); }

  const state = () => page.evaluate(() => { const n = Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).find((x) => x.kind === 'stamp')!; return { detail: (n.artwork!.detail as { outer: Ring }[]).flatMap((g) => g.outer.map((p) => p.join())).sort().join(' '), shape: JSON.stringify(n.artwork!.silhouette) }; });
  const before = await state();
  await note.getByRole('button', { name: 'Make it wider' }).click();
  await expect(page.getByText('very thin, and the dough may tear')).toHaveCount(0);
  expect(await cutterCodes(page)).not.toContain('thin-dough');
  const after = await state();
  expect(after.detail).toBe(before.detail);
  expect(after.shape).not.toBe(before.shape);
  if (process.env.SHOTS) { await page.waitForTimeout(800); await page.screenshot({ path: `${process.env.SHOTS}/cut-after.png` }); }

  await page.keyboard.press('Control+z');
  expect((await state()).shape).toBe(before.shape);
  expect(await cutterCodes(page)).toContain('thin-dough');
});

test('a tail that is wide enough gets no note', async ({ page }) => {
  await makeSet(page, 4);
  expect(await cutterCodes(page)).not.toContain('thin-dough');
});
