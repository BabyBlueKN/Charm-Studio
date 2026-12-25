/** Get your model ready (CX-62): the first step in the 3D Splitter, on models made here. SHOTS=<folder> saves pictures. */
import { readFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { side } from './side';
import { sphere } from '../../../packages/mesh/test/shapes';
import { fingerThroughLeg } from '../../../packages/mesh/test/throughShapes';
import { bare } from './bare';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 640 } });
test.setTimeout(150_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ready-${name}.png` }); };

/** A ball in two colours whose border runs across its rows, all teeth, with a hole in it and a crumb beside it. */
function badBall(n: number): Buffer {
  const { positions: p, indices: x } = sphere(20, n), v: string[] = [], f: string[] = [], add = (q: readonly number[], c: string): number => v.push(`v ${q[0]} ${q[2]} ${-q[1]!} ${c}`);
  for (let t = 0; t < x.length; t += 3) {
    if (t === 3 * 1000) continue;
    const at = [0, 1, 2].map((k) => [...p.subarray(3 * x[t + k]!, 3 * x[t + k]! + 3)]), c = 0.6 * at[0]![0]! + 0.64 * at[0]![1]! + 0.48 * at[0]![2]! > 8 ? '0.1 0.1 0.1' : '0.9 0.45 0.1';
    f.push(`f ${at.map((q) => add(q, c)).join(' ')}`);
  }
  const from = v.length;
  for (let i = 0; i < 8; i++) add([30 + (i & 1), (i >> 1) & 1, 20 + (i >> 2)], '0.9 0.45 0.1');
  for (const q of [[1, 3, 4, 2], [5, 6, 8, 7], [1, 2, 6, 5], [3, 7, 8, 4], [1, 5, 7, 3], [2, 4, 8, 6]]) f.push(`f ${q.map((i) => from + i).join(' ')}`);
  return Buffer.from([...v, ...f].join('\n'));
}
async function start(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await page.getByTestId('tab-splitter').click();
}
async function open(page: Page, name: string, buffer: Buffer): Promise<void> {
  await page.getByTestId('model-input').setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
  await side(page, 'ready', 'model-size');
  await expect(page.getByTestId('model-height')).toBeVisible();
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
}
async function fits(page: Page): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
/** No words of the step are cut off or stand out of their button, whatever font this computer has. */
const cutOff = (page: Page): Promise<string[]> => page.getByRole('group', { name: 'Get your model ready' }).evaluate((s) => [...s.querySelectorAll<HTMLElement>('button, li, p, summary')].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map((e) => e.textContent!));

for (const theme of ['light', 'dark'] as const) {
  test(`Do it all for me: a broken model is made ready, looked at before and after, undone in one step and kept (${theme})`, async ({ page }) => {
    await start(page, theme);
    await open(page, 'bad ball.obj', badBall(160));
    const all = page.getByTestId('ready-all'), report = page.getByTestId('ready-report'), busy = page.getByTestId('model-busy');
    await expect(all).toBeEnabled({ timeout: 60_000 });
    await expect(page.getByTestId('model-faults')).toContainText('“Do it all for me” below repairs it');
    await side(page, 'ready', 'model-ready');
    await expect(page.getByTestId('ready-smooth')).toContainText('1 hole');
    await expect(page.getByTestId('ready-loose')).toContainText('1 bit');
    await expect(page.getByTestId('ready-colours')).toContainText('1 uneven line');
    await expect(page.getByTestId('ready-simplify')).toContainText('triangles');
    // Split it for me says what comes first.
    await side(page, 'cut', 'model-auto');
    await expect(page.getByTestId('ready-first')).toContainText('It has to be made ready before it can be split.');
    await expect(page.getByTestId('auto-plan')).toHaveCount(0);
    // Loose bits are shown before they go.
    await side(page, 'ready', 'model-ready');
    await page.getByTestId('ready-loose-show').click();
    await expect(page.getByTestId('check-shown')).toContainText('1 place');
    await shot(page, `todo-${theme}`);
    await fits(page);
    expect(await cutOff(page)).toEqual([]);
    // Wider letters, as another computer has them: the buttons grow with them.
    await page.addStyleTag({ content: '.model-side { letter-spacing: 0.12em; }' });
    expect(await cutOff(page)).toEqual([]);
    // Stopped: as it was.
    await all.click();
    await page.getByTestId('step-stop').click();
    await expect(busy).toHaveCount(0, { timeout: 15_000 });
    await expect(report).toHaveCount(0);
    await expect(page.getByTestId('model-problem')).toHaveCount(0);
    await expect(page.getByTestId('undo')).toBeDisabled();
    await all.click();
    await expect(report).toContainText('Filled 1 hole', { timeout: 90_000 });
    await expect(report).toContainText('Removed 1 loose crumb');
    await expect(report).toContainText('1 colour line made even');
    await expect(report).toContainText(/fewer triangles|Half as many triangles/);
    await expect(report).toContainText('Not needed: smoothing.');
    await expect(page.getByTestId('model-faults')).toHaveCount(0);
    await expect(page.getByTestId('ready-looking')).toHaveCount(0, { timeout: 60_000 });
    // Nothing is left to do, and it can be split.
    await expect(all).toHaveCount(0);
    await side(page, 'cut', 'model-auto');
    await expect(page.getByTestId('auto-plan')).toBeEnabled();
    await expect(page.getByTestId('ready-first')).toHaveCount(0);
    // Before and after, on the model.
    const view = page.getByTestId('parts-view');
    // The picture to compare with is one that stands still: a slow computer still draws here.
    let now = await view.screenshot(bare);
    await expect.poll(async () => { const was = now; now = await view.screenshot(bare); return now.equals(was); }, { intervals: [500] }).toBe(true);
    await side(page, 'ready', 'model-ready');
    await page.getByTestId('ready-before').click();
    await expect(page.getByTestId('ready-before')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await view.screenshot(bare)).equals(now)).toBe(false);
    await page.getByTestId('ready-after').click();
    await expect.poll(async () => (await view.screenshot(bare)).equals(now)).toBe(true);
    await shot(page, `done-${theme}`);
    await fits(page);
    expect(await cutOff(page)).toEqual([]);
    // Kept, and made again the same.
    const said = (await report.textContent())!;
    await page.waitForTimeout(1500);
    await page.reload();
    await page.getByTestId('tab-splitter').click();
    await page.getByTestId('kept-model').click();
    await expect(report).toHaveText(said, { timeout: 90_000 });
    await expect(busy).toHaveCount(0);
    await expect(page.getByTestId('model-problem')).toHaveCount(0);
    await expect(page.getByTestId('model-faults')).toHaveCount(0);
    // One undo takes all of it back.
    await page.getByTestId('undo').click();
    await expect(report).toHaveCount(0);
    await expect(page.getByTestId('undo')).toBeDisabled();
    await expect(page.getByTestId('model-faults')).toBeVisible();
    await page.getByTestId('redo').click();
    await expect(page.getByTestId('model-faults')).toHaveCount(0);
  });
}

test('a surface that goes through itself: found, repaired in one step, seen before and after, stopped, undone and kept', async ({ page }) => {
  // A leg that bends over and goes through itself as a finger, in two colours.
  const { positions: p, indices: x } = fingerThroughLeg(2, 96, 480), at = (v: number): number[] => [...p.subarray(3 * v, 3 * v + 3)];
  const file = Buffer.from([...Array.from({ length: p.length / 3 }, (_, v) => { const q = at(v); return `v ${q[0]} ${q[2]} ${-q[1]!} ${q[0]! > 9 ? '0.1 0.2 0.8' : '0.9 0.45 0.1'}`; }), ...Array.from({ length: x.length / 3 }, (_, t) => `f ${[...x.subarray(3 * t, 3 * t + 3)].map((v) => v + 1).join(' ')}`)].join('\n'));
  await start(page, 'light');
  await open(page, 'finger.obj', file);
  const smooth = page.getByTestId('ready-smooth'), go = page.getByTestId('ready-smooth-go'), report = page.getByTestId('ready-report'), busy = page.getByTestId('model-busy'), undo = page.getByTestId('undo');
  await expect(smooth).toContainText('Goes through itself in 1 place', { timeout: 60_000 });
  expect(await cutOff(page)).toEqual([]);
  await shot(page, 'through-todo');
  await go.click();
  await page.getByTestId('step-stop').click();
  await expect(busy).toHaveCount(0, { timeout: 15_000 });
  await expect(report).toHaveCount(0);
  await expect(undo).toBeDisabled();
  await go.click();
  await expect(report).toContainText('1 place where the surface went through itself: repaired', { timeout: 90_000 });
  await expect(page.getByTestId('model-faults')).toHaveCount(0);
  await expect(smooth).toContainText('Done', { timeout: 60_000 });
  expect(await cutOff(page)).toEqual([]);
  await shot(page, 'through-done');
  await page.getByTestId('ready-before').click();
  await expect(page.getByTestId('ready-before')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('ready-after').click();
  await fits(page);
  const said = (await report.textContent())!;
  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByTestId('tab-splitter').click();
  await page.getByTestId('kept-model').click();
  await expect(report).toHaveText(said, { timeout: 90_000 });
  await expect(page.getByTestId('model-faults')).toHaveCount(0);
  await undo.click();
  await expect(report).toHaveCount(0);
  await expect(undo).toBeDisabled();
  await expect(smooth).toContainText('Goes through itself in 1 place', { timeout: 60_000 });
});

test('each button does its own job, as one step', async ({ page }) => {
  await start(page, 'light');
  await open(page, 'bad ball.obj', badBall(72));
  const report = page.getByTestId('ready-report');
  await side(page, 'ready', 'model-ready');
  await page.getByTestId('ready-smooth-go').click();
  await expect(report).toContainText('Filled 1 hole');
  await expect(report).not.toContainText('colour');
  // It can be split now, and one sentence says what would still help.
  await side(page, 'cut', 'model-auto');
  await expect(page.getByTestId('ready-first')).toContainText('It splits better when it is made ready first.', { timeout: 30_000 });
  await expect(page.getByTestId('auto-plan')).toBeEnabled();
  await side(page, 'ready', 'model-ready');
  await expect(page.getByTestId('ready-smooth')).toContainText('Done');
  await page.getByTestId('ready-colours-go').click();
  await expect(report).toContainText('1 colour line made even');
  await page.getByTestId('ready-loose-go').click();
  await expect(report).toContainText('Removed 1 loose crumb');
  await side(page, 'cut', 'model-auto');
  await expect(page.getByTestId('ready-first')).toHaveCount(0);
  for (const gone of ['loose crumb', 'colour line']) {
    await page.getByTestId('undo').click();
    await expect(report).not.toContainText(gone);
  }
  await page.getByTestId('undo').click();
  await expect(report).toHaveCount(0);
});

test('pressed as soon as the model is there, it does just what it does later', async ({ page }) => {
  await start(page, 'light');
  const report = page.getByTestId('ready-report'), busy = page.getByTestId('model-busy'), said: string[] = [], files: Buffer[] = [];
  for (const wait of [false, true]) {
    await page.getByTestId('model-input').setInputFiles({ name: 'bad ball.obj', mimeType: 'application/octet-stream', buffer: badBall(100) });
    if (wait) {
      await side(page, 'ready', 'model-ready');
      await expect(page.getByTestId('ready-smooth')).toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(3000);
      await page.getByTestId('ready-all').click();
    } else {
      // In the very moment it can be pressed, long before the look is done.
      await side(page, 'ready', 'model-ready');
      await page.evaluate(() => new Promise<void>((go) => { const at = (): void => { const b = document.querySelector<HTMLButtonElement>('[data-testid="ready-all"]:not(:disabled)'); if (b) { b.click(); go(); } else requestAnimationFrame(at); }; at(); }));
      await expect(busy).toContainText('Looking at what this model needs');
    }
    await expect(report).toContainText('1 colour line made even', { timeout: 90_000 });
    await expect(busy).toHaveCount(0);
    said.push((await report.textContent())!);
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save-parts').click()]);
    files.push(readFileSync((await file.path())!));
    await page.getByTestId('model-close').click();
  }
  expect(said[1]).toBe(said[0]);
  expect(files[1]!.equals(files[0]!)).toBe(true);
});

test('a connector on a model made ready: seen through it, its sliders work, each undone by itself, and kept', async ({ page, baseURL }) => {
  const dev = baseURL!.startsWith('http://localhost:'), idle = () => expect(page.getByTestId('peg-joints')).toHaveAttribute('aria-busy', 'false', { timeout: 60_000 }), width = page.getByTestId('joint-peg-widthMm'), report = page.getByTestId('ready-report');
  const joint = () => page.evaluate(() => { const t = (window as unknown as { __charmStudio: { splitter: { joint(): { ask: { widthMm?: number } } | null; seeing(): { model: number; focus: { shapes: string[] } | null } } } }).__charmStudio.splitter, v = t.seeing(); return { width: t.joint()?.ask.widthMm, model: v.model, shapes: v.focus?.shapes.map((q) => q.split(' ')[0]).sort() }; });
  await start(page, 'light');
  await open(page, 'bad ball.obj', badBall(160));
  await side(page, 'ready', 'model-ready');
  await page.getByTestId('ready-all').click({ timeout: 60_000 });
  await expect(report).toContainText('Filled 1 hole', { timeout: 90_000 });
  const said = (await report.textContent())!;
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-flat').click();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2, { timeout: 60_000 });
  await side(page, 'join', 'model-pegs');
  await page.getByTestId('join-all-peg').click();
  await idle();
  await page.getByTestId('peg-joint').click();
  await expect(width).toBeVisible();
  // Seen through the model: only the faces of the cut, not the skin that was painted anew. Both halves lie on the cut, so the peg is loose, with a hole in each.
  if (dev) await expect.poll(async () => { const { model, shapes } = await joint(); return { model, shapes }; }).toEqual({ model: 0.25, shapes: ['face', 'face', 'hole', 'hole', 'plug'] });
  const was = Number(await width.inputValue()), b = (await page.getByTestId('joint-peg-widthMm-slider').scrollIntoViewIfNeeded(), (await page.getByTestId('joint-peg-widthMm-slider').boundingBox())!);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.2, b.y + b.height / 2, { steps: 4 });
  const now = Number(await width.inputValue());
  expect(now).not.toBe(was);
  if (dev) await expect.poll(async () => (await joint()).width).toBe(now);
  await page.mouse.up();
  await idle();
  await expect(width).toHaveValue(String(now));
  // Undo takes back the slider alone: the cut and the step stay.
  const undo = page.getByTestId('undo');
  await undo.click();
  await idle();
  await expect(width).toHaveValue(String(was));
  await expect(page.getByTestId('model-part')).toHaveCount(2);
  await page.getByTestId('redo').click();
  await idle();
  await expect(width).toHaveValue(String(now));
  // Kept, and opened again as it was.
  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByTestId('tab-splitter').click();
  await page.getByTestId('kept-model').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2, { timeout: 90_000 });
  await idle();
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
  await side(page, 'join', 'model-pegs');
  await page.getByTestId('peg-joint').click();
  await expect(width).toHaveValue(String(now));
  // Opened again, Undo goes by the steps of the model: the cut, then all of the step at once.
  await undo.click();
  await expect(page.getByTestId('model-part')).toHaveCount(0);
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await expect(report).toHaveText(said);
  await expect(page.getByTestId('model-faults')).toHaveCount(0);
  await undo.click();
  await expect(report).toHaveCount(0);
  await expect(undo).toBeDisabled();
  await expect(page.getByTestId('model-faults')).toBeVisible();
});

/** A ball of large triangles with a round black spot, a white one in it, and orange around them: all of it only in its picture. */
function pictureBall(): Buffer {
  const W = 1024, H = 512, { positions: p, indices: x } = sphere(20, 24), rows = Buffer.alloc((3 * W + 1) * H), n = x.length, pos = new Float32Array(3 * n), uv = new Float32Array(2 * n);
  const off = (a: number, b: number): number => 20 * Math.acos(Math.min(1, Math.cos(b) * Math.cos(a - Math.PI)));
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const d = off((2 * Math.PI * (c + 0.5)) / W, Math.PI * ((r + 0.5) / H - 0.5)); rows.set(d < 4 ? [245, 245, 245] : d < 9 ? [15, 15, 18] : [220, 110, 40], r * (3 * W + 1) + 1 + 3 * c); }
  for (let t = 0; t < n; t += 3) {
    const q = [0, 1, 2].map((k) => [...p.subarray(3 * x[t + k]!, 3 * x[t + k]! + 3)] as [number, number, number]), mid = Math.atan2(q[0]![1] + q[1]![1] + q[2]![1], q[0]![0] + q[1]![0] + q[2]![0]);
    q.forEach(([a, b, c], k) => {
      const turn = Math.hypot(a, b) < 1e-6 ? mid : Math.atan2(b, a), near = turn + 2 * Math.PI * Math.round((mid - turn) / (2 * Math.PI));
      pos.set([a, c, -b], 3 * (t + k));
      uv.set([near / (2 * Math.PI), 0.5 + Math.asin(Math.max(-1, Math.min(1, c / 20))) / Math.PI], 2 * (t + k));
    });
  }
  const chunk = (type: string, data: Uint8Array): Buffer => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(W, 0);
  head.writeUInt32BE(H, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
  const pad = (b: Buffer, by: number): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, by)]), at = [0, pos.byteLength, pos.byteLength + uv.byteLength], bin = pad(Buffer.concat([Buffer.from(pos.buffer), Buffer.from(uv.buffer), png]), 0);
  const text = pad(Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], textures: [{ source: 0 }], images: [{ bufferView: 2, mimeType: 'image/png' }], buffers: [{ byteLength: bin.length }],
    bufferViews: [pos.byteLength, uv.byteLength, png.length].map((byteLength, i) => ({ buffer: 0, byteOffset: at[i], byteLength })),
    accessors: [{ bufferView: 0, componentType: 5126, count: n, type: 'VEC3' }, { bufferView: 1, componentType: 5126, count: n, type: 'VEC2' }],
  })), 32), top = Buffer.alloc(20), mid = Buffer.alloc(8);
  [0x46546c67, 2, 28 + text.length + bin.length, text.length, 0x4e4f534a].forEach((v, i) => top.writeUInt32LE(v, 4 * i));
  mid.writeUInt32LE(bin.length, 0);
  mid.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([top, text, mid, bin]);
}

test('Fix colours on a model painted by a picture: round spots stay round, undone, done again and kept', async ({ page }) => {
  await start(page, 'light');
  await open(page, 'picture ball.glb', pictureBall());
  await side(page, 'ready', 'model-ready');
  const report = page.getByTestId('ready-report'), busy = page.getByTestId('model-busy'), view = page.getByTestId('parts-view');
  await expect(page.getByTestId('ready-colours')).toContainText('2 uneven lines', { timeout: 60_000 });
  await page.getByTestId('view-left').click();
  await page.waitForTimeout(600);
  /** Dots around the spots that changed clearly, as a share of the dark ones. */
  const box = (await view.boundingBox())!, picture = () => page.screenshot({ ...bare, clip: { x: box.x + box.width / 2 - 80, y: 280, width: 160, height: 160 } }), changed = (a: Buffer, b: Buffer): Promise<number> => page.evaluate(async (urls) => {
    const [p, q] = await Promise.all(urls.map(async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d')!; c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; })) as [Uint8ClampedArray, Uint8ClampedArray];
    let dark = 0, other = 0;
    for (let i = 0; i < p.length; i += 4) { if (p[i]! < 60 && p[i + 2]! < 60) dark++; if (Math.abs(p[i]! - q[i]!) > 90) other++; }
    return other / dark;
  }, [a, b].map((s) => `data:image/png;base64,${s.toString('base64')}`));
  const before = await picture();
  await shot(page, 'picture-before');
  await page.getByTestId('ready-colours-go').click();
  await expect(report).toContainText('2 colour lines made even', { timeout: 60_000 });
  await expect(busy).toHaveCount(0);
  await page.waitForTimeout(600);
  const after = await picture(), moved = await changed(before, after);
  await shot(page, 'picture-after');
  // Along its triangles alone the spots got corners.
  expect(moved).toBeLessThan(0.02);
  await page.getByTestId('undo').click();
  await expect(report).toHaveCount(0);
  await page.getByTestId('redo').click();
  await expect(report).toContainText('2 colour lines made even', { timeout: 60_000 });
  await expect(busy).toHaveCount(0);
  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByTestId('tab-splitter').click();
  await page.getByTestId('kept-model').click();
  await expect(report).toContainText('2 colour lines made even', { timeout: 60_000 });
  await expect(page.getByTestId('model-problem')).toHaveCount(0);
});
