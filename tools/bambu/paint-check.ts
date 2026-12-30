/**
 * Whether the installed Bambu Studio takes over the support that was painted in the app, and whether our own thin support keeps to it too: small shapes made here, sliced one after
 * another, and the lines that are printed under each painted place are added up from the G-code. Kept in tools/bambu/out/paint. It says nothing about how a print comes out.
 *
 *   node --import tsx tools/bambu/paint-check.ts [--studio "C:/Program Files/Bambu Studio"] [--printer N2S] [--only plain,red] [--look: files that were sliced before]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject } from '@charm-studio/bambu3mf';
import { paintDab } from '@charm-studio/io';
import { asPainted } from '../../apps/web/src/export/partMarks';

const arg = (name: string, or: string): string => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), printerId = arg('--printer', 'N2S'), only = arg('--only', '').split(',').filter(Boolean), out = resolve('tools/bambu/out/paint');
const pla = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = [slotFor(pla, pla.colours[0]!)];
type P = [number, number, number];
/** A post of 10 by 24 mm with a wing on each side, 30 mm long, `up` mm above the plate at the post and `end` at its tip. Its underside is hidden. */
function winged(up: number, end: number): { positions: Float64Array; indices: number[]; hidden: Uint8Array; left: number[]; right: number[] } {
  const ring: [number, number][] = [[-5, 0], [5, 0], [5, up], [35, end], [35, end + 4], [-35, end + 4], [-35, end], [-5, up]], n = ring.length, positions = Float64Array.from([0, 24].flatMap((y) => ring.flatMap(([x, z]) => [x, y, z]))), indices: number[] = [];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; indices.push(i, j, n + j, i, n + j, n + i); }
  // The two ends, as pieces that bulge outwards.
  for (const [a, b, c] of [[0, 1, 2], [0, 2, 7], [2, 3, 4], [7, 5, 6], [7, 2, 4], [7, 4, 5]] as P[]) indices.push(a, c, b, n + a, n + b, n + c);
  // The ring goes round the other way than its outside.
  for (let i = 0; i < 6 * n; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2]!, indices[i + 1]!];
  for (let i = 6 * n; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2]!, indices[i + 1]!];
  const under = (edge: number): number[] => [2 * edge, 2 * edge + 1], left = under(6), right = under(2);
  return { positions, indices, hidden: Uint8Array.from({ length: indices.length / 3 }, (_, t) => Number(left.includes(t) || right.includes(t) || t < 2)), left, right };
}
const flat = winged(20, 20), slope = winged(4, 26), all = (ts: readonly number[], m: string): [number, string][] => ts.map((t) => [t, m]);
const cornersOf = (w: typeof flat, t: number): [P, P, P] => [0, 1, 2].map((k) => Array.from(w.positions.slice(3 * w.indices[3 * t + k]!, 3 * w.indices[3 * t + k]! + 3)) as P) as [P, P, P];
/** A round place of 16 mm in the middle of the right wing. */
const SPOT = { x: 20, y: 12, r: 8 }, spot = (state: 1 | 2): [number, string][] => flat.right.flatMap((t) => { const m = paintDab(undefined, cornersOf(flat, t), [SPOT.x, SPOT.y, 20], SPOT.r, state, 0.6); return m ? [[t, m] as [number, string]] : []; });
interface Case { of: typeof flat; marks: [number, string][]; own?: string; off?: true; seenRight?: true; says: string }
const cases: Record<string, Case> = {
  plain: { of: flat, marks: [], says: 'nothing painted' },
  red: { of: flat, marks: all(flat.left, '8'), says: 'the left wing red' },
  'red-spot': { of: flat, marks: spot(2), says: 'a red spot on the right wing' },
  green: { of: flat, marks: spot(1), off: true, says: 'no support by itself, a green spot on the right wing' },
  slope: { of: slope, marks: [], says: 'wings that rise, nothing painted' },
  'slope-green': { of: slope, marks: all(slope.right, '4'), says: 'wings that rise, the right one green' },
  ribs: { of: flat, marks: [], own: '2', says: 'our thin ribs, nothing painted' },
  'ribs-red': { of: flat, marks: all(flat.left, '8'), own: '2', says: 'our thin ribs, the left wing red' },
  'ribs-spot': { of: flat, marks: spot(2), own: '2', says: 'our thin ribs, a red spot on the right wing' },
  'ribs-green': { of: flat, marks: all(flat.right, '4'), own: '2', seenRight: true, says: 'our thin ribs, the right wing shows and is green' },
};
interface Run { x: number; y: number; z: number; mm: number; support: boolean }
function runsOf(code: string): Run[] {
  const list: Run[] = [];
  let x = 0, y = 0, z = 0, feature = '';
  for (const l of code.split('\n')) {
    if (l.startsWith('; FEATURE:')) feature = l.slice(10).trim(); else if (l.startsWith('; Z_HEIGHT:')) z = Number(l.slice(11));
    if (!/^G[123] /.test(l)) continue;
    const X = / X([-0-9.]+)/.exec(l), Y = / Y([-0-9.]+)/.exec(l), E = / E([-0-9.]+)/.exec(l), ax = x, ay = y;
    if (X) x = Number(X[1]);
    if (Y) y = Number(Y[1]);
    if ((!X && !Y) || !E || Number(E[1]) <= 0 || !feature || /custom|brim|skirt|prime/i.test(feature)) continue;
    // In pieces of at most half a millimetre, each where it lies.
    const mm = Math.hypot(x - ax, y - ay), n = Math.max(1, Math.ceil(mm / 0.5));
    for (let k = 0; k < n; k++) list.push({ x: ax + ((k + 0.5) / n) * (x - ax), y: ay + ((k + 0.5) / n) * (y - ay), z, mm: mm / n, support: /support/i.test(feature) });
  }
  return list;
}

