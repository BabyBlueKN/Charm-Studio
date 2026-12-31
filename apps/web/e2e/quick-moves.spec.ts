/** W-39 quick moves: move by a typed distance; Copy again repeats the last copy's step in one undo step. */
import { expect, test, type Page } from '@playwright/test';
import { openCard } from './open';

interface Hook {
  docStore: { undo: () => void; project: { rootIds: string[]; nodes: Record<string, { transform: { position: number[] } }> } };
  commands: { addPrimitive: (s: unknown, kind: string, o: object) => string; setTransform: (s: unknown, id: string, t: object) => void };
  actions: { setSelection: (ids: string[]) => void; duplicateSelection: () => void; repeatCopy: () => void; copyStep: () => number[] | null };
  useApp: { getState: () => { selection: string[] } };
}
const hook = (page: Page) => page.evaluateHandle(() => (window as unknown as { __charmStudio: Hook }).__charmStudio);
const positions = (page: Page) => page.evaluate(() => {
  const p = (window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project;
  return p.rootIds.map((id) => p.nodes[id]!.transform.position.map((v) => Math.round(v * 1000) / 1000));
});

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

test('move a part by a typed distance, then copy it again and again by the same step', async ({ page }) => {
  const h = await hook(page);
  await h.evaluate((w) => {
    const id = w.commands.addPrimitive(w.docStore, 'box', { offset: [0, 0, 0] });
    w.actions.setSelection([id]);
  });

  // Move by 12, -5, 0 from the properties panel: one undo step.
  await openCard(page, 'Position');
  const move = page.getByTestId('move-by');
  await expect(move).toBeVisible();
  await expect(page.getByTestId('move-by-go')).toBeDisabled();
  for (const [axis, v] of [['x', '12'], ['y', '-5']] as const) {
    const f = page.getByTestId(`move-by-${axis}`);
    await f.fill(v);
    await f.press('Enter');
  }
  const before = (await positions(page))[0]!;
  await page.getByTestId('move-by-go').click();
  expect((await positions(page))[0]).toEqual([before[0]! + 12, before[1]! - 5, before[2]]);
  await h.evaluate((w) => w.docStore.undo());
  expect((await positions(page))[0]).toEqual(before);

  // Copy, move the copy 30 mm along X, then Copy again twice: each copy 30 mm further on.
  await h.evaluate((w) => w.actions.duplicateSelection());
  expect(await h.evaluate((w) => w.actions.copyStep())).not.toBeNull(); // the default copy offset is a step too
  await h.evaluate((w) => {
    const [a, b] = w.docStore.project.rootIds;
    const pa = w.docStore.project.nodes[a!]!.transform.position;
    w.commands.setTransform(w.docStore, b!, { position: [pa[0]! + 30, pa[1], pa[2]] });
  });
  await h.evaluate((w) => w.actions.repeatCopy());
  await h.evaluate((w) => w.actions.repeatCopy());
  const xs = (await positions(page)).map((p) => p[0]! - before[0]!);
  expect(xs).toEqual([0, 30, 60, 90]);

  // One Copy again is one undo step.
  await h.evaluate((w) => w.docStore.undo());
  expect(await positions(page)).toHaveLength(3);

});
