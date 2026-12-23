/** W-23c: the photo view shows a filament's catalogue colour, measured as CIEDE2000 on flat matte swatches. */
import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { colourDistance, slotFor, type BambuCatalog } from '@charm-studio/catalog';

const catalog = JSON.parse(readFileSync(new URL('../../../packages/catalog/data/bambu.json', import.meta.url), 'utf8')) as BambuCatalog;

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

type V3 = { x: number; y: number; z: number; clone(): V3; set(x: number, y: number, z: number): V3; applyMatrix4(m: unknown): V3; project(c: unknown): V3 };
interface Layers { heightMm: number; ranges: { minZ: number; maxZ: number; heightMm: number }[] }
type W = { __charmStudio: {
  docStore: unknown;
  commands: Record<string, (...a: unknown[]) => unknown>;
  kernel: { whenIdle(): Promise<void> };
  pages: { openImport(o: object): void };
  actions: { viewFrom(d: number[]): void; setRenderMode(m: string): void; takePicture(): Promise<void>; setSelection(ids: string[]): void };
  viewport: { photoreal: { done: boolean }; setPhotoreal(s: object): void; fit(box: { min: number[]; max: number[] }, d: number[]): void; screenshot(): string; takePicture(l: Map<string, Layers>): void; printLayers: Map<string, Layers>; camera: unknown; entries: Map<string, { mesh: { matrixWorld: unknown; geometry: { boundingBox: { min: V3; max: V3 } } } }> };
} };

/** Colours of Bambu PLA Matte as the catalogue has them. */
const SWATCHES: [string, string][] = [
  ['Ivory White', '#FFFFFF'], ['Charcoal', '#000000'], ['Nardo Gray', '#757575'], ['Bone White', '#CBC6B8'],
  ['Scarlet Red', '#DE4343'], ['Lemon Yellow', '#F7D959'], ['Grass Green', '#61C680'], ['Marine Blue', '#0078BF'],
  ['Mandarin Orange', '#F99963'], ['Sakura Pink', '#E8AFCF'], ['Latte Brown', '#D3B7A7'], ['Plum', '#950051'],
];

/** `product` and `colour` as the catalogue names them. */
interface Part { kind: string; product: string; colour: string; at: number[]; params?: object }
/** Put parts on the plate, each with its own filament. */
const build = (page: Page, parts: Part[]) => page.evaluate(async (list) => {
  const w = (window as unknown as W).__charmStudio;
  const ids = list.map((p) => {
    const id = w.commands.addPrimitive!(w.docStore, p.kind, { offset: p.at, ...(p.params ? { params: p.params } : {}) }) as string;
    w.commands.printWith!(w.docStore, [id], p.slot);
    return id;
  });
  await w.kernel.whenIdle();
  w.actions.setSelection([]);
  return ids;
}, parts.map((p) => {
  const product = catalog.filaments.find((f) => f.name === p.product)!;
  return { ...p, slot: slotFor(product, product.colours.find((c) => c.name === p.colour)!) };
}));

