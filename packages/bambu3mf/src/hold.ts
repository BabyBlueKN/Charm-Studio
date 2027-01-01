/**
 * Whether a part holds on the plate while it is printed (W-65): the area of its first layer against its height, as printed. A part printed 21 mm tall on about
 * 104 mm² came off a real plate; the limits in `holdDefaults` lie round that one print and are careful guesses. And the joined foot for a part that a brim alone
 * does not hold: a thin sheet round all places where it stands, one shape with it in the file, so that no support of the slicer can take it away.
 * NOTHING HERE HAS BEEN PROVEN by a print.
 */
import type { Mesh, PartInput } from './writer';

export interface HoldRules {
  /** Where the brim is looked for beside the part: from here, as far as this. */
  ring: { fromMm: number; lookMm: number };
  /** Height against the width it stands on (`Hold.lever`): from `brimFrom` it needs a brim, from `footFrom` a joined foot as well. Looked at in squares of `cellMm`, at most `mostCells` to a side, every `stepMm` up; less than `leastMm` of width counts as that. */
  lever: { brimFrom: number; footFrom: number; cellMm: number; stepMm: number; mostCells: number; leastMm: number; share: number };
  /** A part as low as this is hardly pulled at: a brim is enough for it. */
  lowMm: number;
  /** Where the first layer is measured, mm above the plate, and in squares of which size. */
  atMm: number;
  cellMm: number;
  foot: {
    thickMm: number;
    /** So far out from the part on all sides, and so far under its edge, where the two are one. */
    outMm: number;
    intoMm: number;
    /** The strips between places that stand apart: half their width, and the longest there can be. */
    barMm: number;
    joinMm: number;
    /** It stays this far away from what leans out over it, up and down. */
    clearMm: number;
    /** A place that it would touch along less than this share of its edge, as the part curves up all round it, is joined under that curve as well. */
    joinShare: number;
    /** A part that is tall on little gets a wider foot, at most `mostMm` out, so that a push of `pushN` at its top does not lift it from a plate that grips with `gripMPa`. */
    tall: { mostMm: number; pushN: number; gripMPa: number };
  };
}
/**
 * How far out a joined foot has to reach for a part so high on so much: a square foot holds with grip x side³ / 6 against the push at the top. Never less than `outMm`; over `tall.mostMm` no foot is
 * enough. 70 mm on 40 mm2 need 6.9 mm.
 */
export const footOut = ({ heightMm, footMm2 }: { heightMm: number; footMm2: number }, { outMm, tall }: Pick<HoldRules['foot'], 'outMm' | 'tall'>): number => Math.max(outMm, (Math.cbrt((6 * tall.pushN * heightMm) / tall.gripMPa) - Math.sqrt(footMm2)) / 2);
export type HoldNeed = 'ok' | 'brim' | 'foot';
export interface Hold {
  /** Of the first layer, without brim or foot. */
  areaMm2: number;
  heightMm: number;
  /** In how many separate places it stands. */
  places: number;
  /** Height against the narrow width it stands on, through the middle of its weight, at the worst moment: see `leverOf`. */
  lever: number;
  /** What it needs by the rule. */
  need: HoldNeed;
  /** What it has in the file. */
  has: { brimMm: number; foot: boolean; /** The brim came by itself, as the foot is small (`smallBrim`). */ small?: 'outside' | 'inside'; /** Thin fins of ours hold it (`fin_hold`); `foot` is true with them. */ fins?: true };
  /** It has what it needs. */
  fine: boolean;
}

/** The limits of `HoldRules.lever`: from where a part needs a brim, and a joined foot. */
export interface HoldLimits { brimFrom: number; footFrom: number }
/** The same part by other limits, such as those that prints on this printer made stricter. */
export function holdBy(h: Hold, l: HoldLimits, lowMm: number): Hold {
  const need: HoldNeed = h.lever < Math.min(l.brimFrom, l.footFrom) ? 'ok' : h.lever < l.footFrom || h.heightMm <= lowMm ? 'brim' : 'foot';
  return need === h.need ? h : holdWith({ ...h, need }, h.has);
}
/**
 * What is kept of a saved file for learning how prints hold (W-72): the part nearest to its limit, or furthest over it. One with a joined foot, or a low one with a brim, has no limit to
 * learn: without any other, only `warned` is known, which is whether a part was said to come loose.
 */
