/**
 * Does a part stand by itself while it prints (CX-51)? Read from the finished shape as it lies on the plate: up is z, its lowest point
 * lies on the plate. An estimate with stated assumptions, not a proof: no value here has been printed. It changes nothing.
 *
 * The part is built up in thought, layer by layer (`growthOf`), in columns `cellMm` wide. Each layer has regions, the pieces of material that
 * hang together in it, and each region stands on those it touches in the layer below. So two legs are two things until the layer that
 * joins them, and a thing that starts in the air is held by nothing until it is joined.
 *
 * Then what is there so far is judged at every height (`judge`), in three ways:
 *
 * - Pushed over. Three things turn it over the edge of its foot: the nozzle pushing at the top (`pushN`, and up to `knockN` more
 *   where it has hung over by more than `curlDeg` for `curlMm` of height, since such edges curl up and the nozzle runs into them),
 *   the plate moving under it
 *   (`shakeMmS2`), and its own weight where that lies beyond the foot. The grip of the plate holds against them (`gripMPa` at the far
 *   side of the foot, less toward the edge it turns over), and its weight where that lies inside. `safety` is what holds over what
 *   turns: under 1 it falls, under `sure` it is wobbly.
 * - Bent aside. A thin tall thing gives way under the nozzle. Each region bends by its own thinnest side, on top of what is below it.
 *   Over `bendMm` it is wobbly, over twice that it counts as falling: the next line no longer lands on it.
 * - Out of balance. Where its weight lies beyond its foot, or nearer to the edge than `margin` of the way across, it is the grip that
 *   holds it, so it is only called standing when `safety` is `alone` there or more.
 *
 * What is left out: support that the slicer adds (it helps), a plate that is not clean, corners that warp, and the print settings.
 */
import { MeshError, type TriMesh, type Vec3 } from './types';

export interface StandSizes {
  /** The slicer's first layer: what lies in it is the foot, mm. */
  firstLayerMm: number;
  /** Columns are at least this wide, and at most `cells` across the longest side, mm. */
  cellMm: number;
  cells: number;
  /** Steep enough to curl up: leaning more than this from upright, degrees; how much of that in one step counts, mm2; and over how much height it has curled up in full, mm. */
  curlDeg: number;
  curlMm2: number;
  curlMm: number;
  /** The nozzle pushes sideways this hard all the time, and this much more where a layer has curled up, N. */
  pushN: number;
  knockN: number;
  /** How hard the plate is moved to and fro, mm/s2: 0 for a printer whose plate only goes down. */
  shakeMmS2: number;
  /** How well the first layer holds on the plate, N/mm2. */
  gripMPa: number;
  /** How stiff the filament is, N/mm2, how heavy, and how full a part is printed. */
  stiffMPa: number;
  gramsPerCm3: number;
  filled: number;
  /** Below this safety it is wobbly; below 1 it falls. */
  sure: number;
  /** Its weight has to lie this far inside the edge of its foot, as a share of the way across; if not, it stands only with a safety of `alone`. */
  margin: number;
  alone: number;
  /** Bending aside by more than this is wobbly, by twice this it falls, mm. */
  bendMm: number;
  /** Things thinner than this in a layer are not judged by how they bend, such as the first tip of a peg that rests on support, mm2. Missing: all are. */
  tipMm2?: number;
  /** What touches the plate by itself and ends, or is one with something else that does, below this height is not judged on its own, mm. Missing: it is. */
  crumbMm?: number;
}

export type StandVerdict = 'stands' | 'wobbly' | 'falls';
export interface Standing {
  verdict: StandVerdict;
  /** Why it does not stand: too little foot for its height, its weight beyond the foot, or thin and tall. */
  why: 'push' | 'weight' | 'bend' | null;
  /** From this height on it is as unsafe as the verdict says, mm; and from this one on it does not stand any more. Null when it stands. */
  atMm: number | null;
  fromMm: number | null;
  /** Which way it goes over then, across the plate; null when it stands or bends. */
  toward: [number, number] | null;
  /** Its weight lies well inside its foot at every height, so it does not lean on the grip of the plate alone. */
  balanced: boolean;
  /** The least of what holds it over what turns it, at any height. */
  safety: number;
  /** The most it bends aside, mm. */
  bendMm: number;
  /** How far inside the edge of its foot its weight lies when it is finished, mm: less than 0 is beyond it. */
  insideMm: number;
  foot: { areaMm2: number; /** Across its narrowest side: of the piece that goes over, when it stands on several, or else of everything that touches the plate. */ widthMm: number };
  heightMm: number;
  /** By `filled` and `gramsPerCm3`. */
  grams: number;
  /** Pieces that begin in the air and are held by nothing until they are joined to the rest. */
  hanging: number;
}

