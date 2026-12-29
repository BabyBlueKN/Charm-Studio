/**
 * About how long plates take and what they weigh, before anything is sliced (W-65, slices 5 and 7): for choosing between print orders and
 * profiles. Worked out from what goes into the file: every layer of every part is cut once, and its walls, solid layers and filling are laid at the
 * speeds, flows and accelerations of the profile. What cannot be read from a profile is in `printEstimateDefaults`, fitted to sliced files
 * (tools/bambu/estimate-check.ts). The slicer's own figures replace these as soon as there are any.
 */
import { topsOfProfile } from './shapeLayers';
import { printEstimateDefaults as E } from '@charm-studio/defaults';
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
}
export interface EstimateFilament { hex: string; gramsPerCm3: number; /** The most it can flow, mm³/s. */ flow: number; /** A layer that takes less is slowed down, s. */ coolSeconds: number; /** Goes onto the prime tower after a change, mm³. */ primeMm3: number }
export interface EstimateInput {
  objects: readonly ObjectInput[];
  plates: readonly PlateInput[];
  /** Of the whole project: machine and profile, with what was changed. */
  settings: Readonly<Config>;
  filaments: readonly EstimateFilament[];
}
/** From one filament to another as the file says it (`flush_volumes_matrix`), so that what is shown is what is printed; worked out from the colours where it says nothing, or 0. Each nozzle has amounts and a multiplier of its own. */
function flushFrom(settings: Readonly<Config>, filaments: readonly EstimateFilament[], two: boolean): Flush {
  const n = filaments.length, matrix = [settings.flush_volumes_matrix ?? []].flat().map(Number), times = [settings.flush_multiplier ?? '1'].flat().map(Number);
  const said = n > 1 && matrix.length >= n * n && matrix.every(Number.isFinite), of = (a: number, b: number, nozzle: number): number | undefined => matrix[nozzle * n * n + (a - 1) * n + b - 1];
  return (a, b, nozzle = 0) => (said && (of(a, b, nozzle) ?? of(a, b, 0))! * ((times[nozzle] ?? times[0]) || 1)) || flushed(filaments[a - 1], filaments[b - 1], two);
}

const first = (v: unknown): string => String(Array.isArray(v) ? v[0] : v ?? '');
const num = (v: unknown, or: number): number => { const n = Number.parseFloat(first(v)); return Number.isFinite(n) ? n : or; };
/** A setting of a layer: of its range, its object, or the project. */
type Of = (key: string, or: number) => number;
const reader = (...from: readonly (Readonly<Config> | undefined)[]): Of => (key, or) => { for (const s of from) if (s && s[key] !== undefined) return num(s[key], or); return or; };

/** What one part puts on its layers. */
interface Work {
  /** Top of each layer. */
  tops: number[];
  /** Filaments of each layer, as bits. */
  uses: Uint32Array;
  /** For the lines themselves, without the least time of a layer. */
  seconds: Float64Array;
  mm3: Float64Array;
  /** Of all layers, by filament. */
  byFilament: Float64Array;
  /** The space under what has to be held up, and its area seen from below. */
  supportMm3: number;
  supportMm2: number;
}

