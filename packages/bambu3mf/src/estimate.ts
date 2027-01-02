/**
 * About how long plates take and what they weigh, before anything is sliced (W-65, slices 5 and 7): for choosing between print orders and
 * profiles. Worked out from what goes into the file: every layer of every part is cut once, and its walls, solid layers and filling are laid at the
 * speeds, flows and accelerations of the profile. What cannot be read from a profile is in `printEstimateDefaults`, fitted to sliced files
 * (tools/bambu/estimate-check.ts). The slicer's own figures replace these as soon as there are any.
 */
import { isPrinted } from './finalJob';
import { topsOfProfile } from './shapeLayers';
import { printEstimateDefaults as E, toolChangeDefaults as T } from '@charm-studio/defaults';
import { levelSteps } from './levelSteps';
import { boundsOf, farFrom, gridOf, outsideOf, sectionAt } from './hold';
import { toolTower } from './toolTower';
import { gyroid, paced, piecesOf, stretch, type Piece } from './pace';
import type { Config, Mesh, ObjectInput, PlateInput } from './writer';

export interface PlateEstimate {
  seconds: number;
  /** All filament, and what of it ends in the bin: flushed, tower, purge pieces, support, brim. */
  grams: number;
  binGrams: number;
  /** It has support from the slicer. */
  support: boolean;
  /** What each filament gives, g, with what is thrown away: in the order of the filaments. */
  each: number[];
  /** Changes of filament. */
  changes: number;
  /** Of these, the ones that only go over to the other nozzle of a printer with two, whose filament is there already: nothing is flushed. */
  swaps: number;
  /** What all changes take together: cutting, loading and flushing, and what is laid on the prime tower after them. */
  changeSeconds: number;
  /** All that the plate takes only because it has several filaments, tower and purge pieces included: what a person is told that the changes cost. The grams are in `binGrams` too. */
  waste: { seconds: number; grams: number };
  /** Where that comes from: for each object that needs a change, by whole mm above its plate. What the changes on a layer take is shared by the objects by how much each adds to the filaments that the layer needs (`shares`). */
  causes: ChangeCause[];
}
/** `object`: its place among all objects. `ofMm`: how high it is. */
export interface ChangeCause { object: number; mm: number; ofMm: number; changes: number; seconds: number }
/**
 * What each object has to do with the changes on a layer, 1 together. `who`: the filaments of each as bits. A layer needs one change less than it has filaments, so a filament counts for
 * those that have it in equal parts, and the one that is there anyway is taken off all of them: an object whose one filament the others need too adds nothing, and two that are alike add the same.
 */
export function shares(who: readonly number[]): number[] {
  const at = who.map((u) => bits(u).reduce((n, f) => n + 1 / who.filter((w) => w & (1 << f)).length, 0) - 1 / who.length), sum = at.reduce((n, v) => n + Math.max(0, v), 0);
  // One filament on the whole layer: the change is to it.
  return at.map((v) => (sum > 1e-9 ? Math.max(0, v) / sum : 1 / who.length));
}
export interface EstimateFilament { hex: string; gramsPerCm3: number; /** The most it can flow, mm³/s. */ flow: number; /** The same with the second nozzle, where that is another: a quarter with 0.2 mm on an X2D. */ secondFlow?: number; /** A layer that takes less is slowed down, s. */ coolSeconds: number; /** Goes onto the prime tower after a change, mm³. */ primeMm3: number }
export interface EstimateInput {
  objects: readonly ObjectInput[];
  plates: readonly PlateInput[];
  /** Of the whole project: machine and profile, with what was changed. */
  settings: Readonly<Config>;
  filaments: readonly EstimateFilament[];
}
/** Each filament has a tool of its own, one of them at a time on the head (Bambu Lab H3C): nothing is cut, loaded or flushed at a change. */
const hasTools = (settings: Readonly<Config>): boolean => first(settings.handle_hotend_as_extruder) === '1';
/** From one filament to another as the file says it (`flush_volumes_matrix`), so that what is shown is what is printed; worked out from the colours where it says nothing, or 0. Each nozzle has amounts and a multiplier of its own. */
function flushFrom(settings: Readonly<Config>, filaments: readonly EstimateFilament[], two: boolean): Flush {
  if (hasTools(settings)) return () => 0;
  const n = filaments.length, matrix = [settings.flush_volumes_matrix ?? []].flat().map(Number), times = [settings.flush_multiplier ?? '1'].flat().map(Number);
  const said = n > 1 && matrix.length >= n * n && matrix.every(Number.isFinite), of = (a: number, b: number, nozzle: number): number | undefined => matrix[nozzle * n * n + (a - 1) * n + b - 1];
  // An A1 pulls the filament back before it cuts it, and what it pulled back goes in first: that much less comes out. With two nozzles it does not count so (read from the G-code of both).
  const back = !two && first(settings.enable_long_retraction_when_cut) === '2' && first(settings.filament_long_retractions_when_cut) === '1' ? num(settings.filament_retraction_distances_when_cut, 0) * Math.PI * (num(settings.filament_diameter, 1.75) / 2) ** 2 : 0;
  return (a, b, nozzle = 0) => (said && Math.max(0, (of(a, b, nozzle) ?? of(a, b, 0))! * ((times[nozzle] ?? times[0]) || 1) - back)) || flushed(filaments[a - 1], filaments[b - 1], two);
}

const first = (v: unknown): string => String(Array.isArray(v) ? v[0] : v ?? '');
const num = (v: unknown, or: number): number => { const n = Number.parseFloat(first(v)); return Number.isFinite(n) ? n : or; };
/** A setting of a layer: of its range, its object, or the project. `second`: for the second nozzle, which has speeds of its own. */
interface Of { (key: string, or: number, second?: boolean): number; /** As it is written, for the first nozzle. */ text: (key: string) => string }
/** A share of another speed, as "80%". */
const shareOf = ({ of }: { of: Of }, key: string, second: boolean): number => (of.text(key).endsWith('%') ? of(key, 100, second) / 100 : 1);
const reader = (...from: readonly (Readonly<Config> | undefined)[]): Of => {
  // Where the lists of a printer with two nozzles begin for the second one.
  const ids = from.find((s) => s?.print_extruder_id !== undefined)?.print_extruder_id, at = Array.isArray(ids) ? Math.max(0, ids.indexOf('2')) : 0;
  const text = (key: string): string => first(from.find((s) => s?.[key] !== undefined)?.[key]);
  return Object.assign((key: string, or: number, second?: boolean): number => { for (const s of from) if (s && s[key] !== undefined) { const v = s[key]; return num(second && Array.isArray(v) ? v[at] ?? v : v, or); } return or; }, { text });
};

type Pair = readonly [Float64Array, Float64Array];
/** What one part puts on its layers. */
interface Work {
  /** Top of each layer. */
  tops: number[];
  /** Filaments of each layer, as bits. */
  uses: Uint32Array;
  /** For the lines themselves, without the least time of a layer; with the first nozzle and with the second. */
  seconds: Pair;
  /** What is lost getting up to speed, at the usual speeds. */
  starts: Pair;
  /** All lines, mm: when a layer is slowed down to cool, it is not below the least speed. */
  long: Float64Array;
  /** For the moves between the lines. */
  between: Float64Array;
  /** What going round the walls adds to them, on the way to every island of a layer; and how much of it one such way takes. Nothing for the first one of a layer: the head is there. */
  detour: Float64Array;
  detourOne: number;
  /** How much outline each filament has on each layer. */
  ink: Float64Array[];
  mm3: Float64Array;
  /** Interior available to filling modifiers after walls and solid skin, per layer. */
  sparseMm3: Float64Array;
  /** Of all layers, by filament. */
  byFilament: Float64Array;
  /** What support takes for the space under what has to be held up, and for its area seen from below, both mm³. */
  supportMm3: number;
  supportMm2: number;
  /** Of both, what stands under level faces it touches: long lines there and back, not small round branches. */
  supportEvenMm3: number;
  /** Of it, what stands under level places in thick layers of its own (`levelOwn`). */
  supportOwnMm3: number;
  /** How high support reaches, and how much of what it holds is there: by layers. */
  heldAt: Float64Array;
  /** Flat rings round what stands on the plate, mm². */
  brimMm2: number;
}

/** The layers of an object; `heightMm`: the top of all that is printed in it, also of posts, feet and purge pieces. */
function topsOf(o: ObjectInput, of: Of, heightMm: number): { top: number; h: number; of: Of }[] {
  const out: { top: number; h: number; of: Of }[] = [], usual = of('layer_height', 0.2), start = of('initial_layer_print_height', usual), at = (z: number): Of => { const r = o.ranges.find((q) => z >= q.minZ - 1e-6 && z < q.maxZ - 1e-6); return r ? Object.assign((k: string, or: number, second?: boolean) => (r.settings[k] !== undefined ? num(r.settings[k], or) : of(k, or, second)), { text: (k: string) => (r.settings[k] !== undefined ? first(r.settings[k]) : of.text(k)) }) : of; };
  // Bambu Studio drops a list of heights that ends anywhere but at the top of the object, and prints all of it in its usual layers.
  const list = o.layers?.split(';').map(Number);
  if (list && Math.abs(list.at(-2)! - heightMm) < E.listEndsMm && Math.abs(list[1]! - start) < 1e-6) { let z = 0; for (const top of topsOfProfile(o.layers!, start, heightMm)) { out.push({ top, h: top - z, of: at(z) }); z = top; } return out; }
  for (let z = 0; ;) {
    const here = at(z), h = z ? here('layer_height', usual) : start;
    if (!(h > 0) || (z && z + h / 2 > heightMm)) return out;
    out.push({ top: z += h, h, of: here });
  }
}

const flowOf = (f: EstimateFilament | undefined, nozzle: number): number => (nozzle ? f?.secondFlow : undefined) ?? f?.flow ?? 12;
/** What a line `w` wide fills of its width in a layer `h` high: its sides are round, as the slicer has it. */
const filled = (w: number, h: number): number => w - h * (1 - Math.PI / 4);
/** The edges between faces of two filaments, as places of their ends in the positions. Such an edge crosses a layer where its outline goes over from one colour to the other. */
function seams({ positions: p, indices: t, paint }: Pick<Mesh, 'positions' | 'indices'> & { paint?: ArrayLike<number> }, filament: number): [number, number][] {
  if (!paint) return [];
  // Only the few corners with two colours are looked at closer.
  const n = p.length / 3, ink = new Uint8Array(n), mixed = new Uint8Array(n), open = new Map<number, number>(), out: [number, number][] = [];
  for (let i = 0; i < t.length; i++) { const f = paint[Math.floor(i / 3)] || filament, v = t[i]!; if (!ink[v]) ink[v] = f; else if (ink[v] !== f) mixed[v] = 1; }
  for (let i = 0; i < t.length; i++) {
    const a = t[i]!, b = t[i % 3 === 2 ? i - 2 : i + 1]!, f = paint[Math.floor(i / 3)] || filament;
    if (!mixed[a] || !mixed[b]) continue;
    const key = Math.min(a, b) * n + Math.max(a, b), had = open.get(key);
    if (had === undefined) open.set(key, f); else { open.delete(key); if (had !== f) out.push([3 * a, 3 * b]); }
  }
  return out;
}

