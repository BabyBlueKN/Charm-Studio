/**
 * A test piece for support that leaves few marks (W-65, docs/design/PRINT_WORKSPACE.md): how our own support holds a part today, beside two other ways, on a slope and on a flat
 * underside (packages/mesh/src/contactPiece.ts). It makes the file for an A1 (0.4 mm, 0.2 mm layers, PLA), and `--one`: part and support as one object, `--turn`: that, and one block after another. With `--check` it asks the installed Bambu Studio to slice it, with a
 * settings folder of its own, and reads in the G-code what became of each contact. How it breaks off and what it leaves can only be seen on a print.
 *
 *   node --import tsx tools/bambu/contact-test.ts <output.3mf> [--check] [--studio "C:/Program Files/Bambu Studio"]
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { plateGeometry, printerById, slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, TOUCHES } from '@charm-studio/bambu3mf';
import { contactTestDefaults, printingDefaults, propDefaults, shellWayDefaults } from '@charm-studio/defaults';
import { contactPiece, loadEngine } from '@charm-studio/mesh';

const file = process.argv[2], arg = (name: string, or: string): string => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1]! : or; };
/** Part and support in one object, printed one after another. */
const turn = process.argv.includes('--turn'), one = turn || process.argv.includes('--one');
if (!file) throw new Error('Usage: contact-test.ts <output.3mf> [--check]');
const engine = await loadEngine(), props = { ...propDefaults.sizes, ...propDefaults.filaments.PLA }, blocks = contactPiece(engine, props, { ...contactTestDefaults, wallMm: shellWayDefaults.wallMm, crestMm: shellWayDefaults.crestMm });
const pla = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = [slotFor(pla, pla.colours[0]!), ...(turn ? [slotFor(pla, pla.colours[1]!)] : [])];
const project = buildFigureProject({ title: 'Support contact test', catalog, presets, printerId: 'N2S', filaments, parts: blocks.map((b) => ({ name: b.letter, filament: 1, support: false, ...b.part, ...(turn && { paint: Uint8Array.from({ length: b.part.indices.length / 3 }, (_, t) => (t < 2 ? 2 : 0)) }), ...(b.support && (one ? { with: [{ name: 'Support', filament: 1, settings: TOUCHES, mesh: b.support }] } : { beside: b.support })) })), ...(turn && { inTurn: true, noPiece: true }) });
if (!project.ok) throw new Error(project.issues.map((i) => i.message).join('; '));
writeFileSync(file, project.bytes);
console.log(`${file}: ${blocks.length} blocks, ${project.plates.length} plate`);

interface Line { /** In the order they are printed. */ n: number; z: number; ax: number; ay: number; bx: number; by: number; wide: number; object: number }
function linesOf(code: string): Line[] {
  const list: Line[] = [];
  let x = 0, y = 0, z = 0, wide = 0.42, feature = '', object = -1;
  for (const l of code.split('\n')) {
    if (l.startsWith('; FEATURE:')) feature = l.slice(10).trim();
    else if (l.startsWith('; LINE_WIDTH:')) wide = Number(l.slice(13));
    else if (l.startsWith('; Z_HEIGHT:')) z = Number(l.slice(11));
    else if (l.startsWith('; OBJECT_ID:')) object = Number(l.slice(12));
    if (!/^G[123] /.test(l)) continue;
    const X = / X([-0-9.]+)/.exec(l), Y = / Y([-0-9.]+)/.exec(l), E = / E([-0-9.]+)/.exec(l), ax = x, ay = y;
    if (X) x = Number(X[1]);
    if (Y) y = Number(Y[1]);
    if ((X || Y) && E && Number(E[1]) > 0 && feature && !/custom|brim|skirt/i.test(feature)) list.push({ n: list.length, z, ax, ay, bx: x, by: y, wide, object });
  }
  return list;
}
/** Shortest way between two lines, mm. */
function apart(p: Line, q: Line): number {
  const to = (x: number, y: number, l: Line): number => { const dx = l.bx - l.ax, dy = l.by - l.ay, f = Math.max(0, Math.min(1, ((x - l.ax) * dx + (y - l.ay) * dy) / (dx * dx + dy * dy || 1e-9))); return Math.hypot(x - l.ax - f * dx, y - l.ay - f * dy); };
  const turn = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
  if (turn(p.ax, p.ay, p.bx, p.by, q.ax, q.ay) * turn(p.ax, p.ay, p.bx, p.by, q.bx, q.by) < 0 && turn(q.ax, q.ay, q.bx, q.by, p.ax, p.ay) * turn(q.ax, q.ay, q.bx, q.by, p.bx, p.by) < 0) return 0;
  return Math.min(to(p.ax, p.ay, q), to(p.bx, p.by, q), to(q.ax, q.ay, p), to(q.bx, q.by, p));
}