export function weakestOf(holds: readonly Hold[], l: HoldLimits, lowMm: number): { lever?: number; heightMm?: number; brim?: boolean; warned: boolean } | null {
  if (!holds.length) return null;
  const near = (h: Hold): number => h.lever / (h.has.brimMm ? l.footFrom : l.brimFrom), can = holds.filter((h) => !h.has.foot && !(h.has.brimMm && h.heightMm <= lowMm)), worst = can.length ? can.reduce((a, b) => (near(b) > near(a) ? b : a)) : null;
  return { ...(worst && { lever: worst.lever, heightMm: worst.heightMm, brim: worst.has.brimMm > 0 }), warned: holds.some((h) => !h.fine) };
}

export interface Grid { x0: number; y0: number; w: number; h: number; cell: number }
export const boundsOf = (m: readonly Pick<Mesh, 'positions'>[]): { lo: number[]; hi: number[] } => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { positions: p } of m) for (let i = 0; i < p.length; i++) { const k = i % 3, v = p[i]!; if (v < lo[k]!) lo[k] = v; if (v > hi[k]!) hi[k] = v; }
  return { lo, hi };
};
/** Which squares are inside at this height. Shapes that overlap count once. */
export function sectionAt(meshes: readonly Pick<Mesh, 'positions' | 'indices'>[], z: number, g: Grid): Uint8Array {
  const rows: [number, number][][] = Array.from({ length: g.h }, () => []), out = new Uint8Array(g.w * g.h);
  for (const { positions: p, indices: t } of meshes) for (let q = 0; q < t.length; q += 3) {
    const v = [t[q]!, t[q + 1]!, t[q + 2]!], up = v.map((i) => p[3 * i + 2]! > z);
    if (up[0] === up[1] && up[1] === up[2]) continue;
    // From where it goes up to where it goes down, seen from outside always the same way round.
    let from: [number, number] | null = null, to: [number, number] | null = null;
    for (let k = 0; k < 3; k++) {
      const a = v[k]!, b = v[(k + 1) % 3]!, ua = up[k]!, ub = up[(k + 1) % 3]!;
      if (ua === ub) continue;
      // Always worked out from the same end, so that neighbours meet exactly.
      const [c, d] = a < b ? [a, b] : [b, a], s = (z - p[3 * c + 2]!) / (p[3 * d + 2]! - p[3 * c + 2]!), at: [number, number] = [p[3 * c]! + s * (p[3 * d]! - p[3 * c]!), p[3 * c + 1]! + s * (p[3 * d + 1]! - p[3 * c + 1]!)];
      if (ub) from = at; else to = at;
    }
    if (!from || !to || from[1] === to[1]) continue;
    const turn = from[1] < to[1] ? 1 : -1, [y0, y1] = turn > 0 ? [from[1], to[1]] : [to[1], from[1]];
    for (let r = Math.max(0, Math.ceil((y0 - g.y0) / g.cell - 0.5)); r < g.h; r++) {
      const y = g.y0 + (r + 0.5) * g.cell;
      if (y >= y1) break;
      rows[r]!.push([from[0] + ((y - from[1]) / (to[1] - from[1])) * (to[0] - from[0]), turn]);
    }
  }
  rows.forEach((cross, r) => {
    cross.sort((a, b) => a[0] - b[0]);
    let n = 0;
    cross.forEach(([x, turn], k) => {
      n += turn;
      const next = cross[k + 1];
      if (!n || !next) return;
      for (let c = Math.max(0, Math.ceil((x - g.x0) / g.cell - 0.5)); c < g.w && g.x0 + (c + 0.5) * g.cell < next[0]; c++) out[r * g.w + c] = 1;
    });
  });
  return out;
}
export const gridOf = (lo: readonly number[], hi: readonly number[], pad: number, cell: number): Grid => ({ x0: lo[0]! - pad, y0: lo[1]! - pad, w: Math.ceil((hi[0]! - lo[0]! + 2 * pad) / cell) + 1, h: Math.ceil((hi[1]! - lo[1]! + 2 * pad) / cell) + 1, cell });

