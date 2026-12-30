/**
 * A purge piece worth keeping in place of the prime tower, for a whole figure printed layer by layer on a printer with several tools (Bambu Lab H3C). A made-up figure in eight filaments, with
 * loose hands and feet so that its layers have several areas, is sliced with the installed Bambu Studio: with the usual tower, with each shape, and with neither. The G-code is read whole: after
 * EVERY change, where the first plastic goes, and how much of it before the figure is touched. Nothing is sent to a printer. How clean the colors come out needs a print.
 *
 *   node --import tsx tools/bambu/useful-tower.ts [--printer N10] [--only tower,cup] [--again] [--write]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigurePart, type PieceShape } from '@charm-studio/bambu3mf';
import { lathe } from './figures';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), printerId = arg('--printer', 'N10'), only = arg('--only', ''), out = resolve('tools/bambu/out/useful-tower', printerId);
const basic = catalog.filaments.find((p) => p.name === 'Bambu PLA Basic')!, slots = ['Bambu Green', 'Beige', 'Yellow', 'Red', 'Blue', 'Brown', 'Black', 'White'].map((n, i) => slotFor(basic, basic.colours.find((c) => c.name === n) ?? basic.colours[i]!));
/** Several shapes as one part, each moved. */
function join3(name: string, list: readonly [FigurePart, number, number, number][]): FigurePart {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [];
  for (const [p, x, y, z] of list) { const n = positions.length / 3; for (let i = 0; i < p.positions.length; i++) positions.push(p.positions[i]! + [x, y, z][i % 3]!); for (let i = 0; i < p.indices.length; i++) indices.push(p.indices[i]! + n); paint.push(...Array.from(p.paint!, (f) => f || p.filament)); }
  return { name, filament: 1, positions, indices, paint: Uint8Array.from(paint) };
}
const high = Number(arg('--high', '100')), s = high / 100;
const scaled = (rings: [number, number][]): [number, number][] => rings.map(([r, z]) => [r * s, z * s]);
/** A gnome 100 mm high: two feet, a coat with buttons and a belt, two hands that hang free from their sleeves up, a face with eyes, a beard and a striped hat. */
const gnome = join3('Gnome', [
  [lathe('foot', scaled([[8, 0], [9, 4], [6, 12]]), () => 6), -12 * s, 0, 0], [lathe('foot', scaled([[8, 0], [9, 4], [6, 12]]), () => 6), 12 * s, 0, 0],
  [lathe('coat', scaled([[8, 8], [22, 22], [22, 30], [20, 36], [16, 56]]), (z, t) => (z > 29 * s && z < 37 * s ? 7 : t > 0.72 && t < 0.78 ? 3 : 5)), 0, 0, 0],
  [lathe('head', scaled([[15, 55], [17, 62], [15, 72]]), (_, t) => (t > 0.6 && t < 0.9 ? (t > 0.72 && t < 0.78 ? 2 : 8) : 2)), 0, 0, 0],
  [lathe('hat', scaled([[18, 70], [18, 74], [2, 100]]), (z) => (z > 80 * s && z < 86 * s ? 1 : 4)), 0, 0, 0],
]);
interface Case { shape?: PieceShape; own?: Record<string, string> }
const cases: Record<string, Case> = { tower: {}, cup: { shape: 'cup' }, castle: { shape: 'castle' }, planter: { shape: 'planter' }, none: { own: { enable_prime_tower: '0' } } };
for (const [name, c] of Object.entries(cases)) {
  if (only && !only.split(',').includes(name)) continue;
  const parts = [{ ...gnome, support: false as const }], ask = { title: name, catalog, presets, printerId, filaments: slots, parts, estimate: true, ...(c.shape && { inTurn: true, shape: c.shape, keepAlone: true }), ...(c.own && { own: c.own }) };
  const r = buildFigureProject(ask), look = buildFigureProject({ ...ask, layoutOnly: true });
  if (!r.ok || !look.ok) { console.log(`${name}: not written. ${(r.ok ? look.ok ? [] : look.issues : r.issues).map((i) => i.message).join(' ')}`); continue; }
  const b = look.blocks?.[0], est = r.estimate![0]!, box = r.pieces[0], round = (v: number, d = 10): number => Math.round(v * d) / d;
  console.log(`${name}: ${b ? `${b.shape} ${b.size.map((v) => round(v)).join(' x ')} mm, ${round((b.mm3 * 1.24) / 1000)} g, ${b.indices.length / 3} triangles` : 'no piece'}; we say ${round(est.seconds / 60)} min, ${round(est.grams)} g, ${est.changes} changes, thrown away ${round(est.binGrams)} g; file ${round(r.bytes.length / 1e6)} MB`);
  const dir = join(out, name), code = join(dir, 'plate_1.gcode');
  mkdirSync(dir, { recursive: true });
  // For a picture of it.
  writeFileSync(join(out, `${name}.view.json`), JSON.stringify({ hexes: slots.map((f) => f.hex), figure: { positions: gnome.positions, indices: gnome.indices, paint: Array.from(gnome.paint!), by: look.places![0]!.by }, piece: b ? { positions: Array.from(b.positions), indices: Array.from(b.indices), paint: Array.from(b.paint) } : null }));
  if (args.includes('--write')) { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'in.3mf'), r.bytes); continue; }
  if (!args.includes('--again')) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(join(dir, 'data'), { recursive: true });
    writeFileSync(join(dir, 'in.3mf'), r.bytes);
    spawnSync(exe, ['--datadir', join(dir, 'data'), '--outputdir', dir, '--slice', '0', '--export-3mf', 'out.3mf', join(dir, 'in.3mf')], { cwd: dir, stdio: 'ignore', windowsHide: true, timeout: 600_000 });
  }
  if (!existsSync(code)) { console.log(`  NOT SLICED ${existsSync(join(dir, 'result.json')) ? readFileSync(join(dir, 'result.json'), 'utf8').replace(/\s+/g, ' ').slice(0, 300) : ''}`); continue; }
  console.log(`  ${read(readFileSync(code, 'utf8'), box ?? null)}`);
}
/** Every change, from the tool command on: what is printed first, and how much before the figure. */
function read(text: string, box: { x0: number; y0: number; x1: number; y1: number } | null): string {
  let x = 0, y = 0, z = 0, kind = '', tool = -1, layer = 0, open = false, before = 0, own = 0, changes = 0, onlyPiece = 0;
  const first: Record<string, number> = {}, mm3: number[] = [], inPiece: number[] = [], bad: string[] = [], grams = { piece: 0, tower: 0, figure: 0 }, stood = [Infinity, Infinity, -Infinity, -Infinity, 0], seconds = /total estimated time: (.*)/.exec(text)?.[1] ?? '?', weight = /total filament weight \[g\] : (.*)/.exec(text)?.[1]?.split(',').reduce((n, v) => n + Number(v), 0) ?? 0;
  for (const l of text.split('\n')) {
    if (l.startsWith('; FEATURE:')) { kind = l.slice(11).trim(); continue; }
    if (l.startsWith('; CHANGE_LAYER')) { layer++; continue; }
    const t = /^T(\d+)\s*(;|$)/.exec(l);
    if (t && Number(t[1]) < 32) { if (tool >= 0 && Number(t[1]) !== tool) { if (open && before) onlyPiece++; else if (open) bad.push(`layer ${layer}: ${tool} printed nothing`); changes++; open = true; before = own = 0; } tool = Number(t[1]); continue; }
    if (!/^G[123] /.test(l)) continue;
    const X = / X([-0-9.]+)/.exec(l), Y = / Y([-0-9.]+)/.exec(l), Z = / Z([-0-9.]+)/.exec(l), E = / E([-0-9.]+)/.exec(l), wasX = x, wasY = y;
    if (X) x = Number(X[1]);
    if (Y) y = Number(Y[1]);
    if (Z) z = Number(Z[1]);
    if (!E || !(Number(E[1]) > 0) || !(X || Y) || !layer || !kind || /custom|flush/i.test(kind)) continue;
    const inBox = (a: number, b: number): boolean => !!box && a > box.x0 - 1 && a < box.x1 + 1 && b > box.y0 - 1 && b < box.y1 + 1, where = /prime tower/i.test(kind) ? 'tower' : inBox(x, y) && inBox(wasX, wasY) ? 'piece' : 'figure', much = Number(E[1]) * Math.PI * 0.875 ** 2;
    grams[where] += (much * 1.24) / 1000;
    if (where === 'tower') { stood[0] = Math.min(stood[0]!, x); stood[1] = Math.min(stood[1]!, y); stood[2] = Math.max(stood[2]!, x); stood[3] = Math.max(stood[3]!, y); stood[4] = Math.max(stood[4]!, z); }
    if (!open) continue;
    if (!before) first[where] = (first[where] ?? 0) + 1;
    if (where === 'figure') { mm3.push(before); if (box) inPiece.push(own); if (before < 40) bad.push(`layer ${layer} z ${z.toFixed(2)} tool ${tool}: ${before.toFixed(1)} mm3 before ${kind}`); open = false; } else { before += much; if (where === 'piece') own += much; }
  }
  mm3.sort((a, b) => a - b);
  inPiece.sort((a, b) => a - b);
  return `${seconds}, ${weight.toFixed(1)} g (figure ${grams.figure.toFixed(1)}, piece ${grams.piece.toFixed(1)}, tower ${grams.tower.toFixed(1)}); ${changes} changes, first after each: ${JSON.stringify(first)}; mm3 before the figure: least ${mm3[0]?.toFixed(1) ?? '-'}, middle ${mm3[mm3.length >> 1]?.toFixed(1) ?? '-'}${box ? `, of it in the piece: least ${inPiece[0]?.toFixed(1) ?? '-'}, middle ${inPiece[inPiece.length >> 1]?.toFixed(1) ?? '-'}, under the 34 of the usual tower ${inPiece.filter((v) => v < 34.2).length}` : ''}; changes for the piece or tower alone: ${onlyPiece}; under 40 mm3: ${bad.length}${stood[4] ? `; tower ${stood.map((v) => v.toFixed(0)).join(' ')}` : ''}${bad.length ? `\n    ${bad.sort((a, b) => (Number(/: ([\d.]+) mm3/.exec(a)?.[1] ?? 0) - Number(/: ([\d.]+) mm3/.exec(b)?.[1] ?? 0))).slice(0, 6).join('\n    ')}` : ''}`;
}
