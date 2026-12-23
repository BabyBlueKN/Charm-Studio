/**
 * The proof for "Show the layers" (W-65): slices projects with the installed Bambu Studio, reads the G-code with packages/bambu3mf/src/layers.ts and
 * measures both. Without files it makes the figure of plain shapes of purge-check.ts, printed layer by layer; a cookie set comes from
 * check-cookie-set.ts. Nothing is sent to a printer.
 *
 *   node --expose-gc --import tsx tools/bambu/layers-check.ts [file.3mf ...] [--gcode plate_1.gcode] [--draw out.bin] [--studio "C:/Program Files/Bambu Studio"]
 *
 * `--draw` keeps the lines of the largest plate for tools/bambu/layers-draw.mjs. Names of files are not printed: a file may be private.
 */
import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { LayerReader, LINE_KINDS, type SlicedPlate } from '@charm-studio/bambu3mf/layers';

const args = process.argv.slice(2), arg = (name: string): string | undefined => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const exe = join(arg('--studio') ?? 'C:/Program Files/Bambu Studio', 'bambu-studio.exe'), out = resolve('tools/bambu/out/layers-check');
const projects = args.filter((a, i) => a.endsWith('.3mf') && !args[i - 1]?.startsWith('--')).map((f) => resolve(f));

function read(file: string): { plate: SlicedPlate; ms: number; mb: number } {
  const gc = (globalThis as { gc?: () => void }).gc;
  gc?.();
  const before = process.memoryUsage(), t = performance.now(), r = new LayerReader(), f = openSync(file, 'r'), piece = new Uint8Array(1 << 20);
  for (let n = readSync(f, piece); n > 0; n = readSync(f, piece)) r.push(piece.subarray(0, n));
  closeSync(f);
  const plate = r.end(), ms = performance.now() - t;
  gc?.();
  const after = process.memoryUsage();
  return { plate, ms, mb: (after.arrayBuffers + after.heapUsed - before.arrayBuffers - before.heapUsed) / 2 ** 20 };
}
let largest: SlicedPlate | null = null;
function tell(name: string, file: string): void {
  const { plate: p, ms, mb } = read(file), ours = p.filaments.reduce((s, f) => s + f.grams, 0), layers = p.layers.reduce((s, l) => s + l.seconds, 0), most = Math.max(...p.layers.map((l) => l.to - l.from));
  const kinds: Record<string, number> = {};
  for (const k of p.kind) kinds[LINE_KINDS[k]!] = (kinds[LINE_KINDS[k]!] ?? 0) + 1;
  console.log(`${name}: ${(statSync(file).size / 2 ** 20).toFixed(1)} MB of G-code read in ${ms.toFixed(0)} ms, ${mb.toFixed(0)} MB kept; ${p.count} lines in ${p.layers.length} layers (slicer ${p.slicerLayers}), most in one ${most}; ${p.parts.length - 1} parts, ${p.filaments.filter((f) => f.grams > 0).length} filaments, ${p.layers.reduce((s, l) => s + l.changes, 0)} changes`);
  console.log(`  grams ${ours.toFixed(2)} (slicer ${p.slicerGrams.toFixed(2)}), of that flushed ${p.layers.reduce((s, l) => s + l.flushedGrams, 0).toFixed(2)}; minutes ${(p.seconds / 60).toFixed(1)}, ready ${(p.readySeconds / 60).toFixed(1)}, layers ${(layers / 60).toFixed(1)}; ${p.madeBy}${p.unknown.length ? `; UNKNOWN KINDS ${p.unknown.join(', ')}` : ''}`);
  console.log(`  ${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  if (p.count > (largest?.count ?? 0)) largest = p;
}

const gcode = arg('--gcode');
if (gcode) tell('given G-code', gcode);
if (projects.length && !existsSync(exe)) console.log('NOT RUN: Bambu Studio is not installed here');
else for (const [i, file] of projects.entries()) {
  const dir = join(out, `project-${i + 1}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const t = performance.now(), code = await new Promise<number | null>((done) => { spawn(exe, ['--outputdir', dir, '--slice', '0', file], { cwd: dir, stdio: 'ignore', windowsHide: true, timeout: 900_000 }).on('close', done); });
  const result = join(dir, 'result.json'), r = existsSync(result) ? JSON.parse(readFileSync(result, 'utf8')) as { return_code?: number; error_string?: string; peak_rss_mb?: number; sliced_plates?: { warning_message?: string }[] } : null;
  console.log(`project ${i + 1}: sliced in ${((performance.now() - t) / 1000).toFixed(1)} s, exit ${code}, ${r?.error_string ?? 'no result'}, slicer memory ${r?.peak_rss_mb?.toFixed(0) ?? '?'} MB, warnings: ${(r?.sliced_plates ?? []).map((q) => q.warning_message || '-').join(' | ')}`);
  for (let k = 1; existsSync(join(dir, `plate_${k}.gcode`)); k++) tell(`  plate ${k}`, join(dir, `plate_${k}.gcode`));
}
const draw = arg('--draw'), p = largest as SlicedPlate | null;
if (draw && p) {
  // A number of lines, then for each: x0 y0 x1 y1, height above the plate, width, height (all in mm), kind + 16 times the filament.
  const data = new Float32Array(8 * p.count), z = new Float32Array(p.count);
  p.layers.forEach((l) => z.fill(l.z, l.from, l.to));
  for (let i = 0; i < p.count; i++) data.set([p.xy[4 * i]!, p.xy[4 * i + 1]!, p.xy[4 * i + 2]!, p.xy[4 * i + 3]!, z[i]!, p.width[i]! / 1000, p.height[i]! / 1000, p.kind[i]! + 16 * Math.min(7, p.filament[i]!)], 8 * i);
  writeFileSync(draw, new Uint8Array(data.buffer));
}
