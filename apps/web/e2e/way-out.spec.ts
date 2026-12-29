/** A part that cannot be made: the panel offers a small change with which it can, beside the other choices. */
import { expect, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(120_000);

type W = { __charmStudio: { commands: { addCookieSet(s: unknown, o: unknown): { stampId: string }; setSetParts(s: unknown, id: string, w: unknown): void }; docStore: object; kernel: { whenIdle(): Promise<unknown> }; useApp: { getState(): { project: unknown; resultsProject: unknown; results: Map<string, { error?: string }> } }; actions: { setSelection(ids: string[]): void } } };

test('a lock with no room on a small cookie: one button makes the cookie a little larger, and it is made', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as Partial<W>).__charmStudio?.kernel);
  await page.getByTestId('tab-cookie').click();
  await page.evaluate(() => {
    const cs = (window as unknown as W).__charmStudio, r = (a: number, b: number) => ({ outer: [[-a, -b], [a, -b], [a, b], [-a, b]], holes: [] });
    const { stampId } = cs.commands.addCookieSet(cs.docStore, { name: 'Bear', artwork: { detail: [r(6, 2)], silhouette: [r(15, 9)], source: null } });
    cs.commands.setSetParts(cs.docStore, stampId, { duoLock: true });
    cs.actions.setSelection([stampId]);
  });
  const issue = page.getByTestId('part-issues');
  await expect(issue).toContainText('too small for the lock', { timeout: 60_000 });
  await expect(issue.getByRole('button', { name: 'Turn the lock off' })).toBeVisible();
  const larger = issue.getByTestId('way-out-larger');
  await expect(larger).toHaveText(/^Make the cookie \d+% larger$/, { timeout: 30_000 });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/way-out.png` });
  await larger.click();
  await expect(issue).toHaveCount(0, { timeout: 30_000 });
  const errors = await page.evaluate(async () => {
    const cs = (window as unknown as W).__charmStudio;
    for (let k = 0; k < 400; k++) {
      await cs.kernel.whenIdle();
      const s = cs.useApp.getState();
      if (s.resultsProject === s.project) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    return [...cs.useApp.getState().results.values()].flatMap((x) => x.error ?? []);
  });
  expect(errors).toEqual([]);
});
