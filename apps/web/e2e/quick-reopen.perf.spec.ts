/**
 * How long a large split figure takes to open again, and Undo and Redo, in Chrome (W-12), and that what comes back is the same, byte for byte.
 * The figure is made here: about 100,000 triangles, or 400,000 with CHARM_REOPEN=large. `CHARM_REOPEN_FILE` measures a file of this computer
 * instead, which is never named in what is printed. `CHARM_REOPEN_GOAL=1` also lays all parts to look best. Takes many minutes, so it runs only with CHARM_REOPEN set. The load of the computer
 * stands beside every time.
 */
import { createHash } from 'node:crypto';
import { cpus } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { loadEngine } from '../../../packages/mesh/src/engine';
import { paintedFigure } from '../../../packages/mesh/test/figure';
import { side } from './side';
import { reloadForLibrary, toSplit } from './places';

const HOW = process.env.CHARM_REOPEN, LONG = 25 * 60_000, MiB = 2 ** 20;
test.skip(!HOW, 'Only with CHARM_REOPEN=1 or large: it takes many minutes.');
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 }, trace: 'off', actionTimeout: 60_000 });

type Call = { path: string; at: number; ms: number };
type W = { __calls: Call[]; __sums(): Promise<Record<string, string>>; __project(): Promise<string | null>; __quiet(): Promise<void>; __still(): Promise<void> };

async function listen(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const calls: Call[] = [], open = new Map<string, { path: string; at: number }>();
    (window as unknown as W).__calls = calls;
    const Real = window.Worker;
    window.Worker = class extends Real {
      constructor(url: string | URL, o?: WorkerOptions) {
        super(url, o);
        if (o?.name === 'model') this.addEventListener('message', (e: MessageEvent<{ id?: string }>) => { const c = open.get(e.data?.id ?? ''); if (c) { calls.push({ path: c.path, at: c.at, ms: performance.now() - c.at }); open.delete(e.data.id!); } });
      }
      override postMessage(m: unknown, t?: never) {
        const { id, path, type } = m as { id?: string; path?: string[]; type?: string };
        if (type === 'APPLY' && id) open.set(id, { path: path!.join('.'), at: performance.now() });
        super.postMessage(m, t as never);
      }
    };
  });
}
/** Helpers that use the modules the page itself runs on. */
async function helpers(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const at = (p: string): Promise<Record<string, never>> => import(/* @vite-ignore */ p) as Promise<Record<string, never>>;
    const model = await at('/src/split/model.ts') as unknown as typeof import('../src/split/model'), w = window as unknown as W;
    const sha = async (v: unknown): Promise<string> => {
      const chunks: Uint8Array[] = [], say = (s: string) => chunks.push(new TextEncoder().encode(s));
      const walk = (x: unknown): void => {
        if (ArrayBuffer.isView(x)) { say(`${x.constructor.name}${x.byteLength}`); chunks.push(new Uint8Array(x.buffer, x.byteOffset, x.byteLength)); }
        else if (Array.isArray(x)) { say('['); x.forEach(walk); say(']'); }
        else if (x && typeof x === 'object') { say('{'); for (const k of Object.keys(x).sort()) { if ((x as Record<string, unknown>)[k] === undefined) continue; say(k); walk((x as Record<string, unknown>)[k]); } say('}'); }
        else say(typeof x === 'number' && Object.is(x, -0) ? '-0' : `${JSON.stringify(x)}`);
      };
      walk(v);
      const all = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
      let o = 0;
      for (const c of chunks) { all.set(c, o); o += c.length; }
      return [...new Uint8Array(await crypto.subtle.digest('SHA-256', all))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
    };
    w.__quiet = model.quiet;
    // Also until it is known how each part stands and what holds it.
    w.__still = async () => { for (let since = performance.now(); performance.now() - since < 1500;) { if (model.useModel.getState().holding.length) since = performance.now(); await new Promise((r) => setTimeout(r, 50)); } };
    w.__sums = async () => {
      const s = model.useModel.getState(), out: Record<string, string> = {};
      for (const [i, q] of [...s.past.filter((q) => !q.lay), s.now].entries()) out[`step ${i}`] = await sha({ parts: q.parts, cuts: q.cuts, health: q.health && { ...q.health } });
      const { now: _, ...joined } = s.joined ?? { now: null };
      out.names = await sha(s.names); out.pegs = await sha(s.pegs); out.lay = await sha(s.lay); out.joined = await sha(joined); out.ways = await sha(s.ways?.parts); out.links = await sha(s.links); out.health = await sha(s.health); out.rough = await sha(s.rough);
      for (const p of s.now.parts) out[`mesh ${p.key}`] = await sha((await model.askModel(async (a) => a.save([{ key: p.key, name: p.key }], 'one', !!s.joined))).bytes);
      out.holds = await sha(model.holdsNow(s));
      return out;
    };
    w.__project = async () => {
      const { inksOfModel } = model, printing = await at('/src/printing/printing.ts') as unknown as typeof import('../src/printing/printing'), choice = await at('/src/split/inkChoice.ts') as unknown as typeof import('../src/split/inkChoice'), plates = await at('/src/split/plates.ts') as unknown as typeof import('../src/split/plates'), spools = await at('/src/printing/spools.ts') as unknown as typeof import('../src/printing/spools');
      const catalog = (await printing.loadCatalog())!, inks = await inksOfModel(choice.useInks.getState().most);
      if (!inks) return null;
      if (!plates.useSplitPrinter.getState().id) plates.choosePrinter(catalog.printers.find((p) => /X2D/.test(p.name) && /0\.4/.test(p.name))?.id ?? catalog.printers[0]!.id);
      const made = await choice.makeSplit(catalog, spools.planInks(inks.map((i) => i.hex), [], catalog, choice.useInks.getState().finish, {}));
      if (!made) return null;
      let text = '';
      for (let i = 0, b = made.files[0]!.bytes; i < b.length; i += 0x8000) text += String.fromCharCode(...b.subarray(i, i + 0x8000));
      return btoa(text);
    };
  });
}

