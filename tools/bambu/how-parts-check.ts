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
const FILL = LINE_KINDS.indexOf('infill');
/** Filling between two heights, mm of line for each mm of height. */
const filled = (p: SlicedPlate, from: number, to: number): number => { let mm = 0; for (const l of p.layers) if (l.z > from && l.z <= to) for (let i = l.from; i < l.to; i++) if (p.kind[i] === FILL) mm += Math.hypot(p.x1[i]! - p.x0[i]!, p.y1[i]! - p.y0[i]!); return mm / (to - from); };
void filled;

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