/** A piece of material that hangs together in one layer. */
export interface Region {
  layer: number;
  areaMm2: number;
  x: number;
  y: number;
  /** How stiff its section is across its thinnest side, mm4. */
  least: number;
  /** What hangs over in it, and is new in this layer, mm2. */
  hangMm2: number;
  /** The regions of the layer below that it stands on. */
  from: number[];
  /** What of it lies on the plate. */
  foot: Foot | null;
}
/** What lies on the plate: its area, the sums of x, y, xx, xy, yy over it, and how far it reaches each way (`WAYS`). */
export interface Foot { area: number; x: number; y: number; xx: number; xy: number; yy: number; reach: Float64Array }
export interface Growth {
  heightMm: number;
  stepMm: number;
  cellMm: number;
  layers: number;
  regions: Region[];
  /** First region of each layer, and the end. */
  first: Int32Array;
  /** The columns: how many across and deep, and the middle of the first one. */
  grid: { wide: number; deep: number; x: number; y: number };
  /** Rows of each layer as row, first and last column, region: four numbers each. */
  runs: Int32Array[];
  /** The lowest underside of the part in each column, mm; Infinity where there is none. */
  under: Float32Array;
}

/** Ways to fall that are tried, evenly all round. */
export const WAYS = 72;
const COS = Float64Array.from({ length: WAYS }, (_, i) => Math.cos((2 * Math.PI * i) / WAYS)), SIN = Float64Array.from({ length: WAYS }, (_, i) => Math.sin((2 * Math.PI * i) / WAYS));
/** The foot is looked at more closely than the rest: in this many cells across. */
const FOOT_CELLS = 240;
const FOOT_LEAST_MM = 0.05;
/** Layers are looked at this far apart at least, mm, and at most so many. */
const STEP_MM = 0.4;
const STEPS = 400;
/** Pieces in the air smaller than this are specks, such as the teeth of a cut edge, and are not counted, mm3. */
const HANG_MM3 = 2;
const G = 9.81;

export const footOf = (): Foot => ({ area: 0, x: 0, y: 0, xx: 0, xy: 0, yy: 0, reach: new Float64Array(WAYS).fill(-Infinity) });
/** Adds a small square of the plate to a foot. */
export function stepOn(f: Foot, x: number, y: number, size: number, area = size * size): void {
  f.area += area;
  f.x += area * x;
  f.y += area * y;
  f.xx += area * x * x;
  f.xy += area * x * y;
  f.yy += area * y * y;
  for (let i = 0; i < WAYS; i++) {
    const far = COS[i]! * x + SIN[i]! * y + (size / 2) * (Math.abs(COS[i]!) + Math.abs(SIN[i]!));
    if (far > f.reach[i]!) f.reach[i] = far;
  }
}
function addFoot(to: Foot, f: Foot): void {
  to.area += f.area;
  to.x += f.x;
  to.y += f.y;
  to.xx += f.xx;
  to.xy += f.xy;
  to.yy += f.yy;
  for (let i = 0; i < WAYS; i++) if (f.reach[i]! > to.reach[i]!) to.reach[i] = f.reach[i]!;
}

