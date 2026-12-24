/**
 * "Look at these" (W-65, slice 4) on what the installed Bambu Studio really writes: plain shapes, each with what has to be found on it and what must
 * not, sliced with and without support; and, with files, any sliced plates. Counts what is true, false and missed. Nothing is sent to a printer.
 *
 *   node --import tsx tools/bambu/look-check.ts [--only table,ball] [--studio "C:/Program Files/Bambu Studio"]
 *   node --import tsx tools/bambu/look-check.ts plate_1.gcode ...
 *
 * Names of files are not printed: a file may be private.
 */
import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject } from '@charm-studio/bambu3mf';
import { LayerReader, type SlicedPlate } from '@charm-studio/bambu3mf/layers';
import { loadEngine } from '@charm-studio/mesh';
import { lookFor, type Fault, type LookPart } from '../../apps/web/src/printing/lookFor';
import { warnedOf } from '../slicer';

const args = process.argv.slice(2), arg = (n: string): string | undefined => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const exe = join(arg('--studio') ?? 'C:/Program Files/Bambu Studio', 'bambu-studio.exe'), out = resolve('tools/bambu/out/look-check');

function read(file: string): SlicedPlate {
  const r = new LayerReader(), f = openSync(file, 'r'), piece = new Uint8Array(1 << 20);
  for (let n = readSync(f, piece); n > 0; n = readSync(f, piece)) r.push(piece.slice(0, n));
  closeSync(f);
  return r.end();
}
const told = (list: readonly Fault[]): string => list.map((f) => `${f.kind}${f.part ? ` on ${f.part.name}` : ''} ${f.much.toFixed(1)}, ${f.places.length} ${f.places.length === 1 ? 'place' : 'places'} (${f.places.slice(0, 4).map((p) => `layer ${p.layer + 1} at ${p.at.map((v) => v.toFixed(1)).join(' ')}, ${p.mm.toFixed(1)} mm`).join('; ')})`).join('\n    ') || 'nothing';
const timed = (p: SlicedPlate, parts: readonly LookPart[] = []): { found: Fault[]; sinks: boolean; ms: number } => { const t = performance.now(), { faults: found, sinks } = lookFor(p, parts); return { found, sinks, ms: performance.now() - t }; };

