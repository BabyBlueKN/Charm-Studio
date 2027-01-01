/**
 * Print files made from made-up shapes, for comparing the numbers of the Print page with those of Bambu Studio (`numbers-check.ts` slices them, `numbers.test.ts`
 * keeps the estimate near them): one part and many, together, one after another, by color, two to four colors, two printers, two nozzles.
 */
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigureInput, type FigurePart, type FigureResult } from '@charm-studio/bambu3mf';
import { doll, lathe, plainShapes } from './figures';

type Ring = [number, number];
const none = (): number => 0;
const ball = (r: number): Ring[] => Array.from({ length: 31 }, (_, i): Ring => { const a = -0.9 + (i * 2.4) / 30; return [Math.max(0.5, r * Math.cos(a)), r * (Math.sin(a) + Math.sin(0.9))]; });
/** Open at the top, with a wall as thick as `wall`. */
const cup = (r: number, h: number, wall: number): Ring[] => [[r * 0.8, 0], [r, h], [r - wall, h], [r * 0.8 - wall, wall]];
const cone = (r: number, h: number): Ring[] => [[r, 0], [r * 0.6, h * 0.5], [r * 0.25, h]];
const pillar = (r: number, h: number): Ring[] => [[r, 0], [r, h]];
/** Wide on top of a thin stem: it hangs over and needs support. */
const mushroom = (r: number, h: number): Ring[] => [[r * 0.5, 0], [r * 0.4, h * 0.6], [r, h * 0.62], [r * 0.7, h * 0.9], [r * 0.2, h]];
/** A shallow bowl: its wall leans out further and further, with less and less of each line on the one below. */
const shallow: Ring[] = [[10, 0], [14, 5], [21, 10], [30, 15], [28.4, 15], [19.6, 10.4], [12.6, 5.6], [8.6, 1.4]];
/** What the app puts under such a bowl: a ring whose top goes up in level steps, each a little narrower than a line. */
const stairs = (from: number, steps: number, wide: number, high: number): Ring[] => [[from, 0], [from + steps * wide + 2, 0], [from + steps * wide + 2, steps * high], ...Array.from({ length: steps }, (_, i): Ring[] => [[from + (steps - 1 - i) * wide, (steps - i) * high], [from + (steps - 1 - i) * wide, (steps - 1 - i) * high]]).flat().slice(0, -1)];
const of = (name: string, rings: Ring[], filament = 1, ink: (z: number, turn: number) => number = none): FigurePart => ({ ...lathe(name, rings, ink), filament });

/** A post with a level wing on each side, 30 mm long and 20 mm above the plate (the shape comes from the session that checks painted support). */
const wings = (): FigurePart => {
  const ring: Ring[] = [[-5, 0], [5, 0], [5, 20], [35, 20], [35, 24], [-35, 24], [-35, 20], [-5, 20]], n = ring.length, positions = [0, 24].flatMap((y) => ring.flatMap(([x, z]) => [x, y, z])), indices: number[] = [];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; indices.push(i, n + j, j, i, n + i, n + j); }
  for (const [a, b, c] of [[0, 1, 2], [0, 2, 7], [2, 3, 4], [7, 5, 6], [7, 2, 4], [7, 4, 5]] as const) indices.push(a, b, c, n + a, n + c, n + b);
  return { name: 'wings', filament: 1, positions, indices };
};

const basic = catalog.filaments.find((p) => p.name === 'Bambu PLA Basic')!, slots = ['Orange', 'Black', 'White', 'Blue'].map((c, i) => slotFor(basic, basic.colours.find((q) => q.name.includes(c)) ?? basic.colours[i]!));
const many = (count: number, size: number): FigurePart[] => Array.from({ length: count }, (_, i) => { const r = size * (0.7 + 0.1 * (i % 5)); return of(`part ${i + 1}`, [ball(r), pillar(r * 0.6, r * 2.2), cone(r, r * 1.8), cup(r, r * 1.6, 1.6)][i % 4]!); });
const inColors = (parts: FigurePart[], count: number): FigurePart[] => parts.map((p, i) => ({ ...p, filament: 1 + (i % count) }));
/** Colors side by side on every layer, or one above another. */
const halves = (parts: FigurePart[], count: number): FigurePart[] => parts.map((p) => { const { paint: _, ...rest } = p, n = p.indices.length / 3; return { ...rest, paint: Array.from({ length: n }, (_, t) => { const [x, y] = [0, 1].map((k) => (p.positions[3 * p.indices[3 * t]! + k]! + p.positions[3 * p.indices[3 * t + 1]! + k]! + p.positions[3 * p.indices[3 * t + 2]! + k]!) / 3) as [number, number]; return 1 + Math.min(count - 1, Math.floor((count * (Math.atan2(y, x) + Math.PI)) / (2 * Math.PI))); }) }; });

