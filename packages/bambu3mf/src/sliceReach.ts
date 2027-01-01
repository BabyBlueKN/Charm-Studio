/**
 * How far the slicer's own brim and support go beyond a part, so that the print head has its room beside what is really printed. Worked out from the shape before anything is sliced: the
 * automatic brim by the slicer's own rule, support as wide as it was ever measured (`sliceReachDefaults`; 40 shapes sliced with 02.09.02.65, 2027-01-01).
 */
import { sliceReachDefaults as D } from '@charm-studio/defaults';
import { hullOf } from './byColour';
import type { Mesh } from './writer';

type Solid = Pick<Mesh, 'positions' | 'indices'>;

/** The cut of a solid at a height, as lines with the inside on their left. */
function cutAt({ positions: p, indices: t }: Solid, z: number): [number, number, number, number][] {
  const lines: [number, number, number, number][] = [];
  for (let q = 0; q + 2 < t.length; q += 3) {
    const c = [0, 1, 2].map((k) => 3 * t[q + k]!), over = c.map((i) => p[i + 2]! > z);
    if (over[0] === over[1] && over[1] === over[2]) continue;
    let up: [number, number] = [0, 0], down: [number, number] = [0, 0];
    for (let k = 0; k < 3; k++) {
      const a = c[k]!, b = c[(k + 1) % 3]!;
      if (over[k] === over[(k + 1) % 3]) continue;
      const f = (z - p[a + 2]!) / (p[b + 2]! - p[a + 2]!), at: [number, number] = [p[a]! + f * (p[b]! - p[a]!), p[a + 1]! + f * (p[b + 1]! - p[a + 1]!)];
      if (over[k]) down = at; else up = at;
    }
    lines.push([...down, ...up]);
  }
  return lines;
}
/**
 * The brim that Bambu Studio gives a solid whose brim is set to "automatic": a tall one on a foot that bends easily gets it, as wide as its height, its foot and the speed ask for, but no
 * wider than the foot is long (`Brim.cpp`, version 2; checked with 21 sliced parts). The part may still be turned on its plate, so the widest of all turns counts. `mm` 0: none.
 */
export function autoBrim(solid: Solid, fastest: number, sticks = 1): { mm: number; foot: number[] } {
  const { positions: p } = solid;
  let low = Infinity, high = -Infinity;
  for (let i = 2; i < p.length; i += 3) { low = Math.min(low, p[i]!); high = Math.max(high, p[i]!); }
  const lines = cutAt(solid, low + D.brim.cutMm), none = { mm: 0, foot: [] };
  if (!lines.length) return none;
  const [x0, y0] = lines[0]!, foot = hullOf(lines.flatMap(([a, b]) => [a, b]));
  let area = 0, mx = 0, my = 0, xx = 0, yy = 0, xy = 0;
  for (const [ax, ay, bx, by] of lines) {
    const u = ax - x0, v = ay - y0, r = bx - x0, s = by - y0, w = u * s - r * v;
    area += w / 2; mx += (w * (u + r)) / 6; my += (w * (v + s)) / 6;
    xx += (w * (v * v + v * s + s * s)) / 12; yy += (w * (u * u + u * r + r * r)) / 12; xy += (w * (u * s + 2 * u * v + 2 * r * s + r * v)) / 24;
  }
  if (!(Math.abs(area) > 1e-6)) return none;
  // Round the middle of the foot.
  const Ix = Math.abs(xx - (my * my) / area), Iy = Math.abs(yy - (mx * mx) / area), Ixy = Math.sign(area) * (xy - (mx * my) / area), tall = high - low;
  let bends = 0, long = 0;
  for (let deg = 0; deg < 90; deg += D.brim.stepDeg) {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), u = foot.map(([x, y]) => x * c - y * s), v = foot.map(([x, y]) => x * s + y * c), w = Math.max(...u) - Math.min(...u), d = Math.max(...v) - Math.min(...v);
    const I = Math.max(1e-9, Ix * c * c + Iy * s * s + 2 * Ixy * s * c), J = Math.max(1e-9, Ix * s * s + Iy * c * c - 2 * Ixy * s * c);
    bends = Math.max(bends, d / I, w / J);
    long = Math.max(long, w, d);
  }
  const asked = ((sticks * tall * tall) / D.brim.easy) * bends * fastest;
  return asked < D.brim.leastMm ? none : { mm: Math.min(asked, long, D.brim.mostMm) + D.brim.gapMm, foot: foot.flat() };
}

/** What was painted on a triangle: 1 asks for support, 2 keeps it away. */
export type Asks = (t: number) => 0 | 1 | 2;
/**
 * Where support of the slicer comes: the corners of all skin that looks down nearer than `deg` to flat, and of what starts in the air, each as x, y and its height over the plate.
 * `only`: nothing but what was painted for it. The plate is at the lowest point of `solid`, or at `low`.
 */
