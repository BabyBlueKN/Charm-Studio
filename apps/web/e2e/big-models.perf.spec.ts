/**
 * How a model of 0.3, 1 or 2 million triangles feels in Chrome: from choosing the file until it is seen, how smoothly it turns, when the first
 * click finds a part, and the memory it takes. The figures are made here, as a 3D generator makes them; `CHARM_BIG_FILES` (paths with ; between)
 * measures files of this computer instead, which are never named in what is printed. The load of the computer stands beside, as it changes every
 * time. Runs only with CHARM_BIG, the sizes to measure: `CHARM_BIG=0.3,1,2`. A second test repairs the same figure with holes in it, cuts it
 * straight through and splits it by itself; it prints a fingerprint of every part that is saved, to compare two versions of the program.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { expect, test, type Page } from '@playwright/test';
import { loadEngine } from '../../../packages/mesh/src/engine';
import { BIG, bigFigure } from '../../../packages/mesh/test/bigFigure';
import { exportAs, toSplit } from './places';
import { planCut, side } from './side';

const FILES = (process.env.CHARM_BIG_FILES ?? '').split(';').filter(Boolean), SIZES = (process.env.CHARM_BIG ?? '').split(',').filter((s): s is keyof typeof BIG => s in BIG), LONG = 10 * 60_000, MiB = 2 ** 20;
test.skip(!process.env.CHARM_BIG, 'Only with CHARM_BIG=0.3,1,2: it takes minutes.');
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 }, trace: 'off' });

interface Watch { start: number; seen: number; free: number; calls: { path: string; at: number; ms: number }[]; stuck: { at: number; ms: number }[]; turn(ms: number): Promise<{ fps: number; worst: number }> }
type W = { __watch: Watch; __charmStudio: { splitter: { held(): { parts: number } | null }; cutTool: { getState(): { hover: unknown; working: string | null; points: unknown[] } } } };

async function watch(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as W, open = new Map<string, { path: string; at: number }>(), me: Watch = (w.__watch = {
      start: 0, seen: 0, free: 0, calls: [], stuck: [],
      /** Turns the model a little with every picture for so long, and back again: how many pictures there are in a second, and the longest wait for one. */
      async turn(ms) {
        const { viewOfModel } = await import(/* @vite-ignore */ '/src/split/model.ts' as string) as typeof import('../src/split/model'), gaps: number[] = [];
        let turned = 0;
        await new Promise<void>((done) => {
          let last = 0;
          const first = performance.now(), step = (now: number): void => { if (last) gaps.push(now - last); last = now; viewOfModel.view?.orbitBy(6, 0); turned += 6; if (performance.now() - first < ms) requestAnimationFrame(step); else done(); };
          requestAnimationFrame(step);
        });
        // How far it went depends on the load, and from some sides the click would land beside the model.
        viewOfModel.view?.orbitBy(-turned, 0);
        return { fps: (1000 * gaps.length) / gaps.reduce((a, b) => a + b, 0), worst: Math.max(...gaps) };
      },
    });
    new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (me.start) me.stuck.push({ at: e.startTime, ms: e.duration }); })).observe({ type: 'longtask' });
    document.addEventListener('change', (e) => {
      if ((e.target as HTMLElement).dataset?.['testid'] !== 'model-input' || me.start) return;
      me.start = performance.now();
      const look = (): void => { if (!w.__charmStudio.splitter.held()?.parts) return void requestAnimationFrame(look); requestAnimationFrame(() => setTimeout(() => { me.seen = performance.now(); }, 0)); };
      look();
    }, { capture: true });
    const Real = window.Worker;
    window.Worker = class extends Real {
      constructor(url: string | URL, o?: WorkerOptions) {
        super(url, o);
        if (o?.name === 'model') this.addEventListener('message', (e: MessageEvent<{ id?: string }>) => { const c = open.get(e.data?.id ?? ''); if (c) { me.calls.push({ path: c.path, at: c.at, ms: performance.now() - c.at }); open.delete(e.data.id!); } });
      }
      override postMessage(m: unknown, t?: never) {
        const { id, path, type } = m as { id?: string; path?: string[]; type?: string };
        if (type === 'APPLY' && id) open.set(id, { path: path!.join('.'), at: performance.now() });
        super.postMessage(m, t as never);
      }
    };
  });
}

