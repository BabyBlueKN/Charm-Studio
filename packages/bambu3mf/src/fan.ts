/**
 * A support that is to let go by itself: thin walls, one line wide, that spread from one stem like the ribs of a fan and stop one EMPTY layer below the part. All of it lies
 * under the lowest face of the part, seen from the plate, so it never closes round anything and comes out sideways, along its ribs. Where something has to hold, a few
 * small points cross the empty layer, in one row along the way it is pulled, so that they break one after the other. A tab beside the part is there to grip.
 * How large things are: `fanDefaults`. Ribs like these were printed once (see there): no longer made by themselves, only where someone asks for them.
 */
import { boundsOf } from './hold';
import { RedArea } from './redArea';
import type { Mesh } from './writer';

export interface FanRules {
  /** The layer height, for the empty layer; the room to walls beside it. */
  gapMm: number; besideMm: number;
  /** Below what was painted against support nothing stands, nor nearer to it than this seen from above. More than half a wall and the steps in which places are asked for. */
  redMm: number;
  cellMm: number; hangDeg: number; fromMm: number; leastMm2: number;
  /** The walls: ribs (one line), and the stem (two lines). Between ribs the part bridges `everyMm`. */
  ribMm: number; stemMm: number; everyMm: number;
  /** Windows in the walls: posts so wide, so far apart, below a bar so high. */
  postMm: number; windowMm: number; topMm: number;
  /** No piece of a line is shorter: the slicer would leave it out. */
  leastLongMm: number;
  /** Height of the bar that a rib is where it carries nothing, and how far one stem reaches in a direction. */
  barMm: number; reachMm: number;
  /** The stem: half its width at the top, and how much wider it gets to each side for a millimetre down. */
  halfMm: number; widerPerMm: number;
  /** How far up the wall across the lowest one goes, of its height. */
  crossShare: number;
  foot: { overMm: number; /** At least so much of its height to each side. */ share: number; highMm: number };
  tab: { /** Nearer than this to where a hand gets to it a stem needs no tab: the ribs themselves can be gripped. */ nearMm: number; longMm: number; highMm: number; thickMm: number; offMm: number; farMm: number; /** Along the ribs is the better way to pull: across them only where it is so much nearer. */ asideMm: number; barMm: number; barHighMm: number };
  /** They end at the face; `apartMm`: no closer to each other. */
  point: { longMm: number; apartMm: number; slope: number };
  /** What another stem costs with its foot and tab, mm³. */
  eachMm3: number;
  /** The least share of what hangs that has to be held for the fan to be offered. */
  leastHeld: number;
  /** A stem higher than this may sway: one line wide, it is not offered there. */
  tallMm: number;
}
export interface Fan {
  mesh: Mesh;
  mm3: number;
  stems: number;
  /** Points that cross the empty layer. */
  points: [number, number, number][];
  tabs: number;
  /** Of the hanging area seen from the plate, mm². */
  hangMm2: number;
  heldMm2: number;
  /** The hidden triangles that lie over the ribs, all but a little of each; and of all that hangs hidden, also over the part itself, what does not, mm². */
  held: number[];
  leftMm2: number;
  /** What it takes of the plate, and what of it touches the part, mm². */
  footMm2: number;
  touchMm2: number;
  highMm: number;
  /** The way it is pulled out, degrees from x. */
  pullDeg: number;
}
export interface FanWish { points: number; /** Only this way; without, the lightest of eight. */ pullDeg?: number; /** Other than one layer. */ gapMm?: number }

/** A wall that stands along x (or, `turned`, along y) at `at`: from `from` on, a low and a high for each step. */
export interface Wall { /** Ribs only: what the part lies over. */ top?: true; turned: boolean; at: number; thick: number; from: number; low: number[]; high: number[] }
interface Run { y: number; from: number; to: number }
interface Tree { walls: Wall[]; mm3: number; x: number; y: number }