function topsOf(o: ObjectInput, of: Of, heightMm: number): { top: number; h: number; of: Of }[] {
  const out: { top: number; h: number; of: Of }[] = [], usual = of('layer_height', 0.2), start = of('initial_layer_print_height', usual), at = (z: number): Of => { const r = o.ranges.find((q) => z >= q.minZ - 1e-6 && z < q.maxZ - 1e-6); return r ? (k, or) => (r.settings[k] !== undefined ? num(r.settings[k], or) : of(k, or)) : of; };
  if (o.layers) { let z = 0; for (const top of topsOfProfile(o.layers, start, heightMm)) { out.push({ top, h: top - z, of: at(z) }); z = top; } return out; }
  for (let z = 0; ;) {
    const here = at(z), h = z ? here('layer_height', usual) : start;
    if (!(h > 0) || (z && z + h / 2 > heightMm)) return out;
    out.push({ top: z += h, h, of: here });
  }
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
/** One mesh of an object, cut at the middle of every layer. */
function workOf(mesh: Pick<Mesh, 'positions' | 'indices'> & { paint?: ArrayLike<number> }, filament: number, layers: readonly { top: number; h: number; of: Of }[], count: number, filaments: readonly EstimateFilament[], machineAccel: number, support: boolean, strip = false, marks?: ReadonlyMap<number, string>): Work {
  const { positions: p, indices: t, paint } = mesh, n = layers.length, tops = layers.map((l) => l.top);
  const area = new Float64Array(n), around = new Float64Array(n), twice = new Float64Array(n), slow = [new Float64Array(n), new Float64Array(n), new Float64Array(n)], solid = new Float64Array(n), topSkin = new Float64Array(n), uses = new Uint32Array(n), inkAround = Array.from({ length: count + 1 }, () => new Float64Array(n)), inkFlat = Array.from({ length: count + 1 }, () => new Float64Array(n));
  const under = (z: number): number => { let a = 0, b = n; while (a < b) { const m = (a + b) >> 1; if (tops[m]! < z - 1e-6) a = m + 1; else b = m; } return a; }, mid = layers.map((l) => l.top - l.h / 2);
  let supportMm3 = 0, supportMm2 = 0;
  const from = new Float64Array(3), sup = layers[0]!.of('support_threshold_angle', 30), flatSupport = Math.cos((Math.max(1, sup) * Math.PI) / 180);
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
      twice[k]! += x0 * y1 - x1 * y0;
      around[k]! += long;
      inkAround[f]![k]! += long;
      if (over && step > 0.25) slow[step > 0.75 ? 2 : step > 0.5 ? 1 : 0]![k]! += long;
    }
    // Skin that the walls do not cover needs solid layers under it, or over it when it looks down.
    const bare = step === Infinity ? 1 : Math.max(0, 1 - loops / step);
    if (bare > 0) {
      const up = from[2] > 0, thick = l0.of(`${up ? 'top' : 'bottom'}_shell_thickness`, 0), least = l0.of(`${up ? 'top' : 'bottom'}_shell_layers`, up ? 5 : 3), kz = Math.min(n - 1, up ? under((lo + hi) / 2) : under((lo + hi) / 2 + 1e-5)), shells = Math.max(least, Math.ceil(thick / layers[kz]!.h - 1e-6));
      if (up) topSkin[kz]! += flat * bare;
      for (let s = 0; s < shells; s++) { const k = up ? kz - s : kz + s; if (k >= 0 && k < n) { solid[k]! += flat * bare; if (step === Infinity || step > 3) inkFlat[f]![k]! += flat; } }
    }
    if (support && over) { const m = marks?.get(q / 3), [here, none] = m ? sharesOf(m) : UNPAINTED, held = flat * (flat / big > flatSupport ? 1 - none : here); supportMm3 += held * ((lo + hi) / 2); supportMm2 += held; }
  }
  const seconds = new Float64Array(n), mm3 = new Float64Array(n), byFilament = new Float64Array(count + 1);
  for (let k = 0; k < n; k++) {
    const { h, of } = layers[k]!, line = around[k]!, A = (area[k] = Math.max(0, twice[k]! / 2));
    if (!line) continue;
    // Strips of one filament that only carry melt into one, without walls between them; and a strip needs hardly any moves.
    const start = k === 0, P = strip && of('sparse_infill_density', 15) < 100 ? line * E.strip.walls : line, moves = strip ? Math.min(line, E.strip.movesMm) : line, loops = of('wall_loops', 2), wo = of('outer_wall_line_width', 0.42), wi = of('inner_wall_line_width', 0.45), outer = Math.min(A, P * wo), inner = Math.min(A - outer, Math.max(0, loops - 1) * P * wi), inside = A - outer - inner;
    const full = of('sparse_infill_density', 15) / 100, bed = start ? inside : 0, close = Math.max(bed, Math.min(inside, solid[k]! * E.solidMore)), top = Math.min(close, topSkin[k]!), rest = (inside - close) * full;
    // The flow of the filament that most of the outline is printed with.
    let main = filament, most = -1;
    for (let f = 1; f <= count; f++) {
      if (inkAround[f]![k]! > most) { most = inkAround[f]![k]!; main = f; }
      // A colour that shows for less than this is too little to print, and there is no change for it.
      if (inkAround[f]![k]! > E.leastMm || inkFlat[f]![k]! > E.leastMm2) uses[k]! |= 1 << f;
    }
    uses[k]! |= 1 << main;
    const flow = filaments[main - 1]?.flow ?? 12, chord = Math.max(1, (Math.PI * inside) / P), accel = Math.min(machineAccel, of('default_acceleration', 6000));
    const lay = (mm2: number, w: number, speed: number, a: number, long: number): number => {
      if (mm2 <= 0) return 0;
      const v = Math.min(start ? of(w === 0 ? 'initial_layer_infill_speed' : 'initial_layer_speed', 50) : speed, flow / (w * h)), mm = mm2 / w;
      // Every line starts and ends slowly; a short one never gets to its speed.
      return mm / v + (mm / long) * Math.min(v / a, Math.sqrt(long / a) * 2);
    };
    const late = slow[0]![k]! + slow[1]![k]! + slow[2]![k]!, share = P ? Math.max(0, 1 - late / P) : 1, vo = of('outer_wall_speed', 200), over = (i: 0 | 1 | 2, key: string, or: number): number => { const v = of(key, or); return slow[i]![k]! / (v > 0 ? v : vo); };
    const wall = lay(outer * share, wo, vo, of('outer_wall_acceleration', accel) || accel, E.curveMm) + (start ? 0 : over(0, 'overhang_2_4_speed', 50) + over(1, 'overhang_3_4_speed', 30) + over(2, 'overhang_4_4_speed', 10) * E.airShare);
    const iw = of('internal_solid_infill_line_width', 0.42), sw = of('sparse_infill_line_width', 0.45);
    seconds[k] = wall + lay(inner, wi, of('inner_wall_speed', 300), accel, E.curveMm) + lay(close - top, iw, of('internal_solid_infill_speed', 250), accel, chord) + lay(top, iw, of('top_surface_speed', 200), of('top_surface_acceleration', 2000), chord) + lay(rest, sw, of('sparse_infill_speed', 270), accel, chord)
      + E.layerSeconds + moves * E.moveSecondsPerMm;
    mm3[k] = (outer + inner + close + rest) * h;
    // Level skin is all of its own colour, however short the outline of that colour is; everything else goes by the outline.
    const skin = inkFlat.reduce((n, i) => n + i[k]!, 0), level = Math.min(close, skin) * h;
    for (let f = 1; f <= count; f++) byFilament[f]! += (mm3[k]! - level) * (inkAround[f]![k]! / line) + (skin ? level * (inkFlat[f]![k]! / skin) : 0);
  }
  return { tops, uses, seconds, mm3, byFilament, supportMm3, supportMm2 };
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