export function hangPoints({ positions: p, indices: t }: Solid, deg: number, asks: Asks = () => 0, only = false, low = lowest(p)): number[] {
  const out: number[] = [], key = new Map<string, number>(), of = new Int32Array(p.length / 3);
  for (let i = 0; i < of.length; i++) { const k = `${Math.round(p[3 * i]! * 1e4)},${Math.round(p[3 * i + 1]! * 1e4)},${Math.round(p[3 * i + 2]! * 1e4)}`, had = key.get(k); of[i] = had ?? i; if (had === undefined) key.set(k, i); }
  const over = low + D.overPlateMm, deep = -Math.cos((deg * Math.PI) / 180), lower = new Uint8Array(of.length), kept = new Uint8Array(of.length), down = new Float64Array(of.length);
  for (let q = 0; q < t.length; q += 3) {
    const v = [of[t[q]!]!, of[t[q + 1]!]!, of[t[q + 2]!]!], [a, b, c] = v.map((i) => 3 * i) as [number, number, number], asked = asks(q / 3);
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, wx = p[c]! - p[a]!, wy = p[c + 1]! - p[a + 1]!, wz = p[c + 2]! - p[a + 2]!, nz = ux * wy - uy * wx, l = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, nz);
    for (const i of v) { down[i]! += nz; if (asked === 2) kept[i] = 1; if (v.some((j) => p[3 * j + 2]! < p[3 * i + 2]! - 1e-4)) lower[i] = 1; }
    if ((asked === 1 || (!only && !asked && l > 1e-9 && nz / l < deep)) && Math.max(p[a + 2]!, p[b + 2]!, p[c + 2]!) > over) for (const i of [a, b, c]) out.push(p[i]!, p[i + 1]!, p[i + 2]! - low);
  }
  if (!only) for (let i = 0; i < of.length; i++) if (of[i] === i && down[i]! < 0 && !lower[i] && !kept[i] && p[3 * i + 2]! > over) out.push(p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]! - low);
  return out;
}
const lowest = (p: ArrayLike<number>): number => { let low = Infinity; for (let i = 2; i < p.length; i += 3) low = Math.min(low, p[i]!); return low; };

const WAYS = Array.from({ length: 72 }, (_, k): [number, number] => [Math.cos((k * Math.PI) / 36), Math.sin((k * Math.PI) / 36)]);
/** An outer edge round all these points, each with so much round it. `points`: x, y and the room, by turns. Seen from any side by steps of 5 degrees it is just as wide as they are. */
export function hullRound(points: readonly number[]): number[] {
  if (!points.length) return [];
  const far = WAYS.map(([c, s]) => { let most = -Infinity; for (let i = 0; i < points.length; i += 3) most = Math.max(most, points[i]! * c + points[i + 1]! * s + points[i + 2]!); return most; }), sin = Math.sin(Math.PI / 36);
  return WAYS.flatMap(([c, s], k) => { const n = (k + 1) % WAYS.length, [c2, s2] = WAYS[n]!; return [(far[k]! * s2 - far[n]! * s) / sin, (far[n]! * c - far[k]! * c2) / sin]; });
}
/** How much support of the slicer stands round something at this height over the plate: trees grow wider downwards, and lean away from what is below. */
export const supportRound = (tree: boolean, highMm: number): number => (tree ? Math.max(D.tree.leastMm, D.tree.mm + D.tree.share * highMm) : D.normalMm);

/** How far `outer` goes beyond the box of `outline` on each side when both are turned, mm. */
export interface Margins { left: number; front: number; right: number; back: number }
export const NO_MARGINS: Margins = { left: 0, front: 0, right: 0, back: 0 };
export function marginsAt(outline: readonly number[], outer: readonly number[] | undefined, deg: number): Margins {
  if (!outer?.length) return NO_MARGINS;
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), box = (p: readonly number[]): [number, number, number, number] => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { const u = p[i]! * c - p[i + 1]! * s, v = p[i]! * s + p[i + 1]! * c; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
    return [x0, y0, x1, y1];
  }, i = box(outline), o = box(outer);
  return { left: Math.max(0, i[0] - o[0]), front: Math.max(0, i[1] - o[1]), right: Math.max(0, o[2] - i[2]), back: Math.max(0, o[3] - i[3]) };
}
/** What goes beyond on two sides, as far as the plate has room: something so wide has nothing beside it anyway, and must not be told to be too large. */
export function onPlate(low: number, high: number, sizeMm: number, plateMm: number): [number, number] {
  const spare = Math.max(0, plateMm - sizeMm), all = low + high;
  return all <= spare ? [low, high] : [(low * spare) / all, (high * spare) / all];
}

/** How the slicer is to print a part: with its own brim on "automatic" (the fastest speed in mm/s, and how much its material curls), and with its own support. */
export interface SliceWay { brim?: { fastest: number; sticks: number }; support?: { tree: boolean; deg: number; only: boolean; asks: Asks } }
/** The outer edge of all that the slicer puts round these solids by itself, the part first. Undefined: nothing. */
export function outerOf(solids: readonly (Solid & { /** No support comes below it. */ bare?: boolean })[], { brim, support }: SliceWay): number[] | undefined {
  const points: number[] = [], low = Math.min(...solids.map((m) => lowest(m.positions)));
  const round = (xy: readonly number[], mm: number): void => { for (let i = 0; i < xy.length; i += 2) points.push(xy[i]!, xy[i + 1]!, mm); };
  // Those that touch on the plate are one foot for the slicer, the others each have theirs: whichever is wider.
  if (brim) for (const m of solids.length > 1 ? [...solids, joined(solids)] : solids) { if (lowest(m.positions) > low + D.brim.cutMm) continue; const b = autoBrim(m, brim.fastest, brim.sticks); if (b.mm) round(b.foot, b.mm); }
  if (support) solids.forEach((m, k) => { if (m.bare) return; const h = hangPoints(m, support.deg, k ? undefined : support.asks, support.only, low); for (let i = 0; i < h.length; i += 3) points.push(h[i]!, h[i + 1]!, supportRound(support.tree, h[i + 2]!)); });
  return points.length ? hullRound(points) : undefined;
}
function joined(solids: readonly Solid[]): Solid {
  const positions: number[] = [], indices: number[] = [];
  for (const m of solids) { const from = positions.length / 3; for (let i = 0; i < m.positions.length; i++) positions.push(m.positions[i]!); for (let i = 0; i < m.indices.length; i++) indices.push(m.indices[i]! + from); }
  return { positions, indices };
}
