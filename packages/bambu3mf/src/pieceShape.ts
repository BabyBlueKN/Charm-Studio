/**
 * What a purge piece is, beside a plain block: a small hexagonal pot, or a stand for a card or a photo (W-65, slice 9). Both have the same outline
 * from the plate to the top, so they work at any height and need no support, and every filament of a layer has a strip of its own around the
 * opening, as large as its place in the block. NOT TESTED in print: how well strips of two colours hold together is not known, so nothing here carries a load.
 */
import type { UsefulRules, UsefulShape } from './usefulPiece';
import type { Mesh } from './writer';

/** The last three are for whole figures: `usefulPiece.ts`. */
export type PieceShape = 'block' | 'pot' | 'stand' | UsefulShape;
type Point = readonly [number, number];
export interface PieceShapeRules {
  /** A strip is at least this wide, mm; a piece lower than `leastMm` is of no use. */
  stripMm: number;
  pot: { leastMm: number; /** Across the flats: the first that leaves an opening of `openMm`. */ acrossMm: readonly number[]; openMm: number; floorMm: number };
  stand: { leastMm: number; wideMm: number; deepMm: number; /** At most this many times as large, for more filaments or thinner layers. */ mostTimes: number; slotMm: readonly [number, number]; slotDeepMm: number; leanDeg: number };
  useful: UsefulRules;
  /** The rim around the first layers only when the piece is more than this many times higher than wide: it has to be cut off. */
  footFrom: number;
}
/** The outline between two lines with as many points: 0 is `inner`, 1 is `outer`. */
interface Band { inner: Point[]; outer: Point[]; closed: boolean }
export interface PieceForm { wide: number; deep: number; /** The strips, the outermost first, from 0, 0 to `wide`, `deep`. */ strips: [number, number][]; band: Band; /** Closes the opening below, up to here. */ floorMm: number; foot: boolean }

const at = (b: Band, i: number, s: number): Point => [b.inner[i]![0] + s * (b.outer[i]![0] - b.inner[i]![0]), b.inner[i]![1] + s * (b.outer[i]![1] - b.inner[i]![1])];
const lineAt = (b: Band, s: number): Point[] => b.inner.map((_, i) => at(b, i, s));
const twice = (p: readonly Point[]): number => p.reduce((n, a, i) => { const b = p[(i + 1) % p.length]!; return n + a[0] * b[1] - b[0] * a[1]; }, 0);
/** Between two places of the band, mm². */
export const stripArea = (b: Band, from: number, to: number): number => Math.abs(b.closed ? twice(lineAt(b, to)) - twice(lineAt(b, from)) : twice([...lineAt(b, to), ...lineAt(b, from).reverse()])) / 2;
/** Where a strip of this area ends that starts at `from` and goes inwards; below 0 when there is not so much. */
function inTo(b: Band, from: number, mm2: number): number {
  if (stripArea(b, 0, from) < mm2) return -1;
  let lo = 0, hi = from;
  for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (stripArea(b, m, from) > mm2) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
/** A straight piece of the band, closed on every side. */
export function stripMesh(b: Band, from: number, to: number, z0: number, z1: number, by: Point): Mesh {
  const a = lineAt(b, from), c = lineAt(b, to), n = a.length, positions = [z0, z1].flatMap((z) => [...a, ...c].flatMap(([x, y]) => [x + by[0], y + by[1], z])), indices: number[] = [], quad = (p: number, q: number, r: number, s: number): void => void indices.push(p, q, r, p, r, s);
  for (let i = 0; i < (b.closed ? n : n - 1); i++) {
    const j = (i + 1) % n, A = i, B = j, C = n + i, D = n + j, U = 2 * n;
    quad(A, B, D, C);
    quad(U + A, U + C, U + D, U + B);
    quad(A, U + A, U + B, B);
    quad(C, D, U + D, U + C);
  }
  if (!b.closed) { const e = n - 1, U = 2 * n; quad(0, n, U + n, U); quad(e, U + e, U + n + e, n + e); }
  return { positions, indices };
}
/** What is inside a line of the band. */
export function plugMesh(b: Band, s: number, z0: number, z1: number, by: Point): Mesh {
  const p = lineAt(b, s), n = p.length, indices: number[] = [];
  for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i, n, n + i, n + i + 1);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; indices.push(i, j, n + j, i, n + j, n + i); }
  return { positions: [z0, z1].flatMap((z) => p.flatMap(([x, y]) => [x + by[0], y + by[1], z])), indices };
}
export function meshVolume({ positions: p, indices: t }: Mesh): number {
  let v = 0;
  for (let q = 0; q < t.length; q += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => 3 * t[q + k]!) as [number, number, number];
    v += p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) - p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
  }
  return v / 6;
}