/** Of a triangle that was painted with support (`paint_supports`, see io/trianglePaint.ts), the shares with support and without it. */
const painted = new Map<string, readonly [here: number, none: number]>();
function sharesOf(mark: string): readonly [here: number, none: number] {
  const known = painted.get(mark);
  if (known) return known;
  const out: [number, number] = [0, 0], left = [1];
  for (let i = mark.length - 1; i >= 0 && left.length; i--) {
    const d = parseInt(mark[i]!, 16), share = left.pop()!, cuts = d & 3, what = d >> 2;
    // Cut in two, three or four: about as large each, which is near enough.
    if (cuts) for (let k = 0; k <= cuts; k++) left.push(share / (cuts + 1)); else if (what === 1 || what === 2) out[what - 1]! += share;
  }
  if (painted.size > 5000) painted.clear();
  painted.set(mark, out);
  return out;
}
const UNPAINTED = [0, 0] as const;
/**
 * Shells of a mesh that reach into each other are one solid to the slicer: what of the outline lies inside another shell is not printed, and what two of them
 * share is printed once. Looked at along lines across some of the layers; `edge` and `area` are the shares that are left, just 1 where nothing overlaps.
 * `pieces`: how many there are that do not touch, since the nozzle goes from each to the next. `loops`: the outlines as the nozzle follows them, for the time their bends
 * take; `runs`: how wide the solid is along the lines across, widest first, for how long the lines of the filling are.
 */
interface Seen { edge: number; area: number; pieces: number; /** All outlines, and those with room for a second wall. */ all: Piece[][]; loops: Piece[][]; /** Outlines round solids, less those of holes: by so many times 2 pi each line further in is shorter for every mm. */ turns: number; /** How often they turn half round, at least twice each. */ halfTurns: number; /** Outlines with room for a second wall beside the first, others, and those with room for a filling. */ roomy: number; thin: number; islands: number; /** Of the outlines round solids, how long they are and how many. */ runs: number[] }
/** How often an outline turns half round, to and fro, looked at in steps of so many mm. */
function halfTurnsOf(points: readonly number[]): number {
  let x = points[0]!, y = points[1]!, dx = 0, dy = 0, sum = 0;
  for (let q = 2; q < points.length; q += 2) {
    const ex = points[q]! - x, ey = points[q + 1]! - y, long = Math.hypot(ex, ey);
    if (long < E.turnMm) continue;
    if (dx || dy) sum += Math.abs(Math.atan2(dx * ey - dy * ex, dx * ex + dy * ey));
    dx = ex / long; dy = ey / long; x = points[q]!; y = points[q + 1]!;
  }
  return Math.max(2, sum / Math.PI);
}
const ASLANT = { cos: Math.cos((E.overlap.aslantDeg * Math.PI) / 180), sin: Math.sin((E.overlap.aslantDeg * Math.PI) / 180) };
class Joined {
  private readonly every: number;
  private readonly rows = new Map<number, { x: number; turn: number; long: number; of: number }[]>();
  /** The corners of the outlines of a layer, by their places, and which hang together. */
  private readonly corners = new Map<number, { at: Map<number, number>; up: number[]; xy: number[]; lines: number[] }>();
  static top(up: number[], i: number): number { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; }
  constructor(private readonly layers: number, private readonly fit: number, private readonly arcs: boolean, /** An outer and an inner wall side by side, mm. */ private readonly walls: number) { this.every = Math.max(1, Math.floor(layers / E.overlap.layers)); }
  /** A piece of the outline of layer k, with the solid on its left. */
  add(k: number, x0: number, y0: number, x1: number, y1: number, long: number): void {
    if (k % this.every) return;
    let c = this.corners.get(k / this.every);
    if (!c) this.corners.set(k / this.every, (c = { at: new Map(), up: [], xy: [], lines: [] }));
    const { at, up, xy, lines } = c;
    const corner = (x: number, y: number): number => { const key = Math.round(x * 100) * 4194304 + Math.round(y * 100), had = at.get(key); if (had !== undefined) return had; at.set(key, up.length); up.push(up.length); xy.push(x, y); return up.length - 1; };
    const start = corner(x0, y0), end = corner(x1, y1), of = Joined.top(up, start);
    if (start !== end) lines.push(start, end);
    up[of] = Joined.top(up, end);
    // The lines across lie aslant, as those of a filling do: along x they would never meet a wall that runs that way.
    const turned = (x: number, y: number): [number, number] => [x * ASLANT.cos + y * ASLANT.sin, y * ASLANT.cos - x * ASLANT.sin], [a0, b0] = turned(x0, y0), [a1, b1] = turned(x1, y1);
    const gap = E.overlap.rowMm, lo = Math.ceil(Math.min(b0, b1) / gap - 0.5), hi = Math.ceil(Math.max(b0, b1) / gap - 0.5), rise = Math.abs(b1 - b0);
    for (let r = lo; r < hi; r++) {
      const key = (k / this.every) * 65536 + r + 32768, row = this.rows.get(key) ?? [];
      row.push({ x: a0 + (((r + 0.5) * gap - b0) / (b1 - b0)) * (a1 - a0), turn: b1 > b0 ? -1 : 1, long: Math.min(10, long / rise), of });
      this.rows.set(key, row);
    }
  }
  /** The lines of a layer one after another, as far as they hang together. */
  private loops(i: number, pieces: number): Omit<Seen, 'edge' | 'area' | 'pieces' | 'runs'> {
    const { xy, lines } = this.corners.get(i) ?? { xy: [], lines: [] }, from = new Map<number, number[]>(), all: Piece[][] = [], loops: Piece[][] = [];
    let outside = 0;
    let turns = 0, halfTurns = 0, roomy = 0, thin = 0, islands = 0;
    for (let q = 0; q < lines.length; q += 2) { const had = from.get(lines[q]!); if (had) had.push(lines[q + 1]!); else from.set(lines[q]!, [lines[q + 1]!]); }
    for (const start of from.keys()) while (from.get(start)!.length) {
      const points: number[] = [xy[2 * start]!, xy[2 * start + 1]!];
      for (let at = start; ;) { const next = from.get(at)?.pop(); if (next === undefined) break; points.push(xy[2 * next]!, xy[2 * next + 1]!); at = next; }
      let twice = 0, around = 0;
      for (let q = 2; q < points.length; q += 2) { twice += points[q - 2]! * points[q + 1]! - points[q]! * points[q - 1]!; around += Math.hypot(points[q]! - points[q - 2]!, points[q + 1]! - points[q - 1]!); }
      // Twice the area by the length of the outline: how wide a strip is, or half as wide as a disc is.
      const wide = around ? twice / around : 0, room = wide < 0 || wide > this.walls;
      // A sliver where two shells cross: the slicer closes such gaps, and lays no line that thin.
      if (Math.abs(wide) < E.sliverMm) continue;
      turns += Math.sign(twice);
      if (room) halfTurns += halfTurnsOf(points);
      if (twice > 0) outside++;
      if (room) roomy++; else thin++;
      if (wide > 2 * this.walls) islands++;
      const line = piecesOf(points, this.fit, this.arcs);
      all.push(line);
      if (room) loops.push(line);
    }
    // Shells that reach into each other have one outline and not each its own: so many of them are left.
    const apart = Math.min(1, pieces / Math.max(1, outside));
    return { all, loops, turns: turns - (1 - apart) * outside, halfTurns: halfTurns * apart, roomy: roomy * apart, thin: thin * apart, islands: islands * apart };
  }
  /** For every layer, from the nearest one that was looked at. */
  shares(): Seen[] {
    const sums = Array.from({ length: Math.ceil(this.layers / this.every) }, () => ({ edge: 0, seen: 0, area: 0, once: 0, runs: [] as number[] }));
    for (const [key, row] of this.rows) {
      const at = Math.floor(key / 65536), sum = sums[at]!, { up } = this.corners.get(at)!;
      // Where two shells only touch, the next one begins before the last one ends.
      row.sort((a, b) => a.x - b.x || b.turn - a.turn);
      let deep = 0, begun = 0;
      row.forEach(({ x, turn, long, of }, i) => {
        // Within a solid stretch all outlines belong together.
        if (deep > 0) up[Joined.top(up, of)] = Joined.top(up, row[i - 1]!.of);
        const was = deep, wide = (row[i + 1]?.x ?? x) - x;
        deep += turn;
        if (was <= 0 && deep > 0) begun = x; else if (was > 0 && deep <= 0) sum.runs.push(x - begun);
        sum.edge += long;
        if (was > 0 !== deep > 0) sum.seen += long;
        if (deep > 0) { sum.area += deep * wide; sum.once += wide; }
      });
    }
    const pieces = sums.map((_, i) => this.corners.get(i)?.up.reduce((n, v, k) => n + (v === k ? 1 : 0), 0) ?? 1), found = sums.map((s, i): Seen => ({ edge: s.edge ? s.seen / s.edge : 1, area: s.area ? s.once / s.area : 1, pieces: pieces[i]!, ...this.loops(i, pieces[i]!), runs: s.runs.sort((a, b) => b - a) }));
    return Array.from({ length: this.layers }, (_, k) => found[Math.min(sums.length - 1, Math.round(k / this.every))]!);
  }
}

