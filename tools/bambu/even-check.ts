/**
 * What settings for an even surface, small tips and fewer strings do to a figure (W-70c), read from the G-code that the installed Bambu Studio writes:
 * the speed of the outside walls, the time of the shortest layers, how often the head goes over an outside wall without printing, time and weight.
 * Without files it takes plain shapes. Names of files are not printed: a file may be private. Nothing is sent to a printer; the slicer gets a settings
 * folder of its own.
 *
 *   node --import tsx tools/bambu/even-check.ts [file.3mf ...] [--ways layers,turns,alone,plain] [--own "speed=0.7;walls:wall_loops=3"] [--set "gyroid:sparse_infill_pattern=gyroid"] [--tips] [--two 2,3] [--post 12] [--only-soft | --only-short 0.1] [--parts] [--speeds] [--keep]
 *   node --import tsx tools/bambu/even-check.ts plate_1.gcode ...
 *
 * `--tips`: plain shapes with thin tips. `--two`: parts with a tip that may stay soft, so many times on the plate. `--post`: a square post so wide, mm, and as tall as the tallest of them beside them. `--only-soft`: only the plates with such a part, for all runs. `--only-short`: only plates where such a share
 * of the layers has no time to cool; all their parts count as soft, and the post is as tall as the tallest.
 * `--own`: changes of the Print page, each group a run of its own beside the one without. `--set`: values written straight into the settings of the
 * project, for trying what the page does not offer. `name:key=value,key=value;name:…`
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { plateGeometry, printerById } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigurePart } from '@charm-studio/bambu3mf';
import { LINE_KINDS, type Move, type SlicedPlate } from '@charm-studio/bambu3mf/layers';
import type { StrategyKind } from '@charm-studio/document';
import type { OwnValues } from '@charm-studio/printopt';
import { lookFor, type Fault } from '../../apps/web/src/printing/lookFor';
import { openedFigure, plainShapes, readGcode } from './figures';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), printerId = arg('--printer', 'N2S'), out = resolve(arg('--out', 'tools/bambu/out/even-check'));
const files = args.filter((a) => a.endsWith('.3mf')).map((f) => resolve(f)), ways = arg('--ways', 'layers').split(','), strategy = arg('--profile', 'balanced') as StrategyKind;
interface Trial { name: string; times?: number; post?: number; own: Record<string, string>; set: Record<string, string> }
const trials = (text: string, to: 'own' | 'set'): Trial[] => text.split(';').filter(Boolean).map((t) => { const [name, list] = t.includes(':') ? t.split(':') as [string, string] : [t, t]; return { name, own: {}, set: {}, [to]: Object.fromEntries(list.split(',').map((kv) => kv.split('=') as [string, string])) }; });
const all: Trial[] = [{ name: 'as now', own: {}, set: {} }, ...trials(arg('--own', ''), 'own'), ...trials(arg('--set', ''), 'set'), ...arg('--two', '').split(',').filter(Boolean).map((n): Trial => ({ name: `${n} of each soft one`, own: {}, set: {}, times: Number(n) })), ...arg('--post', '').split(',').filter(Boolean).map((n): Trial => ({ name: `a post of ${n} mm beside`, own: {}, set: {}, post: Number(n) }))];

const OUTER = LINE_KINDS.indexOf('outer-wall'), OVER = LINE_KINDS.indexOf('overhang'), NOT_PART = new Set((['other', 'tower', 'support', 'support-top', 'brim', 'piece'] as const).map((k) => LINE_KINDS.indexOf(k)));
type Line = readonly [number, number, number, number];
/** Where two lines cross, as a share of the first, or -1. */
function crossing(a: Line, b: Line): number {
  const dx = a[2] - a[0], dy = a[3] - a[1], ex = b[2] - b[0], ey = b[3] - b[1], d = dx * ey - dy * ex;
  if (Math.abs(d) < 1e-12) return -1;
  const s = ((b[0] - a[0]) * ey - (b[1] - a[1]) * ex) / d, t = ((b[0] - a[0]) * dy - (b[1] - a[1]) * dx) / d;
  return s >= 0 && s <= 1 && t >= 0 && t <= 1 ? s : -1;
}
const CELL = 3, NEAR_ENDS = 0.8;
/** An end of a move: the middle of the line beside it, its part, and the outline that line is in, if it is one. */
interface End { x: number; y: number; part: number; loop: number }
interface Loop { points: number[]; real: boolean; area: number; /** The outside of an island, not of a hole in it. */ island: boolean }
const inside = (l: Loop, x: number, y: number): boolean => { let is = false; const p = l.points; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1]! > y !== p[j + 1]! > y && x < ((p[j]! - p[i]!) * (y - p[i + 1]!)) / (p[j + 1]! - p[i + 1]!) + p[i]!) is = !is; return is; };
/**
 * How often the head goes over an outside wall of the layer it is in while it prints nothing: within one island of a part, where there is a way around
 * (`same`), from one island to another of the same part (`within`), and from one part or the tower to another.
 */