export class Field {
  readonly lowest: Float32Array; readonly hangs: Uint8Array;
  /** Where nothing may stand; null where nothing is painted. */
  readonly red: RedArea | null;
  /** What `room` said, -1 where it was not asked. */
  private readonly rooms: Float32Array;
  readonly x0: number; readonly y0: number; readonly nx: number; readonly ny: number;
  constructor(p: Float64Array, { indices: t }: Pick<Mesh, 'indices'>, wanted: (q: number) => boolean, private readonly r: FanRules, private readonly gap: number, red?: (q: number) => boolean) {
    const { lo, hi } = boundsOf([{ positions: p }]), c = r.cellMm;
    this.x0 = lo[0]! - 2 * c; this.y0 = lo[1]! - 2 * c;
    this.nx = Math.ceil((hi[0]! - this.x0) / c) + 3; this.ny = Math.ceil((hi[1]! - this.y0) / c) + 3;
    this.lowest = new Float32Array(this.nx * this.ny).fill(Infinity); this.hangs = new Uint8Array(this.nx * this.ny); this.rooms = new Float32Array(this.nx * this.ny).fill(-1);
    const deep = -Math.cos((r.hangDeg * Math.PI) / 180), base = lo[2]!;
    for (let q = 0; q < t.length / 3; q++) {
      const [a, b, d] = [0, 1, 2].map((k) => 3 * t[3 * q + k]!) as [number, number, number], ax = p[a]!, ay = p[a + 1]!, az = p[a + 2]!, ux = p[b]! - ax, uy = p[b + 1]! - ay, uz = p[b + 2]! - az, vx = p[d]! - ax, vy = p[d + 1]! - ay, vz = p[d + 2]! - az;
      const n = ux * vy - uy * vx;
      // Seen from the plate only what looks down is lowest.
      if (n >= -1e-9) continue;
      const l = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, n), hang = n / l < deep && wanted(q);
      this.over(p, a, b, d, (k, h) => { const z = h - base; if (z < this.lowest[k]! - 1e-6) { this.lowest[k] = z; this.hangs[k] = Number(hang && z > r.fromMm); } });
    }
    // Where the part is seen at all within a step, the highest of it: a stroke in a narrow gap counts as seen.
    const seen = (x: number, y: number): number => { const i = Math.round((x - this.x0) / c), j = Math.round((y - this.y0) / c); let z = -Infinity; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) z = Math.max(z, this.lowest[(j + b) * this.nx + i + a] ?? Infinity); return z + base; };
    this.red = red ? new RedArea({ positions: p, indices: t }, red, seen) : null;
  }
  /** Calls for each cell that a triangle covers seen from above, with its height there. */
  over(p: Float64Array, a: number, b: number, d: number, each: (k: number, z: number) => void): void {
    const c = this.r.cellMm, ax = p[a]!, ay = p[a + 1]!, az = p[a + 2]!, ux = p[b]! - ax, uy = p[b + 1]! - ay, uz = p[b + 2]! - az, vx = p[d]! - ax, vy = p[d + 1]! - ay, vz = p[d + 2]! - az, n = ux * vy - uy * vx;
    const i0 = Math.max(0, Math.floor((Math.min(ax, ax + ux, ax + vx) - this.x0) / c)), i1 = Math.ceil((Math.max(ax, ax + ux, ax + vx) - this.x0) / c), j0 = Math.max(0, Math.floor((Math.min(ay, ay + uy, ay + vy) - this.y0) / c)), j1 = Math.ceil((Math.max(ay, ay + uy, ay + vy) - this.y0) / c);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = this.x0 + i * c - ax, y = this.y0 + j * c - ay, u = (x * vy - y * vx) / n, v = (ux * y - uy * x) / n;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) each(j * this.nx + i, az + u * uz + v * vz);
    }
  }
  /** How high a wall may reach at a point: the empty layer below the part, not at all (below 0) under what was painted against support, and clear of walls beside it. A slope that hangs is no such wall, but the layer stays empty over all the width of a rib, which comes out a little wider than drawn. */
  room(x: number, y: number): number {
    const c = this.r.cellMm, i = Math.round((x - this.x0) / c), j = Math.round((y - this.y0) / c), inside = i >= 0 && j >= 0 && i < this.nx && j < this.ny, known = inside ? this.rooms[j * this.nx + i]! : -1;
    if (known !== -1) return known;
    const z = this.roomAt(i, j);
    if (inside) this.rooms[j * this.nx + i] = z;
    return z;
  }
  private roomAt(i: number, j: number): number {
    if (this.red?.near(this.x0 + i * this.r.cellMm, this.y0 + j * this.r.cellMm, this.r.redMm)) return -2;
    const c = this.r.cellMm, n = Math.ceil(this.r.besideMm / c), slope = Math.tan((this.r.hangDeg * Math.PI) / 180);
    let z = Infinity;
    for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) {
      const u = i + a, v = j + b, far = c * Math.hypot(a, b);
      if (u < 0 || v < 0 || u >= this.nx || v >= this.ny || far > this.r.besideMm + 1e-9) continue;
      const low = this.lowest[v * this.nx + u]!;
      z = Math.min(z, low + slope * Math.max(0, far - this.r.ribMm / 2 - 0.1));
    }
    return z - this.gap;
  }
  /** Whether a wall can end close below a cell: not right beside a wall of the part. */
  near(i: number, j: number): boolean { return this.lowest[j * this.nx + i]! - this.gap - this.room(this.x0 + i * this.r.cellMm, this.y0 + j * this.r.cellMm) < 1; }
  hangsAt(x: number, y: number): boolean { const i = Math.round((x - this.x0) / this.r.cellMm), j = Math.round((y - this.y0) / this.r.cellMm); return i >= 0 && j >= 0 && i < this.nx && j < this.ny && !!this.hangs[j * this.nx + i]; }
  /** What hangs, in pieces that lie apart. */
  spots(): number[][] {
    const seen = new Uint8Array(this.hangs), out: number[][] = [];
    for (let s = 0; s < seen.length; s++) {
      if (!seen[s]) continue;
      const list = [s]; seen[s] = 0;
      for (let q = 0; q < list.length; q++) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
        const i = (list[q]! % this.nx) + a, j = Math.floor(list[q]! / this.nx) + b, k = j * this.nx + i;
        if (i >= 0 && j >= 0 && i < this.nx && j < this.ny && seen[k]) { seen[k] = 0; list.push(k); }
      }
      out.push(list);
    }
    return out;
  }
}

