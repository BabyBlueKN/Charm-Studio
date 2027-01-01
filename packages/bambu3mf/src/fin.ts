/**
 * A thin fin on the plate beside a part, tied to it by small level tines: a hold for a part that is tall on little, in place of a brim. The owner's idea after a video
 * (Slant 3D, "You Don't Use Fins Enough"), with three things taken from it:
 * - the tines lie LEVEL with the plate, also where the face leans, so each is a line across the gap and no pile of dots (Bambu Studio draws it as a loop: out on one side
 *   and back on the other);
 * - they are joined to the part (`intoMm` above 0), so one fin on one side pulls and pushes; with 0 they end at the face and only touch;
 * - the fin is thin and only its base is wide: a small flat ellipse on the plate that keeps clear of the part.
 * The fin stands in an upright plane through `at` along `out`. Its edge toward the part follows the part at `gapMm`. Higher up it comes back toward the part by no more than
 * `backPer` for each mm of height (0: never), so it needs no support itself: what hangs is the end of a line in the fin's own plane. Layer by layer a tine ends where that layer of the part is, which is how it is sliced.
 * How large things are: `finDefaults`. FIRST VALUES, NOTHING HERE HAS BEEN PRINTED.
 */
import { Solid } from './fan';
import { boundsOf, farFrom, gridOf, hullOf, sectionAt } from './hold';
import type { Mesh } from './writer';

export interface TineRules {
  wideMm: number; highMm: number;
  /** The top of the lowest one above the plate, and from one to the next. */
  firstMm: number; everyMm: number;
  /** How far it goes into the part. 0: it ends at the face. */
  intoMm: number;
  /** How far it goes into the fin. */
  rootMm: number;
  /** The longest it may be between fin and part; a longer one is left out. */
  spanMm: number;
}
export interface FinRules {
  thickMm: number;
  /** Level room between the fin and the part. */
  gapMm: number;
  /** The tines reach so much of the part's height; the fin ends `overMm` above the highest. */
  upTo: number; overMm: number;
  /** How long the fin is at its top, and how much longer at the plate for each mm of its height. */
  topMm: number; spread: number;
  stepMm: number;
  /** How far its edge may come back toward a part that leans away, mm for each mm of height. Without: never. */
  backPer?: number;
  tine: TineRules;
  /** Its foot: an ellipse `overMm` longer than the fin at each end and `wideMm` across, `highMm` thick, no nearer to the part than `clearMm`. */
  base: { overMm: number; wideMm: number; highMm: number; clearMm: number; sides: number };
}
/** Where a fin stands: its tines meet the part at this spot seen from above, and `out` is the level way from the part to the fin. */
export interface FinAt { x: number; y: number; out: readonly [number, number] }
export interface FinTine { /** Where it meets the part, at its top. */ at: [number, number, number]; /** Where it leaves the fin. */ from: [number, number]; /** Between fin and part, the longest of its layers. */ spanMm: number; layers: number; /** The triangle of the part that it meets. */ face: number }
export interface Fin { mesh: Mesh; mm3: number; footMm2: number; highMm: number; /** At the plate, from its edge near the part to its far end. */ longMm: number; tines: FinTine[]; /** What the tines meet the part with. */ touchMm2: number }

/** The tops of the layers up to `high`. */
function layerTops(firstMm: number, layerMm: number, high: number): number[] {
  const tops: number[] = [];
  for (let z = firstMm; z < high + layerMm - 1e-6; z += layerMm) tops.push(z);
  return tops;
}

/**
 * How far out the part reaches in each layer, within the strip of the fin: along `out` from `at`, or -Infinity where the layer has nothing of it there.
 * Asked half way up each layer, as the slicer does. `of`: the triangle that reaches so far.
 */
