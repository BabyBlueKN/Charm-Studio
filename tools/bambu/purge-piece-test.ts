/**
 * What Bambu Studio does with changes of filament when a plate is printed object by object, and whether a purge piece inside each object
 * is printed first after a change. Two blocks, each half one colour and half another, sliced by the installed Bambu Studio:
 * by layer with its prime tower, by object without help, and by object with a purge piece (two blocks, one of each colour) at each side.
 * It reads the G-code only: how clean the colours come out needs a print.
 *
 *   node --import tsx tools/bambu/purge-piece-test.ts [--studio "C:/Program Files/Bambu Studio"] [--printer N2S]
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigurePart } from '@charm-studio/bambu3mf';
import { loadEngine } from '@charm-studio/mesh';

const arg = (name: string, or: string): string => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), printerId = arg('--printer', 'N2S'), out = resolve('tools/bambu/out/purge-piece', printerId);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const { Manifold: M } = await loadEngine(), basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 2).map((c) => slotFor(basic, c));

type Box = { x: number; y: number; w: number; d: number; h?: number };
const TALL = 16, FIGURE: Box = { x: 0, y: 0, w: 20, d: 20 }, SIDES: Record<string, Box> = { front: { x: 0, y: -15, w: 20, d: 10 }, back: { x: 0, y: 25, w: 20, d: 10 }, left: { x: -25, y: 5, w: 20, d: 10 }, right: { x: 25, y: 5, w: 20, d: 10 } };
const by = { print_sequence: 'by object', enable_support: '0' }, PAIR: Box[] = [{ x: 0, y: 0, w: 8, d: 12 }, { x: 14, y: 0, w: 8, d: 12 }], FAR: Box[] = [{ x: 0, y: 0, w: 10, d: 10 }, { x: -14, y: 6, w: 6, d: 6 }, { x: 18, y: 12, w: 6, d: 6 }, { x: 4, y: 16, w: 5, d: 5 }];
const tall = (b: Box, h: number): Box => ({ ...b, h }), back = SIDES.back!;
/** Harder shapes: several islands in a layer, small and shifted pieces, the piece first in the file, and tall figures side by side and behind each other. */
const MORE: { name: string; figure?: Box[]; piece?: Box; first?: boolean; at?: [number, number][]; settings?: Record<string, string> }[] = [
  { name: 'two legs, piece behind', figure: PAIR, piece: { x: 1, y: 17, w: 20, d: 10 } },
  { name: 'four islands, piece behind all', figure: FAR, piece: { x: -5, y: 26, w: 20, d: 10 } },
  { name: 'four islands, piece behind and left', figure: FAR, piece: { x: -34, y: 26, w: 16, d: 8 } },
  { name: 'four islands, piece level with the last', figure: FAR, piece: { x: -40, y: 14, w: 20, d: 7 } },
  { name: 'small piece behind', piece: { x: 7, y: 25, w: 6, d: 6 } },
  { name: 'piece behind far left', piece: { x: -40, y: 25, w: 20, d: 10 } },
  { name: 'piece behind far right', piece: { x: 40, y: 25, w: 20, d: 10 } },
  { name: 'piece in front, first in the file', piece: SIDES.front!, first: true },
  { name: 'piece left, first in the file', piece: SIDES.left!, first: true },
  { name: 'tall 60 mm, side by side', figure: [tall(FIGURE, 60)], piece: tall(back, 60), at: [[60, 120], [180, 120]] },
  { name: 'tall 24 mm, side by side', figure: [tall(FIGURE, 24)], piece: tall(back, 24), at: [[50, 120], [190, 120]] },
  { name: 'four islands, piece 35 mm behind', figure: FAR, piece: { x: -5, y: 56, w: 20, d: 10 } },
  { name: 'skirt of 6 lines, every layer', settings: { ...by, enable_prime_tower: '0', skirt_loops: '6', skirt_height: '500', skirt_distance: '3' } },
  { name: 'flush 1.5 times as much', settings: { ...by, enable_prime_tower: '0', flush_multiplier: ['1.5', '1.5'] as unknown as string } },
  { name: 'solid piece behind', piece: back, settings: { ...by, enable_prime_tower: '0', sparse_infill_density: '100%' } },
  { name: 'tall 60 mm, one behind the other', figure: [tall(FIGURE, 60)], piece: tall(back, 60), at: [[120, 40], [120, 170]] },
];
/** A block whose left half is filament 1 and its right half filament 2. */
const block = ({ x, y, w, d, h }: Box) => {
  const g = M.cube([w, d, h ?? TALL]).refine(10).translate([x, y, 0]).getMesh(), p = [...g.vertProperties], t = [...g.triVerts];
  return { p, t, paint: Array.from({ length: t.length / 3 }, (_, i) => ((p[3 * t[3 * i]!]! + p[3 * t[3 * i + 1]!]! + p[3 * t[3 * i + 2]!]!) / 3 < x + w / 2 ? 1 : 2)) };
};
const part = (name: string, boxes: Box[]): FigurePart => {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [];
  for (const b of boxes) {
    const m = block(b), at = positions.length / 3;
    positions.push(...m.p);
    indices.push(...m.t.map((i) => i + at));
    paint.push(...m.paint);
  }
  return { name, filament: 1, positions, indices, paint };
};
interface Case { name: string; side: string | null; settings: Record<string, string>; figure?: Box[]; piece?: Box; first?: boolean; at?: [number, number][] }
const cases: Case[] = [
  { name: 'by layer, prime tower', side: null, settings: { print_sequence: 'by layer', enable_support: '0', enable_prime_tower: '1' } },
  { name: 'by object, tower asked for', side: null, settings: { ...by, enable_prime_tower: '1' } },
  { name: 'by object, no help', side: null, settings: { ...by, enable_prime_tower: '0' } },
  ...Object.keys(SIDES).map((side): Case => ({ name: `by object, piece ${side}`, side, settings: { ...by, enable_prime_tower: '0' } })),
  ...MORE.map((m): Case => ({ side: null, settings: { ...by, enable_prime_tower: '0' }, ...m })),
];
const run = (c: Case): Promise<string> => {
  const figure = c.figure ?? [FIGURE], piece = c.piece ?? (c.side ? SIDES[c.side]! : null), boxes = piece ? (c.first ? [piece, ...figure] : [...figure, piece]) : figure, r = buildFigureProject({ title: 'Purge piece', catalog, presets, printerId, filaments, parts: (c.at?.length === 1 ? ['Only'] : ['Front', 'Back']).map((n) => part(n, boxes)) });
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
  const z = unzipSync(r.bytes), cfg = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, unknown>;
  z['Metadata/project_settings.config'] = strToU8(JSON.stringify({ ...cfg, ...c.settings }, null, 1));
  // Far enough apart to print one after the other. The parts keep the coordinates their boxes were made in, moved to these places.
  const at = c.at ?? [[120, 40], [120, 170]], origins: [number, number][] = [];
  let n = 0;
  z['3D/3dmodel.model'] = strToU8(strFromU8(z['3D/3dmodel.model']!).replace(/transform="1 0 0 0 1 0 0 0 1 ([-0-9.]+) ([-0-9.]+) ([-0-9.]+)" printable/g, (_, _x, _y, h: string) => {
    const mesh = strFromU8(z[`3D/Objects/object_${2 * n + 1}.model`]!), low = (k: 'x' | 'y'): number => [...mesh.matchAll(new RegExp(` ${k}="([-0-9.]+)"`, 'g'))].reduce((m, v) => Math.min(m, Number(v[1])), Infinity);
    const [px, py] = at[n++]!, bx = Math.min(...boxes.map((b) => b.x)), byy = Math.min(...boxes.map((b) => b.y)), X = px + bx - low('x'), Y = py + byy - low('y');
    origins.push([px, py]);
    return `transform="1 0 0 0 1 0 0 0 1 ${X} ${Y} ${h}" printable`;
  }));
  const dir = join(out, c.name.replace(/[ ,]+/g, '-')), file = join(dir, 'in.3mf');
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, zipSync(z));
  return new Promise((done) => {
    const p = spawn(exe, ['--outputdir', dir, '--slice', '0', '--export-3mf', 'sliced.3mf', file], { cwd: dir, stdio: 'ignore' });
    p.on('exit', () => done(read(c, dir, figure, piece, origins)));
  });
};
function read(c: Case, dir: string, figure: Box[], piece: Box | null, origins: [number, number][]): string {
  const file = join(dir, 'sliced.3mf');
  if (!existsSync(file)) return `${c.name}: NOT SLICED ${existsSync(join(dir, 'result.json')) ? readFileSync(join(dir, 'result.json'), 'utf8').replace(/\s+/g, ' ').slice(0, 400) : ''}`;
  const z = unzipSync(readFileSync(file)), code = strFromU8(z['Metadata/plate_1.gcode']!).split('\n'), info = strFromU8(z['Metadata/slice_info.config']!);
  writeFileSync(join(dir, 'plate.gcode'), code.join('\n'));
  const inside = (b: Box, x: number, y: number): boolean => origins.some(([ox, oy]) => x > ox + b.x - 1 && x < ox + b.x + b.w + 1 && y > oy + b.y - 1 && y < oy + b.y + b.d + 1);
  let x = 0, y = 0, z0 = 0, feature = '', first: string | null = null, tool = -1, changes = 0, layers = 0, lead = 0;
  const starts: Record<string, number> = {}, leads: number[] = [], top: Record<string, number> = {};
  for (const l of code) {
    if (l.startsWith('; FEATURE:')) feature = l.slice(11).trim();
    else if (l.startsWith('; CHANGE_LAYER')) layers++;
    const t = /^T(\d+)\s*(;|$)/.exec(l);
    if (t && Number(t[1]) < 16) {
      if (tool >= 0 && Number(t[1]) !== tool) {
        changes++;
        first = null;
        lead = 0;
      } else first = 'start';
      tool = Number(t[1]);
      continue;
    }
    if (!/^G[123] /.test(l)) continue;
    const X = /X([-0-9.]+)/.exec(l), Y = /Y([-0-9.]+)/.exec(l), Z = /Z([-0-9.]+)/.exec(l), E = /E([-0-9.]+)/.exec(l);
    if (X) x = Number(X[1]);
    if (Y) y = Number(Y[1]);
    if (Z) z0 = Number(Z[1]);
    if (!E || !(Number(E[1]) > 0) || !(X || Y) || !feature) continue;
    const where = /prime tower/i.test(feature) ? 'prime tower' : /^skirt$/i.test(feature) ? 'skirt' : figure.some((b) => inside(b, x, y)) ? 'figure' : piece && inside(piece, x, y) ? 'purge piece' : /wipe|flush|custom/i.test(feature) ? 'machine' : 'elsewhere';
    if (where === 'machine' || where === 'elsewhere') continue;
    top[where] = Math.max(top[where] ?? 0, z0);
    if (first === null) {
      first = where;
      starts[where] = (starts[where] ?? 0) + 1;
    }
    if (first !== 'figure' && first !== 'start') {
      if (where === first) lead += Number(E[1]) * Math.PI * 0.875 ** 2;
      else if (where === 'figure') {
        leads.push(lead);
        first = 'start';
      }
    }
  }
  const g = [...info.matchAll(/used_g="([0-9.]+)"/g)].map((m) => Number(m[1])), min = Number(/key="prediction" value="([0-9.]+)"/.exec(info)?.[1]) / 60;
  leads.sort((a, b) => a - b);
  return `${c.name}: ${g.reduce((a, b) => a + b, 0).toFixed(1)} g, ${min.toFixed(0)} min, ${layers} layers, ${changes} changes; first after a change: ${JSON.stringify(starts)}; mm3 before the figure: least ${leads[0]?.toFixed(1) ?? '-'}, median ${leads[leads.length >> 1]?.toFixed(1) ?? '-'}; heights ${JSON.stringify(top)}${/<warning/.test(info) ? '; warnings ' + [...info.matchAll(/<warning msg="([^"]+)"/g)].map((m) => m[1]).join(', ') : ''}`;
}
/**
 * Random areas in one object with the piece at several places. The slicer joins the two nearest areas again and again, each area counted at one
 * point of its outline, and the one joined last is printed first; of two areas alone it is the one further back.
 */