const round = (x: number, y: number, r: number, from: number, to: number, n: number): Point[] => Array.from({ length: n + 1 }, (_, i) => { const a = ((from + ((to - from) * i) / n) * Math.PI) / 180; return [x + r * Math.cos(a), y + r * Math.sin(a)] as const; });
/** A hexagon with round corners, its flats to the left and right so that pots stand side by side. */
function hexagon(across: number): Band {
  const r = across / 20, far = (across / 2 - r) / Math.cos(Math.PI / 6), mid: Point = [across / 2, across / Math.sqrt(3) + r - (2 * r) / Math.sqrt(3)];
  const outer = Array.from({ length: 6 }, (_, k) => { const a = 30 + 60 * k, x = mid[0] + far * Math.cos((a * Math.PI) / 180), y = mid[1] + far * Math.sin((a * Math.PI) / 180); return round(x, y, r, a - 30, a + 30, 4); }).flat();
  return { inner: outer.map(() => mid), outer, closed: true };
}
/** A slot that leans back, in a body with a flat base; the line goes from one side of its mouth around its bottom to the other. */
function slotted(k: number, R: PieceShapeRules['stand']): Band {
  const W = k * R.wideMm, D = k * R.deepMm, r = 0.25 * D, lean = Math.tan((R.leanDeg * Math.PI) / 180), bottom = D - R.slotDeepMm, x = 0.4 * W, [low, high] = R.slotMm, top = x + lean * R.slotDeepMm;
  const outer: Point[] = [[top - high / 2 - 1, D], ...round(r, D - r, r, 90, 180, 6), [0, D / 2], [0, 0], [W / 2, 0], [W, 0], [W, D / 2], ...round(W - r, D - r, r, 0, 90, 6), [top + high / 2 + 1, D]];
  // As far along the slot as along the outside, so that the strips do not cross: down its left side, along its bottom, up its right side.
  const way = (a: Point, b: Point, n: number): Point[] => Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as const);
  const a: Point = [top - high / 2, D], b: Point = [x - low / 2, bottom], c: Point = [x + low / 2, bottom], d: Point = [top + high / 2, D];
  return { outer, inner: [...way(a, b, 9), b, [x, bottom], c, ...way(d, c, 9).reverse()], closed: false };
}
/** The piece as this shape, or null when it would be too low, or its filaments need more room than it has. `placeMm2`: for each filament. */
export function pieceForm(shape: 'pot' | 'stand', count: number, placeMm2: number, heightMm: number, R: PieceShapeRules): PieceForm | null {
  if (heightMm < R[shape].leastMm) return null;
  const made = (band: Band, strips: [number, number][], floorMm: number): PieceForm => { const xs = band.outer.map((p) => p[0]), ys = band.outer.map((p) => p[1]), wide = Math.max(...xs), deep = Math.max(...ys); return { wide, deep, strips, band, floorMm, foot: heightMm > R.footFrom * Math.min(wide, deep) }; };
  if (shape === 'pot') {
    for (const across of R.pot.acrossMm) {
      const band = hexagon(across), strips: [number, number][] = [], thin = R.stripMm / (across / 2);
      let s = 1;
      for (let c = 0; c < count && s > 0; c++) { const to = Math.min(inTo(band, s, placeMm2), s - thin); strips.push([to, s]); s = to; }
      if (s * across >= R.pot.openMm) return made(band, strips, R.pot.floorMm);
    }
    return null;
  }
  for (let k = 1; k <= R.stand.mostTimes + 1e-9; k += 0.05) {
    const band = slotted(k, R.stand), all = stripArea(band, 0, 1);
    if (all < count * placeMm2) continue;
    const ends = [1];
    for (let c = 1; c < count; c++) ends.push(inTo(band, ends[c - 1]!, all / count));
    return made(band, ends.map((s, c) => [ends[c + 1] ?? 0, s]), 0);
  }
  return null;
}
