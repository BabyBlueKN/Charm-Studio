/**
 * Every way to start a cookie set, through to sliced files (plan step C2). Acts as a first-time user in
 * Chrome: welcome screen, start page, "Save for printing". Then the installed Bambu Studio opens and
 * slices every saved 3MF for an A1 with a 0.4 mm nozzle and PLA Tough+. This shows that the files are whole and
 * can be printed, not that the parts fit. Nothing is printed. The photo route uses a drawing in place
 * of ChatGPT's answer; the redraw itself is checked by tools/test-charm-mcp.mjs.
 *
 *   npm run dev (or any running development server), then
 *   node --import tsx tools/bambu/start-routes.ts [--url http://localhost:5173] [--only name] [--studio dir] [--out dir]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { chromium, type Download, type Page } from '@playwright/test';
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
const handles = async (page: Page, rows: readonly { kind: 'twist' | 'flat'; size?: number; count?: number }[]) => {
  await page.getByTestId('welcome-handles').click();
  for (const [i, r] of rows.entries()) {
    if (i) await page.getByTestId('handles-add').click();
    if (r.kind === 'flat') {
      await page.getByTestId(`handles-type-${i}`).click();
      await page.getByTestId('handle-type-flat').click();
    }
    if (r.size) {
      await page.getByTestId(`handles-size-${i}`).fill(String(r.size));
      await page.getByTestId(`handles-size-${i}`).press('Enter');
    }
    if (r.count) {
      await page.getByTestId(`handles-count-${i}`).fill(String(r.count));
      await page.getByTestId(`handles-count-${i}`).press('Enter');
    } else await page.getByTestId(`handles-fill-${i}`).click();
  }
  await page.getByTestId('handles-make').click();
};
/** The parts a route makes; every other one a stamp and a cutter. */
const EXPECTED: Record<string, string> = { sizes: 'stamp,cutter,stamp,cutter,stamp,cutter', flat: 'stamp,cutter,handle', 'handles-mixed': Array(22).fill('handle').join(), 'handles-full': Array(169).fill('handle').join(), 'handle-18': 'stamp,cutter,handle', locks: Array(10).fill('lockPart').join(), together: Array(10).fill('stamp,cutter').join() };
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
  // Plates of handles: both designs in several sizes, and as many as fit.
  'handles-mixed': (page) => handles(page, [{ kind: 'twist', count: 10 }, { kind: 'twist', size: 12, count: 4 }, { kind: 'twist', size: 30, count: 4 }, { kind: 'flat', size: 20, count: 4 }]),
  'handles-full': (page) => handles(page, [{ kind: 'twist' }]),
  // A set with the lock between stamp and cutter, and a plate of loose locks.
  lock: async (page) => {
    await page.getByTestId('welcome-shape').click();
    await page.getByTestId('studio-library-bunny').click();
    await page.getByTestId('studio-create').click({ timeout: 60_000 });
    await page.getByTestId('studio').waitFor({ state: 'hidden' });
    await page.evaluate(() => {
      const cs = (window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { id: string; kind: string }> } }; actions: { setSelection(ids: string[]): void } } }).__charmStudio;
      cs.actions.setSelection([Object.values(cs.docStore.project.nodes).find((n) => n.kind === 'stamp')!.id]);
    });
    await page.getByTestId('set-with-duolock').check();
  },
  locks: async (page) => {
    await page.getByTestId('welcome-handles').click();
    await page.getByTestId('sub-locks').click();
    await page.getByTestId('locks-make').click();
  },
  // A set with a hole in another size, and its handle in a file of its own.
  'handle-18': async (page) => {
    await page.getByTestId('welcome-shape').click();
    await page.getByTestId('studio-shape-circle').click();
    await page.locator('.modal.simple details.more-options > summary').click();
    await page.getByTestId('studio-handle-size').fill('18');
    await page.getByTestId('studio-handle-size').press('Enter');
    await page.getByTestId('studio-with-handle').check();
    await page.getByTestId('studio-create').click({ timeout: 60_000 });
  },
  // Ten kept designs opened together: the stamps are saved in one file and the cutters in another.
  together: async (page) => {
    const shape = async (id: string) => {
      await page.getByTestId('welcome-shape').click();
      await page.getByTestId(id).click();
      await page.getByTestId('studio-create').click({ timeout: 60_000 });
    };
    const ids = ['studio-library-bunny', ...['heart', 'star', 'circle'].map((s) => `studio-shape-${s}`)];
    const made = [() => picture(page, 'goat.png'), () => picture(page, 'jumpsuit.jpg'), ...[...ids, ...ids].map((id) => () => shape(id))];
    for (const [i, make] of made.entries()) {
      if (i) {
        if (!(await page.getByTestId('new-project').isVisible())) await page.getByTestId('project-menu').click();
        await page.getByTestId('new-project').click();
      }
      await make();
      await page.waitForFunction(() => !document.querySelector('.page') && (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[] } } } }).__charmStudio.docStore.project.rootIds.length === 2, undefined, { timeout: 90_000 });
      await page.evaluate(() => (window as unknown as { __charmStudio: { kernel: { whenIdle(): Promise<unknown> } } }).__charmStudio.kernel.whenIdle());
    }
    await page.getByTestId('open').click();
    await page.getByTestId('designs-choose').click();
    await page.getByTestId('designs-all').click();
    const t = Date.now();
    await page.getByTestId('designs-together').click();
    await page.getByTestId('designs-page').waitFor({ state: 'detached', timeout: 180_000 });
    console.log(`together: ten designs opened in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  },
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
const filament = write('filament', 'Bambu PLA Tough+ @BBL A1');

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
    const downloads: Download[] = [];
    page.on('download', (d) => downloads.push(d));
    await page.getByTestId('export-3mf').click({ timeout: 60_000 });
    await page.getByTestId('export-next-steps').waitFor({ timeout: 120_000 });
    await page.waitForTimeout(500);
    const expected = name === 'together' ? 2 : 1;
    if (downloads.length !== expected) problems.push(`${downloads.length} files saved, not ${expected}`);
    const files: string[] = [];
    for (const d of downloads) {
      files.push(join(dir, d.suggestedFilename()));
      await d.saveAs(files.at(-1)!);
    }
    await page.screenshot({ path: join(dir, 'saved.png') });
    const seconds = ((Date.now() - t0) / 1000).toFixed(1);
    const warnings = parts.flatMap((p) => p.issues.map((i) => `${p.name}: ${i}`));
    console.log(`${name}: ${downloads.map((d) => d.suggestedFilename()).join(', ')}, ${seconds} s from the first click to the saved file${warnings.length ? `\n    notes: ${warnings.join('\n           ')}` : ''}`);
    // A plate of handles is one project; everything else a ZIP with one or more files.
    const models = files.flatMap((file): [string, Uint8Array][] => (file.endsWith('.3mf') ? [[basename(file), readFileSync(file)]] : Object.entries(unzipSync(readFileSync(file))).filter(([n]) => n.endsWith('.3mf'))));
    if (!models.length) problems.push('no 3MF in the download');
    for (const [n, bytes] of models) {
      const base = n.replace(/.*\//, '').replace(/\.3mf$/, '');
      const at = join(dir, base.replace(/[^\w.-]+/g, '_'));
      mkdirSync(at, { recursive: true });
      const model = join(at, 'charm.3mf');
      writeFileSync(model, bytes);
      if (!existsSync(exe)) { problems.push(`not sliced: no Bambu Studio at ${exe}`); continue; }
      // A file with print settings is sliced with those, exactly as it was saved.
      const own = !!unzipSync(bytes, { filter: (f) => f.name === 'Metadata/project_settings.config' })['Metadata/project_settings.config'];
      const slice = () => spawnSync(exe, ['--outputdir', at, ...(own ? [] : ['--load-settings', settings, '--load-filaments', filament, '--arrange', '1', '--orient', '0']), '--slice', '0', '--export-3mf', 'studio.3mf', model], { cwd: at, timeout: 600_000 });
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
      sliced.push(`${base}${own ? ' (its own settings)' : ''}: ${objects.length} objects (${objects.length > 12 ? `${objects.slice(0, 3).join(', ')}, …` : objects.join(', ')}), ${plates.reduce((a, b) => a + b, 0).toFixed(1)} g on ${plates.length} plate${plates.length === 1 ? '' : 's'}${warns.length ? `, warnings: ${warns.join(', ')}` : ''}`);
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
