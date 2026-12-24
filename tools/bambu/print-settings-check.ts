/**
 * Slices one small figure with each setting of the Print page changed (W-65) and reads from the G-code what it did: a setting counts only
 * when the lines, their speed or their height are others than with the profile. Bambu Studio gets a temporary folder for its settings, never
 * the person's own, and nothing is printed.
 *
 *   node --import tsx tools/bambu/print-settings-check.ts [--studio "C:/Program Files/Bambu Studio"] [--printer N2S] [--only wall_loops,speed]
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Manifold } from 'manifold-3d';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigurePart, type FigureWay } from '@charm-studio/bambu3mf';
import { ownPrintDefaults } from '@charm-studio/defaults';
import type { OwnKey, OwnValues } from '@charm-studio/printopt';
import { loadEngine } from '@charm-studio/mesh';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), printerId = arg('--printer', 'N2S'), only = arg('--only', '').split(',').filter(Boolean);
const basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 2).map((c) => slotFor(basic, c));
const { Manifold: M } = await loadEngine();
/** A foot, a post, a wide top that needs support from the plate and from the foot, and beside it a cone that opens at 45 degrees. */
const box = (x: number, y: number, z: number, at: [number, number, number]): Manifold => M.cube([x, y, z], true).translate([at[0], at[1], at[2] + z / 2]);
const shape = (m: Manifold, name: string, more: Partial<FigurePart> = {}): FigurePart => { const g = m.getMesh(); return { name, filament: 1, positions: Float64Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts), ...more }; };
const table = box(30, 24, 3, [0, 0, 0]).add(box(10, 10, 12, [0, 0, 2])).add(box(46, 20, 4, [0, 0, 13])), cone = M.cylinder(12, 5, 17, 48);
const FOOT_MM = 3, TABLE_MM = 13, upper = (m: Manifold): Uint8Array => { const g = m.getMesh(); return Uint8Array.from({ length: g.triVerts.length / 3 }, (_, t) => ([0, 1, 2].every((k) => g.vertProperties[3 * g.triVerts[3 * t + k]! + 2]! > TABLE_MM) ? 2 : 0)); };
const plain = (): FigurePart[] => [shape(table, 'Table'), shape(cone.translate([60, 0, 0]), 'Cone')];
/** A block, one half of each colour: every layer has a change, and filling to rinse into. */
const halves = (): FigurePart[] => { const m = box(40, 40, 12, [0, 0, 0]).refineToLength(4), g = m.getMesh(); return [shape(m, 'Block', { paint: Uint8Array.from({ length: g.triVerts.length / 3 }, (_, t) => ([0, 1, 2].reduce((s, k) => s + g.vertProperties[3 * g.triVerts[3 * t + k]!]!, 0) > 0 ? 2 : 0)) })]; };
const painted = (): FigurePart[] => [shape(table, 'Table', { paint: upper(table) })];

