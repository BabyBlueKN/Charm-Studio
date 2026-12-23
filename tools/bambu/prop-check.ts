/**
 * Whether the necks and gaps of the props (CX-51, packages/mesh/src/props.ts) are still there once the installed Bambu Studio has sliced them:
 * the test piece, and a made-up arm that leans, each with the settings the app exports (support on) and without support.
 * It draws the lines of the G-code as wide as they are printed, and asks for every prop, layer by layer: does it hang together with the part through its
 * neck, and does it hang together with it anywhere else? It reads the G-code only: how a neck breaks needs a print.
 *
 *   node --import tsx tools/bambu/prop-check.ts [--studio "C:/Program Files/Bambu Studio"] [--printer N2S] [--filament PLA|PETG]
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject } from '@charm-studio/bambu3mf';
import { propDefaults, standDefaults } from '@charm-studio/defaults';
import { connect, loadEngine, propsFor, propTestPiece, type TriMesh, type Vec3 } from '@charm-studio/mesh';

const arg = (name: string, or: string): string => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), printerId = arg('--printer', 'N2S'), kind = arg('--filament', 'PLA') as 'PLA' | 'PETG', out = resolve('tools/bambu/out/props', `${printerId}-${kind}`);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const engine = await loadEngine(), stand = { ...standDefaults.sizes, ...standDefaults.filaments[kind] }, sizes = { ...propDefaults.sizes, ...propDefaults.filaments[kind] };
const filament = catalog.filaments.find((f) => f.name === (kind === 'PLA' ? 'Bambu PLA Basic' : 'Bambu PETG HF'))!, filaments = [slotFor(filament, filament.colours[0]!)];

interface Look { name: string; at: Vec3; neckMm: number }
interface Shape { name: string; mesh: TriMesh; looks: Look[] }
const piece = propTestPiece(engine, stand, sizes, propDefaults.test.necksMm, propDefaults.test.gapLayers);
/** The arm of the tests: its cut face is a foot 7 mm wide and a slope of 45 degrees, and it leans over to one side. */
const arm = (): Shape => {
  const at = (x0: number, x1: number, z: number): Vec3[] => [[x0, 0, z], [x1, 0, z], [x1, 14, z], [x0, 14, z]], M = engine.Manifold;
  const g = M.union([M.hull([...at(0, 7, 0), ...at(0, 17, 10)]), M.hull([...at(0, 17, 10), ...at(22, 36, 60)])]).getMesh(), m = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) });
  const got = propsFor(engine, { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => ([0, 1, 2].every((k) => m.positions[3 * m.indices[3 * t + k]! + 2]! <= 10) ? -1 : t)) }, stand, sizes);
  if (!got?.props.length) throw new Error('No prop for the arm.');
  return { name: 'arm', mesh: got.mesh, looks: got.props.map((p, i) => ({ name: `prop ${i + 1}`, at: p.at, neckMm: p.hidden ? sizes.neckMm : sizes.skinNeckMm })) };
};
/** Two that have to fail, or the look itself is wrong: a stand with no neck, and one that touches all over. */
const wrong = (): Shape => {
  const M = engine.Manifold, table = M.cube([40, 12, 4]).translate([0, 0, 6]).add(M.cube([8, 12, 6]).translate([16, 0, 0])), post = (x: number, h: number): InstanceType<typeof M> => M.cube([4, 4, h]).translate([x, 4, 0]);
  const g = M.union([table, post(4, 5.6), post(32, 6)]).getMesh();
  return { name: 'made wrong', mesh: { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }, looks: [{ name: 'no neck', at: [6, 6, 6], neckMm: 0.8 }, { name: 'no gap', at: [34, 6, 6], neckMm: 0.8 }] };
};
const shapes: Shape[] = [wrong(), { name: 'test piece', mesh: piece.mesh, looks: piece.props.map((p) => ({ name: `${p.below ? 'below' : 'beside'}, neck ${p.neckMm}, gap ${p.gapMm.toFixed(2)}`, at: p.at, neckMm: p.neckMm })) }, arm()];