function reach(part: Mesh, at: FinAt, ox: number, oy: number, half: number, tops: readonly number[], firstMm: number, layerMm: number, low: number): { far: Float64Array; of: Int32Array } {
  const r = new Float64Array(tops.length).fill(-Infinity), of = new Int32Array(tops.length).fill(-1), p = part.positions, t = part.indices;
  const mid = (k: number): number => (k ? tops[k]! - layerMm / 2 : firstMm / 2), u = new Float64Array(3), s = new Float64Array(3), z = new Float64Array(3);
  for (let q = 0; q < t.length; q += 3) {
    for (let k = 0; k < 3; k++) { const i = 3 * t[q + k]!, dx = p[i]! - at.x, dy = p[i + 1]! - at.y; u[k] = dx * ox + dy * oy; s[k] = dy * ox - dx * oy; z[k] = p[i + 2]! - low; }
    if (Math.min(s[0]!, s[1]!, s[2]!) > half || Math.max(s[0]!, s[1]!, s[2]!) < -half) continue;
    const zl = Math.min(z[0]!, z[1]!, z[2]!), zh = Math.max(z[0]!, z[1]!, z[2]!);
    // The first layer whose middle is not below the triangle.
    let k = zl <= firstMm / 2 ? 0 : Math.max(1, Math.ceil((zl - firstMm - layerMm / 2) / layerMm - 1e-9) + 1);
    for (; k < tops.length && mid(k) <= zh; k++) {
      const h = mid(k), cut: [number, number][] = [];
      for (let e = 0; e < 3; e++) { const a = e, b = (e + 1) % 3; if (z[a]! < h === z[b]! < h) continue; const w = (h - z[a]!) / (z[b]! - z[a]!); cut.push([u[a]! + w * (u[b]! - u[a]!), s[a]! + w * (s[b]! - s[a]!)]); }
      if (cut.length < 2) continue;
      const [a, b] = [cut[0]!, cut[1]!];
      // The piece of that line inside the strip.
      let from = 0, to = 1;
      const ds = b[1] - a[1];
      if (Math.abs(ds) < 1e-12) { if (Math.abs(a[1]) > half) continue; } else { const w0 = (-half - a[1]) / ds, w1 = (half - a[1]) / ds; from = Math.max(0, Math.min(w0, w1)); to = Math.min(1, Math.max(w0, w1)); if (from > to) continue; }
      const out = Math.max(a[0] + from * (b[0] - a[0]), a[0] + to * (b[0] - a[0]));
      if (out > r[k]!) { r[k] = out; of[k] = q / 3; }
    }
  }
  return { far: r, of };
}

/**
 * The fin for a part as it is printed, or null where no tine finds the part. `layers`: the first layer and the others, mm, as the part is sliced.
 * `tine`: other tines than `r.tine`, where only they differ.
 */
