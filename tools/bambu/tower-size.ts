/**
 * How large Bambu Studio makes its prime tower, by printer, number of colours in a layer and layer height: small blocks of stripes, each of its own filament on every
 * layer. The writer keeps that much room for it (`towerSide` in packages/bambu3mf/src/tower.ts), as a tower beyond the plate is not sliced.
 * Nothing is sent to a printer; the slicer gets a settings folder of its own.
 *
 *   node --import tsx tools/bambu/tower-size.ts [--printers N2S,N6] [--colours 2,4,6,8] [--layers 0.2,0.12,0.08] [--high 6]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, towerSide, type FigurePart } from '@charm-studio/bambu3mf';


const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), out = resolve('tools/bambu/out/tower-size'), high = Number(arg('--high', '6'));

/** A block of so many stripes, each 10 x 16 mm and of its own filament on every layer; without `ink` all of the first one. */
function block(stripes: number, ink: boolean): FigurePart {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [], at = new Map<string, number>(), W = 10 * stripes;
  const point = (v: number[]): number => { const key = v.join(); if (!at.has(key)) { at.set(key, positions.length / 3); positions.push(...v); } return at.get(key)!; };
  const quad = (a: number[], b: number[], c: number[], d: number[], f: number): void => { const [p, q, r, s] = [a, b, c, d].map(point) as [number, number, number, number]; indices.push(p, q, r, p, r, s); paint.push(ink ? f : 0, ink ? f : 0); };
  for (let k = 0; k < stripes; k++) {
    const l = 10 * k, r = l + 10, f = k + 1;
    quad([l, 0, 0], [r, 0, 0], [r, 0, high], [l, 0, high], f); quad([r, 16, 0], [l, 16, 0], [l, 16, high], [r, 16, high], f);
    quad([l, 0, high], [r, 0, high], [r, 16, high], [l, 16, high], f); quad([l, 16, 0], [r, 16, 0], [r, 0, 0], [l, 0, 0], f);
  }
  quad([0, 16, 0], [0, 0, 0], [0, 0, high], [0, 16, high], 1); quad([W, 0, 0], [W, 16, 0], [W, 16, high], [W, 0, high], stripes);
  return { name: 'block', filament: 1, positions, indices, paint: Uint8Array.from(paint) };
}
const basic = catalog.filaments.find((p) => p.name === 'Bambu PLA Basic')!, slots = basic.colours.slice(0, 16).map((c) => slotFor(basic, c));
for (const printerId of arg('--printers', 'N2S,N6').split(',')) for (const colours of arg('--colours', '2,4,6,8').split(',').map(Number)) for (const layer of arg('--layers', '0.2,0.12,0.08').split(',')) {
  const r = buildFigureProject({ title: 'tower', catalog, presets, printerId, filaments: slots, parts: [block(colours, true)], own: { layer_height: layer } }), name = `${printerId}, ${colours} colours, ${layer} mm`;
  if (!r.ok) { console.log(`${name}: ${r.issues.map((i) => i.message).join(' ')}`); continue; }
  const dir = join(out, name.replace(/[ ,]+/g, '-'));
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'data'), { recursive: true });
  writeFileSync(join(dir, 'in.3mf'), r.bytes);
  spawnSync(exe, ['--datadir', join(dir, 'data'), '--outputdir', dir, '--slice', '0', join(dir, 'in.3mf')], { cwd: dir, stdio: 'ignore', windowsHide: true, timeout: 600_000 });
  if (!existsSync(join(dir, 'plate_1.gcode'))) { console.log(`${name}: not sliced`); continue; }
  // Above the first layers, where the brim is.
  let on = false, x = 0, y = 0, z = 0;
  const box = [Infinity, Infinity, -Infinity, -Infinity], foot = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of readFileSync(join(dir, 'plate_1.gcode'), 'utf8').split('\n')) {
    if (l.startsWith('; Z_HEIGHT:')) z = Number(l.slice(11));
    if (l.startsWith('; FEATURE:')) on = l.includes('Prime tower');
    if (!/^G[123] /.test(l)) continue;
    const X = /X([-0-9.]+)/.exec(l), Y = /Y([-0-9.]+)/.exec(l), E = /E([-0-9.]+)/.exec(l);
    if (X) x = Number(X[1]);
    if (Y) y = Number(Y[1]);
    if (!on || !(X || Y) || !(Number(E?.[1]) > 0)) continue;
    for (const b of z > 1 ? [box, foot] : [foot]) { b[0] = Math.min(b[0]!, x); b[1] = Math.min(b[1]!, y); b[2] = Math.max(b[2]!, x); b[3] = Math.max(b[3]!, y); }
  }
  const w = (b: number[]): string => `${(b[2]! - b[0]!).toFixed(1)} x ${(b[3]! - b[1]!).toFixed(1)}`, code = (JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8')) as { return_code: number }).return_code;
  console.log(`${name}: ${w(box)} mm, with its brim ${w(foot)}; room kept ${towerSide(colours, Number(layer)).toFixed(0)}${code ? ` REFUSED ${code}` : ''}`);
}
