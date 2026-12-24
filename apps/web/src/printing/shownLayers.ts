/**
 * From the lines of a sliced plate (packages/bambu3mf/src/layers.ts) to what the Print page draws and says of it (W-65): the kinds in a few
 * groups with plain names, flat arrays that go to the graphics card as they are, and what is thrown away. Runs in the worker.
 */
import { LINE_KINDS, type LineKind, type SlicedPlate } from '@charm-studio/bambu3mf/layers';
import type { LinesShown } from '@charm-studio/render';
import type { Fault } from './lookFor';

/** In the order they are listed. A line has the number of its place here. */
export const LINE_GROUPS = ['outside', 'inside', 'air', 'skin', 'filling', 'support', 'tower', 'piece', 'brim', 'other'] as const;
export type LineGroup = (typeof LINE_GROUPS)[number];
const GROUP_OF: Readonly<Record<LineKind, LineGroup>> = {
  other: 'other', 'outer-wall': 'outside', 'inner-wall': 'inside', overhang: 'air', bridge: 'air', top: 'skin', bottom: 'skin', ironing: 'skin', solid: 'filling', filling: 'filling', gap: 'filling',
  support: 'support', 'support-top': 'support', brim: 'brim', tower: 'tower', piece: 'piece',
};
/** What is hidden inside a part once the next layer is on it. */
const HIDDEN: ReadonlySet<LineGroup> = new Set(['inside', 'filling']);
/** With more lines than this only what is seen from outside is drawn while something moves. */
export const LARGE_PLATE = 2_500_000;

/** Grams that end in the bin, by the slicer's total. `flushed`: out of the nozzle at changes of filament. */
export interface Thrown { flushed: number; tower: number; piece: number; support: number; brim: number }
/** What is needed to work out what fewer filaments would save (`print/fewer.ts`). Grams by the slicer's total. */
export interface Changing {
  /** The filaments of each layer, in the order they begin. */
  order: number[][];
  /** The same for each part by itself: what it would be on a plate of its own. Layers without it are left out. */
  parts: number[][][];
  /** Flushed at a change from one filament to another, on average. */
  flushes: { from: number; to: number; count: number; grams: number }[];
  /** For one change; and for all lines of the tower and the purge pieces. */
  changeSeconds: number;
  binSeconds: number;
}
/** What Bambu Studio warned of while slicing, as one of these words (tools/slicer.ts). `other`: something that is not known here. */
export const SLICER_WORDS = ['floating', 'leans-out', 'empty-layer', 'unsupported', 'other'] as const;
export type SlicerWord = (typeof SLICER_WORDS)[number];
export interface ShownLayer { /** Top of the layer above the plate, mm. */ z: number; /** Its lines, up to but without `to`. */ from: number; to: number }
export interface ShownPlate {
  layers: ShownLayer[];
  count: number;
  lines: LinesShown;
  /** Of a large plate also: the lines that are seen from outside, and how many of them there are up to each layer. */
  outside: { lines: LinesShown; to: Uint32Array } | null;
  /** Around all lines, mm. */
  box: { min: [number, number, number]; max: [number, number, number] };
  groups: LineGroup[];
  /** Those that print something. `at`: the number its lines have. */
  filaments: { at: number; type: string; colour: string; grams: number }[];
  /** As the slicer says. */
  seconds: number;
  grams: number;
  slicerLayers: number;
  changes: number;
  thrown: Thrown;
  changing: Changing;
  /** Parts are printed one after another: the height starts again with each. */
  inTurn: boolean;
  /** Names of kinds of line that are not known here. */
  unknown: string[];
  /** What may go wrong: from the layers (`lookFor.ts`), and in the slicer's words. */
  faults: Fault[];
  /** Something lies on our own support (`Looked`). */
  sinks: boolean;
  words: SlicerWord[];
}
/** The filaments of each layer for each part by itself, in the order they begin. */
function byPart(p: SlicedPlate): number[][][] {
  const all: number[][][] = p.parts.map(() => []);
  for (const l of p.layers) {
    const here = new Map<number, number[]>();
    for (let i = l.from; i < l.to; i++) {
      if (GROUP_OF[LINE_KINDS[p.kind[i]!]!] === 'tower' || GROUP_OF[LINE_KINDS[p.kind[i]!]!] === 'piece') continue;
      const list = here.get(p.part[i]!), f = p.filament[i]!;
      if (!list) here.set(p.part[i]!, [f]);
      else if (list.at(-1) !== f && !list.includes(f)) list.push(f);
    }
    for (const [k, list] of here) all[k]!.push(list);
  }
  return all.filter((q, k) => p.parts[k] !== 0 && q.length > 0);
}