if (process.argv.includes('--check')) {
  const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), dir = mkdtempSync(join(tmpdir(), 'contact-')), out = join(dir, 'out');
  try {
    mkdirSync(out);
    await new Promise((done) => spawn(exe, ['--datadir', join(dir, 'data'), '--outputdir', out, '--slice', '0', '--export-3mf', 'sliced.3mf', resolve(file)], { cwd: dir, stdio: 'ignore' }).on('exit', done));
    const sliced = join(out, 'sliced.3mf');
    if (!existsSync(sliced)) throw new Error(`Not sliced: ${existsSync(join(out, 'result.json')) ? readFileSync(join(out, 'result.json'), 'utf8').slice(0, 400) : 'no answer'}`);
    const s = unzipSync(readFileSync(sliced)), codes = Object.keys(s).filter((f) => /plate_\d+\.gcode$/.test(f)).sort().map((f) => strFromU8(s[f]!)), code = codes.join('\n'), info = strFromU8(s['Metadata/slice_info.config']!), linesOn = codes.map(linesOf);
    if (process.argv.includes('--keep')) writeFileSync(`${file}.gcode`, code);
    console.log(`${/key="weight" value="([0-9.]+)"/.exec(info)?.[1]} g, ${Math.round(Number(/key="prediction" value="([0-9.]+)"/.exec(info)?.[1]) / 60)} min; support of the slicer: ${/FEATURE: Support/.test(code) ? 'YES' : 'none'}; warnings: ${[...info.matchAll(/<warning msg="([^"]+)"/g)].map((m) => m[1]).join(', ') || 'none'}`);
    // Where the blocks lie in the G-code: by the boxes of the objects, found by their names, as the project may lay them in another order.
    const files = unzipSync(project.bytes), model = strFromU8(files['3D/3dmodel.model']!), settings = strFromU8(files['Metadata/model_settings.config']!), pitch = plateGeometry(printerById(catalog, 'N2S')!, { width: 256, depth: 256, height: 256 }, printingDefaults.plateGapRatio).pitchMm;
    const at = new Map([...model.matchAll(/<item objectid="(\d+)"[^>]*transform="1 0 0 0 1 0 0 0 1 (\S+) (\S+) \S+"/g)].map((m) => { const plate = Math.floor(Number(m[2]) / pitch); return [new RegExp(`<object id="${m[1]}">\\s*<metadata key="name" value="([^"]*)"`).exec(settings)?.[1], { plate, x: Number(m[2]) - plate * pitch, y: Number(m[3]) }] as const; }));
    const ids = [...new Set(linesOn.flat().map((l) => l.object))];
    for (const b of blocks) {
      const p = b.part.positions, mid = [0, 1].map((a) => { let lo = Infinity, hi = -Infinity; for (let i = a; i < p.length; i += 3) { lo = Math.min(lo, p[i]!); hi = Math.max(hi, p[i]!); } return (lo + hi) / 2; }), { plate, x: px, y: py } = at.get(b.letter)!, lines = linesOn[plate]!, dx = px - mid[0]!, dy = py - mid[1]!;
      const look = ([x, y, z]: readonly [number, number, number]): { through: number; layers: number; gap: number; partFirst: number } => {
        const cx = x + dx, cy = y + dy, near = lines.filter((l) => Math.min(l.ax, l.bx) < cx + 1 && Math.max(l.ax, l.bx) > cx - 1 && Math.min(l.ay, l.by) < cy + 1.5 && Math.max(l.ay, l.by) > cy - 1.5);
        if (b.slope) {
          // On each layer of the neck: does a line run through from the part into the support, and else how far are the edges of both from each other?
          const zs = [...new Set(near.map((l) => l.z))].filter((v) => Math.abs(v - 0.1 - z) <= 0.31), face = (v: number): number => 1 + v - 0.1 + dy;
          const through = zs.filter((v) => near.some((l) => l.z === v && Math.abs((l.ax + l.bx) / 2 - cx) < 0.6 && Math.min(l.ay, l.by) < face(v) - 0.15 && Math.max(l.ay, l.by) > face(v) + 0.15)).length;
          const gaps = zs.map((v) => { const on = near.filter((l) => l.z === v), g: number[] = []; for (const q of on) for (const r of on) if (q.object < r.object) g.push(apart(q, r) - (q.wide + r.wide) / 2); return g.length ? Math.min(...g) : NaN; }).filter(Number.isFinite);
          const own = Math.min(...near.map((l) => l.object)), firstOf = (v: number, part: boolean): number => Math.min(...near.filter((l) => l.z === v && (l.object === own) === part).map((l) => l.n));
          return { through, layers: zs.length, gap: gaps.length ? Math.min(...gaps) : NaN, partFirst: zs.filter((v) => firstOf(v, true) < firstOf(v, false)).length };
        }
        const over = near.filter((l) => apart(l, { ...l, ax: cx, ay: cy, bx: cx, by: cy }) < l.wide / 2 + 0.1).map((l) => l.z).filter((v) => v > 5), top = Math.max(...over.filter((v) => v <= z + 1e-3)), first = Math.min(...over.filter((v) => v > z + 1e-3));
        return { through: 0, layers: 0, gap: first - 0.2 - top, partFirst: 0 };
      }, said = b.at.map(look), between = b.open.map((q) => look(q).gap);
      const range = (list: number[]): string => { const ok = list.filter(Number.isFinite); return ok.length ? `${(Math.min(...ok) + 0).toFixed(2)} to ${(Math.max(...ok) + 0).toFixed(2)} mm` : 'nothing to measure'; }, layers = said.reduce((n, q) => n + q.layers, 0), through = said.reduce((n, q) => n + q.through, 0);
      console.log(`${b.letter} ${b.slope ? 'slope' : 'flat '} ${b.contact.padEnd(5)}: ${b.slope ? `${b.at.length} necks, ${through} of ${layers} layers drawn through from the part${b.support ? `; between the edges of the lines ${range(said.map((q) => q.gap))}; the part first in ${said.reduce((n, q) => n + q.partFirst, 0)} layers` : ''}` : `${b.at.length ? `empty above its ${b.at.length} necks ${range(said.map((q) => q.gap))}` : 'no necks'}, above its walls ${range(between)}`}`);
    }
    console.log(`${ids.length} objects in the G-code, printed ${/; print_sequence = (.*)/.exec(code)?.[1]}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