/** The ring round the foot that keeps a part on the plate, mm², where one was asked for: once where the rings of two feet meet, and not in a hole the foot closes all round, unless that was asked for too. Not the kind the slicer decides on by itself. */
function brimOf(of: Of, solids: readonly Mesh[], points: ObjectInput['ears'] = []): number {
  const w = of('brim_width', 0), type = of.text('brim_type');
  if (type === 'brim_ears' && points.length) {
    // Round each point as far as it reaches, outside of what stands there.
    const { lo, hi } = boundsOf(solids), far = Math.max(...points.map((p) => p[3])), g = gridOf(lo, hi, far + 1, Math.max(E.brim.cellMm, Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!) / E.brim.mostCells)), on = sectionAt(solids, lo[2]! + E.brim.atMm, g), open = outsideOf(on, g), lies = new Uint8Array(on.length);
    for (const r of new Set(points.map((p) => p[3]))) {
      const at = new Set(points.filter((p) => p[3] === r).map((p) => Math.floor((p[1] - g.y0) / g.cell) * g.w + Math.floor((p[0] - g.x0) / g.cell)));
      farFrom((k) => at.has(k), g).forEach((mm, k) => { if (mm <= r && !on[k] && open[k]) lies[k] = 1; });
    }
    return lies.reduce((n, v) => n + v, 0) * g.cell ** 2;
  }
  if (!(w > 0) || !/outer/.test(type)) return 0;
  const { lo, hi } = boundsOf(solids), g = gridOf(lo, hi, w + 1, Math.max(E.brim.cellMm, Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!) / E.brim.mostCells)), on = sectionAt(solids, lo[2]! + E.brim.atMm, g);
  const open = /inner/.test(type) ? null : outsideOf(on, g);
  return farFrom((k) => !!on[k], g).reduce((n, mm, k) => (on[k] || (open && !open[k]) || mm > w ? n : n + 1), 0) * g.cell ** 2;
}
/**
 * How much of the walls there is room for: a strip narrower than one line gets none, one too narrow for a second loop only the outer one, and what is left between is
 * closed with a thin line of its own. `outer`, `inner`: shares of the lines as the outline asks for them; `gap`: share of the area. `edgeMm`: of the outline; `wo`, `fo`,
 * `fi`: the outer line, and how far apart outer and inner lines lie. A line across a strip is seldom square to it, so the widths across are taken down by as much on average.
 */
function roomFor({ runs }: Seen, edgeMm: number, wo: number, fo: number, fi: number, loops: number, varied: boolean): { outer: number; inner: number; gap: number } {
  const all = { outer: 1, inner: 1, gap: 0 };
  if (!runs.length || !(edgeMm > 0)) return all;
  const aslant = Math.max(1, edgeMm / (2 * runs.length * E.overlap.rowMm));
  let area = 0, one = 0, more = 0, gap = 0;
  for (const run of runs) {
    const wide = run / Math.sqrt(aslant), second = wo + fo + 2 * fi;
    area += run;
    if (varied) {
      // Lines as wide as it takes: one alone in a thin strip, then two and more, and nothing left between them.
      if (wide < E.thinnestMm) continue;
      const lines = Math.min(2 * loops, wide < 2 * E.squeeze * fo ? 1 : 2 + Math.max(0, Math.round((wide - 2 * fo) / fi)));
      one += Math.min(1, lines / 2);
      more += Math.max(0, lines / 2 - 1);
      if (lines < 2 * loops) gap += Math.max(0, run - aslant * lines * (lines > 2 ? fi : fo));
      continue;
    }
    if (wide < E.leastWide * wo) continue;
    one++;
    for (let i = 1; i < loops; i++) if (wide >= E.squeeze * second + 2 * fi * (i - 1)) more++;
    if (loops > 1 && wide < E.squeeze * second) gap += Math.max(0, run - 2 * fo * Math.sqrt(aslant));
  }
  return { outer: one / runs.length, inner: loops > 1 ? more / runs.length / (loops - 1) : 1, gap: area ? gap / area : 0 };
}
/** How long the lines of a filling are that leaves `share` of the area to it: the walls take as much from every stretch across. */
function lineOf({ runs }: Seen, share: number): number {
  let all = 0;
  for (const w of runs) all += w;
  const want = all * Math.min(1, share);
  // The `n` widest stretches are left, each shorter by the same: the first `n` with which that comes out.
  let sum = 0;
  for (let n = 1; n <= runs.length; n++) {
    sum += runs[n - 1]!;
    if ((sum - want) / n >= (runs[n] ?? 0)) return want / n;
  }
  return runs.length ? want / runs.length : 0;
}

/** How fast an outer wall goes that reaches `step` of a line beyond the one below: the slicer slows down evenly from one of its speeds to the next, and from three quarters of a line on it stays at the last. */
function wallSpeed(of: (key: string, or: number) => number, step: number): number {
  const wall = of('outer_wall_speed', 200), at = (key: string, or: number): number => { const v = of(key, or); return v > 0 ? v : wall; }, [a, b, c] = [at('overhang_2_4_speed', 50), at('overhang_3_4_speed', 30), at('overhang_4_4_speed', 10)];
  const [from, to, share] = step < 0.25 ? [at('overhang_1_4_speed', 0), a, (step - 0.1) / 0.15] : step < 0.5 ? [a, b, 4 * step - 1] : step < 0.75 ? [b, c, 4 * step - 2] : [c, c, 0];
  return from + (to - from) * share;
}
/** Solid layers under a top or over a bottom. None means none, however thick they should be. */
const shellsOf = (of: Of, side: 'top' | 'bottom', or: number, h: number): number => { const least = of(`${side}_shell_layers`, or); return least ? Math.max(least, Math.ceil(of(`${side}_shell_thickness`, 0) / h - 1e-6)) : 0; };
/** Wall that hangs is counted by how far: from a tenth of a line to three quarters in so many kinds, and what hangs further. */
const HANGS = 13, hangsAs = (step: number): number => Math.min(HANGS, Math.floor(((step - 0.1) * HANGS) / 0.65)), hangsBy = (i: number): number => (i === HANGS ? 1 : 0.1 + ((i + 0.5) * 0.65) / HANGS);

type Holds = typeof E.support.level | typeof E.support.levelOwn | typeof E.support.touching | typeof E.support.curved | typeof E.support.normal;
/** Plain support, not branches. With a contact of another filament it is reckoned as the others are. */
const isPlain = (type: string | undefined, touching: boolean): boolean => !touching && /^normal/.test(type ?? '');
/**
 * How long the rim is of each place that support holds and whose kind asks for it, seen from above, mm. `place`: what a corner belongs to. Looked at in squares, as the rough face of a cut is full of
 * pores: counted edge by edge, one of 965 mm2 had a rim of 24 m.
 */