/** The separate places in it: the number of each square, from 1, and how many there are. Corners touch. */
function placesIn(on: Uint8Array, { w, h }: Grid): { of: Int32Array; count: number } {
  const of = new Int32Array(on.length), todo: number[] = [];
  let count = 0;
  for (let i = 0; i < on.length; i++) {
    if (!on[i] || of[i]) continue;
    of[i] = ++count;
    todo.push(i);
    while (todo.length) {
      const j = todo.pop()!, x = j % w, y = (j - x) / w;
      for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) { const k = b * w + a; if (on[k] && !of[k]) { of[k] = count; todo.push(k); } }
    }
  }
  return { of, count };
}
/** How far each square is from the nearest one that is on, mm (Felzenszwalb and Huttenlocher, 2012). */
export function farFrom(on: (i: number) => boolean, { w, h, cell }: Grid): Float64Array {
  const d = Float64Array.from({ length: w * h }, (_, i) => (on(i) ? 0 : 1e12)), size = Math.max(w, h), f = new Float64Array(size), v = new Int32Array(size), z = new Float64Array(size + 1);
  const line = (n: number, start: number, step: number): void => {
    for (let q = 0; q < n; q++) f[q] = d[start + q * step]!;
    let k = 0;
    v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let s = (f[q]! + q * q - f[v[k]!]! - v[k]! * v[k]!) / (2 * q - 2 * v[k]!);
      while (s <= z[k]!) { k--; s = (f[q]! + q * q - f[v[k]!]! - v[k]! * v[k]!) / (2 * q - 2 * v[k]!); }
      v[++k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1]! < q) k++; d[start + q * step] = (q - v[k]!) ** 2 + f[v[k]!]!; }
  };
  for (let x = 0; x < w; x++) line(h, x, w);
  for (let y = 0; y < h; y++) line(w, y * w, 1);
  return d.map((s) => Math.sqrt(s) * cell);
}

/** What of the squares that are off is round the shape and not in a hole of it. The first corner is off. */
export function outsideOf(on: Uint8Array, g: Grid): Uint8Array {
  const outside = new Uint8Array(on.length), todo = [0];
  outside[0] = 1;
  while (todo.length) { const j = todo.pop()!, x = j % g.w; for (const k of [x > 0 ? j - 1 : -1, x + 1 < g.w ? j + 1 : -1, j - g.w, j + g.w]) if (k >= 0 && k < on.length && !on[k] && !outside[k]) { outside[k] = 1; todo.push(k); } }
  return outside;
}

/** The corners round these points, in order (Andrew's monotone chain, 1979). */
export function hullOf(points: readonly (readonly [number, number])[]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (list: typeof p): [number, number][] => {
    const out: [number, number][] = [];
    for (const [x, y] of list) {
      while (out.length > 1) { const [a, b] = [out.at(-2)!, out.at(-1)!]; if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) > 0) break; out.pop(); }
      out.push([x, y]);
    }
    return out.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}
/** How far a point is inside such corners, from the nearest side; below 0 outside. */
const insideBy = (hull: readonly (readonly [number, number])[], x: number, y: number): number => hull.reduce((least, a, i) => { const b = hull[(i + 1) % hull.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]); return l ? Math.min(least, ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / l) : least; }, Infinity);
/**
 * How easily the nozzle tips it over, at the worst moment of the print: the height reached, against the narrow width of what it stands on, measured through the middle of its weight
 * (twice the way from there to the nearest side; an upright block has height by width). Pieces that join only further up count each by itself until then, as two arms that meet in
 * the hands. What begins in the air counts from where it joins something that stands. `heavy`: so many of them weigh, the others are nearly hollow.
 */