export function finFor(part: Mesh, at: FinAt, layers: { firstMm: number; layerMm: number }, r: FinRules, tine: TineRules = r.tine): Fin | null {
  const p = part.positions, long = Math.hypot(at.out[0], at.out[1]);
  if (!long || !p.length) return null;
  let low = Infinity, top = -Infinity;
  for (let i = 2; i < p.length; i += 3) { low = Math.min(low, p[i]!); top = Math.max(top, p[i]!); }
  const ox = at.out[0] / long, oy = at.out[1] / long, { firstMm, layerMm } = layers, tall = top - low, tops = layerTops(firstMm, layerMm, tall);
  const { far } = reach(part, at, ox, oy, Math.max(r.thickMm, tine.wideMm) / 2 + r.stepMm / 4, tops, firstMm, layerMm, low), { far: met, of: faces } = reach(part, at, ox, oy, tine.wideMm / 2, tops, firstMm, layerMm, low);
  const start = far.find((v) => Number.isFinite(v));
  if (start === undefined) return null;
  // The edge toward the part: its room in every layer, and back toward the part higher up by no more than `backPer`. `most`: the furthest it has been, where the fin goes down to the plate.
  const edge = new Float64Array(tops.length), most = new Float64Array(tops.length), lean = (r.backPer ?? 0) * layerMm;
  for (let k = 0, e = start + r.gapMm, m = e; k < tops.length; k++) { if (Number.isFinite(far[k]!)) e = Math.max(far[k]! + r.gapMm, e - lean); m = Math.max(m, e); edge[k] = e; most[k] = m; }
  // The tines, each some whole layers that end at a layer's top.
  const n = Math.max(1, Math.round(tine.highMm / layerMm)), layerAt = (z: number): number => Math.max(0, Math.round((z - firstMm) / layerMm)), made: { k: number; span: number }[] = [];
  for (let z = tine.firstMm; z <= r.upTo * tall + 1e-6; z += tine.everyMm) {
    const k = layerAt(z);
    if (k - n + 1 < 1 || k >= tops.length) continue;
    let span = 0, all = true;
    for (let j = k - n + 1; j <= k; j++) { if (!Number.isFinite(met[j]!)) all = false; else span = Math.max(span, edge[j]! - met[j]!); }
    if (all && span <= tine.spanMm + 1e-6 && !made.some((m) => m.k === k)) made.push({ k, span });
  }
  if (!made.length) return null;
  const last = Math.min(tops.length - 1, layerAt(tops[made[made.length - 1]!.k]! + r.overMm)), high = tops[last]!, u0 = most[0]!, u1 = most[last]! + r.topMm, end = u1 + r.spread * high, c = r.stepMm;
  const solid = new Solid();
  // The fin: as high as its edge allows, and down to the plate at its far end. Each step takes the height of the one before, so that it is nowhere nearer than its room.
  const room = (u: number): number => { let k = -1; while (k + 1 <= last && most[k + 1]! <= u + 1e-9) k++; return k < 0 ? 0 : tops[k]!; };
  const count = Math.max(2, Math.ceil((end - u0) / c) + 1), heights: number[] = [];
  for (let i = 0; i < count; i++) { const u = u0 + i * c, slope = u <= u1 ? high : (high * (end - u)) / (end - u1); heights.push(Math.max(firstMm, Math.min(room(i ? u - c : u), slope))); }
  solid.wall({ turned: false, at: 0, thick: r.thickMm, from: u0, low: heights.map(() => 0), high: heights }, c);
  // Where its edge has come back toward the part: a strip in each layer, from the edge into the fin that stands below.
  for (let k = 1; k <= last; k++) if (edge[k]! < most[k]! - 1e-6) solid.box(edge[k]!, -r.thickMm / 2, tops[k]! - layerMm, most[k]! + 2 * c + tine.rootMm, r.thickMm / 2, tops[k]!);
  // Its foot.
  const from = u0 + Math.max(0, r.base.clearMm - r.gapMm), to = u0 + (count - 1) * c, a = (to - from) / 2 + r.base.overMm, b = r.base.wideMm / 2, mid = (from + to) / 2;
  let ring: [number, number][] = Array.from({ length: r.base.sides }, (_, i) => { const w = (2 * Math.PI * i) / r.base.sides; return [mid + a * Math.cos(w), b * Math.sin(w)]; });
  // Nothing of it nearer to the part than where it starts.
  const cutAt = from, kept: [number, number][] = [];
  for (let i = 0; i < ring.length; i++) {
    const g = ring[i]!, h = ring[(i + 1) % ring.length]!, gin = g[0] >= cutAt, hin = h[0] >= cutAt;
    if (gin) kept.push(g);
    if (gin !== hin) { const w = (cutAt - g[0]) / (h[0] - g[0]); kept.push([cutAt, g[1] + w * (h[1] - g[1])]); }
  }
  ring = kept;
  const o = solid.positions.length / 3, m = ring.length;
  for (const zed of [0, r.base.highMm]) for (const [x, y] of ring) solid.positions.push(x, y, zed);
  let area = 0;
  for (let i = 1; i + 1 < m; i++) { solid.indices.push(o, o + i + 1, o + i, o + m, o + m + i, o + m + i + 1); area += Math.abs((ring[i]![0] - ring[0]![0]) * (ring[i + 1]![1] - ring[0]![1]) - (ring[i + 1]![0] - ring[0]![0]) * (ring[i]![1] - ring[0]![1])) / 2; }
  for (let i = 0; i < m; i++) { const j = (i + 1) % m; solid.indices.push(o + i, o + j, o + m + j, o + i, o + m + j, o + m + i); }
  solid.mm3 += area * r.base.highMm; solid.footMm2 += area;
  // The tines, layer by layer: from inside the fin to the part as that layer has it.
  const tines: FinTine[] = [];
  let touchMm2 = 0;
  for (const { k, span } of made) {
    for (let j = k - n + 1; j <= k; j++) { solid.box(met[j]! - tine.intoMm, -tine.wideMm / 2, tops[j]! - layerMm, edge[j]! + tine.rootMm, tine.wideMm / 2, tops[j]!); touchMm2 += tine.wideMm * layerMm; }
    tines.push({ at: [at.x + met[k]! * ox, at.y + met[k]! * oy, low + tops[k]!], from: [at.x + edge[k]! * ox, at.y + edge[k]! * oy], spanMm: span, layers: n, face: faces[k]! });
  }
  const back = new Float64Array(solid.positions.length);
  for (let i = 0; i < back.length; i += 3) { const u = solid.positions[i]!, s = solid.positions[i + 1]!; back[i] = at.x + u * ox - s * oy; back[i + 1] = at.y + u * oy + s * ox; back[i + 2] = solid.positions[i + 2]! + low; }
  return { mesh: { positions: back, indices: Uint32Array.from(solid.indices) }, mm3: solid.mm3, footMm2: solid.footMm2, highMm: high, longMm: to - u0, tines, touchMm2 };
}

