/**
 * How each part prints (W-83 c), read from the G-code that the installed Bambu Studio writes: layers that follow the shape, filling that is denser where a part is weak, and the
 * order of the objects on a plate, each by itself and all of it on one plate, and what two parts with different layers take. Takes a plain turned shape of its own: a foot with a flat top, a thin neck, a ball and a peg. Nothing is sent to a printer; the slicer gets a
 * settings folder of its own.
 *
 *   node --import tsx tools/bambu/how-parts-check.ts [--only layers,filling,order,together,pairs,care,limits] [--out folder] [--keep]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigureInput, type FigurePart } from '@charm-studio/bambu3mf';
import { LINE_KINDS, type SlicedPlate } from '@charm-studio/bambu3mf/layers';
import { loadEngine, rulePiece, sampleLabel } from '@charm-studio/mesh';
import { ruleParts } from '../../apps/web/src/print/ruleParts';
import { readGcode } from './figures';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), out = resolve(arg('--out', 'tools/bambu/out/how-parts')), only = arg('--only', 'layers,filling,order,together,pairs,care,limits').split(',');

/** Turned about the vertical: radius and height by turns, from the foot up. */
function turned(rows: readonly (readonly [number, number])[], n = 64): { positions: number[]; indices: number[] } {
  const positions = rows.flatMap(([r, z]) => Array.from({ length: n }, (_, j) => [r * Math.cos((2 * Math.PI * j) / n), r * Math.sin((2 * Math.PI * j) / n), z]).flat()), indices: number[] = [], low = positions.length / 3, top = (rows.length - 1) * n;
  positions.push(0, 0, rows[0]![1], 0, 0, rows.at(-1)![1]);
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n); indices.push(a, b, b + n, a, b + n, a + n); }
  for (let j = 0; j < n; j++) { const k = (j + 1) % n; indices.push(low, k, j, low + 1, top + j, top + k); }
  return { positions, indices };
}
/** Foot 40 mm wide and 15 high, neck 8 mm wide, a ball of 28 mm, a peg of 5 mm: 62 mm high. */
const lamp = (): ReturnType<typeof turned> => turned([[20, 0], [20, 15], [4, 15], [4, 30], ...Array.from({ length: 25 }, (_, i): [number, number] => { const a = -1.28 + (i * 2.67) / 24; return [14 * Math.cos(a), 43.4 + 14 * Math.sin(a)]; }).map(([r, z]): [number, number] => [Math.max(2.5, r), z]), [2.5, 63]]);
const pillar = (r: number, h: number): ReturnType<typeof turned> => turned([[r, 0], [r, h]]);

const basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 3).map((c) => slotFor(basic, c));
type Print = Pick<FigureInput, 'own' | 'inTurn' | 'byColour' | 'printerId'> & { parts: FigurePart[] };
function slice(name: string, { parts, printerId, ...way }: Print): { /** Of the first plate, as it is. */ code: string; plates: SlicedPlate[]; said: string; about: string; lists: number[][] } {
  const r = buildFigureProject({ title: 'check', catalog, presets, printerId, filaments, parts, estimate: true, ...way });
  if (!r.ok) return { code: '', plates: [], said: `not made: ${r.issues.map((i) => i.message).join(' ')}`, about: '', lists: [] };
  const dir = join(out, name.replace(/\W+/g, '-'));
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'data'), { recursive: true });
  writeFileSync(join(dir, 'in.3mf'), r.bytes);
  spawnSync(exe, ['--datadir', join(dir, 'data'), '--outputdir', dir, '--slice', '0', '--export-3mf', 'sliced.3mf', join(dir, 'in.3mf')], { cwd: dir, stdio: 'ignore', windowsHide: true, timeout: 600_000 });
  const plates: SlicedPlate[] = [], result = existsSync(join(dir, 'result.json')) ? (JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8')) as { return_code: number; error_string: string; sliced_plates?: { warning_message?: string }[] }) : null;
  for (let k = 1; existsSync(join(dir, `plate_${k}.gcode`)); k++) plates.push(readGcode(join(dir, `plate_${k}.gcode`)));
  const code = existsSync(join(dir, 'plate_1.gcode')) ? readFileSync(join(dir, 'plate_1.gcode'), 'utf8') : '';
  if (!args.includes('--keep')) rmSync(dir, { recursive: true, force: true });
  const sum = (of: (e: NonNullable<typeof r.estimate>[number]) => number): number => r.estimate!.reduce((n, e) => n + of(e), 0);
  const lists = strFromU8(unzipSync(r.bytes)['Metadata/layer_heights_profile.txt'] ?? new Uint8Array()).split('\n').filter(Boolean).map((l) => l.split('|')[1]!.split(';').map(Number));
  return { code, plates, lists, said: `code ${result?.return_code ?? '?'} ${result?.error_string ?? ''} ${(result?.sliced_plates ?? []).map((p) => p.warning_message ?? '').join(' ')}`.trim(), about: `${(sum((e) => e.seconds) / 60).toFixed(0)} min, ${sum((e) => e.grams).toFixed(1)} g` };
}
const facts = (plates: readonly SlicedPlate[]): string => `${plates.reduce((n, p) => n + p.seconds / 60, 0).toFixed(0)} min, ${plates.reduce((n, p) => n + p.slicerGrams, 0).toFixed(1)} g`;
/** Thinnest and thickest layer between two heights. */
const thick = (p: SlicedPlate, from: number, to: number): string => { const h = p.layers.map((l, i) => ({ z: l.z, h: l.z - (p.layers[i - 1]?.z ?? 0) })).filter((l) => l.z > from && l.z < to && l.h > 0).map((l) => l.h); return h.length ? `${Math.min(...h).toFixed(2)} to ${Math.max(...h).toFixed(2)}` : 'none'; };
const FILL = LINE_KINDS.indexOf('filling');
/** Filling between two heights, mm of line for each mm of height. */
const filled = (p: SlicedPlate, from: number, to: number): number => { let mm = 0; for (const l of p.layers) if (l.z > from && l.z <= to) for (let i = l.from; i < l.to; i++) if (p.kind[i] === FILL) mm += Math.hypot(p.xy[4 * i + 2]! - p.xy[4 * i]!, p.xy[4 * i + 3]! - p.xy[4 * i + 1]!); return mm / (to - from); };

/** Lines of a kind between two heights, from the G-code: mm for each mm of height, and how fast most of them go. `inside`: only there on the plate; of a curve, its middle. */
const lines = (code: string, kind: string, from: number, to: number, inside?: (x: number, y: number) => boolean): string => {
  let z = 0, now = '', f = 0, x = 0, y = 0, mm = 0;
  const at = new Map<number, number>();
  for (const line of code.split('\n')) {
    if (line.startsWith('; Z_HEIGHT:')) z = Number(line.slice(11));
    else if (line.startsWith('; FEATURE:')) now = line.slice(10).trim();
    else if (/^G[0123] /.test(line)) {
      const n = (k: string): number | undefined => { const m = new RegExp(` ${k}(-?[\\d.]+)`).exec(line); return m ? Number(m[1]) : undefined; }, tx = n('X') ?? x, ty = n('Y') ?? y, i = n('I') ?? 0, j = n('J') ?? 0, bent = /^G[23]/.test(line);
      f = n('F') ?? f;
      if (now === kind && (n('E') ?? 0) > 0 && z > from && z <= to && (!inside || (bent ? inside(x + i, y + j) : inside(tx, ty)))) {
        const turn = (Math.atan2(ty - y - j, tx - x - i) - Math.atan2(-j, -i)) * (line.startsWith('G3') ? 1 : -1), d = bent ? Math.hypot(i, j) * (turn > 1e-9 ? turn : turn + 2 * Math.PI) : Math.hypot(tx - x, ty - y), v = Math.round(f / 60);
        mm += d; at.set(v, (at.get(v) ?? 0) + d);
      }
      x = tx; y = ty;
    }
  }
  return `${(mm / (to - from)).toFixed(0)} mm at ${[...at].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '?'} mm/s`;
};