const volume = (w: Wall, step: number): number => { let s = 0; for (let k = 0; k + 1 < w.low.length; k++) s += (step * (w.high[k]! - w.low[k]! + w.high[k + 1]! - w.low[k + 1]!)) / 2; return s * w.thick; };

/** A wall with windows where it is high enough: a bar along its low edge, one along its high edge, and posts between. Only the high bar of a rib is `top`. */
export function open(w: Wall, r: FanRules, topThick: number): Wall[] {
  const c = r.cellMm, n = w.low.length, bar = r.barMm, post = Math.max(1, Math.round(r.postMm / c)), every = Math.round((r.windowMm + r.postMm) / c), out: Wall[] = [];
  const part = (a: number, b: number, low: (k: number) => number, high: (k: number) => number, thick: number, top?: true): void => { if (b > a) out.push({ ...(top && { top }), turned: w.turned, at: w.at, thick, from: w.from + a * c, low: Array.from({ length: b - a + 1 }, (_, i) => low(a + i)), high: Array.from({ length: b - a + 1 }, (_, i) => high(a + i)) }); };
  // Bambu Studio leaves out a single line shorter than about its double width, so an edge that rises steeply is made as high as gives it that length in every layer.
  const long = Math.ceil(r.leastLongMm / c), cut = (k: number): number => { let z = w.high[k]! - r.topMm; for (let j = Math.max(0, k - long); j <= Math.min(n - 1, k + long); j++) z = Math.min(z, w.high[j]!); return Math.max(w.low[k]!, z); };
  part(0, n - 1, cut, (k) => w.high[k]!, topThick, true);
  const tall = (k: number): boolean => cut(k) - w.low[k]! > bar + 1;
  // Below the high bar: closed where it is low.
  const under = (k: number): number => cut(k) + 0.05;
  for (let a = 0; a < n - 1;) {
    const t = tall(a) && tall(a + 1);
    let b = a + 1;
    while (b < n - 1 && (tall(b) && tall(b + 1)) === t) b++;
    if (t) {
      part(a, b, (k) => w.low[k]!, (k) => w.low[k]! + bar, w.thick);
      const gaps = Math.max(1, Math.round((b - a) / every));
      // Also at an end of the wall, where nothing closes it.
      for (let g = a === 0 ? 0 : 1; g < gaps + (b === n - 1 ? 1 : 0); g++) { const m = Math.min(n - 1 - post, Math.max(0, Math.round(a + ((b - a) * g) / gaps - post / 2))); part(m, m + post, (k) => w.low[k]! + bar - 0.05, under, w.thick); }
    } else part(a, b, (k) => w.low[k]!, (k) => Math.max(w.low[k]! + 0.05, under(k)), w.thick);
    a = b;
  }
  return out;
}

