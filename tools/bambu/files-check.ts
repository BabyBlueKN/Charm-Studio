/**
 * "Print several files" with the real thing (W-83): three made-up files are opened in the page, layers, filling and the order are chosen there, the 3MF is saved, and the
 * installed Bambu Studio slices it. The G-code is then read: is each object printed in its turn, are the layers as in the list of the file, is the filling denser where that
 * was chosen, and does the head stay clear of what stands already. Then the same after one press on "Fewest plates and filament changes", from one color on each plate. Sliced, not printed: nothing is sent to a printer.
 *
 *   npm run dev (in apps/web), then: node --import tsx tools/bambu/files-check.ts --site http://localhost:5173 [--out folder] [--printers N2S,N6]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { chromium, expect, type Locator, type Page } from '@playwright/test';
import { LINE_KINDS, type SlicedPlate } from '@charm-studio/bambu3mf/layers';
import { toPrint } from '../../apps/web/e2e/places';
import { readGcode } from './figures';

const arg = (name: string, or: string): string => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1]! : or; };
const out = resolve(arg('--out', 'tools/bambu/out/files')), site = arg('--site', 'http://localhost:5173'), exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe');

/* ------------------------------------------------------------------ the files */
type Rings = readonly (readonly [number, number])[];
/** Turned about the vertical: radius and height by turns, y up as in an OBJ. */
function turned(name: string, rows: Rings, rgb: string, at: number, base: number, n = 64): { text: string; count: number } {
  const v: string[] = [], f: string[] = [], id = (row: number, j: number): number => base + row * n + (j % n) + 1, low = base + rows.length * n + 1;
  for (const [r, z] of rows) for (let j = 0; j < n; j++) v.push(`v ${(at + r * Math.cos((2 * Math.PI * j) / n)).toFixed(5)} ${z.toFixed(5)} ${(-r * Math.sin((2 * Math.PI * j) / n)).toFixed(5)} ${rgb}`);
  v.push(`v ${at} ${rows[0]![1]} 0 ${rgb}`, `v ${at} ${rows.at(-1)![1]} 0 ${rgb}`);
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < n; j++) f.push(`f ${id(i, j)} ${id(i, j + 1)} ${id(i + 1, j + 1)}`, `f ${id(i, j)} ${id(i + 1, j + 1)} ${id(i + 1, j)}`);
  for (let j = 0; j < n; j++) f.push(`f ${low} ${id(0, j + 1)} ${id(0, j)}`, `f ${low + 1} ${id(rows.length - 1, j)} ${id(rows.length - 1, j + 1)}`);
  return { text: [`o ${name}`, ...v, ...f].join('\n'), count: rows.length * n + 2 };
}
/** Straight for 8 mm, then half a ball: 20 mm high. */
const DOME: Rings = [[12, 0], [12, 8], ...Array.from({ length: 23 }, (_, i): [number, number] => { const a = ((i + 1) * Math.PI) / 48; return [12 * Math.cos(a), 8 + 12 * Math.sin(a)]; }), [0.8, 20]];
const HIGH = { dome: 20, post: 18, tray: 3, tower: 70 } as const;
function files(): { name: string; mimeType: string; buffer: Buffer }[] {
  const of = (name: string, list: readonly (readonly [string, Rings, string])[]) => { let base = 0; const text = list.map(([n, rows, rgb], k) => { const t = turned(n, rows, rgb, k * 60, base); base += t.count; return t.text; }).join('\n'); return { name, mimeType: 'application/octet-stream', buffer: Buffer.from(`${text}\n`) }; };
  return [
    of('Toys.obj', [['dome', DOME, '0.9 0.1 0.1'], ['post', [[10, 0], [10, HIGH.post]], '0.1 0.2 0.9']]),
    of('Tray.obj', [['tray', [[25, 0], [25, HIGH.tray]], '0.95 0.95 0.95']]),
    of('Tower.obj', [['tower', [[9, 0], [9, HIGH.tower]], '0.1 0.6 0.2']]),
  ];
}