interface Lines { mm: number; count: number; fastest: number; heights: Set<number>; tops: number[] }
interface Read { of: Map<string, Lines>; heights: number[]; first: Map<string, number>; /** Where support lies low, and the outline of the first layer. */ low: [number, number, number][]; foot: [number, number][]; starts: [number, number][]; seconds: number; grams: number; flushed: number }
/** What a plate prints, by the slicer's own kinds of line. */
function readCode(text: string): Read {
  const of = new Map<string, Lines>(), heights: number[] = [], first = new Map<string, number>(), starts: [number, number][] = [], low: [number, number, number][] = [], foot: [number, number][] = [];
  let kind = '', z = 0, f = 0, x = 0, y = 0, fresh = false, layer = 0, flushing = false, flushed = 0;
  for (const l of text.split('\n')) {
    if (l.startsWith('; FEATURE: ')) { kind = l.slice(11).trim(); fresh = true; continue; }
    if (l.startsWith('; LAYER_HEIGHT: ')) { heights.push(Number(l.slice(16))); continue; }
    if (l.startsWith('; Z_HEIGHT: ')) { z = Number(l.slice(12)); layer++; continue; }
    if (l.startsWith('; FLUSH_START')) flushing = true;
    if (l.startsWith('; FLUSH_END')) flushing = false;
    if (!/^G[123] /.test(l)) continue;
    const v = (k: string): number | null => { const m = new RegExp(` ${k}(-?[\\d.]+)`).exec(l); return m ? Number(m[1]) : null; }, e = v('E'), to = v('F');
    if (to !== null) f = to / 60;
    if (flushing) { flushed += Math.max(0, e ?? 0); continue; }
    const moves = v('X') !== null || v('Y') !== null;
    if (moves && e !== null && e > 0 && kind) {
      const a = of.get(kind) ?? { mm: 0, count: 0, fastest: 0, heights: new Set<number>(), tops: [] };
      a.mm += e; a.count++; a.fastest = Math.max(a.fastest, f); if (a.tops.at(-1) !== z) a.tops.push(z);
      of.set(kind, a);
      if (layer === 1) first.set(kind, Math.max(first.get(kind) ?? 0, f));
      if (kind === 'Outer wall' && fresh) starts.push([x, y]);
      if (layer === 1 && kind === 'Outer wall') foot.push([x, y]);
      if (kind.startsWith('Support') && z < FOOT_MM + 2) low.push([x, y, z]);
      fresh = false;
    }
    x = v('X') ?? x; y = v('Y') ?? y;
  }
  const time = /total estimated time: (?:(\d+)h )?(?:(\d+)m )?(\d+)s/.exec(text), grams = /; total filament weight \[g\] : ([\d.,]+)/.exec(text);
  return { flushed, of, heights, first, low, foot, starts, seconds: time ? Number(time[1] ?? 0) * 3600 + Number(time[2] ?? 0) * 60 + Number(time[3]) : NaN, grams: grams ? grams[1]!.split(',').reduce((s, g) => s + Number(g), 0) : NaN };
}
function slice(parts: FigurePart[], way: FigureWay): Read | string {
  const r = buildFigureProject({ title: 'check', catalog, presets, printerId, filaments, parts, ...way });
  if (!r.ok) return r.issues.map((i) => i.message).join('; ');
  const folder = mkdtempSync(join(tmpdir(), 'charm-settings-'));
  try {
    for (const d of ['data', 'out', 'tmp']) mkdirSync(join(folder, d));
    writeFileSync(join(folder, 'in.3mf'), r.bytes);
    spawnSync(exe, ['--datadir', join(folder, 'data'), '--outputdir', join(folder, 'out'), '--slice', '0', join(folder, 'in.3mf')], { cwd: folder, windowsHide: true, stdio: 'ignore', timeout: 300_000, env: { ...process.env, TEMP: join(folder, 'tmp'), TMP: join(folder, 'tmp') } });
    const code = readdirSync(join(folder, 'out')).filter((n) => n.endsWith('.gcode')).map((n) => readFileSync(join(folder, 'out', n), 'utf8'));
    if (!code.length) { try { return (JSON.parse(readFileSync(join(folder, 'out', 'result.json'), 'utf8')) as { error_string?: string }).error_string ?? 'no G-code'; } catch { return 'no G-code'; } }
    return readCode(code.join('\n'));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const mm = (r: Read, ...kinds: string[]): number => kinds.reduce((s, k) => s + (r.of.get(k)?.mm ?? 0), 0), pace = (r: Read, k: string): number => Math.round(r.of.get(k)?.fastest ?? 0);
const usual = (r: Read): number => { const n = new Map<number, number>(); for (const h of r.heights) n.set(Math.round(h * 1000) / 1000, (n.get(Math.round(h * 1000) / 1000) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? NaN; };
/** From the highest smooth layer of support to the underside of the table. */
const gap = (r: Read): number => { const under = (r.of.get('Support interface')?.tops ?? []).filter((z) => z < TABLE_MM + 0.01), first = Math.min(...r.heights.length ? (r.of.get('Bridge')?.tops ?? r.of.get('Overhang wall')?.tops ?? [NaN]).filter((z) => z > TABLE_MM - 0.3) : [NaN]); return Math.round((first - Math.max(...under)) * 100) / 100; };
const standing = (r: Read): number => { const on = (k: 0 | 1, v: number): boolean => v > Math.min(...r.foot.map((p) => p[k])) + 0.5 && v < Math.max(...r.foot.map((p) => p[k])) - 0.5; return r.low.filter(([x, y, z]) => z > FOOT_MM && on(0, x) && on(1, y)).length; };
const n = (v: number): string => String(Math.round(v * 100) / 100);
interface Case { key: OwnKey | 'profile' | 'nozzle' | 'one part'; way: FigureWay; painted?: boolean; parts?: () => FigurePart[]; /** Compared with these parts, printed with the profile; without: the table and the cone. */ against?: () => FigurePart[]; what: string; read: (r: Read) => number; ok: (now: number, base: number) => boolean }
const own = (key: OwnKey, value: string, what: string, read: Case['read'], ok: Case['ok'], more: OwnValues = {}): Case => ({ key, way: { own: { ...more, [key]: value } }, what: `${value}: ${what}`, read, ok });
const speeds = (f: number): Case[] => (['Outer wall', 'Inner wall', 'Sparse infill'] as const).map((k) => own('speed', String(f), `fastest ${k.toLowerCase()}, mm/s`, (r) => pace(r, k), (a, b) => (f < 1 ? a < b * 0.85 : a >= b)));
const cases: Case[] = [
  own('layer_height', '0.12', 'usual layer height', usual, (a) => a === 0.12), own('layer_height', '0.28', 'usual layer height', usual, (a) => a === 0.28),
  own('initial_layer_print_height', '0.28', 'first layer height', (r) => r.heights[0]!, (a) => Math.abs(a - 0.28) < 1e-6),
  own('initial_layer_speed', '20', 'fastest outer wall of the first layer', (r) => r.first.get('Outer wall') ?? NaN, (a, b) => a <= 20.01 && b > 25),
  own('initial_layer_speed', '20', 'fastest solid lines of the first layer', (r) => r.first.get('Bottom surface') ?? NaN, (a, b) => a <= 35.01 && b > 60),
  own('wall_loops', '5', 'filament in inner walls, mm', (r) => mm(r, 'Inner wall'), (a, b) => a > 2 * b),
  own('top_shell_layers', '1', 'filament in solid layers inside', (r) => mm(r, 'Internal solid infill'), (a, b) => a < 0.8 * b), own('top_shell_layers', '10', 'filament in solid layers inside', (r) => mm(r, 'Internal solid infill'), (a, b) => a > 1.2 * b),
  own('bottom_shell_layers', '10', 'filament in solid layers inside', (r) => mm(r, 'Internal solid infill'), (a, b) => a > 1.2 * b),
  own('sparse_infill_density', '40%', 'filament in the filling', (r) => mm(r, 'Sparse infill'), (a, b) => a > 2 * b), own('sparse_infill_density', '0%', 'filament in the filling', (r) => mm(r, 'Sparse infill'), (a) => a === 0),
  own('sparse_infill_density', '100%', 'grams in all', (r) => r.grams, (a, b) => a > 1.5 * b),
  ...ownPrintDefaults.patterns.map((p) => own('sparse_infill_pattern', p, 'lines in the filling', (r) => r.of.get('Sparse infill')?.count ?? 0, (a, b) => a > 0 && (p === 'grid' ? a === b : a !== b))),
  // `brim_ears` is not offered: Bambu Studio makes only the ears that somebody placed by hand (0 mm of brim on these corners, 2026-12-24).
  own('brim_type', 'no_brim', 'filament in the brim', (r) => mm(r, 'Brim'), (a) => a === 0), own('brim_type', 'outer_only', 'filament in the brim', (r) => mm(r, 'Brim'), (a) => a > 0),
  own('brim_width', '10', 'filament in the ring (32 mm for a ring of 5 mm)', (r) => mm(r, 'Brim'), (a) => a > 64, { brim_type: 'outer_only' }),
  own('seam_position', 'back', 'share of outer walls that start at the back half', (r) => r.starts.filter(([, y]) => y > r.starts.reduce((s, p) => s + p[1], 0) / r.starts.length - 1).length / r.starts.length, (a) => a > 0.6),
  own('seam_position', 'random', 'different places where an outer wall starts', (r) => new Set(r.starts.map((p) => p.join())).size, (a, b) => a > b), own('seam_position', 'nearest', 'different places where an outer wall starts', (r) => new Set(r.starts.map((p) => p.join())).size, (a, b) => a !== b),
  own('ironing_type', 'topmost', 'filament in smoothing', (r) => mm(r, 'Ironing'), (a, b) => a > 0 && b === 0), own('ironing_type', 'top', 'filament in smoothing', (r) => mm(r, 'Ironing'), (a, b) => a > 0 && b === 0),
  { ...own('support_on_build_plate_only', '1', 'lines of support low above the foot of the table', standing, (a, b) => a < 0.5 * b), parts: () => [plain()[0]!], against: () => [plain()[0]!] },
  own('support_threshold_angle', '80', 'filament in support', (r) => mm(r, 'Support', 'Support interface'), (a, b) => a > 1.1 * b),
  own('support_top_z_distance', '0.4', 'gap under the table, mm', gap, (a, b) => a > b), own('support_top_z_distance', '0.08', 'gap under the table, mm', gap, (a, b) => a < b),
  own('support_interface_top_layers', '5', 'filament in smooth support', (r) => mm(r, 'Support interface'), (a, b) => a > 1.3 * b), own('support_interface_top_layers', '0', 'filament in smooth support', (r) => mm(r, 'Support interface'), (a, b) => a < 0.5 * b),
  { ...own('enable_prime_tower', '0', 'filament in the prime tower', (r) => mm(r, 'Prime tower'), (a, b) => a === 0 && b > 0), painted: true },
  { ...own('flush_into_infill', '1', 'filament flushed at changes of colour, mm', (r) => r.flushed, (a, b) => a < 0.95 * b), parts: halves, against: halves },
  own('even_gloss', '1', 'fastest outer wall, mm/s', (r) => pace(r, 'Outer wall'), (a, b) => a <= ownPrintDefaults.glossMmS + 0.01 && b > 2 * a),
  ...speeds(ownPrintDefaults.speed.slower), ...speeds(ownPrintDefaults.speed.faster),
  { key: 'profile', way: { strategy: 'max-speed' }, what: 'fast: usual layer height', read: usual, ok: (a) => a === 0.28 }, { key: 'profile', way: { strategy: 'max-detail' }, what: 'fine: usual layer height', read: usual, ok: (a) => a === 0.08 },
  { key: 'nozzle', way: { nozzleMm: 0.2 }, what: '0.2 mm: usual layer height', read: usual, ok: (a) => a === 0.1 },
  { key: 'one part', way: {}, parts: () => [plain()[0]!, { ...plain()[1]!, own: { wall_loops: '6' } }], what: 'cone alone with 6 walls: filament in inner walls', read: (r) => mm(r, 'Inner wall'), ok: (a, b) => a > 1.3 * b },
];
const bases = new Map<string, Read | string>(), done = new Map<string, Read | string>();
let failed = 0;
for (const c of cases) {
  if (only.length && !only.includes(c.key)) continue;
  const parts = c.parts ?? (c.painted ? painted : plain), on = c.against ? c.key : c.painted ? 'two colours' : '', id = JSON.stringify([c.way, on, !!c.parts]);
  if (!bases.has(on)) { const b = slice((c.against ?? (c.painted ? painted : plain))(), {}); bases.set(on, b); if (typeof b !== 'string') console.log(`profile${on && `, ${on}`}: ${b.heights.length} layers, ${n(b.grams)} g, ${Math.round(b.seconds / 60)} min; ${[...b.of].map(([k, l]) => `${k} ${Math.round(l.mm)}`).join(', ')}`); }
  if (!done.has(id)) done.set(id, slice(parts(), c.way));
  const now = done.get(id)!, base = bases.get(on)!;
  if (typeof now === 'string' || typeof base === 'string') { failed++; console.log(`FAIL ${c.key} ${c.what}: ${typeof now === 'string' ? now : String(base)}`); continue; }
  const a = c.read(now), b = c.read(base), good = c.ok(a, b);
  if (!good) failed++;
  console.log(`${good ? 'PASS' : 'FAIL'} ${c.key} ${c.what}: ${n(b)} -> ${n(a)}`);
}
console.log(failed ? `${failed} did not do what they say` : 'all did what they say');
process.exit(failed ? 1 : 0);