/** The part layer by layer: what hangs together in each, on what it stands, and what touches the plate. `foot`: false leaves that last one out, which takes a while. */
export function growthOf(mesh: TriMesh, { firstLayerMm, cellMm, cells, curlDeg }: Pick<StandSizes, 'firstLayerMm' | 'cellMm' | 'cells' | 'curlDeg'>, foot = true): Growth {
  const { positions: p, indices: x } = mesh, tris = x.length / 3;
  if (!tris) throw new MeshError('bad-file', 'This part is empty.');
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < x.length; i++) for (let k = 0; k < 3; k++) {
    const v = p[3 * x[i]! + k]!;
    if (v < lo[k]!) lo[k] = v;
    if (v > hi[k]!) hi[k] = v;
  }
  const height = hi[2]! - lo[2]!, base = lo[2]!, cell = Math.max(cellMm, Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!) / cells), step = Math.max(Math.min(STEP_MM, height / 4), height / STEPS);
  const layers = Math.max(1, Math.round(height / step)), wide = Math.ceil((hi[0]! - lo[0]!) / cell) + 1, deep = Math.ceil((hi[1]! - lo[1]!) / cell) + 1;
  // Middles of the columns, a hair off so that no edge of a technical part runs through them.
  const ox = lo[0]! + 0.5037 * cell, oy = lo[1]! + 0.4981 * cell, steep = Math.sin((curlDeg * Math.PI) / 180);

  /* What each column goes through: for every surface it meets, how high, and whether it goes in (hanging over or not) or out. */
  const last = new Int32Array(wide * deep).fill(-1);
  let room = Math.max(4096, 4 * wide * deep), hits = 0, next = new Int32Array(room), at = new Float32Array(room), kind = new Int8Array(room);
  for (let t = 0; t < tris; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, A = p[a]!, B = p[a + 1]!, C = p[b]!, D = p[b + 1]!, E = p[c]!, F = p[c + 1]!, det = (C - A) * (F - B) - (E - A) * (D - B);
    if (!det) continue;
    const x0 = Math.ceil((Math.min(A, C, E) - ox) / cell), x1 = Math.floor((Math.max(A, C, E) - ox) / cell), y0 = Math.ceil((Math.min(B, D, F) - oy) / cell), y1 = Math.floor((Math.max(B, D, F) - oy) / cell);
    if (x0 > x1 || y0 > y1) continue;
    const u = p[a + 2]!, v = p[b + 2]! - u, w = p[c + 2]! - u, nx = (D - B) * w - v * (F - B), ny = v * (E - A) - (C - A) * w, down = -det / Math.hypot(nx, ny, det);
    const k = down <= 0 ? -1 : down > steep ? 2 : 1;
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
      const X = ox + gx * cell - A, Y = oy + gy * cell - B, s = (X * (F - B) - Y * (E - A)) / det, q = (Y * (C - A) - X * (D - B)) / det;
      if (s < 0 || q < 0 || s + q > 1) continue;
      if (hits === room) {
        room *= 2;
        const more = <T extends Int32Array | Float32Array | Int8Array>(old: T): T => { const m = new (old.constructor as new (n: number) => T)(room); m.set(old); return m; };
        [next, at, kind] = [more(next), more(at), more(kind)];
      }
      const c2 = gy * wide + gx;
      next[hits] = last[c2]!;
      last[c2] = hits;
      at[hits] = u + s * v + q * w - base;
      kind[hits++] = k;
    }
  }
  /* So the material in each column: from, to, and whether its underside hangs over. */
  const start = new Int32Array(wide * deep + 1), from: number[] = [], to: number[] = [], over: number[] = [], list: number[] = [], under = new Float32Array(wide * deep).fill(Infinity);
  for (let c = 0; c < last.length; c++) {
    list.length = 0;
    for (let i = last[c]!; i >= 0; i = next[i]!) list.push(i);
    list.sort((i, j) => at[i]! - at[j]! || kind[j]! - kind[i]!);
    let solid = 0, open = -1;
    for (const i of list) {
      if (kind[i]! > 0) {
        if (solid++ === 0) open = i;
      } else if (--solid === 0 && at[i]! > at[open]!) {
        if (at[open]! < under[c]!) under[c] = at[open]!;
        from.push(at[open]!);
        to.push(at[i]!);
        over.push(kind[open]! === 2 && at[open]! > firstLayerMm ? 1 : 0);
      } else if (solid < 0) solid = 0;
    }
    start[c + 1] = from.length;
  }

  /* The layers, from the plate up. */
  const regions: Region[] = [], first = new Int32Array(layers + 1), runs: Int32Array[] = [], now = start.slice(0, wide * deep);
  let below = new Int32Array(wide * deep).fill(-1), here = new Int32Array(wide * deep).fill(-1);
  for (let k = 0; k < layers; k++) {
    const z = (k + 0.5) * step, before = z - step, rows: number[] = [], parent: number[] = [];
    const root = (i: number): number => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
      return i;
    };
    here.fill(-1);
    let above = 0; // runs of the row before begin here
    for (let y = 0; y < deep; y++) {
      const mine = rows.length;
      for (let gx = 0, c = y * wide; gx < wide; gx++, c++) {
        let i = now[c]!;
        const end = start[c + 1]!;
        while (i < end && to[i]! < z) i++;
        now[c] = i;
        if (i === end || from[i]! > z) continue;
        const goes = gx > 0 && here[c - 1]! >= 0;
        if (goes) rows[rows.length - 2] = gx;
        else {
          rows.push(y, gx, gx, parent.length);
          parent.push(parent.length);
        }
        here[c] = parent.length - 1;
      }
      // Those that touch a run of the row before belong together.
      for (let i = above, j = mine; i < mine && j < rows.length;) {
        if (rows[i + 1]! <= rows[j + 2]! && rows[j + 1]! <= rows[i + 2]!) {
          const a = root(rows[i + 3]!), b = root(rows[j + 3]!);
          if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
        }
        if (rows[i + 2]! < rows[j + 2]!) i += 4;
        else j += 4;
      }
      above = mine;
    }
    // Numbers for the regions, and what each is made of.
    first[k] = regions.length;
    const number = new Map<number, number>(), sums: number[][] = [];
    for (let i = 0; i < rows.length; i += 4) {
      const r = root(rows[i + 3]!);
      let id = number.get(r);
      if (id === undefined) {
        number.set(r, (id = regions.length));
        regions.push({ layer: k, areaMm2: 0, x: 0, y: 0, least: 0, hangMm2: 0, from: [], foot: null });
        sums.push([0, 0, 0, 0, 0, 0]);
      }
      rows[i + 3] = id;
      const R = regions[id]!, s = sums[id - first[k]!]!, Y = oy + rows[i]! * cell;
      for (let gx = rows[i + 1]!, c = rows[i]! * wide + gx; gx <= rows[i + 2]!; gx++, c++) {
        const X = ox + gx * cell, b = below[c]!, one = now[c]!;
        s[0]!++;
        s[1]! += X;
        s[2]! += Y;
        s[3]! += X * X;
        s[4]! += X * Y;
        s[5]! += Y * Y;
        if (from[one]! <= before) {
          if (b >= 0 && !R.from.includes(b)) R.from.push(b);
        } else if (over[one]) R.hangMm2 += cell * cell;
        here[c] = id;
      }
    }
    sums.forEach(([n, sx, sy, xx, xy, yy], i) => {
      const R = regions[first[k]! + i]!, a = cell * cell, cx = sx! / n!, cy = sy! / n!, own = (n! * a * a) / 12;
      const Ixx = (xx! - n! * cx * cx) * a + own, Iyy = (yy! - n! * cy * cy) * a + own, Ixy = (xy! - n! * cx * cy) * a;
      Object.assign(R, { areaMm2: n! * a, x: cx, y: cy, least: Math.max(own / n!, (Ixx + Iyy) / 2 - Math.hypot((Ixx - Iyy) / 2, Ixy)) });
    });
    runs.push(Int32Array.from(rows));
    if (!k && foot) feet(mesh, base + firstLayerMm / 2, Math.min(cell, step), regions, (X, Y) => {
      // The region over a spot of the foot: right there, or beside it.
      const gx = Math.round((X - ox) / cell), gy = Math.round((Y - oy) / cell);
      for (let r = 0; r <= 2; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || gx + dx < 0 || gx + dx >= wide || gy + dy < 0 || gy + dy >= deep) continue;
        const id = here[(gy + dy) * wide + gx + dx]!;
        if (id >= 0) return id;
      }
      return -1;
    });
    [below, here] = [here, below];
  }
  first[layers] = regions.length;
  return { heightMm: height, stepMm: height / layers, cellMm: cell, layers, regions, first, grid: { wide, deep, x: ox, y: oy }, runs, under };
}

