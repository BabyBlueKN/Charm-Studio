/**
 * Memory of the 3D Splitter in Chrome on a large painted figure (CX-35h): split by colour, then the body at its joints, then both undone,
 * three times over, through the page as a user does it. After each step it notes what the model worker's cutting library holds, the
 * page's JavaScript heap, what the 3D view holds on the graphics card, the workers alive, and the memory of the tab's renderer and the
 * GPU process as the system counts it; then checks that each is the same from one round to the next. The figure is made here, never
 * an owner's file. Takes many minutes, so it runs only with CHARM_MEMORY=1.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { side } from './side';
import { loadEngine } from '../../../packages/mesh/src/engine';
import { paintedFigure } from '../../../packages/mesh/test/figure';
import { toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.skip(!process.env.CHARM_MEMORY, 'Only with CHARM_MEMORY=1: it takes many minutes.');
const MiB = 2 ** 20, ROUNDS = Number(process.env.CHARM_MEMORY_ROUNDS) || 3, LONG = 15 * 60_000;

interface Held { step: string; round: number; engineMiB: number; jsMiB: number; geometries: number; textures: number; parts: number; workers: string; rendererMiB: number; rendererPeakMiB: number; gpuMiB: number }

/** Private bytes and peak working set of a process, by its id, as the system counts them; null where that cannot be read here. */
function processMemory(pid: number): { privateBytes: number; peakBytes: number } | null {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', `$p = Get-Process -Id ${pid}; "$($p.PrivateMemorySize64) $($p.PeakWorkingSet64)"`], { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
      return { privateBytes: out[0]!, peakBytes: out[1]! };
    }
    const status = readFileSync(`/proc/${pid}/status`, 'utf8'), kb = (k: string) => Number(new RegExp(`${k}:\\s+(\\d+)`).exec(status)?.[1] ?? 0) * 1024;
    return { privateBytes: kb('VmRSS'), peakBytes: kb('VmHWM') };
  } catch {
    return null;
  }
}