/** Make the picture from one side; returns it as a PNG data URL. */
async function picture(page: Page, name: string, from: number[], samples = 128, background = 'studio-light', near?: string): Promise<string> {
  await page.evaluate(async ([d, n, bg, one]) => {
    const w = (window as unknown as W).__charmStudio;
    w.actions.setRenderMode('photoreal');
    w.actions.viewFrom(d as number[]);
    const b = one && w.viewport.entries.get(one as string)!;
    if (b) {
      const { min, max } = b.mesh.geometry.boundingBox, lo = min.clone().applyMatrix4(b.mesh.matrixWorld), hi = max.clone().applyMatrix4(b.mesh.matrixWorld);
      w.viewport.fit({ min: [lo.x, lo.y, lo.z], max: [hi.x, hi.y, hi.z] }, d as number[]);
    }
    w.viewport.setPhotoreal({ samples: n, background: bg });
    await new Promise((ok) => setTimeout(ok, 700)); // the camera turns to the new side
    await w.actions.takePicture();
  }, [from, samples, background, near] as const);
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__charmStudio.viewport.photoreal.done), { timeout: 60_000 }).toBe(true);
  const png = await page.evaluate(() => (window as unknown as W).__charmStudio.viewport.screenshot());
  if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/${name}.png`, Buffer.from(png.split(',')[1]!, 'base64'));
  return png;
}

/** Average colour of a small square in the middle of each part's top. */
const tops = (page: Page, png: string, ids: string[]) => page.evaluate(async ([url, list]) => {
  const { viewport: vp } = (window as unknown as W).__charmStudio;
  const img = await createImageBitmap(new Blob([Uint8Array.from(atob((url as string).split(',')[1]!), (c) => c.charCodeAt(0))], { type: 'image/png' }));
  const g = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')!;
  g.drawImage(img, 0, 0);
  return (list as string[]).map((id) => {
    const { mesh } = vp.entries.get(id)!;
    const b = mesh.geometry.boundingBox;
    const v = b.max.clone().set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.max.z).applyMatrix4(mesh.matrixWorld).project(vp.camera);
    const d = g.getImageData(Math.round(((v.x + 1) / 2) * img.width) - 4, Math.round(((1 - v.y) / 2) * img.height) - 4, 9, 9).data;
    const rgb = [0, 1, 2].map((c) => { let s = 0; for (let i = c; i < d.length; i += 4) s += d[i]!; return Math.round(s / (d.length / 4)); });
    return '#' + rgb.map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  });
}, [png, ids] as const);

const grid = (list: [string, string][], product: string): Part[] => list.map(([colour], i) => ({ kind: 'box', product, colour, at: [((i % 4) - 1.5) * 40, (1 - Math.floor(i / 4)) * 40, 0], params: { width: 30, depth: 30, height: 2 } }));

test('a matte filament shows its catalogue colour in the picture', async ({ page }) => {
  test.setTimeout(180_000);
  const ids = await build(page, grid(SWATCHES, 'Bambu PLA Matte'));
  for (const [view, from] of [['above', [0, -0.05, 1]], ['side', [0.7, -1, 0.9]]] as const) {
    const seen = await tops(page, await picture(page, `swatches-${view}`, [...from]), ids);
    const off = seen.map((hex, i) => colourDistance(SWATCHES[i]![1], hex));
    const mean = off.reduce((a, b) => a + b, 0) / off.length;
    if (process.env.COLOUR_LOG) console.log([view, ...SWATCHES.map(([n, hex], i) => `${n} ${hex} ${seen[i]} ${off[i]!.toFixed(1)}`), `mean ${mean.toFixed(1)} worst ${Math.max(...off).toFixed(1)}`].join('\n'));
    expect.soft(mean, `${view}: mean difference`).toBeLessThan(3);
    expect.soft(Math.max(...off), `${view}: worst difference`).toBeLessThan(6);
  }
});

test('every finish keeps the colour of its product', async ({ page }) => {
  const list: [string, string][] = [['Bambu PLA Basic', 'Cobalt Blue'], ['Bambu PETG HF', 'Lake Blue'], ['Bambu PLA Silk+', 'Gold'], ['Bambu PLA Silk+', 'Candy Red'], ['Bambu PLA Metal', 'Cobalt Blue Metallic'], ['Bambu PLA Metal', 'Iridium Gold Metallic'], ['Bambu PLA Galaxy', 'Purple'], ['Bambu PLA Sparkle', 'Crimson Red Sparkle'], ['Bambu PLA Glow', 'Glow Green'], ['Bambu PLA Wood', 'Clay Brown'], ['Bambu PLA-CF', 'Royal Blue'], ['Bambu PLA Marble', 'Red Granite']];
  const ids = await build(page, list.map(([product, colour], i) => ({ kind: 'box', product, colour, at: [((i % 4) - 1.5) * 40, (1 - Math.floor(i / 4)) * 40, 0], params: { width: 30, depth: 30, height: 2 } })));
  const hex = list.map(([product, colour]) => catalog.filaments.find((f) => f.name === product)!.colours.find((c) => c.name === colour)!.hex[0]!);
  for (const [view, from] of [['above', [0, -0.05, 1]], ['side', [0.7, -1, 0.9]]] as const) {
    const seen = await tops(page, await picture(page, `finish-swatches-${view}`, [...from]), ids);
    const off = seen.map((x, i) => colourDistance(hex[i]!, x));
    if (process.env.COLOUR_LOG) console.log([view, ...list.map((n, i) => `${n.join(' ')} ${hex[i]} ${seen[i]} ${off[i]!.toFixed(1)}`)].join('\n'));
    // Metal and silk change with the view, as the real ones do, so the average counts here.
    expect.soft(off.reduce((a, b) => a + b, 0) / off.length, view).toBeLessThan(5);
  }
});

/** The wall and the top of a 20 mm cube, `halfMm` of it above and below the middle filling the view; brightness row by row down the middle. */
async function cube(page: Page, id: string, layerMm: number | null, halfMm: number) {
  const url = await page.evaluate(async ([one, h, half]) => {
    const w = (window as unknown as W).__charmStudio;
    w.actions.setRenderMode('photoreal');
    const k = (half as number) / Math.sqrt(3);
    w.viewport.fit({ min: [-k, -10 - k, 18 - k], max: [k, -10 + k, 18 + k] }, [0.1, -1, 0.6]);
    w.viewport.setPhotoreal({ samples: 64, background: 'studio-light' });
    await w.kernel.whenIdle();
    await new Promise((ok) => setTimeout(ok, 300));
    w.viewport.takePicture(h ? new Map([[one, { heightMm: h, ranges: [] }]]) : new Map());
    while (!w.viewport.photoreal.done) await new Promise((ok) => setTimeout(ok, 50));
    return w.viewport.screenshot();
  }, [id, layerMm, halfMm] as const);
  if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/lines-${layerMm}-${halfMm}.png`, Buffer.from(url.split(',')[1]!, 'base64'));
  return page.evaluate(async ([png, one]) => {
    const { viewport: vp } = (window as unknown as W).__charmStudio;
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob(png!.split(',')[1]!), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const g = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')!;
    g.drawImage(img, 0, 0);
    const { mesh } = vp.entries.get(one!)!;
    const row = (y: number, z: number) => { const v = mesh.geometry.boundingBox.max.clone().set(0, y, z).project(vp.camera); return ((1 - v.y) / 2) * img.height; };
    const read = (from: number, to: number) => {
      const y0 = Math.max(0, Math.ceil(Math.min(from, to))), y1 = Math.min(img.height, Math.floor(Math.max(from, to)));
      const d = g.getImageData(Math.round(img.width / 2) - 4, y0, 8, y1 - y0).data;
      return Array.from({ length: y1 - y0 }, (_, y) => { let sum = 0; for (let i = y * 32; i < y * 32 + 32; i += 4) sum += d[i]! + d[i + 1]! + d[i + 2]!; return sum / 24; });
    };
    let seenMm = 0;
    for (let z = 0.5; z < 19.5; z += 0.01) if (row(-10, z) >= 0 && row(-10, z) < img.height) seenMm += 0.01;
    return { seenMm, wall: read(row(-10, 19.5), row(-10, 0.5)), top: read(row(-9.5, 20), row(9.5, 20)), pxPerMm: Math.abs(row(-10, 18) - row(-10, 17)) };
  }, [url, id] as const);
}
/** Biggest change from one row to the next but one: lines make it large, soft shading does not. */
const step = (v: number[]) => Math.max(...v.slice(2).map((x, i) => Math.abs(x - v[i]!)));