/** What lies on the plate: the part cut at height `z`, in small squares, each given to the region above it. */
function feet({ positions: p, indices: x }: TriMesh, z: number, most: number, regions: Region[], over: (x: number, y: number) => number): void {
  const lines: number[] = [];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let t = 0; t < x.length; t += 3) {
    const h = [0, 1, 2].map((k) => p[3 * x[t + k]! + 2]! - z);
    if ((h[0]! < 0) === (h[1]! < 0) && (h[1]! < 0) === (h[2]! < 0)) continue;
    // In at the side that goes down, out at the one that goes up: material on the left.
    const ends = [0, 0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const a = h[k]!, b = h[(k + 1) % 3]!;
      if ((a < 0) === (b < 0)) continue;
      const i = 3 * x[t + k]!, j = 3 * x[t + ((k + 1) % 3)]!, f = a / (a - b), at = a < 0 ? 2 : 0;
      ends[at] = p[i]! + f * (p[j]! - p[i]!);
      ends[at + 1] = p[i + 1]! + f * (p[j + 1]! - p[i + 1]!);
    }
    lines.push(...ends);
    x0 = Math.min(x0, ends[0]!, ends[2]!);
    x1 = Math.max(x1, ends[0]!, ends[2]!);
    y0 = Math.min(y0, ends[1]!, ends[3]!);
    y1 = Math.max(y1, ends[1]!, ends[3]!);
  }
  if (!lines.length) return;
  const size = Math.max(FOOT_LEAST_MM, Math.min(most, Math.max(x1 - x0, y1 - y0) / FOOT_CELLS)), rows = Math.ceil((y1 - y0) / size) + 1, ox = x0 + size / 2, oy = y0 + 0.4981 * size;
  const cross: { x: number; up: number }[][] = Array.from({ length: rows }, () => []);
  for (let i = 0; i < lines.length; i += 4) {
    const [ax, ay, bx, by] = [lines[i]!, lines[i + 1]!, lines[i + 2]!, lines[i + 3]!];
    for (let r = Math.max(0, Math.ceil((Math.min(ay, by) - oy) / size)); r < rows; r++) {
      const Y = oy + r * size;
      if ((ay <= Y) === (by <= Y)) {
        if (Y > Math.max(ay, by)) break;
        continue;
      }
      cross[r]!.push({ x: ax + ((Y - ay) / (by - ay)) * (bx - ax), up: by > ay ? 1 : -1 });
    }
  }
  cross.forEach((list, r) => {
    list.sort((a, b) => a.x - b.x);
    const Y = oy + r * size;
    let turns = 0;
    list.forEach(({ x: X, up }, i) => {
      turns += up;
      const end = list[i + 1];
      if (!turns || !end) return;
      for (let c = Math.ceil((X - ox) / size); ox + c * size < end.x; c++) {
        const at = ox + c * size, id = over(at, Y);
        if (id >= 0) stepOn((regions[id]!.foot ??= footOf()), at, Y, size);
      }
    });
  });
}