/** A top on a leg. */
export const table = (high: number): FigurePart => of('table', [[7, 0], [7, high - 6], [20, high - 5.99], [20, high]]);
const easy = catalog.filaments.find((p) => p.name === 'Bambu Support For PLA')!, thin = { layer_height: '0.12' };

/** `letsGo`: the support touches the part with a second filament that is made to come off. */
export interface NumberCase { id: string; what: string; letsGo?: boolean; way: Omit<FigureInput, 'title' | 'catalog' | 'presets' | 'filaments'> }
/** The four profiles people choose between on the page, on a whole figure with slopes and on plates by color. */
const profiles = (['N2S', 'N6'] as const).flatMap((printerId) => (['speed', 'balanced', 'quality', 'ultra'] as const).flatMap((k): NumberCase[] => {
  const id = printerId === 'N2S' ? 'a1' : 'x2d', on = `${id.toUpperCase()}, ${k[0]!.toUpperCase()}${k.slice(1)}`, strategy = `figure-${k}` as const;
  return [
    { id: `${id}-${k}-figure`, what: `${on}, a whole figure`, way: { printerId, strategy, parts: [doll()] } },
    { id: `${id}-${k}-by-color`, what: `${on}, 6 parts by color, 3 colors`, way: { printerId, strategy, parts: inColors(many(6, 14), 3), byColour: true } },
  ];
}));
export const NUMBER_CASES: readonly NumberCase[] = [
  { id: 'a1-one', what: 'A1, one part', way: { printerId: 'N2S', parts: [of('ball', ball(22))] } },
  { id: 'a1-many', what: 'A1, 12 parts together', way: { printerId: 'N2S', parts: many(12, 14) } },
  { id: 'a1-tiny', what: 'A1, 16 small parts together', way: { printerId: 'N2S', parts: many(16, 5) } },
  { id: 'a1-by-color', what: 'A1, 12 parts by color, 4 colors', way: { printerId: 'N2S', parts: inColors(many(12, 14), 4), byColour: true } },
  { id: 'a1-two', what: 'A1, 2 colors together', way: { printerId: 'N2S', parts: halves(many(3, 14), 2) } },
  { id: 'a1-mixed', what: 'A1, 6 parts of 3 colors together', way: { printerId: 'N2S', parts: inColors(many(6, 14), 3) } },
  { id: 'a1-turns', what: 'A1, 3 colors, one part after another', way: { printerId: 'N2S', parts: plainShapes().parts, inTurn: true } },
  { id: 'a1-support', what: 'A1, 3 parts with support', way: { printerId: 'N2S', parts: [of('m1', mushroom(20, 36)), of('m2', mushroom(14, 28)), of('m3', mushroom(10, 24))] } },
  { id: 'a1-wings', what: 'A1, level wings with support', way: { printerId: 'N2S', parts: [wings()] } },
  { id: 'a1-bowl', what: 'A1, a shallow bowl', way: { printerId: 'N2S', parts: [{ ...of('bowl', shallow), support: false }] } },
  { id: 'a1-steps', what: 'A1, support of our own with a top of small steps', way: { printerId: 'N2S', parts: [of('stairs', stairs(10, 60, 0.34, 0.2))], own: { wall_loops: '1', top_shell_layers: '2', bottom_shell_layers: '1', sparse_infill_density: '10%', ironing_type: 'top' } } },
  { id: 'a1-fine-one', what: 'A1, 0.2 mm nozzle, one part', way: { printerId: 'N2S', nozzleMm: 0.2, parts: [of('ball', ball(12))] } },
  { id: 'a1-fine-many', what: 'A1, 0.2 mm nozzle, 10 parts together', way: { printerId: 'N2S', nozzleMm: 0.2, parts: many(10, 7) } },
  { id: 'a1-fine-two', what: 'A1, 0.2 mm nozzle, 2 colors together', way: { printerId: 'N2S', nozzleMm: 0.2, parts: halves(many(2, 8), 2) } },
  { id: 'a1-figure', what: 'A1, a whole figure held up all the way', way: { printerId: 'N2S', parts: [doll()], own: thin } },
  { id: 'x2d-one', what: 'X2D, one part', way: { printerId: 'N6', parts: [of('ball', ball(22))] } },
  { id: 'x2d-many', what: 'X2D, 12 parts together', way: { printerId: 'N6', parts: many(12, 14) } },
  { id: 'x2d-by-color', what: 'X2D, 12 parts by color, 4 colors', way: { printerId: 'N6', parts: inColors(many(12, 14), 4), byColour: true } },
  { id: 'x2d-two', what: 'X2D, 2 colors together', way: { printerId: 'N6', parts: halves(many(3, 14), 2) } },
  { id: 'x2d-four', what: 'X2D, 4 colors together', way: { printerId: 'N6', parts: halves(many(2, 14), 4) } },
  { id: 'x2d-turns', what: 'X2D, 3 colors, one part after another', way: { printerId: 'N6', parts: plainShapes().parts, inTurn: true } },
  { id: 'x2d-fine-many', what: 'X2D, 0.2 mm nozzle, 10 parts together', way: { printerId: 'N6', nozzleMm: 0.2, parts: many(10, 7) } },
  { id: 'x2d-fine-three', what: 'X2D, 0.2 mm nozzle, 3 colors together', way: { printerId: 'N6', nozzleMm: 0.2, parts: halves(many(2, 8), 3) } },
  { id: 'h3c-leg', what: 'H3C, a high top on a thin leg', way: { printerId: 'N10', parts: [table(60)] } },
  { id: 'h3c-figure', what: 'H3C, a whole figure held up all the way', way: { printerId: 'N10', parts: [doll()], own: thin } },
  { id: 'h3c-figure-easy', what: 'H3C, the same with support that is made to come off', letsGo: true, way: { printerId: 'N10', parts: [doll()], own: thin } },
  ...profiles,
];
/** With `layoutOnly` nothing is written: only the numbers. */
export function madeCase(c: NumberCase, layoutOnly = false): Extract<FigureResult, { ok: true }> {
  const r = buildFigureProject({ title: c.id, catalog, presets, filaments: c.letsGo ? [slots[0]!, slotFor(easy, easy.colours[0]!)] : slots.slice(0, c.way.printerId === 'N10' ? 1 : slots.length), ...(c.letsGo && { touch: 2 }), ...c.way, estimate: true, layoutOnly });
  if (!r.ok) throw new Error(`${c.id}: ${r.issues.map((i) => i.message).join(' ')}`);
  return r;
}