const one = (own?: FigurePart['own']): FigurePart => ({ name: 'Lamp', filament: 1, support: false, ...lamp(), ...(own && { own }) });
if (only.includes('layers')) {
  console.log('Layers that follow the shape, thickness on the straight neck (17 to 29 mm) and on top of the ball (53 to 57 mm):');
  for (const [name, own] of [['even', undefined], ['finest', { follow_layers: '1', follow_fine: '0' }], ['by itself', { follow_layers: '1' }], ['fastest', { follow_layers: '1', follow_fine: '100' }]] as const) {
    const { plates, said, about } = slice(`layers ${name}`, { printerId: 'N2S', parts: [one(own)] });
    console.log(`  ${name}: ${plates.length ? `${facts(plates)} (estimate ${about}), ${plates[0]!.layers.length} layers, neck ${thick(plates[0]!, 17, 29)} mm, ball ${thick(plates[0]!, 53, 57)} mm` : 'no layers'}; ${said}`);
  }
  const two = slice('layers one color', { printerId: 'N2S', byColour: true, parts: [one({ follow_layers: '1' }), { name: 'Pillar', filament: 1, support: false, ...pillar(8, 40) }, { name: 'Other', filament: 2, support: false, ...pillar(8, 20) }] });
  console.log(`  one part of a color follows, the other two do not: ${facts(two.plates)} (estimate ${two.about}), neck ${two.plates[0] ? thick(two.plates[0], 21, 29) : '?'} mm; ${two.said}`);
}
if (only.includes('layers')) {
  // The lower part ends at 10 mm; above it the taller one has what it wants by itself.
  const small = (own?: FigurePart['own']): FigurePart => ({ name: 'Low', filament: 1, support: false, ...turned([[8, 0], [8, 5], [2, 10]]), ...(own && { own }) }), tall = (own?: FigurePart['own']): FigurePart => ({ name: 'Tall', filament: 1, support: false, ...pillar(8, 30), ...(own && { own }) });
  for (const [name, parts] of [['low even, tall fastest', [small(), tall({ follow_layers: '1', follow_fine: '100' })]], ['low finest, tall even', [small({ follow_layers: '1', follow_fine: '0' }), tall()]]] as const) for (const [turn, list] of [['low first', parts], ['tall first', [...parts].reverse()]] as const) {
    const { plates, said } = slice(`layers ${name} ${turn}`, { printerId: 'N2S', byColour: true, parts: [...list] });
    console.log(`  one color, ${name}, ${turn}: ${plates[0] ? `beside the low one ${thick(plates[0], 5, 9.5)} mm, above it ${thick(plates[0], 10.8, 29)} mm` : 'no layers'}; ${said}`);
  }
}
if (only.includes('filling')) {
  console.log('Filling, mm of line for each mm of height: in the foot low down (2 to 9 mm) and under its flat top (11 to 13.5 mm), in the neck (18 to 28 mm), in the ball (38 to 48 mm):');
  const say = (name: string, p: Print): void => { const { plates, said, about } = slice(`filling ${name}`, p), f = (a: number, b: number): string => plates.reduce((n, l) => n + filled(l, a, b), 0).toFixed(0); console.log(`  ${name}: ${plates.length ? `${facts(plates)} (estimate ${about}); foot ${f(2, 9)}, under its top ${f(11, 13.5)}, neck ${f(18, 28)}, ball ${f(38, 48)}` : 'no layers'}; ${said}`); };
  for (const [name, own] of [['even', undefined], ['light', { fill_places: 'light' }], ['normal', { fill_places: 'normal' }], ['strong', { fill_places: 'strong' }], ['a place from 40 to 46 mm', { fill_range: '40-46:80%' }], ['a place of 100 %', { fill_range: '40-46:100%' }]] as const) say(name, { printerId: 'N2S', parts: [one(own)] });
  const small: FigurePart = { name: 'Pillar', filament: 1, support: false, ...pillar(12, 14) };
  say('alone, even, with a pillar of its color', { printerId: 'N2S', byColour: true, parts: [one(), small] });
  say('strong, with an even pillar of its color', { printerId: 'N2S', byColour: true, parts: [one({ fill_places: 'strong' }), small] });
  say('a strong pillar, with an even lamp', { printerId: 'N2S', byColour: true, parts: [one(), { ...small, own: { fill_places: 'strong' } }] });
}
if (only.includes('care')) {
  console.log('Weak places with care: walls low in the foot (2 to 13 mm), in the neck (17 to 28 mm), high in the ball (50 to 54 mm) and in the peg (59 to 61 mm):');
  const say = (name: string, p: Print): void => {
    const { code, plates, said, about } = slice(`care ${name}`, p), first = plates[0]?.layers[0], at = first && [0, 1].map((k) => { const v = Array.from(plates[0]!.xy.subarray(4 * first.from, 4 * first.to)).filter((_, i) => i % 2 === k); return [Math.min(...v), Math.max(...v)] as const; });
    console.log(`  ${name}: ${plates.length ? `${facts(plates)} (estimate ${about})` : 'no layers'}; ${said}`);
    if (!at) return;
    // Two parts stand apart in x or in y: each half of the plate for itself.
    const k = at[0]![1] - at[0]![0] > at[1]![1] - at[1]![0] ? 0 : 1, middle = (at[k]![0] + at[k]![1]) / 2, sides = p.parts.length > 1 ? [false, true].map((far) => (x: number, y: number) => ((k ? y : x) > middle) === far) : [undefined];
    for (const inside of sides) console.log(`    ${([[2, 13], [17, 28], [50, 54], [59, 61]] as const).map(([a, b]) => ['Outer wall', 'Inner wall'].map((kind) => `${kind.toLowerCase()} ${lines(code, kind, a, b, inside)}`).join(', ')).join('; ')}`);
  };
  say('as the rest', { printerId: 'N2S', parts: [one()] });
  say('with care', { printerId: 'N2S', parts: [one({ care_places: '1' })] });
  say('with care, on two nozzles', { printerId: 'N6', parts: [one({ care_places: '1' })] });
  say('with care, with an even pillar of its color', { printerId: 'N2S', byColour: true, parts: [one({ care_places: '1' }), { name: 'Pillar', filament: 1, support: false, ...pillar(12, 60) }] });
  say('with care, on two nozzles, with an even pillar of its color', { printerId: 'N6', byColour: true, parts: [one({ care_places: '1' }), { name: 'Pillar', filament: 1, support: false, ...pillar(12, 60) }] });
  say('with care and strong filling', { printerId: 'N2S', parts: [one({ care_places: '1', fill_places: 'strong' })] });
}
if (only.includes('limits')) {
  // The samples of the test of the limits, as the app saves them: whether the tips come last, what each touches the plate with, whether its writing is there, the lines through its thin place, and how fast the slim posts go high up.
  const engine = await loadEngine(), piece = rulePiece(engine);
  for (const [printerId, middle] of [['N2S', 128], ['N6', 128]] as const) {
    const { code, plates, said, about } = slice(`limits ${printerId}`, { printerId, ...ruleParts(piece) }), p = plates[0];
    console.log(`The test of the limits, ${printerId}: ${plates.length ? `${facts(plates)} (estimate ${about}), ${plates.length} plate` : 'no layers'}; ${said}`);
    if (!p) continue;
    const back = middle + piece.rack.at[1] + 40, BRIM = LINE_KINDS.indexOf('brim'), HELD = [LINE_KINDS.indexOf('support'), LINE_KINDS.indexOf('support-top')];
    const spans = p.layers.map((l) => { let lo = Infinity, hi = -Infinity; for (let k = l.from; k < l.to; k++) { lo = Math.min(lo, p.xy[4 * k + 1]!, p.xy[4 * k + 3]!); hi = Math.max(hi, p.xy[4 * k + 1]!, p.xy[4 * k + 3]!); } return { z: l.z, lo, hi }; }), begins = spans.findIndex((l) => l.lo < back);
    console.log(`  others up to ${Math.max(...spans.slice(0, begins).map((l) => l.z)).toFixed(1)} mm, then the tips up to ${Math.max(...spans.slice(begins).map((l) => l.z)).toFixed(1)} mm; ${spans.slice(begins).every((l) => l.hi < back) ? 'nothing beside them' : 'SOMETHING ELSE'} after the first of them; lines of brim ${p.kind.filter((k) => k === BRIM).length}, of support ${p.kind.filter((k) => HELD.includes(k)).length}`);
    for (const s of piece.samples) {
      const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity], tip = s.shape === 'tip';
      for (let k = 0; k < s.positions.length; k++) if (k % 3 < 2) { lo[k % 3] = Math.min(lo[k % 3]!, s.positions[k]!); hi[k % 3] = Math.max(hi[k % 3]!, s.positions[k]!); }
      const box = [lo[0]! + middle - 1.5, lo[1]! + middle - 1.5, hi[0]! + middle + 1.5, hi[1]! + middle + 1.5] as const, inside = (x: number, y: number): boolean => x > box[0] && x < box[2] && y > box[1] && y < box[3];
      const on = p.layers.slice(tip ? begins : 0, tip ? undefined : begins), first = on[0]!; let mm2 = 0;
      for (let k = first.from; k < first.to; k++) if (inside(p.xy[4 * k]!, p.xy[4 * k + 1]!)) mm2 += (Math.hypot(p.xy[4 * k + 2]! - p.xy[4 * k]!, p.xy[4 * k + 3]! - p.xy[4 * k + 1]!) * p.width[k]!) / 1000;
      // The writing: how much of it lies under a line, layer by layer.
      const words = tip ? { mesh: piece.rack, x: [s.at[0] - 9.2, s.at[0] + 9.2], y: [-200, s.at[1] - 9.6], from: 1.2, to: 2 } : { mesh: s, x: [-200, 200], y: [-200, hi[1]! - (s.shape === 'neck' ? 12.2 : 9.2)], from: 1.2, to: 2 }, sheets = tip ? [words, { mesh: s, x: [-200, 200], y: [-200, 200], from: 18, to: 18.6 }] : [words];
      const written = sheets.map(({ mesh, x, y, from, to }) => {
        const solid = new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: mesh.positions, triVerts: mesh.indices })), outline = solid.slice((from + to) / 2), thin = outline.offset(-0.2), rings = thin.toPolygons();
        const at: [number, number][] = []; for (let a = -100; a < 100; a += 0.25) for (let b = -100; b < 100; b += 0.25) { if (a < x[0]! || a > x[1]! || b < y[0]! || b > y[1]!) continue; let odd = false; for (const g of rings) for (let i = 0, j = g.length - 1; i < g.length; j = i++) if (g[i]![1] > b !== g[j]![1] > b && a < ((g[j]![0] - g[i]![0]) * (b - g[i]![1])) / (g[j]![1] - g[i]![1]) + g[i]![0]) odd = !odd; if (odd) at.push([a + middle, b + middle]); }
        [solid, outline, thin].forEach((m) => m.delete());
        const here = on.filter((l) => l.z > from + 0.05 && l.z < to + 0.05), shares = here.map((l) => at.filter(([a, b]) => { for (let k = l.from; k < l.to; k++) { const [u, v, U, V] = p.xy.subarray(4 * k, 4 * k + 4) as unknown as [number, number, number, number], d = (U - u) ** 2 + (V - v) ** 2, t = d ? Math.max(0, Math.min(1, ((a - u) * (U - u) + (b - v) * (V - v)) / d)) : 0; if (Math.hypot(a - u - t * (U - u), b - v - t * (V - v)) <= p.width[k]! / 2000 + 0.05) return true; } return false; }).length / at.length);
        return `${here.length} layers, at least ${(100 * Math.min(...shares)).toFixed(0)} %`;
      });
      console.log(`  ${s.number} ${sampleLabel(s).join(' ')}: first layer ${mm2.toFixed(1)} mm2; writing ${written.join(', on its top ')}${tip || s.shape === 'leg' ? '' : `; 4 to 12 mm up: outer ${lines(code, 'Outer wall', 4, 12, inside)}, inner ${lines(code, 'Inner wall', 4, 12, inside)}; 20 to 26 mm up: outer ${lines(code, 'Outer wall', 20, 26, inside)}, inner ${lines(code, 'Inner wall', 20, 26, inside)}`}`);
    }
  }
}
if (only.includes('order')) {
  console.log('Order on a plate, read from the G-code: the highest point of each part, in the order they are printed:');
  const turn = (n: number) => ({ print_turn: String(n) }), three = (turns: readonly [number, number, number] | null): FigurePart[] => [['Low', 6], ['Middle', 12], ['High', 20]].map(([name, h], i) => ({ name: name as string, filament: i + 1, support: false as const, ...pillar(8, h as number), ...(turns && { own: turn(turns[i]!) }) }));
  for (const [name, turns] of [['usual', null], ['highest first', [3, 2, 1]], ['middle first', [2, 1, 3]]] as const) {
    const { plates, said, about } = slice(`order ${name}`, { printerId: 'N2S', byColour: true, parts: three(turns) });
    // Each object starts at the plate again.
    const tops: number[] = []; for (const p of plates) { let last = Infinity; for (const l of p.layers) { if (l.z < last) tops.push(l.z); else tops[tops.length - 1] = l.z; last = l.z; } }
    console.log(`  ${name}: ${plates.length ? `${facts(plates)} (estimate ${about}), ${plates.length} plate, up to ${tops.map((t) => t.toFixed(1)).join(', then ')} mm` : 'no layers'}; ${said}`);
  }
}
/** A round shape of 24 mm: straight for 8 mm and then half a ball, 20 mm high. */
const cap = (): ReturnType<typeof turned> => turned([[12, 0], [12, 8], ...Array.from({ length: 23 }, (_, i): [number, number] => { const a = ((i + 1) * Math.PI) / 48; return [12 * Math.cos(a), 8 + 12 * Math.sin(a)]; }), [0.8, 20]]);
if (only.includes('together')) {
  // All of it on one plate: a part with layers that change, one with both layers and filling that change (Strong), and one with a filling between two heights and walls of its own; in an order of one's own, one after another.
  const parts: FigurePart[] = [
    { name: 'Variable', filament: 1, support: false, ...cap(), own: { follow_layers: '1', print_turn: '2' } },
    { name: 'Both', filament: 2, support: false, ...turned([[14, 0], [14, 8], [3.5, 8], [3.5, 14], ...Array.from({ length: 13 }, (_, i): [number, number] => { const a = (i * Math.PI) / 26; return [8 * Math.cos(a), 14 + 8 * Math.sin(a)]; }), [0.8, 22]]), own: { follow_layers: '1', fill_places: 'strong', print_turn: '1' } },
    { name: 'Between', filament: 3, support: false, ...pillar(10, 18), own: { fill_range: '6-12:60%', wall_loops: '4', print_turn: '3' } },
  ];
  const { plates, said, about, lists } = slice('together', { printerId: 'N2S', byColour: true, parts }), p = plates[0];
  console.log(`All on one plate, one after another: ${plates.length} plate, ${p ? `${facts(plates)} (estimate ${about})` : 'no layers'}; ${said}`);
  if (p) {
    const objects: { filament: number; layers: { z: number; h: number; from: number; to: number }[] }[] = [];
    let last = Infinity;
    for (const l of p.layers) {
      if (l.z < last) { objects.push({ filament: p.filament[l.from]! + 1, layers: [] }); last = 0; }
      objects.at(-1)!.layers.push({ z: l.z, h: l.z - last, from: l.from, to: l.to });
      last = l.z;
    }
    console.log(`  order: ${objects.map((o) => `${parts[o.filament - 1]?.name} (up to ${o.layers.at(-1)!.z.toFixed(2)} mm, ${o.layers.length} layers)`).join(', then ')}`);
    const isWall = (k: number): boolean => ['outer-wall', 'inner-wall', 'overhang'].includes(LINE_KINDS[k]!);
    for (const o of objects) {
      const name = parts[o.filament - 1]?.name ?? '?', range = (a: number, b: number) => o.layers.filter((l) => l.z > a && l.z <= b);
      const hs = o.layers.slice(1).map((l) => l.h);
      console.log(`  ${name}: layers ${Math.min(...hs).toFixed(3)} to ${Math.max(...hs).toFixed(3)} mm`);
      const own = lists.find((l) => Math.abs(l.at(-2)! - Math.max(...parts[o.filament - 1]!.positions.filter((_, i) => i % 3 === 2))) < 1e-3);
      if (own) {
        // The list in the file: height, thickness, height, thickness. Both ends of a layer are looked at, as the slicer goes by its middle.
        const list = own, want = (z: number): number => { let v = list[1]!; for (let i = 0; i + 3 < list.length; i += 2) if (z >= list[i]! && z <= list[i + 2]!) { const d = list[i + 2]! - list[i]!; v = d > 0 ? list[i + 1]! + ((z - list[i]!) / d) * (list[i + 3]! - list[i + 1]!) : list[i + 3]!; } return v; };
        const off = o.layers.slice(1, -1).map((l) => Math.abs(l.h - want(l.z - l.h / 2)));
        console.log(`    against the list in the file: at most ${Math.max(...off).toFixed(3)} mm off, ${(off.reduce((n, v) => n + v, 0) / off.length).toFixed(3)} mm on average; ${[[0.3, 6], [9, 12], [14, 16], [18, 22]].map(([a, b]) => `${a} to ${b} mm: ${Math.min(...range(a!, b!).map((l) => l.h)).toFixed(2)} to ${Math.max(...range(a!, b!).map((l) => l.h)).toFixed(2)}`).join(', ')}`);
      }
      // Walls: how many lines a ray from the middle of the part to the right crosses. Filling: the share of the room inside the walls that its lines cover.
      const outer: number[] = []; for (const l of o.layers) for (let i = l.from; i < l.to; i++) if (LINE_KINDS[p.kind[i]!] === 'outer-wall') outer.push(i);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const i of outer) for (const e of [0, 2]) { const x = p.xy[4 * i + e]!, y = p.xy[4 * i + e + 1]!; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 + 0.0137;
      const look = (a: number, b: number): string => {
        const walls = new Set<number>(), shares: number[] = [];
        for (const l of range(a, b)) {
          const at: number[] = []; let inner = Infinity, mm2 = 0;
          for (let i = l.from; i < l.to; i++) {
            const [xa, ya, xb, yb] = [p.xy[4 * i]!, p.xy[4 * i + 1]!, p.xy[4 * i + 2]!, p.xy[4 * i + 3]!], w = p.width[i]! / 1000;
            if (isWall(p.kind[i]!)) { inner = Math.min(inner, Math.hypot(xa - cx, ya - cy) - w / 2); if (ya > cy !== yb > cy) { const x = xa + ((cy - ya) / (yb - ya)) * (xb - xa); if (x > cx) at.push(x); } }
            if (p.kind[i] === FILL) mm2 += w * Math.hypot(xb - xa, yb - ya);
          }
          walls.add(at.length); if (mm2 && inner > 0 && inner < Infinity) shares.push(mm2 / (Math.PI * inner * inner));
        }
        return `${a} to ${b} mm: ${[...walls].sort().join(' or ')} walls, ${shares.length ? `${((100 * shares.reduce((n, v) => n + v, 0)) / shares.length).toFixed(0)} % full in ${shares.length} of ${range(a, b).length} layers` : 'no filling'}`;
      };
      console.log(`    ${(name === 'Variable' ? [[2, 7], [10, 14]] : name === 'Both' ? [[1.5, 4], [4.6, 6.8], [9, 13.5]] : [[2, 5.5], [6.5, 11.5], [12.5, 16]]).map(([a, b]) => look(a!, b!)).join('; ')}`);
    }
  }
}
if (only.includes('pairs')) {
  // Two of the same shape and filament, layer by layer: with the same layers, and with different ones.
  console.log('Two parts that print together, layer by layer:');
  const pair = (a: FigurePart['own'], b: FigurePart['own']): FigurePart[] => [a, b].map((own, i) => ({ name: `Cap ${i + 1}`, filament: 1, support: false, ...cap(), ...(own && { own }) })), V = (f: string) => ({ follow_layers: '1', follow_fine: f });
  for (const [name, a, b] of [['both even', undefined, undefined], ['both in the middle', V('50'), V('50')], ['both fastest', V('100'), V('100')], ['one fastest, one in the middle', V('100'), V('50')], ['one finest, one in the middle', V('0'), V('50')], ['both finest', V('0'), V('0')], ['one in the middle, one even', V('50'), undefined]] as const) {
    const { plates, said, about } = slice(`pairs ${name}`, { printerId: 'N2S', parts: pair(a, b) });
    console.log(`  ${name}: ${plates[0] ? `${facts(plates)} (estimate ${about}), ${plates[0].layers.length} layers` : 'no layers'}; ${said}`);
  }
}