const files = args.filter((a) => a.endsWith('.gcode'));
files.forEach((f, i) => {
  const t = performance.now(), p = read(f), ms = performance.now() - t, r = timed(p);
  console.log(`file ${i + 1}: ${p.count} lines, ${p.layers.length} layers, read in ${ms.toFixed(0)} ms, looked at in ${r.ms.toFixed(0)} ms${r.sinks ? ', on our own support' : ''}\n    ${told(r.found)}`);
});
if (!files.length && !existsSync(exe)) console.log('NOT RUN: Bambu Studio is not installed here');
else if (!files.length) {
  const { Manifold: M } = await loadEngine(), box = (x: number, y: number, z: number, at: [number, number, number] = [0, 0, 0]) => M.cube([x, y, z], true).translate([at[0], at[1], at[2] + z / 2]), rod = (h: number, a: number, b = a, z = 0) => M.cylinder(h, a, b, 64).translate([0, 0, z]);
  type Solid = InstanceType<typeof M>;
  /** `off`, `on`: what has to be found without and with the slicer's support. `may`: not wrong either. */
  const SHAPES: { name: string; what: string; solid: Solid; off: Fault['kind'][]; on: Fault['kind'][]; may?: Fault['kind'][] }[] = [
    { name: 'cube', what: 'a cube', solid: box(20, 20, 20), off: [], on: [] },
    { name: 'stick', what: 'a ball on a stick', solid: rod(45, 1.5).add(M.sphere(12, 96).translate([0, 0, 55])), off: ['falls'], on: ['falls'], may: ['air', 'hot'] },
    { name: 'ball', what: 'a ball on the plate', solid: M.sphere(15, 128).translate([0, 0, 15]), off: ['wobbles'], on: [], may: ['wobbles', 'air', 'bare', 'falls'] },
    { name: 'table', what: 'a table with one thin leg', solid: box(4, 4, 25).add(box(44, 44, 4, [0, 0, 25])), off: ['air', 'wobbles'], on: [], may: ['falls', 'wobbles'] },
    { name: 'four', what: 'a table with four legs, 14 mm between them', solid: [[-10, -10], [10, -10], [-10, 10], [10, 10]].reduce((s, [x, y]) => s.add(box(6, 6, 15, [x!, y!, 0])), box(26, 26, 3, [0, 0, 15])), off: [], on: [], may: ['sags'] },
    { name: 'bridge', what: 'a bridge that holds, 12 mm', solid: box(8, 14, 12, [-10, 0, 0]).add(box(8, 14, 12, [10, 0, 0])).add(box(28, 14, 3, [0, 0, 12])), off: [], on: [] },
    { name: 'long', what: 'a bridge of 45 mm', solid: box(8, 14, 12, [-26.5, 0, 0]).add(box(8, 14, 12, [26.5, 0, 0])).add(box(61, 14, 3, [0, 0, 12])), off: ['sags'], on: [] },
    { name: 'drop', what: 'an arch with a drop hanging in it', solid: box(8, 14, 22, [-14, 0, 0]).add(box(8, 14, 22, [14, 0, 0])).add(box(36, 14, 4, [0, 0, 22])).add(box(5, 5, 9, [0, 0, 13])), off: ['air'], on: [] },
    { name: 'shelf', what: 'a shelf that sticks out 12 mm', solid: box(10, 24, 30, [-5, 0, 0]).add(box(24, 24, 3, [2, 0, 20])), off: ['air'], on: [] },
    { name: 'lean', what: 'a cone upside down at 40 degrees', solid: rod(12, 8, 18), off: [], on: [] },
    { name: 'tunnel', what: 'a block with a round hole of 9 mm through it', solid: box(24, 24, 20).subtract(M.cylinder(40, 4.5, 4.5, 64, true).rotate([90, 0, 0]).translate([0, 0, 10])), off: [], on: [] },
    { name: 'point', what: 'a thin needle on a foot', solid: rod(6, 12).add(rod(24, 3, 0.4, 6)), off: ['hot'], on: ['hot'], may: ['wobbles', 'falls'] },
    { name: 'dome', what: 'a dome', solid: M.sphere(20, 128).trimByPlane([0, 0, 1], 0), off: [], on: [] },
    { name: 'claw', what: 'a small wedge, 5 mm high', solid: M.hull([box(9, 6, 0.5), box(3, 2, 5, [2, 0, 0])]), off: [], on: [], may: ['hot'] },
  ];
  const f = catalog.filaments.find((q) => q.name === 'Bambu PLA Basic')!, filaments = [slotFor(f, f.colours[0]!)], only = arg('--only')?.split(',');
  let right = 0, wrong = 0, missed = 0;
  for (const s of SHAPES.filter((q) => !only || only.includes(q.name))) for (const how of ['off', 'on'] as const) {
    const g = s.solid.getMesh(), positions = Float32Array.from(g.vertProperties), indices = Uint32Array.from(g.triVerts), dir = join(out, `${s.name}-${how}`);
    const r = buildFigureProject({ title: s.name, catalog, presets, printerId: 'N2S', filaments, parts: [{ name: s.name, filament: 1, positions, indices, ...(how === 'off' && { support: false as const }) }] });
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join(' '));
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'in.3mf'), r.bytes);
    await new Promise<void>((done) => { spawn(exe, ['--outputdir', dir, '--slice', '0', join(dir, 'in.3mf')], { cwd: dir, stdio: 'ignore', windowsHide: true, timeout: 600_000 }).on('close', () => done()); });
    const plate = join(dir, 'plate_1.gcode');
    if (!existsSync(plate)) { console.log(`${s.what}, support ${how}: NOT SLICED`); continue; }
    const p = read(plate), lies = { x: [Infinity, -Infinity], y: [Infinity, -Infinity] }, own = { x: [Infinity, -Infinity], y: [Infinity, -Infinity] };
    p.kind.forEach((k, i) => { if (p.part[i] && k !== 12 && k !== 10 && k !== 11) for (const o of [0, 2]) { const x = p.xy[4 * i + o]!, y = p.xy[4 * i + o + 1]!; lies.x = [Math.min(lies.x[0]!, x), Math.max(lies.x[1]!, x)]; lies.y = [Math.min(lies.y[0]!, y), Math.max(lies.y[1]!, y)]; } });
    for (let i = 0; i < positions.length; i += 3) { own.x = [Math.min(own.x[0]!, positions[i]!), Math.max(own.x[1]!, positions[i]!)]; own.y = [Math.min(own.y[0]!, positions[i + 1]!), Math.max(own.y[1]!, positions[i + 1]!)]; }
    const mid = (v: number[]): number => (v[0]! + v[1]!) / 2, { found, ms } = timed(p, [{ id: '0', name: s.name, positions, indices, by: [mid(lies.x) - mid(own.x), mid(lies.y) - mid(own.y), 0] }]);
    const kinds = new Set(found.map((q) => q.kind)), want = s[how], good = want.filter((k) => kinds.has(k)), miss = want.filter((k) => !kinds.has(k)), bad = [...kinds].filter((k) => !want.includes(k) && !s.may?.includes(k)), words = existsSync(join(dir, 'result.json')) ? warnedOf(readFileSync(join(dir, 'result.json'), 'utf8')).get(1) ?? [] : [];
    right += good.length;
    wrong += bad.length;
    missed += miss.length;
    console.log(`${s.what}, support ${how}: ${bad.length ? `FALSE ${bad.join(', ')}. ` : ''}${miss.length ? `MISSED ${miss.join(', ')}. ` : ''}Bambu Studio: ${words.join(', ') || 'nothing'}; ${ms.toFixed(0)} ms\n    ${told(found)}`);
  }
  console.log(`true ${right}, false ${wrong}, missed ${missed}`);
}