function rimsOf(held: readonly { at: number; q: number; w: object }[], p: ArrayLike<number>, t: ArrayLike<number>, place: (corner: number) => number): Map<number, number> {
  const asks = new Set<number>(), cells = new Map<number, Set<number>>(), out = new Map<number, number>(), c = E.support.rimCellMm, row = 1 << 20, half = row / 2;
  for (const { at, w } of held) if ('rim' in w) asks.add(place(at));
  for (const { at, q } of held) {
    const of = place(at);
    if (!asks.has(of)) continue;
    let mine = cells.get(of);
    if (!mine) cells.set(of, (mine = new Set()));
    const x = [0, 1, 2].map((i) => p[3 * t[q + i]!]! / c), y = [0, 1, 2].map((i) => p[3 * t[q + i]! + 1]! / c), put = (a: number, b: number): void => { mine.add((b + half) * row + a + half); };
    put(Math.floor((x[0]! + x[1]! + x[2]!) / 3), Math.floor((y[0]! + y[1]! + y[2]!) / 3));
    // Every square whose middle lies in the face, row by row.
    for (let b = Math.ceil(Math.min(...y) - 0.5); b + 0.5 <= Math.max(...y); b++) {
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3, s = (b + 0.5 - y[i]!) / (y[j]! - y[i]!);
        if (s >= 0 && s <= 1) { const at = x[i]! + s * (x[j]! - x[i]!); lo = Math.min(lo, at); hi = Math.max(hi, at); }
      }
      for (let a = Math.ceil(lo - 0.5); a + 0.5 <= hi; a++) put(a, b);
    }
  }
  for (const [of, mine] of cells) { let sides = 0; for (const k of mine) for (const d of [1, -1, row, -row]) if (!mine.has(k + d)) sides++; out.set(of, sides * c); }
  return out;
}
/** One mesh of an object, cut at the middle of every layer. */
function workOf(mesh: Pick<Mesh, 'positions' | 'indices'> & { paint?: ArrayLike<number> }, filament: number, layers: readonly { top: number; h: number; of: Of }[], count: number, filaments: readonly EstimateFilament[], machineAccel: number, support: boolean, two: boolean, ownLayers: boolean, strip = false, marks?: ReadonlyMap<number, string>): Work {
  const { positions: p, indices: t, paint } = mesh, n = layers.length, tops = layers.map((l) => l.top);
  const area = new Float64Array(n), around = new Float64Array(n), twice = new Float64Array(n), hangs = Array.from({ length: HANGS + 1 }, () => new Float64Array(n)), solid = new Float64Array(n), narrow = new Float64Array(n), topSkin = new Float64Array(n), uses = new Uint32Array(n), inkAround = Array.from({ length: count + 1 }, () => new Float64Array(n)), inkFlat = Array.from({ length: count + 1 }, () => new Float64Array(n));
  const under = (z: number): number => { let a = 0, b = n; while (a < b) { const m = (a + b) >> 1; if (tops[m]! < z - 1e-6) a = m + 1; else b = m; } return a; }, mid = layers.map((l) => l.top - l.h / 2);
  let supportMm3 = 0, supportMm2 = 0, supportEvenMm3 = 0, supportOwnMm3 = 0;
  const heldAt = new Float64Array(n), bridge = new Float64Array(n);
  /** The rim of what is filled as a top, how long the narrow steps among it are, and how much of it gets smoothed. */
  const topRim = new Float64Array(n), inSteps = new Float64Array(n), smoothed = new Float64Array(n);
  const crossed = new Float64Array(n);
  for (const [a, b] of seams(mesh, filament)) { const lo = Math.min(p[a + 2]!, p[b + 2]!), hi = Math.max(p[a + 2]!, p[b + 2]!); for (let k = under(lo); k < n && mid[k]! < hi; k++) if (mid[k]! > lo) crossed[k]!++; }
  // Sample only up to this mesh's last layer. Above it, a taller neighbor
  // would give the top surface an empty outline and very short fill lines.
  let high = 0;
  for (let i = 2; i < p.length; i += 3) high = Math.max(high, p[i]!);
  let occupied = n;
  while (occupied > 1 && mid[occupied - 1]! >= high) occupied--;
  const jerk = layers[0]!.of('machine_max_jerk_x', 9), joined = new Joined(occupied, layers[0]!.of('resolution', 0.012), layers[0]!.of('enable_arc_fitting', 1) !== 0, layers[0]!.of('outer_wall_line_width', 0.42) + layers[0]!.of('inner_wall_line_width', 0.45));
  /** Faces that support holds up; `meets`: corners of the same place lead to one of them. */
  const held: { at: number; /** Its first corner among the indices. */ q: number; mm2: number; w: Holds; z: number; k0: number; k1: number }[] = [], meets = support ? Array.from({ length: p.length / 3 }, (_, i) => i) : [];
  const from = new Float64Array(3), sup = layers[0]!.of('support_threshold_angle', 30), flatSupport = Math.cos((Math.max(1, sup) * Math.PI) / 180), level = Math.cos((E.support.levelDeg * Math.PI) / 180), touching = layers[0]!.of('support_top_z_distance', 0.2) === 0, plain = isPlain(layers[0]!.of.text('support_type'), touching);
  // Level places by their rim: a surface of many narrow steps is filled with very short lines, each with a way to it, or not at all.
  const asStep = new Uint8Array(t.length / 3);
  for (const { z, mm2, down, up, cell, faces } of levelSteps(mesh)) {
    const kz = Math.min(n - 1, under(z)), { h, of } = layers[kz]!, w = of('outer_wall_line_width', 0.42), inwards = Math.max(1, of('wall_loops', 2)) * w, walls = inwards * down, shells = shellsOf(of, 'top', 5, h);
    for (const i of faces) asStep[i] = 1;
    // Steps made of squares: their rim goes round every corner, and each is one square wide or several. Only where one is wider than its wall is it filled, a little way under what goes on above it as well.
    const rim = (down + up) / (cell ? 4 / Math.PI : 1), wide = rim ? (2 * mm2) / rim : 0, least = cell ? Math.ceil(w / cell - 1e-6) * cell : w, edge = (rim / 2) * (cell ? Math.max(0, Math.min(1, 1 - (least - wide) / cell)) : Number(wide > least));
    const skin = shells ? Math.max(mm2 - walls, E.steps.wideMm * edge) : 0;
    topSkin[kz]! += skin;
    topRim[kz]! += Math.min(rim, (2 * skin) / E.steps.wideMm);
    if (shells) smoothed[kz]! += Math.max(E.steps.smoothMm * edge, skin - E.steps.edgeMm * rim);
    if (shells && wide < E.steps.wideMm) inSteps[kz]! += edge;
    // Where the part goes on up beside it, its walls are not under the step in every layer.
    const beside = up > E.steps.beside * down, on = beside ? Math.max(0, mm2 - walls / shells) : mm2;
    for (let s = 0; s < shells && s <= kz; s++) { solid[kz - s]! += on; if (s === shells - 1) bridge[kz - s]! += on; if (beside && wide * shells - inwards < E.narrowMm) narrow[kz - s]! += on; }
  }
  for (let q = 0; q < t.length; q += 3) {
    const a = 3 * t[q]!, b = 3 * t[q + 1]!, c = 3 * t[q + 2]!, za = p[a + 2]!, zb = p[b + 2]!, zc = p[c + 2]!, lo = Math.min(za, zb, zc), hi = Math.max(za, zb, zc), f = paint?.[q / 3] || filament;
    from[0] = (p[b + 1]! - p[a + 1]!) * (zc - za) - (zb - za) * (p[c + 1]! - p[a + 1]!);
    from[1] = (zb - za) * (p[c]! - p[a]!) - (p[b]! - p[a]!) * (zc - za);
    from[2] = (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[b + 1]! - p[a + 1]!) * (p[c]! - p[a]!);
    const flat = Math.abs(from[2]) / 2, side = Math.hypot(from[0], from[1]) / 2, big = Math.hypot(flat, side);
    if (!big) continue;
    const k0 = Math.min(n - 1, under(lo)), l0 = layers[k0]!, w = l0.of('outer_wall_line_width', 0.42), loops = l0.of('wall_loops', 2);
    // How far one layer reaches beyond the next, in lines.
    const step = side > 1e-9 * flat ? (l0.h * flat) / side / w : Infinity, over = from[2] < 0 && lo > 0.05;
    for (let k = k0; k < n; k++) {
      const z = mid[k]!;
      if (z >= hi) break;
      if (z <= lo) continue;
      // The two edges that cross this height.
      let x0 = 0, y0 = 0, x1 = 0, y1 = 0, m = 0;
      for (const [i, j] of [[a, b], [b, c], [c, a]] as const) {
        const zi = p[i + 2]!, zj = p[j + 2]!;
        if (zi > z === zj > z) continue;
        const s = (z - zi) / (zj - zi), x = p[i]! + s * (p[j]! - p[i]!), y = p[i + 1]! + s * (p[j + 1]! - p[i + 1]!);
        // From where the triangle goes down to where it goes up again: then the solid is on the left.
        if (zi > z) { x0 = x; y0 = y; } else { x1 = x; y1 = y; }
        m++;
      }
      if (m !== 2) continue;
      const long = Math.hypot(x1 - x0, y1 - y0);
      if (k < occupied) joined.add(k, x0, y0, x1, y1, long);
      twice[k]! += x0 * y1 - x1 * y0;
      around[k]! += long;
      inkAround[f]![k]! += long;
      if (over && step > 0.1) hangs[hangsAs(step)]![k]! += long;
    }
    // Skin that the walls do not cover needs solid layers under it, or over it when it looks down.
    if (step === Infinity || step > 0.1) {
      const up = from[2] > 0, kz = Math.min(n - 1, up ? under((lo + hi) / 2) : under((lo + hi) / 2 + 1e-5)), shells = shellsOf(l0.of, up ? 'top' : 'bottom', up ? 5 : 3, layers[kz]!.h), counted = asStep[q / 3] === 1;
      // On a slope each layer is solid as far as `shells` layers reach beyond each other, less its walls.
      const bare = step === Infinity ? 1 : Math.max(0, 1 - (E.slopeWalls * loops) / step / Math.max(1, shells)) * (layers[kz]!.of.text('ensure_vertical_shell_thickness') === 'partial' ? E.partly.slopes : 1);
      if (up && !counted && shells) { topSkin[kz]! += flat * Math.max(0, 1 - loops / step); if (step > loops) topRim[kz]! += flat / (step * w); }
      for (let s = 0; s < shells; s++) { const k = up ? kz - s : kz + s; if (k >= 0 && k < n) { if (!counted) { if (step > 3 && (up ? s === shells - 1 : s === 0 && lo > 0.05)) bridge[k]! += flat * bare; solid[k]! += flat * bare; if (step !== Infinity && (step * shells - loops) * w < E.narrowMm) narrow[k]! += flat * bare; } if (step === Infinity || step > 3) inkFlat[f]![k]! += flat; } }
    }
    if (support && over) {
      // A place painted with support that is steeper than the limit gets the wide and nearly empty kind too: a slope of 36 degrees, sliced on 2026-12-29.
      const m = marks?.get(q / 3), [here, none] = m ? sharesOf(m) : UNPAINTED, mm2 = flat * (flat / big > flatSupport ? 1 - none : here);
      if (mm2 > 0) {
        for (let i = 1; i < 3; i++) meets[Joined.top(meets, t[q + i]!)] = Joined.top(meets, t[q]!);
        held.push({ at: t[q]!, q, mm2, w: plain ? E.support.normal : flat / big > flatSupport && flat / big < level ? E.support.curved : touching ? E.support.touching : ownLayers ? E.support.levelOwn : E.support.level, z: (lo + hi) / 2, k0, k1: Math.max(k0, Math.min(n - 1, under(hi))) });
      }
    }
  }
  // The slicer leaves out what hangs over by next to nothing, unless it is told not to.
  const places = new Map<number, number>(), rims = rimsOf(held, p, t, (i) => Joined.top(meets, i)), least = layers[0]!.of('support_remove_small_overhang', 1) ? E.support.leastPlaceMm2 : 0;
  for (const { at, mm2 } of held) { const place = Joined.top(meets, at); places.set(place, (places.get(place) ?? 0) + mm2); }
  for (const { at, mm2, w, z, k0, k1 } of held) {
    if (places.get(Joined.top(meets, at))! < least) continue;
    // High up its branches have grown together, so more height takes little more.
    const more = touching && w === E.support.curved ? E.support.curvedTouching : 1, place = Joined.top(meets, at), rim = 'rim' in w ? Math.max(0, Math.min(E.support.mostRim, (rims.get(place) ?? 0) / places.get(place)!) - w.rim.from) : 0;
    const wider = 'rim' in w ? rim * (z * w.rim.share + w.rim.mm) : 0, high = Math.min(z * w.share + w.mm, z * w.high.share + w.high.mm) + wider;
    supportMm3 += mm2 * (more * high - w.mm);
    supportMm2 += mm2 * w.mm;
    if (w === E.support.touching) supportEvenMm3 += mm2 * high;
    if (w === E.support.levelOwn) supportOwnMm3 += mm2 * high;
    for (let k = k0; k <= k1; k++) heldAt[k]! += mm2 / (k1 - k0 + 1);
  }
  const seconds: Pair = [new Float64Array(n), new Float64Array(n)], starts: Pair = [new Float64Array(n), new Float64Array(n)], between = new Float64Array(n), detour = new Float64Array(n), long = new Float64Array(n), mm3 = new Float64Array(n), sparseMm3 = new Float64Array(n), byFilament = new Float64Array(count + 1);
  const left = joined.shares();
  const drawn = new Map<string, Piece[][]>(), arcs = layers[0]!.of('enable_arc_fitting', 1) !== 0, lost = new Map<string, number>();
  const waves = (full: number, line: number, wide: number) => (v: number, a: number): number => {
    const what = `${full} ${line.toFixed(3)}`, key = `${what} ${Math.round(v)} ${a}`, had = lost.get(key);
    if (had !== undefined) return had;
    if (!drawn.has(what)) drawn.set(what, gyroid(full, line, wide, E.fillFitMm, arcs));
    let s = 0, long = 0;
    for (const l of drawn.get(what)!) { s += paced(l, v, a, jerk); for (const q of l) long += q.long; }
    lost.set(key, s / long - 1 / v);
    return s / long - 1 / v;
  };
  const way = E.way[two ? 'two' : 'one'], first = layers[0]!.of, goes = E.goes, { mmS: usualMmS, accel: usualAccel } = goes[two ? 'two' : 'one'];
  const travel = (mm: number): number => stretch(mm, first('travel_speed', usualMmS), Math.min(first('machine_max_acceleration_travel', usualAccel), first('travel_acceleration', usualAccel)), jerk);
  /** What a way between two lines takes more than at the usual speed of the head: slower profiles go slower there too. */
  const farther = travel(goes.mm) - stretch(goes.mm, usualMmS, usualAccel, jerk);
  const detourOne = first('reduce_crossing_wall', 0) ? goes.round.times * travel((goes.apartMm * goes.round.long) / goes.round.times) - travel(goes.apartMm) : 0;
  const paces = new Map<Piece[][], Map<number, number>>();
  /** What the bends of the outline take beside its length at that speed, s for each mm. */
  const bends = (at: Piece[][], v: number, a: number): number => {
    const key = Math.round(v) * 65536 + Math.round(a), known = paces.get(at) ?? new Map<number, number>(), had = known.get(key);
    if (had !== undefined) return had;
    let s = 0, long = 0;
    for (const l of at) { s += paced(l, v, a, jerk); for (const q of l) long += q.long; }
    const lost = long ? Math.max(0, s / long - 1 / v) : 0;
    known.set(key, lost);
    paces.set(at, known);
    return lost;
  };
  for (let k = 0; k < occupied; k++) {
    const { h, of } = layers[k]!, line = around[k]! * left[k]!.edge, A = (area[k] = Math.max(0, (twice[k]! / 2) * left[k]!.area));
    if (!line) continue;
    for (const s of hangs) s[k]! *= left[k]!.edge;
    // Strips of one filament that only carry melt into one, without walls between them.
    const start = k === 0, P = strip && of('sparse_infill_density', 15) < 100 ? line * E.strip.walls : line, loops = of('wall_loops', 2), varied = layers[k]!.of.text('wall_generator') === 'arachne', wo = of('outer_wall_line_width', 0.42), wi = of('inner_wall_line_width', 0.45), fo = filled(wo, h), fi = filled(wi, h), turn = strip ? 0 : 2 * Math.PI * left[k]!.turns, room = strip || loops === 1 ? { outer: 1, inner: 1, gap: 0 } : roomFor(left[k]!, line, wo, fo, fi, loops, varied), outer = Math.min(A, Math.max(P / 2, P - (turn * wo) / 2) * fo * room.outer), round = Math.min(A - outer, room.inner * Math.max(0, loops - 1) * Math.max(P / 2, P - turn * (wo / 2 + (fi * loops) / 2)) * fi);
    // Where two colours meet, each has walls of its own, from the skin to the middle of the part.
    const meet = crossed[k]! * ((2 * A) / line), inner = Math.min(A - outer, round + E.meetShare * 2 * meet * (fo + Math.max(0, loops - 1) * fi)), thinly = Math.min(A - outer - inner, A * room.gap), inside = A - outer - inner - thinly;
    const light = of('sparse_infill_density', 15) < 100 && of.text('sparse_infill_pattern') === 'lightning', full = (of('sparse_infill_density', 15) / 100) * (light ? E.lightning.share : 1), bed = start ? inside : 0, close = full && inside < of('minimum_sparse_infill_area', 15) ? inside : Math.max(bed, Math.min(inside, solid[k]!)), top = Math.min(close, topSkin[k]!), rest = inside > close ? (inside - close) * full + (light ? 0 : E.fillIntoWalls * wi * P) : 0;
    // The flow of the filament that most of the outline is printed with.
    let main = filament, most = -1;
    for (let f = 1; f <= count; f++) {
      if (inkAround[f]![k]! > most) { most = inkAround[f]![k]!; main = f; }
      // A colour that shows for less than this is too little to print, and there is no change for it.
      if (inkAround[f]![k]! > E.leastMm || inkFlat[f]![k]! > E.leastMm2) uses[k]! |= 1 << f;
    }
    uses[k]! |= 1 << main;
    const seen = left[k]!, chord = Math.max(wi, lineOf(seen, A ? inside / A : 0)), along = chord < E.narrowMm ? 1 : solid[k]! && !start ? narrow[k]! / solid[k]! : 0;
    /** Lines there and back, each `long`, with a short one from each to the next. */
    const rows = (long: number, next: number) => (v: number, a: number): number => (stretch(long, v, a, jerk) - long / v + (next > 0 ? stretch(next, v, a, jerk) - next / v : 0)) / long, outline = (v: number, a: number): number => bends(seen.all, v, a), walls = (v: number, a: number): number => bends(seen.loops, v, a), short = (v: number, a: number): number => walls(v, a) + (stretch(path, v, a, jerk) - path / v) / path;
    let path: number = E.leastPathMm, paths = 0, laid = 0;
    const late = hangs.reduce((mm, s) => mm + s[k]!, 0), smooth = layers[k]!.of.text('ironing_type'), irons = smooth === 'top' || smooth === 'solid' || (smooth === 'topmost' && k === n - 1);
    /** So much of each top is filled; its lines, longest as wide as the part, shorter in narrow steps. */
    const filledShare = topSkin[k]! ? top / topSkin[k]! : 0, iwTop = layers[k]!.of('internal_solid_infill_line_width', 0.42), topLines = Math.max(top / chord, (filledShare * topRim[k]!) / Math.PI) / filled(iwTop, h);
    for (const side of two ? ([0, 1] as const) : ([0] as const)) {
      const flow = flowOf(filaments[main - 1], side), of = (key: string, or: number): number => layers[k]!.of(key, or, side === 1), accel = Math.min(machineAccel, of('default_acceleration', 6000));
      let lost = 0;
      const lay = (mm2: number, w: number, speed: number, a: number, loses: (v: number, a: number) => number, infill = false): number => {
        if (mm2 <= 0) return 0;
        if (start) w = of(infill ? 'initial_layer_infill_line_width' : 'initial_layer_line_width', w) || w;
        const v = Math.min(start ? of(infill ? 'initial_layer_infill_speed' : 'initial_layer_speed', 50) : speed, flow / (filled(w, h) * h)), mm = mm2 / filled(w, h);
        if (!side) laid += mm;
        lost += mm * loses(v, start ? of('initial_layer_acceleration', 500) : a);
        return mm / v;
      };
      const share = P ? Math.max(0, 1 - late / P) : 1, hung = start || !late ? 0 : hangs.reduce((sum, s, i) => (s[k] ? sum + s[k]! / wallSpeed(of, hangsBy(i)) : sum), 0);
      const wall = lay(outer * share, wo, of('outer_wall_speed', 200), of('outer_wall_acceleration', accel) || accel, outline) + hung;
      const iw = of('internal_solid_infill_line_width', 0.42), sw = of('sparse_infill_line_width', 0.45);
      const pattern = layers[k]!.of.text('sparse_infill_pattern'), links = rest > 0 ? (E.fillIntoWalls * P * wi) / rest : 0;
      // The lines of a gyroid bend all the way; all others are taken as straight from wall to wall, and from one to the next they follow the wall with all its bends.
      // What is filled whole and leaves less than two lines of room between its walls gets a line or two along them, not across.
      const gap = full >= 1 && (2 * (inside - close)) / line < 2 * sw, bent = pattern === 'gyroid' && full > 0 && full < 1 ? waves(full, filled(sw, h), sw) : null, sparse = (v: number, a: number): number => {
        if (pattern === 'concentric' || gap) return walls(v, a);
        // It branches: short lines, each with an end of its own.
        if (light) { const mm = Math.min(chord, E.lightning.mm); return (stretch(mm, v, a, jerk) - mm / v) / mm; }
        const inWaves = bent ? bent(v, a) : 0, real = 1 / (1 / v + inWaves);
        return links * walls(v, a) + (1 - links) * (inWaves + (stretch(chord, real, a, jerk) - chord / real) / chord);
      };
      const v = of('internal_solid_infill_speed', 250), air = Math.min(close - top, start ? 0 : bridge[k]!), firm = close - top - air, thin = firm * along, thinMm = thin / filled(iw, h);
      // A narrow strip of it is broken about as often as the outline turns.
      path = Math.max(E.leastPathMm, thinMm / Math.max(2, seen.halfTurns));
      if (!side) paths = thinMm / path;
      const solids = lay(air, iw, of('bridge_speed', 50), accel, rows(chord, iw)) + lay(thin, iw, v * shareOf(layers[k]!, 'vertical_shell_speed', side === 1), accel, short, true) + lay(firm - thin, iw, v, accel, rows(chord, iw), true);
      // The top is gone over once more, in lines close beside each other.
      const ironed = irons ? (filledShare * smoothed[k]!) / of('ironing_spacing', 0.15) / of('ironing_speed', 30) : 0;
      seconds[side][k] = wall + lay(inner, wi, of('inner_wall_speed', 300), accel, walls) + solids + lay(top, iw, of('top_surface_speed', 200), of('top_surface_acceleration', 2000), rows(topLines ? top / filled(iwTop, h) / topLines : chord, iw), true) + lay(rest, sw, of('sparse_infill_speed', 270), accel, sparse) + lay(varied ? 0 : thinly, E.gapWide * wo, of('gap_infill_speed', 250), accel, walls) + ironed;
      starts[side][k] = lost;
    }
    between[k] = strip ? E.strip.seconds : (way.inner + way.outer + farther) * seen.roomy + (way.thin + farther) * seen.thin + (way.fill + farther) * Math.min(seen.pieces, seen.islands) + (way.narrow + farther) * paths + E.steps.lineSeconds * topLines + (irons ? E.steps.smoothSeconds * filledShare * inSteps[k]! : 0);
    if (!strip) detour[k] = detourOne * seen.pieces;
    long[k] = laid + late;
    sparseMm3[k] = Math.max(0, inside - close) * h;
    mm3[k] = (outer + inner + thinly + close + rest) * h;
    // Level skin is all of its own colour, however short the outline of that colour is; everything else goes by the outline.
    const skin = inkFlat.reduce((n, i) => n + i[k]!, 0), level = Math.min(close, skin) * h;
    for (let f = 1; f <= count; f++) byFilament[f]! += (mm3[k]! - level) * (inkAround[f]![k]! / around[k]!) + (skin ? level * (inkFlat[f]![k]! / skin) : 0);
  }
  return { tops, uses, seconds, starts, long, between, detour, detourOne, ink: inkAround, mm3, sparseMm3, byFilament, supportMm3, supportMm2, supportEvenMm3, supportOwnMm3, heldAt, brimMm2: 0 };
}