export interface FinHoldRules {
  fin: FinRules;
  /** A thin part on its edge: seen from above no wider than this share of its length and of its height (`onEdge`). */
  plate: number;
  /** A column: seen from above no longer than this share of its height (`isColumn`). Fins stand round it instead of along it. */
  column: number;
  /** How many fins: at least, and at most. */
  least: number; most: number;
  /** Places are tried every so far along the long way of the part, no nearer to its ends than `endMm`. */
  everyMm: number; endMm: number;
  /** A fin counts with so many tines, the highest at this share of the part's height or more; one with fewer than `strong` of the most tines found is not taken. */
  tines: number; reach: number; strong: number;
  /** The feet of the fins are made so many times as wide, one after the other, until they hold; two fins stand a foot's width and `betweenMm` apart. */
  grow: readonly number[]; betweenMm: number;
  /** What they have to hold: a knock of `knockN` at the top, `knockTimes` as hard, against the grip of the first layer on the plate. Looked at in squares of `cellMm`. */
  knockN: number; knockTimes: number; gripMPa: number; cellMm: number;
}
export interface FinHold {
  fins: Fin[]; at: FinAt[];
  /** What holds over what turns it, the weakest way round; from 1 it holds. */
  holds: number;
  /** The long way of the part seen from above. The fins stand across it. */
  along: [number, number];
  /** How many times as wide the feet were made. */
  grown: number;
  /** How high above the part's lowest point the tines reach: the least of the fins. */
  toMm: number;
  footMm2: number; mm3: number; tines: number; touchMm2: number;
  /** So many tines end on skin that is seen later, where each leaves a mark; without `hidden` all of them. */
  seen: number;
}

/** The long way of a part seen from above: along the side of its outline that it is narrowest across. `mid`: the middle of that narrow width. */
function longWay(part: Mesh): { t: [number, number]; n: [number, number]; wide: number; from: number; to: number; mid: number } {
  const p = part.positions, points: [number, number][] = [];
  for (let i = 0; i < p.length; i += 3) points.push([p[i]!, p[i + 1]!]);
  const hull = hullOf(points);
  let best = { t: [1, 0] as [number, number], n: [0, 1] as [number, number], wide: Infinity, from: 0, to: 0, mid: 0 };
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i]!, b = hull[(i + 1) % hull.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-9) continue;
    const t: [number, number] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n: [number, number] = [-t[1], t[0]];
    let lo = Infinity, hi = -Infinity, from = Infinity, to = -Infinity;
    for (const [x, y] of hull) { const w = x * n[0] + y * n[1], s = x * t[0] + y * t[1]; lo = Math.min(lo, w); hi = Math.max(hi, w); from = Math.min(from, s); to = Math.max(to, s); }
    if (hi - lo < best.wide - 1e-9) best = { t, n, wide: hi - lo, from, to, mid: (lo + hi) / 2 };
  }
  return best;
}

/** Whether a part is thin and stands on its edge, like a bowl or a plate: only such a one gets fins by itself. As it lies, its lowest point on the plate. */
export function onEdge(part: Mesh, r: Pick<FinHoldRules, 'plate'>): boolean {
  if (!part.positions.length) return false;
  const { lo, hi } = boundsOf([part]), way = longWay(part);
  return way.wide <= r.plate * Math.min(way.to - way.from, hi[2]! - lo[2]!);
}