function leverOf(all: readonly Pick<Mesh, 'positions' | 'indices'>[], lo: readonly number[], hi: readonly number[], r: Pick<HoldRules, 'atMm' | 'lever'>, supported: boolean, heavy: number): number {
  const { cellMm: cell, stepMm: step, mostCells, leastMm } = r.lever, wide = Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!), g = gridOf(lo, hi, cell, Math.max(cell, wide / mostCells)), high = hi[2]! - lo[2]!;
  interface Body { sum: number; x: number; y: number; base: [number, number][]; hull: [number, number][] | null }
  const up: number[] = [], bodies: Body[] = [], root = (k: number): number => { let i = k; while (up[i] !== i) i = up[i]!; return i; };
  const seen: [number, number][] = [];
  let before: Int32Array | null = null, all0 = 0;
  // Only what crosses a height is looked at there.
  const cuts: number[][][] = all.map(({ positions: p, indices: t }) => {
    const at: number[][] = Array.from({ length: Math.ceil(high / step) + 2 }, () => []);
    for (let q = 0; q < t.length; q += 3) {
      const z = [0, 1, 2].map((i) => p[3 * t[q + i]! + 2]! - lo[2]!), low = Math.min(...z), top = Math.max(...z);
      if (low <= r.atMm) at[0]!.push(t[q]!, t[q + 1]!, t[q + 2]!);
      for (let k = Math.max(1, Math.floor(low / step - 0.5)); k < at.length && (k + 0.5) * step <= top + 1e-6; k++) at[k]!.push(t[q]!, t[q + 1]!, t[q + 2]!);
    }
    return at;
  });
  for (let k = 0; ; k++) {
    const z = k ? (k + 0.5) * step : Math.min(r.atMm, high / 2);
    if (z > high) break;
    const here = all.map((m, i) => ({ positions: m.positions, indices: cuts[i]![k]! })), { of, count } = placesIn(sectionAt(here, lo[2]! + z, g), g), weighs = heavy < all.length ? sectionAt(here.slice(0, heavy), lo[2]! + z, g) : of, first = up.length;
    for (let c = 0; c < count; c++) { up.push(first + c); bodies.push({ sum: 0, x: 0, y: 0, base: [], hull: null }); }
    const reach = Math.max(1, Math.round((k > 1 ? step : 1.5 * step) / g.cell)), near = (was: Int32Array, i: number): boolean => { const x = i % g.w, y = Math.floor(i / g.w); for (let b = Math.max(0, y - reach); b <= Math.min(g.h - 1, y + reach); b++) for (let a = Math.max(0, x - reach); a <= Math.min(g.w - 1, x + reach); a++) if (was[b * g.w + a]) return true; return false; };
    for (let i = 0; i < of.length; i++) {
      if (!of[i]) continue;
      const me = first + of[i]! - 1, x = g.x0 + ((i % g.w) + 0.5) * g.cell, y = g.y0 + (Math.floor(i / g.w) + 0.5) * g.cell, b = bodies[me]!;
      if (weighs[i]) { b.sum++; b.x += x; b.y += y; all0++; }
      // On the plate, or on the slicer's support: what starts here, or leans out further than it is high.
      if (!k || (supported && !near(before!, i))) for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) b.base.push([x + (dx * g.cell) / 2, y + (dy * g.cell) / 2]);
    }
    if (before) for (let i = 0; i < of.length; i++) {
      if (!of[i] || !before[i]) continue;
      const a = root(before[i]! - 1), b = root(first + of[i]! - 1);
      if (a === b) continue;
      const [A, B] = [bodies[a]!, bodies[b]!];
      up[b] = a;
      A.sum += B.sum; A.x += B.x; A.y += B.y;
      if (B.base.length) { A.base = A.base.length ? [...(A.hull ?? A.base), ...(B.hull ?? B.base)] : B.base; A.hull = null; }
    }
    for (const a of new Set(Array.from({ length: count }, (_, c) => root(first + c)))) {
      const b = bodies[a]!;
      if (!b.base.length || !b.sum) continue;
      b.hull ??= hullOf(b.base);
      seen.push([Math.min(high, z + step / 2) / (2 * Math.max(leastMm, insideBy(b.hull, b.x / b.sum, b.y / b.sum))), b.sum]);
    }
    before = Int32Array.from(of, (v) => (v ? first + v : 0));
  }
  // A sliver that stands alone for a while does not take the part with it.
  return seen.reduce((worst, [v, sum]) => (sum >= r.lever.share * all0 ? Math.max(worst, v) : worst), 0);
}
/** The same part with another brim or foot. */
export const holdWith = (h: Omit<Hold, 'has' | 'fine'>, has: Hold['has']): Hold => ({ ...h, has, fine: h.need === 'ok' || (h.need === 'brim' ? has.brimMm > 0 || has.foot : has.foot) });
/** `all`: the part and what is printed with it as one, such as its own support. `heavy`: only the first so many of them weigh. */
export function holdOf(all: readonly Pick<Mesh, 'positions' | 'indices'>[], has: Hold['has'], r: HoldRules, supported = false, heavy = all.length): Hold {
  const { lo, hi } = boundsOf(all), heightMm = hi[2]! - lo[2]!, g = gridOf(lo, hi, r.cellMm, r.cellMm), on = sectionAt(all, lo[2]! + Math.min(r.atMm, heightMm / 2), g), areaMm2 = on.reduce((n, v) => n + v, 0) * r.cellMm ** 2;
  // Nothing found that stands: a point or a small spot lies lower than the rest and does not go straight up into it. That was taken for a part that cannot tip (2027-01-01); now what is on the plate counts as one spot.
  const lever = leverOf(all, lo, hi, r, supported, heavy) || heightMm / Math.max(2 * r.lever.leastMm, Math.sqrt(areaMm2)), need: HoldNeed = lever < r.lever.brimFrom ? 'ok' : lever < r.lever.footFrom || heightMm <= r.lowMm ? 'brim' : 'foot';
  return holdWith({ areaMm2, heightMm, places: placesIn(on, g).count, lever, need }, has);
}

