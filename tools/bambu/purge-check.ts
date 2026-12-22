/**
 * Slices projects with the installed Bambu Studio and reads from the G-code what is printed first after every change of filament: the purge
 * piece, the prime tower, support or the part itself. Without files it makes a figure of plain shapes in three colours and saves it both ways.
 * It reads the G-code only: how clean the colours come out needs a print.
 *
 *   node --import tsx tools/bambu/purge-check.ts [file.3mf ...] [--printer N2S] [--studio "C:/Program Files/Bambu Studio"]
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import type { Manifold } from 'manifold-3d';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { bambuPlateOrigin, buildFigureProject, type FigurePart } from '@charm-studio/bambu3mf';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadEngine } from '@charm-studio/mesh';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), printerId = arg('--printer', 'N2S'), out = resolve('tools/bambu/out/purge-check');
let files = args.filter((a, i) => a.endsWith('.3mf') && !args[i - 1]?.startsWith('--')).map((f) => resolve(f));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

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
  const parts = [figure(1), figure(0.6), figure(0.35)];
  const rules = splitterDefaults.purge as { spreadLayers: number }, ways = args.includes('--spread') ? ['spread--99', 'spread-0', 'spread-1', 'spread-2', 'spread-3', 'spread-5'] : ['turns', 'turns-small', 'layers', 'alone-1', 'alone-2', 'alone-3'];
  files = ways.map((how) => {
    // Without a spread no area is found, so no part gets a piece.
    if (how.startsWith('spread')) rules.spreadLayers = Number(how.slice(7));
    const r = buildFigureProject({ title: how, catalog, presets, printerId, filaments, parts: how.startsWith('alone') ? [parts[Number(how.at(-1)) - 1]!] : parts, inTurn: /^(turns|spread)/.test(how), ...(how === 'turns-small' && { purgeMm3: splitterDefaults.purge.sizes.small }) });
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    const f = join(out, `${how}.3mf`);
    writeFileSync(f, r.bytes);
    console.log(how, JSON.stringify({ plates: r.plates, turns: r.turns, on: r.summary.plates }));
    return f;
  });
}

type Rect = { x0: number; y0: number; x1: number; y1: number };
/** The purge pieces of every plate, in the coordinates of its G-code. */
function piecesOf(z: Record<string, Uint8Array>): { pieces: Rect[]; objects: Rect[] }[] {
  const text = (n: string): string => strFromU8(z[n]!), cfg = text('Metadata/model_settings.config'), model = text('3D/3dmodel.model'), at = new Map([...model.matchAll(/<item objectid="(\d+)"[^>]*transform="[^"]*? ([-0-9.e]+) ([-0-9.e]+) [-0-9.e]+"/g)].map((m) => [m[1]!, [Number(m[2]), Number(m[3])]]));
  const area = (JSON.parse(text('Metadata/project_settings.config')) as { printable_area: string[] }).printable_area.map((s) => s.trim().split('x').map(Number)), W = Math.max(...area.map((a) => a[0]!)), D = Math.max(...area.map((a) => a[1]!));
  const plates = [...cfg.matchAll(/<plate>([\s\S]*?)<\/plate>/g)].map((m) => [...m[1]!.matchAll(/key="object_id" value="(\d+)"/g)].map((v) => v[1]!));
  const bounds = (id: string): Rect => {
    const v = [...text(`3D/Objects/object_${id}.model`).matchAll(/x="([-0-9.e]+)" y="([-0-9.e]+)" z=/g)], r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const [, x, y] of v) { r.x0 = Math.min(r.x0, Number(x)); r.x1 = Math.max(r.x1, Number(x)); r.y0 = Math.min(r.y0, Number(y)); r.y1 = Math.max(r.y1, Number(y)); }
    return r;
  };
  return plates.map((ids, k) => {
    const [ox, oy] = bambuPlateOrigin(k, plates.length, W, D), pieces: Rect[] = [], objects: Rect[] = [];
    for (const id of ids) {
      const body = new RegExp(`<object id="${id}">([\\s\\S]*?)</object>`).exec(cfg)![1]!, [x, y] = at.get(id)!;
      for (const m of body.matchAll(/<part id="(\d+)"[^>]*>\s*<metadata key="name" value="([^"]*)"/g)) {
        const b = bounds(m[1]!), r = { x0: b.x0 + x! - ox, x1: b.x1 + x! - ox, y0: b.y0 + y! - oy, y1: b.y1 + y! - oy };
        (m[2] === 'Purge piece' ? pieces : objects).push(r);
      }
    }
    return { pieces, objects };
  });
}
const slice = (file: string): Promise<string[]> => {
  const dir = join(out, `${basename(file, '.3mf')}-sliced`), where = piecesOf(unzipSync(readFileSync(file)));
  mkdirSync(dir, { recursive: true });
  return new Promise((done) => spawn(exe, ['--outputdir', dir, '--slice', '0', '--export-3mf', 'sliced.3mf', file], { cwd: dir, stdio: 'ignore' }).on('exit', () => {
    const made = join(dir, 'sliced.3mf'), name = basename(file, '.3mf');
    if (!existsSync(made)) return done([`${name}: NOT SLICED ${existsSync(join(dir, 'result.json')) ? readFileSync(join(dir, 'result.json'), 'utf8').replace(/\s+/g, ' ').slice(0, 260) : ''}`]);
    const z = unzipSync(readFileSync(made)), info = strFromU8(z['Metadata/slice_info.config']!), per = [...info.matchAll(/<plate>([\s\S]*?)<\/plate>/g)].map((m) => m[1]!);
    done(where.map(({ pieces }, k) => {
      const code = z[`Metadata/plate_${k + 1}.gcode`], about = per[k] ?? '';
      if (!code) return `${name} plate ${k + 1}: no G-code`;
      const grams = [...about.matchAll(/used_g="([0-9.]+)"/g)].reduce((n, m) => n + Number(m[1]), 0), hours = Number(/key="prediction" value="([0-9.]+)"/.exec(about)?.[1]) / 3600;
      return `${name} plate ${k + 1}: ${grams.toFixed(1)} g, ${hours.toFixed(1)} h, ${read(strFromU8(code), pieces)}`;
    }));
  }));
};
function read(code: string, pieces: Rect[]): string {
  let x = 0, y = 0, z = 0, feature = '', tool = -1, changes = 0, waiting = false, lead = 0, from = '';
  const first: Record<string, number> = {}, leads: number[] = [], bad: string[] = [];
  let prints = false;
  for (const l of code.split('\n')) {
    if (l.startsWith('; FEATURE:')) { feature = l.slice(10).trim(); prints = !/custom|flush/i.test(feature); continue; }
    const t = /^T(\d+)\s*(;|$)/.exec(l);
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
    if (!waiting || !prints || !E || !(Number(E[1]) > 0) || !(X || Y)) continue;
    const where = /prime tower/i.test(feature) ? 'prime tower' : pieces.some((b) => x > b.x0 - 1 && x < b.x1 + 1 && y > b.y0 - 1 && y < b.y1 + 1) ? 'purge piece' : /^support/i.test(feature) ? 'support' : 'part';
    if (!from) { from = where; first[where] = (first[where] ?? 0) + 1; if (where === 'part' && bad.length < 6) bad.push(`z ${z.toFixed(1)} ${feature} at ${x.toFixed(0)},${y.toFixed(0)}`); }
    if (where === 'part') { leads.push(lead); waiting = false; } else lead += Number(E[1]) * Math.PI * 0.875 ** 2;
  }
  leads.sort((a, b) => a - b);
  return `${changes} changes; first after a change: ${JSON.stringify(first)}; plastic before the part: least ${leads[0]?.toFixed(0) ?? '-'}, median ${leads[leads.length >> 1]?.toFixed(0) ?? '-'} mm3${bad.length && (first['purge piece'] || pieces.length) ? `; part first at ${bad.join(' | ')}` : ''}`;
}
for (const l of (await Promise.all(files.map(slice))).flat()) console.log(l);
