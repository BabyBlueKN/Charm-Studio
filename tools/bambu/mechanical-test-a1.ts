/**
 * The test piece for the mechanical parts (W-86, docs/design/MECHANICAL.md): insert pockets for M3 and M4 in three widths each, a hole of every
 * kind for an M3 screw, a threaded M8 hole with a bolt and a nut, and two gears on pins. Everything is made by the same commands and the same
 * engine as in the app. It is sliced, never printed, and the ring round each pocket is measured in the G-code. A1, 0.4 mm nozzle, PLA, no support.
 *
 *   npx esbuild tools/bambu/mechanical-test-a1.ts --bundle --platform=node --format=esm --external:manifold-3d --external:replicad-opencascadejs --outfile=...
 *   node ... <folder for the 3MF and the pictures>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { buildFigureProject, type FigurePart } from '@charm-studio/bambu3mf';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { gearDefaults as G } from '@charm-studio/defaults';
import { boltOf, chosen, commands, createProject, DocumentStore, firstChoice, gearFor, gearOf, holeFor, nutOf, pairPlace, solidZones, type HardwareHole, type HoleChoice, type HoleNumbers, type NodeId, type Transform } from '@charm-studio/document';
import { initOCCT } from '../../packages/kernel/src/occt/init';
import { Evaluator } from '../../packages/kernel/src/occt/evaluator';
import { drawn, linesOf, ringOf, saysOf, sliced, type Line } from './sliceLines';

const out = process.argv[2];
if (!out) throw new Error('Usage: mechanical-test-a1 <folder>');
await initOCCT(createRequire(import.meta.url).resolve('replicad-opencascadejs/wasm'));

const store = new DocumentStore(createProject('Mechanical test piece')), at = (x = 0, y = 0, z = 0): Transform => ({ position: [x, y, z], rotation: [0, 0, 0], mirror: [false, false, false] });
const box = (width: number, depth: number, height: number, t: Transform): NodeId => commands.addPrimitive(store, 'box', { params: { width, depth, height }, transform: t });
const hole = (id: NodeId, top: number, x: number, y: number, c: Partial<HoleChoice> & { type: HoleChoice['type'] }, own?: Partial<HoleNumbers>): void => {
  const h: Omit<HardwareHole, 'id'> = { ...chosen(firstChoice(c.type, c.size), c), ...own, own: !!own, point: [x, y, top], normal: [0, 0, 1], turnDeg: 0 };
  commands.addFeature(store, id, { kind: 'hardware', ...h });
};
/** Small dimples that say which one it is. */
const dots = (id: NodeId, top: number, x: number, y: number, many: number): void => { for (let i = 0; i < many; i++) hole(id, top, x + 2.4 * (i - (many - 1) / 2), y, { type: 'through' }, { holeMm: 1.4, depthMm: 0.6 }); };

// Inserts: the middle one as in the table, the others 0.2 mm narrower and wider.
const STEP = [-0.2, 0, 0.2], HI = 11.6, inserts = box(48, 32, HI, at(0, 0)), pockets: { name: string; x: number; y: number }[] = [];
(['M3', 'M4'] as const).forEach((size, row) => STEP.forEach((d, i) => {
  const usual = chosen(firstChoice('insert', size), {}), x = (i - 1) * 15, y = row ? -8 : 7, holeMm = Math.round(10 * (usual.holeMm + d)) / 10;
  hole(inserts, HI, x, y, { type: 'insert', size }, { holeMm });
  dots(inserts, HI, x, y + (row ? -5.6 : 5.6) - (row ? 0.6 : 0), i + 1);
  pockets.push({ name: `${size} ${holeMm} mm`, x, y });
}));
// One hole of every kind for an M3 screw, and the thread for the bolt.
const HS = 9, screws = box(68, 16, HS, at(0, 32));
(['through', 'countersunk', 'counterbored', 'nut', 'tapped'] as const).forEach((type, i) => hole(screws, HS, -28 + 10 * i, 0, { type, size: 'M3' }));
hole(screws, HS, 25, 0, { type: 'threaded', size: 'M8' });
// Bolt and nut.
const bolt = commands.addMechanical(store, { part: boltOf('M8', 'hex', { lengthMm: 16 }), transform: at(-30, 56) }), nut = commands.addMechanical(store, { part: nutOf('M8', 'hex'), transform: at(-8, 56) });
// Two gears, and a plate with pins at the distance the app says.
const SHAFT = 5, a = gearOf('wheel', { teeth: 12, moduleMm: 1.5, wideMm: 5, ...holeFor('round', SHAFT) }), b = gearFor(a, 'wheel', 18), pair = pairPlace(a, b);
if (typeof pair === 'string') throw new Error(pair);
const small = commands.addMechanical(store, { part: a, transform: at(14, 58) }), large = commands.addMechanical(store, { part: b, transform: at(44, 58) });
const pin = (x: number): NodeId => commands.addPrimitive(store, 'cylinder', { params: { width: SHAFT, depth: SHAFT, height: 9 }, transform: at(x, 84) });
const pins = commands.group(store, [box(pair.x + 12, 12, 2, at(0, 84)), pin(-pair.x / 2), pin(pair.x / 2)]);

