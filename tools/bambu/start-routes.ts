/**
 * Every way to start a cookie set, through to sliced files (plan step C2). Acts as a first-time user in
 * Chrome: welcome screen, start page, "Save for printing". Then the installed Bambu Studio opens and
 * slices every saved 3MF for an A1 with a 0.4 mm nozzle and PLA. This shows that the files are whole and
 * can be printed, not that the parts fit. Nothing is printed. The photo route uses a drawing in place
 * of ChatGPT's answer; the redraw itself is checked by tools/test-charm-mcp.mjs.
 *
 *   npm run dev (or any running development server), then
 *   node --import tsx tools/bambu/start-routes.ts [--url http://localhost:5173] [--only name] [--studio dir] [--out dir]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { resolvePreset } from '@charm-studio/catalog';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { strFromU8, unzipSync } from 'fflate';

const arg = (name: string, d: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1]! : d;
};
const url = arg('--url', 'http://localhost:5173');
const only = arg('--only', '');
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe');
const out = resolve(arg('--out', 'tools/bambu/out'), 'start-routes');
const fixture = (n: string) => resolve('fixtures/artwork', n);
mkdirSync(out, { recursive: true });

const picture = async (page: Page, file: string) => {
  await page.getByTestId('welcome-picture').click();
  await page.getByTestId('import-file').setInputFiles(fixture(file));
  await page.getByTestId('import-add').click({ timeout: 90_000 });
};
const handles = async (page: Page, kind: 'hole' | 'flat') => {
  await page.getByTestId('welcome-empty').click();
  await page.getByTestId('new-menu').click();
  await page.getByTestId('create-handles').click();
  await page.getByTestId(`handles-${kind}`).click();
  await page.getByTestId('handles-make').click();
};
/** The parts a route makes; every other one a stamp and a cutter. */
const EXPECTED: Record<string, string> = { sizes: 'stamp,cutter,stamp,cutter,stamp,cutter', flat: 'stamp,cutter,handle', 'handles-in': Array(12).fill('handle').join(), 'handles-on': Array(12).fill('handle').join() };
const routes: Record<string, (page: Page) => Promise<void>> = {
  shape: async (page) => {
    await page.getByTestId('welcome-shape').click();
    await page.getByTestId('studio-shape-heart').click();
    await page.getByTestId('studio-create').click({ timeout: 60_000 });
  },
  'ready-made': async (page) => {
    await page.getByTestId('welcome-shape').click();
    await page.getByTestId('studio-library-bunny').click();
    await page.getByTestId('studio-create').click({ timeout: 60_000 });
  },
  'picture-goat': (page) => picture(page, 'goat.png'),
  'picture-jumpsuit': (page) => picture(page, 'jumpsuit.jpg'),
  name: async (page) => {
    await page.getByTestId('welcome-name').click();
    await page.getByTestId('text-content').fill('Emma');
    await page.getByTestId('text-cookie-size').waitFor({ timeout: 60_000 });
    await page.getByTestId('text-apply').click();
  },
  // One cookie made small and large as well (W-33).
  sizes: async (page) => {
    await picture(page, 'goat.png');
    await page.getByTestId('set-more-sizes').waitFor({ timeout: 60_000 });
    await page.getByTestId('set-more-sizes').click();
    await page.getByTestId('sizes-small').click();
    await page.getByTestId('sizes-large').click();
    await page.getByTestId('sizes-apply').click({ timeout: 60_000 });
    await page.getByTestId('sizes-page').waitFor({ state: 'detached', timeout: 120_000 });
  },
  // A stamp with a flat back and its own flat handle.
  flat: async (page) => {
    await page.getByTestId('welcome-shape').click();
    await page.getByTestId('studio-shape-circle').click();
    await page.locator('.modal.simple details.more-options > summary').click();
    await page.getByTestId('studio-with-hole').uncheck();
    await page.getByTestId('studio-with-handle').check();
    await page.getByTestId('studio-create').click({ timeout: 60_000 });
  },
  // A plate of handles, of each kind.
  'handles-in': (page) => handles(page, 'hole'),
  'handles-on': (page) => handles(page, 'flat'),
  photo: async (page) => {
    await page.getByTestId('welcome-photo').click();
    await page.getByTestId('redraw-photo').setInputFiles(fixture('goat.png'));
    await page.getByTestId('redraw-request').fill('the goat');
    await page.getByTestId('redraw-size').fill('70');
    await page.getByTestId('redraw-run').click();
    await page.getByTestId('redraw-use').click({ timeout: 60_000 });
    await page.getByTestId('import-add').click({ timeout: 90_000 });
  },
};

const write = (kind: 'machine' | 'process' | 'filament', name: string) => {
  const file = join(out, `${kind}.json`);
  writeFileSync(file, JSON.stringify(resolvePreset(bambuPresets, kind, name)));
  return file;
};
const settings = `${write('machine', 'Bambu Lab A1 0.4 nozzle')};${write('process', '0.20mm Standard @BBL A1')}`;
const filament = write('filament', 'Bambu PLA Basic @BBL A1');