test('layer lines have the printed height, stay off level faces and leave no pattern when they are too fine to see', async ({ page }) => {
  // A small window: GitHub's machines have no graphics card, and each of these pictures is traced there by the processor.
  test.setTimeout(420_000);
  await page.setViewportSize({ width: 860, height: 600 });
  const [id] = await build(page, [{ kind: 'box', product: 'Bambu PLA Matte', colour: 'Nardo Gray', at: [0, 0, 0], params: { width: 20, depth: 20, height: 20 } }]);
  for (const mm of [0.2, 0.4]) {
    const near = await cube(page, id!, mm, 4), plain = await cube(page, id!, null, 4);
    // Lines as often as there are layers: count the times the difference goes up through its middle.
    const lines = near.wall.map((v, i) => v - plain.wall[i]!);
    const ups = lines.filter((v, i) => i > 0 && v > 0 && lines[i - 1]! <= 0).length, layers = near.seenMm / mm;
    if (process.env.COLOUR_LOG) console.log(mm, 'px per mm', near.pxPerMm.toFixed(1), 'lines', ups, 'layers', layers.toFixed(1), 'depth', step(lines).toFixed(1), 'mean', (lines.reduce((a, b) => a + b, 0) / lines.length).toFixed(2), 'top', step(near.top.map((v, i) => v - plain.top[i]!)).toFixed(2));
    expect(Math.abs(ups / layers - 1)).toBeLessThan(0.05);
    expect(step(lines), 'to be seen, but soft').toBeGreaterThan(3);
    expect(step(lines), 'to be seen, but soft').toBeLessThan(40);
    expect(Math.abs(lines.reduce((a, b) => a + b, 0) / lines.length), 'the colour stays').toBeLessThan(2);
    expect(Math.max(...near.top.map((v, i) => Math.abs(v - plain.top[i]!))), 'level face').toBeLessThanOrEqual(1);
  }
  // Farther and farther away, through the size where a line is about a pixel: never a slow false wave.
  for (const half of [15, 25, 40, 80]) {
    const far = await cube(page, id!, 0.2, half), plain = await cube(page, id!, null, half);
    const diff = far.wall.map((v, i) => v - plain.wall[i]!), wide = Math.max(6, Math.ceil(6 / (0.2 * far.pxPerMm)));
    // A soft window of six layers takes the lines themselves away and leaves what is slower than them.
    const soft = Array.from({ length: wide }, (_, k) => 1 - Math.cos((2 * Math.PI * (k + 0.5)) / wide));
    const waves = diff.slice(0, Math.max(1, diff.length - wide)).map((_, i) => Math.abs(soft.reduce((a, q, k) => a + q * (diff[i + k] ?? 0), 0) / wide));
    if (process.env.COLOUR_LOG) console.log('half', half, 'px per layer', (far.pxPerMm * 0.2).toFixed(2), 'lines', Math.max(...diff.map(Math.abs)).toFixed(1), 'wave', Math.max(...waves).toFixed(2));
    expect(Math.max(...waves), `false pattern at ${half} mm`).toBeLessThan(0.6);
  }
});