class Crossings {
  same = 0; within = 0; between = 0; moves = 0; mm = 0;
  private layer = -1; private walls: Line[] = []; private loops: Loop[] = []; private paths: { points: number[]; from: End; to: End }[] = [];
  private path: number[] = []; private last: End = { x: 0, y: 0, part: 0, loop: -1 };
  add = (m: Move): void => {
    if (m.layer !== this.layer) { this.close(); this.layer = m.layer; }
    if (m.kind < 0) { this.mm += m.mm; if (!this.path.length) this.path.push(m.x0, m.y0); this.path.push(m.x1, m.y1); return; }
    const now: End = { x: (m.x0 + m.x1) / 2, y: (m.y0 + m.y1) / 2, part: m.part, loop: -1 };
    if (m.kind === OUTER || m.kind === OVER) {
      if (this.path.length || this.last.loop < 0) this.loops.push({ points: [m.x0, m.y0], real: false, area: 0, island: false });
      const l = this.loops.at(-1)!;
      l.points.push(m.x1, m.y1);
      if (m.kind === OUTER) l.real = true;
      now.loop = this.loops.length - 1;
    }
    if (this.path.length) { this.paths.push({ points: this.path, from: this.last, to: now }); this.path = []; }
    this.last = now;
    if (m.kind === OUTER) this.walls.push([m.x0, m.y0, m.x1, m.y1]);
  };
  /** The island something is in: the smallest one around it. */
  private island(e: End): number {
    if (e.loop >= 0 && this.loops[e.loop]!.real && this.loops[e.loop]!.island) return e.loop;
    let best = -1;
    this.loops.forEach((l, i) => { if (l.island && (best < 0 || l.area < this.loops[best]!.area) && inside(l, e.x, e.y)) best = i; });
    return best;
  }
  close(): void {
    this.path = [];
    const real = this.loops.filter((l) => l.real);
    for (const l of real) { const p = l.points; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) l.area += p[j]! * p[i + 1]! - p[i]! * p[j + 1]!; l.area = Math.abs(l.area) / 2; }
    for (const l of real) l.island = real.filter((o) => o !== l && o.area > l.area && inside(o, l.points[0]!, l.points[1]!)).length % 2 === 0;
    const grid = new Map<number, Line[]>(), key = (x: number, y: number): number => Math.floor(x / CELL) * 100000 + Math.floor(y / CELL);
    const cells = (l: Line, each: (k: number) => void): void => { const n = Math.max(1, Math.ceil(Math.hypot(l[2] - l[0], l[3] - l[1]) / (CELL / 3))), seen = new Set<number>(); for (let i = 0; i <= n; i++) seen.add(key(l[0] + ((l[2] - l[0]) * i) / n, l[1] + ((l[3] - l[1]) * i) / n)); seen.forEach(each); };
    for (const w of this.walls) cells(w, (k) => { const g = grid.get(k); if (g) g.push(w); else grid.set(k, [w]); });
    for (const { points: p, from, to } of this.paths) {
      this.moves++;
      const n = p.length, near = (x: number, y: number): boolean => Math.hypot(x - p[0]!, y - p[1]!) < NEAR_ENDS || Math.hypot(x - p[n - 2]!, y - p[n - 1]!) < NEAR_ENDS;
      let over = false;
      for (let i = 0; i + 3 < n && !over; i += 2) {
        const l: Line = [p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!];
        // Where a move starts or ends there is always a wall beside it.
        cells(l, (k) => { if (!over) over = !!grid.get(k)?.some((w) => { const s = crossing(l, w); return s >= 0 && !near(l[0] + s * (l[2] - l[0]), l[1] + s * (l[3] - l[1])); }); });
      }
      if (over) this[from.part !== to.part || !from.part ? 'between' : this.island(from) === this.island(to) ? 'same' : 'within']++;
    }
    this.walls = [];
    this.loops = [];
    this.paths = [];
    this.last = { ...this.last, loop: -1 };
  }
}
/** Length of outside wall by its speed in whole mm/s, without the first layer, and those that lean out. */
class Speeds {
  readonly outer = new Map<number, number>(); readonly over = new Map<number, number>();
  /** By layer: its speeds, for steps from one to the next. */
  readonly layers: { mm: number; sum: number }[] = [];
  add = (m: Move): void => {
    if (m.layer < 1 || (m.kind !== OUTER && m.kind !== OVER)) return;
    const to = m.kind === OUTER ? this.outer : this.over, v = Math.round(m.speed);
    to.set(v, (to.get(v) ?? 0) + m.mm);
    if (m.kind === OUTER) { const l = (this.layers[m.layer] ??= { mm: 0, sum: 0 }); l.mm += m.mm; l.sum += m.mm * m.speed; }
  };
}
const quantile = (of: Map<number, number>, q: number): number => { const s = [...of].sort((a, b) => a[0] - b[0]), sum = s.reduce((n, [, m]) => n + m, 0); let n = 0; for (const [v, m] of s) if ((n += m) >= q * sum) return v; return NaN; };
/** Share of the outside wall within a tenth of the speed that most of it has. */
function atOne(of: Map<number, number>): { speed: number; share: number } {
  const sum = [...of.values()].reduce((n, m) => n + m, 0), speed = [...of].sort((a, b) => b[1] - a[1])[0]?.[0] ?? NaN;
  return { speed, share: [...of].reduce((n, [v, m]) => n + (Math.abs(v - speed) <= 0.1 * speed ? m : 0), 0) / sum };
}

