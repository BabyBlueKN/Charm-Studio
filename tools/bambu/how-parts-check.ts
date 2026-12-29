/**
 * How each part prints (W-83 c), read from the G-code that the installed Bambu Studio writes: layers that follow the shape, filling that is denser where a part is weak, and the
 * order of the objects on a plate. Takes a plain turned shape of its own: a foot with a flat top, a thin neck, a ball and a peg. Nothing is sent to a printer; the slicer gets a
 * settings folder of its own.
 *
 *   node --import tsx tools/bambu/how-parts-check.ts [--only layers,filling,order] [--out folder] [--keep]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigureInput, type FigurePart } from '@charm-studio/bambu3mf';
import { LINE_KINDS, type SlicedPlate } from '@charm-studio/bambu3mf/layers';
import { readGcode } from './figures';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), out = resolve(arg('--out', 'tools/bambu/out/how-parts')), only = arg('--only', 'layers,filling,order').split(',');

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
type Print = Pick<FigureInput, 'own' | 'byColour' | 'printerId'> & { parts: FigurePart[] };
function slice(name: string, { parts, printerId, ...way }: Print): { plates: SlicedPlate[]; said: string; about: string } {
  const r = buildFigureProject({ title: 'check', catalog, presets, printerId, filaments, parts, estimate: true, ...way });
  if (!r.ok) return { plates: [], said: `not made: ${r.issues.map((i) => i.message).join(' ')}`, about: '' };
  const dir = join(out, name.replace(/\W+/g, '-'));
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'data'), { recursive: true });
  writeFileSync(join(dir, 'in.3mf'), r.bytes);
  spawnSync(exe, ['--datadir', join(dir, 'data'), '--outputdir', dir, '--slice', '0', '--export-3mf', 'sliced.3mf', join(dir, 'in.3mf')], { cwd: dir, stdio: 'ignore', windowsHide: true, timeout: 600_000 });
  const plates: SlicedPlate[] = [], result = existsSync(join(dir, 'result.json')) ? (JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8')) as { return_code: number; error_string: string; sliced_plates?: { warning_message?: string }[] }) : null;
  for (let k = 1; existsSync(join(dir, `plate_${k}.gcode`)); k++) plates.push(readGcode(join(dir, `plate_${k}.gcode`)));
  if (!args.includes('--keep')) rmSync(dir, { recursive: true, force: true });
  const sum = (of: (e: NonNullable<typeof r.estimate>[number]) => number): number => r.estimate!.reduce((n, e) => n + of(e), 0);
  return { plates, said: `code ${result?.return_code ?? '?'} ${result?.error_string ?? ''} ${(result?.sliced_plates ?? []).map((p) => p.warning_message ?? '').join(' ')}`.trim(), about: `${(sum((e) => e.seconds) / 60).toFixed(0)} min, ${sum((e) => e.grams).toFixed(1)} g` };
}
const facts = (plates: readonly SlicedPlate[]): string => `${plates.reduce((n, p) => n + p.seconds / 60, 0).toFixed(0)} min, ${plates.reduce((n, p) => n + p.slicerGrams, 0).toFixed(1)} g`;
/** Thinnest and thickest layer between two heights. */
const thick = (p: SlicedPlate, from: number, to: number): string => { const h = p.layers.map((l, i) => ({ z: l.z, h: l.z - (p.layers[i - 1]?.z ?? 0) })).filter((l) => l.z > from && l.z < to && l.h > 0).map((l) => l.h); return h.length ? `${Math.min(...h).toFixed(2)} to ${Math.max(...h).toFixed(2)}` : 'none'; };
const FILL = LINE_KINDS.indexOf('filling');
/** Filling between two heights, mm of line for each mm of height. */
const filled = (p: SlicedPlate, from: number, to: number): number => { let mm = 0; for (const l of p.layers) if (l.z > from && l.z <= to) for (let i = l.from; i < l.to; i++) if (p.kind[i] === FILL) mm += Math.hypot(p.xy[4 * i + 2]! - p.xy[4 * i]!, p.xy[4 * i + 3]! - p.xy[4 * i + 1]!); return mm / (to - from); };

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
