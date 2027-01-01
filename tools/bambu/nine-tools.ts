/**
 * What the installed Bambu Studio does with a file of this app for a printer with several tools (Bambu Lab H3C, nine of them): small blocks of stripes, each of its own
 * filament on every layer, are saved, sliced and read. It says whether the file is taken, what goes to which tool, what is flushed, how large the prime tower is, and how near our
 * own estimate comes. Nothing is sent to a printer; the slicer gets a settings folder of its own.
 *
 *   node --import tsx tools/bambu/nine-tools.ts [--printer N10] [--only eight,turns] [--again]
 *
 * `--again`: reads what was sliced before. `--write`: only says how the plates are laid out.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { printerById, slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigureInput, type FigurePart } from '@charm-studio/bambu3mf';
import { LINE_KINDS } from '@charm-studio/bambu3mf/layers';
import { doll, lathe, readGcode } from './figures';
import { table } from './numberCases';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), printerId = arg('--printer', 'N10'), out = resolve('tools/bambu/out/nine-tools', printerId), only = arg('--only', ''), again = args.includes('--again'), dry = args.includes('--write');

/** A block of stripes, each `wide` x 16 mm and of its own filament on every layer. */
function block(name: string, inks: readonly number[], high: number, wide = 12): FigurePart {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [], at = new Map<string, number>(), W = wide * inks.length;
  const point = (v: number[]): number => { const key = v.join(); if (!at.has(key)) { at.set(key, positions.length / 3); positions.push(...v); } return at.get(key)!; };
  const quad = (a: number[], b: number[], c: number[], d: number[], f: number): void => { const [p, q, r, s] = [a, b, c, d].map(point) as [number, number, number, number]; indices.push(p, q, r, p, r, s); paint.push(f, f); };
  inks.forEach((f, k) => {
    const l = wide * k, r = l + wide;
    quad([l, 0, 0], [r, 0, 0], [r, 0, high], [l, 0, high], f); quad([r, 16, 0], [l, 16, 0], [l, 16, high], [r, 16, high], f);
    quad([l, 0, high], [r, 0, high], [r, 16, high], [l, 16, high], f); quad([l, 16, 0], [r, 16, 0], [r, 0, 0], [l, 0, 0], f);
  });
  quad([0, 16, 0], [0, 0, 0], [0, 0, high], [0, 16, high], inks[0]!); quad([W, 0, 0], [W, 16, 0], [W, 16, high], [W, 0, high], inks.at(-1)!);
  return { name, filament: inks[0]!, positions, indices, paint: Uint8Array.from(paint) };
}
/** A block 20 mm wide with a stripe of 0.5 mm in another color. */
function stripe(high: number): FigurePart {
  const wide = 19.5, b = block('stripe', [1, 2], high, 10);
  return { ...b, positions: Array.from(b.positions, (v, i) => (i % 3 ? v : v === 10 ? wide : v)) };
}
const upTo = (n: number): number[] => Array.from({ length: n }, (_, k) => k + 1), basic = catalog.filaments.find((p) => p.name === 'Bambu PLA Basic')!, slots = basic.colours.slice(0, 16).map((c) => slotFor(basic, c));
const only1 = (name: string): ReturnType<typeof slotFor> => { const f = catalog.filaments.find((p) => p.name === name)!; return slotFor(f, f.colours[0]!); };
interface Case { /** Its last filament is this one, and only touches: the layers of the support that the part lies on. */ touch?: string; count: number; parts: FigurePart[]; inTurn?: boolean; byColour?: boolean; nozzle?: number; own?: Record<string, string>; /** What the tower becomes. */ shape?: FigureInput['shape'] }
/** A column 20 mm wide with another color from a height up. */
const column = (from: number): FigurePart => lathe('column', [[14, 0], [14, from], [14, from + 10]], (z) => (z > from ? 2 : 0), 4);
/** A skirt, a neck and a head with a chin, tilted back by so many degrees and on the plate. */
function tilted(deg: number): FigurePart {
  const part = lathe('tilted', [[24, 0], [14, 22], [6, 45], [5, 52], [14, 56], [14, 74], [4, 80]], () => 0), p = Float64Array.from(part.positions), s = Math.sin((deg * Math.PI) / 180), c = Math.cos((deg * Math.PI) / 180);
  let low = Infinity;
  for (let i = 0; i < p.length; i += 3) { [p[i + 1], p[i + 2]] = [c * p[i + 1]! + s * p[i + 2]!, c * p[i + 2]! - s * p[i + 1]!]; low = Math.min(low, p[i + 2]!); }
  return { ...part, positions: Array.from(p, (v, i) => (i % 3 === 2 ? v - low : v)), own: { tilt_foot: '1' } };
}
const cases: Record<string, Case> = {
  one: { count: 1, parts: [block('one', [1], 20)] },
  two: { count: 2, parts: [block('two', upTo(2), 20)] },
  four: { count: 4, parts: [block('four', upTo(4), 20)] },
  eight: { count: 8, parts: [block('eight', upTo(8), 20)] },
  nine: { count: 9, parts: [block('nine', upTo(9), 20)] },
  ten: { count: 10, parts: [block('ten', upTo(10), 20)] },
  // Two filaments each, printed one after another on one plate, each with a purge piece and no tower; one is higher than the rod allows for those after it.
  turns: { count: 4, inTurn: true, parts: ([[1, 2], [2, 3], [3, 4], [4, 1]] as const).map((f, k) => block(`turn ${k + 1}`, f, k === 3 ? 60 : 20)) },
  // One filament each, one color after another on one plate: a single change to each, and no tower.
  colors: { count: 4, byColour: true, parts: upTo(4).map((f) => block(`color ${f}`, [f], f === 4 ? 60 : 20, 20)) },
  fine: { count: 2, nozzle: 0.2, parts: [block('fine', upTo(2), 6)] },
  // A top on a leg, held by support of the slicer whose top layers are made to come off.
  letgo: { count: 2, touch: 'Bambu Support For PLA', parts: [lathe('table', [[7, 0], [7, 14], [20, 14.01], [20, 20]], () => 0)] },
  pva: { count: 2, touch: 'Bambu PVA', parts: [lathe('table', [[7, 0], [7, 14], [20, 14.01], [20, 20]], () => 0)] },
  // How long support takes, how a tower grows with its height, and a whole figure 100 mm tall that is held up all the way: in one filament, and with the layers that touch it in another.
  leg: { count: 1, parts: [table(60)] },
  legletgo: { count: 2, touch: 'Bambu Support For PLA', parts: [table(60)] },
  tall: { count: 2, parts: [block('tall', upTo(2), 100)] },
  doll: { count: 1, own: { layer_height: '0.12' }, parts: [doll()] },
  dollbare: { count: 1, own: { layer_height: '0.12' }, parts: [{ ...doll(), support: false }] },
  legbare: { count: 1, parts: [{ ...table(60), support: false }] },
  dollletgo: { count: 2, touch: 'Bambu Support For PLA', own: { layer_height: '0.12' }, parts: [doll()] },
  // Fine layers from a height up: alone, painted in two colors, and beside contact layers.
  above: { count: 1, parts: [{ ...lathe('above', [[10, 0], [10, 10], [20, 14], [20, 24]], () => 0), support: false, own: { fine_from: '8' } }] },
  'above-two': { count: 2, parts: [{ ...lathe('above', [[10, 0], [10, 10], [20, 14], [20, 24]], (_, turn) => (turn < 0.5 ? 2 : 0)), support: false, own: { fine_from: '8' } }] },
  'above-letgo': { count: 2, touch: 'Bambu Support For PLA', parts: [{ ...lathe('above', [[7, 0], [7, 14], [20, 14.01], [20, 24]], () => 0), own: { fine_from: '12' } }] },
  // A figure tilted back, on the foot of our own under the face it stood on: alone, and with contact layers that must stay away from that face.
  tilted: { count: 1, parts: [tilted(25)] },
  'tilted-letgo': { count: 2, touch: 'Bambu Support For PLA', parts: [tilted(25)] },
  // One change alone, low and high up, with the tower and without; and with a second color low down too.
  'late-10': { count: 2, parts: [column(10)] },
  'late-100': { count: 2, parts: [column(100)] },
  'late-200': { count: 2, parts: [column(200)] },
  'late-100-off': { count: 2, parts: [column(100)], own: { enable_prime_tower: '0' } },
  // A stripe thinner than two lines, and the tower that is of use: a pencil cup, and a castle that is higher than its part.
  'stripe-cup': { count: 2, inTurn: true, shape: 'cup', parts: [stripe(50)] },
  castle: { count: 2, inTurn: true, shape: 'castle', parts: [{ ...block('castle', upTo(2), 50, 10) }] },
  // As wide as the plate takes it.
  wide: { count: 1, parts: [block('wide', [1], 1, 320)] },
};
const model = printerById(catalog, printerId)!;
for (const [name, c] of Object.entries(cases)) {
  if (only && !only.split(',').includes(name)) continue;
  const r = buildFigureProject({ title: name, catalog, presets, printerId, filaments: c.touch ? [...slots.slice(0, c.count - 1), only1(c.touch)] : slots.slice(0, c.count), parts: c.parts, ...(c.touch && { touch: c.count }), estimate: true, ...(c.inTurn && { inTurn: true }), ...(c.shape && { shape: c.shape, keepAlone: true }), ...(c.byColour && { byColour: true }), ...(c.nozzle && { nozzleMm: c.nozzle }), ...(c.own && { own: c.own }) });
  if (!r.ok) { console.log(`${model.name}, ${name}: not written. ${r.issues.map((i) => i.message).join(' ')}`); continue; }
  const dir = join(out, name), code = join(dir, 'plate_1.gcode'), order = /<plate>[\s\S]*?key="print_sequence" value="([^"]+)"/.exec(strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!))?.[1] ?? 'by layer';
  console.log(`${model.name}, ${name}: written, ${r.estimate!.length} ${r.estimate!.length === 1 ? 'plate' : 'plates'}, ${order}`);
  if (dry) continue;
  if (!again) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(join(dir, 'data'), { recursive: true });
    writeFileSync(join(dir, 'in.3mf'), r.bytes);
    spawnSync(exe, ['--datadir', join(dir, 'data'), '--outputdir', dir, '--slice', '0', '--export-3mf', 'out.3mf', join(dir, 'in.3mf')], { cwd: dir, stdio: 'ignore', windowsHide: true, timeout: 600_000 });
  }
  const said = existsSync(join(dir, 'result.json')) ? (JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8')) as { return_code: number; error_string?: string }) : null;
  if (!existsSync(code)) { console.log(`${model.name}, ${name}: NOT SLICED, ${said ? `${said.return_code} ${said.error_string ?? ''}` : 'no answer'}`); continue; }
  const p = readGcode(code), text = readFileSync(code, 'utf8'), sum = (list: readonly number[]): number => list.reduce((s, v) => s + v, 0), est = r.estimate![0]!, round = (v: number): number => Math.round(v * 10) / 10;
  const by = (v: readonly number[]): string => LINE_KINDS.flatMap((n, i) => (v[i]! > 0.05 ? [`${n} ${round(v[i]!)}`] : [])).join(', ');
  const from = Number(c.parts[0]!.own?.fine_from ?? 0);
  if (from) {
    const tops = [...new Set([...text.matchAll(/^; Z_HEIGHT: ([0-9.]+)/gm)].map((m) => Number(m[1])))].sort((a, b) => a - b), thick = (up: boolean): string => { const n = new Map<string, number>(); tops.forEach((z, i) => { const mm = (z - (tops[i - 1] ?? 0)).toFixed(2); if (z > from + 0.05 === up) n.set(mm, (n.get(mm) ?? 0) + 1); }); return [...n].map(([mm, k]) => `${k} of ${mm} mm`).join(', '); };
    console.log(`  layers up to ${from} mm: ${thick(false)}; above: ${thick(true)}`);
  }
  if (c.touch) {
    // Which filament draws the support and its top layers, and how much is left between those and the part.
    let tool = 0, feature = '', z = 0, top = 0, under = Infinity;
    const grams = new Map<string, number>(), density = [slots[0]!, only1(c.touch)].map((s) => catalog.filaments.find((f) => f.id === s.productId)?.densityGcm3 ?? 1.24);
    for (const l of text.split('\n')) {
      const t = /^T(\d+)\b/.exec(l), e = /^G[123] .*\bE([-0-9.]+)/.exec(l);
      if (t && Number(t[1]) < c.count) tool = Number(t[1]);
      else if (l.startsWith('; FEATURE:')) feature = l.slice(10).trim();
      else if (l.startsWith('; Z_HEIGHT:')) z = Number(l.slice(11));
      else if (e && Number(e[1]) > 0 && / [XY]/.test(l)) {
        const support = /^Support/i.test(feature);
        if (support) { const key = `${feature} of filament ${tool + 1}`; grams.set(key, (grams.get(key) ?? 0) + (Number(e[1]) * Math.PI * 0.875 ** 2 * density[tool]!) / 1000); if (/interface/i.test(feature)) top = Math.max(top, z); }
        else if (/bottom|bridge|overhang/i.test(feature) && z > 5) under = Math.min(under, z);
      }
    }
    console.log(`  ${[...grams].map(([k, v]) => `${k}: ${v.toFixed(2)} g`).join(', ')}; its top at ${top} mm, the first layer that hangs ends at ${under} mm`);
  }
  const line = (key: string): string => new RegExp(`^; ${key} = (.*)$`, 'm').exec(text)?.[1] ?? '-';
  console.log(`${model.name}, ${name}: sliced${said?.return_code ? ` WITH ${said.return_code} ${said.error_string}` : ''}
  minutes ${round(p.seconds / 60)}, we say ${round(est.seconds / 60)}; ready after ${round(p.readySeconds / 60)}; grams ${round(p.slicerGrams)}, we say ${round(est.grams)}
  changes ${sum(p.layers.map((l) => l.changes))}, we say ${est.changes}; a change takes ${round(p.changeSeconds)} s; flushed ${round(sum(p.layers.map((l) => l.flushedGrams)))} g, thrown away as we say ${round(est.binGrams)} g
  each filament, grams: ${p.filaments.map((f, i) => `${round(f.grams)} (${round(est.each[i] ?? 0)})`).join(', ')}
  grams: ${by(p.kindGrams)}\n  seconds: ${by(p.kindSeconds)}
  tools: map ${line('filament_map')}, nozzles ${line('filament_nozzle_map')}, kinds ${line('nozzle_volume_type')}, stats ${line('extruder_nozzle_stats')}, mode ${line('filament_map_mode')}, tower ${line('enable_prime_tower')} at ${line('wipe_tower_x')} ${line('wipe_tower_y')}`);
}