/** One stem at x, y with ribs to all runs, or null where the part is in the way. */
function treeAt(f: Field, runs: readonly Run[], x: number, y: number, r: FanRules): Tree | null {
  const lone = new Set(runs.map((q) => q.y)).size === 1, c = r.cellMm, walls: Wall[] = [], joins: { y: number; z: number }[] = [];
  for (const run of runs) {
    const a = Math.floor((Math.min(run.from, x) - x) / c), b = Math.ceil((Math.max(run.to, x) - x) / c), high: number[] = [];
    for (let k = a; k <= b; k++) high.push(f.room(x + k * c, run.y));
    // The rib rises from the stem at 45 degrees, low enough to be a bar everywhere.
    let z = Infinity;
    high.forEach((h, k) => { z = Math.min(z, h - r.barMm - Math.abs(k + a) * c); });
    if (!Number.isFinite(z)) return null;
    const low = high.map((_, k) => Math.max(0, z + Math.abs(k + a) * c));
    if (high.some((h, k) => h < low[k]! + r.barMm / 3)) return null;
    walls.push(...open({ turned: false, at: run.y, thick: r.ribMm, from: x + a * c, low, high: high.map((h, k) => { const at = x + (k + a) * c; return at >= run.from - 1e-6 && at <= run.to + 1e-6 ? h : Math.min(h, low[k]! + r.barMm); }) }, r, r.ribMm));
    joins.push({ y: run.y, z });
  }
  let zs = Infinity;
  for (const j of joins) zs = Math.min(zs, j.z - r.barMm / 2 - Math.abs(j.y - y));
  const ys = joins.map((j) => j.y), y0 = Math.min(...ys, y), y1 = Math.max(...ys, y), sorted = [...joins].sort((a, b) => a.y - b.y);
  const topAt = (v: number): number => { let k = 0; while (k + 2 < sorted.length && sorted[k + 1]!.y < v) k++; const a = sorted[k]!, b = sorted[k + 1]; if (!b) return Math.max(0, a.z) + r.barMm; const u = Math.min(1, Math.max(0, (v - a.y) / (b.y - a.y || 1))); return Math.max(0, a.z + u * (b.z - a.z)) + r.barMm; };
  if (sorted.length > 1 || Math.abs(sorted[0]!.y - y) > c) {
    const n = Math.max(1, Math.round((y1 - y0) / c)), low: number[] = [], high: number[] = [];
    for (let k = 0; k <= n; k++) { const v = y0 + k * c, l = Math.max(0, zs + Math.abs(v - y)), h = Math.min(f.room(x, v), topAt(v)); if (h < l + r.barMm / 3) return null; low.push(l); high.push(h); }
    walls.push(...open({ turned: true, at: x, thick: r.stemMm, from: y0, low, high }, r, r.stemMm).map(({ top: _, ...w }) => w));
  }
  // The lowest wall has little across it, and one line would sway: a wall across that goes well up it, wider towards the plate.
  {
    const up = r.crossShare * Math.min(f.room(x, y), Math.max(...walls.flatMap((w) => w.high).filter(Number.isFinite))), half = Math.ceil((r.halfMm + up * r.widerPerMm) / c), high: number[] = [];
    for (let k = -half; k <= half; k++) high.push(Math.min(up * (1 - Math.abs(k) / (half + 1)), lone ? f.room(x, y + k * c) : f.room(x + k * c, y)));
    if (Math.min(...high) < r.foot.highMm) return null;
    walls.push({ turned: lone, at: lone ? x : y, thick: r.ribMm, from: (lone ? y : x) - half * c, low: high.map(() => 0), high });
  }
  // The stem goes on down to the plate, wider there.
  if (zs > 0) {
    const half = r.halfMm + zs * r.widerPerMm, n = Math.ceil(half / c);
    for (const turned of [!lone]) {
      const high: number[] = [];
      for (let k = -n; k <= n; k++) {
        const far = Math.abs(k) * c, h = Math.min(zs + r.barMm / 2, zs - Math.max(0, far - r.halfMm) / r.widerPerMm);
        const top = Math.max(r.foot.highMm, h);
        if (f.room(turned ? x : x + k * c, turned ? y + k * c : y) < top) return null;
        high.push(top);
      }
      walls.push({ turned, at: turned ? x : y, thick: r.stemMm, from: (turned ? y : x) - n * c, low: high.map(() => 0), high });
    }
  }
  return { walls, mm3: walls.reduce((s, w) => s + volume(w, c), 0), x, y };
}
/** The lightest of a few places for the stem. */
function bestTree(f: Field, runs: readonly Run[], r: FanRules): Tree | null {
  if (!runs.length) return null;
  let sx = 0, sy = 0, s = 0;
  for (const q of runs) { const l = q.to - q.from + 0.1; sx += (l * (q.from + q.to)) / 2; sy += l * q.y; s += l; }
  let best: Tree | null = null;
  const across = [...new Set(runs.map((q) => q.y))].sort((a, b) => Math.abs(a - sy / s) - Math.abs(b - sy / s)).slice(0, 5);
  for (const y of across) for (const d of [0, -1.5, 1.5, -3, 3, -5, 5, -8, 8]) { const t = treeAt(f, runs, sx / s + d, y, r); if (t && (!best || t.mm3 < best.mm3)) best = t; }
  return best;
}

