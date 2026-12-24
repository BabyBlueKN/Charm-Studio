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
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, paintMark, type FigurePart } from '@charm-studio/bambu3mf';
import { printEstimateDefaults } from '@charm-studio/defaults';
import { LayerReader, LINE_KINDS, type SlicedPlate } from '@charm-studio/bambu3mf/layers';
import type { FilamentSlot, StrategyKind } from '@charm-studio/document';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), printerId = arg('--printer', 'N2S'), out = resolve(arg('--out', 'tools/bambu/out/estimate-check')), again = args.includes('--again');
const files = args.filter((a) => a.endsWith('.3mf')).map((f) => resolve(f)), ways = arg('--ways', 'layers,turns,alone,plain').split(','), profiles = arg('--profiles', 'balanced').split(',') as StrategyKind[];
mkdirSync(out, { recursive: true });
// For fitting: `--set layerSeconds=2,flush.flow=10`.
for (const one of arg('--set', '').split(',').filter(Boolean)) { const [path, v] = one.split('=') as [string, string], keys = path.split('.'), last = keys.pop()!; (keys.reduce((o, k) => o[k] as Record<string, unknown>, printEstimateDefaults as unknown as Record<string, unknown>) as Record<string, unknown>)[last] = Number(v); }

type Figure = { name: string; parts: FigurePart[]; filaments: Omit<FilamentSlot, 'id'>[] };
/** The parts of a saved figure, without its purge pieces. */
function opened(f: string): Figure {
  const marks = new Map(Array.from({ length: 16 }, (_, i) => [paintMark(i + 1), i + 1])), z = unzipSync(readFileSync(f)), cfg = strFromU8(z['Metadata/model_settings.config']!), set = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as { filament_ids: string[]; filament_colour: string[] };
  const parts = [...cfg.matchAll(/<object id="(\d+)">([\s\S]*?)<\/object>/g)].map(([, id, body]): FigurePart => {
    const text = strFromU8(z[`3D/Objects/object_${Number(id) - 1}.model`]!), positions = [...text.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].flatMap((m) => [Number(m[1]), Number(m[2]), Number(m[3])]), t = [...text.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"(?: paint_color="([^"]+)")?/g)], head = body!.split('<part')[0]!;
    const brim = /key="brim_width" value="([^"]+)"/.exec(head)?.[1];
    return { name: `part ${id}`, filament: Number(/key="extruder" value="(\d+)"/.exec(body!)![1]), positions, indices: t.flatMap((m) => [Number(m[1]), Number(m[2]), Number(m[3])]), paint: Uint8Array.from(t, (m) => (m[4] ? marks.get(m[4])! : 0)), ...(/key="enable_support" value="0"/.test(head) && { support: false as const }), ...(brim && { brimMm: Number(brim) }) };
  });
  return { name: `figure ${files.indexOf(f) + 1}`, parts, filaments: set.filament_ids.map((id, i) => { const p = catalog.filaments.find((q) => q.id === id)!, hex = set.filament_colour[i]!.slice(0, 7).toUpperCase(); return slotFor(p, p.colours.find((c) => c.hex[0] === hex) ?? p.colours[0]!); }) };
}
function read(file: string): SlicedPlate {
  const r = new LayerReader(), f = openSync(file, 'r'), piece = new Uint8Array(1 << 20);
  for (let n = readSync(f, piece); n > 0; n = readSync(f, piece)) r.push(piece.subarray(0, n));
  closeSync(f);
  return r.end();
}
/** Three painted parts of plain shapes: a ball with a cap, a column of two colours, and a flat block with a spot on top. */
function plainShapes(): Figure {
  const lathe = (name: string, rings: readonly [number, number][], ink: (z: number, turn: number) => number, round = 48): FigurePart => {
    const positions: number[] = [], indices: number[] = [], paint: number[] = [];
    for (const [r, z] of rings) for (let k = 0; k < round; k++) positions.push(r * Math.cos((2 * Math.PI * k) / round), r * Math.sin((2 * Math.PI * k) / round), z);
    const add = (a: number, b: number, c: number, z: number, k: number) => { indices.push(a, b, c); paint.push(ink(z, k / round)); };
    rings.slice(1).forEach(([, z], i) => { for (let k = 0; k < round; k++) { const a = i * round + k, b = i * round + ((k + 1) % round), m = (z + rings[i]![1]) / 2; add(a, b, b + round, m, k); add(a, b + round, a + round, m, k); } });
    for (const [end, up] of [[0, false], [rings.length - 1, true]] as const) { const at = positions.length / 3, z = rings[end]![1]; positions.push(0, 0, z); for (let k = 0; k < round; k++) { const a = end * round + k, b = end * round + ((k + 1) % round); if (up) add(a, b, at, z, k); else add(b, a, at, z, k); } }
    return { name, filament: 1, positions, indices, paint };
  };
  const ball = Array.from({ length: 41 }, (_, i): [number, number] => { const a = -1.2 + (i * 2.7) / 40; return [Math.max(0.5, 28 * Math.cos(a)), 28 * (Math.sin(a) + Math.sin(1.2))]; }), basic = catalog.filaments.find((p) => p.name === 'Bambu PLA Basic')!;
  const parts = [lathe('ball', ball, (z) => (z > 38 ? 2 : 0)), lathe('column', [[14, 0], [14, 45], [9, 50], [9, 70]], (_, turn) => (turn < 0.5 ? 3 : 0)), lathe('flat', [[40, 0], [40, 4], [40, 8], [12, 8]], (z) => (z === 8 ? 2 : 0), 64)];
  return { name: 'plain shapes', parts, filaments: ['Orange', 'Black', 'White'].map((c, i) => slotFor(basic, basic.colours.find((q) => q.name.includes(c)) ?? basic.colours[i]!)) };
}
interface Facts { seconds: number; ready: number; grams: number; changes: number; flushed: number; changeSeconds: number; kindGrams: Record<string, number>; kindSeconds: Record<string, number>; flushes: SlicedPlate['flushes']; colours: string[]; layers: number }
function sliced(project: string, name: string): Facts[] {
  const kept = join(out, `${name}.json`);
  if (again && existsSync(kept)) return JSON.parse(readFileSync(kept, 'utf8')) as Facts[];
  const dir = join(out, name), all: Facts[] = [];
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'data'), { recursive: true });
  spawnSync(exe, ['--datadir', join(dir, 'data'), '--outputdir', dir, '--slice', '0', project], { cwd: dir, stdio: 'ignore', windowsHide: true, timeout: 900_000 });
  for (let k = 1; existsSync(join(dir, `plate_${k}.gcode`)); k++) {
    const p = read(join(dir, `plate_${k}.gcode`)), by = (v: readonly number[]) => Object.fromEntries(LINE_KINDS.flatMap((n, i) => (v[i]! > 0.05 ? [[n, Math.round(v[i]! * 10) / 10]] : [])));
    all.push({ seconds: p.seconds, ready: p.readySeconds, grams: p.slicerGrams, changes: p.layers.reduce((s, l) => s + l.changes, 0), flushed: p.layers.reduce((s, l) => s + l.flushedGrams, 0), changeSeconds: p.changeSeconds, kindGrams: by(p.kindGrams), kindSeconds: by(p.kindSeconds), flushes: p.flushes, colours: p.filaments.map((f) => f.colour), layers: p.layers.length });
  }
  // G-code of a large figure takes much room.
  rmSync(dir, { recursive: true, force: true });
  writeFileSync(kept, JSON.stringify(all));
  return all;
}
const off = (is: number, was: number): string => `${is >= was ? '+' : ''}${Math.round((100 * (is - was)) / (was || 1))} %`;
for (const fig of files.length ? files.map(opened) : [plainShapes()]) {
  for (const strategy of profiles) for (const way of ways) {
    const parts = way === 'plain' ? fig.parts.map(({ paint: _, ...p }) => p) : fig.parts, t = performance.now();
    const r = buildFigureProject({ title: way, catalog, presets, printerId, filaments: fig.filaments, parts, strategy, inTurn: way === 'turns', alone: way === 'alone', estimate: true }), ms = performance.now() - t;
    if (!r.ok) { console.log(`${fig.name}, ${strategy}, ${way}: ${r.issues.map((i) => i.message).join(' ')}`); continue; }
    const name = `${fig.name}-${strategy}-${way}`.replace(/ /g, '-'), file = join(out, `${name}.3mf`);
    writeFileSync(file, r.bytes);
    const real = sliced(file, name), sum = (of: (x: Facts) => number): number => real.reduce((n, x) => n + of(x), 0), est = r.estimate!.reduce((n, e) => ({ seconds: n.seconds + e.seconds, grams: n.grams + e.grams, bin: n.bin + e.binGrams, changes: n.changes + e.changes }), { seconds: 0, grams: 0, bin: 0, changes: 0 });
    const bin = sum((x) => x.flushed + ['tower', 'piece', 'support', 'support-top', 'brim'].reduce((n, k) => n + (x.kindGrams[k] ?? 0), 0));
    console.log(`${fig.name}, ${strategy}, ${way}: ${real.length} plates (${r.plates.length} made), estimated in ${ms.toFixed(0)} ms with the file\n  hours ${(est.seconds / 3600).toFixed(1)}, sliced ${(sum((x) => x.seconds) / 3600).toFixed(1)} (${off(est.seconds, sum((x) => x.seconds))}); grams ${est.grams.toFixed(0)}, sliced ${sum((x) => x.grams).toFixed(0)} (${off(est.grams, sum((x) => x.grams))}); changes ${est.changes}, sliced ${sum((x) => x.changes)}; thrown away ${est.bin.toFixed(0)}, sliced ${bin.toFixed(0)}`);
    if (args.includes('--parts')) {
      real.forEach((x, k) => { const e = r.estimate![k]!; console.log(`    plate ${k + 1}: ${(e.seconds / 3600).toFixed(2)} h of ${(x.seconds / 3600).toFixed(2)}, ${e.grams.toFixed(1)} g of ${x.grams.toFixed(1)}, ${e.changes} changes of ${x.changes}, bin ${e.binGrams.toFixed(1)}; ready ${x.ready.toFixed(0)} s, a change ${x.changeSeconds.toFixed(0)} s, flushed ${x.flushed.toFixed(1)}, ${x.layers} layers`); });
      const add = (key: 'kindGrams' | 'kindSeconds') => { const all: Record<string, number> = {}; for (const x of real) for (const [k, v] of Object.entries(x[key])) all[k] = (all[k] ?? 0) + v; return Object.entries(all).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '); };
      console.log(`    grams: ${add('kindGrams')}\n    seconds: ${add('kindSeconds')}`);
    }
  }
}
