/**
 * How near the estimate (packages/bambu3mf/src/estimate.ts) comes to plates that were sliced already: every folder holds the project as `in.3mf` and what
 * Bambu Studio's command line made of it, `plate_1.gcode` and so on. Only reads. Names in the files are not printed: a file may be private.
 *
 *   node --import tsx tools/bambu/estimate-sliced.ts <folder> [...] [--plates]
 *
 * An object of several solids is taken as one, each in its filament, so where they lie in each other the plastic counts twice.
 */
import { closeSync, existsSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { paintMark } from '@charm-studio/bambu3mf';
import { LINE_KINDS } from '@charm-studio/bambu3mf/layers';
import { estimatePlates, type EstimateFilament } from '../../packages/bambu3mf/src/estimate';
import type { Config, ObjectInput, PlateInput } from '../../packages/bambu3mf/src/writer';
import { readGcode } from './figures';

const args = process.argv.slice(2), folders = args.filter((a) => !a.startsWith('--')).map((f) => resolve(f)), marks = new Map(Array.from({ length: 32 }, (_, i) => [paintMark(i + 1), i + 1]));
const keys = (text: string): Record<string, string> => Object.fromEntries([...text.matchAll(/<metadata key="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));

function projectOf(file: string) {
  const zip = unzipSync(readFileSync(file)), config = strFromU8(zip['Metadata/model_settings.config']!), settings = JSON.parse(strFromU8(zip['Metadata/project_settings.config']!)) as Record<string, string | string[]>, main = strFromU8(zip['3D/3dmodel.model']!), ids: number[] = [];
  const objects = [...config.matchAll(/<object id="(\d+)">([\s\S]*?)<\/object>/g)].map(([, id, body]): ObjectInput => {
    ids.push(Number(id));
    const [head, ...parts] = body!.split('<part '), own = keys(head!), filament = Number(own.extruder ?? 1), positions: number[] = [], indices: number[] = [], paint: number[] = [];
    // Turned or moved up as the plate has it; along the plate it makes no difference.
    const place = new RegExp(`<item objectid="${id}"[^>]*transform="([^"]+)"`).exec(main)?.[1]!.split(' ').map(Number) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
    for (const p of parts) {
      if (!p.includes('subtype="normal_part"')) continue;
      const part = Number(/^id="(\d+)"/.exec(p)![1]), ink = Number(keys(p).extruder ?? filament), text = strFromU8(zip[`3D/Objects/object_${part}.model`]!), from = positions.length / 3;
      for (const m of text.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)) { const [x, y, z] = [Number(m[1]), Number(m[2]), Number(m[3])]; for (let k = 0; k < 3; k++) positions.push(place[k]! * x + place[3 + k]! * y + place[6 + k]! * z + place[9 + k]!); }
      for (const m of text.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"(?: paint_color="([^"]+)")?/g)) { indices.push(from + Number(m[1]), from + Number(m[2]), from + Number(m[3])); paint.push((m[4] && marks.get(m[4])) || ink); }
    }
    let low = Infinity;
    for (let k = 2; k < positions.length; k += 3) low = Math.min(low, positions[k]!);
    for (let k = 2; k < positions.length; k += 3) positions[k]! -= low;
    return { name: id!, filament, mesh: { positions, indices, paint: Uint8Array.from(paint) }, settings: own, ranges: [], transform: place } as unknown as ObjectInput;
  });
  const plates = config.split('<plate>').slice(1).map((body): PlateInput => { const k = keys(body.split('<model_instance>')[0]!); return { objects: [...body.matchAll(/key="object_id" value="(\d+)"/g)].map((m) => ids.indexOf(Number(m[1]))), printSequence: k.print_sequence ?? settings.print_sequence, filamentMapMode: k.filament_map_mode, filamentMaps: k.filament_maps?.split(' ').map(Number) } as unknown as PlateInput; });
  const at = (key: string, i: number, or: number): number => { const v = settings[key], n = Number(Array.isArray(v) ? v[i] ?? v[0] : v); return Number.isFinite(n) ? n : or; }, hexes = settings.filament_colour as string[];
  // What a file leaves out is in the profile of the filament; these are the ones of PLA there.
  const filaments = hexes.map((hex, i): EstimateFilament => ({ hex, gramsPerCm3: at('filament_density', i, catalog.filaments.find((f) => f.id === (settings.filament_ids as string[])[i])?.densityGcm3 ?? 1.24), flow: at('filament_max_volumetric_speed', i, 21), coolSeconds: at('slow_down_layer_time', i, 4), primeMm3: at('filament_prime_volume', i, 30) }));
  return { objects, plates, settings: settings as Config, filaments };
}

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