/** The filaments in a layer's bits. The 32nd, the last there can be, is in bit 0: 1 << 32 is 1. */
const bits = (u: number): number[] => { const out: number[] = []; for (let f = 1; f <= 32; f++) if (u & (1 << f)) out.push(f); return out; };
/** How light a colour looks, 0 to 1. */
export const light = (hex: string): number => { const [r, g, b] = [1, 3, 5].map((k) => (parseInt(hex.slice(k, k + 2), 16) || 0) / 255) as [number, number, number]; return 0.299 * r + 0.587 * g + 0.114 * b; };
/** Out of the nozzle at a change, mm³: a light colour after a dark one takes most, then one of quite another hue. `two`: on a printer with two nozzles. */
export const flushed = (from: { hex: string } | undefined, to: { hex: string } | undefined, two: boolean): number => {
  const a = from?.hex ?? '#808080', b = to?.hex ?? '#808080', lighter = light(b) - light(a), w = E.flush[two ? 'two' : 'one'], at = (h: string, k: number): number => (parseInt(h.slice(k, k + 2), 16) || 0) / 255;
  return w.least + w.lighter * Math.max(0, lighter) + w.hue * Math.hypot(...[1, 3, 5].map((k) => at(b, k) - at(a, k) - lighter));
};

/** The filaments of a layer in the order they are printed: what is in the nozzle in use first, then what is in the others, then what has to be loaded. */
interface Nozzles { /** Of each filament, its nozzle. */ of: readonly number[]; /** What is in each. */ holds: number[]; now: number }
/** `nozzle`: counted from 0. */
type Flush = (from: number, to: number, nozzle?: number) => number;
/** `known`: orders found before, since most layers are like the one below. */
const inOrder = (u: number, { of, holds, now }: Nozzles, flush: Flush, known: Map<string, number[]>): number[] => {
  const rank = (f: number): number => (f === now ? 0 : holds[of[f]!] === f ? 1 : of[f] === of[now] ? 2 : 3), all = bits(u).sort((a, b) => rank(a) - rank(b) || a - b);
  if (all.length < 2) return all;
  const key = [u, now, ...holds].join(), had = known.get(key);
  if (had) return had;
  // As the slicer does, the order that flushes least; of equal ones the first, which uses what is loaded. With many filaments the first will do.
  let best = all, least = Infinity;
  const go = (done: number[], left: number[], has: readonly number[], sum: number): void => {
    if (sum >= least - 1e-6) return;
    if (!left.length) { best = done; least = sum; return; }
    for (const f of left) { const e = of[f]!, is = has[e]!; go([...done, f], left.filter((q) => q !== f), has.map((v, k) => (k === e ? f : v)), sum + (is && is !== f ? flush(is, f, e) : 0)); }
  };
  if (all.length <= 6) go([], all, holds, 0);
  known.set(key, best);
  return best;
};
/** The layers of a plate, as the bits of their filaments: of each part when they are printed one after another, else of all together. */
type Order = readonly (readonly number[])[];
/** `over`: it goes over to the other nozzle. `from`: the filament that is flushed out for it, 0 for none, and so many mm³. `inIt`: flushed though it was in there all the time. */
interface Turn { f: number; first: boolean; over: boolean; from: number; mm3: number; inIt: boolean }
/**
 * What a printer does from layer to layer, for the estimate and for every choice that is made by it. `of`: the nozzle of each filament. `begin` when a part begins.
 *
 * One part after another, Bambu Studio 02.09 does not follow what a nozzle holds when it goes over from the other one: during a whole part it flushes as if the
 * filament from before that part were still in it, each time, and during the first part it flushes nothing (read from its G-code, tools/bambu/estimate-check.ts).
 * A part alone on its plate has none before it: there it follows what the nozzles hold.
 */