/* ------------------------------------------------------------------ the page */
const id = (page: Page, name: string): Locator => page.getByTestId(name), ready = (page: Page) => expect(id(page, 'print-save')).toBeEnabled({ timeout: 120_000 });
const part = (page: Page, name: string): Locator => id(page, 'sheet-part').filter({ hasText: name });
/** The order the page says, from the top. */
const turns = async (page: Page): Promise<string[]> => (await id(page, 'how-order-list').first().locator('li > span').allInnerTexts()).map((t) => t.trim());
async function saveAs(page: Page, file: string): Promise<void> {
  await ready(page);
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), id(page, 'print-save').click()]);
  await d.saveAs(file);
}
async function made(page: Page, printer: string, file: string, press: string): Promise<{ own: string[]; pressed: string[] }> {
  await page.addInitScript((p) => localStorage.setItem('charm-studio:splitter-printer', p), printer);
  await page.goto(site);
  await toPrint(page);
  await id(page, 'sheet-open').click();
  await id(page, 'sheet-input').setInputFiles(files());
  await expect(id(page, 'sheet-file')).toHaveCount(3, { timeout: 60_000 });
  await ready(page);
  // Layers of the dome, and a fuller place in the post.
  await part(page, 'dome').getByTestId('sheet-name').click();
  await id(page, 'sheet-prints').getByRole('radio', { name: 'Variable' }).first().click();
  await ready(page);
  await part(page, 'post').getByTestId('sheet-name').click();
  await id(page, 'how-more').locator('summary').click();
  await id(page, 'how-place-add').click();
  await ready(page);
  await part(page, 'post').getByTestId('sheet-name').click();
  // The dome before the post, which is lower: not the usual order.
  await id(page, 'how-order').locator('summary').click();
  const usual = await turns(page), at = usual.indexOf('dome');
  console.log(`  the usual order: ${usual.join(', ')}`);
  await id(page, 'how-grip').nth(at).press('ArrowUp');
  await expect.poll(() => turns(page)).not.toEqual(usual);
  await ready(page);
  const own = await turns(page);
  await saveAs(page, file);
  await id(page, 'arrange-colour').click();
  await expect(id(page, 'fewest-take')).toBeEnabled({ timeout: 120_000 });
  await id(page, 'fewest-take').click();
  await ready(page);
  const said = (await id(page, 'fewest-costs').innerText()).replace(/\s+/g, ' ');
  console.log(`  the button says: ${said}`);
  await saveAs(page, press);
  return { own, pressed: usual };
}

/* ------------------------------------------------------------------ the G-code */
interface Printed { name: string; layers: { z: number; h: number; from: number; to: number }[]; box: [number, number, number, number] }
/** Each object starts at the plate again. Known by how high it is. */
function objectsOf(p: SlicedPlate): Printed[] {
  const all: Printed[] = [];
  let last = Infinity;
  for (const l of p.layers) {
    if (l.z < last) { all.push({ name: '?', layers: [], box: [Infinity, Infinity, -Infinity, -Infinity] }); last = 0; }
    const o = all.at(-1)!;
    o.layers.push({ z: l.z, h: l.z - last, from: l.from, to: l.to });
    for (let i = 4 * l.from; i < 4 * l.to; i += 2) { const x = p.xy[i]!, y = p.xy[i + 1]!; o.box = [Math.min(o.box[0], x), Math.min(o.box[1], y), Math.max(o.box[2], x), Math.max(o.box[3], y)]; }
    last = l.z;
  }
  for (const o of all) { const top = o.layers.at(-1)!.z; o.name = Object.entries(HIGH).reduce((a, b) => (Math.abs(b[1] - top) < Math.abs(a[1] - top) ? b : a))[0]; }
  return all;
}
/** How thick a layer is to be at a height, from the list of the file. */
const wanted = (list: readonly number[], z: number): number => { let v = list[1]!; for (let i = 0; i + 3 < list.length; i += 2) if (z >= list[i]! && z <= list[i + 2]!) { const d = list[i + 2]! - list[i]!; v = d > 0 ? list[i + 1]! + ((z - list[i]!) / d) * (list[i + 3]! - list[i + 1]!) : list[i + 3]!; } return v; };
let faults = 0;
const say = (ok: boolean, text: string): void => { if (!ok) faults++; console.log(`  ${ok ? 'ok ' : 'NOT'} ${text}`); };

mkdirSync(out, { recursive: true });
const printers = arg('--printers', 'N2S,N6').split(','), browser = await chromium.launch({ channel: 'chrome' });
const saved: { printer: string; file: string; order: string[] }[] = [];
for (const printer of printers) {
  console.log(`${printer}: opened, chosen and saved in the page`);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), file = join(out, `${printer}.3mf`), press = join(out, `${printer}-fewest.3mf`), order = await made(page, printer, file, press);
  saved.push({ printer, file, order: order.own }, { printer: `${printer}-fewest`, file: press, order: order.pressed });
  await page.screenshot({ path: join(out, `${printer}.png`) });
  await page.close();
}
await browser.close();

