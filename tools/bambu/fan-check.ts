/**
 * What the support that is to let go (packages/bambu3mf/src/fan.ts) costs against the slicer's own tree support, on shapes made here, and whether the installed Bambu Studio
 * keeps the empty layer: every line of the G-code is told to be part or support by where it lies, and what of both lies on or against the other is added up. It says nothing
 * about how the support comes off: that needs a print.
 * `--piece FILE`: the test piece with its numbered samples, all on one plate as the app saves it, sliced; written to FILE too. `--samples`: each of its samples looked at like the shapes.
 *
 *   node --import tsx tools/bambu/fan-check.ts [--studio "C:/Program Files/Bambu Studio"] [--printer N2S] [--only arm,shell,table,low] [--draw] [--where] [--look: files that were sliced before]
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, fanFor, leanRibFor, WEAK, type Fan, type FigurePart, type Mesh, type LeanRib } from '@charm-studio/bambu3mf';
import { fanDefaults, stayDefaults } from '@charm-studio/defaults';
import { letGoPiece, loadEngine } from '@charm-studio/mesh';

const arg = (name: string, or: string): string => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), printerId = arg('--printer', 'N2S'), only = arg('--only', '').split(',').filter(Boolean), out = resolve('tools/bambu/out/fan');
const engine = await loadEngine(), M = engine.Manifold, pla = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = [slotFor(pla, pla.colours[0]!)];
type Solid = InstanceType<typeof M>;
export interface Made { positions: Float64Array; indices: Uint32Array; hidden: Uint8Array }
/** Hidden: what looks down. */
const meshOf = (m: Solid): Made => {
  const g = m.getMesh(), p = Float64Array.from(g.vertProperties), t = Uint32Array.from(g.triVerts);
  return { positions: p, indices: t, hidden: Uint8Array.from({ length: t.length / 3 }, (_, q) => { const [a, b, c] = [0, 1, 2].map((i) => 3 * t[3 * q + i]!) as [number, number, number], u = [0, 1, 2].map((i) => p[b + i]! - p[a + i]!), v = [0, 1, 2].map((i) => p[c + i]! - p[a + i]!), n = u[0]! * v[1]! - u[1]! * v[0]!; return Number(n < 0); }) };
};
const ball = (r: number, x: number, y: number, z: number): Solid => M.sphere(r, 32).translate([x, y, z]);
const shapes: Record<string, () => Solid> = {
  arm: () => M.union([M.cube([12, 14, 26]).translate([-10, -7, 0]), M.hull([ball(3, 0, 0, 20), ball(2.2, 32, 0, 17)])]),
  shell: () => M.sphere(24, 96).subtract(M.sphere(21, 96)).trimByPlane([0, 1, 0], 0).trimByPlane([0, 0, 1], -14).translate([0, 0, 14]),
  table: () => M.cube([10, 24, 30]).add(M.cube([40, 24, 4]).translate([0, 0, 30])),
  lean: () => M.hull([M.cube([12, 10, 0.2]).translate([0, -5, 0]), M.cube([12, 10, 0.2]).translate([28, -5, 49.8])]),
  low: () => M.cube([10, 24, 12]).add(M.cube([34, 24, 4]).translate([0, 0, 12])),
};
interface Line { z: number; ax: number; ay: number; bx: number; by: number; wide: number; support: boolean }
function linesOf(code: string): Line[] {
  const list: Line[] = [];
  let x = 0, y = 0, z = 0, wide = 0.42, feature = '';
  for (const l of code.split('\n')) {
    if (l.startsWith('; FEATURE:')) feature = l.slice(10).trim();
    else if (l.startsWith('; LINE_WIDTH:')) wide = Number(l.slice(13));
    else if (l.startsWith('; Z_HEIGHT:')) z = Number(l.slice(11));
    if (!/^G[123] /.test(l)) continue;
    const X = / X([-0-9.]+)/.exec(l), Y = / Y([-0-9.]+)/.exec(l), E = / E([-0-9.]+)/.exec(l), ax = x, ay = y;
    if (X) x = Number(X[1]);
    if (Y) y = Number(Y[1]);
    if ((X || Y) && E && Number(E[1]) > 0 && feature && !/custom|brim|skirt/i.test(feature)) {
      // A curved move goes round I, J from where it starts: in short straight pieces.
      const support = /support/i.test(feature), I = / I([-0-9.]+)/.exec(l), J = / J([-0-9.]+)/.exec(l);
      if (l.startsWith('G1') || (!I && !J)) { list.push({ z, ax, ay, bx: x, by: y, wide, support }); continue; }
      const cx = ax + Number(I?.[1] ?? 0), cy = ay + Number(J?.[1] ?? 0), a0 = Math.atan2(ay - cy, ax - cx), full = 2 * Math.PI, left = l.startsWith('G3'), rad = Math.hypot(ax - cx, ay - cy);
      let turn = Math.atan2(y - cy, x - cx) - a0;
      if (left && turn <= 1e-9) turn += full; else if (!left && turn >= -1e-9) turn -= full;
      const n = Math.max(1, Math.ceil((Math.abs(turn) * rad) / 0.5));
      for (let k = 0, px = ax, py = ay; k < n; k++) { const t = a0 + (turn * (k + 1)) / n, qx = cx + rad * Math.cos(t), qy = cy + rad * Math.sin(t); list.push({ z, ax: px, ay: py, bx: qx, by: qy, wide, support }); px = qx; py = qy; }
    }
  }
  return list;
}
const CELL = 0.1;
/** What of the support lies under the part (`on`) or against it (`beside`), mm² and mm. A line belongs to the support where its middle lies in it. */
function touching(lines: Line[], isSupport: (x: number, y: number, z: number) => boolean): { on: number; beside: number; empty: number; mm3: number; foot: number; loose: string[] } {
  const end = (f: (l: Line) => number): number => lines.reduce((m, l) => Math.max(m, f(l)), -Infinity), x0 = -end((l) => Math.max(-l.ax, -l.bx)) - 1, y0 = -end((l) => Math.max(-l.ay, -l.by)) - 1, nx = Math.ceil((end((l) => Math.max(l.ax, l.bx)) + 1 - x0) / CELL), ny = Math.ceil((end((l) => Math.max(l.ay, l.by)) + 1 - y0) / CELL);
  const zs = [...new Set(lines.map((l) => l.z))].sort((a, b) => a - b), by = new Map(zs.map((z) => [z, [] as Line[]]));
  for (const l of lines) by.get(l.z)!.push(l);
  let was = new Uint8Array(nx * ny), older = was, on = 0, beside = 0, empty = 0, mm3 = 0, foot = 0, lastZ = 0;
  const loose: string[] = [];
  const where = new Map<number, number>(), spots: string[] = [];
  for (const z of zs) {
    const m = new Uint8Array(nx * ny);
    for (const l of by.get(z)!) {
      const dx = l.bx - l.ax, dy = l.by - l.ay, long = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(long / (CELL / 2))), r = l.wide / 2, k = Math.ceil(r / CELL);
      for (let s = 0; s <= n; s++) {
        const X = l.ax + (dx * s) / n, Y = l.ay + (dy * s) / n, bit = l.support || isSupport(X, Y, z) ? 2 : 1, i = Math.floor((X - x0) / CELL), j = Math.floor((Y - y0) / CELL);
        for (let b = -k; b <= k; b++) for (let a = -k; a <= k; a++) if (Math.hypot(x0 + (i + a + 0.5) * CELL - X, y0 + (j + b + 0.5) * CELL - Y) <= r) m[(j + b) * nx + i + a]! |= bit;
      }
    }
    for (let c = nx; c < m.length - nx; c++) {
      const v = m[c]!;
      if (!lastZ && v & 2) foot++;
      if (v & 1 && was[c]! & 2) { on++; where.set(z, (where.get(z) ?? 0) + CELL * CELL); if (on % 40 === 1) spots.push(`${(x0 + (c % nx) * CELL).toFixed(1)},${(y0 + Math.floor(c / nx) * CELL).toFixed(1)},${z}`); }
      if (v & 1 && !was[c] && older[c]! & 2) empty++;
      if (v & 1 && !(v & 2) && (m[c + 1]! === 2 || m[c - 1]! === 2 || m[c + nx]! === 2 || m[c - nx]! === 2)) beside++;
    }
    // What of the support begins in this layer over nothing.
    if (lastZ) {
      const seen = new Uint8Array(m.length);
      for (let c = nx; c < m.length - nx; c++) {
        if (!(m[c]! & 2) || seen[c]) continue;
        const list = [c]; let over = 0; seen[c] = 1;
        for (let q = 0; q < list.length; q++) { const at = list[q]!; if (was[at]) over++; for (const d of [1, -1, nx, -nx, nx + 1, nx - 1, 1 - nx, -1 - nx]) if (m[at + d]! & 2 && !seen[at + d]) { seen[at + d] = 1; list.push(at + d); } }
        mm3 += list.length * CELL * CELL * (z - lastZ);
        if (!over) loose.push(`${(list.length * CELL * CELL).toFixed(1)} mm² at ${z}`);
      }
    }
    lastZ = z;
    older = was; was = m;
  }
  if (process.argv.includes('--where')) console.log(`    lies on it at ${[...where].map(([z, a]) => `${z}: ${a.toFixed(1)}`).join(', ')}; such as ${spots.join(' ')}`);
  return { on: on * CELL * CELL, beside: beside * CELL, empty: empty * CELL * CELL, mm3, foot: foot * CELL * CELL, loose };
}