function printerOf(of: readonly number[], flush: Flush, two: boolean, parts: number): { nozzles: Nozzles; begin: () => void; layer: (u: number) => { all: number[]; turns: Turn[] } } {
  const nozzles: Nozzles = { of, holds: [0, 0], now: 0 }, known = new Map<string, number[]>();
  let before: number[] | null = null, fresh = false, begun = false;
  return {
    nozzles,
    begin: () => { if (two && parts > 1) before = begun ? [...nozzles.holds] : [0, 0]; fresh = begun; begun = true; },
    layer: (u) => {
      const all = inOrder(u, nozzles, flush, known), turns: Turn[] = [];
      for (const [i, f] of all.entries()) {
        const { holds, now } = nozzles, e = of[f]!, over = !!now && of[now] !== e, has = over && before ? before[e]! : holds[e]!;
        if (fresh && i === 0 && before && !over) before[e] = f;
        if (f === now) continue;
        const from = now && has !== f ? has : 0;
        turns.push({ f, first: !now, over, from, mm3: from ? flush(from, f, e) : 0, inIt: holds[e] === f });
        holds[e] = f;
        nozzles.now = f;
      }
      fresh = false;
      return { all, turns };
    },
  };
}
/** What is flushed on a plate, mm³. `of`: the nozzle of each filament, from place 1 on. */
function flushSum(order: Order, of: readonly number[], flush: Flush, two: boolean): number {
  const p = printerOf(of, flush, two, order.length);
  let sum = 0;
  for (const layers of order) { p.begin(); for (const u of layers) for (const t of p.layer(u).turns) sum += t.mm3; }
  return sum;
}
/**
 * Which nozzle each filament goes to on a printer with two, when the slicer chooses ("Auto For Flush"): so that least is flushed. `layers`: the filaments of
 * each layer, one after another; the slicer chooses by what the nozzles hold, also where it flushes otherwise then. Tried by moving one filament at a time, so with many it need not be the very best.
 */
function bestNozzles(layers: readonly number[], count: number, flush: Flush): number[] {
  const used = bits(layers.reduce((a, b) => a | b, 0)), cost = (of: readonly number[]): number => flushSum([layers], of, flush, true);
  let best = Array.from({ length: count + 1 }, () => 0), least = Infinity;
  used.forEach((f, i) => { best[f] = i % 2; });
  for (let better = true; better;) {
    better = false;
    if (least === Infinity) least = cost(best);
    for (const f of used) { const next = best.map((e, k) => (k === f ? 1 - e : e)), c = cost(next); if (c < least - 1e-6) { best = next; least = c; better = true; } }
  }
  return best;
}

/** Helper shapes that print slower, by the part that they stand after: null is the object itself. */
function slowIn(extra: ObjectInput['extra']): Map<object | null, { lo: number; hi: number; settings: Config }[]> {
  const out = new Map<object | null, { lo: number; hi: number; settings: Config }[]>();
  let of: object | null = null;
  for (const e of extra ?? []) {
    if (e.own) of = e;
    if (e.kind !== 'modifier_part' || e.settings.outer_wall_speed === undefined) continue;
    let lo = Infinity, hi = -Infinity;
    for (let i = 2; i < e.mesh.positions.length; i += 3) { lo = Math.min(lo, e.mesh.positions[i]!); hi = Math.max(hi, e.mesh.positions[i]!); }
    out.set(of, [...(out.get(of) ?? []), { lo, hi, settings: e.settings }]);
  }
  return out;
}
const slowed = <L extends { top: number; h: number; of: Of }>(layers: readonly L[], slow: readonly { lo: number; hi: number; settings: Config }[] = []): L[] => layers.map((l) => {
  const at = slow.find(({ lo, hi }) => l.top - l.h / 2 > lo && l.top - l.h / 2 < hi);
  if (!at) return l;
  const own = reader(at.settings);
  const of: Of = Object.assign((k: string, or: number, second?: boolean) => (at.settings[k] === undefined ? l.of(k, or, second) : own(k, or, second)), { text: (k: string) => (at.settings[k] === undefined ? l.of.text(k) : own.text(k)) });
  return { ...l, of };
});

/** What every object puts on its layers; worked out once for the choice of the nozzles and the estimate. */
const joinTo = (sum: Work, w: Work): void => { for (let k = 0; k < sum.mm3.length; k++) { for (const e of [0, 1] as const) { sum.seconds[e][k]! += w.seconds[e][k]!; sum.starts[e][k]! += w.starts[e][k]!; } sum.between[k]! += w.between[k]!; sum.detour[k]! += w.detour[k]!; sum.long[k]! += w.long[k]!; sum.mm3[k]! += w.mm3[k]!; w.ink.forEach((i, f) => { sum.ink[f]![k]! += i[k]!; }); } for (let f = 0; f < sum.byFilament.length; f++) sum.byFilament[f]! += w.byFilament[f]!; };
/** Seconds of a layer: the lines, what is lost getting up to speed, and the moves between. */
interface Took { s: number; a: number; b: number; /** Length of the lines, mm. */ mm: number; /** For support. */ held: number; /** Of `b`, one way round the walls to an island, which the first one does not need. */ one: number }
/** `uses`: the filaments of each layer, as bits, those of the purge piece too. `high`: how high the part itself is, mm: its piece can be higher. */
interface Made { part: Work; piece: Work | null; uses: Uint32Array; high: number; /** For each support of ours in it: the part it is for, and the object as it would be without that support. */ bare?: { helps: number; rest: Made }[] }
type Works = readonly Made[];
export function worksOf({ objects, settings, filaments }: Pick<EstimateInput, 'objects' | 'settings' | 'filaments'>): Works {
  const count = filaments.length, accel = reader(settings)('machine_max_acceleration_extruding', 12000), two = Array.isArray(settings.nozzle_diameter) && settings.nozzle_diameter.length > 1;
  return objects.map((o): Made => {
    const own = reader(o.partSettings, o.settings, settings), volumes = (o.extra ?? []).filter(isPrinted), others = volumes.filter((e) => e.own);
    const topOf = (all: readonly { mesh: { positions: ArrayLike<number> } }[]): number => { let z = 0; for (const { mesh: { positions: q } } of all) for (let i = 2; i < q.length; i += 3) z = Math.max(z, q[i]!); return z; }, partHigh = topOf([o, ...others]), high = topOf([o, ...volumes]);
    const auto = first(o.settings.enable_support ?? settings.enable_support) === '1' && !first(o.settings.support_type ?? settings.support_type).includes('manual');
    // Where the layers follow the shape, support has thicker ones of its own, and its branches merge far less.
    const loose = !!o.layers && own('independent_support_layer_height', 1) !== 0;
    const layers = topsOf(o, own, high), slow = slowIn(o.extra), of = (e: (typeof volumes)[number], support: boolean): Work => workOf(e.mesh, e.filament, slowed(layers.map((l) => ({ ...l, of: reader(e.settings, o.settings, settings) })), slow.get(e)), count, filaments, accel, support, two, loose, e.strip, e.mesh.marks?.get('paint_supports')), part = workOf(o.mesh, o.filament, slowed(layers, slow.get(null)), count, filaments, accel, auto, two, loose, false, o.mesh.marks?.get('paint_supports'));
    // joinedColour puts each part's modifiers immediately after that part.
    let sparse = part.sparseMm3;
    for (const e of o.extra ?? []) {
      if (e.own && isPrinted(e)) {
        const w = of(e, auto);
        sparse = w.sparseMm3;
        joinTo(part, w); w.uses.forEach((u, k) => { part.uses[k]! |= u; }); part.supportMm3 += w.supportMm3; part.supportMm2 += w.supportMm2; part.supportEvenMm3 += w.supportEvenMm3; part.supportOwnMm3 += w.supportOwnMm3; w.heldAt.forEach((v, k) => { part.heldAt[k]! += v; });
      }
      const { mesh: { positions: q }, fills, settings: s } = e;
      if (!fills) continue;
      let lo = Infinity, hi = -Infinity;
      for (let i = 2; i < q.length; i += 3) { lo = Math.min(lo, q[i]!); hi = Math.max(hi, q[i]!); }
      if (hi <= lo) continue;
      const change = ((fills.to ?? num(s.sparse_infill_density, fills.over)) - fills.over) / 100;
      for (const [k, { top, h, of }] of layers.entries()) {
        const overlap = Math.min(top, hi) - Math.max(top - h, lo);
        if (overlap <= 1e-6 || !sparse[k]) continue;
        const volume = Math.min(fills.mm3 / (hi - lo), sparse[k]! / h) * overlap;
        sparse[k]! -= volume;
        const mm3 = volume * change;
        part.mm3[k]! += mm3; part.byFilament[o.filament]! += mm3;
        part.seconds.forEach((list, nozzle) => {
          const flow = flowOf(filaments[o.filament - 1], nozzle), w = of('sparse_infill_line_width', 0.45), r = fills.turnMm;
          if (!r) { list[k]! += mm3 / Math.min(flow, w * h * of('sparse_infill_speed', 270, nozzle === 1)); return; }
          // Small round walls: the printer slows down for every part of a turn, about as long as their radius.
          const mm = Math.abs(mm3) / (w * h), v = Math.min(flow / (w * h), of('inner_wall_speed', 300, nozzle === 1)), a = Math.min(accel, of('default_acceleration', 6000, nozzle === 1));
          list[k]! += mm / v + (mm / r) * Math.min(v / a, 2 * Math.sqrt(r / a));
        });
      }
    }
    const ringOf = (all: readonly { mesh: Mesh }[]): number => brimOf(reader(o.settings, settings), all.map(({ mesh }) => mesh), o.ears);
    part.brimMm2 = ringOf([o, ...volumes]);
    // Purge pieces are many small blocks; together they are one more part of the object.
    const beside = volumes.filter((e) => !e.own), extra = beside.map((e) => of(e, false)), made = (from: Work, all: readonly Work[]): Made => {
      if (!all.length) return { part: from, piece: null, uses: from.uses, high: partHigh };
      const uses = from.uses.map((u, k) => all.reduce((n, w) => n | w.uses[k]!, u)), sum = all[0]!;
      for (const w of all.slice(1)) joinTo(sum, w);
      return { part: from, piece: sum, uses, high: partHigh };
    };
    // Before they are joined, as that adds all to the first one.
    const bare = [...new Set(beside.flatMap((e) => (e.helps === undefined ? [] : [e.helps])))].map((helps) => {
      const [first, ...others] = extra.filter((_, i) => beside[i]!.helps !== helps);
      return { helps, rest: made({ ...part, brimMm2: part.brimMm2 && ringOf([o, ...volumes.filter((e) => e.helps !== helps)]) }, first ? [structuredClone(first), ...others] : []) };
    });
    return { ...made(part, extra), ...(bare.length && { bare }) };
  });
}
/** The highest layer with something that is held up, -1 for none. */
const topHeld = ({ heldAt }: Work): number => { let k = heldAt.length - 1; while (k >= 0 && heldAt[k]! <= 0.5) k--; return k; };
/** `more`: other filaments on the layers of each part, as bits. */
function orderOf(here: Works, turns: boolean, more: readonly Uint32Array[] = []): Order {
  if (turns) return here.map(({ uses }, i) => Array.from(uses, (u, k) => u | (more[i]?.[k] ?? 0)));
  const all = new Map<number, number>();
  for (const [i, { part, uses }] of here.entries()) part.tops.forEach((z, k) => { const key = Math.round(z * 1000); all.set(key, (all.get(key) ?? 0) | uses[k]! | (more[i]?.[k] ?? 0)); });
  return [[...all].sort((a, b) => a[0] - b[0]).map(([, u]) => u)];
}
/**
 * Filaments of the support, where they are not the one of the part: `body` for all of it, `f` where the part lies on it. `on`: their layers, as bits, on every layer that has such a
 * place; `mm3`: how much of `f`.
 */