/** Whether a part is tall on little to every side, like a column or a post. As it lies, its lowest point on the plate. */
export function isColumn(part: Mesh, r: Pick<FinHoldRules, 'column'>): boolean {
  if (!part.positions.length) return false;
  const { lo, hi } = boundsOf([part]), way = longWay(part);
  return Math.max(way.to - way.from, way.wide) <= r.column * (hi[2]! - lo[2]!);
}

/**
 * The fins that may come by themselves: for a thin part on its edge (`onEdge`) or a column (`isColumn`) which they hold by the sums. `neckMm`: how high a thin neck of it is; on its edge a thin part is one
 * from the first layer, and the fins hold what is above a neck only when their tines reach above it. Null: it is no such part, or they would not hold it.
 */
export function finsAlone(part: Mesh, hidden: ArrayLike<number> | null, layers: { firstMm: number; layerMm: number }, r: FinHoldRules, neckMm = 0, side: 1 | -1 = 1): FinHold | null {
  if (!onEdge(part, r) && !isColumn(part, r)) return null;
  const hold = finsFor(part, hidden, layers, r, side);
  return hold && hold.holds >= 1 && hold.toMm > neckMm ? hold : null;
}

/**
 * Fins that hold a part which is tall on little, such as a thin bowl on its edge: they stand across its long way, on one side, each joined to it by its tines.
 * `hidden`: 1 for each triangle that is not seen later; the side with more of those is taken, else the one with more tines. `side`: 1 or -1 takes the other side.
 * A column has no room for two side by side: there they stand round it (`roundIt`).
 * Their feet are made wider until they hold by `FinHoldRules.knockN`. Null: fewer than `least` fins find the part. `holds` below 1: they would not hold it.
 */
export function finsFor(part: Mesh, hidden: ArrayLike<number> | null, layers: { firstMm: number; layerMm: number }, r: FinHoldRules, side: 1 | -1 = 1): FinHold | null {
  const along = alongIt(part, hidden, layers, r, side);
  if ((along && along.holds >= 1) || !isColumn(part, r)) return along;
  const round = roundIt(part, hidden, layers, r, side);
  return round && (!along || round.holds > along.holds) ? round : along;
}

const seenOf = (fins: readonly Fin[], hidden: ArrayLike<number> | null): number => fins.reduce((a, f) => a + f.tines.filter((t) => !hidden?.[t.face]).length, 0);
/** With feet so many times as wide. */
const grownBy = (fin: FinRules, by: number): FinRules => ({ ...fin, base: { ...fin.base, wideMm: fin.base.wideMm * by, overMm: fin.base.overMm * by } });

/**
 * Fins round a column: two at a right angle, at two neighboring corners where it has corners (the owner's idea of 2026-12-31), and three evenly round it only where two do not hold it with their
 * widest feet. Each from the middle of its outline outward. Of the ways round the one with the fewest tines on skin that is seen; `side` -1 takes the opposite one.
 */