const low = (p: ArrayLike<number>, k: number): number => { let m = Infinity; for (let i = k; i < p.length; i += 3) m = Math.min(m, p[i]!); return m; };
async function slice(name: string, m: Made, fan: { mesh: Mesh } | null, tree: boolean): Promise<string> {
  const part: FigurePart = { name: 'part', filament: 1, ...m, ...(fan && { with: [{ name: 'support', filament: 1, settings: { ...WEAK }, mesh: fan.mesh }] }), ...(!tree && { support: false as const }) };
  const r = buildFigureProject({ title: name, catalog, presets, printerId, filaments, parts: [part] });
  if (!r.ok) return r.issues.map((i) => i.message).join('; ');
  const dir = join(out, name.replace(/\W+/g, '-')), sliced = join(dir, 'sliced.3mf');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'in.3mf'), r.bytes);
  if (!process.argv.includes('--look')) await new Promise((done) => spawn(exe, ['--outputdir', dir, '--slice', '0', '--export-3mf', 'sliced.3mf', join(dir, 'in.3mf')], { cwd: dir, stdio: 'ignore' }).on('exit', done));
  if (!existsSync(sliced)) return `NOT SLICED ${existsSync(join(dir, 'result.json')) ? readFileSync(join(dir, 'result.json'), 'utf8').replace(/\s+/g, ' ').slice(0, 300) : ''}`;
  const z = unzipSync(readFileSync(sliced)), code = strFromU8(z['Metadata/plate_1.gcode']!), info = strFromU8(z['Metadata/slice_info.config']!), lines = linesOf(code);
  writeFileSync(join(dir, 'plate.gcode'), code);
  const model = strFromU8(unzipSync(r.bytes)['3D/3dmodel.model']!), object = Object.entries(unzipSync(r.bytes)).filter(([k]) => /3D\/Objects\/.*\.model$/.test(k)).map(([, b]) => strFromU8(b)).join(''), move = /transform="1 0 0 0 1 0 0 0 1 ([-0-9.]+) ([-0-9.]+) ([-0-9.]+)" printable/.exec(model)!;
  // The part is the first shape of the object.
  const first = object.slice(object.indexOf('<vertices>'), object.indexOf('</vertices>')), at = (k: 'x' | 'y', i: number): number => { let v = Infinity; for (const q of first.matchAll(new RegExp(` ${k}="([-0-9.]+)"`, 'g'))) v = Math.min(v, Number(q[1])); return v + Number(move[i]) - low(m.positions, k === 'x' ? 0 : 1); };
  const sx = at('x', 1), sy = at('y', 2), inside = fan && insideOf(fan.mesh), t = touching(lines, (x, y, h) => {
    if (!inside) return false;
    // The ends of a line may lie a little outside, and a slanted bar only in some of the layer's height.
    return [[0, 0], [0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]].some(([a, b]) => [0.1, 0.02, 0.18].some((down) => inside(x - sx + a! + 1.3e-4, y - sy + b! + 1.7e-4, h - down)));
  });
  const g = [...info.matchAll(/used_g="([0-9.]+)"/g)].reduce((a, q) => a + Number(q[1]), 0), min = Number(/key="prediction" value="([0-9.]+)"/.exec(info)?.[1]) / 60;
  return `${g.toFixed(2)} g ${min.toFixed(1)} min; part on support ${t.on.toFixed(1)} mm², one empty layer between ${t.empty.toFixed(1)} mm², side by side ${t.beside.toFixed(1)} mm; support ${((t.mm3 * pla.densityGcm3) / 1000).toFixed(2)} g by its lines, ${t.foot.toFixed(0)} mm² of the plate${t.loose.length ? `, BEGINS IN THE AIR: ${t.loose.length} places, ${t.loose.join(', ')}` : ''}`;
}
/** Whether a point lies in the support, which is made of many closed pieces that overlap: what is above it, faces up less faces down. */
function insideOf({ positions: p, indices: t }: Mesh): (x: number, y: number, z: number) => boolean {
  const cells = new Map<number, number[]>(), key = (x: number, y: number): number => Math.floor(x) * 100000 + Math.floor(y);
  for (let q = 0; q < t.length; q += 3) {
    const at = [0, 1, 2].map((k) => 3 * t[q + k]!), xs = at.map((i) => p[i]!), ys = at.map((i) => p[i + 1]!);
    for (let i = Math.floor(Math.min(...xs)); i <= Math.max(...xs); i++) for (let j = Math.floor(Math.min(...ys)); j <= Math.max(...ys); j++) { const k = key(i, j), l = cells.get(k); if (l) l.push(q); else cells.set(k, [q]); }
  }
  return (x, y, z) => {
    let w = 0;
    for (const q of cells.get(key(x, y)) ?? []) {
      const [a, b, d] = [0, 1, 2].map((k) => 3 * t[q + k]!) as [number, number, number], ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, vx = p[d]! - p[a]!, vy = p[d + 1]! - p[a + 1]!, n = ux * vy - uy * vx;
      if (Math.abs(n) < 1e-12) continue;
      const u = ((x - p[a]!) * vy - (y - p[a + 1]!) * vx) / n, v = (ux * (y - p[a + 1]!) - uy * (x - p[a]!)) / n;
      if (u >= 0 && v >= 0 && u + v <= 1 && p[a + 2]! + u * (p[b + 2]! - p[a + 2]!) + v * (p[d + 2]! - p[a + 2]!) > z) w += Math.sign(n);
    }
    return w > 0;
  };
}

