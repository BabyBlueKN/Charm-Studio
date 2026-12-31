/**
 * Whether Bambu Studio prints the layers the app asks for: it drops a list of heights (`Metadata/layer_heights_profile.txt`) that does not end at the top of its object, counted
 * from the plate, without a word, and prints usual layers. Made-up shapes are saved by the app's own code, sliced with the installed Bambu Studio, and the layers in the
 * G-code are compared with the list. Nothing is sent to a printer.
 *
 *   node --import tsx tools/bambu/layer-lists.ts [part of a case's name ...] [--out folder] [--studio "C:/Program Files/Bambu Studio"]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { buildFigureProject, topsOfProfile, type FigureInput, type FigurePart } from '@charm-studio/bambu3mf';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), out = resolve(arg('--out', 'tools/bambu/out/layer-lists')), only = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
type Solid = { positions: number[]; indices: number[] };
/** Turned about the upright: radius and height by turns, closed below and above. */
function turned(rows: readonly (readonly [number, number])[], n = 48): Solid {
  const positions = rows.flatMap(([r, z]) => Array.from({ length: n }, (_, j) => [r * Math.cos((2 * Math.PI * j) / n), r * Math.sin((2 * Math.PI * j) / n), z]).flat()), indices: number[] = [], low = positions.length / 3, top = (rows.length - 1) * n;
  positions.push(0, 0, rows[0]![1], 0, 0, rows.at(-1)![1]);
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n); indices.push(a, b, b + n, a, b + n, a + n); }
  for (let j = 0; j < n; j++) { const k = (j + 1) % n; indices.push(low, k, j, low + 1, top + j, top + k); }
  return { positions, indices };
}
/** A round post with a dome on it. */
const dome = (r: number, high: number): Solid => turned([[r, 0], [r, high - r], ...Array.from({ length: 23 }, (_, i): [number, number] => { const a = ((i + 1) * Math.PI) / 48; return [r * Math.cos(a), high - r + r * Math.sin(a)]; }), [0.05, high]]);
const mushroom = turned([[4, 0], [4, 12], [14, 18], [14, 24], [8, 30], [0.05, 33.37]]);
/** Tilted by degrees about x, its lowest point on the plate. */
const tilted = (s: Solid, deg: number): Solid => { const c = Math.cos((deg * Math.PI) / 180), d = Math.sin((deg * Math.PI) / 180), p = s.positions.flatMap((_, i, a) => (i % 3 ? [] : [a[i]!, a[i + 1]! * c - a[i + 2]! * d, a[i + 1]! * d + a[i + 2]! * c])); let low = Infinity; for (let i = 2; i < p.length; i += 3) low = Math.min(low, p[i]!); return { ...s, positions: p.map((v, i) => (i % 3 === 2 ? v - low : v)) }; };
const scaled = (s: Solid, by: number): Solid => ({ ...s, positions: s.positions.map((v) => v * by) });
const painted = (s: Solid, f: number) => ({ paint: s.indices.flatMap((_, i, a) => (i % 3 ? [] : [s.positions[3 * a[i]!]! > 0 ? f : 0])) });
const part = (name: string, s: Solid, own: FigurePart['own'] = {}, more: Partial<FigurePart> = {}): FigurePart => ({ name, filament: 1, support: false, ...s, own: { follow_layers: '1', ...own }, ...more });
const D = dome(10, 30), high = dome(12, 60), two = { ...part('Two colors', high), ...painted(high, 2) };
const cases: Record<string, { parts: FigurePart[]; more?: Partial<FigureInput> }> = {
  'one part': { parts: [part('One', D)] },
  'fine from 22 mm up': { parts: [part('One', D, { follow_layers: '0', fine_from: '22' })] },
  'an odd height': { parts: [part('One', scaled(D, 1.2345678))] },
  'scaled down': { parts: [part('One', scaled(D, 0.3333333))] },
  'tilted by 25 degrees': { parts: [part('One', tilted(D, 25), {}, { support: true })] },
  'tilted, on its own foot': { parts: [part('One', tilted(dome(12, 60), 20), { tilt_foot: '1' }, { support: true })] },
  'a joined foot': { parts: [part('One', dome(3, 45), { joined_foot: '1', brim_type: 'outer_only', brim_width: '6' })] },
  'a post beside it': { parts: [part('One', turned([[8, 0], [8, 10], [1.2, 14], [1.2, 25.13]]), { thin_post: '1' })] },
  'smooth support of the app': { parts: [part('One', mushroom, { own_cradle: '1' }, { support: true })] },
  'support of the slicer': { parts: [part('One', mushroom, {}, { support: true })] },
  'room for the first layer': { parts: [part('One', D, { free_edge: '1' })] },
  'weak places with care': { parts: [part('One', turned([[15, 0], [15, 10], [3, 10], [3, 20], [10, 27], [10, 60]]), { care_places: '1' }, { support: true })] },
  'a thicker first layer': { parts: [part('One', D)], more: { own: { initial_layer_print_height: '0.25' } } },
  'other layers and a thinner first one': { parts: [part('One', D)], more: { own: { layer_height: '0.16', initial_layer_print_height: '0.12' } } },
  'a thicker first layer, of one color': { parts: [part('Low', scaled(D, 0.4)), part('Tall', D)], more: { byColour: true, own: { initial_layer_print_height: '0.25' } } },
  'a 0.2 mm nozzle': { parts: [part('One', D)], more: { nozzleMm: 0.2 } },
  'two parts of one color, unequal height': { parts: [part('Low', scaled(D, 0.4)), part('Tall', D)], more: { byColour: true } },
  'by color, only the low one has fine layers': { parts: [part('Low', scaled(D, 0.4)), part('Tall', D, { follow_layers: '0' })], more: { byColour: true } },
  'two colors with the prime tower': { parts: [two] },
  'two colors with a plain purge piece': { parts: [two, { ...two, name: 'Second' }], more: { inTurn: true } },
  'two colors with a cup': { parts: [two], more: { inTurn: true, keepAlone: true, shape: 'cup' as FigureInput['shape'] } },
  'two colors with a castle': { parts: [two], more: { inTurn: true, keepAlone: true, shape: 'castle' as FigureInput['shape'] } },
};
const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!;
let wrong = 0, ran = 0;
for (const [name, { parts, more }] of Object.entries(cases)) for (const printerId of ['N2S', 'N6']) {
  if (only.length && !only.some((o) => name.includes(o))) continue;
  const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId, filaments: basic.colours.slice(0, 2).map((c) => slotFor(basic, c)), parts, own: {}, ...more });
  const say = (text: string): void => console.log(`${name}, ${printerId}: ${text}`);
  if (!r.ok) { say(`not saved: ${r.issues.map((i) => i.message).join('; ')}`); continue; }
  const lists = strFromU8(unzipSync(r.bytes)['Metadata/layer_heights_profile.txt'] ?? new Uint8Array()).split('\n').filter(Boolean).map((l) => l.split('|')[1]!);
  const names = strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!).split('<object ').slice(1).map((o) => o.split('<part ').length - 1);
  if (!lists.length) { say('no list, usual layers'); continue; }
  const dir = join(out, `${name.replace(/\W+/g, '-')}-${printerId}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'in.3mf'), r.bytes);
  if (!existsSync(exe)) { console.log('NOT RUN: Bambu Studio is not installed here'); break; }
  spawnSync(exe, ['--datadir', join(dir, 'data'), '--outputdir', dir, '--slice', '0', 'in.3mf'], { cwd: dir, stdio: 'ignore', windowsHide: true, timeout: 300_000 });
  const z: number[] = [];
  for (let k = 1; existsSync(join(dir, `plate_${k}.gcode`)); k++) for (const m of readFileSync(join(dir, `plate_${k}.gcode`), 'latin1').matchAll(/^; Z_HEIGHT: ([\d.]+)/gm)) z.push(Number(m[1]));
  if (!z.length) { wrong++; say('not sliced'); continue; }
  ran++;
  // By how many layers lie in every 2 mm: the slicer rounds on the way up, so single tops drift. Support has layers of its own beside these, so only too few are wrong.
  const inTwo = (tops: readonly number[], k: number): number => tops.filter((t) => t > 2 * k && t <= 2 * k + 2).length;
  const said = lists.map((l) => { const n = l.split(';').map(Number), end = n.at(-2)!, tops = topsOfProfile(l, n[1]!, end), few = Array.from({ length: Math.ceil(end / 2) }, (_, k) => k).filter((k) => inTwo(z, k) < inTwo(tops, k) - 1), thick = n.filter((_, i) => i % 2); return { few: few.length, text: `${tops.length} layers of ${Math.min(...thick)} to ${Math.max(...thick)} mm up to ${end}${few.length ? `, too few from ${few.map((k) => 2 * k).join(', ')} mm` : ', all there'}` }; }), bad = said.some((q) => q.few > 0);
  if (bad) wrong++;
  say(`${bad ? 'WRONG: ' : ''}${said.map((s) => s.text).join('; ')}; ${names.join(' and ')} shapes; printed ${z.length}, up to ${Math.max(...z)}`);
}
console.log(`${ran} sliced, ${wrong} wrong`);
process.exitCode = wrong ? 1 : 0;