export interface JoinedFoot { part: PartInput; /** With the foot. */ x0: number; y0: number; x1: number; y1: number; areaMm2: number }
/** The joined foot round a part as it lies, in its coordinates; null when there is nothing on the plate. `thickMm`: another thickness, as under a support of our own. A wider one (`footOut`) is thicker by as much, so that it bends as little. */
export function joinedFoot(part: Mesh & { filament: number }, r: HoldRules, usualMm: number = r.foot.thickMm, /** Something else that stands or hangs there and that it stays clear of. */ avoid?: Pick<Mesh, 'positions' | 'indices'>, /** Where it may not lie, but for what stands there already. */ barred?: (x: number, y: number) => boolean): JoinedFoot | null {
  const { lo, hi } = boundsOf([part]), z0 = lo[2]!, mostMm = Math.max(r.foot.outMm, r.foot.tall.mostMm), flat = gridOf(lo, hi, r.cellMm, r.cellMm), stands = sectionAt([part], z0 + r.atMm, flat).reduce((n, v) => n + v, 0) * r.cellMm ** 2;
  const outMm = stands ? Math.min(mostMm, footOut({ heightMm: hi[2]! - z0, footMm2: stands }, r.foot)) : r.foot.outMm, F = { ...r.foot, outMm }, thickMm = (usualMm * outMm) / r.foot.outMm, g = gridOf(lo, hi, F.outMm + 3 * r.cellMm, r.cellMm), { w, h, cell } = g, first = sectionAt([part], z0 + r.atMm, g), /** Of a part that stands on a point only: the face just above it, which the sheet still reaches. */ on = first.includes(1) ? first : sectionAt([part], z0 + thickMm, g), { of, count } = placesIn(on, g);
  if (!count) return null;
  // What stands over the sheet without standing on the plate: a belly that curves up, the arch of a foot.
  const over = new Uint8Array(w * h), others = new Uint8Array(w * h);
  for (let z = z0 + r.atMm; z < z0 + thickMm + F.clearMm + 1e-9; z += r.atMm) { const at = sectionAt([part], z, g), other = avoid && sectionAt([avoid], z, g); for (let i = 0; i < over.length; i++) { if (at[i]) over[i] = 1; if (other?.[i]) others[i] = 1; } }
  const out = farFrom((i) => !!on[i], g), into = farFrom((i) => !on[i], g), clearOf = (): Float64Array => farFrom((i) => !!(over[i] || others[i]) && !on[i], g), at = (i: number): [number, number] => [g.x0 + ((i % w) + 0.5) * cell, g.y0 + (Math.floor(i / w) + 0.5) * cell];
  let away = clearOf();
  // The rounded edge of a lying column leans out over the sheet all along: kept clear of that, the sheet would be a ring of its own and hold nothing.
  // Only what can be reached from outside counts, and only there is the curve given up: a name pressed into the bottom stays free of the sheet.
  const edges = new Float64Array(count + 1), met = new Float64Array(count + 1), round = (i: number): number[] => [i - 1, i + 1, i - w, i + w], outside = new Uint8Array(w * h), walk = [0];
  outside[0] = 1;
  while (walk.length) { const i = walk.pop()!, x = i % w; for (const j of round(i)) if (j >= 0 && j < outside.length && Math.abs((j % w) - x) < 2 && !on[j] && !outside[j]) { outside[j] = 1; walk.push(j); } }
  for (let i = 0; i < on.length; i++) if (on[i]) { const beside = round(i).filter((j) => outside[j]); if (beside.length) { edges[of[i]!]!++; if (beside.some((j) => away[j]! > F.clearMm)) met[of[i]!]!++; } }
  const loose = edges.map((n, k) => (n && met[k]! < F.joinShare * n ? 1 : 0));
  if (loose.includes(1)) {
    const todo = Array.from(on.keys()).filter((i) => on[i] && loose[of[i]!]);
    while (todo.length) for (const j of round(todo.pop()!)) if (over[j] && outside[j] && out[j]! < F.outMm) { over[j] = 0; todo.push(j); }
    away = clearOf();
  }
  // The strips that join the places: always the shortest one that is left.
  const strips: [number, number, number, number][] = [];
  if (count > 1) {
    const edge: number[][] = Array.from({ length: count + 1 }, () => []);
    for (let i = 0; i < on.length; i++) if (on[i] && into[i]! <= 1.5 * cell) edge[of[i]!]!.push(i);
    const group = Array.from({ length: count + 1 }, (_, k) => k), root = (k: number): number => (group[k] === k ? k : root(group[k]!)), pairs: { a: number; b: number; d: number; line: [number, number, number, number] }[] = [];
    for (let a = 1; a <= count; a++) for (let b = a + 1; b <= count; b++) {
      let best = Infinity, line: [number, number, number, number] | null = null;
      const step = (l: number[]): number => Math.max(1, Math.floor(l.length / 400));
      for (let i = 0; i < edge[a]!.length; i += step(edge[a]!)) { const [x, y] = at(edge[a]![i]!); for (let j = 0; j < edge[b]!.length; j += step(edge[b]!)) { const [u, v] = at(edge[b]![j]!), d = Math.hypot(x - u, y - v); if (d < best) { best = d; line = [x, y, u, v]; } } }
      if (line && best <= F.joinMm) pairs.push({ a, b, d: best, line });
    }
    for (const { a, b, line } of pairs.sort((p, q) => p.d - q.d)) if (root(a) !== root(b)) { group[root(a)] = root(b); strips.push(line); }
  }
  const inStrip = (x: number, y: number): number => strips.reduce((far, [a, b, c, d]) => { const l = (c - a) ** 2 + (d - b) ** 2, s = l ? Math.min(1, Math.max(0, ((x - a) * (c - a) + (y - b) * (d - b)) / l)) : 0; return Math.min(far, Math.hypot(x - a - s * (c - a), y - b - s * (d - b))); }, Infinity);
  // Above 0 inside the sheet, 0 on its edge: the edge is then drawn between the squares, not along them.
  const f = Float64Array.from({ length: w * h }, (_, i) => {
    const wide = out[i]! < F.outMm ? F.outMm - out[i]! : Math.max(F.outMm - out[i]!, F.barMm - inStrip(...at(i))), under = on[i] ? F.intoMm - into[i]! : Infinity, free = away[i]! >= 1e5 ? Infinity : away[i]! - F.clearMm;
    const v = Math.min(wide, under, on[i] ? Infinity : free, !on[i] && barred?.(...at(i)) ? -cell : Infinity);
    return Math.abs(v) < 1e-6 ? 1e-6 : v;
  });
  const mesh = sheetOf(f, g, z0, thickMm);
  if (!mesh) return null;
  const { lo: a, hi: b } = boundsOf([mesh]);
  return { part: { name: 'Joined foot', mesh, filament: bottomFilament(part, z0, r.atMm), settings: {} }, x0: Math.min(a[0]!, lo[0]!), y0: Math.min(a[1]!, lo[1]!), x1: Math.max(b[0]!, hi[0]!), y1: Math.max(b[1]!, hi[1]!), areaMm2: mesh.areaMm2 };
}
/** The filament that most of the bottom is painted with, so that the first layer needs no other one. */
function bottomFilament({ positions: p, indices: t, paint, filament }: Mesh & { filament: number }, z0: number, atMm: number): number {
  if (!paint) return filament;
  const all = new Map<number, number>();
  for (let q = 0; q < t.length; q += 3) {
    const v = [t[q]!, t[q + 1]!, t[q + 2]!];
    if (v.some((i) => p[3 * i + 2]! > z0 + atMm)) continue;
    const [a, b, c] = v as [number, number, number], area = Math.abs((p[3 * b]! - p[3 * a]!) * (p[3 * c + 1]! - p[3 * a + 1]!) - (p[3 * c]! - p[3 * a]!) * (p[3 * b + 1]! - p[3 * a + 1]!)), f = paint[q / 3] || filament;
    all.set(f, (all.get(f) ?? 0) + area);
  }
  return [...all].sort((a, b) => b[1] - a[1])[0]?.[0] ?? filament;
}
/** A flat closed shape where `f` is above 0 (marching squares, the squares with two ways joined). */
export function sheetOf(f: Float64Array, { x0, y0, w, h, cell }: Grid, z0: number, thickMm: number): (Mesh & { positions: number[]; indices: number[]; areaMm2: number }) | null {
  const positions: number[] = [], indices: number[] = [], made = new Map<number, number>();
  let areaMm2 = 0;
  /** Two points for each: below at 2k, above at 2k + 1. */
  const point = (key: number, x: number, y: number): number => { let k = made.get(key); if (k === undefined) { k = positions.length / 6; positions.push(x, y, z0, x, y, z0 + thickMm); made.set(key, k); } return k; };
  const corner = (i: number): number => point(3 * i, x0 + ((i % w) + 0.5) * cell, y0 + (Math.floor(i / w) + 0.5) * cell);
  const between = (i: number, j: number): number => { const a = Math.min(i, j), b = Math.max(i, j), s = f[a]! / (f[a]! - f[b]!), side = b - a === 1; return point(3 * a + (side ? 1 : 2), x0 + ((a % w) + 0.5 + (side ? s : 0)) * cell, y0 + (Math.floor(a / w) + 0.5 + (side ? 0 : s)) * cell); };
  for (let y = 0; y + 1 < h; y++) for (let x = 0; x + 1 < w; x++) {
    const at = [y * w + x, y * w + x + 1, (y + 1) * w + x + 1, (y + 1) * w + x], ring: { k: number; cut: boolean }[] = [];
    if (!at.some((i) => f[i]! > 0)) continue;
    at.forEach((i, k) => { const j = at[(k + 1) % 4]!; if (f[i]! > 0) ring.push({ k: corner(i), cut: false }); if (f[i]! > 0 !== f[j]! > 0) ring.push({ k: between(i, j), cut: true }); });
    for (let k = 1; k + 1 < ring.length; k++) {
      const [a, b, c] = [ring[0]!.k, ring[k]!.k, ring[k + 1]!.k], X = (n: number): number => positions[6 * n]!, Y = (n: number): number => positions[6 * n + 1]!;
      areaMm2 += ((X(b) - X(a)) * (Y(c) - Y(a)) - (X(c) - X(a)) * (Y(b) - Y(a))) / 2;
      indices.push(2 * a, 2 * c, 2 * b, 2 * a + 1, 2 * b + 1, 2 * c + 1);
    }
    // The outside: from where the ring leaves the square to where it comes back.
    ring.forEach((a, k) => { const b = ring[(k + 1) % ring.length]!; if (a.cut && b.cut && leaves(ring, k, at, f)) indices.push(2 * a.k, 2 * b.k, 2 * b.k + 1, 2 * a.k, 2 * b.k + 1, 2 * a.k + 1); });
  }
  return indices.length ? { positions, indices, areaMm2 } : null;
}
/** Of two cuts in a row, whether what lies between them is outside: they came from a corner that is on and go to one that is on. */
function leaves(ring: readonly { cut: boolean }[], k: number, at: readonly number[], f: Float64Array): boolean {
  // Cuts and corners come in the order of the square: a cut after a corner that is on goes out.
  let n = 0;
  for (let c = 0, i = 0; c < 4; c++) {
    const on = f[at[c]!]! > 0, next = f[at[(c + 1) % 4]!]! > 0;
    if (on) i++;
    if (on !== next) { if (i === k) n = on ? 1 : 0; i++; }
  }
  return n === 1 && ring[k]!.cut;
}