const names = new Map<NodeId, string>([[inserts, 'Insert pockets'], [screws, 'Screw holes'], [bolt, 'Bolt M8 x 16'], [nut, 'Nut M8'], [small, 'Gear 12 teeth'], [large, 'Gear 18 teeth'], [pins, 'Pins']]);
const made = await new Evaluator().exportMeshes({ nodes: store.project.nodes, rootIds: store.project.rootIds }), basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!;
const parts = made.map((m): FigurePart => { const solid = solidZones(store.project, m.id); return { name: names.get(m.id) ?? m.name, filament: 1, positions: Float64Array.from(m.positions), indices: m.indices, ...(solid.length && { solid }) }; });
const job = { title: 'Mechanical test piece', catalog, presets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], parts, estimate: true }, r = buildFigureProject(job), lay = buildFigureProject({ ...job, layoutOnly: true });
if (!r.ok || !lay.ok) throw new Error([r, lay].flatMap((q) => (q.ok ? [] : q.issues.map((i) => i.message))).join('; '));
console.log(`${r.summary.plates.length} plate, ${r.summary.solid} solid places, by the app ${Math.round(r.estimate![0]!.seconds / 60)} min and ${r.estimate![0]!.grams.toFixed(1)} g; ${r.issues.map((i) => i.message).join(' ') || 'no remarks'}`);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'Mechanical test piece A1.3mf'), r.bytes);

const code = sliced(r.bytes);
if (typeof code === 'string') throw new Error(code);
const layers = linesOf(code[0]!), says = saysOf(code[0]!), pc = (v: number): string => `${Math.round(100 * v)} %`, mean = (l: readonly number[]): number => l.reduce((n, v) => n + v, 0) / l.length;
console.log(`sliced: ${says.time}, ${says.grams} g, ${code.length} plate, support lines ${[...layers.values()].flat().filter((l) => l.kind.startsWith('Support')).length}`);
for (const [i, p] of parts.entries()) for (const z of p.solid ?? []) {
  const { by, spin } = lay.places![i]!;
  if (spin) throw new Error('A part was turned; the measuring does not know that.');
  const top = z.at[2] + by[2], low = z.depthMm === null ? 0 : top - z.depthMm, { deep, under, away } = ringOf(layers, { at: [z.at[0] + by[0], z.at[1] + by[1]], hole: z.holeMm / 2, out: Math.min(z.wideMm / 2, 7.4), top, low }), least = deep.reduce((m, q) => (q.share < m.share ? q : m));
  console.log(`${p.name} ${z.holeMm} mm at ${z.at[0].toFixed(0)}, ${z.at[1].toFixed(0)}: ring ${pc(mean(deep.map((q) => q.share)))}, least ${pc(least.share)} at ${least.h}${under.length ? `; under it ${pc(mean(under))}` : ''}${away.length ? `; beside the ring ${pc(mean(away))}` : ''}`);
}
/** One layer of the block with the pockets, with the widths written on it. */
const { by } = lay.places![0]!, h = [...layers.keys()].reduce((p, q) => (Math.abs(q - (HI - 3)) < Math.abs(p - (HI - 3)) ? q : p)), px = 18, frame = [by[0] - 25, by[1] - 17, by[0] + 25, by[1] + 17] as const;
const near = (l: Line): boolean => l.a[0] > frame[0] && l.a[0] < frame[2] && l.a[1] > frame[1] && l.a[1] < frame[3], d = drawn(layers.get(h)!.filter(near), frame, px);
writeFileSync(join(out, 'layer.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="${d.width}" height="${d.height + 90}" font-family="Segoe UI, Arial" fill="#111"><rect width="100%" height="100%" fill="#fff"/><text x="14" y="28" font-size="21">Insert pockets, one layer ${(HI - h).toFixed(1)} mm under the top, seen from above</text><g transform="translate(0,40)">${d.body}</g>${pockets.map((p) => `<text x="${(p.x + 25) * px}" y="${(17 - p.y) * px + 47}" font-size="17" font-weight="600" text-anchor="middle">${p.name.replace(' ', '\u00a0')}</text>`).join('')}<text x="14" y="${d.height + 72}" font-size="17">Orange and yellow: walls. Violet: solid filling. Gray: the usual filling of the rest.</text></svg>`);
console.log('room between the gears of the pair, mm:', 2 * G.print.roomMm);