function roundIt(part: Mesh, hidden: ArrayLike<number> | null, layers: { firstMm: number; layerMm: number }, r: FinHoldRules, side: 1 | -1): FinHold | null {
  const { lo, hi } = boundsOf([part]), tall = hi[2]! - lo[2]!, way = longWay(part), s = (way.from + way.to) / 2, x = s * way.t[0] + way.mid * way.n[0], y = s * way.t[1] + way.mid * way.n[1], eighth = Math.PI / 4;
  const spot = (k: number): FinAt => { const c = Math.cos(k * eighth), q = Math.sin(k * eighth); return { x, y, out: [c * way.t[0] + q * way.n[0], c * way.t[1] + q * way.n[1]] }; };
  const known = new Map<number, Fin | null>(), good = (k: number): Fin | null => {
    if (!known.has(k)) { const fin = finFor(part, spot(k), layers, r.fin); known.set(k, fin && fin.tines.length >= r.tines && fin.tines[fin.tines.length - 1]!.at[2] - lo[2]! >= r.reach * tall ? fin : null); }
    return known.get(k)!;
  };
  let best: FinHold | null = null;
  for (const steps of [[0, 2], [0, 8 / 3, 16 / 3]]) {
    if (steps.length < r.least || steps.length > r.most) continue;
    // The corners first, then the faces.
    const ways = [1, 3, 5, 7, 0, 2, 4, 6].flatMap((from) => { const at = steps.map((k) => (from + k) % 8), fins = at.map(good); return fins.every((f): f is Fin => !!f) ? [{ from, at, seen: seenOf(fins, hidden) }] : []; });
    if (!ways.length) continue;
    const least = ways.reduce((a, w) => (w.seen < a.seen ? w : a)), chosen = (side === -1 && ways.find((w) => w.from === (least.from + 4) % 8)) || least;
    for (const grown of r.grow) {
      const made = stood(part, chosen.at.map(spot), layers, grownBy(r.fin, grown), r, lo, tall);
      if (!made) break;
      const hold: FinHold = { ...made, seen: seenOf(made.fins, hidden), along: way.t, grown, toMm: Math.min(...made.fins.map((f) => f.tines[f.tines.length - 1]!.at[2])) - lo[2]! };
      if (!best || hold.holds > best.holds) best = hold;
      if (hold.holds >= 1) return hold;
    }
  }
  return best;
}

/** Fins across the long way of a part, all on one side. */
function alongIt(part: Mesh, hidden: ArrayLike<number> | null, layers: { firstMm: number; layerMm: number }, r: FinHoldRules, side: 1 | -1): FinHold | null {
  const p = part.positions, t = part.indices;
  if (!p.length) return null;
  const { lo, hi } = boundsOf([part]), tall = hi[2]! - lo[2]!, way = longWay(part), ends = way.to - way.from > 2 * r.endMm + 1e-9 ? r.endMm : (way.to - way.from) / 2;
  const places: number[] = [];
  for (let s = way.from + ends; s <= way.to - ends + 1e-9; s += r.everyMm) places.push(s);
  // How much hidden skin looks to each side.
  const shown = [0, 0];
  if (hidden) for (let q = 0; q < t.length; q += 3) {
    if (!hidden[q / 3]) continue;
    const [a, b, c] = [3 * t[q]!, 3 * t[q + 1]!, 3 * t[q + 2]!], ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz), to = l ? (nx * way.n[0] + ny * way.n[1]) / l : 0;
    if (Math.abs(to) > 0.5) shown[to > 0 ? 0 : 1]! += l / 2;
  }
  const spot = (s: number, sign: number): FinAt => ({ x: s * way.t[0] + way.mid * way.n[0], y: s * way.t[1] + way.mid * way.n[1], out: [sign * way.n[0], sign * way.n[1]] });
  const sides = [1, -1].map((sign, i) => {
    const found = places.flatMap((s) => { const at = spot(s, sign), fin = finFor(part, at, layers, r.fin); return fin && fin.tines.length >= r.tines && fin.tines[fin.tines.length - 1]!.at[2] - lo[2]! >= r.reach * tall ? [{ s, at, tines: fin.tines.length }] : []; });
    const most = Math.max(0, ...found.map((f) => f.tines));
    return { found: found.filter((f) => f.tines >= r.strong * most), hiddenMm2: shown[i]!, most };
  });
  // The side that is seen least, then the one with more tines; `side` -1 turns that round.
  const order = [0, 1].sort((a, b) => sides[b]!.hiddenMm2 - sides[a]!.hiddenMm2 || sides[b]!.most - sides[a]!.most);
  if (side === -1) order.reverse();
  let best: FinHold | null = null;
  for (const i of order) {
    const { found } = sides[i]!;
    // Wider feet before one more fin: a fin more is tines more to cut off.
    for (let count = r.least; count <= r.most; count++) for (const grown of r.grow) {
      const rules = grownBy(r.fin, grown), made = standing(part, found, count, rules.base.wideMm + r.betweenMm, layers, rules, r, lo, tall);
      if (!made) break;
      const hold: FinHold = { ...made, seen: seenOf(made.fins, hidden), along: way.t, grown, toMm: Math.min(...made.fins.map((f) => f.tines[f.tines.length - 1]!.at[2])) - lo[2]! };
      if (!best || hold.holds > best.holds) best = hold;
      if (hold.holds >= 1) return hold;
    }
    // The other side only when this one has no place for fins at all.
    if (best) return best;
  }
  return best;
}