/** Which region of the part is at a height, there or at most `within` columns beside it: -1 when none is. */
export function regionAt(g: Growth, x: number, y: number, z: number, within = 2): number {
  const k = Math.floor(z / g.stepMm), rows = g.runs[k];
  if (!rows) return -1;
  const gx = (x - g.grid.x) / g.cellMm, gy = (y - g.grid.y) / g.cellMm;
  let best = -1, far = within + 0.5;
  for (let i = 0; i < rows.length; i += 4) {
    const dy = Math.abs(rows[i]! - gy);
    if (dy > far) continue;
    const d = Math.max(dy, rows[i + 1]! - gx, gx - rows[i + 2]!);
    if (d < far) {
      far = d;
      best = rows[i + 3]!;
    }
  }
  return best;
}

/** Something that stands beside the part and holds it from one region on: a prop, built by itself up to there. */
export interface Held {
  region: number;
  foot: Foot;
  grams: number;
  /** Its middle, across the plate and how high, mm. */
  middle: Vec3;
  /** Where its neck holds the part, mm, and how much the neck carries before it breaks, N. */
  at: Vec3;
  neckN: number;
  /** How it bends: the sums of dz, z dz and zz dz over E I, from the plate up to where it holds. */
  gives: readonly [number, number, number];
}