if (process.argv.includes('--random')) {
  let seed = Number(arg('--seed', '7'));
  const rnd = (a: number, b: number): number => { seed = (seed * 48271) % 2147483647; return a + (b - a) * (seed / 2147483647); };
  const apart = (a: Box, b: Box): number => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.d, b.y - a.y - a.d));
  const corners: ((b: Box) => [number, number])[] = [(b) => [b.x, b.y], (b) => [b.x + b.w, b.y], (b) => [b.x, b.y + b.d], (b) => [b.x + b.w, b.y + b.d]];
  /** The longest step when the nearest two ends are joined until one chain is left. */
  const longest = (p: [number, number][]): number => {
    const pairs = p.flatMap((a, i) => p.slice(i + 1).map((b, j) => ({ i, j: i + 1 + j, d: Math.hypot(a[0] - b[0], a[1] - b[1]) }))).sort((a, b) => a.d - b.d), deg = p.map(() => 0), of = p.map((_, i) => i);
    let most = 0;
    for (const { i, j, d } of pairs) if (deg[i]! < 2 && deg[j]! < 2 && of[i] !== of[j]) {
      const from = of[j]!, to = of[i]!;
      deg[i]!++;
      deg[j]!++;
      most = d;
      of.forEach((g, k) => { if (g === from) of[k] = to; });
    }
    return most;
  };
  const WHERE = ['behind', 'left, further back', 'right, further back', 'left, not further back'] as const, list: { c: Case; where: string; far: boolean; islands: number }[] = [];
  for (let n = 0; n < Number(arg('--random', '40')); n++) {
    const figure: Box[] = [], want = 1 + (n % 6), where = WHERE[Math.floor(n / 6) % 4]!;
    while (figure.length < want) {
      const b = tall({ x: rnd(-22, 14), y: rnd(-18, 12), w: rnd(4, 12), d: rnd(4, 12) }, 1.6);
      if (figure.every((o) => apart(o, b) > 1.5)) figure.push(b);
    }
    const need = Math.max(...corners.map((k) => longest(figure.map(k)))), far = rnd(0, 1) < 0.7, gap = far ? need + 1.5 : 2 + rnd(0, 0.6) * need;
    const end = Math.max(...figure.map((b) => b.y + b.d)), lo = Math.min(...figure.map((b) => b.x)), hi = Math.max(...figure.map((b) => b.x + b.w)), top = end + (where === 'left, not further back' ? -4 : 3);
    const piece = tall({ x: where === 'behind' ? rnd(-20, 4) : where.startsWith('left') ? lo - gap - 16 : hi + gap, y: where === 'behind' ? end + gap : top - 8, w: 16, d: 8 }, 1.6);
    list.push({ c: { name: `random ${n}`, side: null, settings: { ...by, enable_prime_tower: '0' }, figure, piece, at: [[120, 100]] }, where, far, islands: want });
  }
  const got: string[] = [], sum: Record<string, [number, number]> = {};
  await Promise.all([0, 1, 2, 3, 4, 5].map(async (k) => { for (let i = k; i < list.length; i += 6) got[i] = await run(list[i]!.c); }));
  got.forEach((g, i) => {
    const m = /first after a change: (\{[^}]*\})/.exec(g), l = list[i]!, first = !!m && !(JSON.parse(m[1]!) as Record<string, number>).figure;
    const key = m ? `${l.where}; ${l.islands === 1 ? 'one area' : 'several areas'}; ${l.far ? 'further than the longest step' : 'nearer'}` : 'not sliced';
    (sum[key] ??= [0, 0])[first ? 0 : 1]++;
    if (l.far && !first && l.where !== 'left, not further back') console.log(`rule fails at ${i}: ${l.where}, ${l.islands} areas, ${m?.[1]}`);
  });
  console.log('[piece first on every layer, not first]');
  for (const k of Object.keys(sum).sort()) console.log(`${k}: ${JSON.stringify(sum[k])}`);
  process.exit(0);
}
// A few at a time.
const lines: string[] = [];
await Promise.all([0, 1, 2, 3].map(async (k) => { for (let i = k; i < cases.length; i += 4) lines[i] = await run(cases[i]!); }));
for (const line of lines) console.log(line);
