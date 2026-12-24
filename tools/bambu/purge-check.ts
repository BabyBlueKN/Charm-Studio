/**
 * Slices projects with the installed Bambu Studio and reads from the G-code what is printed first after every change of filament: the purge
 * piece, the prime tower, support or the part itself. Without files it makes a figure of plain shapes in three colours and saves it both ways.
 * `--small`: two small parts in two colours instead, 45 and 25 mm high.
 * It reads the G-code only: how clean the colours come out needs a print.
 *
 *   node --import tsx tools/bambu/purge-check.ts [file.3mf ...] [--printer N2S] [--studio "C:/Program Files/Bambu Studio"] [--strategy max-speed] [--shape pot] [--size 45] [--only "part 2,part 4"] [--small] [--again [--flat 35]]
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import type { Manifold } from 'manifold-3d';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { bambuPlateOrigin, buildFigureProject, paintMark, type FigurePart, type PieceShape } from '@charm-studio/bambu3mf';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadEngine } from '@charm-studio/mesh';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), printerId = arg('--printer', 'N2S'), out = resolve(arg('--out', 'tools/bambu/out/purge-check'));
let files = args.filter((a, i) => a.endsWith('.3mf') && !['--printer', '--studio', '--out', '--flat', '--strategy', '--shape', '--size', '--only'].includes(args[i - 1] ?? '')).map((f) => resolve(f));
/** What the purge pieces are: block, pot or stand. `--size`: plastic after a change, mm³. `--only`: these parts of a file, by name. */
const shape = arg('--shape', 'block') as PieceShape, size = Number(arg('--size', String(splitterDefaults.purge.volumeMm3))), only = arg('--only', '').split(',').filter(Boolean);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