/** What the grip of the plate holds when a foot turns over its edge that way (one of `WAYS`), N mm. */
export function gripOf(f: Foot, d: number, gripMPa: number): number {
  const c = COS[d]!, n = SIN[d]!, edge = f.reach[d]!, deep = edge + f.reach[(d + WAYS / 2) % WAYS]!;
  return (gripMPa * (edge * edge * f.area - 2 * edge * (c * f.x + n * f.y) + c * c * f.xx + 2 * c * n * f.xy + n * n * f.yy)) / deep;
}
const gripsOf = (f: Foot, gripMPa: number): Float64Array => Float64Array.from(COS, (_, d) => gripOf(f, d, gripMPa));
const NONE = new Float64Array(0);
/** A foot across its narrowest side. */
const across = (f: Foot): number => f.reach.reduce((least, v, d) => Math.min(least, v + f.reach[(d + WAYS / 2) % WAYS]!), Infinity);
/** A foot with a brim round it, taken as a ring round everything the foot spans. */
function brimmed(f: Foot, wide: number): Foot {
  const out: Foot = { ...f, reach: f.reach.map((v) => v + wide) }, turn = (2 * Math.PI) / WAYS, sin = Math.sin(turn);
  // The corners between the lines that touch the foot from each way.
  const corner = (i: number): [number, number] => {
    const j = (i + 1) % WAYS, a = f.reach[i]!, b = f.reach[j]!;
    return [(a * SIN[j]! - b * SIN[i]!) / sin, (b * COS[i]! - a * COS[j]!) / sin];
  };
  const more = (x: number, y: number, area: number): void => {
    out.area += area;
    out.x += area * x;
    out.y += area * y;
    out.xx += area * x * x;
    out.xy += area * x * y;
    out.yy += area * y * y;
  };
  for (let i = 0; i < WAYS; i++) {
    const p = corner((i + WAYS - 1) % WAYS), q = corner(i), half = turn / 2, c = Math.cos(turn * i + half), n = Math.sin(turn * i + half);
    more((p[0] + q[0]) / 2 + (COS[i]! * wide) / 2, (p[1] + q[1]) / 2 + (SIN[i]! * wide) / 2, Math.hypot(q[0] - p[0], q[1] - p[1]) * wide);
    more(q[0] + (c * 2 * wide) / 3, q[1] + (n * 2 * wide) / 3, wide * wide * half);
  }
  return out;
}

/** `foot`: its own. `all`: with what holds it. `grips`: what each of them holds each way, until they change. */
interface Body { parent: number; grams: number; x: number; y: number; z: number; foot: Foot | null; all: Foot | null; held: Held[]; grips: [Float64Array, Float64Array] | null; /** What was found of it while it was no more than a crumb. */ early?: (() => void)[] }

/**
 * Whether a part stands at every height while it grows: as it is, with a brim that holds as if it were `brimMm` wide, or with something that
 * holds it. `enough`: when it stops standing below this height, mm, it does not matter how badly, and the rest is not looked at.
 */
