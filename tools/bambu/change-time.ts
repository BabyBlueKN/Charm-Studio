/**
 * How long one colour change takes, by printer and nozzle, as Bambu Studio itself says it for a sliced file: a small block of colours side by side (each on
 * every layer) against the same block in one colour, so that the prime tower counts too. Beside it what our own estimate says (`printEstimateDefaults`).
 * Nothing is sent to a printer; the slicer gets a settings folder of its own.
 *
 *   node --import tsx tools/bambu/change-time.ts [--printers N2S,N6] [--nozzles 0.4,0.2] [--colours 2,3,4] [--high 10] [--raw]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { printerById, slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigurePart, type PlateEstimate } from '@charm-studio/bambu3mf';
import type { SlicedPlate } from '@charm-studio/bambu3mf/layers';
import { readGcode } from './figures';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), out = resolve(arg('--out', 'tools/bambu/out/change-time')), high = Number(arg('--high', '10'));

/** A block of so many stripes, each 10 x 16 mm and of its own filament on every layer; without `ink` all of the first one. */
function block(stripes: number, ink: boolean): FigurePart {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [], at = new Map<string, number>(), W = 10 * stripes;
  const point = (v: number[]): number => { const key = v.join(); if (!at.has(key)) { at.set(key, positions.length / 3); positions.push(...v); } return at.get(key)!; };
  const quad = (a: number[], b: number[], c: number[], d: number[], f: number): void => { const [p, q, r, s] = [a, b, c, d].map(point) as [number, number, number, number]; indices.push(p, q, r, p, r, s); paint.push(ink ? f : 0, ink ? f : 0); };
  for (let k = 0; k < stripes; k++) {
    const l = 10 * k, r = l + 10, f = k + 1;
    quad([l, 0, 0], [r, 0, 0], [r, 0, high], [l, 0, high], f); quad([r, 16, 0], [l, 16, 0], [l, 16, high], [r, 16, high], f);
    quad([l, 0, high], [r, 0, high], [r, 16, high], [l, 16, high], f); quad([l, 16, 0], [r, 16, 0], [r, 0, 0], [l, 0, 0], f);
  }
  quad([0, 16, 0], [0, 0, 0], [0, 0, high], [0, 16, high], 1); quad([W, 0, 0], [W, 16, 0], [W, 16, high], [W, 0, high], stripes);
  return { name: 'block', filament: 1, positions, indices, paint: Uint8Array.from(paint) };
}
const basic = catalog.filaments.find((p) => p.name === 'Bambu PLA Basic')!, slots = arg('--filaments', 'Orange,Black,Jade White,Blue').split(',').map((c) => slotFor(basic, basic.colours.find((q) => q.name.includes(c)) ?? basic.colours[0]!));
interface Sliced { plate: SlicedPlate; est: PlateEstimate; seconds: Record<string, number> }
function sliced(printerId: string, nozzleMm: number, stripes: number, ink: boolean): Sliced | string {
  const r = buildFigureProject({ title: 'change', catalog, presets, printerId, nozzleMm, filaments: slots, parts: [block(stripes, ink)], estimate: true });
  if (!r.ok) return r.issues.map((i) => i.message).join(' ');
  const dir = join(out, `${printerId}-${nozzleMm}-${stripes}-${ink ? 'ink' : 'plain'}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'data'), { recursive: true });
  writeFileSync(join(dir, 'in.3mf'), r.bytes);
  spawnSync(exe, ['--datadir', join(dir, 'data'), '--outputdir', dir, '--slice', '0', join(dir, 'in.3mf')], { cwd: dir, stdio: 'ignore', windowsHide: true, timeout: 600_000 });
  if (!existsSync(join(dir, 'plate_1.gcode'))) return 'not sliced';
  const said = (JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8')) as { sliced_plates: { feature_type_times: Record<string, number> }[] }).sliced_plates[0]!;
  if (args.includes('--raw')) console.log('   ', Object.entries(said).filter(([, v]) => typeof v === 'number').map(([k, v]) => `${k} ${v as unknown as number}`).join(', '), JSON.stringify(said.feature_type_times));
  return { plate: readGcode(join(dir, 'plate_1.gcode')), est: r.estimate![0]!, seconds: said.feature_type_times };
}
const min = (s: number): string => (s / 60).toFixed(2);
for (const id of arg('--printers', 'N2S,N6').split(',')) for (const nozzle of arg('--nozzles', '0.4').split(',').map(Number)) for (const stripes of arg('--colours', '2').split(',').map(Number)) {
  const name = `${printerById(catalog, id)?.name ?? id}, ${nozzle} mm, ${stripes} colours`, one = sliced(id, nozzle, stripes, false), all = sliced(id, nozzle, stripes, true);
  if (typeof one === 'string' || typeof all === 'string') { console.log(`${name}: ${typeof one === 'string' ? one : ''} ${typeof all === 'string' ? all : ''}`); continue; }
  const n = all.plate.layers.reduce((s, l) => s + l.changes, 0), flushed = all.plate.layers.reduce((s, l) => s + l.flushedGrams, 0);
  console.log(`${name}: ${n} changes. One colour ${min(one.plate.seconds)} min (estimate ${min(one.est.seconds)}), all ${min(all.plate.seconds)} (${min(all.est.seconds)}): a change ${min((all.plate.seconds - one.plate.seconds) / n)} min (${min((all.est.seconds - one.est.seconds) / (all.est.changes || 1))}, ${all.est.changes} changes), of it the tower ${min((all.seconds['Prime tower'] ?? 0) / n)}. Flushed ${(flushed / n).toFixed(2)} g each; all filament ${((all.plate.slicerGrams - one.plate.slicerGrams) / n).toFixed(2)} g more each (${((all.est.grams - one.est.grams) / (all.est.changes || 1)).toFixed(2)})`);
}
