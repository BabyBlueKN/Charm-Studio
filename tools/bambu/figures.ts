/** Figures to try the slicer on, for the check tools: the parts of a saved figure, or plain shapes. */
import { closeSync, openSync, readFileSync, readSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { paintMark, type FigurePart } from '@charm-studio/bambu3mf';
import { LAYER_LIMITS, LayerReader, type Move, type SlicedPlate } from '@charm-studio/bambu3mf/layers';
import type { FilamentSlot } from '@charm-studio/document';

export type Figure = { name: string; parts: FigurePart[]; filaments: Omit<FilamentSlot, 'id'>[] };
/** The parts of a saved figure, without its purge pieces. */
export function openedFigure(f: string, name: string): Figure {
  const marks = new Map(Array.from({ length: 16 }, (_, i) => [paintMark(i + 1), i + 1])), z = unzipSync(readFileSync(f)), cfg = strFromU8(z['Metadata/model_settings.config']!), set = JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as { filament_ids: string[]; filament_colour: string[] };
  const parts = [...cfg.matchAll(/<object id="(\d+)">([\s\S]*?)<\/object>/g)].map(([, id, body]): FigurePart => {
    const text = strFromU8(z[`3D/Objects/object_${Number(id) - 1}.model`]!), positions = [...text.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].flatMap((m) => [Number(m[1]), Number(m[2]), Number(m[3])]), t = [...text.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"(?: paint_color="([^"]+)")?/g)], head = body!.split('<part')[0]!;
    const brim = /key="brim_width" value="([^"]+)"/.exec(head)?.[1];
    return { name: `part ${id}`, filament: Number(/key="extruder" value="(\d+)"/.exec(body!)![1]), positions, indices: t.flatMap((m) => [Number(m[1]), Number(m[2]), Number(m[3])]), paint: Uint8Array.from(t, (m) => (m[4] ? marks.get(m[4])! : 0)), ...(/key="enable_support" value="0"/.test(head) && { support: false as const }), ...(brim && { brimMm: Number(brim) }) };
  });
  return { name, parts, filaments: set.filament_ids.map((id, i) => { const p = catalog.filaments.find((q) => q.id === id)!, hex = set.filament_colour[i]!.slice(0, 7).toUpperCase(); return slotFor(p, p.colours.find((c) => c.hex[0] === hex) ?? p.colours[0]!); }) };
}
export function readGcode(file: string, seen?: (m: Move) => void): SlicedPlate {
  const r = new LayerReader(LAYER_LIMITS, [], seen), f = openSync(file, 'r'), piece = new Uint8Array(1 << 20);
  for (let n = readSync(f, piece); n > 0; n = readSync(f, piece)) r.push(piece.subarray(0, n));
  closeSync(f);
  return r.end();
}
/** A shape turned about its middle: radius and height of each ring from below, and the filament at a height and a share of the turn (0: that of the part). */
export const lathe = (name: string, rings: readonly [number, number][], ink: (z: number, turn: number) => number, round = 48): FigurePart => {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [];
  for (const [r, z] of rings) for (let k = 0; k < round; k++) positions.push(r * Math.cos((2 * Math.PI * k) / round), r * Math.sin((2 * Math.PI * k) / round), z);
  const add = (a: number, b: number, c: number, z: number, k: number) => { indices.push(a, b, c); paint.push(ink(z, k / round)); };
  rings.slice(1).forEach(([, z], i) => { for (let k = 0; k < round; k++) { const a = i * round + k, b = i * round + ((k + 1) % round), m = (z + rings[i]![1]) / 2; add(a, b, b + round, m, k); add(a, b + round, a + round, m, k); } });
  for (const [end, up] of [[0, false], [rings.length - 1, true]] as const) { const at = positions.length / 3, z = rings[end]![1]; positions.push(0, 0, z); for (let k = 0; k < round; k++) { const a = end * round + k, b = end * round + ((k + 1) % round); if (up) add(a, b, at, z, k); else add(b, a, at, z, k); } }
  return { name, filament: 1, positions, indices, paint };
};
/** A made-up figure 100 mm tall, leaning back a little: a dress, a chin, hair and a hat that are held up from below at most heights. */
export function doll(lean = 0.3): FigurePart {
  const made = lathe('doll', [[22, 0], [23, 4], [19, 14], [21, 17], [15, 27], [17, 30], [9, 45], [12, 56], [4, 61], [4, 64], [11, 68], [15, 76], [13, 84], [19, 86], [19, 88], [9, 92], [2, 100]], () => 1, 96), p = made.positions as number[], [c, s] = [Math.cos(lean), Math.sin(lean)];
  let low = Infinity;
  // Folds in the dress and strands in the hair: no figure is as smooth as a cup.
  for (let i = 0; i < p.length; i += 3) { const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!], fold = 1 + 0.06 * Math.sin(12 * Math.atan2(y, x)); p[i] = x * fold; p[i + 1] = c * y * fold - s * z; p[i + 2] = s * y * fold + c * z; low = Math.min(low, p[i + 2]!); }
  for (let i = 2; i < p.length; i += 3) p[i]! -= low;
  return { ...made, paint: undefined as never };
}
/** Three painted parts of plain shapes: a ball with a cap, a column of two colours, and a flat block with a spot on top. `tips`: instead parts that end in a thin tip, one with a tall one beside it. */
export function plainShapes(tips = false, colours = false): Figure {
  const ball = Array.from({ length: 41 }, (_, i): [number, number] => { const a = -1.2 + (i * 2.7) / 40; return [Math.max(0.5, 28 * Math.cos(a)), 28 * (Math.sin(a) + Math.sin(1.2))]; }), basic = catalog.filaments.find((p) => p.name === 'Bambu PLA Basic')!;
  const parts = [lathe('ball', ball, (z) => (z > 38 ? 2 : 0)), lathe('column', [[14, 0], [14, 45], [9, 50], [9, 70]], (_, turn) => (turn < 0.5 ? 3 : 0)), lathe('flat', [[40, 0], [40, 4], [40, 8], [12, 8]], (z) => (z === 8 ? 2 : 0), 64)];
  if (tips) return { name: 'thin tips', parts: [lathe('needle', [[12, 0], [12, 6], [3, 6.01], ...(colours ? [[1.7, 18] as [number, number]] : []), [0.4, 30]], (z) => (colours && z > 18 ? 2 : 0)), lathe('low cone', [[8, 0], [4.3, 7], [0.6, 14]], (z) => (colours && z > 7 ? 3 : 0)), ...(colours ? [lathe('drum', [[12, 0], [12, 10], [12, 16]], (z) => (z > 10 ? 2 : 0))] : [])], filaments: (colours ? ['Orange', 'Black', 'White'] : ['Orange']).map((c) => slotFor(basic, basic.colours.find((q) => q.name.includes(c)) ?? basic.colours[0]!)) };
  return { name: 'plain shapes', parts, filaments: ['Orange', 'Black', 'White'].map((c, i) => slotFor(basic, basic.colours.find((q) => q.name.includes(c)) ?? basic.colours[i]!)) };
}
