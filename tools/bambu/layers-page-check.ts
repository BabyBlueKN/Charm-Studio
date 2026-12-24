/**
 * "Show the layers" with the real thing (W-65): the built app from a server of its own on a free port, the installed Bambu Studio and Chrome, as the
 * owner would use it. Makes a cookie set from a picture, or opens a 3D model and splits it as planned, measures from the button to the layers and how
 * smoothly they are drawn, and takes labelled pictures. Nothing is sent to a printer. Needs `npm run build`.
 *
 *   node --import tsx tools/bambu/layers-page-check.ts --out <folder> [--picture fixtures/artwork/goat.png] [--nozzle 0.4] [--model file.glb] [--order layers|normal] [--join] [--look] [--keep]
 *
 * Names of files are not printed or drawn: a model may be private.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { chromium, expect, type Page } from '@playwright/test';

const arg = (n: string): string | undefined => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const out = resolve(arg('--out') ?? 'tools/bambu/out/layers-page'), LOGIN = 'owner@example.com', model = arg('--model');
mkdirSync(out, { recursive: true });
const port = await new Promise<number>((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => done(p)); }); }), site = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['tools/host.mjs'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CHARM_'))), CHARM_HOST_PORT: String(port), CHARM_SLICER: 'on', CHARM_SLICER_LOGIN: LOGIN, CHARM_SLICER_SITE: site } });
await new Promise<void>((done) => { server.stdout.on('data', (d: Buffer) => { if (String(d).includes('Slicing is switched on.')) done(); }); });
const chrome = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
type Lit = { measure(): { geometries: number; lines: number; ms: number; share: number }; setLayer(k: number): void };
type W = { __charmStudio: { layers?: Lit } };
let letter = 0;

async function open(login = LOGIN): Promise<Page> {
  const page = await (await chrome.newContext({ baseURL: site, viewport: { width: 1440, height: 900 }, acceptDownloads: true, extraHTTPHeaders: login ? { 'Tailscale-User-Login': login } : {} })).newPage();
  page.setDefaultTimeout(60_000);
  page.on('pageerror', (e) => console.log('  PAGE ERROR', e.message));
  await page.goto('/');
  return page;
}
async function shot(page: Page, name: string, label: string): Promise<void> {
  await page.mouse.move(5, 5);
  await page.waitForTimeout(700);
  const png = (await page.screenshot()).toString('base64'), size = page.viewportSize()!, p = await chrome.newPage({ viewport: { width: size.width, height: size.height + 44 } }), mark = String.fromCharCode(65 + letter++);
  await p.setContent(`<body style="margin:0;background:#fff"><p style="margin:0;height:44px;font:600 20px/44px sans-serif;padding-left:12px;color:#111">${mark}: ${label}</p><img src="data:image/png;base64,${png}" style="display:block"></body>`);
  await p.screenshot({ path: join(out, `${mark}-${name}.png`) });
  await p.close();
}
const to = async (page: Page, layer: number): Promise<void> => { await page.getByTestId('layer-number').fill(String(Math.max(1, Math.round(layer)))); await page.getByTestId('layer-number').press('Enter'); };
const most = async (page: Page): Promise<number> => Number((await page.getByTestId('layer-of').innerText()).replace(/\D/g, ''));

/** From the button to the layers on the screen. */
async function show(page: Page, what: string): Promise<void> {
  await expect(page.getByTestId('layers-show')).toBeEnabled({ timeout: 200_000 }).catch(async () => { throw new Error(`Nothing can be sliced (${what}). The page says: ${(await page.getByTestId('print-tab').innerText()).replace(/\s+/g, ' ')}`); });
  const says = new Map<string, number>(), t = Date.now();
  await page.getByTestId('layers-show').click();
  for (;;) {
    if (await page.locator('[data-testid=layers-stage][data-old=false]').count()) break;
    const now = await page.getByTestId('layers-says').innerText({ timeout: 500 }).catch(() => '');
    if (now && !says.has(now)) says.set(now, Date.now() - t);
    if (await page.getByTestId('layers-problem').count()) throw new Error(await page.getByTestId('layers-problem').innerText());
    await page.waitForTimeout(50);
  }
  console.log(`${what}: ${((Date.now() - t) / 1000).toFixed(1)} s from the button to the layers; ${[...says].map(([w, ms]) => `${(ms / 1000).toFixed(1)} s "${w}"`).join(', ')}`);
}
/** Each plate: what the page says, and how long pictures take. */
async function plates(page: Page): Promise<number> {
  let largest = 0, at = 0;
  const all = page.getByTestId('print-plate');
  for (let k = 0; k < await all.count(); k++) {
    await all.nth(k).click();
    await page.waitForTimeout(400);
    const said = await Promise.all(['layers-time', 'layers-grams', 'layers-thrown', 'layers-changes', 'layer-of'].map((i) => page.getByTestId(i).innerText()));
    const m = await page.evaluate(() => {
      const v = (window as unknown as W).__charmStudio.layers!, n = Number(document.querySelector<HTMLInputElement>('[data-testid=layer-slider]')!.max), whole = v.measure(), ms: number[] = [];
      for (let i = 1; i <= 40; i++) { v.setLayer(Math.round((n * i) / 40) - 1); ms.push(v.measure().ms); }
      ms.sort((a, b) => a - b);
      return { lines: whole.lines, middle: ms[20]!, slow: ms[36]!, most: ms[39]! };
    });
    console.log(`  plate ${k + 1}: ${said.slice(0, 4).join(', ')} changes, ${said[4]} layers; ${(await page.getByTestId('layers-bin').allInnerTexts()).join(' ').replace(/\s+/g, ' ')}; ${m.lines} lines, a picture while going through the layers ${m.middle.toFixed(1)} ms, slowest tenth ${m.slow.toFixed(1)}, slowest ${m.most.toFixed(1)}`);
    if (m.lines > largest) [largest, at] = [m.lines, k];
    // "Look at these": kinds and counts only, names may be private.
    if (await page.getByTestId('look-more').count()) await page.getByTestId('look-more').click();
    const rows = page.getByTestId('look-row');
    for (let r = 0; r < await rows.count(); r++) {
      const show = rows.nth(r).getByTestId('look-show'), fix = rows.nth(r).getByTestId('look-fix'), kind = await rows.nth(r).getAttribute('data-kind'), places = await show.count();
      if (places) await show.click();
      await page.waitForTimeout(500);
      const where = places ? await page.evaluate(() => { const { x, y, far } = (window as unknown as { __charmStudio: { layers: { ringAt(): { x: number; y: number; far: number } } } }).__charmStudio.layers.ringAt(); return `ring at ${Math.round(x)}, ${Math.round(y)}, seen from ${far.toFixed(0)} mm`; }) : 'no place';
      console.log(`    look: ${(await rows.nth(r).locator('p').first().innerText()).split(':')[0]!.replace(/\s*\?$/, '')}; ${where}${places ? `, layer ${await page.getByTestId('layer-number').inputValue()}, ${await show.innerText()}` : ''}${await fix.count() ? `; button "${await fix.innerText()}"` : ''}`);
      // What it says about it, without the sentences that are always there.
      await rows.nth(r).getByTestId('look-why').click();
      console.log(`      ${(await page.locator('.help-text .help-line').first().innerText())}`);
      await page.keyboard.press('Escape');
      if (process.argv.includes('--look')) await shot(page, `plate-${k + 1}-${kind}`, `${model ? 'a figure' : 'cookie set'}, plate ${k + 1}, Show me: ${kind}`);
    }
    if (!await rows.count()) console.log(`    look: ${await page.getByTestId('look-nothing').innerText()}`);
  }
  await all.nth(at).click();
  await page.waitForTimeout(400);
  return at;
}
/** All plates together, and the file as it is saved: what the page says. */
async function sum(page: Page, what: string): Promise<{ changes: number; grams: number; thrown: number; hours: number }> {
  let changes = 0, grams = 0, thrown = 0, hours = 0;
  const all = page.getByTestId('print-plate');
  for (let k = 0; k < await all.count(); k++) {
    await all.nth(k).click();
    const say = (i: string): Promise<string> => page.getByTestId(i).innerText();
    changes += Number(await say('layers-changes'));
    grams += parseFloat(await say('layers-grams'));
    thrown += parseFloat(await say('layers-thrown'));
    const t = await say('layers-time');
    hours += Number(/(\d+) h/.exec(t)?.[1] ?? 0) + Number(/(\d+) min/.exec(t)?.[1] ?? 0) / 60;
  }
  console.log(`  ${what}: ${changes} changes, ${thrown.toFixed(0)} of ${grams.toFixed(0)} g thrown away, ${hours.toFixed(1)} h`);
  return { changes, grams, thrown, hours };
}
/** Follows what the page offers to put together, as long as it does, and compares what it said with what came out. */
async function joins(page: Page, words: string): Promise<void> {
  const rows = async (): Promise<string> => { await page.getByTestId('view-choices').click(); const r = `${await page.locator('.print-colour-list').first().locator(':scope > li').count()} rows for ${await page.locator('[data-testid=print-colours] .print-dots i').count() + await page.locator('[data-testid=print-colours] .print-where > i').count()} colours`; await page.getByTestId('view-layers').click(); return r; };
  let was = await sum(page, `before (${await rows()})`);
  for (let step = 1; step <= 4; step++) {
    const all = page.getByTestId('print-plate');
    let at = -1;
    for (let k = 0, g = 0; k < await all.count(); k++) {
      await all.nth(k).click();
      const now = parseFloat(await page.getByTestId('layers-thrown').innerText());
      if (await page.getByTestId('layers-fewer').count() && now > g) [at, g] = [k, now];
    }
    if (at < 0) { console.log('  nothing more is offered'); break; }
    await all.nth(at).click();
    await to(page, (await most(page)) * 0.45);
    await page.getByTestId('layers-by-filament').click();
    console.log(`  offered on plate ${at + 1}: ${await page.getByTestId('layers-fewer').locator('p').innerText()}`);
    await shot(page, `colours-${step}-before`, `a figure, ${words}, ${step === 1 ? 'before' : `after ${step - 1}`}`);
    if (step === 1) { await page.getByTestId('view-choices').click(); await page.getByTestId('print-colours').scrollIntoViewIfNeeded(); await shot(page, 'colours-rows', 'one row for each filament'); await page.getByTestId('view-layers').click(); }
    await page.getByTestId('layers-join').click();
    // The way back gives the same layers again.
    if (step === 1) {
      await expect(page.getByTestId('layers-stage')).toHaveAttribute('data-old', 'true');
      await page.getByTestId('layers-side').getByTestId('print-join-undo').click();
      await expect(page.getByTestId('layers-stage')).toHaveAttribute('data-old', 'false');
      await page.getByTestId('layers-join').click();
    }
    await expect(page.getByTestId('layers-stage')).toHaveAttribute('data-old', 'true');
    await page.waitForTimeout(800);
    await show(page, `after ${step}`);
    const now = await sum(page, `after ${step} (${await rows()})`);
    console.log(`  so it saved ${(was.grams - now.grams).toFixed(0)} g and ${(was.hours - now.hours).toFixed(1)} h, ${was.changes - now.changes} changes`);
    was = now;
    await all.nth(at).click();
    await to(page, (await most(page)) * 0.45);
    await shot(page, `colours-${step}-after`, `a figure, ${words}, after putting together ${step === 1 ? 'once' : `${step} times`}`);
    if (step === 1) {
      await page.getByTestId('view-choices').click();
      const shades = page.getByTestId('print-shades').first();
      await shades.click();
      await shades.scrollIntoViewIfNeeded();
      await shot(page, 'colours-rows-after', 'colours that share a filament, opened');
      await shades.click();
      await page.getByTestId('view-layers').click();
    }
  }
}
/** Dragging the slider with the mouse, as a person does: the time between the pictures the browser shows. */
async function drag(page: Page): Promise<void> {
  const box = (await page.getByTestId('layer-slider').boundingBox())!, y = box.y + box.height / 2;
  // As text: esbuild gives named functions a helper that the page does not have.
  await page.evaluate('window.f = []; window.on = true; { let was = performance.now(); requestAnimationFrame(function tick(t) { window.f.push(t - was); was = t; if (window.on) requestAnimationFrame(tick); }); }');
  await page.mouse.move(box.x + box.width - 9, y);
  await page.mouse.down();
  for (let i = 0; i <= 120; i++) await page.mouse.move(box.x + 9 + (box.width - 18) * Math.abs(1 - i / 60), y);
  await page.mouse.up();
  const f = await page.evaluate(() => { const w = window as unknown as { f: number[]; on: boolean }; w.on = false; return w.f.slice(2).sort((a, b) => a - b); });
  console.log(`  dragging the slider: ${f.length} pictures, ${f[Math.floor(f.length / 2)]!.toFixed(1)} ms between two in the middle, slowest tenth ${f[Math.floor(f.length * 0.9)]!.toFixed(1)}, slowest ${f.at(-1)!.toFixed(1)}`);
}
const memory = async (page: Page): Promise<void> => {
  await page.getByTestId('view-choices').click();
  await page.waitForTimeout(500);
  console.log(`  after leaving the layers: ${await page.evaluate(() => (window as unknown as W).__charmStudio.layers === undefined && !document.querySelector('.layers-canvas'))} that nothing of them is on the graphics card`);
  await page.getByTestId('view-layers').click();
};