interface Built { name: string; kind: string; error?: string; issues: string[] }
let failed = 0;
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' });
for (const [name, go] of Object.entries(routes)) {
  if (!name.includes(only)) continue;
  const dir = join(out, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const problems: string[] = [];
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  if (name === 'photo') {
    await page.addInitScript(() => localStorage.setItem('charm.mcp.pairing', 'pretend-pairing-code-for-this-check-only'));
    await page.route('**/__charm_status', (r) => r.fulfill({ json: { redraw: true } }));
    await page.route('**/__charm_redraw', (r) => r.fulfill({ json: (r.request().postDataJSON() as { action: string }).action === 'start' ? { job: 'check' }
      : { state: 'done', failed: [], items: [{ name: 'goat', image: readFileSync(fixture('goat.png')).toString('base64'), angle: 0, saved: '', report: { rounds: 1, checked: true, pass: true, hard: [], soft: [] } }] } }));
  }
  const sliced: string[] = [];
  try {
    await page.goto(url);
    const t0 = Date.now();
    await go(page);
    const save = page.getByTestId('flow-export');
    await page.waitForFunction(() => !(document.querySelector('[data-testid="flow-export"]') as HTMLButtonElement | null)?.disabled && !document.querySelector('.page'), undefined, { timeout: 120_000 });
    await page.evaluate(() => (window as unknown as { __charmStudio: { kernel: { whenIdle(): Promise<unknown> } } }).__charmStudio.kernel.whenIdle());
    await page.screenshot({ path: join(dir, 'set.png') });
    const parts = await page.evaluate(() => {
      const cs = (window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { id: string; kind: string; name: string }> } }; useApp: { getState: () => { results: Map<string, { error?: string; issues?: { severity: string; message: string }[] }> } } } }).__charmStudio;
      return Object.values(cs.docStore.project.nodes).map((n) => { const r = cs.useApp.getState().results.get(n.id); return { name: n.name, kind: n.kind, ...(r?.error ? { error: r.error } : {}), issues: (r?.issues ?? []).filter((i) => i.severity !== 'info').map((i) => i.message) }; });
    }) as Built[];
    if (parts.map((p) => p.kind).join() !== (EXPECTED[name] ?? 'stamp,cutter')) problems.push(`parts: ${parts.map((p) => p.kind).join()}`);
    for (const p of parts) if (p.error) problems.push(`${p.name}: ${p.error}`);
    await save.click();
    await page.getByTestId('export-3mf').waitFor({ timeout: 60_000 });
    const download = page.waitForEvent('download', { timeout: 120_000 });
    await page.getByTestId('export-3mf').click({ timeout: 60_000 });
    const d = await download;
    const file = join(dir, d.suggestedFilename());
    await d.saveAs(file);
    await page.getByTestId('export-next-steps').waitFor();
    await page.screenshot({ path: join(dir, 'saved.png') });
    const seconds = ((Date.now() - t0) / 1000).toFixed(1);
    const warnings = parts.flatMap((p) => p.issues.map((i) => `${p.name}: ${i}`));
    console.log(`${name}: ${d.suggestedFilename()}, ${seconds} s from the first click to the saved file${warnings.length ? `\n    notes: ${warnings.join('\n           ')}` : ''}`);
    const models = Object.entries(unzipSync(readFileSync(file))).filter(([n]) => n.endsWith('.3mf'));
    if (!models.length) problems.push('no 3MF in the download');
    for (const [n, bytes] of models) {
      const base = n.replace(/.*\//, '').replace(/\.3mf$/, '');
      const at = join(dir, base.replace(/[^\w.-]+/g, '_'));
      mkdirSync(at, { recursive: true });
      const model = join(at, 'charm.3mf');
      writeFileSync(model, bytes);
      if (!existsSync(exe)) { problems.push(`not sliced: no Bambu Studio at ${exe}`); continue; }
      const slice = () => spawnSync(exe, ['--outputdir', at, '--load-settings', settings, '--load-filaments', filament, '--arrange', '1', '--orient', '0', '--slice', '0', '--export-3mf', 'studio.3mf', model], { cwd: at, timeout: 600_000 });
      // Bambu Studio's command line stopped without a result once in 36 runs (2026-12-15, the same file then
      // sliced 15 times in a row): one more try, and it is said.
      const run = slice();
      if (!existsSync(join(at, 'result.json'))) {
        sliced.push(`${base}: Bambu Studio stopped without a result (exit ${run.status ?? run.signal}); tried again`);
        slice();
      }
      const result = existsSync(join(at, 'result.json')) ? (JSON.parse(readFileSync(join(at, 'result.json'), 'utf8')) as { return_code: number; error_string: string }) : null;
      const done = existsSync(join(at, 'studio.3mf')) ? unzipSync(readFileSync(join(at, 'studio.3mf'))) : {};
      const info = done['Metadata/slice_info.config'] ? strFromU8(done['Metadata/slice_info.config']) : '';
      const plates = [...info.matchAll(/key="weight" value="([\d.]+)"/g)].map((m) => Number(m[1]));
      const objects = [...info.matchAll(/<object [^>]*name="([^"]*)"/g)].map((m) => m[1]!);
      const warns = [...info.matchAll(/<warning msg="([^"]+)"/g)].map((m) => m[1]!);
      if (result?.return_code !== 0) problems.push(`${base}: Bambu Studio: ${result?.error_string ?? 'no result'}`);
      else if (!plates.some((w) => w > 0)) problems.push(`${base}: nothing was sliced`);
      sliced.push(`${base}: ${objects.length} objects (${objects.join(', ')}), ${plates.reduce((a, b) => a + b, 0).toFixed(1)} g on ${plates.length} plate${plates.length === 1 ? '' : 's'}${warns.length ? `, warnings: ${warns.join(', ')}` : ''}`);
    }
  } catch (e) {
    problems.push(e instanceof Error ? e.message.split('\n').slice(0, 4).join(' ') : String(e));
    await page.screenshot({ path: join(dir, 'stopped.png') }).catch(() => undefined);
  }
  await context.close();
  if (problems.length) failed++;
  for (const s of sliced) console.log(`    ${s}`);
  console.log(`${problems.length ? 'FAIL' : 'pass'} ${name}`);
  for (const p of problems) console.log(`    ${p}`);
}
await browser.close();
process.exit(failed ? 1 : 0);
