/** A split that was worked out once opens again from what is kept in the browser, the same as before, and its results go with the model (W-12). */
import { expect, test, type Page } from '@playwright/test';
import { loadEngine } from '../../../packages/mesh/src/engine';
import { reloadForLibrary, toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] } });
type Kept = { kind: string; used: number; key: string }[];
const kept = (page: Page): Promise<Kept> => page.evaluate(async () => { const at = '/src/split/splitResults.ts', { splitResults } = await import(/* @vite-ignore */ at) as typeof import('../src/split/splitResults'); return splitResults.list(); });
/** The parts with all their points, how they are held together, and which way up they lie. */
const shown = (page: Page): Promise<string> => page.evaluate(async () => {
  const at = '/src/split/model.ts', m = await import(/* @vite-ignore */ at) as typeof import('../src/split/model');
  await m.quiet();
  const s = m.useModel.getState();
  // The steps are those of the cuts. The pegs that were switched on are kept, but that step is of the session it was made in, as with every choice that is no cut.
  return JSON.stringify([s.now, s.past.filter((p) => !p.choices), s.pegs.on, s.joined?.joints, s.joined?.shapes, s.ways?.parts, s.problem], (_, v: unknown) => (ArrayBuffer.isView(v) ? [v.constructor.name, ...(v as Uint8Array)] : v));
});

test('opens again from what is kept, the same as before, and deleting the model lets that go', async ({ page }) => {
  test.setTimeout(180_000);
  const { vertProperties: p, triVerts: x } = (await loadEngine()).Manifold.cylinder(60, 12, 9, 64).refineToLength(3).getMesh(), obj = [...Array.from({ length: p.length / 3 }, (_, i) => `v ${p[3 * i]} ${p[3 * i + 2]} ${-p[3 * i + 1]!}`), ...Array.from({ length: x.length / 3 }, (_, t) => `f ${x[3 * t]! + 1} ${x[3 * t + 1]! + 1} ${x[3 * t + 2]! + 1}`)].join('\n');
  await page.goto('/');
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'post.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(obj) });
  await expect(page.getByTestId('model-height')).toBeVisible();
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  for (const at of [0.6, 0.3]) await page.evaluate(async (share) => {
    const from = '/src/split/model.ts', m = await import(/* @vite-ignore */ from) as typeof import('../src/split/model');
    m.selectPart([...m.useModel.getState().now.parts].sort((a, b) => b.volumeMm3 - a.volumeMm3)[0]!.key);
    m.aim([0, 0, 1], share);
    await m.quiet();
    await m.cutModel();
    m.setPegs({ on: true });
    await m.quiet();
  }, at);
  await expect(page.getByTestId('model-part')).toHaveCount(3);
  const before = await shown(page), count = (list: Kept, kind: string) => list.filter((c) => c.kind === kind).length;
  await expect.poll(async () => { const l = await kept(page); return [count(l, 'step'), count(l, 'pegs') > 0]; }).toEqual([2, true]);
  const was = Math.max(...(await kept(page)).map((c) => c.used));

  await reloadForLibrary(page);
  await toSplit(page);
  await page.getByTestId('kept-model').first().click();
  await expect(page.getByTestId('model-part')).toHaveCount(3);
  expect(await shown(page)).toBe(before);
  // Both cuts came from there: they were used after everything that was kept before, and none was made again.
  await expect.poll(async () => (await kept(page)).filter((c) => c.kind === 'step' && c.used > was).length).toBe(2);
  expect(count(await kept(page), 'step')).toBe(2);

  await page.getByTestId('undo').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2);
  await page.getByTestId('redo').click();
  await expect(page.getByTestId('model-part')).toHaveCount(3);
  expect(await shown(page)).toBe(before);
  await page.evaluate(async () => { const at = '/src/split/model.ts', m = await import(/* @vite-ignore */ at) as typeof import('../src/split/model'); await m.modelLibrary.remove(m.useModel.getState().id!); });
  await expect.poll(async () => (await kept(page)).length).toBe(0);
});