test('the picture of a cookie set uses the layer heights of its print plan', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1024, height: 640 });
  const svg = readFileSync(new URL('../../../fixtures/artwork/goat.svg', import.meta.url), 'utf8');
  await page.evaluate((s) => (window as unknown as W).__charmStudio.pages.openImport({ file: new File([s], 'goat.svg', { type: 'image/svg+xml' }), autoAdd: true }), svg);
  await page.waitForFunction(() => (window as unknown as W).__charmStudio.viewport.entries.size > 1, undefined, { timeout: 60_000 });
  await page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
  for (const [name, from] of [['a', [0.7, -1, 0.7]], ['b', [-1, -0.6, 0.35]]] as const) await picture(page, `set-${name}`, [...from], process.env.SHOTS ? 128 : 16);
  const layers = await page.evaluate(() => [...(window as unknown as W).__charmStudio.viewport.printLayers.values()]);
  expect(layers.length).toBeGreaterThan(1);
  for (const l of layers) expect(l.heightMm).toBeGreaterThan(0.03);
  expect(layers.some((l) => l.ranges.some((r) => r.heightMm < l.heightMm)), 'finer layers where the plan has them').toBe(true);
});

test('sparkle filament glitters: some flakes flash, most do not; a matte one has none', async ({ page }) => {
  const box = { kind: 'box', params: { width: 30, depth: 30, height: 2 } };
  const ids = await build(page, [{ ...box, product: 'Bambu PLA Sparkle', colour: 'Onyx Black Sparkle', at: [-20, 0, 0] }, { ...box, product: 'Bambu PLA Matte', colour: 'Charcoal', at: [20, 0, 0] }]);
  const png = await picture(page, 'glitter', [0.2, -1, 1.4]);
  const seen = await page.evaluate(async ([url, list]) => {
    const { viewport: vp } = (window as unknown as W).__charmStudio;
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob((url as string).split(',')[1]!), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const g = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')!;
    g.drawImage(img, 0, 0);
    return (list as string[]).map((id) => {
      const { mesh } = vp.entries.get(id)!, b = mesh.geometry.boundingBox;
      const v = b.max.clone().set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.max.z).applyMatrix4(mesh.matrixWorld).project(vp.camera);
      const d = g.getImageData(Math.round(((v.x + 1) / 2) * img.width) - 75, Math.round(((1 - v.y) / 2) * img.height) - 60, 150, 120).data;
      const light = Array.from({ length: d.length / 4 }, (_, i) => (d[i * 4]! + d[i * 4 + 1]! + d[i * 4 + 2]!) / 3).sort((a, c) => a - c);
      const base = light[light.length >> 1]!, flakes = light.filter((x) => x > base + 20);
      return { share: flakes.length / light.length, usual: (flakes[flakes.length >> 1] ?? base) - base, brightest: light[light.length - 1]! - base };
    });
  }, [png, ids] as const);
  if (process.env.COLOUR_LOG) console.log(JSON.stringify(seen));
  expect(seen[0]!.share).toBeGreaterThan(0.005);
  expect(seen[0]!.share).toBeLessThan(0.15);
  expect(seen[0]!.brightest).toBeGreaterThan(100);
  expect(seen[0]!.usual / seen[0]!.brightest).toBeLessThan(0.5);
  expect(seen[1]!.share).toBe(0);
});