export function showPlate(p: SlicedPlate, large = LARGE_PLATE): ShownPlate {
  const n = p.count, z = new Float32Array(n), size = new Uint16Array(2 * n), look = new Uint8Array(4 * n), group = LINE_KINDS.map((k) => LINE_GROUPS.indexOf(GROUP_OF[k])), hidden = LINE_GROUPS.map((g) => HIDDEN.has(g));
  const min: [number, number, number] = [Infinity, Infinity, 0], max: [number, number, number] = [-Infinity, -Infinity, 0], used = new Set<number>(), few = n > large, upTo = new Uint32Array(few ? p.layers.length : 0);
  let seen = 0;
  p.layers.forEach((l, k) => {
    max[2] = Math.max(max[2], l.z);
    for (let i = l.from; i < l.to; i++) {
      const g = group[p.kind[i]!]!, f = p.filament[i]!;
      z[i] = l.z;
      size[2 * i] = p.width[i]!;
      size[2 * i + 1] = p.height[i]!;
      look[4 * i] = g;
      look[4 * i + 1] = f;
      if (!hidden[g]) seen++;
      used.add(g);
      for (let a = 0; a < 4; a++) {
        const v = p.xy[4 * i + a]!, k2 = a & 1;
        if (v < min[k2]!) min[k2] = v;
        if (v > max[k2]!) max[k2] = v;
      }
    }
    if (few) upTo[k] = seen;
  });
  const lines: LinesShown = { xy: p.xy, z, size, look };
  let outside: ShownPlate['outside'] = null;
  if (few) {
    const o: LinesShown = { xy: new Float32Array(4 * seen), z: new Float32Array(seen), size: new Uint16Array(2 * seen), look: new Uint8Array(4 * seen) };
    for (let i = 0, m = 0; i < n; i++) {
      if (hidden[look[4 * i]!]) continue;
      for (let a = 0; a < 4; a++) { o.xy[4 * m + a] = p.xy[4 * i + a]!; o.look[4 * m + a] = look[4 * i + a]!; }
      o.z[m] = z[i]!;
      o.size[2 * m] = size[2 * i]!;
      o.size[2 * m + 1] = size[2 * i + 1]!;
      m++;
    }
    outside = { lines: o, to: upTo };
  }
  // The slicer's total is the one that is shown; ours, a little less, only divides it.
  const ours = p.filaments.reduce((s, f) => s + f.grams, 0), scale = p.slicerGrams > 0 && ours > 0 ? p.slicerGrams / ours : 1;
  const of = (g: LineGroup): number => scale * p.kindGrams.reduce((s, v, k) => (GROUP_OF[LINE_KINDS[k]!] === g ? s + v : s), 0);
  return {
    layers: p.layers.map(({ z: top, from, to }) => ({ z: top, from, to })), count: n, lines, outside, box: { min, max },
    groups: LINE_GROUPS.filter((_, g) => used.has(g)),
    filaments: p.filaments.flatMap(({ type, colour, grams }, at) => (grams > 0 ? [{ at, type, colour, grams: scale * grams }] : [])),
    seconds: p.seconds, grams: p.slicerGrams || ours, slicerLayers: p.slicerLayers, changes: p.layers.reduce((s, l) => s + l.changes, 0),
    thrown: { flushed: scale * p.layers.reduce((s, l) => s + l.flushedGrams, 0), tower: of('tower'), piece: of('piece'), support: of('support'), brim: of('brim') },
    changing: { order: p.layers.map((l) => l.order), parts: byPart(p), flushes: p.flushes.map((f) => ({ ...f, grams: scale * f.grams })), changeSeconds: p.changeSeconds, binSeconds: p.kindSeconds.reduce((s, v, k) => (LINE_KINDS[k] === 'tower' || LINE_KINDS[k] === 'piece' ? s + v : s), 0) },
    inTurn: p.layers.some((l, k) => k > 0 && l.z < p.layers[k - 1]!.z - 0.001), unknown: p.unknown, faults: [], sinks: false, words: [],
  };
}
/** Everything in it that a worker can hand over instead of copying. */
export const buffersOf = ({ lines, outside }: ShownPlate): ArrayBuffer[] => [lines, ...(outside ? [outside.lines] : [])].flatMap((l) => [l.xy, l.z, l.size, l.look].map((a) => a.buffer as ArrayBuffer)).concat(outside ? [outside.to.buffer as ArrayBuffer] : []);
