/**
 * The 3D views in the dark theme (W-78 b): a change of theme reaches everything in them at once, without the model being loaded again, and black,
 * white and skin stand out from the ground, as does the part that is chosen. On a doll made here of simple shapes. SHOTS=<folder> saves pictures.
 */
import { expect, test, type Page } from '@playwright/test';
import { viewColours } from '../../../packages/defaults/src/viewColours';
import { look, openToy } from './toy';
import { setTheme } from './theme';

test.setTimeout(240_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });

const THEMES = ['light', 'dark'] as const;
const HAIR = '#161616', FACE = '#e8b796', DRESS = '#f2f2f2';
type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const light = (c: Rgb): number => { const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as Rgb; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: Rgb, b: Rgb): number => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x) as [number, number]; return (hi + 0.05) / (lo + 0.05); };

/** A doll of three parts, in place of the figure that is open: black hair, a face of the colour of skin, a white dress. */
const dress = (page: Page) => page.evaluate(async ([hair, face, dress]) => {
  const { viewOfModel } = await import('/src/split/model.ts' as string);
  /** Turned round the upright axis: how far out and how high. */
  const turned = (id: string, tint: string, line: [number, number][], back = 0) => {
    const n = 64, p: number[] = [], m: number[] = [], f: number[] = [];
    line.forEach(([r, z], i) => {
      const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, l = Math.hypot(b[1] - a[1], b[0] - a[0]);
      for (let k = 0; k <= n; k++) {
        const t = (2 * Math.PI * k) / n, c = Math.cos(t), s = Math.sin(t);
        p.push(r * c, r * s + back, z);
        m.push((c * (b[1] - a[1])) / l, (s * (b[1] - a[1])) / l, (a[0] - b[0]) / l);
        if (i && k < n) { const q = i * (n + 1) + k, u = q - n - 1; f.push(u, u + 1, q, u + 1, q + 1, q); }
      }
    });
    return { id, tint, way: [0, 0, 0], visible: true, shape: { positions: new Float32Array(p), normals: new Float32Array(m), indices: new Uint32Array(f), cut: { positions: new Float32Array(), indices: new Uint32Array() } } };
  };
  const ball = (r: number, z: number): [number, number][] => Array.from({ length: 33 }, (_, i) => { const t = (Math.PI * i) / 32; return [r * Math.sin(t), z - r * Math.cos(t)]; });
  const v = viewOfModel.view;
  v.setGround(110, 0);
  v.setParts([turned('hair', hair!, ball(25, 74), 7), turned('face', face!, ball(21, 70)), turned('dress', dress!, [[0, 0], [30, 0], [31, 2], [24, 22], [11, 48], [9, 52], [0, 52]])]);
  v.select(null);
  v.fit();
}, [HAIR, FACE, DRESS] as const);
/** The canvas alone, as it is seen: the colour of a place, as shares of it, and how many places have this colour. */
async function seen(page: Page, places: Record<string, readonly [number, number]>, count?: string) {
  const box = (await page.getByTestId('parts-view').boundingBox())!, png = await page.screenshot({ clip: box });
  return page.evaluate(async ({ b64, places, count }) => {
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))], { type: 'image/png' })), g = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')!;
    g.drawImage(img, 0, 0);
    const at = Object.fromEntries(Object.entries(places).map(([k, [x, y]]) => [k, [...g.getImageData(Math.round(x * img.width), Math.round(y * img.height), 1, 1).data.slice(0, 3)]])), d = g.getImageData(0, 0, img.width, img.height).data;
    let many = 0;
    if (count) for (let i = 0; i < d.length; i += 4) if (Math.max(...count.map((c, k) => Math.abs(c - d[i + k]!))) < 12) many++;
    return { at: at as Record<string, [number, number, number]>, many };
  }, { b64: png.toString('base64'), places, count: count ? rgb(count) : null });
}
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const view = <T>(page: Page, call: string, ...args: unknown[]) => page.evaluate(async ({ call, args }) => { const { viewOfModel } = await import('/src/split/model.ts' as string); return viewOfModel.view[call](...args); }, { call, args }) as Promise<T>;