/** How busy the processor is while something runs, in percent. */
function load(): () => number {
  const read = () => cpus().reduce((n, { times: t }) => ({ idle: n.idle + t.idle, all: n.all + t.idle + t.user + t.sys + t.nice + t.irq }), { idle: 0, all: 0 }), was = read();
  return () => { const is = read(); return Math.round(100 * (1 - (is.idle - was.idle) / Math.max(1, is.all - was.all))); };
}

test('a split figure opens again, and Undo and Redo', async ({ page }) => {
  test.setTimeout(4 * LONG);
  const own = process.env.CHARM_REOPEN_FILE, body = own ? readFileSync(own) : Buffer.from(paintedFigure(await loadEngine(), HOW === 'large' ? 0.466 : 0.95, 'body')), lines: string[] = [];
  const say = (s: string): void => { lines.push(s); console.log(`[reopen] ${s}`); if (process.env.CHARM_REOPEN_OUT) writeFileSync(process.env.CHARM_REOPEN_OUT, lines.join('\n')); };
  page.on('crash', () => say('THE PAGE CRASHED'));
  page.on('console', (m) => { if (m.type() === 'warning' && /kept/i.test(m.text())) say(`console: ${m.text().slice(0, 300)}`); });
  const memory = async (): Promise<string> => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('Performance.enable');
    const { metrics } = await cdp.send('Performance.getMetrics');
    await cdp.detach();
    const { all, engine } = await page.evaluate(async () => {
      const m = await (performance as unknown as { measureUserAgentSpecificMemory?: () => Promise<{ bytes: number }> }).measureUserAgentSpecificMemory?.().catch(() => null);
      return { all: m?.bytes ?? null, engine: await (window as unknown as { __charmStudio: { splitter: { memory(): Promise<number> } } }).__charmStudio.splitter.memory() };
    }), browser = await page.context().browser()!.newBrowserCDPSession(), { processInfo } = await browser.send('SystemInfo.getProcessInfo') as unknown as { processInfo: { type: string; id: number }[] };
    await browser.detach();
    const { execFileSync } = await import('node:child_process'), ids = processInfo.filter((p) => p.type === 'renderer').map((p) => p.id);
    const bytes = process.platform === 'win32' ? Math.max(...execFileSync('powershell.exe', ['-NoProfile', '-Command', `Get-Process -Id ${ids.join(',')} | ForEach-Object { $_.PrivateMemorySize64 }`], { encoding: 'utf8' }).trim().split(/\s+/).map(Number)) : 0;
    return `tab ${(bytes / MiB).toFixed(0)} MiB, page JS ${(metrics.find((m) => m.name === 'JSHeapUsedSize')!.value / MiB).toFixed(0)} MiB, library ${(engine / MiB).toFixed(0)} MiB${all ? `, all scripts ${(all / MiB).toFixed(0)} MiB` : ''}`;
  };
  /** Times something until the parts are there, and until all that follows from it is worked out. */
  const time = async (name: string, go: () => Promise<unknown>, whole = false): Promise<void> => {
    await page.evaluate(() => { (window as unknown as W).__calls && ((window as unknown as W).__calls.length = 0); }).catch(() => undefined);
    const busy = load(), t0 = Date.now();
    await go();
    await expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: LONG });
    const t1 = Date.now();
    await page.evaluate(() => (window as unknown as W).__quiet?.());
    const t2 = Date.now();
    if (whole) await page.evaluate(() => (window as unknown as W).__still());
    const t3 = Date.now() - 1500, calls = await page.evaluate(() => (window as unknown as W).__calls), sum = new Map<string, [number, number]>();
    for (const c of calls) { const s = sum.get(c.path) ?? [0, 0]; sum.set(c.path, [s[0] + 1, s[1] + c.ms]); }
    say(`${name}: usable after ${((t1 - t0) / 1000).toFixed(1)} s, all worked out after ${((t2 - t0) / 1000).toFixed(1)} s${whole ? `, with supports after ${((t3 - t0) / 1000).toFixed(1)} s` : ''}, load ${busy()}% | ${[...sum].filter(([, [, ms]]) => ms >= 50).sort((a, b) => b[1][1] - a[1][1]).map(([k, [n, ms]]) => `${k}${n > 1 ? ` ×${n}` : ''} ${(ms / 1000).toFixed(2)}`).join(', ')}`);
  };
  const files = (bytes: string | null): Record<string, string> => (bytes ? Object.fromEntries(Object.entries(unzipSync(new Uint8Array(Buffer.from(bytes, 'base64')))).map(([k, v]) => [k, createHash('sha256').update(v).digest('hex').slice(0, 16)])) : {});
  const sums = () => page.evaluate(() => (window as unknown as W).__sums()), project = async () => files(await page.evaluate(() => (window as unknown as W).__project()));
  await listen(page);
  await page.goto('/');
  await toSplit(page);
  await helpers(page);
  await time('open the file', async () => {
    await page.getByTestId('model-input').setInputFiles({ name: own ? 'model.glb' : 'figure.obj', mimeType: 'application/octet-stream', buffer: body });
    await expect(page.getByTestId('model-height')).toBeVisible({ timeout: LONG });
  });
  await side(page, 'ready', 'model-ready');
  await time('make ready', () => page.getByTestId('ready-all').click());
  await side(page, 'cut', 'model-auto');
  await time('plan', () => page.getByTestId('tool-split').click());
  await expect(page.getByTestId('plan-list')).toBeVisible();
  const planned = await page.getByTestId('plan-item').count();
  await time('cut as planned', () => page.getByTestId('plan-cut').click(), true);
  // Also for a purpose, with its own supports, when asked for.
  if (process.env.CHARM_REOPEN_GOAL) await time('all parts laid to look best', () => page.evaluate(async () => { const p = '/src/split/model.ts', m = await import(/* @vite-ignore */ p) as typeof import('../src/split/model'); m.setGoal('looks'); }), true);
  // Straight through the largest until there are twelve.
  await time('straight cuts to 12 parts', () => page.evaluate(async () => {
    const p = '/src/split/model.ts', m = await import(/* @vite-ignore */ p) as typeof import('../src/split/model');
    for (let i = 0; i < 12 && m.useModel.getState().now.parts.length < 12; i++) {
      const largest = [...m.useModel.getState().now.parts].sort((a, b) => b.volumeMm3 - a.volumeMm3)[Math.floor(i / 2) % 3]!;
      m.selectPart(largest.key);
      m.aim(i % 2 ? [0, 0, 1] : [1, 0, 0], 0.45);
      await m.quiet();
      await m.cutModel();
    }
  }), true);
  const parts = await page.getByTestId('model-part').count();
  say(`${own ? 'own model' : 'made-up figure'}: ${planned} in the plan, ${parts} parts, ${await memory()}`);
  if (process.env.CHARM_REOPEN_STOP === 'cut') return;
  const first = await sums();
  await time('undo', () => page.getByTestId('undo').click());
  await time('redo', () => page.getByTestId('redo').click());
  await time('undo ×4', async () => { for (let i = 0; i < 4; i++) await page.getByTestId('undo').click(); });
  await time('redo ×4', async () => { for (let i = 0; i < 4; i++) await page.getByTestId('redo').click(); }, true);
  const back = await sums(), otherwise = Object.keys(first).filter((k) => first[k] !== back[k]);
  say(otherwise.length ? `after undo and redo NOT THE SAME: ${otherwise.join(', ')}` : 'after undo and redo the same in every sum');
  await time('another connector', () => page.evaluate(async () => { const p = '/src/split/model.ts', m = await import(/* @vite-ignore */ p) as typeof import('../src/split/model'); m.setPegs({ gapMm: 0.2 }); }));
  await time('the connector as before', () => page.evaluate(async () => { const p = '/src/split/model.ts', m = await import(/* @vite-ignore */ p) as typeof import('../src/split/model'); m.setPegs({ gapMm: 0.15 }); }), true);
  say(`in use: ${await memory()}`);
  await page.waitForTimeout(3_000);
  // What is kept in the browser for it (nothing in a version before this).
  say(`kept: ${await page.evaluate(async () => {
    const at = '/src/split/splitResults.ts', { splitResults } = await import(/* @vite-ignore */ at) as typeof import('../src/split/splitResults'), of: Record<string, [number, number]> = {};
    let largest = 0;
    for (const c of await splitResults.list()) { const o = (of[c.kind] ??= [0, 0]); o[0]++; o[1] += c.bytes / 2 ** 20; largest = Math.max(largest, c.bytes / 2 ** 20); }
    const { quota = 0, usage = 0 } = await navigator.storage.estimate();
    return `${Object.entries(of).map(([k, [n, mb]]) => `${k} ${n} (${mb.toFixed(0)} MiB)`).join(', ')}; largest ${largest.toFixed(0)} MiB; the browser says ${(usage / 2 ** 20).toFixed(0)} MiB used of ${(quota / 2 ** 30).toFixed(0)} GiB`;
  }).catch(() => 'nothing')}`);
  const before = await sums(), saved = await project();
  await page.waitForTimeout(3000);
  for (const round of ['first', 'second']) {
    await reloadForLibrary(page);
    await toSplit(page);
    await helpers(page);
    await time(`open again, ${round} time`, async () => { await page.getByTestId('kept-model').first().click(); await expect(page.getByTestId('model-part')).toHaveCount(parts, { timeout: LONG }); }, true);
    expect(await page.getByTestId('model-problem').count(), 'nothing came out otherwise').toBe(0);
    say(`opened again: ${await memory()}`);
    const again = await sums(), other = Object.keys(before).filter((k) => again[k] !== before[k]);
    say(`${other.length ? `NOT THE SAME: ${other.join(', ')}` : 'the same in every sum'}: ${Object.entries(again).map(([k, v]) => `${k} ${v}`).join(' ')}`);
    const file = await project(), otherFile = Object.keys(saved).filter((k) => file[k] !== saved[k]);
    say(`3MF: ${Object.keys(file).length} files, ${otherFile.length ? `NOT THE SAME: ${otherFile.join(', ')}` : 'all the same'}`);
    await time('undo after opening', () => page.getByTestId('undo').click());
    await time('redo after opening', () => page.getByTestId('redo').click());
    await page.waitForTimeout(3000);
  }
});
