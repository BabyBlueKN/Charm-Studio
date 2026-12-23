import { expect, test, type Page } from '@playwright/test';

/** Chosen and pointed-at pieces of a stamp's picture in the 3D view (W-67). */
type Vec = [number, number, number];
interface Tint { id: string; colour: string; rest: number; cookies: number }
interface Hook {
  docStore: { project: { nodes: Record<string, { transform: { position: Vec }; settings: { backingMm: number; mirror: boolean } }> } };
  commands: { addCookieSet(store: unknown, options: unknown): { stampId: string } };
  actions: { fitAll(): void };
  kernel: { whenIdle(): Promise<void> };
  useApp: { getState(): { selection: string[] }; setState(s: unknown): void };
  viewport: {
    screenPoint(p: number[]): [number, number];
    tintDrawn(which: 'chosen' | 'hover'): Tint | null;
    edgeColour(id: string): string | null;
    lookFrom(d: Vec, animate?: boolean): void;
    screenshot(): string;
    cookieCount(): number;
    gizmo: { object?: unknown };
  };
}

const EDGE = '#1d2330', SELECTED = '#ffb020', ACCENT = '#3157e0';

async function setup(page: Page, mode: 'deboss' | 'emboss' = 'deboss', cutter = false): Promise<string> {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  const id = await page.evaluate(async ({ mode, cutter }) => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
    const box = (x: number, r: number) => ({ outer: [[x - r, -r], [x + r, -r], [x + r, r], [x - r, r]], holes: [] });
    const { stampId } = cs.commands.addCookieSet(cs.docStore, { name: 'Squares', mode, cutter, handle: false, artwork: { detail: [box(-12, 5), box(12, 5)], silhouette: [box(0, 25)], source: null } });
    await cs.kernel.whenIdle();
    cs.actions.fitAll();
    return stampId;
  }, { mode, cutter });
  await page.getByTestId('view-split').click();
  await page.getByTestId('artwork-make-pieces').click();
  await expect(page.getByTestId('artwork-piece-0')).toBeVisible();
  await page.getByTestId('view-3d').click();
  await page.evaluate(async () => { const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio; await cs.kernel.whenIdle(); cs.actions.fitAll(); });
  return id;
}
/** Page point of a place on the picture, `up` mm above the stamp's face. */
async function at(page: Page, id: string, x: number, y: number, up: number): Promise<[number, number]> {
  const b = (await page.getByTestId('viewport').boundingBox())!;
  const q = await page.evaluate(({ id, x, y, up }) => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio, n = cs.docStore.project.nodes[id]!, p = n.transform.position;
    return cs.viewport.screenPoint([p[0] + (n.settings.mirror ? -x : x), p[1] + y, p[2] + n.settings.backingMm + up]);
  }, { id, x, y, up });
  return [b.x + q[0], b.y + q[1]];
}
const tint = (page: Page, which: 'chosen' | 'hover') => page.evaluate((w) => (window as unknown as { __charmStudio: Hook }).__charmStudio.viewport.tintDrawn(w), which);
const edge = (page: Page, id: string) => page.evaluate((i) => (window as unknown as { __charmStudio: Hook }).__charmStudio.viewport.edgeColour(i), id);
/** The colour drawn at a page point. */
const pixel = (page: Page, p: [number, number]) => page.evaluate(async ([x, y]) => {
  const img = new Image();
  img.src = (window as unknown as { __charmStudio: Hook }).__charmStudio.viewport.screenshot();
  await img.decode();
  const r = document.querySelector('.viewport-canvas')!.getBoundingClientRect(), c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0);
  return [...g.getImageData(Math.round((x! - r.left) * img.width / r.width), Math.round((y! - r.top) * img.height / r.height), 1, 1).data].slice(0, 3);
}, p);
const tap = async (page: Page, p: [number, number]) => { await page.mouse.move(...p); await page.mouse.down(); await page.mouse.up(); };
const blue = ([r, , b]: number[]) => b! - r!;

test('a chosen piece is coloured whole, the stamp around it is not outlined, and Escape gives the stamp back', async ({ page }) => {
  const id = await setup(page);
  const top = await at(page, id, -12, 0, 3), wall = await at(page, id, -12, -5.12, 1.5), ground = await at(page, id, 0, 0, 0);
  await page.mouse.move(...top);
  await expect.poll(() => tint(page, 'hover')).not.toBeNull();
  expect(await tint(page, 'chosen')).toBeNull();
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => tint(page, 'chosen')).toMatchObject({ id, colour: ACCENT });
  // It is not shown as pointed at any more, and the stamp keeps plain edges.
  expect(await tint(page, 'hover')).toBeNull();
  expect(await edge(page, id)).toBe(EDGE);
  const at3 = async (p: [number, number]) => blue(await pixel(page, p));
  expect(await at3(top)).toBeGreaterThan(120);
  expect(await at3(wall)).toBeGreaterThan(90);
  expect(await at3(ground)).toBeLessThan(40);
  await page.keyboard.press('Escape');
  await expect.poll(() => tint(page, 'chosen')).toBeNull();
  expect(await edge(page, id)).toBe(SELECTED);
  expect(await page.evaluate(() => (window as unknown as { __charmStudio: Hook }).__charmStudio.useApp.getState().selection)).toEqual([id]);
});