/** What every object puts on its layers; worked out once for the choice of the nozzles and the estimate. */
const joinTo = (sum: Work, w: Work): void => { for (let k = 0; k < sum.seconds.length; k++) { sum.seconds[k]! += w.seconds[k]!; sum.mm3[k]! += w.mm3[k]!; } for (let f = 0; f < sum.byFilament.length; f++) sum.byFilament[f]! += w.byFilament[f]!; };
type Works = readonly { part: Work; piece: Work | null }[];
export function worksOf({ objects, settings, filaments }: Pick<EstimateInput, 'objects' | 'settings' | 'filaments'>): Works {
  const count = filaments.length, accel = reader(settings)('machine_max_acceleration_extruding', 12000);
  return objects.map((o): Works[number] => {
    const own = reader(o.settings, settings), volumes = (o.extra ?? []).filter((e) => !e.kind), others = volumes.filter((e) => e.own); let high = 0;
    for (const { mesh } of [o, ...others]) for (let i = 2; i < mesh.positions.length; i += 3) high = Math.max(high, mesh.positions[i]!);
    const auto = first(o.settings.enable_support ?? settings.enable_support) === '1' && !first(o.settings.support_type ?? settings.support_type).includes('manual');
    const layers = topsOf(o, own, high), of = (e: (typeof volumes)[number], support: boolean): Work => workOf(e.mesh, e.filament, layers.map((l) => ({ ...l, of: reader(e.settings, o.settings, settings) })), count, filaments, accel, support, e.strip, e.mesh.marks?.get('paint_supports')), part = workOf(o.mesh, o.filament, layers, count, filaments, accel, auto, false, o.mesh.marks?.get('paint_supports'));
    for (const w of others.map((e) => of(e, auto))) { joinTo(part, w); w.uses.forEach((u, k) => { part.uses[k]! |= u; }); part.supportMm3 += w.supportMm3; part.supportMm2 += w.supportMm2; }
    // Purge pieces are many small blocks; together they are one more part of the object.
    const extra = volumes.filter((e) => !e.own).map((e) => of(e, false));
    if (!extra.length) return { part, piece: null };
    const sum = extra[0]!;
    for (const w of extra.slice(1)) joinTo(sum, w);
    return { part, piece: sum };
  });
}
function orderOf(here: Works, turns: boolean): Order {
  if (turns) return here.map(({ part }) => [...part.uses]);
  const all = new Map<number, number>();
  for (const { part } of here) part.tops.forEach((z, k) => { const key = Math.round(z * 1000); all.set(key, (all.get(key) ?? 0) | part.uses[k]!); });
  return [[...all].sort((a, b) => a[0] - b[0]).map(([, u]) => u)];
}
/**
 * For each plate the filament that goes to the second nozzle, where a roll outside feeds it: the one with which least is flushed. Null: nothing would be saved. A roll
 * that hangs there for the plate before stays, as long as another one saves hardly more. `never`: for each plate, filaments that nozzle may not print.
 */