interface Facts { minutes: number; grams: number; speeds: Speeds; cross: Crossings; plate: SlicedPlate; short: number; least: number; layers: number }
function factsOf(file: string): Facts {
  const speeds = new Speeds(), cross = new Crossings(), plate = readGcode(file, (m) => { speeds.add(m); cross.add(m); });
  cross.close();
  // Layers with something of a part in them, above the first ones.
  const own = plate.layers.filter((l) => { if (l.z <= 1) return false; for (let i = l.from; i < l.to; i++) if (!NOT_PART.has(plate.kind[i]!)) return true; return false; }), need = (l: (typeof own)[number]): number => Math.max(0, ...l.order.map((f) => plate.set.coolSeconds[f] ?? 0));
  return { minutes: plate.seconds / 60, grams: plate.slicerGrams, speeds, cross, plate, least: Math.min(...own.map((l) => l.seconds)), short: own.filter((l) => l.seconds < 0.95 * need(l)).length, layers: own.length };
}
function sliced(bytes: Uint8Array, name: string): Facts[] | null {
  const dir = join(out, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'data'), { recursive: true });
  writeFileSync(join(dir, 'in.3mf'), bytes);
  spawnSync(exe, ['--datadir', join(dir, 'data'), '--outputdir', dir, '--slice', '0', join(dir, 'in.3mf')], { cwd: dir, stdio: 'ignore', windowsHide: true, timeout: 900_000 });
  const plates: Facts[] = [];
  for (let k = 1; existsSync(join(dir, `plate_${k}.gcode`)); k++) {
    plates.push(factsOf(join(dir, `plate_${k}.gcode`)));
  }
  if (!plates.length) { try { console.log(`  ${(JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8')) as { error_string?: string }).error_string}`); } catch { console.log('  no result'); } }
  if (!args.includes('--keep')) rmSync(dir, { recursive: true, force: true });
  return plates.length ? plates : null;
}
/** Values in the settings of the project, each for every filament or nozzle that has one. */
function withSet(bytes: Uint8Array, set: Record<string, string>): Uint8Array {
  if (!Object.keys(set).length) return bytes;
  const z = unzipSync(bytes), name = 'Metadata/project_settings.config', s = JSON.parse(strFromU8(z[name]!)) as Record<string, string | string[]>;
  for (const [k, v] of Object.entries(set)) { if (!(k in s)) console.log(`  (${k} is not in the file yet)`); const was = s[k]; s[k] = Array.isArray(was) ? was.map(() => v) : v; }
  z[name] = strToU8(JSON.stringify(s));
  return zipSync(z);
}
const add = (maps: Map<number, number>[]): Map<number, number> => { const m = new Map<number, number>(); for (const o of maps) for (const [v, mm] of o) m.set(v, (m.get(v) ?? 0) + mm); return m; };
const told = (list: readonly Facts[]): string => {
  const outer = add(list.map((f) => f.speeds.outer)), one = atOne(outer), sum = (of: (f: Facts) => number): number => list.reduce((n, f) => n + of(f), 0), over = add(list.map((f) => f.speeds.over)), overMm = [...over.values()].reduce((n, m) => n + m, 0), outerMm = [...outer.values()].reduce((n, m) => n + m, 0);
  const steps = list.flatMap((f) => { const v = f.speeds.layers.map((l) => (l ? l.sum / l.mm : NaN)); return v.map((x, i) => Math.abs(x - v[i - 1]!)).filter((x) => x > 20); }).length;
  return `${sum((f) => f.minutes).toFixed(0)} min, ${sum((f) => f.grams).toFixed(1)} g; outside wall ${quantile(outer, 0.05)} / ${quantile(outer, 0.5)} / ${quantile(outer, 0.95)} mm/s (5, 50, 95 %), ${(100 * one.share).toFixed(0)} % at ${one.speed}, layers that jump by over 20 mm/s ${steps}, leans out ${((100 * overMm) / (overMm + outerMm)).toFixed(0)} %; shortest layer ${Math.min(...list.map((f) => f.least)).toFixed(1)} s, too short ${sum((f) => f.short)} of ${sum((f) => f.layers)}; over outside walls ${sum((f) => f.cross.same)} in an island, ${sum((f) => f.cross.within)} in a part, ${sum((f) => f.cross.between)} between parts, of ${sum((f) => f.cross.moves)} moves, ${(sum((f) => f.cross.mm) / 1000).toFixed(0)} m`;
};
const speedsOf = (list: readonly Facts[]): string => { const all = add(list.map((f) => f.speeds.outer)), sum = [...all.values()].reduce((n, m) => n + m, 0); return [...all].filter(([, m]) => m > 0.005 * sum).sort((a, b) => a[0] - b[0]).map(([v, m]) => `${v}: ${((100 * m) / sum).toFixed(0)} %`).join(', '); };
const codes = args.filter((a) => a.endsWith('.gcode'));
codes.forEach((f, i) => { const one = [factsOf(f)]; console.log(`G-code ${i + 1}: ${told(one)}\n    ${speedsOf(one)}`); });
/** A square post in the filament of a part, as tall as that. */
function postFor(p: FigurePart, wide: number): FigurePart {
  let low = Infinity, high = -Infinity;
  for (let i = 2; i < p.positions.length; i += 3) { low = Math.min(low, p.positions[i]!); high = Math.max(high, p.positions[i]!); }
  const positions = [low, high].flatMap((z) => [[0, 0], [wide, 0], [wide, wide], [0, wide]].flatMap(([x, y]) => [x!, y!, z]));
  return { name: 'post', filament: p.filament, positions, indices: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, ...[0, 1, 2, 3].flatMap((i) => { const j = (i + 1) % 4; return [i, j, j + 4, i, j + 4, i + 4]; })] };
}
/** What may stay soft on each plate, with the numbers of the parts. */
function softOf(plates: readonly Facts[], input: Omit<Parameters<typeof buildFigureProject>[0], 'layoutOnly'>): { part: number; fault: Fault }[][] {
  const r = buildFigureProject({ ...input, layoutOnly: true });
  if (!r.ok) return [];
  const g = plateGeometry(printerById(catalog, printerId) ?? null, { width: 256, depth: 256, height: 256 }, 0);
  return plates.map((f, k) => lookFor(f.plate, input.parts.flatMap((p, i) => { const at = r.places![i]!; return at.plate === k ? [{ id: String(i), name: p.name, positions: Float32Array.from(p.positions), indices: Uint32Array.from(p.indices), by: [at.by[0] + g.widthMm / 2, at.by[1] + g.depthMm / 2, at.by[2]] as [number, number, number] }] : []; })).faults.filter((q) => q.kind === 'hot').map((fault) => ({ part: Number(fault.part?.id ?? -1), fault })));
}
for (const fig of codes.length ? [] : files.length ? files.map((f, i) => openedFigure(f, `figure ${i + 1}`)) : [plainShapes(args.includes('--tips'))]) for (const way of ways) {
  let parts = way === 'plain' ? fig.parts.map(({ paint: _, ...p }) => p) : fig.parts, soft: number[] = [];
  const high = (i: number): number => { let low = Infinity, top = -Infinity; const q = parts[i]!.positions; for (let k = 2; k < q.length; k += 3) { low = Math.min(low, q[k]!); top = Math.max(top, q[k]!); } return top - low; }, tallest = (): number => soft.reduce((a, i) => (a < 0 || high(i) > high(a) ? i : a), -1);
  const input = (t: Trial) => ({ title: 'check', catalog, presets, printerId, filaments: fig.filaments, parts: parts.flatMap((p, i) => (t.times && soft.includes(i) ? Array.from({ length: t.times }, () => p) : t.post && i === tallest() ? [p, postFor(p, t.post)] : [p])), strategy, inTurn: way === 'turns', alone: way === 'alone', own: t.own as OwnValues });
  const run = (t: Trial): Facts[] | null => {
    const r = buildFigureProject({ ...input(t), estimate: true });
    if (!r.ok) { console.log(`${fig.name}, ${way}, ${t.name}: ${r.issues.map((i) => i.message).join(' ')}`); return null; }
    const got = sliced(withSet(r.bytes, t.set), `${fig.name}-${way}-${t.name}`.replace(/[^\w-]/g, '-'));
    console.log(`${fig.name}, ${way}, ${t.name}: ${got ? told(got) : 'NOT SLICED'}${Object.keys(t.set).length ? '' : `; our estimate ${(r.estimate!.reduce((n, e) => n + e.seconds, 0) / 60).toFixed(0)} min, ${r.estimate!.reduce((n, e) => n + e.grams, 0).toFixed(1)} g`}`);
    if (got && args.includes('--speeds')) console.log(`    ${speedsOf(got)}`);
    if (got && args.includes('--parts')) got.forEach((f, k) => console.log(`    plate ${k + 1}: ${told([f])}`));
    if (got && (args.includes('--two') || args.includes('--post'))) for (const [k, list] of softOf(got, input(t)).entries()) for (const { part, fault: q } of list) console.log(`    soft on plate ${k + 1}: part ${part + 1}, layers from ${q.much.toFixed(1)} s, ${q.places.map((o) => `${o.mm.toFixed(0)} mm wide at ${o.at[2].toFixed(0)} mm`).join(', ')}`);
    return got;
  };
  const share = Number(arg('--only-short', '0'));
  if (args.includes('--only-soft') || share) {
    const got = run({ name: 'all plates', own: {}, set: {} }), found = got && !share ? softOf(got, input(all[0]!)) : [], r = buildFigureProject({ ...input(all[0]!), layoutOnly: true });
    if (!r.ok) continue;
    const keep = parts.flatMap((_, i) => ((share ? got && got[r.places![i]!.plate]!.short >= share * got[r.places![i]!.plate]!.layers : found[r.places![i]!.plate]?.length) ? [i] : [])), hot = new Set(found.flat().map((q) => q.part));
    parts = keep.map((i) => parts[i]!);
    soft = keep.flatMap((i, k) => (share || hot.has(i) ? [k] : []));
    if (!parts.length) { console.log(`${fig.name}, ${way}: no tip that may stay soft`); continue; }
  }
  for (const t of all) {
    const got = run(t);
    if (t === all[0] && got && !soft.length) soft = [...new Set(softOf(got, input(t)).flat().map((q) => q.part))].filter((i) => i >= 0);
  }
}