/** Private bytes and peak working set of a process of the browser, as Windows counts them. */
function processMemory(pid: number): { now: number; peak: number } {
  try {
    const [now, peak] = execFileSync('powershell.exe', ['-NoProfile', '-Command', `$p = Get-Process -Id ${pid}; "$($p.PrivateMemorySize64) $($p.PeakWorkingSet64)"`], { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
    return { now: now! / MiB, peak: peak! / MiB };
  } catch {
    return { now: 0, peak: 0 };
  }
}
async function memory(page: Page): Promise<{ tab: number; peak: number; gpu: number }> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.detach();
  const browser = await page.context().browser()!.newBrowserCDPSession(), { processInfo } = await browser.send('SystemInfo.getProcessInfo') as unknown as { processInfo: { type: string; id: number }[] };
  await browser.detach();
  const of = (type: string) => processInfo.filter((p) => p.type === type).map((p) => processMemory(p.id)).sort((a, b) => b.now - a.now)[0] ?? { now: 0, peak: 0 }, tab = of('renderer');
  return { tab: tab.now, peak: tab.peak, gpu: of('GPU').now };
}
function load(): () => number {
  const read = () => cpus().reduce((n, { times: t }) => ({ idle: n.idle + t.idle, all: n.all + t.idle + t.user + t.sys + t.nice + t.irq }), { idle: 0, all: 0 }), was = read();
  return () => { const is = read(); return Math.round(100 * (1 - (is.idle - was.idle) / Math.max(1, is.all - was.all))); };
}

const folder = process.env.CHARM_BIG ? mkdtempSync(join(tmpdir(), 'charm-big-')) : '';
test.afterAll(() => { if (folder) rmSync(folder, { recursive: true, force: true }); });

for (const [name, path] of FILES.length ? FILES.map((f, i) => [`file ${i + 1}`, f] as const) : SIZES.map((s) => [`${s} million`, null] as const)) test(`a model of ${name}`, async ({ page }) => {
  test.setTimeout(2 * LONG);
  let file = path;
  if (!file) {
    const size = name.split(' ')[0] as keyof typeof BIG, { glb } = bigFigure(await loadEngine(), BIG[size]);
    writeFileSync((file = join(folder, `${size}.glb`)), glb);
  }
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('crash', () => errors.push('the tab crashed'));
  await watch(page);
  await page.goto('/');
  await toSplit(page);
  const busy = load(), get = <T>(f: (w: Watch) => T) => page.evaluate(`(${f.toString()})(window.__watch)`) as Promise<T>;
  await page.getByTestId('model-input').setInputFiles(file);
  await page.waitForFunction(() => (window as unknown as W).__watch.seen > 0, null, { timeout: LONG, polling: 50 });
  // Turned at once, while the rest is still worked out, as a person does.
  const early = await get((w) => w.turn(3000));
  await expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: LONG });
  await get((w) => { w.free = performance.now(); });
  const opened = await memory(page);
  await toSplit(page);
  await expect(page.getByTestId('tool-click')).toBeEnabled({ timeout: LONG });
  const pressed = await page.evaluate(() => performance.now());
  await page.getByTestId('tool-click').click();
  const box = (await page.getByTestId('parts-view').boundingBox())!;
  await page.waitForTimeout(300);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.38);
  await expect.poll(() => page.evaluate(() => { const t = (window as unknown as W).__charmStudio.cutTool.getState(); return !!t.working || t.points.length > 0; }), { message: 'the click met the model', timeout: 20_000 }).toBe(true);
  const answer = page.locator('[data-testid="tool-chosen"], [data-testid="tool-problem"]').filter({ hasNotText: 'Nothing is chosen' }).filter({ hasText: /\w/ }).first();
  await expect(answer).toBeVisible({ timeout: LONG });
  const found = await page.evaluate(() => performance.now()), said = await answer.innerText(), clicked = await memory(page), percent = busy();
  const later = await get((w) => w.turn(3000)), w = await get(({ start, seen, free, calls, stuck }) => ({ start, seen, free, calls, stuck }));
  const s = (ms: number) => (ms / 1000).toFixed(1), stuck = w.stuck.filter((q) => q.at < found);
  console.log([
    `[big] ${name}: seen after ${s(w.seen - w.start)} s | checked and free after ${s(w.free - w.start)} s | Click a part answers ${s(found - pressed)} s after it is pressed, ${s(found - w.start)} s in all (${FILES.length ? 'found something' : said})`,
    `  turning at once ${early.fps.toFixed(0)} pictures a second, longest wait ${early.worst.toFixed(0)} ms; later ${later.fps.toFixed(0)}, ${later.worst.toFixed(0)} ms`,
    `  page stuck ${stuck.length} times, ${s(stuck.reduce((n, q) => n + q.ms, 0))} s in all, longest ${stuck.reduce((n, q) => Math.max(n, q.ms), 0).toFixed(0)} ms`,
    `  memory of the tab ${opened.tab.toFixed(0)} MiB once open, ${clicked.tab.toFixed(0)} after the click, most ${clicked.peak.toFixed(0)}; graphics ${clicked.gpu.toFixed(0)} | computer ${percent} % busy`,
    `  ${w.calls.filter((c) => c.ms > 100).map((c) => `${c.path} at ${s(c.at - w.start)}: ${s(c.ms)}`).join(' | ')}`,
  ].join('\n'));
  expect(errors).toEqual([]);
});