if (args.includes('--flat')) (splitterDefaults.purge as { flatDeg: number }).flatDeg = Number(arg('--flat', ''));
// The splitter always prints in its own strategy; another one is for checking other layer heights.
if (args.includes('--strategy')) (splitterDefaults.project as { strategy: string }).strategy = arg('--strategy', '');
/** The parts of a saved figure, without its purge pieces, laid out again by the code as it is now. */
if (args.includes('--again')) {
  const basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, marks = new Map(Array.from({ length: 16 }, (_, i) => [paintMark(i + 1), i + 1]));
  files = files.map((f) => {
    const z = unzipSync(readFileSync(f)), cfg = strFromU8(z['Metadata/model_settings.config']!), parts = [...cfg.matchAll(/<object id="(\d+)">([\s\S]*?)<\/object>/g)].map(([, id, body]): FigurePart => {
      const text = strFromU8(z[`3D/Objects/object_${Number(id) - 1}.model`]!), positions = [...text.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].flatMap((m) => [Number(m[1]), Number(m[2]), Number(m[3])]), t = [...text.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"(?: paint_color="([^"]+)")?/g)];
      return { name: /key="name" value="([^"]*)"/.exec(body!)![1]!, filament: Number(/key="extruder" value="(\d+)"/.exec(body!)![1]), positions, indices: t.flatMap((m) => [Number(m[1]), Number(m[2]), Number(m[3])]), paint: Uint8Array.from(t, (m) => (m[4] ? marks.get(m[4])! : 0)) };
    });
    const r = buildFigureProject({ title: 'again', catalog, presets, printerId, filaments: basic.colours.slice(0, 8).map((c) => slotFor(basic, c)), parts: only.length ? parts.filter((p) => only.includes(p.name)) : parts, inTurn: true, shape, purgeMm3: size });
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    const to = join(out, `${basename(f, '.3mf')}-again.3mf`);
    writeFileSync(to, r.bytes);
    console.log(basename(to), shape, JSON.stringify({ plates: r.plates, turns: r.turns }));
    return to;
  });
}
if (!files.length) {
  const { Manifold: M } = await loadEngine(), basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 4).map((c) => slotFor(basic, c));
  /** Two legs, a body, two arms held up and two ears: several separate areas on many layers. */
  const ball = (r: number, x: number, y: number, z: number, s: [number, number, number] = [1, 1, 1]): Manifold => M.sphere(r, 48).scale(s).translate([x, y, z]);
  const figure = (size: number): FigurePart => {
    const g = M.cylinder(16, 5, 5, 40).translate([-9, 0, 0]).add(M.cylinder(16, 5, 5, 40).translate([9, 0, 0])).add(ball(15, 0, 0, 26, [1.1, 0.8, 1]))
      .add(M.cylinder(22, 3, 3, 30).rotate([0, 35, 0]).translate([12, 0, 28])).add(M.cylinder(22, 3, 3, 30).rotate([0, -35, 0]).translate([-12, 0, 28]))
      .add(ball(12, 0, 0, 48)).add(M.cylinder(12, 3.5, 1, 30).translate([-6, 0, 56])).add(M.cylinder(12, 3.5, 1, 30).translate([6, 0, 56])).scale(size).refineToLength(1.5).getMesh();
    const p = Float64Array.from(g.vertProperties), t = Uint32Array.from(g.triVerts), mid = (q: number, k: number): number => (p[3 * t[3 * q]! + k]! + p[3 * t[3 * q + 1]! + k]! + p[3 * t[3 * q + 2]! + k]!) / 3 / size;
    // Belly and face in front, feet, and the tips of arms and ears.
    const paint = Uint8Array.from({ length: t.length / 3 }, (_, q) => (mid(q, 2) < 6 ? 2 : mid(q, 1) < -4 && Math.abs(mid(q, 0)) < 9 ? 3 : Math.abs(mid(q, 0)) > 20 || mid(q, 2) > 62 ? 2 : 0));
    return { name: `Figure ${size}`, filament: 1, positions: p, indices: t, paint };
  };
  /** A cone whose back half has another colour. */
  const cone = (h: number): FigurePart => { const g = M.cylinder(h, h / 3, h / 6, 40).refineToLength(1.5).getMesh(), p = Float64Array.from(g.vertProperties), t = Uint32Array.from(g.triVerts); return { name: `Cone ${h}`, filament: 1, positions: p, indices: t, paint: Uint8Array.from({ length: t.length / 3 }, (_, q) => (p[3 * t[3 * q]! + 1]! + p[3 * t[3 * q + 1]! + 1]! + p[3 * t[3 * q + 2]! + 1]! > 0 ? 2 : 0)) }; };
  const small = args.includes('--small'), parts = small ? [cone(45), cone(25)] : [figure(1), figure(0.6), figure(0.35)];
  const rules = splitterDefaults.purge as { spreadLayers: number }, ways = args.includes('--spread') ? ['spread--99', 'spread-0', 'spread-1', 'spread-2', 'spread-3', 'spread-5'] : small ? ['turns', 'turns-small'] : ['turns', 'turns-small', 'layers', 'alone-1', 'alone-2', 'alone-3'];
  files = ways.map((how) => {
    // Without a spread no area is found, so no part gets a piece.
    if (how.startsWith('spread')) rules.spreadLayers = Number(how.slice(7));
    const r = buildFigureProject({ title: how, catalog, presets, printerId, filaments, parts: how.startsWith('alone') ? [parts[Number(how.at(-1)) - 1]!] : parts, inTurn: /^(turns|spread)/.test(how), ...(how === 'turns-small' && { purgeMm3: splitterDefaults.purge.sizes.small }), shape });
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    const f = join(out, `${how}.3mf`);
    writeFileSync(f, r.bytes);
    console.log(how, JSON.stringify({ plates: r.plates, turns: r.turns, on: r.summary.plates }));
    return f;
  });
}