/** Ribs under one spot, cut into `nx` by `ny` stems. */
function runsOf(f: Field, spot: readonly number[], r: FanRules): Run[] {
  const c = r.cellMm, rows = new Map<number, number[]>();
  for (const k of spot) { const j = Math.floor(k / f.nx); rows.set(j, [...(rows.get(j) ?? []), k % f.nx]); }
  const js = [...rows.keys()], j0 = Math.min(...js), j1 = Math.max(...js), wide = (j1 - j0) * c, n = Math.max(1, Math.ceil((wide > r.everyMm + 0.3 ? wide - 1.2 : 1) / r.everyMm) + (wide > r.everyMm + 0.3 ? 1 : 0)), inset = n > 1 ? 0.6 : wide / 2, out: Run[] = [];
  for (let i = 0; i < n; i++) {
    const j = Math.round(j0 + (inset + (n > 1 ? (i * (wide - 2 * inset)) / (n - 1) : 0)) / c), row = (rows.get(j) ?? []).filter((i) => f.near(i, j)).sort((a, b) => a - b);
    for (let a = 0; a < row.length;) {
      let b = a;
      while (b + 1 < row.length && (row[b + 1]! - row[b]!) * c <= 1) b++;
      out.push({ y: f.y0 + j * c, from: f.x0 + row[a]! * c, to: f.x0 + row[b]! * c });
      a = b + 1;
    }
  }
  return out;
}
function treesFor(f: Field, runs: readonly Run[], r: FanRules): Tree[] {
  if (!runs.length) return [];
  const y0 = Math.min(...runs.map((q) => q.y)), y1 = Math.max(...runs.map((q) => q.y)), x0 = Math.min(...runs.map((q) => q.from)), x1 = Math.max(...runs.map((q) => q.to)), least = (d: number): number => Math.max(1, Math.ceil(d / (2 * r.reachMm)));
  let best: Tree[] = [], cost = Infinity;
  for (let nx = least(x1 - x0); nx <= least(x1 - x0) + 2; nx++) for (let ny = least(y1 - y0); ny <= least(y1 - y0) + 2; ny++) {
    const trees: Tree[] = [];
    let missing = 0;
    // With red in the way of one stem the ribs on its two sides get one each.
    const add = (mine: readonly Run[], deep: number): void => {
      const t = bestTree(f, mine, r), long = mine.reduce((s, q) => s + q.to - q.from + 1, 0);
      if (t) return void trees.push(t);
      if (!f.red || !deep || !mine.length) return void (missing += long);
      const x = [Math.min(...mine.map((q) => q.from)), Math.max(...mine.map((q) => q.to))] as const, y = [Math.min(...mine.map((q) => q.y)), Math.max(...mine.map((q) => q.y))] as const, wide = x[1] - x[0] > y[1] - y[0], at = wide ? (x[0] + x[1]) / 2 : (y[0] + y[1]) / 2;
      if ((wide ? x[1] - x[0] : y[1] - y[0]) < 1) return void (missing += long);
      for (const low of [true, false]) add(mine.flatMap((q) => (wide ? (low ? q.from < at : q.to > at) ? [low ? { ...q, to: Math.min(q.to, at) } : { ...q, from: Math.max(q.from, at) }] : [] : q.y < at === low ? [q] : [])), deep - 1);
    };
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const a = x0 + ((x1 - x0) * i) / nx, b = x0 + ((x1 - x0) * (i + 1)) / nx, c = y0 + ((y1 - y0) * j) / ny - 1e-6, d = y0 + ((y1 - y0) * (j + 1)) / ny - (j + 1 < ny ? 1e-6 : -1e-6);
      const mine = runs.flatMap((q) => (q.y >= c && q.y < d && q.to > a && q.from < b && Math.min(q.to, b) - Math.max(q.from, a) >= Math.min(0.5, q.to - q.from) ? [{ y: q.y, from: Math.max(q.from, a), to: Math.min(q.to, b) }] : []));
      if (mine.length) add(mine, 3);
    }
    // What stays without a rib costs more than any wall.
    const sum = trees.reduce((s, t) => s + t.mm3 + r.eachMm3, 0) + 1000 * missing;
    if (sum < cost) { cost = sum; best = trees; }
  }
  return best;
}