/** What is saved: a short fingerprint of every file in it. */
async function saved(page: Page): Promise<string> {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: LONG }), exportAs(page)]);
  const files = Object.entries(unzipSync(readFileSync(await file.path()))).sort(([a], [b]) => (a < b ? -1 : 1));
  return files.map(([, bytes]) => `${createHash('sha256').update(bytes).digest('hex').slice(0, 10)}:${bytes.length}`).join(' ');
}

for (const size of SIZES) test(`a broken model of ${size} million is repaired, cut and split`, async ({ page }) => {
  test.setTimeout(4 * LONG);
  const file = join(folder, `${size} broken.glb`), errors: string[] = [], took: string[] = [], { glb, triangles } = bigFigure(await loadEngine(), BIG[size], true);
  writeFileSync(file, glb);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('crash', () => errors.push('the tab crashed'));
  await watch(page);
  await page.goto('/');
  await toSplit(page);
  let since = 0;
  const from = async (): Promise<void> => { since = await page.evaluate(() => performance.now()); }, to = async (what: string): Promise<void> => { took.push(`${what} ${(((await page.evaluate(() => performance.now())) - since) / 1000).toFixed(1)} s`); };
  const calm = () => expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: LONG }), part = page.getByTestId('model-part'), busy = load();
  await from();
  await page.getByTestId('model-input').setInputFiles(file);
  await page.waitForFunction(() => (window as unknown as W).__watch.seen > 0, null, { timeout: LONG, polling: 50 });
  await to('seen');
  await calm();
  await side(page, 'ready', 'model-ready');
  await expect(page.getByTestId('ready-all')).toBeEnabled({ timeout: LONG });
  await to('looked over');
  await from();
  await page.getByTestId('ready-all').click();
  await expect(page.getByTestId('ready-report')).toContainText('hole', { timeout: LONG });
  await calm();
  await to('repaired');
  await side(page, 'cut', 'model-cut');
  await from();
  await page.getByTestId('model-cut-flat').click();
  await expect(page.getByTestId('model-cut-go')).toBeEnabled({ timeout: LONG });
  await to('straight cut shown');
  await from();
  await page.getByTestId('model-cut-go').click();
  await expect.poll(() => part.count(), { timeout: LONG }).toBeGreaterThan(1);
  await calm();
  await to('straight cut made');
  const straight = await saved(page);
  await page.getByTestId('undo').click();
  await calm();
  await side(page, 'cut', 'model-auto');
  await from();
  await page.getByTestId('auto-plan').click();
  await expect(page.getByTestId('plan-list')).toBeVisible({ timeout: LONG });
  await calm();
  await to('plan of the split');
  await from();
  await page.getByTestId('plan-cut').click();
  await planCut(page, LONG);
  await to('split');
  const { peak } = await memory(page);
  console.log([`[big] ${size} million, broken (${triangles} triangles): ${took.join(' | ')} | memory most ${peak.toFixed(0)} MiB | computer ${busy()} % busy`, `  straight cut: ${straight}`, `  split, ${await part.count()} parts: ${await saved(page)}`].join('\n'));
  expect(errors).toEqual([]);
});
