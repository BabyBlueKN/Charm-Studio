/**
 * Slices the fit test piece (W-70b) with the installed Bambu Studio, as the app saves it, and measures in the G-code what is left of every gap and of
 * the numbers: the distance between the outsides of the lines on both sides of a hole, against the same of the plug. That is what the printer is told
 * to do; what comes out is only known from a print. `--keep` leaves the G-code, `--again` measures it without slicing. Nothing is sent to a printer; the slicer gets a settings folder of its own.
 *
 *   node --import tsx tools/bambu/fit-check.ts [--printers N2S,N6] [--nozzle 0.4] [--filament "Bambu PLA Tough+"] [--profile balanced] [--save folder]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { plateGeometry, printerById, slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigurePart } from '@charm-studio/bambu3mf';
import { LINE_KINDS } from '@charm-studio/bambu3mf/layers';
import { splitterDefaults as D } from '@charm-studio/defaults';
import type { StrategyKind } from '@charm-studio/document';
import { FIT_KINDS, fitPiece, gapMark, loadEngine, type TriMesh } from '@charm-studio/mesh';
import { readGcode } from './figures';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = 'C:/Program Files/Bambu Studio/bambu-studio.exe', out = resolve('tools/bambu/out/fit-check'), nozzleMm = Number(arg('--nozzle', '0.4')), strategy = arg('--profile', 'balanced') as StrategyKind, F = D.fitTest;
const product = catalog.filaments.find((f) => f.name === arg('--filament', 'Bambu PLA Tough+')) ?? (() => { throw new Error('No such filament.'); })();
const WALLS = new Set((['outer-wall', 'overhang'] as const).map((k) => LINE_KINDS.indexOf(k)));
const piece = fitPiece(await loadEngine(), D.pegs.testGapsMm, D.pegs, F);
const part = (name: string, m: TriMesh): FigurePart => ({ name, filament: 1, positions: m.positions, indices: m.indices, support: false });
const parts = [part('Holes', piece.block), ...FIT_KINDS.map((k) => part(k, piece.plugs[k]))];

for (const printerId of arg('--printers', 'N2S').split(',')) {
  const job = { title: 'Fit test', catalog, presets, printerId, filaments: [slotFor(product, product.colours[0]!)], nozzleMm, strategy }, made = buildFigureProject({ ...job, parts }), look = buildFigureProject({ ...job, parts, layoutOnly: true });
  if (!made.ok || !look.ok) { console.log(printerId, made.issues); continue; }
  const dir = join(out, printerId), code = join(dir, 'plate_1.gcode');
  if (!args.includes('--again')) rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'data'), { recursive: true });
  writeFileSync(join(dir, 'in.3mf'), made.bytes);
  if (args.includes('--save')) writeFileSync(join(resolve(arg('--save', '.')), `Fit test ${printerId}.3mf`), made.bytes);
  if (!existsSync(code)) spawnSync(exe, ['--datadir', join(dir, 'data'), '--outputdir', dir, '--slice', '0', join(dir, 'in.3mf')], { cwd: dir, stdio: 'ignore', windowsHide: true, timeout: 900_000 });
  if (!existsSync(code)) { console.log(printerId, 'not sliced', existsSync(join(dir, 'result.json')) ? readFileSync(join(dir, 'result.json'), 'utf8').slice(0, 600) : ''); continue; }
  const g = readGcode(code), half = plateGeometry(printerById(catalog, printerId)!, { width: 256, depth: 256, height: 256 }, 0), at = look.places!.map((q) => ({ by: [q.by[0] + half.widthMm / 2, q.by[1] + half.depthMm / 2] as const }));
  /** Lines of outside walls near a level: x0, y0, x1, y1, width. */
  const walls = (z: number): number[][] => { const l = g.layers.find((q) => q.z >= z - 1e-6)!, list: number[][] = []; for (let i = l.from; i < l.to; i++) if (WALLS.has(g.kind[i]!)) list.push([...g.xy.subarray(4 * i, 4 * i + 4), g.width[i]! / 1000]); return list; };
  let warned = '';
  try { warned = String((JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8')) as { sliced_plates?: { warning_message?: string }[] }).sliced_plates?.[0]?.warning_message ?? ''); } catch { /* no result file */ }
  console.log(`\n${printerId}, ${nozzleMm} mm, ${product.name}, ${strategy}: ${Math.round(g.seconds / 60)} min, ${g.slicerGrams.toFixed(1)} g, ${g.layers.length} layers, first ${g.layers[0]!.heightMm} mm. Warned: ${warned || 'nothing'}`);
  /** From (x, y) along an axis both ways to the nearest line: to its near side (a hole), or to the far side of the furthest one (a plug). */
  const across = (list: number[][], x: number, y: number, axis: 0 | 1, hole: boolean, reach: number): number => [-1, 1].reduce((sum, s) => {
    const hits = list.flatMap(([x0, y0, x1, y1, w]) => { const p = axis ? [y0!, x0!, y1!, x1!] : [x0!, y0!, x1!, y1!], c = axis ? y : x, o = axis ? x : y; if ((p[1]! - o) * (p[3]! - o) > 0 || p[1] === p[3]) return []; const v = s * (p[0]! + ((p[2]! - p[0]!) * (o - p[1]!)) / (p[3]! - p[1]!) - c), lean = Math.hypot(p[2]! - p[0]!, p[3]! - p[1]!) / Math.abs(p[3]! - p[1]!); return v > 0 && v < reach ? [v + ((hole ? -1 : 1) * w! * lean) / 2] : []; });
    return sum + (hits.length ? (hole ? Math.min(...hits) : Math.max(...hits)) : NaN);
  }, 0);
  const first = g.layers[0]!.z, holes = walls(first), F2 = F.foot.wideMm / 2;
  for (const [i, kind] of FIT_KINDS.entries()) {
    const long = kind === 'taper' ? D.pegs.taper.heightMm : F[kind].lengthMm, foot = at[i + 1]!.by;
    const row = [first, 1, long / 2, long - 1.2].map((z) => {
      const plug = walls(F.foot.highMm + z), list = z === first ? holes : walls(z), mine = [0, 1].map((a) => across(plug, foot[0] + F2, foot[1] + F2, a as 0 | 1, false, 5));
      return `z ${z.toFixed(1)}: plug ${mine.map((v) => v.toFixed(2)).join(' x ')}, gaps ${piece.holes.filter((h) => h.kind === kind).map((h) => [0, 1].map((a) => ((across(list, h.at[0] + at[0]!.by[0], h.at[1] + at[0]!.by[1], a as 0 | 1, true, 6) - mine[a]!) / 2).toFixed(2)).join('/')).join('  ')}`;
    });
    console.log(` ${kind} (drawn ${piece.holes.filter((h) => h.kind === kind).map((h) => gapMark(h.gapMm)).join(' ')})\n   ${row.join('\n   ')}`);
  }
  // The numbers in the first layer: how wide the lines of a 0 stay open, and what is left of its middle.
  const { wideMm, lineMm, apartMm } = F.digit, all = lineMm + 2 * wideMm + 2 * apartMm;
  for (const z of [first, 0.5]) {
    const list = walls(z), y = F.numbersMm / 2 + at[0]!.by[1] + 1.2, x = 55 + at[0]!.by[0] + all / 2 - wideMm;
    console.log(` numbers at z ${z.toFixed(2)}: line of the 0 in .30 open ${across(list, x + lineMm / 2, y, 0, true, 1.5).toFixed(2)} (left), ${across(list, x + wideMm - lineMm / 2, y, 0, true, 1.5).toFixed(2)} (right) of ${lineMm}; its middle ${across(list, x + wideMm / 2, y, 0, false, 0.8).toFixed(2)} of ${(wideMm - 2 * lineMm).toFixed(1)}; the point ${across(list, 55 + at[0]!.by[0] - all / 2 + lineMm / 2, F.numbersMm / 2 + at[0]!.by[1] + F.digit.tallMm / 2 - lineMm / 2, 0, true, 1.5).toFixed(2)} of ${lineMm}`);
  }
  if (!args.includes('--keep')) rmSync(dir, { recursive: true, force: true });
}