const touchOf = (plate: PlateInput, works: Works, { objects, settings, count }: { objects: readonly Pick<ObjectInput, 'settings'>[]; settings: EstimateInput['settings']; count: number }): { f: number; body: number; on: Uint32Array; mm3: number }[] => plate.objects.map((n) => {
  const w = works[n]!.part, of = reader(objects[n]?.settings, settings), own = bits(w.uses[0] ?? 0)[0] ?? 1, known = (f: number): number => (f > 0 && f <= count ? f : 0), f = known(of('support_interface_filament', 0)), body = known(of('support_filament', 0)) || own, on = new Uint32Array(w.tops.length), many = of('support_interface_top_layers', 2), line = of('support_line_width', 0.42);
  if (!w.supportMm3) return { f: 0, body, on, mm3: 0 };
  if (body !== own) for (let k = topHeld(w); k > 0; k--) on[k - 1]! |= 1 << body;
  if (!f) return { f, body, on, mm3: 0 };
  // It touches at one place for every few mm² that are held up, wherever these are.
  let mm3 = 0, sum = E.support.touchMm2 / 2;
  w.heldAt.forEach((mm2, k) => {
    const place = (sum += mm2) >= E.support.touchMm2;
    if (place) sum %= E.support.touchMm2;
    for (let q = Math.max(0, k - many); q < k; q++) { if (place) on[q]! |= 1 << f; mm3 += mm2 * (w.tops[q]! - (w.tops[q - 1] ?? 0)); }
  });
  return { f, body, on, mm3: Math.min(w.supportMm3 + w.supportMm2, (mm3 * line) / (line + of('support_interface_spacing', 0.5))) };
});
/**
 * For each plate the filament that goes to the second nozzle, where a roll outside feeds it: the one with which least is flushed. Null: nothing would be saved. A roll
 * that hangs there for the plate before stays, as long as another one saves hardly more. `never`: for each plate, filaments that nozzle may not print.
 * `objects`: with them the filaments that only the support takes count as well.
 */
export function outsideFilaments(plates: readonly PlateInput[], filaments: readonly EstimateFilament[], works: Works, settings: Readonly<Config> = {}, never: readonly ReadonlySet<number>[] = [], objects: readonly Pick<ObjectInput, 'settings'>[] = []): (number | null)[] {
  let before: number | null = null;
  const flush = flushFrom(settings, filaments, true);
  return plates.map((plate, k) => {
    const order = orderOf(plate.objects.map((i) => works[i]!), plate.printSequence === 'by object', touchOf(plate, works, { objects, settings, count: filaments.length }).map((t) => t.on)), used = bits(order.flat().reduce((a, b) => a | b, 0));
    const may = used.filter((f) => !never[k]?.has(f));
    if (used.length < 2 || !may.length) return null;
    const cost = (f: number): number => flushSum(order, [0, ...filaments.map((_, i) => (i + 1 === f ? 1 : 0))], flush, true);
    const all = may.map((f) => ({ f, mm3: cost(f) })), best = all.reduce((a, b) => (b.mm3 < a.mm3 - 1e-6 ? b : a)), same = all.find((c) => c.f === before);
    return (before = same && same.mm3 <= best.mm3 + E.flush.two.lighter ? same.f : best.f);
  });
}

/**
 * What one solid takes by itself, without getting the printer ready: for what is added to a part, such as a support that is made for it, before anything is sliced.
 * The one way to work out such a time, so that it is never at odds with the time of the plate (eight supports of three parts, sliced with and without: 15 to 125 min for 12 to 129, none more than 11 min off).
 */
export function solidCost(solid: Pick<ObjectInput, 'mesh' | 'settings'>, settings: EstimateInput['settings'], filament: EstimateFilament): { seconds: number; grams: number } {
  const [e] = estimatePlates({ objects: [{ name: '', filament: 1, ranges: [], ...solid } as unknown as ObjectInput], plates: [{ name: '', objects: [0] } as unknown as PlateInput], settings: { ...settings, enable_support: '0', enable_prime_tower: '0' }, filaments: [filament] });
  return { seconds: Math.max(0, e!.seconds - E.readySeconds[Array.isArray(settings.nozzle_diameter) && settings.nozzle_diameter.length > 1 ? 'two' : 'one']), grams: e!.grams };
}
/**
 * What each support of ours adds to its plate, by the part it is for: the plate with it less the plate without it. Not what it would take alone: a small layer waits to cool in any
 * case, and support is often printed in that time. Against 24 pairs of slices with and without it (made-up shapes, A1 and X2D): 0.91 to 1.31 times the grams and 0.68 to 1.19 times the
 * time, least for thin round ones; worked out from its size alone (`lidCost`) it was up to 2.6 times the time, and as little as 0.62 of the grams.
 */
