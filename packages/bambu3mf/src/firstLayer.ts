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
  /** The shape is made of squares of this size, in so many steps on the way back to full size. */
  cellMm: number;
  steps: number;
}
/** `mm`: how long the edge is that would jam. `without`: what is taken away for it. `leftMm`: of the edge that stays as it is, as too little would be left to stand on. */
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
  /** The squares within `far` of these lines, inside the part, and right beside them outside of it. */
  const near = (lines: readonly Side[], far: number, foot: ArrayLike<number>): Set<number> => {
    const out = new Set<number>();
    for (const { a, b } of lines) {
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, m = Math.max(far, g.cell);
      for (let j = Math.floor((Math.min(a[1], b[1]) - m - g.y0) / g.cell); j <= Math.floor((Math.max(a[1], b[1]) + m - g.y0) / g.cell); j++) for (let i = Math.floor((Math.min(a[0], b[0]) - m - g.x0) / g.cell); i <= Math.floor((Math.max(a[0], b[0]) + m - g.x0) / g.cell); i++) {
        const x = g.x0 + (i + 0.5) * g.cell, y = g.y0 + (j + 0.5) * g.cell, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)), d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy), c = j * g.w + i;
        if (i >= 0 && j >= 0 && i < g.w && j < g.h && d <= (foot[c] ? far : g.cell)) out.add(c);
      }
    }
    return out;
  };
  const seen = near(edge.filter((s) => !hidden[s.t]), r.clearMm + g.cell / 2, foot), all = near(tight, r.backMm, foot), size = new Map<number, number>(), gone = new Map<number, number>();
  for (const k of of) if (k) size.set(k, (size.get(k) ?? 0) + 1);
  for (const c of all) if (of[c] && !seen.has(c)) gone.set(of[c]!, (gone.get(of[c]!) ?? 0) + 1);
  const keeps = (s: Side): boolean => { const k = on(s); return !k || size.get(k)! - (gone.get(k) ?? 0) >= r.leastShare * size.get(k)!; }, back = tight.filter(keeps), leftMm = mm - back.reduce((n, s) => n + long(s), 0);
  if (!back.length) return { mm, leftMm, without: null };
  const positions: number[] = [], indices: number[] = [], step = (r.goneMm - r.fullMm) / r.steps;
  for (let k = 0; k <= r.steps; k++) {
    const from = k ? low + r.fullMm + (k - 1) * step : low, to = low + r.fullMm + k * step, here = k ? sectionAt([part], (from + to) / 2, g) : foot, cells = near(back, r.backMm * (k ? 1 - (k - 0.5) / r.steps : 1), here), rows = new Map<number, number[]>();
    for (const c of cells) if (!seen.has(c)) { const j = Math.floor(c / g.w), l = rows.get(j); if (l) l.push(c % g.w); else rows.set(j, [c % g.w]); }
    for (const [j, l] of rows) {
      l.sort((a, b) => a - b);
      for (let a = 0, i = 1; i <= l.length; i++) if (i === l.length || l[i] !== l[i - 1]! + 1) { box(positions, indices, [g.x0 + l[a]! * g.cell, g.y0 + j * g.cell, from], [g.x0 + (l[i - 1]! + 1) * g.cell, g.y0 + (j + 1) * g.cell, to]); a = i; }
    }
  }
  return { mm, leftMm, without: positions.length ? { positions: Float64Array.from(positions), indices } : null };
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
const SIDES = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
function box(positions: number[], indices: number[], lo: readonly [number, number, number], hi: readonly [number, number, number]): void {
  const n = positions.length / 3;
  for (let k = 0; k < 8; k++) positions.push(k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]);
  for (const i of SIDES) indices.push(n + i);
}