/** Parts that get our smooth support by themselves: what it adds to the plate is the file with it less the file without it. */
export const SUPPORT_CASES: readonly { id: string; what: string; printerId: string; part: () => FigurePart }[] = [
  { id: 'a1-disk', what: 'A1, a wide disk on a stem', printerId: 'N2S', part: () => of('disk', [[5, 0], [5, 13], [17, 13], [17, 17]]) },
  { id: 'a1-hem', what: 'A1, a narrow hem round a pillar', printerId: 'N2S', part: () => of('hem', [[10, 0], [10, 12], [11.5, 12], [11.5, 14], [10, 14], [10, 18]]) },
  { id: 'a1-wings', what: 'A1, a level wing on each side', printerId: 'N2S', part: wings },
  { id: 'a1-bowl', what: 'A1, a shallow bowl', printerId: 'N2S', part: () => of('bowl', shallow) },
  { id: 'x2d-wings', what: 'X2D, a level wing on each side', printerId: 'N6', part: wings },
];
/** One of them as a print file, with the support or without it. */
export const supportCase = ({ id, printerId, part }: (typeof SUPPORT_CASES)[number], on: boolean, layoutOnly = false): Extract<FigureResult, { ok: true }> => {
  const r = buildFigureProject({ title: id, catalog, presets, printerId, filaments: [slots[0]!], parts: [{ ...part(), noSlicer: true, ...(!on && { own: { own_cradle: '0' } }) }], estimate: true, ...(layoutOnly && { layoutOnly }) });
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join(' '));
  return r;
};
