/** Copying a whole cookie set gives a second set that can be changed on its own (W-30). */
import { expect, test, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });

interface Part { id: string; kind: string; stampId?: string; w: number; x: [number, number]; y: [number, number] }
type W = { __charmStudio: { commands: { addCookieSet: (s: unknown, o: unknown) => unknown }; docStore: { project: { nodes: Record<string, { id: string; kind: string; stampId?: string }> } }; kernel: { whenIdle: () => Promise<unknown> }; actions: { setSelection: (ids: string[]) => void }; useApp: { getState: () => { project: unknown; resultsProject: unknown; results: Map<string, { error?: string; bounds: { min: number[]; max: number[] } }> } } } };

/** Every part with its built size, once the geometry is up to date. */
const parts = (page: Page): Promise<Part[]> => page.evaluate(async () => {
  const cs = (window as unknown as W).__charmStudio;
  for (let k = 0; k < 400; k++) {
    await cs.kernel.whenIdle();
    const s = cs.useApp.getState();
    if (s.resultsProject === s.project) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  const { results } = cs.useApp.getState();
  return Object.values(cs.docStore.project.nodes).map((n) => {
    const r = results.get(n.id)!;
    if (r.error) throw new Error(r.error);
    const { min, max } = r.bounds;
    return { id: n.id, kind: n.kind, ...(n.stampId ? { stampId: n.stampId } : {}), w: max[0]! - min[0]!, x: [min[0]!, max[0]!] as [number, number], y: [min[1]!, max[1]!] as [number, number] };
  });
});

test('a copied set is a set of its own: a new size changes its cutter and leaves the first set alone', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as W).__charmStudio?.kernel);
  await page.evaluate(() => {
    const cs = (window as unknown as W).__charmStudio, r = (a: number, b: number) => ({ outer: [[-a, -b], [a, -b], [a, b], [-a, b]], holes: [] });
    cs.commands.addCookieSet(cs.docStore, { name: 'Cross', artwork: { detail: [r(12, 1.5)], silhouette: [r(20, 20)], source: null } });
  });
  const first = await parts(page);
  await page.evaluate(() => { const cs = (window as unknown as W).__charmStudio; cs.actions.setSelection(Object.keys(cs.docStore.project.nodes)); });
  await page.keyboard.press('Control+d');
  const both = await parts(page);
  expect(both).toHaveLength(6);
  const copy = both.filter((p) => !first.some((f) => f.id === p.id)), stamp = copy.find((p) => p.kind === 'stamp')!;
  for (const p of copy) if (p.kind !== 'stamp') expect(p.stampId, p.kind).toBe(stamp.id);
  // The plate finds room for the copy: nothing lies on anything else.
  await expect.poll(async () => {
    const all = await parts(page);
    return all.flatMap((a) => all.filter((b) => a.id < b.id && a.x[0] < b.x[1] && b.x[0] < a.x[1] && a.y[0] < b.y[1] && b.y[0] < a.y[1]).map((b) => `${a.kind} on ${b.kind}`));
  }).toEqual([]);

  await page.evaluate((id) => (window as unknown as W).__charmStudio.actions.setSelection([id]), stamp.id);
  await page.getByTestId('cookie-size').fill('50%');
  await page.getByTestId('cookie-size').press('Enter');
  const after = await parts(page), width = (list: Part[], id: string) => list.find((p) => p.id === id)!.w;
  const cutter = copy.find((p) => p.kind === 'cutter')!;
  expect(width(after, cutter.id)).toBeLessThan(width(both, cutter.id) - 15);
  for (const f of first) expect(width(after, f.id)).toBeCloseTo(f.w, 6);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/copy-set.png` });
});