export class Solid {
  readonly positions: number[] = []; readonly indices: number[] = []; mm3 = 0; footMm2 = 0;
  /** A wall as one closed piece. */
  wall(w: Wall, step: number): void {
    const o = this.positions.length / 3, n = w.low.length, h = w.thick / 2;
    for (let k = 0; k < n; k++) for (const [s, z] of [[-h, w.low[k]!], [h, w.low[k]!], [h, w.high[k]!], [-h, w.high[k]!]] as const) { const along = w.from + k * step; this.positions.push(...(w.turned ? [w.at - s, along, z] : [along, w.at + s, z])); }
    const quad = (a: number, b: number, c: number, d: number): void => { this.indices.push(o + a, o + b, o + c, o + a, o + c, o + d); };
    quad(0, 3, 2, 1);
    for (let k = 0; k + 1 < n; k++) for (let s = 0; s < 4; s++) { const a = 4 * k + s, b = 4 * k + ((s + 1) % 4); quad(a, b, b + 4, a + 4); }
    quad(4 * n - 4, 4 * n - 3, 4 * n - 2, 4 * n - 1);
    this.mm3 += volume(w, step);
  }
  box(x: number, y: number, z: number, X: number, Y: number, Z: number): void { if (z <= 0) this.footMm2 += (X - x) * (Y - y); this.wall({ turned: false, at: (y + Y) / 2, thick: Y - y, from: x, low: [z, z], high: [Z, Z] }, X - x); }
}

/** The empty layer or layers between: about `r.gapMm`, in whole layers; one more for PETG, which holds on harder. */
export function fanGap(layerMm: number, material: string, r: Pick<FanRules, 'gapMm'>): number {
  return layerMm * (Math.max(1, Math.ceil(r.gapMm / layerMm - 0.35)) + (/PETG|PCTG/i.test(material) ? 1 : 0));
}
export interface FanCost { grams: number; minutes: number; /** Of the plate, mm². */ footMm2: number; /** The least that the tree support of the slicer takes for faces like these. */ slicer: { grams: number; minutes: number; footMm2: number } }
/** What a fan costs, beside the slicer's own support. */
export function fanCost(f: Pick<Fan, 'mm3' | 'hangMm2' | 'footMm2'>, gramsPerCm3: number, r: { printed: number; minPerCm3: number; tree: { mm3: number; perMm2: number; minPerCm3: number; footMm2: number } }): FanCost {
  const cm3 = (r.printed * f.mm3) / 1000, tree = (r.tree.mm3 + r.tree.perMm2 * f.hangMm2) / 1000;
  return { grams: cm3 * gramsPerCm3, minutes: cm3 * r.minPerCm3, footMm2: f.footMm2, slicer: { grams: tree * gramsPerCm3, minutes: tree * r.tree.minPerCm3, footMm2: r.tree.footMm2 } };
}

