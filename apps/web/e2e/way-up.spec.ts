/** Best way up (W-24a): a cone standing on its tip is turned onto its base, in one undo step. */
import { expect, test } from '@playwright/test';
import { ribbonTool } from './ribbon';

type W = { __charmStudio: {
  docStore: { project: { nodes: Record<string, { transform: { rotation: number[] } }> }; undo: () => void };
  commands: { addPrimitive: (s: unknown, kind: string, o?: unknown) => string };
  actions: { setSelection: (ids: string[]) => void };
  kernel: { whenIdle: () => Promise<boolean> };
  useApp: { getState(): { results: Map<string, { bounds: { min: number[]; max: number[] } }> } };
} };

test('a cone on its tip is turned onto its base, and undo puts it back', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  const id = await page.evaluate(async () => {
    const cs = (window as unknown as W).__charmStudio;
    const id = cs.commands.addPrimitive(cs.docStore, 'cone', { transform: { position: [0, 0, 20], rotation: [180, 0, 0], mirror: [false, false, false] } });
    cs.actions.setSelection([id]);
    await cs.kernel.whenIdle();
    return id;
  });
  const state = () => page.evaluate((id) => {
    const cs = (window as unknown as W).__charmStudio;
    const b = cs.useApp.getState().results.get(id)!.bounds;
    return { rotation: cs.docStore.project.nodes[id]!.transform.rotation.map((v) => Math.round(v) % 360), minZ: +b.min[2]!.toFixed(3) };
  }, id);
  const start = await state();
  await ribbonTool(page, 'arrange', 'rb-way-up');
  await page.getByTestId('way-pick-0').click();
  await expect(page.getByText(/Turned so it needs about/)).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
  const turned = await state();
  expect(turned.minZ).toBe(0);
  expect(turned.rotation).not.toEqual(start.rotation);
  // Asked again, it is already the best way up.
  await ribbonTool(page, 'arrange', 'rb-way-up');
  await page.getByTestId('way-pick-0').click();
  await expect(page.getByText(/already/)).toBeVisible({ timeout: 30_000 });
  // One undo step puts it back.
  await page.evaluate(async () => { const cs = (window as unknown as W).__charmStudio; cs.docStore.undo(); await cs.kernel.whenIdle(); });
  expect(await state()).toEqual(start);
});