for (const { printer, file, order } of saved) {
  const dir = join(out, printer), zip = unzipSync(readFileSync(file)), set = JSON.parse(strFromU8(zip['Metadata/project_settings.config']!)) as Record<string, string | string[]>;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'data'), { recursive: true });
  spawnSync(exe, ['--datadir', join(dir, 'data'), '--outputdir', dir, '--slice', '0', '--export-3mf', 'sliced.3mf', file], { cwd: dir, stdio: 'ignore', windowsHide: true, timeout: 600_000 });
  const result = existsSync(join(dir, 'result.json')) ? (JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8')) as { return_code: number; error_string: string; sliced_plates?: { warning_message?: string }[] }) : null;
  console.log(`${printer}: sliced by Bambu Studio, not printed`);
  say(result?.return_code === 0, `the slicer takes the file: ${result?.error_string ?? 'no answer'} ${(result?.sliced_plates ?? []).map((q) => q.warning_message ?? '').join(' ')}`.trim());
  const code = join(dir, 'plate_1.gcode');
  if (!existsSync(code)) { say(false, 'no G-code'); continue; }
  say(!existsSync(join(dir, 'plate_2.gcode')), 'all four parts are on one plate');
  const p = readGcode(code), all = objectsOf(p);
  console.log(`      ${(p.seconds / 60).toFixed(0)} min, ${p.slicerGrams.toFixed(1)} g, ${p.layers.length} layers`);
  say(all.map((o) => o.name).join() === order.join(), `printed one after another: ${all.map((o) => o.name).join(', ')}; the page says ${order.join(', ')}`);
  for (const o of all) { const used = new Set<number>(); for (const l of o.layers) for (let i = l.from; i < l.to; i++) used.add(p.filament[i]!); say(used.size === 1, `${o.name} is in one filament (${[...used].map((f) => f + 1).join(', ')})`); }

  const dome = all.find((o) => o.name === 'dome'), lists = strFromU8(zip['Metadata/layer_heights_profile.txt'] ?? new Uint8Array()).split('\n').filter(Boolean).map((l) => l.split('|')[1]!.split(';').map(Number)), list = lists.find((l) => Math.abs(l.at(-2)! - HIGH.dome) < 0.05);
  say(lists.length === 1, `one object has a list of layers in the file (${lists.length})`);
  if (dome && list) {
    const mid = dome.layers.slice(1, -1), off = Math.max(...mid.map((l) => Math.abs(l.h - wanted(list, l.z - l.h / 2)))), hs = mid.map((l) => l.h);
    say(Math.max(...hs) - Math.min(...hs) > 0.03 && off < 0.02, `layers of the dome go from ${Math.max(...hs).toFixed(2)} to ${Math.min(...hs).toFixed(2)} mm, at most ${off.toFixed(3)} mm off the list in the file`);
  }
  for (const o of all) if (o !== dome) { const hs = o.layers.slice(1).map((l) => l.h); say(Math.max(...hs) - Math.min(...hs) < 0.011, `${o.name} keeps even layers of ${hs[0]!.toFixed(2)} mm`); }

  const post = all.find((o) => o.name === 'post'), said = /key="sparse_infill_density" value="([\d.]+)%"/.exec(strFromU8(zip['Metadata/model_settings.config']!))?.[1], FILL = LINE_KINDS.indexOf('filling');
  if (post) {
    const mm = (a: number, b: number): number => { let n = 0; for (const l of post.layers) if (l.z > a && l.z <= b) for (let i = l.from; i < l.to; i++) if (p.kind[i] === FILL) n += Math.hypot(p.xy[4 * i + 2]! - p.xy[4 * i]!, p.xy[4 * i + 3]! - p.xy[4 * i + 1]!); return n / (b - a); };
    // The middle third was chosen.
    const below = mm(2, 5), there = mm(7, 11), above = mm(13, 16);
    say(there > 2 * below && there > 2 * above, `filling of the post: ${below.toFixed(0)} mm of line for each mm of height below, ${there.toFixed(0)} in its own place (${said ?? '?'} % in the file), ${above.toFixed(0)} above`);
  }

  const num = (k: string): number => Number.parseFloat(String([set[k]].flat()[0])), radius = num('extruder_clearance_max_radius'), rod = num('extruder_clearance_height_to_rod'), lid = num('extruder_clearance_height_to_lid');
  all.forEach((o, i) => { for (const next of all.slice(i + 1)) {
    const dx = Math.max(0, next.box[0] - o.box[2], o.box[0] - next.box[2]), dy = Math.max(0, next.box[1] - o.box[3], o.box[1] - next.box[3]), top = o.layers.at(-1)!.z, apart = Math.hypot(dx, dy);
    // The nozzle is in the middle of the head; the rod goes from side to side.
    say(apart >= radius && (top <= rod || dy >= radius) && top <= lid, `${o.name} (${top.toFixed(0)} mm high) stands ${apart.toFixed(0)} mm from ${next.name} while that is printed; the head needs ${radius} mm, the rod passes at ${rod} mm`);
  } });
}
writeFileSync(join(out, 'faults.txt'), String(faults));
console.log(faults ? `${faults} NOT as chosen` : 'All as chosen. Sliced, not printed.');
process.exit(faults ? 1 : 0);