const rows: Record<string, unknown>[] = [];
for (const [name, c] of Object.entries(cases)) {
  if (only.length && !only.includes(name)) continue;
  const dir = join(out, `${name}-${printerId}`), file = join(dir, 'in.3mf'), sliced = join(dir, 'sliced.3mf'), { positions, indices, hidden } = c.of;
  mkdirSync(dir, { recursive: true });
  const part = asPainted({ name, filament: 1, positions, indices, hidden: c.seenRight ? Uint8Array.from(hidden, (h, t) => (c.of.right.includes(t) ? 0 : h)) : hidden, ...(c.own && { own: { own_cradle: c.own } }), ...(c.off && { support: false as const }), ...(c.marks.length && { painted: new Map(c.marks) }) });
  const r = buildFigureProject({ title: name, catalog, presets, printerId, filaments, parts: [part], estimate: true });
  if (!r.ok) throw new Error(`${name}: ${r.issues[0]!.message}`);
  if (!process.argv.includes('--look')) {
    writeFileSync(file, r.bytes);
    spawnSync(exe, ['--outputdir', dir, '--slice', '0', '--export-3mf', 'sliced.3mf', file], { stdio: 'ignore', timeout: 240_000 });
  }
  if (!existsSync(sliced)) { rows.push({ name, failed: true }); continue; }
  const z = unzipSync(new Uint8Array(readFileSync(sliced))), info = strFromU8(z['Metadata/slice_info.config']!), runs = runsOf(strFromU8(z['Metadata/plate_1.gcode']!)), one = (k: string): number => Number(new RegExp(`${k}="([-0-9.]+)"`).exec(info)?.[1] ?? NaN);
  // The wings say where the part lies: its highest layers are 70 by 24 mm.
  const top = runs.reduce((m, q) => Math.max(m, q.z), 0), high = runs.filter((q) => q.z > top - 1), mid = (k: 'x' | 'y'): number => { let a = Infinity, b = -Infinity; for (const q of high) { a = Math.min(a, q[k]); b = Math.max(b, q[k]); } return (a + b) / 2; }, mx = mid('x'), my = mid('y');
  /** Under a wing, in the 4 mm below it: what the slicer made, and what is ours. */
  const under = (on: (x: number, y: number) => boolean): { slicer: number; ours: number } => { const sum = { slicer: 0, ours: 0 }; for (const q of runs) { const x = q.x - mx, y = q.y - my + 12, face = c.of === slope ? 4 + (22 * (Math.abs(x) - 5)) / 30 : 20; if (Math.abs(x) > 7 && q.z < face - 0.15 && q.z > face - 4 && on(x, y)) sum[q.support ? 'slicer' : 'ours'] += q.mm; } return { slicer: Math.round(sum.slicer), ours: Math.round(sum.ours) }; };
  const inSpot = (x: number, y: number, r: number): boolean => Math.hypot(x - SPOT.x, y - SPOT.y) < r, cost = r.estimate ?? null;
  rows.push({ name, says: c.says, left: under((x) => x < 0), right: under((x) => x > 0), spot: under((x, y) => inSpot(x, y, SPOT.r - 2)), besideSpot: under((x, y) => x > 0 && !inSpot(x, y, SPOT.r + 2)), grams: one('used_g'), minutes: Math.round(Number(/key="prediction" value="(\d+)"/.exec(info)?.[1] ?? NaN) / 60), ...(cost && { thought: cost }) });
  console.log(JSON.stringify(rows.at(-1)));
}
writeFileSync(join(out, `result-${printerId}.json`), JSON.stringify(rows, null, 1));
