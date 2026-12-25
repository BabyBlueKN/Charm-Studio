/**
 * How near "about 12 h, 250 g" comes (packages/bambu3mf/src/estimate.ts): lays the parts of saved figures out anew in every print order and profile,
 * estimates, slices with the installed Bambu Studio and compares. Without files it takes one of plain shapes, on which nothing was fitted. Names of files are not
 * printed: a file may be private. Nothing is sent to a printer; the slicer gets a settings folder of its own.
 *
 *   node --import tsx tools/bambu/estimate-check.ts [file.3mf ...] [--ways layers,turns,alone,plain] [--profiles balanced,max-speed,max-detail] [--printer N2S] [--again [--set name=value,...]] [--parts]
 *
 * `--again`: with the figures of the slicer from last time, for fitting `printEstimateDefaults`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject } from '@charm-studio/bambu3mf';
import { printEstimateDefaults } from '@charm-studio/defaults';
import { LINE_KINDS, type SlicedPlate } from '@charm-studio/bambu3mf/layers';
import type { StrategyKind } from '@charm-studio/document';
import { openedFigure, plainShapes, readGcode } from './figures';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), printerId = arg('--printer', 'N2S'), out = resolve(arg('--out', 'tools/bambu/out/estimate-check')), again = args.includes('--again');
const files = args.filter((a) => a.endsWith('.3mf')).map((f) => resolve(f)), ways = arg('--ways', 'layers,turns,alone,plain').split(','), profiles = arg('--profiles', 'balanced').split(',') as StrategyKind[];
mkdirSync(out, { recursive: true });
// For fitting: `--set layerSeconds=2,flush.flow=10`.
for (const one of arg('--set', '').split(',').filter(Boolean)) { const [path, v] = one.split('=') as [string, string], keys = path.split('.'), last = keys.pop()!; (keys.reduce((o, k) => o[k] as Record<string, unknown>, printEstimateDefaults as unknown as Record<string, unknown>) as Record<string, unknown>)[last] = Number(v); }

interface Facts { seconds: number; ready: number; grams: number; changes: number; flushed: number; changeSeconds: number; kindGrams: Record<string, number>; kindSeconds: Record<string, number>; flushes: SlicedPlate['flushes']; colours: string[]; layers: number; /** Of each filament, g. */ each?: number[] }
function sliced(project: string, name: string): Facts[] {
  const kept = join(out, `${name}.json`);
  if (again && existsSync(kept)) return JSON.parse(readFileSync(kept, 'utf8')) as Facts[];
  const dir = join(out, name), all: Facts[] = [];
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'data'), { recursive: true });
  spawnSync(exe, ['--datadir', join(dir, 'data'), '--outputdir', dir, '--slice', '0', project], { cwd: dir, stdio: 'ignore', windowsHide: true, timeout: 900_000 });
  for (let k = 1; existsSync(join(dir, `plate_${k}.gcode`)); k++) {
    const p = readGcode(join(dir, `plate_${k}.gcode`)), by = (v: readonly number[]) => Object.fromEntries(LINE_KINDS.flatMap((n, i) => (v[i]! > 0.05 ? [[n, Math.round(v[i]! * 10) / 10]] : [])));
    all.push({ each: p.filaments.map((f) => f.grams), seconds: p.seconds, ready: p.readySeconds, grams: p.slicerGrams, changes: p.layers.reduce((s, l) => s + l.changes, 0), flushed: p.layers.reduce((s, l) => s + l.flushedGrams, 0), changeSeconds: p.changeSeconds, kindGrams: by(p.kindGrams), kindSeconds: by(p.kindSeconds), flushes: p.flushes, colours: p.filaments.map((f) => f.colour), layers: p.layers.length });
  }
  // G-code of a large figure takes much room.
  rmSync(dir, { recursive: true, force: true });
  writeFileSync(kept, JSON.stringify(all));
  return all;
}
const off = (is: number, was: number): string => `${is >= was ? '+' : ''}${Math.round((100 * (is - was)) / (was || 1))} %`;
for (const fig of files.length ? files.map((f, i) => openedFigure(f, `figure ${i + 1}`)) : [plainShapes()]) {
  for (const strategy of profiles) for (const way of ways) {
    const parts = way === 'plain' ? fig.parts.map(({ paint: _, ...p }) => p) : fig.parts, t = performance.now();
    const r = buildFigureProject({ title: way, catalog, presets, printerId, filaments: fig.filaments, parts, strategy, inTurn: way === 'turns', alone: way === 'alone', estimate: true }), ms = performance.now() - t;
    if (!r.ok) { console.log(`${fig.name}, ${strategy}, ${way}: ${r.issues.map((i) => i.message).join(' ')}`); continue; }
    const name = `${fig.name}-${strategy}-${way}`.replace(/ /g, '-'), file = join(out, `${name}.3mf`);
    writeFileSync(file, r.bytes);
    const real = sliced(file, name), sum = (of: (x: Facts) => number): number => real.reduce((n, x) => n + of(x), 0), est = r.estimate!.reduce((n, e) => ({ seconds: n.seconds + e.seconds, grams: n.grams + e.grams, bin: n.bin + e.binGrams, changes: n.changes + e.changes }), { seconds: 0, grams: 0, bin: 0, changes: 0 });
    const bin = sum((x) => x.flushed + ['tower', 'piece', 'support', 'support-top', 'brim'].reduce((n, k) => n + (x.kindGrams[k] ?? 0), 0));
    console.log(`${fig.name}, ${strategy}, ${way}: ${real.length} plates (${r.plates.length} made), estimated in ${ms.toFixed(0)} ms with the file\n  hours ${(est.seconds / 3600).toFixed(1)}, sliced ${(sum((x) => x.seconds) / 3600).toFixed(1)} (${off(est.seconds, sum((x) => x.seconds))}); grams ${est.grams.toFixed(0)}, sliced ${sum((x) => x.grams).toFixed(0)} (${off(est.grams, sum((x) => x.grams))}); changes ${est.changes}, sliced ${sum((x) => x.changes)}; thrown away ${est.bin.toFixed(0)}, sliced ${bin.toFixed(0)}`);
    if (real.every((x) => x.each)) console.log(`  each filament, grams: ${r.needs!.map((n, i) => { const g = sum((x) => x.each![i] ?? 0); return `${n.grams.toFixed(1)}, sliced ${g.toFixed(1)} (${off(n.grams, g)})`; }).join('; ')}`);
    if (args.includes('--parts')) {
      real.forEach((x, k) => { const e = r.estimate![k]!; console.log(`    plate ${k + 1}: ${(e.seconds / 3600).toFixed(2)} h of ${(x.seconds / 3600).toFixed(2)}, ${e.grams.toFixed(1)} g of ${x.grams.toFixed(1)}, ${e.changes} changes of ${x.changes}, bin ${e.binGrams.toFixed(1)}; ready ${x.ready.toFixed(0)} s, a change ${x.changeSeconds.toFixed(0)} s, flushed ${x.flushed.toFixed(1)}, ${x.layers} layers`); });
      const add = (key: 'kindGrams' | 'kindSeconds') => { const all: Record<string, number> = {}; for (const x of real) for (const [k, v] of Object.entries(x[key])) all[k] = (all[k] ?? 0) + v; return Object.entries(all).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '); };
      console.log(`    grams: ${add('kindGrams')}\n    seconds: ${add('kindSeconds')}`);
    }
  }
}