export function addedBy(input: EstimateInput, works: Works, whole: readonly PlateEstimate[]): Map<number, { seconds: number; grams: number }> {
  const out = new Map<number, { seconds: number; grams: number }>();
  input.plates.forEach((plate, k) => {
    for (const i of plate.objects) for (const { helps, rest } of works[i]?.bare ?? []) {
      const [e] = estimatePlates({ ...input, plates: [plate] }, works.map((w, n) => (n === i ? rest : w))), was = out.get(helps);
      out.set(helps, { seconds: Math.max(0, whole[k]!.seconds - e!.seconds) + (was?.seconds ?? 0), grams: Math.max(0, whole[k]!.grams - e!.grams) + (was?.grams ?? 0) });
    }
  });
  return out;
}
export function estimatePlates({ objects, plates, settings, filaments }: EstimateInput, works: Works = worksOf({ objects, settings, filaments })): PlateEstimate[] {
  const project = reader(settings), count = filaments.length, gram = (mm3: number, f: number): number => (mm3 / 1000) * (filaments[f - 1]?.gramsPerCm3 ?? 1.24);
  const load = project('machine_load_filament_time', 25) + project('machine_unload_filament_time', 29), swap = project('machine_switch_extruder_time', 5), two = Array.isArray(settings.nozzle_diameter) && settings.nozzle_diameter.length > 1, tower = first(settings.enable_prime_tower) !== '0', tools = hasTools(settings);
  return plates.map((plate): PlateEstimate => {
    const here = plate.objects.map((i) => works[i]!), shaped = plate.objects.map((i) => !!objects[i]?.layers), turns = plate.printSequence === 'by object';
    const each = filaments.map(() => 0), causes = new Map<string, ChangeCause>();
    /** `by`: the objects that share it, as places in `here`, and how much of it each has. */
    const blame = (by: readonly (readonly [number, number])[], z: number, took: number, n: number): void => { for (const [i, share] of by) { if (!share) continue; const object = plate.objects[i]!, mm = Math.floor(z), key = `${object} ${mm}`, c = causes.get(key) ?? { object, mm, ofMm: here[i]!.high, changes: 0, seconds: 0 }; c.changes += n * share; c.seconds += took * share; causes.set(key, c); } };
    const touching = touchOf(plate, works, { objects, settings, count });
    let only = 0, support = 0;
    const kind = two ? 'two' : 'one'; let seconds = E.readySeconds[kind], grams = 0, bin = 0, changes = 0, swaps = 0, changing = 0;
    const add = (g: number, f: number): void => { grams += g; if (each[f - 1] !== undefined) each[f - 1]! += g; };
    const flush = flushFrom(settings, filaments, two);
    const nozzleOf = !two ? Array.from({ length: count + 1 }, () => 0) : plate.filamentMapMode === 'Manual' ? [0, ...(plate.filamentMaps ?? []).map((e) => (e === 2 ? 1 : 0))] : bestNozzles(orderOf(here, turns, touching.map((t) => t.on)).flat(), count, flush);
    const printer = printerOf(nozzleOf, flush, two, turns ? here.length : 1), { nozzles } = printer;
    // Only a part of the moves counts for the least time of a layer; the rest comes on top of it. A layer that is printed slower to cool loses less getting up to speed.
    const layer = (cool: number, { s, a, b: all, mm, held, one }: Took): number => { const b = all - one, lines = Math.max(s, Math.min(mm / E.coolestMmS, cool - held - E.movesInLeast * b)); return b + held + lines + (lines ? a * (s / lines) ** E.slowerRamps : 0); };
    /** What a part takes on a layer, by how much of it the second nozzle prints. */
    const time = (w: Work | null, k: number): Took => {
      if (!w) return { s: 0, a: 0, b: 0, mm: 0, held: 0, one: 0 };
      let all = 0, second = 0;
      if (two) for (let f = 1; f <= count; f++) { const i = w.ink[f]![k]!; all += i; if (nozzleOf[f]) second += i; }
      const q = all ? second / all : 0, of = ([a, b]: Pair): number => a[k]! * (1 - q) + b[k]! * q;
      return { s: of(w.seconds), a: of(w.starts), b: w.between[k]! + w.detour[k]!, mm: w.long[k]!, held: 0, one: w.detour[k] ? w.detourOne : 0 };
    };
    /** The filaments of one layer: what is in the nozzle goes first. */
    const change = (u: number): { n: number; cool: number; primes: [number, number][]; took: number } => {
      const { all, turns: list } = printer.layer(u), cool = Math.max(0, ...all.map((f) => filaments[f - 1]?.coolSeconds ?? 0)), primes: [number, number][] = [];
      let spent = 0;
      for (const { f, first: start, over, from, mm3, inIt } of list) {
        if (start) continue;
        primes.push([f, (filaments[f - 1]?.primeMm3 ?? 30) * E.primeShare]);
        let took = over ? swap : 0;
        if (tools) {
          took = T.seconds;
          swaps++;
        } else if (from) {
          // A fine nozzle lets far less through, so flushing takes most of the time there.
          const flow = Math.min(E.flush.flow, E.flush.flowShare * flowOf(filaments[f - 1], nozzleOf[f] ?? 0));
          // Flushed though it was in there all the time: nothing is cut or loaded.
          took += inIt ? E.swapSeconds + mm3 / (E.flush.inItShare * flow) : load + E.changeSeconds[kind] + mm3 / flow;
          bin += gram(mm3, f);
          add(gram(mm3, f), f);
        } else {
          took += E.swapSeconds;
          swaps++;
        }
        seconds += took;
        changing += took;
        only += took;
        spent += took;
      }
      changes += primes.length;
      return { n: primes.length, cool, primes, took: spent };
    };
    /** What support takes on every layer of a part, s, and how many layers there are only for it. */
    let ownLayers = 0;
    const heldFor: Float64Array[] = [];
    for (const [i, { part, piece }] of here.entries()) {
      for (let f = 1; f <= count; f++) add(gram(part.byFilament[f]!, f) + gram(piece?.byFilament[f] ?? 0, f), f);
      if (piece) for (let f = 1; f <= count; f++) bin += gram(piece.byFilament[f]!, f);
      if (part.brimMm2) {
        const own = bits(part.uses[0] ?? 0)[0] ?? 1, h = project('initial_layer_print_height', 0.2), g = gram(part.brimMm2 * h, own);
        add(g, own);
        bin += g;
        seconds += part.brimMm2 / filled(project('initial_layer_line_width', 0.5), h) / project('initial_layer_speed', 50);
      }
      const held = part.supportMm3 + part.supportMm2, touch = touching[i]!, f = touch.body, of = reader(objects[plate.objects[i]!]?.settings, settings);
      for (const [mm3, by] of [[held - touch.mm3, f], [touch.mm3, touch.f]] as const) { add(gram(mm3, by), by); bin += gram(mm3, by); support += gram(mm3, by); }
      // Its lines are as many as its layers are thin. Where the layers follow the shape it has layers of its own beside those of the part, unless that is off.
      const even = held ? part.supportEvenMm3 / held : 0;
      const top = topHeld(part);
      const own = shaped[i] && !!project('independent_support_layer_height', 1), nozzle = project('nozzle_diameter', 0.4), high = top < 0 ? 0 : own ? E.support.own.line * nozzle : part.tops[top]! / (top + 1);
      if (own && top >= 0) ownLayers = Math.max(ownLayers, part.tops[top]! / (E.support.own.apart * nozzle));
      // What is lost at the ends of its short lines counts twice as much on a nozzle that speeds up a quarter as fast.
      const v = of('support_speed', 150), usual = 1 / (even / E.support.mmPerS.even + (1 - even) / (isPlain(of.text('support_type'), of('support_top_z_distance', 0.2) === 0) ? E.support.mmPerS.normal : E.support.mmPerS)[kind]), slower = nozzleOf[f] ? Math.sqrt(of('default_acceleration', 4000) / of('default_acceleration', 4000, true)) : 1;
      const rate = tools ? 1 / (even / T.supportEvenMmPerS + (1 - even) / T.supportMmPerS) : 1 / (1 / v + Math.max(0, 1 / usual - 1 / v) * slower);
      // Under level places these layers are twice as thick, and their lines long.
      const thick = E.support.own.levelLine * nozzle, wide = project('support_line_width', 0.42), fast = 1 / (1 / v + Math.max(0, 1 / E.support.mmPerS.own[kind] - 1 / v) * slower), loose = part.supportOwnMm3;
      const lines = top < 0 ? 0 : (held - loose) / (high * filled(wide, high)) / rate + loose / (thick * filled(wide, thick)) / fast, spread = new Float64Array(part.tops.length);
      // On a layer as much of it as is held up higher; a layer with support has more time to cool.
      let above = 0, sum = 0;
      for (let k = top; k >= 0; k--) { above += part.heldAt[k]!; spread[k] = above; sum += above; }
      for (let k = 0; k <= top; k++) spread[k] = (lines * spread[k]!) / sum;
      heldFor.push(spread);
    }
    if (turns) {
      here.forEach(({ part, piece, uses }, i) => {
        printer.begin();
        for (let k = 0; k < part.tops.length; k++) {
          // One part after another, what lies on the part is printed after all else of the layer, so it goes there and back each time.
          const { f, body, on } = touching[i]!, first = uses[k]! | (on[k]! & (1 << body)), main = change(first), after = f ? on[k]! & ~first : 0, last = after ? change(after) : null, n = main.n + (last?.n ?? 0), cool = Math.max(main.cool, last?.cool ?? 0), took = main.took + (last?.took ?? 0), t = time(part, k), more = time(piece, k), held = heldFor[i]![k]!, all = layer(cool, { s: t.s + more.s, a: t.a + more.a, b: t.b + more.b, mm: t.mm + more.mm, held, one: Math.max(t.one, more.one) }), beside = piece ? all - layer(cool, { ...t, held }) : 0;
          seconds += all;
          only += beside;
          if (beside || n) blame([[i, 1]], part.tops[k]!, took + beside, n);
        }
      });
    } else {
      // Together: every height once, with all parts that have a layer there.
      const heights = new Map<number, { u: number; who: [object: number, uses: number][] } & Took>();
      here.forEach(({ part, piece, uses: all }, i) => part.tops.forEach((z, k) => { const key = Math.round(z * 1000), l = heights.get(key) ?? { u: 0, who: [], s: 0, a: 0, b: 0, mm: 0, held: 0, one: 0 }; l.held += heldFor[i]![k]!; const uses = all[k]! | touching[i]!.on[k]!; l.u |= uses; l.who.push([i, uses]); for (const w of [part, piece]) { const { s, a, b, mm, one } = time(w, k); l.s += s; l.a += a; l.b += b; l.mm += mm; l.one = Math.max(l.one, one); } heights.set(key, l); }));
      const list = [...heights].sort((a, b) => a[0] - b[0]);
      // For a picture of every layer the head goes aside where the plate moves: the slicer always counts it, but not one part after another.
      const photo = first(settings.printer_structure) === 'i3' ? E.photoSeconds : 0;
      seconds += ownLayers * photo;
      let last = -1;
      list.forEach(([, l], k) => { if (bits(l.u).length > 1 || (k && l.u !== list[k - 1]![1].u)) last = k; });
      const several = new Set(list.flatMap(([, l]) => bits(l.u))).size > 1;
      const high = (k: number): number => (list[k]![0] - (list[k - 1]?.[0] ?? 0)) / 1000, kinds = [settings.filament_adhesiveness_category ?? ''].flat();
      const towerOn = tower && several ? toolTower(list.slice(0, Math.max(last, 0) + 1).map(([, l], k) => ({ h: high(k), uses: bits(l.u) })), filaments.map((f, i) => ({ primeMm3: f.primeMm3, flow: f.flow, kind: String(kinds[i] ?? '') })), num(settings.prime_tower_infill_gap, 150) / 100, project('nozzle_diameter', 0.4) / 2, tools ? T : T[kind]) : null;
      list.forEach(([z, l], k) => {
        const { n, cool, primes, took } = change(l.u), h = high(k);
        let more = 0;
        if (towerOn && k <= Math.max(last, 0)) {
          const { laid, seconds: s } = towerOn(k, primes.map(([f]) => f), nozzles.now || 1);
          // Where nothing is changed the way to the tower is not in the time of a change yet.
          if (tools) { more = s; if (!n) { seconds += T.waySeconds; only += T.waySeconds; } }
          else more = laid.reduce((sum, [f, mm3]) => sum + mm3 / Math.min(E.towerMm2S * h, E.towerFlowShare * flowOf(filaments[f - 1], nozzleOf[f] ?? 0)), E.towerSeconds * n);
          if (n) changing += more;
          for (const [f, mm3] of laid) { add(gram(mm3, f), f); bin += gram(mm3, f); }
        }
        seconds += layer(cool, { ...l, s: l.s + more, held: l.held + photo });
        only += more;
        if (n) { const by = shares(l.who.map(([, has]) => has)); blame(l.who.map(([i], j) => [i, by[j]!]), z / 1000, took + more, n); }
      });
    }
    return { seconds, grams, binGrams: bin, changes, swaps, changeSeconds: changing, waste: { seconds: only, grams: bin - support }, causes: [...causes.values()], each, support: here.reduce((n, { part }) => n + part.supportMm3, 0) >= E.leastSupportMm3 };
  });
}