/** `count` fins of those found, as far apart as they can be, with feet that keep clear of the part and of each other; and how well they hold it. Null: there is no room for so many. */
function standing(part: Mesh, found: readonly { s: number; at: FinAt; tines: number }[], count: number, apart: number, layers: { firstMm: number; layerMm: number }, rules: FinRules, r: FinHoldRules, lo: readonly number[], tall: number): Omit<FinHold, 'along' | 'grown' | 'toMm' | 'seen'> | null {
  if (!found.length || count < 1) return null;
  const first = found[0]!.s, last = found[found.length - 1]!.s;
  if (count > 1 && last - first < (count - 1) * apart - 1e-9) return null;
  // Evenly between the two outermost places, each at the place found that is nearest.
  const taken: typeof found[number][] = [];
  for (let k = 0; k < count; k++) {
    const want = count === 1 ? (first + last) / 2 : first + (k * (last - first)) / (count - 1), near = found.filter((f) => taken.every((o) => Math.abs(o.s - f.s) >= apart - 1e-9)).sort((a, b) => Math.abs(a.s - want) - Math.abs(b.s - want))[0];
    if (!near) return null;
    taken.push(near);
  }
  return stood(part, taken.sort((a, b) => a.s - b.s).map((f) => f.at), layers, rules, r, lo, tall);
}

/** Fins at these places, and how well they hold the part. Null: one of them finds no place, or its foot comes too near to the part. */
function stood(part: Mesh, at: FinAt[], layers: { firstMm: number; layerMm: number }, rules: FinRules, r: FinHoldRules, lo: readonly number[], tall: number): Omit<FinHold, 'along' | 'grown' | 'toMm' | 'seen'> | null {
  const fins: Fin[] = [];
  for (const spot of at) { const fin = finFor(part, spot, layers, rules); if (!fin) return null; fins.push(fin); }
  // The first layers of the part and of the fins, on one sheet of squares.
  const all = [part, ...fins.map((f) => f.mesh)], b = boundsOf(all), g = gridOf(b.lo, b.hi, r.cellMm, r.cellMm), z = lo[2]! + layers.firstMm / 2;
  const own = sectionAt([part], z, g), above = sectionAt([part], lo[2]! + rules.base.highMm - layers.layerMm / 2, g), near = farFrom((i) => !!own[i] || !!above[i], g), feet = sectionAt(fins.map((f) => f.mesh), z, g);
  // A foot that comes nearer to the part than its room, anywhere, is no foot to print.
  for (let i = 0; i < feet.length; i++) if (feet[i] && near[i]! < rules.gapMm - r.cellMm) return null;
  let n = 0, cx = 0, cy = 0;
  for (let i = 0; i < feet.length; i++) if (feet[i] || own[i]) { n++; cx += i % g.w; cy += Math.floor(i / g.w); }
  if (!n) return null;
  cx /= n; cy /= n;
  // Against a knock at the top from any side: the first layer holds like a beam that is bent, with the grip of the plate at its far edge.
  let holds = Infinity;
  for (let deg = 0; deg < 180; deg += 15) {
    const dx = Math.cos((deg * Math.PI) / 180), dy = Math.sin((deg * Math.PI) / 180);
    let sum = 0, far = 0;
    for (let i = 0; i < feet.length; i++) if (feet[i] || own[i]) { const d = ((i % g.w) - cx) * dx + (Math.floor(i / g.w) - cy) * dy; sum += d * d; far = Math.max(far, Math.abs(d)); }
    const modulus = far ? ((sum + n / 12) * g.cell ** 4) / ((far + 0.5) * g.cell) : 0;
    holds = Math.min(holds, (r.gripMPa * modulus) / (r.knockTimes * r.knockN * tall));
  }
  return { fins, at, holds, footMm2: fins.reduce((a, f) => a + f.footMm2, 0), mm3: fins.reduce((a, f) => a + f.mm3, 0), tines: fins.reduce((a, f) => a + f.tines.length, 0), touchMm2: fins.reduce((a, f) => a + f.touchMm2, 0) };
}