const samples = letGoPiece(engine), piece = arg('--piece', '');
if (piece) {
  const make = (layoutOnly: boolean): ReturnType<typeof buildFigureProject> => buildFigureProject({ title: 'Support test', catalog, presets, printerId, filaments, layoutOnly, parts: samples.map((q) => ({ name: `Sample ${q.number}`, filament: 1, positions: q.positions, indices: q.indices, ...(q.way !== 'tree' && { hidden: q.hidden, fanAnyway: true as const, own: { own_cradle: q.way === 'gap' ? '2' : '3' } }) })) }), r = make(false), laid = make(true);
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
  writeFileSync(piece, r.bytes);
  const dir = join(out, 'piece'), sliced = join(dir, 'sliced.3mf');
  mkdirSync(dir, { recursive: true });
  await new Promise((done) => spawn(exe, ['--outputdir', dir, '--slice', '0', '--export-3mf', 'sliced.3mf', resolve(piece)], { cwd: dir, stdio: 'ignore' }).on('exit', done));
  const info = existsSync(sliced) ? strFromU8(unzipSync(readFileSync(sliced))['Metadata/slice_info.config']!) : '';
  console.log(info ? `piece: ${r.plates.length} plate, ${[...info.matchAll(/used_g="([0-9.]+)"/g)].map((q) => q[1]).join(' + ')} g, ${(Number(/key="prediction" value="([0-9.]+)"/.exec(info)?.[1]) / 60).toFixed(1)} min` : 'piece: NOT SLICED');
  samples.forEach((q, i) => { const f = (laid.ok ? laid.cradles?.[i]?.fan : undefined); console.log(`  ${q.number} ${q.shape} ${q.way}${f ? `: about ${f.grams.toFixed(2)} g ${f.minutes.toFixed(1)} min, slicer about ${f.slicer.grams.toFixed(2)} g ${f.slicer.minutes.toFixed(1)} min, ${f.points} points${f.not ? `, ${f.not}` : ''}` : ''}`); });
}
if (process.argv.includes('--samples')) for (const k of Object.keys(shapes)) delete shapes[k];
const made: Record<string, () => Made> = Object.fromEntries(Object.entries(shapes).map(([k, make]) => [k, () => meshOf(make())]));
if (process.argv.includes('--samples')) for (const q of samples.filter((v, i) => samples.findIndex((w) => w.shape === v.shape) === i)) made[`test-${q.shape}`] = () => ({ positions: Float64Array.from(q.positions), indices: q.indices, hidden: q.hidden });
if (!piece) for (const [name, make] of Object.entries(made)) {
  if (only.length && !only.includes(name)) continue;
  const m = make(), t0 = performance.now(), gap = fanFor(m, m.hidden, { points: 0 }, fanDefaults), held = fanFor(m, m.hidden, { points: fanDefaults.points }, fanDefaults), stay = leanRibFor(m, fanDefaults, stayDefaults, (q) => !!m.hidden[q]);
  const say = (f: Fan | null): string => (f ? `${((f.mm3 * pla.densityGcm3) / 1000).toFixed(2)} g drawn, ${f.stems} stems, ${f.tabs} tabs, pulled at ${f.pullDeg}°, holds ${f.heldMm2.toFixed(0)} of ${f.hangMm2.toFixed(0)} mm², ${f.points.length} points` : 'no fan'), sayStay = (s: LeanRib | null): string => (s ? `; stay ${((s.mm3 * pla.densityGcm3) / 1000).toFixed(2)} g drawn, ${s.nubs.length} nubs, ${s.footMm2.toFixed(0)} mm² of the plate, ${s.highMm.toFixed(0)} mm high` : '');
  console.log(`${name} (${(performance.now() - t0).toFixed(0)} ms): ${say(gap)}; ${say(held)}${sayStay(stay)}`);
  if (process.argv.includes('--draw')) { mkdirSync(out, { recursive: true }); const own = gap ?? stay; if (own) writeFileSync(join(out, `${name}.json`), JSON.stringify({ part: { p: [...m.positions], t: [...m.indices] }, fan: { p: [...(own.mesh.positions as Float64Array)], t: [...(own.mesh.indices as Uint32Array)] } })); continue; }
  // Two at a time, so that others on this computer can go on.
  const jobs: [string, { mesh: Mesh } | null, boolean][] = [['bare', null, false], ['tree', null, true], ...(gap ? [['fan', gap, false] as [string, Fan, boolean]] : []), ...(held ? [['fan with points', held, false] as [string, Fan, boolean]] : []), ...(stay ? [['stay', stay, false] as [string, LeanRib, boolean]] : [])];
  for (let k = 0; k < jobs.length; k += 2) for (const line of await Promise.all(jobs.slice(k, k + 2).map(async ([w, f, tree]) => `  ${w}: ${await slice(`${name} ${w}`, m, f, tree)}`))) console.log(line);
}
