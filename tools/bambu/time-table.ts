/**
 * The app's time and grams (packages/bambu3mf/src/estimate.ts) beside those of Bambu Studio for plates that were sliced already, by printer, nozzle, layer height and
 * kind of part. Every folder holds the project as `in.3mf` (or the name after `--in`) and what the slicer made of it, `plate_1.gcode` and so on. Only reads. Names are
 * not printed: a file may be private.
 *
 *   node --import tsx tools/bambu/time-table.ts <folder> [...] [--in project.3mf] [--kept folder] [--json file] [--kinds]
 *
 * `--kept`: where the figures of the G-code are kept, as reading it takes long. `--kinds`: also where the time of the slicer goes.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { estimatePlates } from '../../packages/bambu3mf/src/estimate';
import { projectOf } from './slicedProject';
import { whereTime, type Spent } from './where-time';

export interface Row { folder: string; plate: number; printer: string; nozzle: string; layer: number; own: boolean; together: boolean; parts: number; colours: number; support: boolean; seconds: number; sliced: number; grams: number; slicedGrams: number; changes: number; by: Spent['by']; layers: number }
interface Read { sliced: number; grams: number; by: Spent['by']; layers: number }
const gramsOf = (file: string): number => { const t = readFileSync(file, 'latin1').slice(0, 4000); return (/; total filament weight \[g\]\s*:\s*([\d.,]+)/.exec(t)?.[1] ?? '').split(',').reduce((n, v) => n + (Number(v) || 0), 0); };
export function readPlate(file: string, kept?: string): Read {
  const at = kept && join(kept, `${createHash('sha1').update(resolve(file)).digest('hex').slice(0, 16)}.json`);
  if (at && existsSync(at)) return JSON.parse(readFileSync(at, 'utf8')) as Read;
  const w = whereTime(file), out: Read = { sliced: w.said, grams: gramsOf(file), by: w.by, layers: w.layers.length };
  if (at) { mkdirSync(kept, { recursive: true }); writeFileSync(at, JSON.stringify(out)); }
  return out;
}
export function rowsOf(folder: string, project = 'in.3mf', kept?: string): Row[] {
  const input = projectOf(join(folder, project)), made = estimatePlates(input), s = input.settings, one = (k: string): string => String([s[k] ?? ''].flat()[0]);
  return made.flatMap((e, k): Row[] => {
    const file = join(folder, `plate_${k + 1}.gcode`);
    if (!existsSync(file)) return [];
    const real = readPlate(file, kept), on = input.plates[k]!.objects.map((i) => input.objects[i]!);
    return [{ folder, plate: k + 1, printer: one('printer_model'), nozzle: [s.nozzle_diameter ?? ''].flat().join('+'), layer: Number(on[0]?.settings.layer_height ?? one('layer_height')), own: on.some((o) => o.layers), together: input.plates[k]!.printSequence !== 'by object', parts: on.length, colours: e.each.filter((g) => g > 0.01).length, support: 'Support' in real.by, seconds: e.seconds, sliced: real.sliced, grams: e.grams, slicedGrams: real.grams, changes: e.changes, by: real.by, layers: real.layers }];
  });
}
export const off = (is: number, was: number): number => (100 * (is - was)) / (was || 1);
if (process.argv[1]?.endsWith('time-table.ts')) {
  const args = process.argv.slice(2), arg = (n: string): string | undefined => { const i = args.indexOf(n); return i < 0 ? undefined : args[i + 1]; }, taken = new Set(['--in', '--kept', '--json'].map((n) => arg(n))), folders = args.filter((a) => !a.startsWith('--') && !taken.has(a)), rows: Row[] = [], sign = (n: number): string => `${n >= 0 ? '+' : ''}${n.toFixed(0)}`;
  folders.forEach((f, n) => {
    try {
      for (const r of rowsOf(f, arg('--in'), arg('--kept'))) {
        rows.push(r);
        console.log(`${String(n + 1).padStart(3)}.${r.plate} ${r.printer.replace('Bambu Lab ', '').padEnd(4)} ${r.nozzle.padEnd(7)} ${r.layer.toFixed(2)}${r.own ? '*' : ' '} ${r.together ? 'together' : 'in turn '} ${String(r.parts).padStart(2)} parts ${r.colours} col ${r.support ? 'sup' : '   '} ${(r.seconds / 60).toFixed(0).padStart(5)} min, sliced ${(r.sliced / 60).toFixed(0).padStart(5)} (${sign(off(r.seconds, r.sliced)).padStart(4)} %); ${r.grams.toFixed(1).padStart(6)} g, sliced ${r.slicedGrams.toFixed(1).padStart(6)} (${sign(off(r.grams, r.slicedGrams)).padStart(4)} %)`);
        if (args.includes('--kinds')) console.log(`      ${Object.entries(r.by).sort((a, b) => b[1].s - a[1].s).slice(0, 8).map(([k, b]) => `${k} ${(b.s / 60).toFixed(1)}`).join(', ')}`);
      }
    } catch (e) { console.log(`${String(n + 1).padStart(3)}: ${(e as Error).message.slice(0, 100)}`); }
  });
  if (arg('--json')) writeFileSync(arg('--json')!, JSON.stringify(rows));
  const apart = rows.map((r) => Math.abs(off(r.seconds, r.sliced))).sort((a, b) => a - b), within = (p: number): string => `${apart.filter((a) => a <= p).length} of ${apart.length}`;
  console.log(`time: within 10 % ${within(10)}, within 20 % ${within(20)}, at most ${(apart.at(-1) ?? 0).toFixed(0)} %`);
}