export function judge(g: Growth, s: StandSizes, held: readonly Held[] = [], brimMm = 0, enough = 0): Standing {
  const { regions, first, layers, stepMm: step } = g, bodies: Body[] = [], bodyOf = new Int32Array(regions.length), gives = new Float64Array(3 * regions.length).fill(Infinity), curled = new Float32Array(regions.length);
  const density = (s.gramsPerCm3 / 1000) * s.filled, shake = s.shakeMmS2 / 1e6; // g per mm3, N per gram
  let safety = Infinity, bend = 0, hanging = 0, balanced = true, grew = false;
  const root = (i: number): number => {
    while (bodies[i]!.parent !== i) i = bodies[i]!.parent = bodies[bodies[i]!.parent]!.parent;
    return i;
  };
  const both = (a: Foot | null, b: Foot | null): Foot | null => {
    if (!a || !b) return a ?? b;
    addFoot(a, b);
    return a;
  };
  const copy = (f: Foot): Foot => ({ ...f, reach: f.reach.slice() });
  const join = (a: number, b: number): number => {
    const i = root(a), j = root(b);
    if (i === j) return i;
    const A = bodies[i]!, B = bodies[j]!;
    for (const b of [A, B]) if (!b.all && b.grams > HANG_MM3 * density) hanging++;
    // Two that stand on the plate are one now: what each would have done by itself no longer counts.
    A.early = A.all && B.all ? [] : [...A.early ?? [], ...B.early ?? []];
    B.parent = i;
    A.grams += B.grams;
    A.x += B.x;
    A.y += B.y;
    A.z += B.z;
    A.foot = both(A.foot, B.foot);
    A.all = both(A.all, B.all);
    A.held.push(...B.held);
    A.grips = null;
    return i;
  };
  const holds = new Map<number, Held[]>();
  for (const h of held) holds.set(h.region, [...(holds.get(h.region) ?? []), h]);
  const bad: Record<'falls' | 'wobbly', { at: number; why: 'push' | 'weight' | 'bend'; toward: [number, number] | null; wide: number } | null> = { falls: null, wobbly: null };
  const note = (level: 'falls' | 'wobbly', at: number, why: 'push' | 'weight' | 'bend', way = -1, foot: Foot | null = null): void => { bad[level] ??= { at, why, toward: way < 0 ? null : [COS[way]!, SIN[way]!], wide: foot ? across(foot) : 0 }; };
  for (let k = 0; k < layers; k++) {
    const z0 = k * step, z = z0 + step, active = new Map<number, number>();
    for (let r = first[k]!; r < first[k + 1]!; r++) {
      const R = regions[r]!, mine = [0, 0, 0];
      let body = -1;
      for (const f of R.from) {
        body = body < 0 ? root(bodyOf[f]!) : join(body, bodyOf[f]!);
        for (let n = 0; n < 3; n++) mine[n]! += 1 / gives[3 * f + n]!;
      }
      if (body < 0) {
        body = bodies.length;
        bodies.push({ parent: body, grams: 0, x: 0, y: 0, z: 0, foot: null, all: null, held: [], grips: null });
      }
      if (R.foot) {
        const b = bodies[body]!, foot = brimMm > 0 ? brimmed(R.foot, brimMm) : copy(R.foot);
        b.foot = both(b.foot, foot);
        b.all = both(b.all, copy(foot));
        b.grips = null;
      }
      for (const h of holds.get(r) ?? []) {
        bodies.push({ parent: bodies.length, grams: h.grams, x: h.grams * h.middle[0], y: h.grams * h.middle[1], z: h.grams * h.middle[2], foot: null, all: copy(h.foot), held: [h], grips: null });
        body = join(body, bodies.length - 1);
        for (let n = 0; n < 3; n++) mine[n]! += 1 / h.gives[n]!;
      }
      const soft = 1 / (s.stiffMPa * R.least), add = [z - z0, (z * z - z0 * z0) / 2, (z ** 3 - z0 ** 3) / 3];
      for (let n = 0; n < 3; n++) gives[3 * r + n] = (R.foot ? 0 : 1 / mine[n]!) + soft * add[n]!;
      const b = bodies[body]!, w = R.areaMm2 * step * density;
      b.grams += w;
      b.x += w * R.x;
      b.y += w * R.y;
      b.z += w * (z0 + step / 2);
      bodyOf[r] = body;
      if (R.hangMm2 >= s.curlMm2) curled[r] = Math.min(s.curlMm, step + R.from.reduce((most, f) => Math.max(most, curled[f]!), 0));
      const force = s.pushN + (s.knockN * curled[r]!) / s.curlMm;
      active.set(body, Math.max(active.get(body) ?? 0, force));
      const gone = force * (z * z * gives[3 * r]! - 2 * z * gives[3 * r + 1]! + gives[3 * r + 2]!);
      if (Number.isFinite(gone) && R.areaMm2 >= (s.tipMm2 ?? 0)) {
        bend = Math.max(bend, gone);
        if (gone > 2 * s.bendMm) note('falls', z, 'bend');
        if (gone > s.bendMm) note('wobbly', z, 'bend');
      }
    }
    // Bodies that were joined in this layer are judged once, with the hardest push.
    const once = new Map<number, number>();
    for (const [b, force] of active) once.set(root(b), Math.max(once.get(root(b)) ?? 0, force));
    for (const [i, force] of once) {
      const { grams, x, y, z: h, foot, all, held: hold } = bodies[i]!;
      if (!foot || !all) continue;
      const [gripAll, gripOwn] = (bodies[i]!.grips ??= [gripsOf(all, s.gripMPa), hold.length ? gripsOf(foot, s.gripMPa) : NONE]);
      const cx = x / grams, cy = y / grams, weight = (grams / 1000) * G, turn = force * z + shake * h;
      const edges: (() => void)[] = [];
      let least = Infinity, way = 0, out = false;
      for (let d = 0; d < WAYS; d++) {
        const c = COS[d]!, n = SIN[d]!, over = c * cx + n * cy, edge = all.reach[d]!, deep = edge + all.reach[(d + WAYS / 2) % WAYS]!, inside = edge - over;
        let got = (gripAll[d]! + weight * Math.max(0, inside)) / (turn + weight * Math.max(0, -inside));
        if (hold.length) {
          // The necks carry only so much: turning over the edge of its own foot, held by that and by them.
          const own = foot.reach[d]!, necks = hold.reduce((sum, q) => sum + q.neckN * Math.hypot(q.at[2], c * q.at[0] + n * q.at[1] - own), 0);
          got = Math.min(got, (gripOwn[d]! + weight * Math.max(0, own - over) + necks) / (turn + weight * Math.max(0, over - own)));
        }
        if (got < least) {
          least = got;
          way = d;
          out = weight * -inside > turn;
        }
        if (inside < s.margin * deep) edges.push(() => {
          balanced = false;
          if (got < s.alone) note(got < 1 ? 'falls' : 'wobbly', z, inside < 0 || got >= s.sure ? 'weight' : 'push', d, foot);
        });
      }
      const tell = (): void => {
        for (const e of edges) e();
        safety = Math.min(safety, least);
        if (least < 1) note('falls', z, out ? 'weight' : 'push', way, foot);
        if (least < s.sure) note('wobbly', z, out ? 'weight' : 'push', way, foot);
      }, B = bodies[i]!;
      if (z <= (s.crumbMm ?? 0) + 1e-6) (B.early ??= []).push(tell);
      else { grew = true; for (const e of B.early ?? []) e(); B.early = []; tell(); }
    }
    if (z < enough && (bad.falls || bad.wobbly)) break;
  }
  const tops = bodies.filter((b, i) => b.parent === i);
  // A crumb that ends as low as that knocks nothing over, unless nothing else stands there.
  if (!grew) for (const b of tops) for (const e of b.early ?? []) e();
  for (const b of tops) if (!b.all && b.grams > HANG_MM3 * density) hanging++;
  const verdict: StandVerdict = bad.falls ? 'falls' : bad.wobbly ? 'wobbly' : 'stands', why = verdict === 'stands' ? null : bad[verdict];
  const stood = tops.filter((b) => b.all).sort((a, b) => b.grams - a.grams), whole = stood[0], foot = footOf();
  for (const b of stood) addFoot(foot, b.all!);
  let inside = whole ? Infinity : -Infinity;
  if (whole) for (let d = 0; d < WAYS; d++) inside = Math.min(inside, whole.all!.reach[d]! - (COS[d]! * whole.x + SIN[d]! * whole.y) / whole.grams);
  return {
    verdict, why: why?.why ?? null, atMm: why?.at ?? null, fromMm: why ? Math.min(why.at, bad.wobbly?.at ?? Infinity) : null, toward: why?.toward ?? null, balanced, safety: Number.isFinite(safety) ? safety : 0, bendMm: bend, insideMm: inside,
    foot: { areaMm2: foot.area, widthMm: why?.wide || (whole ? across(foot) : 0) }, heightMm: g.heightMm, grams: tops.reduce((sum, b) => sum + b.grams, 0), hanging,
  };
}