/** Pictures to look at: every finish from two sides, near and far, and the normal view of the same parts. */
test('pictures of the finishes, for the eye', async ({ page }) => {
  test.skip(!process.env.SHOTS, 'set SHOTS to a folder');
  test.setTimeout(300_000);
  const spools: [string, string][] = [
    ['Bambu PLA Basic', 'Red'], ['Bambu PLA Matte', 'Scarlet Red'], ['Bambu PLA Silk+', 'Gold'], ['Bambu PLA Silk+', 'Candy Red'], ['Bambu PLA Metal', 'Cobalt Blue Metallic'], ['Bambu PLA Metal', 'Iridium Gold Metallic'],
    ['Bambu PLA Sparkle', 'Onyx Black Sparkle'], ['Bambu PLA Sparkle', 'Crimson Red Sparkle'], ['Bambu PLA Galaxy', 'Purple'], ['Bambu PLA Marble', 'White Marble'], ['Bambu PLA Translucent', 'Red'], ['Bambu PETG HF', 'Lake Blue'],
  ];
  const ids = await build(page, spools.map(([product, colour], i) => ({ kind: ['roundedBox', 'cylinder', 'sphere'][i % 3]!, product, colour, at: [((i % 4) - 1.5) * 32, (1 - Math.floor(i / 4)) * 32, 0] })));
  for (const [side, from] of [['a', [0.7, -1, 0.7]], ['b', [-1, -0.6, 0.35]]] as const) {
    for (const mode of ['quality', 'performance']) {
      const url = await page.evaluate(async ([m, d]) => {
        const w = (window as unknown as W).__charmStudio;
        w.actions.setRenderMode(m as string);
        w.actions.viewFrom(d as number[]);
        await w.kernel.whenIdle();
        await new Promise((ok) => setTimeout(ok, 1000));
        return w.viewport.screenshot();
      }, [mode, [...from]] as const);
      writeFileSync(`${process.env.SHOTS}/normal-${mode}-${side}.png`, Buffer.from(url.split(',')[1]!, 'base64'));
    }
    const t = Date.now();
    await picture(page, `finishes-far-${side}`, [...from], 256);
    if (process.env.COLOUR_LOG) console.log(side, 'picture of 256 samples', Date.now() - t, 'ms');
    for (const [i, name] of [[1, 'matte'], [6, 'sparkle'], [2, 'silk'], [4, 'metal']] as const) await picture(page, `near-${name}-${side}`, [...from], 256, 'studio-light', ids[i]);
  }
});