/** The fan for the hidden faces of a part that hang, or null where it is of no use. The part lies as it is printed; its lowest point is on the plate. `red`: the triangles that nothing may stand below. */
export function fanFor(part: Mesh, hidden: ArrayLike<number>, wish: FanWish, r: FanRules, red?: (q: number) => boolean): Fan | null {
  let best: Fan | null = null;
  for (const deg of wish.pullDeg === undefined ? [0, 45, 90, 135] : [wish.pullDeg]) {
    const made = fanAlong(part, hidden, wish, deg, r, red);
    if (made && (!best || made.heldMm2 > 1.05 * best.heldMm2 || (made.heldMm2 > 0.95 * best.heldMm2 && made.mm3 < best.mm3))) best = made;
  }
  return best && best.heldMm2 >= r.leastHeld * best.hangMm2 ? best : null;
}
/** Of every hidden triangle that hangs, how much lies over a rib: not what hangs higher up, over the part itself, which the ribs never see. */
function reached(f: Field, p: Float64Array, t: ArrayLike<number>, hidden: ArrayLike<number>, carried: Uint8Array, low: number, r: FanRules): Pick<Fan, 'held' | 'leftMm2'> {
  const deep = -Math.cos((r.hangDeg * Math.PI) / 180), held: number[] = [];
  let leftMm2 = 0;
  for (let q = 0; q < t.length / 3; q++) {
    if (!hidden[q]) continue;
    const [a, b, d] = [0, 1, 2].map((k) => 3 * t[3 * q + k]!) as [number, number, number], ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[d]! - p[a]!, vy = p[d + 1]! - p[a + 1]!, vz = p[d + 2]! - p[a + 2]!;
    const n = ux * vy - uy * vx, l = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, n), mid = [0, 1, 2].map((k) => (p[a + k]! + p[b + k]! + p[d + k]!) / 3) as [number, number, number];
    if (!l || n / l >= deep || mid[2] - low <= r.fromMm) continue;
    let all = 0, on = 0;
    const ask = (k: number, z: number): void => { all++; if (carried[k] && Math.abs(f.lowest[k]! - (z - low)) < 1) on++; };
    f.over(p, a, b, d, ask);
    // Smaller than a cell.
    if (!all) ask(Math.round((mid[1] - f.y0) / r.cellMm) * f.nx + Math.round((mid[0] - f.x0) / r.cellMm), mid[2]);
    if (on >= r.leastHeld * all) held.push(q);
    leftMm2 += (l / 2) * (1 - on / all);
  }
  return { held, leftMm2 };
}
function fanAlong(part: Mesh, hidden: ArrayLike<number>, wish: FanWish, deg: number, r: FanRules, red?: (q: number) => boolean): Fan | null {
  const cos = Math.cos((deg * Math.PI) / 180), sin = Math.sin((deg * Math.PI) / 180), src = part.positions, p = new Float64Array(src.length);
  for (let i = 0; i < p.length; i += 3) { p[i] = cos * src[i]! + sin * src[i + 1]!; p[i + 1] = cos * src[i + 1]! - sin * src[i]!; p[i + 2] = src[i + 2]!; }
  const gap = wish.gapMm ?? r.gapMm, c = r.cellMm, f = new Field(p, part, (q) => !!hidden[q], r, gap, red), low = boundsOf([part]).lo[2]!;
  const spots = f.spots().filter((s) => s.length * c * c >= r.leastMm2);
  if (!spots.length) return null;
  const runs = spots.map((s) => runsOf(f, s, r));
  // Spots near each other share a stem where that is lighter.
  let groups = runs.map((q) => ({ q, trees: treesFor(f, q, r) }));
  const costOf = (g: { q: readonly Run[]; trees: readonly Tree[] }): number => { const ribs = g.trees.reduce((s, t) => s + t.walls.filter((w) => w.top).length, 0); return g.trees.reduce((s, t) => s + t.mm3 + r.eachMm3, 0) + 1000 * Math.max(0, g.q.length - ribs); };
  for (let again = groups.length <= 24; again;) {
    again = false;
    search: for (let a = 0; a < groups.length; a++) for (let b = a + 1; b < groups.length; b++) {
      const q = [...groups[a]!.q, ...groups[b]!.q], wide = Math.max(...q.map((e) => e.to)) - Math.min(...q.map((e) => e.from)), deep = Math.max(...q.map((e) => e.y)) - Math.min(...q.map((e) => e.y));
      if (Math.max(wide, deep) > 2 * r.reachMm) continue;
      const one = bestTree(f, q, r);
      if (one && one.mm3 + r.eachMm3 < costOf(groups[a]!) + costOf(groups[b]!)) { groups = [...groups.filter((_, k) => k !== a && k !== b), { q, trees: [one] }]; again = true; break search; }
    }
  }
  const trees = groups.flatMap((g) => g.trees), solid = new Solid(), ribs = trees.flatMap((t) => t.walls.filter((w) => w.top));
  if (!trees.length) return null;
  let tabs = 0;
  const points: [number, number, number][] = [], each = Math.ceil(wish.points / trees.length);
  for (const t of trees) {
    const tall = Math.max(...t.walls.flatMap((w) => w.high));
    for (const w of t.walls) solid.wall(w, c);
    // A foot where a wall stands on the plate.
    for (const w of t.walls) for (let a = 0; a < w.low.length;) {
      let b = a;
      const down = (k: number): boolean => w.low[k]! < 1e-6 && w.high[k]! >= r.foot.highMm;
      if (!down(a)) { a++; continue; }
      while (b + 1 < w.low.length && down(b + 1)) b++;
      // Wider under a tall one, as far as there is room.
      let over = Math.max(r.foot.overMm, tall * r.foot.share), from = 0, to = 0, h = 0, free = false;
      for (; over > 0.2 && !free; over -= 0.5) {
        from = w.from + a * c - over; to = w.from + b * c + over; h = w.thick / 2 + over; free = true;
        for (let v = from; v <= to; v += 0.5) for (let u = -h; u <= h; u += 0.5) free &&= f.room(w.turned ? w.at + u : v, w.turned ? v : w.at + u) >= r.foot.highMm;
      }
      if (free) { if (w.turned) solid.box(w.at - h, from, 0, w.at + h, to, r.foot.highMm); else solid.box(from, w.at - h, 0, to, w.at + h, r.foot.highMm); }
      a = b + 1;
    }
    // The tab, on the nearer side where a hand gets to it.
    const T = r.tab, sides = [false, true].flatMap((turned) => [1, -1].flatMap((s) => {
      const from = turned ? t.y : t.x, end = (turned ? (s > 0 ? f.y0 + f.ny * c : f.y0) : s > 0 ? f.x0 + f.nx * c : f.x0) + s * T.offMm, room = (v: number, d: number): number => (turned ? f.room(t.x + d, v) : f.room(v, t.y + d));
      let last = from;
      for (let v = from; s > 0 ? v <= end : v >= end; v += s * c) {
        if ([-1, 0, 1].some((d) => room(v, (d * T.barMm) / 2) < T.barHighMm)) return [];
        if ([-3, -1.5, 0, 1.5, 3].some((d) => room(v, d) < T.highMm + 15)) last = v;
      }
      return [{ s, turned, last, far: Math.abs(last - from) }];
    })).filter((o) => o.far <= T.farMm).sort((a, b) => a.far + (a.turned ? T.asideMm : 0) - b.far - (b.turned ? T.asideMm : 0));
    if (sides[0] && sides[0].far > T.nearMm) {
      const { s, last, turned } = sides[0], start = turned ? t.y : t.x, from = last + s * T.offMm, to = from + s * T.longMm;
      const bar = (a: number, b: number, wide: number, high: number): void => { const at = turned ? t.x : t.y, l = Math.min(a, b), h = Math.max(a, b); if (turned) solid.box(at - wide / 2, l, 0, at + wide / 2, h, high); else solid.box(l, at - wide / 2, 0, h, at + wide / 2, high); };
      bar(start, to, T.barMm, T.barHighMm);
      bar(from, to, T.thickMm, T.highMm);
      tabs++;
    }
    if (each > 0) {
      // All on one rib, where the face above is flat.
      const mine = t.walls.filter((w) => w.top), can = mine.map((w) => w.high.flatMap((h, k) => { const x = w.from + k * c, n = Math.ceil(r.point.longMm / 2 / c), near = w.high.slice(Math.max(0, k - n), k + n + 1); return k >= n && k + n < w.high.length && f.hangsAt(x, w.at) && Math.max(...near) - Math.min(...near) <= r.point.slope ? [{ x, z: h, y: w.at }] : []; }));
      const row = can.sort((a, b) => b.length - a.length)[0] ?? [];
      const n = Math.min(each, Math.max(1, Math.floor(((row.at(-1)?.x ?? 0) - (row[0]?.x ?? 0)) / r.point.apartMm) + 1));
      if (row.length) for (let k = 0; k < n; k++) {
        const q = row[Math.round(((k + 0.5) / n) * (row.length - 1))]!, h = r.point.longMm / 2, up = q.z + gap;
        solid.box(q.x - h, q.y - r.ribMm / 2, q.z - 0.3, q.x + h, q.y + r.ribMm / 2, up);
        points.push([q.x, q.y, up]);
      }
    }
  }
  let hang = 0, held = 0;
  const near = r.everyMm / 2 + 0.8, carried = new Uint8Array(f.nx * f.ny), byX = ribs.map((w) => ({ y: w.at, from: w.from, high: w.high }));
  for (const spot of spots) for (const k of spot) {
    const x = f.x0 + (k % f.nx) * c, y = f.y0 + Math.floor(k / f.nx) * c;
    hang++;
    if (byX.some((w) => { if (Math.abs(w.y - y) > near) return false; const i = Math.round((x - w.from) / c), at = Math.min(w.high.length - 1, Math.max(0, i)); return Math.abs(i - at) * c < near && f.lowest[k]! - w.high[at]! < 2.5; })) { held++; carried[k] = 1; }
  }
  const over = reached(f, p, part.indices, hidden, carried, low, r);
  const back = Float64Array.from(solid.positions);
  for (let i = 0; i < back.length; i += 3) { const x = back[i]!, y = back[i + 1]!; back[i] = cos * x - sin * y; back[i + 1] = sin * x + cos * y; back[i + 2] = back[i + 2]! + low; }
  return {
    mesh: { positions: back, indices: Uint32Array.from(solid.indices) }, mm3: solid.mm3, stems: trees.length, tabs, footMm2: solid.footMm2, touchMm2: points.length * r.point.longMm * r.ribMm, highMm: Math.max(...trees.flatMap((t) => t.walls.flatMap((w) => w.high))), pullDeg: deg, hangMm2: hang * c * c, heldMm2: held * c * c, ...over,
    points: points.map(([x, y, z]) => [cos * x - sin * y, sin * x + cos * y, z + low]),
  };
}
