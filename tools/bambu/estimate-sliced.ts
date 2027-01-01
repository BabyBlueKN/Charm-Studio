/**
 * How near the estimate (packages/bambu3mf/src/estimate.ts) comes to plates that were sliced already: every folder holds the project as `in.3mf` and what
 * Bambu Studio's command line made of it, `plate_1.gcode` and so on. Only reads. Names in the files are not printed: a file may be private.
 *
 *   node --import tsx tools/bambu/estimate-sliced.ts <folder> [...] [--plates]
 *
 * Every solid of an object is taken by itself, with its own settings, so where solids lie in each other the plastic counts twice.
 */
import { closeSync, existsSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { LINE_KINDS } from '@charm-studio/bambu3mf/layers';
import { estimatePlates } from '../../packages/bambu3mf/src/estimate';
import { readGcode } from './figures';
import { projectOf } from './slicedProject';

const args = process.argv.slice(2), folders = args.filter((a) => !a.startsWith('--')).map((f) => resolve(f));
/** The grams of each filament as the slicer wrote them at the top. */
function headOf(file: string): number[] {
  const f = openSync(file, 'r'), b = new Uint8Array(4000), out: number[] = [];
  readSync(f, b);
  closeSync(f);
  const text = new TextDecoder().decode(b), list = (name: string): number[] => (text.split(`; ${name}`)[1] ?? '').split('\n')[0]!.replace(/^[^\d]*/, '').split(',').map(Number), grams = list('total filament weight [g]');
  list('filament:').forEach((n, i) => { out[n - 1] = grams[i] ?? 0; });
  return Array.from(out, (g) => g ?? 0);
}

const off = (is: number, was: number): string => `${is >= was ? '+' : ''}${((100 * (is - was)) / (was || 1)).toFixed(0)} %`;
interface Real { grams: number; changes: number; /** Flushed, tower, purge piece, support and brim. */ bin: number; seconds: number; each: number[] }
const total = { is: 0, was: 0, plates: 0, apart: [] as number[], each: [] as number[] };
folders.forEach((folder, n) => {
  if (!existsSync(join(folder, 'in.3mf'))) return console.log(`folder ${n + 1}: no in.3mf`);
  const input = projectOf(join(folder, 'in.3mf')), t = performance.now(), made = estimatePlates(input), ms = performance.now() - t, sum = { is: 0, was: 0 };
  // G-code of a large plate takes long to read: its figures are kept beside the output of the other tools.
  const kept = process.env.KEPT ? join(process.env.KEPT, `${folder.replace(/[^\w]+/g, '-')}.json`) : '', had = kept && existsSync(kept) ? (JSON.parse(readFileSync(kept, 'utf8')) as Real[]) : null, real: Real[] = had ?? [];
  if (!had) for (let k = 1; existsSync(join(folder, `plate_${k}.gcode`)); k++) { const p = readGcode(join(folder, `plate_${k}.gcode`)); real.push({ grams: p.slicerGrams, changes: p.layers.reduce((s, l) => s + l.changes, 0), bin: p.layers.reduce((s, l) => s + l.flushedGrams, 0) + ['tower', 'piece', 'support', 'support-top', 'brim'].reduce((s, k) => s + (p.kindGrams[LINE_KINDS.indexOf(k as (typeof LINE_KINDS)[number])] ?? 0), 0), seconds: p.seconds, each: headOf(join(folder, `plate_${k}.gcode`)) }); }
  if (kept && !had) writeFileSync(kept, JSON.stringify(real));
  const lines = real.map((r, k) => {
    const e = made[k]!;
    sum.is += e.grams; sum.was += r.grams; total.plates++;
    total.apart.push(Math.abs(e.grams - r.grams) / r.grams);
    r.each.forEach((g, i) => { if (g > 1) total.each.push(((e.each[i] ?? 0) - g) / g); });
    return `  plate ${k + 1}, ${input.plates[k]!.printSequence === 'by object' ? 'one after another' : 'together'}, ${r.each.filter((g) => g > 0.005).length} filaments: ${e.grams.toFixed(1)} g, sliced ${r.grams.toFixed(1)} (${off(e.grams, r.grams)}); changes ${e.changes}, sliced ${r.changes}; thrown away ${e.binGrams.toFixed(1)}, sliced ${r.bin.toFixed(1)}; ${(e.seconds / 3600).toFixed(1)} h, sliced ${(r.seconds / 3600).toFixed(1)}; each ${r.each.map((g, i) => (g > 0.005 || (e.each[i] ?? 0) > 0.05 ? `${(e.each[i] ?? 0).toFixed(1)}/${g.toFixed(1)}` : '')).filter(Boolean).join(' ')}`;
  });
  total.is += sum.is; total.was += sum.was;
  console.log(`folder ${n + 1}: ${sum.is.toFixed(0)} g, sliced ${sum.was.toFixed(0)} (${off(sum.is, sum.was)}), ${ms.toFixed(0)} ms${args.includes('--plates') ? `\n${lines.join('\n')}` : ''}`);
});
const middle = (v: number[]): number => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0, low = Math.min(...total.each), high = Math.max(...total.each);
console.log(`all: ${total.plates} plates, ${total.is.toFixed(0)} g, sliced ${total.was.toFixed(0)} (${off(total.is, total.was)}); a plate is typically ${(100 * middle(total.apart)).toFixed(0)} % off, at most ${(100 * Math.max(...total.apart)).toFixed(0)} %; one filament of more than 1 g from ${(100 * low).toFixed(0)} to +${(100 * high).toFixed(0)} %`);