/**
 * How much of the ring round a part the slicer really printed, 0 to 1: it leaves the brim out where supports are in the way. Looked at next to the part only, 0.5 to 2.5 mm
 * out: that is what holds. `lines`: the brim of the first layer, four numbers for each, on the plate. `by`: from the corners of the part to the plate.
 */
export function brimRound(part: Pick<Mesh, 'positions' | 'indices'>, by: readonly [number, number, number], ringMm: number, lines: readonly (readonly [number, number, number, number, number])[], r: Pick<HoldRules, 'atMm' | 'cellMm' | 'ring'>): number {
  const wide = Math.min(ringMm, r.ring.lookMm), { lo, hi } = boundsOf([part]), g = gridOf(lo, hi, wide + 1, r.cellMm), on = sectionAt([part], lo[2]! + r.atMm, g), out = farFrom((i) => !!on[i], g), has = new Uint8Array(on.length);
  for (const [ax, ay, bx, by_, w] of lines) {
    const long = Math.hypot(bx - ax, by_ - ay), n = Math.max(1, Math.ceil(long / g.cell)), reach = Math.ceil(w / 2 / g.cell);
    for (let k = 0; k <= n; k++) {
      const x = Math.floor((ax + (k / n) * (bx - ax) - by[0] - g.x0) / g.cell), y = Math.floor((ay + (k / n) * (by_ - ay) - by[1] - g.y0) / g.cell);
      for (let b = y - reach; b <= y + reach; b++) for (let a = x - reach; a <= x + reach; a++) if (a >= 0 && b >= 0 && a < g.w && b < g.h) has[b * g.w + a] = 1;
    }
  }
  // Holes in the part have no brim: only the outside counts.
  const outside = outsideOf(on, g);
  let all = 0, there = 0;
  for (let i = 0; i < on.length; i++) if (outside[i] && out[i]! >= r.ring.fromMm && out[i]! <= wide) { all++; there += has[i]!; }
  return all ? there / all : 1;
}