export function outsideFilaments(plates: readonly PlateInput[], filaments: readonly EstimateFilament[], works: Works, settings: Readonly<Config> = {}, never: readonly ReadonlySet<number>[] = []): (number | null)[] {
  let before: number | null = null;
  const flush = flushFrom(settings, filaments, true);
  return plates.map((plate, k) => {
    const order = orderOf(plate.objects.map((i) => works[i]!), plate.printSequence === 'by object'), used = bits(order.flat().reduce((a, b) => a | b, 0));
    const may = used.filter((f) => !never[k]?.has(f));
    if (used.length < 2 || !may.length) return null;
    const cost = (f: number): number => flushSum(order, [0, ...filaments.map((_, i) => (i + 1 === f ? 1 : 0))], flush, true);
    const all = may.map((f) => ({ f, mm3: cost(f) })), best = all.reduce((a, b) => (b.mm3 < a.mm3 - 1e-6 ? b : a)), same = all.find((c) => c.f === before);
    return (before = same && same.mm3 <= best.mm3 + E.flush.two.lighter ? same.f : best.f);
  });
}

export function estimatePlates({ objects, plates, settings, filaments }: EstimateInput, works: Works = worksOf({ objects, settings, filaments })): PlateEstimate[] {
  const project = reader(settings), count = filaments.length, gram = (mm3: number, f: number): number => (mm3 / 1000) * (filaments[f - 1]?.gramsPerCm3 ?? 1.24);
  const load = project('machine_load_filament_time', 25) + project('machine_unload_filament_time', 29), swap = project('machine_switch_extruder_time', 5), two = Array.isArray(settings.nozzle_diameter) && settings.nozzle_diameter.length > 1, tower = first(settings.enable_prime_tower) !== '0';
  return plates.map((plate): PlateEstimate => {
    const here = plate.objects.map((i) => works[i]!), turns = plate.printSequence === 'by object';
    const each = filaments.map(() => 0);
    let seconds = E.readySeconds, grams = 0, bin = 0, changes = 0, swaps = 0, changing = 0;
    const add = (g: number, f: number): void => { grams += g; if (each[f - 1] !== undefined) each[f - 1]! += g; };
    const flush = flushFrom(settings, filaments, two);
    const nozzleOf = !two ? Array.from({ length: count + 1 }, () => 0) : plate.filamentMapMode === 'Manual' ? [0, ...(plate.filamentMaps ?? []).map((e) => (e === 2 ? 1 : 0))] : bestNozzles(orderOf(here, turns).flat(), count, flush);
    const printer = printerOf(nozzleOf, flush, two, turns ? here.length : 1), { nozzles } = printer;
    /** The filaments of one layer: what is in the nozzle goes first. */
    const change = (u: number): { n: number; cool: number; primes: [number, number][] } => {
      const { all, turns: list } = printer.layer(u), cool = Math.max(0, ...all.map((f) => filaments[f - 1]?.coolSeconds ?? 0)), primes: [number, number][] = [];
      for (const { f, first: start, over, from, mm3, inIt } of list) {
        if (start) continue;
        primes.push([f, (filaments[f - 1]?.primeMm3 ?? 30) * E.primeShare]);
        let took = over ? swap : 0;
        if (from) {
          // A fine nozzle lets far less through, so flushing takes most of the time there.
          const flow = Math.min(E.flush.flow, E.flush.flowShare * (filaments[f - 1]?.flow ?? 12));
          // Flushed though it was in there all the time: nothing is cut or loaded.
          took += inIt ? E.swapSeconds + mm3 / (E.flush.inItShare * flow) : load + E.changeSeconds + mm3 / flow;
          bin += gram(mm3, f);
          add(gram(mm3, f), f);
        } else {
          took += E.swapSeconds;
          swaps++;
        }
        seconds += took;
        changing += took;
      }
      changes += primes.length;
      return { n: primes.length, cool, primes };
    };
    for (const { part, piece } of here) {
      for (let f = 1; f <= count; f++) add(gram(part.byFilament[f]!, f) + gram(piece?.byFilament[f] ?? 0, f), f);
      if (piece) for (let f = 1; f <= count; f++) bin += gram(piece.byFilament[f]!, f);
      const held = part.supportMm3 * E.supportShare + part.supportMm2 * E.supportMm, f = bits(part.uses[0] ?? 0)[0] ?? 1;
      add(gram(held, f), f);
      bin += gram(held, f);
      seconds += held / E.supportFlow;
    }
    if (turns) {
      here.forEach(({ part, piece }) => {
        printer.begin();
        for (let k = 0; k < part.tops.length; k++) {
          const { cool } = change(part.uses[k]!);
          seconds += Math.max(cool, part.seconds[k]! + (piece?.seconds[k] ?? 0));
        }
      });
    } else {
      // Together: every height once, with all parts that have a layer there.
      const heights = new Map<number, { u: number; s: number }>();
      for (const { part, piece } of here) part.tops.forEach((z, k) => { const key = Math.round(z * 1000), l = heights.get(key) ?? { u: 0, s: 0 }; l.u |= part.uses[k]!; l.s += part.seconds[k]! + (piece?.seconds[k] ?? 0); heights.set(key, l); });
      const list = [...heights].sort((a, b) => a[0] - b[0]);
      let last = -1;
      list.forEach(([, l], k) => { if (bits(l.u).length > 1 || (k && l.u !== list[k - 1]![1].u)) last = k; });
      const several = new Set(list.flatMap(([, l]) => bits(l.u))).size > 1;
      list.forEach(([z, l], k) => {
        const { n, cool, primes } = change(l.u), h = (z - (list[k - 1]?.[0] ?? 0)) / 1000;
        let more = 0;
        if (tower && several && k <= Math.max(last, 0)) {
          const primed = primes.reduce((sum, [, mm3]) => sum + mm3, 0), built = Math.max(primed, E.towerMm2 * h);
          more = built / Math.min(E.towerMm2S * h, E.towerFlowShare * (filaments[nozzles.now - 1]?.flow ?? 12));
          if (n) changing += more;
          // Each filament primes for itself; what the tower needs beside that is laid by the last one.
          for (const [f, mm3] of [...primes, [nozzles.now || 1, built - primed] as const]) { add(gram(mm3, f), f); bin += gram(mm3, f); }
        }
        seconds += Math.max(cool, l.s + more);
      });
    }
    return { seconds, grams, binGrams: bin, changes, swaps, changeSeconds: changing, each, support: here.reduce((n, { part }) => n + part.supportMm3, 0) >= E.leastSupportMm3 };
  });
}