/** Whether a part stands by itself while it prints, as it lies on the plate: see the top of this file. */
export function standing(mesh: TriMesh, sizes: StandSizes): Standing {
  return judge(growthOf(mesh, sizes), sizes);
}

/** What was found, in plain words. Never more than an estimate. */
export function standWords(s: Pick<Standing, 'verdict' | 'why' | 'atMm' | 'heightMm' | 'foot'>, len: (mm: number) => string = (mm) => `${Math.round(mm)} mm`): string {
  if (s.verdict === 'stands') return 'Should stand by itself.';
  const from = s.atMm! < 1 ? 'from the first layers on' : s.atMm! >= s.heightMm - 0.5 ? 'near its top' : `from ${len(s.atMm!)} up`, sure = s.verdict === 'falls';
  if (s.why === 'bend') return `Thin for its height: ${from} the nozzle ${sure ? 'would' : 'may'} push it aside.`;
  if (s.why === 'weight') return `It leans out: ${from} its weight lies ${sure ? 'beyond its foot, and the plate cannot hold it' : 'at the edge of its foot or beyond, so it is its grip on the plate that holds it'}.`;
  return `Small foot for its height (${s.foot.widthMm < 1 ? 'a point' : `${len(s.foot.widthMm)} across`}, ${len(s.heightMm)} high): ${from} the nozzle ${sure ? 'would' : 'may'} push it over.`;
}