test('a doll with black hair, skin and a white dress, in both themes', async ({ page }) => {
  await openToy(page, 4);
  await setTheme(page, 'light');
  await look(page, 'front');
  await dress(page);
  await page.waitForTimeout(400);
  const front = { ground: [0.3, 0.12], hair: [0.5, 0.24], face: [0.5, 0.35], dress: [0.5, 0.72] } as const, was: Record<string, Rgb>[] = [], held: unknown[] = [];
  for (const theme of THEMES) {
    await setTheme(page, theme);
    await page.waitForTimeout(500);
    const { at } = await seen(page, front);
    expect(at['ground'], theme).toEqual(rgb(viewColours[theme].ground));
    was.push(at);
    held.push(await view(page, 'held'));
    await shot(page, `front-${theme}`);
    // The small pictures of the six sides are of the same theme.
    await expect.poll(async () => Math.abs(rgb(viewColours[theme].ground)[0] - await page.evaluate(() => {
      const i = document.querySelector<HTMLImageElement>('[data-testid="view-front"] img')!, g = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }).getContext('2d')!;
      g.drawImage(i, 0, 0, 128, 128);
      return g.getImageData(4, 4, 1, 1).data[0]!;
    }))).toBeLessThan(6);
  }
  // Nothing of the model was sent again, and it has the same colours.
  expect((held[1] as { parts: number }).parts).toBe(3);
  expect((held[1] as { geometries: number }).geometries).toBe((held[0] as { geometries: number }).geometries);
  for (const k of ['hair', 'face', 'dress']) expect(was[1]![k], k).toEqual(was[0]![k]);
  const dark = was[1]!;
  for (const [k, least] of [['hair', 1.6], ['face', 3], ['dress', 3]] as const) expect.soft(contrast(dark[k]!, dark['ground']!), k).toBeGreaterThan(least);

  // The chosen part: a line round it, and its own colours as they were. Some buttons over the view have that colour too.
  for (const [i, theme] of THEMES.entries()) {
    await setTheme(page, theme);
    await view(page, 'select', null);
    await page.waitForTimeout(400);
    const { accent } = viewColours[theme], buttons = (await seen(page, {}, accent)).many;
    for (const id of ['hair', 'dress']) {
      await view(page, 'select', id);
      await page.waitForTimeout(300);
      const now = await seen(page, front, accent);
      // As long as the way round the part, and 2.5 px wide: not over the part itself.
      expect(now.many - buttons, `${id} ${theme}`).toBeGreaterThan(700);
      expect(now.many - buttons, `${id} ${theme}`).toBeLessThan(4000);
      for (const k of ['hair', 'face', 'dress']) expect(now.at[k], `${k} ${theme}`).toEqual(was[i]![k]);
      await shot(page, `chosen-${id}-${theme}`);
    }
  }
  // What is clicked is still the part, not the line round it.
  const box = (await page.getByTestId('parts-view').boundingBox())!;
  expect(await view(page, 'standing', box.width * 0.5, box.height * 0.72)).toBeTruthy();

  if (process.env.SHOTS) {
    await page.evaluate(async () => {
      const { viewOfModel } = await import('/src/split/model.ts' as string), n = 60, ring = Float32Array.from(Array.from({ length: n }, (_, i) => { const t = (2 * Math.PI * i) / n; return [17.8 * Math.cos(t), 17.8 * Math.sin(t), 35]; }).flat());
      viewOfModel.view.select('hair');
      viewOfModel.view.setSeam('dress', { line: ring, dots: Float32Array.from(ring.filter((_, i) => Math.floor(i / 3) % 6 === 0)), closed: true, chosen: 7 });
      viewOfModel.view.setSizes('dress', { min: [-31, -31, 0], max: [31, 31, 52], labels: ['62 mm', '62 mm', '52 mm'] });
    });
    for (const way of [['front', [0.28, -1, 0.22]], ['below', [0.4, -1, -0.75]], ['back', [-0.3, 1, 0.5]]] as const) {
      await view(page, 'lookFrom', way[1]);
      await page.waitForTimeout(700);
      for (const theme of THEMES) { await setTheme(page, theme); await page.waitForTimeout(400); await shot(page, `${way[0]}-all-${theme}`); }
    }
  }
});

test('the 3D Editor: a change of theme reaches the ground, the edges and what is chosen at once', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await page.getByTestId('tab-editor').click();
  await setTheme(page, 'light');
  await page.evaluate(async ([hair, face, dress]) => {
    const w = (window as unknown as { __charmStudio: { docStore: unknown; kernel: { whenIdle(): Promise<void> }; commands: Record<string, (...a: unknown[]) => unknown>; actions: { viewFrom(d: number[]): void; setSelection(ids: string[]): void } } }).__charmStudio;
    const ids = ([['roundedBox', hair], ['sphere', face], ['cylinder', dress]] as const).map(([kind, color], i) => { const id = w.commands.addPrimitive!(w.docStore, kind, { offset: [i * 34 - 34, 0, 0] }) as string; w.commands.setColor!(w.docStore, [id], color); return id; });
    await w.kernel.whenIdle();
    w.actions.setSelection([ids[2]!]);
    w.actions.viewFrom([0.3, -1.4, 0.7]);
  }, [HAIR, FACE, DRESS] as const);
  await page.waitForTimeout(900);
  /** The colours of the edges that are drawn, and of the ground. */
  const drawn = () => page.evaluate(() => {
    type Thing = { type: string; children: Thing[]; material?: { color?: { getHexString(): string } } };
    const v = (window as unknown as { __charmStudio: { viewport: { objects: Thing; scene: { background: { getHexString(): string } } } } }).__charmStudio.viewport;
    return { ground: `#${v.scene.background.getHexString()}`, edges: v.objects.children.map((g) => `#${g.children.find((c) => c.type === 'LineSegments')!.material!.color!.getHexString()}`) };
  });
  for (const theme of ['light', 'dark', 'light', 'dark'] as const) {
    await setTheme(page, theme);
    const { ground, edge, selected } = viewColours[theme];
    await expect.poll(drawn).toEqual({ ground, edges: [edge.onDark, edge.line, selected] });
    await page.waitForTimeout(400);
    await shot(page, `editor-${theme}`);
  }
  if (process.env.SHOTS) {
    await page.evaluate(() => (window as unknown as { __charmStudio: { actions: { viewFrom(d: number[]): void } } }).__charmStudio.actions.viewFrom([0.3, -1, -0.8]));
    await page.waitForTimeout(700);
    for (const theme of THEMES) { await setTheme(page, theme); await page.waitForTimeout(400); await shot(page, `editor-below-${theme}`); }
  }
});
