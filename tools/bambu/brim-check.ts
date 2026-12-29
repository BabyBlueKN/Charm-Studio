/**
 * Whether the brim touches a small part all the way round, measured in the first layer that the installed Bambu Studio makes, on shapes made here: how much of the outer
 * wall has brim right against it, and the free gap. "before": the same file without what `smallBrim` (packages/bambu3mf/src/smallBrim.ts) put into it. It says nothing about
 * how a part holds, or how the brim comes off: that needs a print.
 *
 *   node --import tsx tools/bambu/brim-check.ts [--studio "C:/Program Files/Bambu Studio"] [--only button,ring] [--on "N6 0.4,N6 0.2,N2S 0.4"] [--with brim_type=outer_only,brim_width=3]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject } from '@charm-studio/bambu3mf';
import { loadEngine } from '@charm-studio/mesh';

const arg = (name: string, or: string): string => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), only = arg('--only', '').split(',').filter(Boolean), out = resolve('tools/bambu/out/brim');
const forced = arg('--with', '').split(',').filter(Boolean).map((v) => v.split('=') as [string, string]);
const M = (await loadEngine()).Manifold, pla = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = [slotFor(pla, pla.colours[0]!)];
type Solid = InstanceType<typeof M>;
const shapes: Record<string, () => Solid> = {
  button: () => M.cylinder(3, 4.5, 4.5, 64).subtract(M.union([-1.4, 1.4].map((x) => M.cylinder(5, 0.7, 0.7, 24).translate([x, 0, -1])))),
  ring: () => M.cylinder(2.5, 6, 6, 96).subtract(M.cylinder(5, 4.8, 4.8, 96).translate([0, 0, -1])),
  cone: () => M.cylinder(12, 0.8, 5, 64),
  crescent: () => M.cylinder(3, 6, 6, 96).subtract(M.cylinder(5, 5, 5, 96).translate([2.6, 0, -1])),
  post: () => M.cube([4, 4, 40]),
  /** Needs support, close to its foot. */
  hook: () => M.cube([4, 4, 12]).add(M.cube([12, 4, 2]).translate([0, 0, 10])),
  eye: () => M.sphere(5, 96).scale([0.8, 1, 0.5]).trimByPlane([0, 0, 1], -1.6).translate([0, 0, 1.6]),
};
interface Line { ax: number; ay: number; bx: number; by: number; wide: number; kind: string }
/** All that is drawn in the first layer; curved moves in short straight pieces. */
function firstLayer(code: string): Line[] {
  const list: Line[] = [];
  let x = 0, y = 0, first = 0, wide = 0.5, kind = '';
  for (const l of code.split('\n')) {
    if (l.startsWith('; FEATURE:')) kind = l.slice(10).trim();
    else if (l.startsWith('; LINE_WIDTH:')) wide = Number(l.slice(13));
    else if (l.startsWith('; Z_HEIGHT:')) { const z = Number(l.slice(11)); first ||= z; if (z > first + 1e-6) break; }
    if (!first || !/^G[123] /.test(l)) continue;
    const of = (k: string): number | null => { const m = new RegExp(` ${k}(-?[0-9.]+)`).exec(l); return m ? Number(m[1]) : null; }, ax = x, ay = y;
    x = of('X') ?? x; y = of('Y') ?? y;
    if ((x === ax && y === ay) || !((of('E') ?? 0) > 0)) continue;
    const I = of('I'), J = of('J');
    if (l.startsWith('G1') || (I === null && J === null)) { list.push({ ax, ay, bx: x, by: y, wide, kind }); continue; }
    const cx = ax + (I ?? 0), cy = ay + (J ?? 0), r = Math.hypot(ax - cx, ay - cy), a0 = Math.atan2(ay - cy, ax - cx), left = l.startsWith('G3');
    let turn = Math.atan2(y - cy, x - cx) - a0;
    if (left && turn <= 1e-9) turn += 2 * Math.PI; else if (!left && turn >= -1e-9) turn -= 2 * Math.PI;
    const n = Math.max(1, Math.ceil((Math.abs(turn) * r) / 0.2));
    for (let k = 0, px = ax, py = ay; k < n; k++) { const t = a0 + (turn * (k + 1)) / n, qx = cx + r * Math.cos(t), qy = cy + r * Math.sin(t); list.push({ ax: px, ay: py, bx: qx, by: qy, wide, kind }); px = qx; py = qy; }
  }
  return list;
}
const farOf = (x: number, y: number, l: Line): number => { const dx = l.bx - l.ax, dy = l.by - l.ay, q = dx * dx + dy * dy, t = q ? Math.max(0, Math.min(1, ((x - l.ax) * dx + (y - l.ay) * dy) / q)) : 0; return Math.hypot(x - l.ax - t * dx, y - l.ay - t * dy); };
/** Every 0.1 mm along the outermost walls, or those of holes: how far the nearest line of brim is, edge to edge. Below 0 they overlap. */
function gaps(lines: Line[], holes: boolean, to = /brim/i): number[] {
  const brim = lines.filter((l) => to.test(l.kind)), loops: Line[][] = [];
  for (const l of lines.filter((q) => /outer wall|overhang wall/i.test(q.kind))) { const last = loops.at(-1), end = last?.at(-1); if (end && Math.hypot(end.bx - l.ax, end.by - l.ay) < 0.05) last!.push(l); else loops.push([l]); }
  const within = (x: number, y: number, loop: Line[]): boolean => loop.reduce((on, l) => (l.ay > y !== l.by > y && x < l.ax + ((y - l.ay) / (l.by - l.ay)) * (l.bx - l.ax) ? !on : on), false);
  return loops.filter((a) => holes === loops.some((b) => a !== b && within(a[0]!.ax, a[0]!.ay, b))).flatMap((loop) => loop.flatMap((l) => {
    const n = Math.max(1, Math.round(Math.hypot(l.bx - l.ax, l.by - l.ay) / 0.1));
    return Array.from({ length: n }, (_, k) => { const x = l.ax + ((k + 0.5) / n) * (l.bx - l.ax), y = l.ay + ((k + 0.5) / n) * (l.by - l.ay); return brim.reduce((m, b) => Math.min(m, farOf(x, y, b) - (b.wide + l.wide) / 2), Infinity); });
  }));
}
const KEYS = ['brim_type', 'brim_width', 'brim_object_gap', 'elefant_foot_compensation', 'enable_support'];
/** The same file with these settings of its object instead of its own. */
function changed(bytes: Uint8Array, put: readonly [string, string][]): Uint8Array {
  const z = unzipSync(bytes), at = 'Metadata/model_settings.config', text = strFromU8(z[at]!).replace(new RegExp(`\\s*<metadata key="(${KEYS.join('|')})" value="[^"]*"/>`, 'g'), '');
  z[at] = strToU8(text.replace(/(<object id="[^"]*">)/, `$1${put.map(([k, v]) => `<metadata key="${k}" value="${v}"/>`).join('')}`));
  return zipSync(z);
}
function slice(name: string, bytes: Uint8Array): string {
  const dir = join(out, name.replace(/[^\w.]+/g, '-')), sliced = join(dir, 'sliced.3mf');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'in.3mf'), bytes);
  spawnSync(exe, ['--outputdir', dir, '--slice', '0', '--export-3mf', 'sliced.3mf', join(dir, 'in.3mf')], { cwd: dir, stdio: 'ignore' });
  if (!existsSync(sliced)) return 'NOT SLICED';
  const z = unzipSync(readFileSync(sliced)), code = strFromU8(z['Metadata/plate_1.gcode']!), info = strFromU8(z['Metadata/slice_info.config']!), lines = firstLayer(code);
  const say = (list: number[]): string => { if (!list.length) return 'none'; const s = [...list].sort((a, b) => a - b), q = (v: number): string => (Number.isFinite(v) ? v.toFixed(2) : 'none'); return `${((100 * s.filter((v) => v <= 0.02).length) / s.length).toFixed(0)} % touches, free gap ${q(s[s.length >> 1]!)} (most ${q(s.at(-1)!)})`; };
  const g = [...info.matchAll(/used_g="([0-9.]+)"/g)].reduce((a, m) => a + Number(m[1]), 0), min = Number(/key="prediction" value="([0-9.]+)"/.exec(info)?.[1]) / 60;
  return `outside ${say(gaps(lines, false))}; holes ${say(gaps(lines, true))}; ${lines.some((l) => /support/i.test(l.kind)) ? `support of the slicer there: ${say(gaps(lines, false, /support/i))}; ` : ''}${g.toFixed(2)} g, ${min.toFixed(1)} min`;
}
for (const on of arg('--on', 'N6 0.4,N6 0.2,N2S 0.4').split(',')) for (const [name, make] of Object.entries(shapes)) {
  if (only.length && !only.includes(name)) continue;
  const [printerId, nozzle] = on.split(' ') as [string, string], g = make().getMesh(), r = buildFigureProject({ title: name, catalog, presets, printerId, nozzleMm: Number(nozzle), filaments, parts: [{ name, filament: 1, positions: Float64Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }] });
  if (!r.ok) { console.log(`${on} ${name}: ${r.issues.map((i) => i.message).join('; ')}`); continue; }
  const model = strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!), has = KEYS.flatMap((k) => { const m = new RegExp(`key="${k}" value="([^"]*)"`).exec(model); return m ? [`${k} ${m[1]}`] : []; }), h = r.holds![0]!;
  console.log(`${on} ${name}: foot ${h.areaMm2.toFixed(1)} mm2, ${h.heightMm.toFixed(0)} mm high, lever ${h.lever.toFixed(2)}, ${h.need}; ${has.join(', ') || 'no brim of ours'}`);
  if (forced.length) { console.log(`  as asked: ${slice(`${on} ${name} asked`, changed(r.bytes, forced))}`); continue; }
  console.log(`  before: ${slice(`${on} ${name} before`, changed(r.bytes, []))}`);
  if (has.length) console.log(`  after:  ${slice(`${on} ${name} after`, r.bytes)}`);
}
