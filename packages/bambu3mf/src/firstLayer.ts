/**
 * Edges that must fit and lie on the plate (W-70d): the first layer comes out a little wider than drawn, so a part that is pressed into another jams there. Such an edge is hidden once the parts
 * are together, and what is above it does not stand out further. Where it does, or where the Splitter has set the first layer back (`firstLayerBack` in packages/mesh), nothing is in the way.
 * The others are set back here by the same sizes, with a thin shape that is taken away from the part when it is sliced: so also for parts that were cut elsewhere. It is not left to the slicer's own
 * correction, which goes all round the part, seen edges too, and keeps the brim from touching it (`smallBrim.ts`). NOTHING HERE HAS BEEN PROVEN by a print.
 */
import { boundsOf, gridOf, sectionAt } from './hold';
import type { Mesh } from './writer';

export interface FitRules {
  /** Set back so far, all of it up to `fullMm` above the plate, less and less up to `goneMm`; so far beside what is seen nothing goes; a foot keeps at least this share of itself. */
  backMm: number;
  fullMm: number;
  goneMm: number;
  clearMm: number;
  leastShare: number;
  /** The first layer is looked at here, and what is above it there, mm over the plate; so much wider it may come out. */
  atMm: number;
  aboveMm: number;
  wideMm: number;
  /** Less edge than this is not worth it, mm. */
  leastMm: number;
  /** A line of the first layer is about so wide: what is narrower does not stand, and nothing may begin further beside it than half of that. */
  lineMm: number;
  /** The shape is worked out on squares of this size, in so many steps on the way back to full size. */
  cellMm: number;
  steps: number;
}
/** `mm`: how long the edge is that would jam. `without`: what is taken away for it. `leftMm`: of the edge that stays as it is, as too little would be left to stand on, of all of it or of a tip. */
export interface FitEdge { mm: number; leftMm: number; without: { positions: Float64Array; indices: number[] } | null }
type Flat = readonly [number, number];
interface Side { a: Flat; b: Flat; t: number }

/** The outline of a part at a height, each piece with the triangle it is on. The part is to the left of it. */
function outlineAt({ positions: p, indices: x }: Pick<Mesh, 'positions' | 'indices'>, z: number): Side[] {
  const out: Side[] = [];
  for (let q = 0; q < x.length; q += 3) {
    let from: Flat | null = null, to: Flat | null = null;
    for (let k = 0; k < 3; k++) {
      const a = x[q + k]!, b = x[q + ((k + 1) % 3)]!, ua = p[3 * a + 2]! > z, ub = p[3 * b + 2]! > z;
      if (ua === ub) continue;
      // Always from the same end, so that neighbours meet exactly.
      const [c, d] = a < b ? [a, b] : [b, a], s = (z - p[3 * c + 2]!) / (p[3 * d + 2]! - p[3 * c + 2]!), at: Flat = [p[3 * c]! + s * (p[3 * d]! - p[3 * c]!), p[3 * c + 1]! + s * (p[3 * d + 1]! - p[3 * c + 1]!)];
      if (ub) from = at; else to = at;
    }
    if (from && to && (from[0] !== to[0] || from[1] !== to[1])) out.push({ a: to, b: from, t: q / 3 });
  }
  return out;
}
/** Whether a place is inside an outline. The pieces are kept by rows, as this is asked for every piece of another. */
function insideOf(sides: readonly Side[]): (x: number, y: number) => boolean {
  const ROW = 0.5, rows = new Map<number, Side[]>();
  for (const s of sides) for (let r = Math.floor(Math.min(s.a[1], s.b[1]) / ROW); r <= Math.floor(Math.max(s.a[1], s.b[1]) / ROW); r++) { const l = rows.get(r); if (l) l.push(s); else rows.set(r, [s]); }
  return (x, y) => {
    let turns = 0;
    for (const { a, b } of rows.get(Math.floor(y / ROW)) ?? []) if (a[1] > y !== b[1] > y && a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]) > x) turns += b[1] > a[1] ? 1 : -1;
    return turns !== 0;
  };
}

