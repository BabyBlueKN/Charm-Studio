/**
 * Hours, grams, purge and changes of color as the app shows them against what Bambu Studio's command line says, for the made-up files of `numberCases.ts`.
 * The slicer gets a settings folder of its own and no window; nothing is sent to a printer.
 *
 *   node --import tsx tools/bambu/numbers-check.ts [--only a1-one,x2d-two] [--again] [--set name=value,...] [--parts] [--keep]
 *
 * `--again`: with what the slicer said last time. `--parts`: where the time goes. `--keep`: leaves the G-code there.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { LINE_KINDS, type SlicedPlate } from '@charm-studio/bambu3mf/layers';
import { printEstimateDefaults } from '@charm-studio/defaults';
import { readGcode } from './figures';
import { madeCase, NUMBER_CASES } from './numberCases';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), out = resolve(arg('--out', 'tools/bambu/out/numbers')), only = arg('--only', '').split(',').filter(Boolean), again = args.includes('--again');
mkdirSync(out, { recursive: true });
for (const one of arg('--set', '').split(',').filter(Boolean)) { const [path, v] = one.split('=') as [string, string], keys = path.split('.'), last = keys.pop()!; (keys.reduce((o, k) => o[k] as Record<string, unknown>, printEstimateDefaults as unknown as Record<string, unknown>) as Record<string, unknown>)[last] = Number(v); }

export interface Said { seconds: number; ready: number; grams: number; changes: number; purge: number; flushes: SlicedPlate['flushes']; changeSeconds: number; kindGrams: Record<string, number>; kindSeconds: Record<string, number>; layers: { z: number; s: number; changes: number }[]; /** A roll changed by hand or for lack of nozzles: none here. */ each: number[] }
function sliced(id: string, bytes: Uint8Array): Said[] {
  const kept = join(out, `${id}.json`), dir = join(out, id), all: Said[] = [];
  if (again) { if (!existsSync(kept)) return []; return JSON.parse(readFileSync(kept, 'utf8')) as Said[]; }
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'data'), { recursive: true });
  writeFileSync(join(dir, 'in.3mf'), bytes);
  spawnSync(exe, ['--datadir', join(dir, 'data'), '--outputdir', dir, '--slice', '0', join(dir, 'in.3mf')], { cwd: dir, stdio: 'ignore', windowsHide: true, timeout: 600_000 });
  for (let k = 1; existsSync(join(dir, `plate_${k}.gcode`)); k++) {
    const p = readGcode(join(dir, `plate_${k}.gcode`)), by = (v: readonly number[]) => Object.fromEntries(LINE_KINDS.flatMap((n, i) => (v[i]! > 0.05 ? [[n, Math.round(v[i]! * 10) / 10]] : [])));
    const drawn = (...kinds: (typeof LINE_KINDS)[number][]): number => kinds.reduce((s, n) => s + p.kindGrams[LINE_KINDS.indexOf(n)]!, 0);
    all.push({ seconds: p.seconds, ready: p.readySeconds, grams: p.slicerGrams, changes: p.layers.reduce((s, l) => s + l.changes, 0), purge: p.layers.reduce((s, l) => s + l.flushedGrams, 0) + drawn('tower', 'piece'), flushes: p.flushes, changeSeconds: p.changeSeconds, kindGrams: by(p.kindGrams), kindSeconds: by(p.kindSeconds), layers: p.layers.map((l) => ({ z: l.z, s: Math.round(l.seconds * 10) / 10, changes: l.changes })), each: p.filaments.map((f) => f.grams) });
  }
  if (all.length) writeFileSync(kept, JSON.stringify(all));
  if (!args.includes('--keep')) rmSync(dir, { recursive: true, force: true }); else rmSync(join(dir, 'data'), { recursive: true, force: true });
  return all;
}
const off = (is: number, was: number): string => (was > 0.05 || is > 0.05 ? `${is >= was ? '+' : ''}${Math.round((100 * (is - was)) / (was || 1))} %` : 'same');
console.log('| File | Plates | Hours | Grams | Purge, g | Changes |\n|---|---|---|---|---|---|');
for (const c of NUMBER_CASES.filter((x) => !only.length || only.includes(x.id))) {
  const r = madeCase(c), real = sliced(c.id, r.bytes), est = r.estimate!;
  if (!real.length) { console.log(`| ${c.what} | not sliced |`); continue; }
  const a = (of: (e: (typeof est)[number]) => number): number => est.reduce((n, e) => n + of(e), 0), b = (of: (e: Said) => number): number => real.reduce((n, e) => n + of(e), 0), cell = (is: number, was: number, d: number): string => `${is.toFixed(d)} / ${was.toFixed(d)} (${off(is, was)})`;
  const support = (e: Said): number => ['support', 'support-top', 'brim'].reduce((n, k) => n + (e.kindGrams[k] ?? 0), 0);
  console.log(`| ${c.what} | ${est.length} / ${real.length} | ${cell(a((e) => e.seconds) / 3600, b((e) => e.seconds) / 3600, 2)} | ${cell(a((e) => e.grams), b((e) => e.grams), 1)} | ${cell(a((e) => e.binGrams), b((e) => e.purge + support(e)), 1)} | ${a((e) => e.changes)} / ${b((e) => e.changes)} |`);
  if (args.includes('--parts')) real.forEach((x, k) => { const e = est[k]; console.log(`    plate ${k + 1}: ${((e?.seconds ?? 0) / 60).toFixed(1)} min of ${(x.seconds / 60).toFixed(1)}, ready ${x.ready.toFixed(0)} s, ${x.layers.length} layers, a change ${x.changeSeconds.toFixed(0)} s, swaps ${e?.swaps}, all changes ${e?.changeSeconds.toFixed(0)} s\n      each ${x.each.map((g, i) => `${(e?.each[i] ?? 0).toFixed(1)}/${g.toFixed(1)}`).join(' ')}\n      seconds ${JSON.stringify(x.kindSeconds)}\n      grams ${JSON.stringify(x.kindGrams)}\n      flushes ${x.flushes.map((f) => `${f.from}>${f.to} ${f.count}x${f.grams.toFixed(2)}`).join(', ')}`); });
}