test('a click chooses what was lit, on a wall too; Shift adds, a second click lets go', async ({ page }) => {
  const id = await setup(page);
  const wall = await at(page, id, -12, -5.12, 1.5), other = await at(page, id, 12, 0, 3);
  await page.mouse.move(...wall);
  await expect.poll(() => tint(page, 'hover')).not.toBeNull();
  await page.mouse.down();
  await page.mouse.up();
  const count = page.getByTestId('viewport').getByTestId('piece-sliders');
  await expect(count).toHaveAttribute('data-count', '1');
  // Its neighbour is lit differently.
  await page.mouse.move(...other);
  await expect.poll(async () => (await tint(page, 'hover'))?.colour ?? ACCENT).not.toBe(ACCENT);
  await page.keyboard.down('Shift');
  await tap(page, other);
  await page.keyboard.up('Shift');
  await expect(count).toHaveAttribute('data-count', '2');
  await expect(page.getByTestId('dimension-x')).toHaveText('34 mm');
  await tap(page, other);
  await expect(count).toHaveAttribute('data-count', '1');
  await page.waitForTimeout(500);
  await tap(page, other);
  await expect(count).toHaveCount(0);
  expect(await edge(page, id)).toBe(SELECTED);
});

test('the width and height of a piece show from every side, clear of the box with the sliders', async ({ page }) => {
  const id = await setup(page);
  await tap(page, await at(page, id, -12, 0, 3));
  await page.mouse.move(5, 5);
  for (const from of [[0, -0.7, 1], [0.05, -0.05, 1], [1, -1, 0.3], [0.3, 1, 0.6]] as Vec[]) {
    await page.evaluate((d) => (window as unknown as { __charmStudio: Hook }).__charmStudio.viewport.lookFrom(d, false), from);
    const box = page.getByTestId('viewport').getByTestId('piece-sliders'), labels = [page.getByTestId('dimension-x'), page.getByTestId('dimension-y')];
    for (const l of labels) { await expect(l).toBeVisible(); await expect(l).toHaveText('10 mm'); }
    await expect.poll(async () => {
      const [s, ...r] = (await Promise.all([box, ...labels].map((l) => l.boundingBox()))) as { x: number; y: number; width: number; height: number }[];
      const hit = (p: typeof s, q: typeof s) => p!.x < q!.x + q!.width && q!.x < p!.x + p!.width && p!.y < q!.y + q!.height && q!.y < p!.y + p!.height;
      return hit(s, r[0]) || hit(s, r[1]) || hit(r[0], r[1]);
    }).toBe(false);
  }
  await expect(page.getByTestId('dimension-z')).toHaveCount(0);
});

test('an engraved piece is chosen by its recess, and its place on the cookie is coloured too', async ({ page }) => {
  const id = await setup(page, 'emboss', true);
  await tap(page, await at(page, id, 12, 1, -3));
  await expect.poll(() => tint(page, 'chosen')).toMatchObject({ id, colour: ACCENT });
  await page.evaluate(() => (window as unknown as { __charmStudio: Hook }).__charmStudio.useApp.setState({ cookiePreview: true }));
  await expect.poll(async () => (await tint(page, 'chosen'))?.cookies).toBeGreaterThan(0);
});

test('keys act on the chosen piece, not on its stamp: arrows as it is seen, Delete and Undo', async ({ page }) => {
  const id = await setup(page);
  const here = () => page.evaluate((id) => {
    const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio, n = cs.docStore.project.nodes[id] as unknown as { transform: { position: Vec } } | undefined;
    return n ? n.transform.position : null;
  }, id);
  const pieces = () => page.evaluate((id) => ((window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.project.nodes[id] as unknown as { artwork: { design: { entities: unknown[] } } }).artwork.design.entities.length, id);
  const stood = await here(), x = async () => (await page.getByTestId('dimension-x').boundingBox())?.x ?? NaN; // not there for a moment while the stamp is made anew
  await tap(page, await at(page, id, 12, 0, 3));
  await expect.poll(() => tint(page, 'chosen')).toMatchObject({ id });
  await expect(page.getByTestId('dimension-x')).toHaveText('10 mm');
  let before = NaN;
  await expect.poll(async () => { const was = before; before = await x(); return Math.abs(before - was); }).toBeLessThan(0.5);
  // Right is right as it is seen, though the stamp is the mirrored picture. Ten steps, away from where it was at the left.
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(x).toBeGreaterThan(before + 5);
  expect(await here()).toEqual(stood);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => Math.abs((await x()) - before)).toBeLessThan(2);
  expect(await pieces()).toBe(2);
  await page.keyboard.press('Delete');
  await expect.poll(() => tint(page, 'chosen')).toBeNull();
  expect(await pieces()).toBe(1);
  expect(await here()).toEqual(stood);
  // The other piece is still there to be chosen; without a chosen piece Delete means the stamp again.
  await tap(page, await at(page, id, -12, 0, 3));
  await expect.poll(() => tint(page, 'chosen')).toMatchObject({ id });
  await page.keyboard.press('Escape');
  await expect.poll(() => tint(page, 'chosen')).toBeNull();
  await page.keyboard.press('Delete');
  await expect.poll(here).toBeNull();
});