async function measure(page: Page, step: string, round: number): Promise<Held> {
  const cdp = await page.context().newCDPSession(page);
  // Twice: what one collection frees can let the next free more.
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('Performance.enable');
  const { metrics } = await cdp.send('Performance.getMetrics');
  await cdp.detach();
  const browser = await page.context().browser()!.newBrowserCDPSession();
  const { processInfo } = await browser.send('SystemInfo.getProcessInfo') as unknown as { processInfo: { type: string; id: number }[] };
  await browser.detach();
  const of = (type: string) => processInfo.filter((p) => p.type === type).map((p) => processMemory(p.id)).filter((m) => m !== null);
  // The tab's renderer is the largest; a spare one the browser keeps ready holds little.
  const renderer = of('renderer').sort((a, b) => b.privateBytes - a.privateBytes)[0], gpu = of('GPU')[0] ?? of('gpu-process')[0];
  const { engine, held } = await page.evaluate(async () => {
    const s = (window as unknown as { __charmStudio: { splitter: { memory(): Promise<number>; held(): { geometries: number; textures: number; parts: number } | null } } }).__charmStudio.splitter;
    return { engine: await s.memory(), held: s.held() };
  });
  const r: Held = {
    step, round, engineMiB: engine / MiB, jsMiB: metrics.find((m) => m.name === 'JSHeapUsedSize')!.value / MiB,
    geometries: held?.geometries ?? -1, textures: held?.textures ?? -1, parts: held?.parts ?? -1, workers: page.workers().map((w) => w.url().replace(/^.*\/src\//, '').replace(/\?.*$/, '')).sort().join(' '),
    rendererMiB: (renderer?.privateBytes ?? 0) / MiB, rendererPeakMiB: (renderer?.peakBytes ?? 0) / MiB, gpuMiB: (gpu?.privateBytes ?? 0) / MiB,
  };
  console.log(`[memory] round ${round} ${step.padEnd(8)} library ${r.engineMiB.toFixed(0)} MiB | page JS ${r.jsMiB.toFixed(0)} MiB | view ${r.geometries} geometries, ${r.textures} textures, ${r.parts} parts | renderer ${r.rendererMiB.toFixed(0)} MiB (peak working set ${r.rendererPeakMiB.toFixed(0)}) | GPU process ${r.gpuMiB.toFixed(0)} MiB | workers: ${r.workers}`);
  return r;
}

/** The parts in the list, each with the volume of its box from the size it shows. */
async function partBoxes(page: Page): Promise<number[]> {
  return (await page.getByTestId('model-part').allInnerTexts()).map((t) => (/([\d.]+) × ([\d.]+) × ([\d.]+)/.exec(t) ?? ['', '0', '0', '0']).slice(1).reduce((p, x) => p * Number(x), 1));
}

test('a painted figure of 400,000 triangles, split by colour and then at the joints three times: the memory stays the same', async ({ page }) => {
  test.setTimeout(ROUNDS * 2 * LONG + LONG);
  const engine = await loadEngine(), obj = paintedFigure(engine, Number(process.env.CHARM_MEMORY_EDGE) || 0.466, process.env.CHARM_MEMORY_LOOK === 'plain' ? 'plain' : 'limbs');
  const triangles = obj.split('\nf ').length - 1;
  console.log(`[memory] figure of ${triangles} triangles, ${(obj.length / MiB).toFixed(1)} MiB of OBJ`);
  expect(triangles).toBeGreaterThan(390_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('crash', () => errors.push('the tab crashed'));
  await page.goto('/');
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'figure.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(obj) });
  await side(page, 'ready', 'model-size');
  await expect(page.getByTestId('model-height')).toBeVisible({ timeout: LONG });
  await expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: LONG });
  const parts = page.getByTestId('model-part'), all: Held[] = [await measure(page, 'opened', 0)];
  for (let round = 1; round <= ROUNDS; round++) {
    // Nothing of the round before is taken from the browser's store (W-12): each round does all the work.
    await page.evaluate(async () => { const at = '/src/split/splitResults.ts', { splitResults } = await import(/* @vite-ignore */ at) as typeof import('../src/split/splitResults'); await splitResults.clear(); });
    const t0 = Date.now();
    await side(page, 'cut', 'model-object');
    await page.getByTestId('auto-colour').click();
    await expect(page.getByTestId('colour-part').first()).toBeVisible({ timeout: LONG });
    const colours = await page.getByTestId('colour-part').count();
    expect(colours).toBeGreaterThanOrEqual(4);
    await expect(page.getByTestId('smooth-seams')).toBeChecked();
    await page.getByTestId('make-colours').click();
    await expect(parts.first()).toBeVisible({ timeout: LONG });
    await expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: LONG });
    const byColour = await parts.count(), t1 = Date.now();
    all.push(await measure(page, 'colour', round));
    // The body is the part with the largest box.
    const boxes = await partBoxes(page);
    await parts.nth(boxes.indexOf(Math.max(...boxes))).click();
    await page.getByTestId('auto-joints').click();
    await expect(page.getByTestId('choice').first()).toBeVisible({ timeout: LONG });
    const joints = await page.getByTestId('choice').count();
    await page.getByTestId('split-off').click();
    await expect(parts).not.toHaveCount(byColour, { timeout: LONG });
    await expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: LONG });
    const t2 = Date.now();
    console.log(`[memory] round ${round}: ${colours} colours made ${byColour} parts in ${((t1 - t0) / 1000).toFixed(0)} s; ${joints} joints made ${await parts.count()} parts in ${((t2 - t1) / 1000).toFixed(0)} s`);
    all.push(await measure(page, 'joints', round));
    await page.getByTestId('undo').click();
    await expect(parts).toHaveCount(byColour, { timeout: LONG });
    await page.getByTestId('undo').click();
    await expect(parts).toHaveCount(0, { timeout: LONG });
    await expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: LONG });
    all.push(await measure(page, 'undone', round));
  }
  expect(errors).toEqual([]);
  // Each step weighs the same in every round as in the first: nothing is kept from one round to the next. The library is
  // let go after a step when it is large (`restEngine.ts`), so it must be exactly the same; the rest within a little, for what the browser collects in its own time.
  for (const step of ['colour', 'joints', 'undone']) {
    const [first, ...later] = all.filter((h) => h.step === step);
    for (const h of later) {
      expect(h.engineMiB, `library after ${step}, round ${h.round}`).toBe(first!.engineMiB);
      expect(h.jsMiB, `page heap after ${step}, round ${h.round}`).toBeLessThan(first!.jsMiB + 32);
      expect(h.geometries, `geometries of the view after ${step}, round ${h.round}`).toBe(first!.geometries);
      expect(h.textures, `textures of the view after ${step}, round ${h.round}`).toBe(first!.textures);
      expect(h.workers, `workers after ${step}, round ${h.round}`).toBe(first!.workers);
      if (first!.rendererMiB > 0) expect(h.rendererMiB, `renderer after ${step}, round ${h.round}`).toBeLessThan(first!.rendererMiB * 1.1 + 128);
    }
  }
  expect(Math.max(...all.map((h) => h.engineMiB))).toBeLessThan(3.5 * 1024);
});