try {
  {
    const page = await open('someone@example.com');
    console.log(`someone else is told: ${await page.evaluate(async () => (await fetch('/__charm_status')).text())}`);
    await page.context().close();
  }
  if (!model) {
    const page = await open();
    for (const id of ['new-menu', 'open-studio', 'studio-picture']) if (await page.getByTestId(id).isVisible().catch(() => false)) await page.getByTestId(id).click();
    await page.getByTestId('import-file').setInputFiles(resolve(arg('--picture') ?? 'fixtures/artwork/goat.png'));
    await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 120_000 });
    await page.waitForTimeout(1500);
    await page.getByTestId('import-add').click();
    await page.getByTestId('tab-print').click();
    if (arg('--nozzle')) await page.getByTestId('print-more').locator('summary').click();
    if (arg('--nozzle')) await page.getByTestId('print-nozzle').selectOption(arg('--nozzle')!);
    await show(page, 'cookie set');
    await plates(page);
    await drag(page);
    await memory(page);
    // The quick quality too, then back: what is looked at is the usual one.
    for (const q of ['fast', 'fine']) {
      await page.getByTestId('view-choices').click();
      await page.getByTestId(`print-quality-${q}`).click();
      await show(page, `cookie set, ${q}`);
    }
    const n = await most(page);
    for (const by of ['kind', 'filament'] as const) {
      await page.getByTestId(`layers-by-${by}`).click();
      for (const [name, share] of [['low', 0.06], ['middle', 0.4], ['top', 1]] as const) {
        await to(page, n * share);
        await shot(page, `cookie-${by}-${name}`, `cookie set, ${name} layer, by ${by === 'kind' ? 'kind of line' : 'filament'}`);
      }
    }
    await page.getByTestId('layers-by-kind').click();
    await to(page, n * 0.4);
    await page.setViewportSize({ width: 1024, height: 768 });
    await shot(page, 'cookie-1024', 'cookie set, middle layer, 1024 x 768');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await shot(page, 'cookie-dark', 'cookie set, middle layer, dark');
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 300_000 }), page.getByTestId('print-save').click()]);
    console.log(`  saved after looking: ${readFileSync(await d.path()).length} bytes`);
  } else {
    const page = await open(), idle = () => expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: 400_000 });
    await page.getByTestId('tab-splitter').click();
    await page.getByTestId('model-input').setInputFiles({ name: 'figure.glb', mimeType: 'model/gltf-binary', buffer: readFileSync(resolve(model)) });
    await expect(page.getByTestId('model-height')).toBeVisible({ timeout: 200_000 });
    await idle();
    await page.getByTestId('auto-plan').click();
    await expect(page.getByTestId('plan-list')).toBeVisible({ timeout: 300_000 });
    await idle();
    await page.getByTestId('plan-cut').click();
    await expect(page.getByTestId('plan-list')).toHaveCount(0, { timeout: 450_000 });
    await idle();
    await page.getByTestId('tab-print').click();
    await page.getByTestId('print-printer').selectOption('N2S');
    await expect(page.getByTestId('print-colour').first()).toBeVisible({ timeout: 200_000 });
    await page.getByTestId('print-painted').selectOption('painted');
    for (const [order, words] of ([['layers', 'all together'], ['normal', 'one after another']] as const).filter(([o]) => !arg('--order') || arg('--order') === o)) {
      if (await page.getByTestId('view-choices').count()) await page.getByTestId('view-choices').click();
      await page.getByTestId('print-order-choice').selectOption(order);
      await page.waitForTimeout(600);
      // The project itself, to slice it by hand and look into what was found (look-check.ts reads the G-code).
      if (process.argv.includes('--keep')) {
        await expect(page.getByTestId('print-save')).toBeEnabled({ timeout: 200_000 });
        const [d] = await Promise.all([page.waitForEvent('download', { timeout: 300_000 }), page.getByTestId('print-save').click()]);
        writeFileSync(join(out, `${order}.3mf`), readFileSync((await d.path())!));
        continue;
      }
      await show(page, words);
      await plates(page);
      await drag(page);
      if (process.argv.includes('--join')) { await joins(page, words); continue; }
      const n = await most(page);
      await to(page, n * 0.45);
      await shot(page, `figure-${order}-kind`, `a figure, ${words}, by kind of line`);
      await page.getByTestId('layers-by-filament').click();
      await to(page, n * 0.8);
      await shot(page, `figure-${order}-filament`, `a figure, ${words}, by filament`);
      await page.getByTestId('layers-by-kind').click();
      // A plate with a purge piece by itself, when there is one: that is what one after another is about.
      for (const plate of await page.getByTestId('print-plate').all()) {
        await plate.click();
        if (!(await page.getByTestId('layers-legend').innerText()).includes('Purge piece')) continue;
        await to(page, (await most(page)) * 0.6);
        await shot(page, `figure-${order}-piece`, `a figure, ${words}, a plate with a purge piece`);
        break;
      }
    }
    if (!process.argv.includes('--keep')) await memory(page);
    // What the 3D Splitter itself says about standing, to compare with "May be knocked over". Without names.
    if (process.argv.includes('--look')) {
      await page.getByTestId('tab-splitter').click();
      const rows = page.getByTestId('lay-part');
      for (let k = 0; k < await rows.count(); k++) console.log(`  part ${k + 1} in the splitter: ${(await rows.nth(k).locator('[data-testid=stands], [data-testid=stands-wait]').allInnerTexts()).join(' ') || 'nothing said'}`);
    }
  }
} finally {
  await chrome.close();
  await new Promise((done) => { server.once('exit', done); server.kill(); });
}