type Rect = { x0: number; y0: number; x1: number; y1: number; z0: number; z1: number; filament: number; of: string };
/** The purge pieces of every plate, in the coordinates of its G-code. */
function piecesOf(z: Record<string, Uint8Array>): { pieces: Rect[]; objects: Rect[] }[] {
  const text = (n: string): string => strFromU8(z[n]!), cfg = text('Metadata/model_settings.config'), model = text('3D/3dmodel.model'), at = new Map([...model.matchAll(/<item objectid="(\d+)"[^>]*transform="[^"]*? ([-0-9.e]+) ([-0-9.e]+) [-0-9.e]+"/g)].map((m) => [m[1]!, [Number(m[2]), Number(m[3])]]));
  const area = (JSON.parse(text('Metadata/project_settings.config')) as { printable_area: string[] }).printable_area.map((s) => s.trim().split('x').map(Number)), W = Math.max(...area.map((a) => a[0]!)), D = Math.max(...area.map((a) => a[1]!));
  const plates = [...cfg.matchAll(/<plate>([\s\S]*?)<\/plate>/g)].map((m) => [...m[1]!.matchAll(/key="object_id" value="(\d+)"/g)].map((v) => v[1]!));
  const bounds = (id: string): Rect => {
    const v = [...text(`3D/Objects/object_${id}.model`).matchAll(/x="([-0-9.e]+)" y="([-0-9.e]+)" z="([-0-9.e]+)"/g)], r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity, filament: 0, of: '' };
    for (const [, x, y, h] of v) { r.z0 = Math.min(r.z0, Number(h)); r.z1 = Math.max(r.z1, Number(h)); r.x0 = Math.min(r.x0, Number(x)); r.x1 = Math.max(r.x1, Number(x)); r.y0 = Math.min(r.y0, Number(y)); r.y1 = Math.max(r.y1, Number(y)); }
    return r;
  };
  return plates.map((ids, k) => {
    const [ox, oy] = bambuPlateOrigin(k, plates.length, W, D), pieces: Rect[] = [], objects: Rect[] = [];
    for (const id of ids) {
      const body = new RegExp(`<object id="${id}">([\\s\\S]*?)</object>`).exec(cfg)![1]!, [x, y] = at.get(id)!;
      for (const m of body.matchAll(/<part id="(\d+)"[^>]*>\s*<metadata key="name" value="([^"]*)"([\s\S]*?)<\/part>/g)) {
        const b = bounds(m[1]!), r = { ...b, of: id, filament: Number(/key="extruder" value="(\d+)"/.exec(m[3]!)?.[1] ?? 0), x0: b.x0 + x! - ox, x1: b.x1 + x! - ox, y0: b.y0 + y! - oy, y1: b.y1 + y! - oy };
        (m[2] === 'Purge piece' ? pieces : objects).push(r);
      }
    }
    return { pieces, objects };
  });
}
const slice = (file: string): Promise<string[]> => {
  const dir = join(out, `${basename(file, '.3mf')}-sliced`), where = piecesOf(unzipSync(readFileSync(file)));
  // A settings folder of its own, never the one of the installed program.
  mkdirSync(join(dir, 'data'), { recursive: true });
  return new Promise((done) => spawn(exe, ['--datadir', join(dir, 'data'), '--outputdir', dir, '--slice', '0', '--export-3mf', 'sliced.3mf', file], { cwd: dir, stdio: 'ignore' }).on('exit', () => {
    const made = join(dir, 'sliced.3mf'), name = basename(file, '.3mf');
    if (!existsSync(made)) return done([`${name}: NOT SLICED ${existsSync(join(dir, 'result.json')) ? readFileSync(join(dir, 'result.json'), 'utf8').replace(/\s+/g, ' ').slice(0, 260) : ''}`]);
    const z = unzipSync(readFileSync(made)), info = strFromU8(z['Metadata/slice_info.config']!), per = [...info.matchAll(/<plate>([\s\S]*?)<\/plate>/g)].map((m) => m[1]!);
    done(where.map(({ pieces, objects }, k) => {
      const code = z[`Metadata/plate_${k + 1}.gcode`], about = per[k] ?? '';
      if (!code) return `${name} plate ${k + 1}: no G-code`;
      const grams = [...about.matchAll(/used_g="([0-9.]+)"/g)].reduce((n, m) => n + Number(m[1]), 0), hours = Number(/key="prediction" value="([0-9.]+)"/.exec(about)?.[1]) / 3600;
      return `${name} plate ${k + 1}: ${grams.toFixed(1)} g, ${hours.toFixed(1)} h, ${read(strFromU8(code), pieces, objects)}`;
    }));
  }));
};
function read(code: string, pieces: Rect[], objects: Rect[]): string {
  let x = 0, y = 0, z = 0, feature = '', tool = -1, changes = 0, waiting = false, lead = 0, from = '', noPlace = 0, held = 0;
  const first: Record<string, number> = {}, leads: number[] = [], bad: string[] = [];
  let prints = false;
  for (const l of code.split('\n')) {
    if (l.startsWith('; FEATURE:')) { feature = l.slice(10).trim(); prints = !/custom|flush/i.test(feature); continue; }
    // The tower's own purge follows the change without naming the feature again.
    if (l.startsWith('; CP_TOOLCHANGE_WIPE')) { feature = 'Prime tower'; prints = true; continue; }
    // The X2D names the nozzle too: T0 H-1.
    const t = /^T(\d+)(?: H-?\d+)?\s*(;|$)/.exec(l);
    if (t && Number(t[1]) < 16) {
      if (tool >= 0 && Number(t[1]) !== tool) { changes++; waiting = true; lead = 0; from = ''; }
      tool = Number(t[1]);
      prints = false; // Until the next feature it is the change itself.
      continue;
    }
    if (!/^G[123] /.test(l)) continue;
    const X = /X([-0-9.]+)/.exec(l), Y = /Y([-0-9.]+)/.exec(l), Z = /Z([-0-9.]+)/.exec(l), E = /E([-0-9.]+)/.exec(l);
    if (X) x = Number(X[1]);
    if (Y) y = Number(Y[1]);
    if (Z) z = Number(Z[1]);
    if (/^support/i.test(feature) && prints && E && Number(E[1]) > 0 && pieces.some((b) => x > b.x0 - 1 && x < b.x1 + 1 && y > b.y0 - 1 && y < b.y1 + 1)) held += Number(E[1]) * Math.PI * 0.875 ** 2;
    if (!waiting || !prints || !E || !(Number(E[1]) > 0) || !(X || Y)) continue;
    const where = /prime tower/i.test(feature) ? 'prime tower' : pieces.some((b) => x > b.x0 - 1 && x < b.x1 + 1 && y > b.y0 - 1 && y < b.y1 + 1) ? 'purge piece' : /^support/i.test(feature) ? 'support' : 'part';
    if (!from) { from = where; first[where] = (first[where] ?? 0) + 1; if (where === 'part') { const own = objects.find((b) => x > b.x0 - 1 && x < b.x1 + 1 && y > b.y0 - 1 && y < b.y1 + 1)?.of, none = !pieces.some((b) => b.of === own && b.filament === tool + 1 && z > b.z0 + 0.01 && z < b.z1 + 0.05); if (none) noPlace++; if (bad.length < 60) bad.push(`z ${z.toFixed(1)} filament ${tool + 1} ${feature} at ${x.toFixed(0)},${y.toFixed(0)}${none ? ' (no place in the piece)' : ''}`); } }
    if (where === 'part') { leads.push(lead); waiting = false; } else lead += Number(E[1]) * Math.PI * 0.875 ** 2;
  }
  leads.sort((a, b) => a - b);
  return `${changes} changes; first after a change: ${JSON.stringify(first)}; plastic before the part: least ${leads[0]?.toFixed(0) ?? '-'}, median ${leads[leads.length >> 1]?.toFixed(0) ?? '-'} mm3; support at the pieces ${held.toFixed(0)} mm3${bad.length && (first['purge piece'] || pieces.length) ? `; ${noPlace} without a place in the piece; part first at ${bad.join(' | ')}` : ''}`;
}
for (const l of (await Promise.all(files.map(slice))).flat()) console.log(l);