export interface Standing { name: string; /** The plate, counted from 1. */ plate: number; why: 'under' | 'cut' | 'air' | 'edge' | 'tall'; heightMm?: number }
/** What of these would not come out whole: printed pieces under the plate, cut off by it, over its edge, or an object that starts in the air. The slicer says nothing about the first two. */
export function notOnPlate(objects: readonly { name: string; plate: number; /** Where it lies on its plate, from its front left corner. */ at: readonly [number, number, number]; pieces: readonly { name: string; positions: ArrayLike<number> }[] }[], size: { widthMm: number; depthMm: number; heightMm?: number }): Standing[] {
  const E = 1e-4, out: Standing[] = [];
  for (const { name, plate, at, pieces } of objects) {
    let lowest = Infinity;
    for (const p of pieces) {
      const { lo, hi } = boundsOf([p]), [x0, y0, z0, x1, y1, z1] = [...lo.map((v, k) => v + at[k]!), ...hi.map((v, k) => v + at[k]!)] as [number, number, number, number, number, number], say = (why: Standing['why']): void => void out.push({ name: p.name || name, plate, why });
      if (!p.positions.length) continue;
      lowest = Math.min(lowest, z0);
      if (size.heightMm !== undefined && z1 > size.heightMm + E) out.push({ name: p.name || name, plate, why: 'tall', heightMm: z1 });
      if (z1 < E) say('under');
      else if (z0 < -E) say('cut');
      if (x0 < -E || y0 < -E || x1 > size.widthMm + E || y1 > size.depthMm + E) say('edge');
    }
    if (lowest > E && lowest < Infinity) out.push({ name, plate, why: 'air' });
  }
  return out;
}
