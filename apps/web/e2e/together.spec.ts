/** Several designs opened together: stamps and cutters on plates of their own, the cookie at the pointer, two files. SHOTS=<folder> saves pictures. */
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Download, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });
test.setTimeout(180_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

type Box = { min: number[]; max: number[] };
type Cs = {
  docStore: { undo(): void; project: { name: string; rootIds: string[]; nodes: Record<string, { name: string; kind: string; transform: { position: number[] } }>; printing: { apart?: boolean; plates: unknown[] } } };
  kernel: { whenIdle(): Promise<boolean> };
  useApp: { getState(): { side: string; selection: string[]; results: Map<string, { bounds?: Box; error?: string }> } };
  actions: { setSelection(ids: string[]): void };
  commands: { setTransform(s: unknown, id: string, t: object): void };
  viewport: { camera: { matrixWorldInverse: { elements: number[] }; projectionMatrix: { elements: number[] } }; items?: Map<string, unknown> };
};
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const cs = <T>(page: Page, f: (c: Cs) => T | Promise<T>) => page.evaluate(`(${f.toString()})(window.__charmStudio)`) as Promise<T>;
const parts = async (page: Page) => {
  await cs(page, (c) => c.kernel.whenIdle());
  return cs(page, (c) => c.docStore.project.rootIds.map((id) => { const r = c.useApp.getState().results.get(id); return { id, kind: c.docStore.project.nodes[id]!.kind, name: c.docStore.project.nodes[id]!.name, box: r?.bounds ?? null, error: r?.error ?? null }; }));
};
const overlap = (a: Box, b: Box) => [0, 1].every((i) => a.min[i]! < b.max[i]! - 0.01 && b.min[i]! < a.max[i]! - 0.01);
function clear(list: { box: Box | null }[]) {
  for (const [i, a] of list.entries()) for (const b of list.slice(i + 1)) expect(overlap(a.box!, b.box!)).toBe(false);
}
async function make(page: Page, shape: string) {
  await page.getByTestId('welcome-shape').click();
  await page.getByTestId(`studio-shape-${shape}`).click();
  await page.getByTestId('studio-create').click({ timeout: 30_000 });
  await expect.poll(() => cs(page, (c) => c.docStore.project.rootIds.length)).toBe(2);
}
async function menu(page: Page, item: 'new-project' | 'open') {
  await expect(async () => {
    if (!(await page.getByTestId(item).isVisible()) && await page.getByTestId('project-menu').isVisible()) await page.getByTestId('project-menu').click();
    await page.getByTestId(item).click({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
}
async function three(page: Page, theme = 'light') {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as { __charmStudio?: Cs }).__charmStudio?.kernel);
  for (const [i, s] of ['heart', 'star', 'circle'].entries()) {
    if (i) await menu(page, 'new-project');
    await make(page, s);
  }
  await menu(page, 'open');
  await expect(page.getByTestId('design-card')).toHaveCount(3);
}
async function openAll(page: Page) {
  await page.getByTestId('designs-choose').click();
  await page.getByTestId('designs-all').click();
  await expect(page.getByTestId('designs-chosen')).toContainText('3 designs chosen');
  await page.getByTestId('designs-together').click();
  await expect(page.getByTestId('designs-page')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('side-choice')).toBeVisible();
}
/** Where a world point is on the page. */
const onPage = async (page: Page, at: number[]) => {
  const r = (await page.locator('.viewport-canvas').boundingBox())!;
  return page.evaluate(([p, b]) => {
    const { camera } = (window as unknown as { __charmStudio: Cs }).__charmStudio.viewport;
    const mul = (m: number[], v: number[]) => [0, 1, 2, 3].map((i) => m[i]! * v[0]! + m[i + 4]! * v[1]! + m[i + 8]! * v[2]! + m[i + 12]! * v[3]!);
    const q = mul(camera.projectionMatrix.elements, mul(camera.matrixWorldInverse.elements, [...p!, 1]));
    return { x: b![0]! + ((q[0]! / q[3]! + 1) / 2) * b![2]!, y: b![1]! + ((1 - q[1]! / q[3]!) / 2) * b![3]! };
  }, [at, [r.x, r.y, r.width, r.height]]);
};
const top = (b: Box) => [(b.min[0]! + b.max[0]!) / 2, (b.min[1]! + b.max[1]!) / 2, b.max[2]!];

for (const theme of ['light', 'dark'] as const) {
  test(`three designs open together, show one side at a time and are saved as two files (${theme})`, async ({ page }) => {
    await three(page, theme);
    await page.getByTestId('designs-choose').click();
    await expect(page.getByTestId('designs-together')).toBeDisabled();
    await page.getByTestId('design-card').first().getByRole('button').click();
    await expect(page.getByTestId('designs-together')).toBeDisabled();
    await page.getByTestId('design-card').nth(1).getByRole('button').click();
    await expect(page.getByTestId('designs-together')).toBeEnabled();
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
    await shot(page, `together-choose-${theme}`);
    await page.getByTestId('designs-cancel').click();
    await openAll(page);

    const all = await parts(page);
    expect(all.map((p) => p.error)).toEqual(Array(6).fill(null));
    const stamps = all.filter((p) => p.kind === 'stamp'), cutters = all.filter((p) => p.kind === 'cutter');
    expect([stamps.length, cutters.length]).toEqual([3, 3]);
    clear(stamps);
    clear(cutters);
    // Both start on the first plate, so in space they share their places.
    expect(stamps.some((s) => cutters.some((c) => overlap(s.box!, c.box!)))).toBe(true);
    await expect(page.getByTestId('simple-arrange')).toHaveCount(0);
    await expect(page.getByTestId('side-stamps')).toHaveAttribute('aria-pressed', 'true');

    // The cookie shows at the pointer, and not on the plate.
    expect(await page.evaluate(() => (window as unknown as { __charmStudio: { viewport: { cookieCount(): number } } }).__charmStudio.viewport.cookieCount())).toBe(0);
    await page.mouse.move(5, 400);
    await page.waitForTimeout(600);
    const at = await onPage(page, top(stamps[0]!.box!));
    await page.mouse.move(at.x - 3, at.y);
    await page.mouse.move(at.x, at.y, { steps: 3 });
    await expect(page.getByTestId('cookie-hover')).toBeVisible();
    await shot(page, `together-stamps-${theme}`);
    // Clicking the part under it still works, and the picture goes away with the pointer.
    await page.mouse.click(at.x, at.y);
    expect(await cs(page, (c) => c.useApp.getState().selection)).toEqual([stamps[0]!.id]);
    await page.mouse.move(5, 400);
    await page.getByTestId('cookie-preview-toggle').click();
    await page.mouse.move(at.x, at.y, { steps: 3 });
    await page.waitForTimeout(700);
    await expect(page.getByTestId('cookie-hover')).toHaveCount(0);
    await page.getByTestId('cookie-preview-toggle').click();

    await page.getByTestId('side-cutters').click();
    expect(await cs(page, (c) => c.useApp.getState().selection)).toEqual([]);
    await page.waitForTimeout(600);
    await expect(page.getByTestId('cookie-hover')).toHaveCount(0); // the pointer is on the button, not on a part
    await shot(page, `together-cutters-${theme}`);
    // Choosing a stamp in the list brings the stamps back.
    await cs(page, (c) => c.actions.setSelection([c.docStore.project.rootIds[0]!]));
    await expect(page.getByTestId('side-stamps')).toHaveAttribute('aria-pressed', 'true');

    const got: Download[] = [];
    page.on('download', (d) => got.push(d));
    await page.evaluate(() => (window as unknown as { __charmStudio: { printing: { setExportQuality: (q: string) => void } } }).__charmStudio.printing.setExportQuality('shapes'));
    await page.getByTestId('flow-export').click();
    await expect(page.getByTestId('export-title')).toContainText('ready to save');
    await expect(page.getByTestId('export-dialog')).toContainText('two files');
    await page.getByTestId('export-3mf').click();
    await expect.poll(() => got.length, { timeout: 60_000 }).toBe(2);
    expect(got.map((d) => d.suggestedFilename())).toEqual(['3 designs together - Stamps-GeometryOnly.3mf', '3 designs together - Cutters-GeometryOnly.3mf']);
    for (const [i, d] of got.entries()) {
      const xml = strFromU8(unzipSync(readFileSync((await d.path())!))['3D/3dmodel.model']!);
      const names = [...xml.matchAll(/<object [^>]*name="([^"]+)"/g)].map((m) => m[1]!);
      expect(names).toHaveLength(3);
      for (const n of names) expect(n).toMatch(i ? /cutter/ : /stamp/);
    }
    await expect(page.getByTestId('export-next-steps')).toContainText('one file at a time');
    await shot(page, `together-saved-${theme}`);
    await page.getByTestId('export-again-cutters').click();
    await expect.poll(() => got.length).toBe(3);
    expect(got[2]!.suggestedFilename()).toContain('Cutters');
    await expect(page.getByTestId('export-dialog')).toContainText('Stamps-GeometryOnly');
  });
}

test('a change to one stamp makes room on both sides, and the designs it came from stay as they were', async ({ page }) => {
  await three(page);
  await openAll(page);
  const before = await parts(page);
  // A bigger stamp also has a bigger cutter, on the other side.
  await page.evaluate(() => {
    const w = window as unknown as { __charmStudio: Cs };
    const s = w.__charmStudio.docStore as unknown as { project: Cs['docStore']['project']; transact(l: string, f: (d: { nodes: Record<string, { settings: { backing: object } }> }) => void): void };
    const id = s.project.rootIds[0]!;
    s.transact('Bigger', (d) => { Object.assign(d.nodes[id]!.settings.backing, { shape: 'circle', sizing: 'manual', widthMm: 100, heightMm: 100 }); });
  });
  await expect.poll(async () => {
    const now = await parts(page);
    const of = (k: string) => now.filter((p) => p.kind === k);
    const free = (l: typeof now) => l.every((a, i) => l.slice(i + 1).every((b) => !overlap(a.box!, b.box!)));
    return now[0]!.box!.max[0]! - now[0]!.box!.min[0]! > (before[0]!.box!.max[0]! - before[0]!.box!.min[0]!) * 1.3 && free(of('stamp')) && free(of('cutter'));
  }, { timeout: 30_000 }).toBe(true);
  // One step back undoes the size and the room that was made, on both sides.
  await cs(page, (c) => c.docStore.undo());
  expect((await parts(page)).map((p) => p.box)).toEqual(before.map((p) => p.box));

  // All together again and apart again.
  await page.getByTestId('side-together').click();
  await expect(page.getByTestId('side-choice')).toHaveCount(0);
  clear(await parts(page));
  await page.getByTestId('side-apart').click();
  await expect(page.getByTestId('side-choice')).toBeVisible();

  await menu(page, 'open');
  await expect(page.getByTestId('design-card')).toHaveCount(4);
  await expect(page.getByTestId('design-card').first()).toContainText('3 designs together');
  await expect(page.getByTestId('design-card').first()).toContainText('3 stamps and 3 cutters');
  // It opens again as it was left.
  await page.reload();
  await expect(page.getByTestId('side-choice')).toBeVisible();
});

test('closing the page while the designs are built leaves the open design as it is', async ({ page }) => {
  await three(page);
  await page.getByTestId('designs-choose').click();
  await page.getByTestId('designs-all').click();
  await page.getByTestId('designs-together').click();
  await page.getByTestId('designs-cancel').click({ timeout: 5000 }).catch(() => undefined);
  await page.waitForTimeout(3000);
  await expect(page.getByTestId('designs-page')).toHaveCount(0);
  const now = await parts(page);
  expect([2, 6]).toContain(now.length); // a fast computer may have finished first
  expect(now.every((p) => p.box && !p.error)).toBe(true);
});

test('a part that was hidden gets a place of its own when it is shown, and locked parts cannot end up in each other', async ({ page }) => {
  await three(page);
  await openAll(page);
  const set = (id: string, patch: object) => page.evaluate(([i, o]) => {
    const s = (window as unknown as { __charmStudio: { docStore: { transact(l: string, f: (d: { nodes: Record<string, object> }) => void): void } } }).__charmStudio.docStore;
    s.transact('Change', (d) => { Object.assign(d.nodes[i as string]!, o); });
  }, [id, patch] as const);
  const all = await parts(page);
  const stamps = all.filter((p) => p.kind === 'stamp'), cutters = all.filter((p) => p.kind === 'cutter');
  await set(stamps[0]!.id, { visible: false });
  await parts(page);
  // Arranged without it, so another stamp can now be in its place.
  await page.evaluate((id) => {
    const s = (window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { transform: object }> }; transact(l: string, f: (d: { nodes: Record<string, { transform: object }> }) => void): void } } }).__charmStudio.docStore;
    s.transact('Change', (d) => { d.nodes[id[0]!]!.transform = structuredClone(s.project.nodes[id[1]!]!.transform); });
  }, [stamps[0]!.id, stamps[1]!.id]);
  await page.getByTestId('side-together').click();
  await expect(page.getByTestId('side-apart')).toBeVisible();
  await parts(page);
  await set(stamps[0]!.id, { visible: true });
  await expect(async () => { clear(await parts(page)); }).toPass({ timeout: 20_000 });
  await page.getByTestId('side-apart').click();
  await expect(page.getByTestId('side-cutters')).toBeVisible();

  const now = await parts(page), box = (id: string) => now.find((p) => p.id === id)!.box!;
  const pair = stamps.flatMap((s) => cutters.map((c) => [s.id, c.id] as const)).find(([s, c]) => overlap(box(s), box(c)))!;
  for (const id of pair) await set(id, { locked: true });
  await parts(page);
  await page.getByTestId('side-together').click();
  await expect(page.getByText('is locked in the same place as a locked stamp')).toBeVisible();
  await expect(page.getByTestId('side-cutters')).toBeVisible();
});

test('stopping and starting again opens only the second choice, with every part in a place of its own', async ({ page }) => {
  await three(page);
  await page.getByTestId('designs-choose').click();
  await page.getByTestId('designs-all').click();
  await page.getByTestId('designs-together').click();
  await page.keyboard.press('Escape');
  await expect(async () => {
    if (await page.getByTestId('designs-page').count()) await page.keyboard.press('Escape');
    await expect(page.getByTestId('designs-page')).toHaveCount(0, { timeout: 500 });
  }).toPass();
  await menu(page, 'open');
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('designs-page')).toBeVisible();
  expect((await parts(page)).length).toBe(2);
  await openAll(page);
  const list = await parts(page);
  expect(list).toHaveLength(6);
  for (const kind of ['stamp', 'cutter']) clear(list.filter((p) => p.kind === kind));
});