/** Lines of one layer near a place, in squares of `CELL` mm: 1 where something is printed, 2 where it is support. */
const CELL = 0.05, SIDE = 12;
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
    if ((X || Y) && E && Number(E[1]) > 0 && feature && !/custom/i.test(feature)) list.push({ z, ax, ay, bx: x, by: y, wide, support: /support/i.test(feature) });
  }
  return list;
}
/** Which way a prop hangs together with the part: through its neck, and elsewhere. */
function look(lines: Line[], { at: [cx, cy, cz], neckMm }: Look): { neck: boolean; elsewhere: boolean; support: boolean } {
  const n = Math.round(SIDE / CELL), zs = [...new Set(lines.map((l) => l.z))].sort((a, b) => a - b).filter((z) => z < cz + 2), x0 = cx - SIDE / 2, y0 = cy - SIDE / 2;
  const maps = zs.map((z) => {
    const m = new Uint8Array(n * n);
    for (const l of lines) {
      if (l.z !== z || Math.max(l.ax, l.bx) < x0 || Math.min(l.ax, l.bx) > x0 + SIDE || Math.max(l.ay, l.by) < y0 || Math.min(l.ay, l.by) > y0 + SIDE) continue;
      const r = l.wide / 2, dx = l.bx - l.ax, dy = l.by - l.ay, d2 = dx * dx + dy * dy || 1e-9;
      for (let j = Math.max(0, Math.floor((Math.min(l.ay, l.by) - r - y0) / CELL)); j < Math.min(n, (Math.max(l.ay, l.by) + r - y0) / CELL); j++) for (let i = Math.max(0, Math.floor((Math.min(l.ax, l.bx) - r - x0) / CELL)); i < Math.min(n, (Math.max(l.ax, l.bx) + r - x0) / CELL); i++) {
        const X = x0 + (i + 0.5) * CELL, Y = y0 + (j + 0.5) * CELL, f = Math.max(0, Math.min(1, ((X - l.ax) * dx + (Y - l.ay) * dy) / d2));
        if (Math.hypot(X - l.ax - f * dx, Y - l.ay - f * dy) <= r) m[j * n + i] = Math.max(m[j * n + i]!, l.support ? 2 : 1);
      }
    }
    return m;
  });
  /** What hangs together with the top layer, which is all part. `shut`: not through the neck. */
  const spread = (shut: boolean): Uint8Array[] => {
    const seen = maps.map(() => new Uint8Array(n * n)), list: number[] = [], room = (neckMm / 2 + 0.35) / CELL, mid = n / 2;
    const add = (k: number, c: number): void => {
      if (k < 0 || k >= maps.length || maps[k]![c] !== 1 || seen[k]![c]) return;
      if (shut && Math.max(Math.abs((c % n) - mid), Math.abs(Math.floor(c / n) - mid)) < room && Math.abs(zs[k]! - cz) < 1.2) return;
      seen[k]![c] = 1;
      list.push(k * n * n + c);
    };
    for (let c = 0; c < n * n; c++) add(maps.length - 1, c);
    for (let q = list.pop(); q !== undefined; q = list.pop()) {
      const k = Math.floor(q / (n * n)), c = q % (n * n), i = c % n;
      add(k - 1, c);
      add(k + 1, c);
      if (i) add(k, c - 1);
      if (i < n - 1) add(k, c + 1);
      if (c >= n) add(k, c - n);
      if (c < n * n - n) add(k, c + n);
    }
    return seen;
  };
  // The prop is what stands on the plate and is not reached when the neck is shut; if hardly any is left, they have grown together elsewhere.
  const open = spread(false), shut = spread(true), first = maps[0]!;
  let own = 0, held = 0;
  first.forEach((v, c) => { if (v === 1 && !shut[0]![c]) { own++; held += open[0]![c]!; } });
  return { neck: held > 0.9 * own, elsewhere: own * CELL * CELL < 2, support: maps.some((m) => m.includes(2)) };
}

const run = async (shape: Shape, support: boolean): Promise<void> => {
  const r = buildFigureProject({ title: 'Props', catalog, presets, printerId, filaments, parts: [{ name: shape.name, filament: 1, positions: [...shape.mesh.positions], indices: [...shape.mesh.indices] }] });
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
  const z = unzipSync(r.bytes), cfg = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, unknown>;
  if (!support) z['Metadata/project_settings.config'] = strToU8(JSON.stringify({ ...cfg, enable_support: '0' }, null, 1));
  const model = strFromU8(z['3D/3dmodel.model']!), object = strFromU8(z[Object.keys(z).find((k) => /3D\/Objects\/.*\.model$/.test(k))!]!), move = /transform="1 0 0 0 1 0 0 0 1 ([-0-9.]+) ([-0-9.]+) ([-0-9.]+)" printable/.exec(model)!;
  const low = (k: 'x' | 'y'): number => [...object.matchAll(new RegExp(` ${k}="([-0-9.]+)"`, 'g'))].reduce((m, v) => Math.min(m, Number(v[1])), Infinity), mine = (k: number): number => shape.mesh.positions.reduce((m, v, i) => (i % 3 === k ? Math.min(m, v) : m), Infinity);
  const sx = Number(move[1]) + low('x') - mine(0), sy = Number(move[2]) + low('y') - mine(1), dir = join(out, `${shape.name} ${support ? 'support' : 'plain'}`.replace(/ /g, '-')), file = join(dir, 'in.3mf');
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, zipSync(z));
  await new Promise((done) => spawn(exe, ['--outputdir', dir, '--slice', '0', '--export-3mf', 'sliced.3mf', file], { cwd: dir, stdio: 'ignore' }).on('exit', done));
  const sliced = join(dir, 'sliced.3mf');
  if (!existsSync(sliced)) return void console.log(`${shape.name}: NOT SLICED ${existsSync(join(dir, 'result.json')) ? readFileSync(join(dir, 'result.json'), 'utf8').replace(/\s+/g, ' ').slice(0, 400) : ''}`);
  const s = unzipSync(readFileSync(sliced)), code = strFromU8(s['Metadata/plate_1.gcode']!), info = strFromU8(s['Metadata/slice_info.config']!), lines = linesOf(code);
  writeFileSync(join(dir, 'plate.gcode'), code);
  const g = [...info.matchAll(/used_g="([0-9.]+)"/g)].reduce((a, m) => a + Number(m[1]), 0), min = Number(/key="prediction" value="([0-9.]+)"/.exec(info)?.[1]) / 60;
  console.log(`\n${shape.name}, ${kind}, ${support ? 'support on, as the app exports it' : 'no support'}: ${g.toFixed(1)} g, ${min.toFixed(0)} min; brim ${/FEATURE: Brim/.test(code) ? 'yes' : 'no'}, support ${/FEATURE: Support/.test(code) ? 'yes' : 'no'}`);
  for (const l of shape.looks) {
    const v = look(lines, { ...l, at: [l.at[0] + sx, l.at[1] + sy, l.at[2]] });
    console.log(`  ${l.name}: ${v.elsewhere ? 'GROWN TOGETHER' : v.neck ? 'held by its neck only' : 'NECK MISSING'}${v.support ? ', support beside it' : ''}`);
  }
};
for (const shape of shapes) for (const support of [true, false]) if (support || shape.name !== 'made wrong') await run(shape, support);