const NOTHING: FitEdge = { mm: 0, leftMm: 0, without: null };
/** `hidden`: 1 for each triangle that is not seen once the parts are together. */
export function fitEdge(part: Pick<Mesh, 'positions' | 'indices'>, hidden: ArrayLike<number> | undefined, r: FitRules): FitEdge {
  if (!hidden) return NOTHING;
  const { lo, hi } = boundsOf([part]), low = lo[2]!, edge = outlineAt(part, low + r.atMm), long = (s: Side): number => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), mine = edge.filter((s) => hidden[s.t]);
  if (!mine.length) return NOTHING;
  // The part is to the left of its outline, so outside is to the right.
  const beside = (s: Side, mm: number): Flat => { const l = long(s); return [(s.a[0] + s.b[0]) / 2 + (mm * (s.b[1] - s.a[1])) / l, (s.a[1] + s.b[1]) / 2 - (mm * (s.b[0] - s.a[0])) / l]; };
  const above = insideOf(outlineAt(part, low + r.aboveMm)), tight = mine.filter((s) => !above(...beside(s, r.wideMm))), mm = tight.reduce((n, s) => n + long(s), 0);
  if (mm < r.leastMm) return NOTHING;
  const g = gridOf(lo, hi, 4 * r.cellMm, r.cellMm), foot = sectionAt([part], low + r.atMm, g), of = islands(foot, g.w), at = ([x, y]: Flat): number => Math.floor((y - g.y0) / g.cell) * g.w + Math.floor((x - g.x0) / g.cell);
  const on = (s: Side): number => { for (const d of [0.5, 1, 1.5, 2]) { const k = of[at(beside(s, -d * g.cell))]; if (k) return k; } return 0; };
  /** How far the middle of each square is from these lines, up to `far`. */
  const farFrom = (lines: readonly Side[], far: number): Map<number, number> => {
    const out = new Map<number, number>();
    for (const { a, b } of lines) {
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      for (let j = Math.max(0, Math.floor((Math.min(a[1], b[1]) - far - g.y0) / g.cell)); j <= Math.min(g.h - 1, Math.floor((Math.max(a[1], b[1]) + far - g.y0) / g.cell)); j++) for (let i = Math.max(0, Math.floor((Math.min(a[0], b[0]) - far - g.x0) / g.cell)); i <= Math.min(g.w - 1, Math.floor((Math.max(a[0], b[0]) + far - g.x0) / g.cell)); i++) {
        const x = g.x0 + (i + 0.5) * g.cell, y = g.y0 + (j + 0.5) * g.cell, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)), d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy), c = j * g.w + i;
        if (d <= far && d < (out.get(c) ?? Infinity)) out.set(c, d);
      }
    }
    return out;
  };
  const clear = r.clearMm + g.cell / 2, seen = farFrom(edge.filter((s) => !hidden[s.t]), clear + 2 * g.cell), size = new Map<number, number>(), gone = new Map<number, number>();
  for (const k of of) if (k) size.set(k, (size.get(k) ?? 0) + 1);
  for (const c of farFrom(tight, r.backMm).keys()) if (of[c] && (seen.get(c) ?? Infinity) > clear) gone.set(of[c]!, (gone.get(of[c]!) ?? 0) + 1);
  const keeps = (s: Side): boolean => { const k = on(s); return !k || size.get(k)! - (gone.get(k) ?? 0) >= r.leastShare * size.get(k)!; }, back = tight.filter(keeps);
  if (!back.length) return { mm, leftMm: mm, without: null };
  const step = (r.goneMm - r.fullMm) / r.steps, reach = 3 * r.backMm + 2 * r.lineMm, line = farFrom(back, reach), held = new Map<number, number>(), round = (mm2: number): [number, number, number][] => { const n = Math.ceil(mm2 / g.cell), l: [number, number, number][] = []; for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) { const d = Math.hypot(x, y) * g.cell; if (d <= mm2 + 1e-9) l.push([x, y, d]); } return l; };
  /** Each step on the way back to full size, and the part above them. */
  const levels = Array.from({ length: r.steps + 2 }, (_, k) => { const from = k ? low + r.fullMm + (k - 1) * step : low, to = low + r.fullMm + k * step; return { from, to, back: k > r.steps ? 0 : r.backMm * (k ? 1 - (k - 0.5) / r.steps : 1), here: k ? sectionAt([part], (from + to) / 2, g) : foot }; });
  const holdMm = r.backMm + r.lineMm;
  /** Less than nothing: taken away. Outside of the part a square is enough, inside as far as the edge goes back; beside what is seen, and where the edge has to stay, nothing. */
  const field = (l: (typeof levels)[number], c: number): number => { const d = line.get(c); return d === undefined ? r.backMm : Math.max((l.here[c] ? d : (d * l.back) / g.cell) - l.back, clear - (seen.get(c) ?? Infinity), holdMm - (held.get(c) ?? Infinity)); };
  // A tip that is narrower than what goes on both sides of it would begin in the air: there the edge stays as drawn. What is left of a step has to be as wide as a line, and nothing of the next one may lie further beside it than half a line.
  const half = round(r.lineMm / 2), whole = round(r.lineMm + g.cell / 2), hold = round(holdMm + 2 * g.cell), near = (c: number, [x, y]: readonly [number, number, number]): number => { const i = (c % g.w) + x, j = Math.floor(c / g.w) + y; return i < 0 || j < 0 || i >= g.w || j >= g.h ? -1 : j * g.w + i; };
  const stands = (l: (typeof levels)[number], c: number): boolean => c >= 0 && !!l.here[c] && !(l.back && field(l, c) < 0);
  for (let again = true, n = 0; again && n < 8; n++) {
    again = false;
    for (let k = 1; k < levels.length; k++) {
      const under = levels[k - 1]!, now = levels[k]!, middles = new Map<number, boolean>();
      /** The middle of a line fits here: by the distance to the edge, which is finer than the squares, but not where some of the edge stays. */
      const middle = (c: number): boolean => { if (c < 0) return false; let m = middles.get(c); if (m === undefined) middles.set(c, (m = half.every((o) => under.here[near(c, o)]) && (half.some((o) => held.has(near(c, o))) ? half.every((o) => stands(under, near(c, o))) : (line.get(c) ?? Infinity) >= under.back + r.lineMm / 2))); return m; };
      const lost = [...line].flatMap(([c, d]) => (d <= holdMm && !held.has(c) && under.here[c] && stands(now, c) && !whole.some((o) => middle(near(c, o))) ? [c] : []));
      for (const c of lost) for (const o of hold) { const q = near(c, o); if (q >= 0 && o[2] < (held.get(q) ?? Infinity)) held.set(q, o[2]); }
      if (lost.length) again = true;
    }
  }
  /** How much of a side is set back: looked at in pieces of about two squares. */
  const goes = (s: Side): number => { const n = Math.ceil(long(s) / (2 * g.cell)); let is = 0; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; if ((held.get(at([s.a[0] + t * (s.b[0] - s.a[0]), s.a[1] + t * (s.b[1] - s.a[1])])) ?? Infinity) >= holdMm) is++; } return (is / n) * long(s); };
  const leftMm = mm - back.reduce((n, s) => n + goes(s), 0), positions: number[] = [], indices: number[] = [];
  for (const l of levels) if (l.back) slab(positions, indices, { w: g.w, h: g.h, x0: g.x0 + g.cell / 2, y0: g.y0 + g.cell / 2, cell: g.cell }, [...line.keys()].filter((c) => field(l, c) < 0), (c) => field(l, c), l.from, l.to);
  return { mm, leftMm: leftMm < 1e-9 ? 0 : leftMm, without: positions.length ? { positions: Float64Array.from(positions), indices } : null };
}
/** Number of the piece each square belongs to, from 1; 0 where nothing is. */
function islands(on: ArrayLike<number>, w: number): Int32Array {
  const of = new Int32Array(on.length);
  let n = 0;
  for (let i = 0; i < on.length; i++) {
    if (!on[i] || of[i]) continue;
    const todo = [i];
    of[i] = ++n;
    while (todo.length) { const c = todo.pop()!; for (const d of [c % w ? c - 1 : -1, (c + 1) % w ? c + 1 : -1, c - w, c + w]) if (d >= 0 && d < on.length && on[d] && !of[d]) { of[d] = n; todo.push(d); } }
  }
  return of;
}
/** Everywhere `of` is less than nothing, as a flat closed body between two heights: `of` is known at the corners of a grid, and its outline runs straight between them. `inside`: all corners that are. */
function slab(positions: number[], indices: number[], g: { w: number; h: number; x0: number; y0: number; cell: number }, inside: readonly number[], of: (c: number) => number, from: number, to: number): void {
  const at = new Map<number, number>(), cells = new Set(inside.flatMap((c) => [c, c - 1, c - g.w, c - g.w - 1]));
  /** The place on the side from a corner to the next one, below and above; the corner itself where `b` is the same. */
  const point = (a: number, b: number): number => {
    const [c, d] = a < b ? [a, b] : [b, a], key = c * 3 + (d === c ? 0 : d === c + 1 ? 1 : 2);
    let n = at.get(key);
    if (n === undefined) {
      const u = of(c), t = d === c ? 0 : Math.min(0.99, Math.max(0.01, u / (u - of(d)))), x = g.x0 + g.cell * ((c % g.w) + (d === c + 1 ? t : 0)), y = g.y0 + g.cell * (Math.floor(c / g.w) + (d === c + g.w ? t : 0));
      at.set(key, (n = positions.length / 3));
      positions.push(x, y, from, x, y, to);
    }
    return n;
  };
  const face = (ring: readonly number[]): void => { for (let i = 1; i + 1 < ring.length; i++) indices.push(ring[0]!, ring[i + 1]!, ring[i]!, ring[0]! + 1, ring[i]! + 1, ring[i + 1]! + 1); };
  for (const c of cells) {
    if (c < 0 || c % g.w === g.w - 1 || c >= g.w * (g.h - 1)) continue;
    const corner = [c, c + 1, c + g.w + 1, c + g.w], is = corner.map((q) => of(q) < 0), apart = is[0] === is[2] && is[1] === is[3] && is[0] !== is[1], ring: { n: number; out: boolean }[] = [];
    // Two corners across from each other are two pieces: then nothing is only a point wide.
    for (const one of apart ? [0, 1, 2, 3].filter((k) => is[k]).map((k) => [k]) : [[0, 1, 2, 3]]) {
      ring.length = 0;
      for (const k of one) {
        const a = corner[k]!, b = corner[(k + 1) % 4]!, before = corner[(k + 3) % 4]!;
        if (apart) ring.push({ n: point(before, a), out: false }, { n: point(a, a), out: false }, { n: point(a, b), out: true });
        else { if (is[k]) ring.push({ n: point(a, a), out: false }); if (is[k] !== is[(k + 1) % 4]) ring.push({ n: point(a, b), out: !!is[k] }); }
      }
      if (ring.length < 3) continue;
      face(ring.map((q) => q.n));
      // Upright walls where the outline leaves a side and comes back in at the next.
      ring.forEach(({ n, out }, i) => { if (out) { const m = ring[(i + 1) % ring.length]!.n; indices.push(n, m, m + 1, n, m + 1, n + 1); } });
    }
  }
}
