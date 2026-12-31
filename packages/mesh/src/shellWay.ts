/**
 * A dome printed tilted (CX-58), for finer layer steps on what shows. A shell that lies on its opening has its crown level with the
 * layers, and there a layer ends far from the next: the steps are widest where one looks first. Tilted, the crown leans and only a smaller, more
 * strongly curved place still faces up. On a ball nothing is won, since some place always faces up: then the answer is "not worth it", with the reason.
 *
 * Tilted, it lies on a point of its rim, so it gets a support of its own, made with it and printed with it, in place of the slicer's:
 * - thin walls (`blades`) stand under every place that a slicer would support or that starts in the air, wherever nothing but the plate is below.
 *   Each gets narrower at the top, ends one empty layer below the part, and so holds a line and not an area;
 * - small necks go into the hidden cut face, only where that is flat all round: away from holes, edges, the seam and all that is in `keepOff`.
 *   When the walls that are needed have too few of them, more walls are put under the cut face (`anchors`) until the part stands;
 * - ribs across the walls, pads under them and bars between the pads: one foot that the part cannot tip over.
 * The finished skin gets no neck at all. Only where its own lowest places have nothing below them does a wall come near it: how much is in `marks`.
 *
 * All of the support lies below the lowest underside of the part, so it can be taken away downward. NOTHING HERE HAS BEEN PRINTED.
 */
import type { CrossSection, Manifold } from 'manifold-3d';
import { prepare, read, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { goodPlace, type PropSizes } from './props';
import { growthOf, judge, type Growth, type Standing, type StandSizes } from './stand';
import { turnedTo } from './standWay';
import { connect, edges, volumes } from './topology';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

export interface ShellWaySizes {
  /** How far it is turned from lying on its opening, degrees; and how many ways round are tried. */
  tiltDeg: number;
  ways: number;
  /** Skin that lies flatter than this, from level, shows its layer steps, degrees. */
  flatDeg: number;
  /** Tilting is worth it when at least this much less skin lies that flat, as a share and in mm2, and for each mm2 of it at most `marksShare` of the finished skin rests on support. */
  leastShare: number;
  leastMm2: number;
  marksShare: number;
  /** Among ways round whose flat skin is within this many times the least, the one with fewest marks is taken. */
  nearShare: number;
  /** So many of those ways round are tried, the one with fewest marks first, until the support holds. */
  tries: number;
  /** A dome: its hidden face, seen straight on, covers at least this share of what the part covers. */
  openShare: number;
  /** And it is no higher over its opening than this many times its width, which is the side of a square as large as what it covers. */
  mostHigh: number;
  /** A surface leaning over more than this, from upright, is held; patches smaller than `patchMm2` are left. */
  holdDeg: number;
  patchMm2: number;
  /** From wall to wall under a hidden patch, and under a finished one, mm: what is between them is bridged. */
  everyMm: number;
  skinEveryMm: number;
  /** The top of a wall: how wide, and how far down it is that narrow, mm. */
  crestMm: number;
  crestHighMm: number;
  /** From neck to neck along a wall, mm; walls that are added to hold the part, at most. */
  neckEveryMm: number;
  anchors: number;
  /** Ribs: from one to the next, and how far they reach at the plate as a share of their height, between these, mm. */
  ribEveryMm: number;
  ribShare: number;
  ribMm: readonly [number, number];
  /** How thick walls and ribs are, and how wide a leg of a tall wall is, mm. */
  wallMm: number;
  legMm: number;
  /** Pads and the bars between them: how wide, mm. */
  padWideMm: number;
  barMm: number;
  /** One layer round each point of the part that stands on the plate: how far out, mm. */
  toeMm: number;
}

/** How a part looks one way up, before any support of ours. */
export interface ShellLook {
  /** What points down to the plate, in the part as it was given. */
  down: Vec3;
  /** Finished skin that lies flatter than `flatDeg` and faces up, mm2; and what the slicer would lay support under, finished and hidden, by an estimate, mm2. */
  flatMm2: number;
  skinMm2: number;
  hiddenMm2: number;
  /** From one layer's edge to the next, where the skin is flattest: a twentieth of the skin has wider ones, mm. */
  stepMm: number;
  heightMm: number;
}
export interface ShellSupport {
  /** The part as it lies, with its support, in one piece where necks join them; `source` of the support is -1. And the support alone. */
  mesh: Local;
  support: TriMesh;
  /** What it leaves: finished skin that a wall runs under, one empty layer below; hidden face the same, with the necks; and finished skin that lies on the plate itself, with one layer round it; mm2. */
  marks: { finishedMm2: number; hiddenMm2: number; plateMm2: number };
  necks: { at: Vec3; normal: Vec3 }[];
  walls: number;
  grams: number;
  /** What should be held but lies too far from a wall, mm2: 0, or the slicer's support is still wanted. */
  leftMm2: number;
  stands: Standing;
}
export interface ShellWay {
  worth: boolean;
  /** In plain words: what is won, or why it is not worth it. */
  words: string;
  /** Lying on its opening, and tilted; null when the part is no dome. */
  open: ShellLook | null;
  tilted: ShellLook | null;
  /** Null when it is not worth it. */
  made: ShellSupport | null;
}

export const RAD = Math.PI / 180, CELL = 0.4;
const COARSE = 0.8;
/** Gaps lower than this print by themselves, mm. */
const LOW_MM = 0.4;
/** Up to this area one layer higher a single column is a tip by itself, mm2. */
const TIP_NEXT_MM2 = 20;
/** Walls are made of posts this far apart, mm. */
const POST_MM = 0.5;
/** Holes in a patch shorter than this along a wall do not interrupt it, mm. */
const HOLE_MM = 3;
/** Pieces of support smaller than this are left out, mm3. */
const SPECK_MM3 = 0.5;
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export interface Faces { normal: Float32Array; area: Float32Array }
export function facesOf({ positions: p, indices: x }: TriMesh): Faces {
  const n = x.length / 3, normal = new Float32Array(3 * n), area = new Float32Array(n);
  for (let t = 0; t < n; t++) {
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], m = cross([p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!]), l = Math.hypot(...m);
    area[t] = l / 2;
    for (let k = 0; k < 3; k++) normal[3 * t + k] = m[k]! / (l || 1);
  }
  return { normal, area };
}
export const normalOf = (f: Faces, t: number): Vec3 => [f.normal[3 * t]!, f.normal[3 * t + 1]!, f.normal[3 * t + 2]!];

/** The lowest underside over each spot of the plate, and the triangle it lies on. */
export class Under {
  readonly low: Float32Array;
  readonly tri: Int32Array;
  readonly wide: number;
  readonly deep: number;
  private readonly x0: number;
  private readonly y0: number;
  constructor({ positions: p, indices: x }: TriMesh, faces: Faces, readonly cell: number) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]!); x1 = Math.max(x1, p[i]!); y0 = Math.min(y0, p[i + 1]!); y1 = Math.max(y1, p[i + 1]!); }
    // Middles of the cells, a hair off so that no edge of a technical part runs through them.
    this.x0 = x0 + 0.5037 * cell;
    this.y0 = y0 + 0.4981 * cell;
    this.wide = Math.ceil((x1 - x0) / cell) + 1;
    this.deep = Math.ceil((y1 - y0) / cell) + 1;
    this.low = new Float32Array(this.wide * this.deep).fill(Infinity);
    this.tri = new Int32Array(this.low.length).fill(-1);
    for (let t = 0; t < x.length / 3; t++) {
      if (faces.normal[3 * t + 2]! >= 0) continue;
      const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], A = p[a]!, B = p[a + 1]!, C = p[b]! - A, D = p[b + 1]! - B, E = p[c]! - A, F = p[c + 1]! - B, det = C * F - E * D;
      if (!det) continue;
      const gx0 = Math.ceil((A + Math.min(0, C, E) - this.x0) / cell), gx1 = Math.floor((A + Math.max(0, C, E) - this.x0) / cell), gy0 = Math.ceil((B + Math.min(0, D, F) - this.y0) / cell), gy1 = Math.floor((B + Math.max(0, D, F) - this.y0) / cell);
      for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
        const X = this.x0 + gx * cell - A, Y = this.y0 + gy * cell - B, s = (X * F - Y * E) / det, q = (Y * C - X * D) / det;
        if (s < 0 || q < 0 || s + q > 1) continue;
        const z = p[a + 2]! + s * (p[b + 2]! - p[a + 2]!) + q * (p[c + 2]! - p[a + 2]!), i = gy * this.wide + gx;
        if (z < this.low[i]!) { this.low[i] = z; this.tri[i] = t; }
      }
    }
  }
  at(i: number): [number, number] { return [this.x0 + (i % this.wide) * this.cell, this.y0 + Math.floor(i / this.wide) * this.cell]; }
  /** The cell over a spot, -1 beside the grid. */
  over(x: number, y: number): number {
    const gx = Math.round((x - this.x0) / this.cell), gy = Math.round((y - this.y0) / this.cell);
    return gx < 0 || gy < 0 || gx >= this.wide || gy >= this.deep ? -1 : gy * this.wide + gx;
  }
  /** The lowest underside within `r` of a spot. */
  near(x: number, y: number, r: number): number {
    const c = this.cell, reach = Math.max(r, 0.71 * c), gx = (x - this.x0) / c, gy = (y - this.y0) / c, k = reach / c;
    let low = Infinity;
    for (let j = Math.max(0, Math.ceil(gy - k)); j <= Math.min(this.deep - 1, gy + k); j++) for (let i = Math.max(0, Math.ceil(gx - k)); i <= Math.min(this.wide - 1, gx + k); i++) if ((i - gx) ** 2 + (j - gy) ** 2 <= k * k) low = Math.min(low, this.low[j * this.wide + i]!);
    return low;
  }
}

/** The way the opening looks: the mean of the hidden face, and how much of the part it covers when seen straight on; null without one. */
export function opening(mesh: TriMesh, faces: Faces, hidden: Uint8Array): { out: Vec3; share: number; wideMm: number } | null {
  const sum: Vec3 = [0, 0, 0];
  for (let t = 0; t < faces.area.length; t++) if (hidden[t]) for (let k = 0; k < 3; k++) sum[k]! += faces.area[t]! * faces.normal[3 * t + k]!;
  const net = Math.hypot(...sum);
  if (!(net > 1e-6)) return null;
  const out = unit(sum), laid = turnedTo(mesh, out), under = new Under(laid, facesOf(laid), COARSE);
  const covers = under.tri.reduce((n, t) => n + Number(t >= 0), 0) * COARSE * COARSE;
  return { out, share: net / covers, wideMm: Math.sqrt(covers) };
}

/** How much of the skin lies flat, and what a slicer would support, with a side of the part down. */
function look(mesh: TriMesh, faces: Faces, hidden: Uint8Array, down: Vec3, sizes: ShellWaySizes, layerMm: number): ShellLook {
  const flat = Math.cos(sizes.flatDeg * RAD), hold = Math.sin(sizes.holdDeg * RAD), widths: [number, number][] = [];
  let flatMm2 = 0, all = 0;
  for (let t = 0; t < faces.area.length; t++) {
    if (hidden[t]) continue;
    const up = -dot(normalOf(faces, t), down), a = faces.area[t]!;
    all += a;
    if (up > flat) flatMm2 += a;
    if (up > 0) widths.push([(layerMm * up) / Math.sqrt(Math.max(1e-6, 1 - up * up)), a]);
  }
  widths.sort((a, b) => b[0] - a[0]);
  let stepMm = 0, sum = 0;
  for (const [w, a] of widths) if ((sum += a) >= all / 20) { stepMm = w; break; }
  const laid = turnedTo(mesh, down), turned = facesOf(laid), u = new Under(laid, turned, COARSE), one = COARSE * COARSE;
  let skinMm2 = 0, hiddenMm2 = 0, heightMm = 0;
  u.tri.forEach((t, i) => {
    if (t < 0 || u.low[i]! <= LOW_MM || -turned.normal[3 * t + 2]! <= hold) return;
    if (hidden[t]) hiddenMm2 += one;
    else skinMm2 += one;
  });
  for (let i = 2; i < laid.positions.length; i += 3) heightMm = Math.max(heightMm, laid.positions[i]!);
  return { down, flatMm2, skinMm2, hiddenMm2, stepMm, heightMm };
}

/** A post of a wall: from `z0` to `z1` over a spot. */
export interface Post { x: number; y: number; z0: number; z1: number }
export interface Wall { skin: boolean; line: { x: number; y: number }[] }

/** Cells that have to be held: they lean out too far, or something starts in the air there. */
function needs(u: Under, faces: Faces, g: Growth, holdDeg: number): Uint8Array {
  const hold = Math.sin(holdDeg * RAD), need = new Uint8Array(u.tri.length);
  u.tri.forEach((t, i) => { if (t >= 0 && u.low[i]! > LOW_MM && -faces.normal[3 * t + 2]! > hold) need[i] = 1; });
  // What starts in the air, and is more than a speck three layers up.
  const above: number[][] = g.regions.map(() => []);
  g.regions.forEach((r, i) => r.from.forEach((f) => above[f]!.push(i)));
  g.regions.forEach((r, i) => {
    if (!r.layer || r.from.length) return;
    let now = i, area = r.areaMm2;
    for (let k = 0; k < 3 && above[now]!.length; k++) area = g.regions[(now = above[now]![0]!)]!.areaMm2;
    const c = area < 1 ? -1 : u.over(r.x, r.y);
    if (c < 0) return;
    const z = (r.layer + 0.5) * g.stepMm, far = Math.ceil(1.2 / u.cell);
    for (let dy = -far; dy <= far; dy++) for (let dx = -far; dx <= far; dx++) {
      const X = (c % u.wide) + dx, Y = Math.floor(c / u.wide) + dy, q = Y * u.wide + X;
      if (X >= 0 && Y >= 0 && X < u.wide && Y < u.deep && Math.hypot(dx, dy) <= far && Math.abs(u.low[q]! - z) < 1.2 && u.low[q]! > LOW_MM) need[q] = 2;
    }
  });
  return need;
}

/** Small things that start in the air, such as the tip of a peg: where the lowest spot of each is. One column that is part of a wide layer 0.4 mm higher is only the ragged edge of that layer. */
function tips(u: Under, g: Growth): { x: number; y: number }[] {
  const above: number[][] = g.regions.map(() => []), out: { x: number; y: number }[] = [];
  g.regions.forEach((r, i) => r.from.forEach((f) => above[f]!.push(i)));
  g.regions.forEach((r, i) => {
    if (!r.layer || r.from.length) return;
    let now = i, most = r.areaMm2;
    for (let k = 0; k < 3 && above[now]!.length; k++) most = Math.max(most, g.regions[(now = above[now]![0]!)]!.areaMm2);
    const next = above[i]!.length ? g.regions[above[i]![0]!]!.areaMm2 : 0;
    if (most < 1 || (r.areaMm2 < 0.3 && next > TIP_NEXT_MM2)) return;
    let low = LOW_MM, best = -1;
    const c = u.over(r.x, r.y), z = (r.layer + 0.5) * g.stepMm, far = Math.ceil(1.2 / u.cell);
    if (c < 0) return;
    for (let dy = -far; dy <= far; dy++) for (let dx = -far; dx <= far; dx++) {
      const X = (c % u.wide) + dx, Y = Math.floor(c / u.wide) + dy, q = Y * u.wide + X;
      if (X < 0 || Y < 0 || X >= u.wide || Y >= u.deep || Math.hypot(dx, dy) > far || Math.abs(u.low[q]! - z) > 0.6 || u.low[q]! <= LOW_MM) continue;
      if (best < 0 || u.low[q]! < low) { best = q; low = u.low[q]!; }
    }
    if (best < 0) return;
    const [x, y] = u.at(best);
    if (!out.some((q) => Math.hypot(q.x - x, q.y - y) < 1.5)) out.push({ x, y });
  });
  return out;
}

/** The lines that walls run along; `need` is cleared where a patch is too small to be held. Patch by patch: up the slope under a hidden one, along the crest of the bead under a finished one. */
export function wallsUnder(u: Under, faces: Faces, hidden: Uint8Array, need: Uint8Array, s: ShellWaySizes): Wall[] {
  const seen = new Uint8Array(need.length), out: Wall[] = [];
  for (let from = 0; from < need.length; from++) {
    if (!need[from] || seen[from]) continue;
    const skin = !hidden[u.tri[from]!], cells = [from];
    let start = false;
    seen[from] = 1;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k]!, X = c % u.wide, Y = Math.floor(c / u.wide);
      if (need[c] === 2) start = true;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const q = (Y + dy) * u.wide + X + dx;
        if (X + dx < 0 || X + dx >= u.wide || Y + dy < 0 || Y + dy >= u.deep || seen[q] || !need[q] || !hidden[u.tri[q]!] !== skin || Math.abs(u.low[q]! - u.low[c]!) > 1.5) continue;
        seen[q] = 1;
        cells.push(q);
      }
    }
    if (!start && cells.length * u.cell ** 2 < s.patchMm2) { for (const c of cells) need[c] = 0; continue; }
    /* Its middle, its long side, and which way it slopes. */
    const at = cells.map((c) => u.at(c)), mx = at.reduce((q, a) => q + a[0], 0) / at.length, my = at.reduce((q, a) => q + a[1], 0) / at.length;
    let xx = 0, xy = 0, yy = 0, gx = 0, gy = 0;
    at.forEach(([x, y], i) => {
      xx += (x - mx) ** 2;
      xy += (x - mx) * (y - my);
      yy += (y - my) ** 2;
      gx += faces.normal[3 * u.tri[cells[i]!]!]!;
      gy += faces.normal[3 * u.tri[cells[i]!]! + 1]!;
    });
    const turn = 0.5 * Math.atan2(2 * xy, xx - yy), slope = Math.hypot(gx, gy) / at.length, [dx, dy] = !skin && slope > 0.17 ? [gx / at.length / slope, gy / at.length / slope] : [Math.cos(turn), Math.sin(turn)];
    const along = at.map(([x, y]) => (x - mx) * dx + (y - my) * dy), aside = at.map(([x, y]) => (y - my) * dx - (x - mx) * dy), least = Math.min(...minMax(aside)), most = Math.max(...minMax(aside)), spot = (a: number, b: number) => ({ x: mx + a * dx - b * dy, y: my + a * dy + b * dx });
    const rows = Math.max(1, Math.ceil((most - least) / (skin ? s.skinEveryMm : s.everyMm) - 0.35)), band = (most - least) / rows;
    for (let r = 0; r < rows; r++) {
      const middle = least + (r + 0.5) * band, bins = new Map<number, { b: number; z: number }>();
      along.forEach((a, i) => {
        if (Math.abs(aside[i]! - middle) > band / 2 + 1e-6) return;
        const k = Math.round(a / POST_MM), z = u.low[cells[i]!]!, have = bins.get(k), b = skin ? aside[i]! : middle;
        if (!skin && Math.abs(aside[i]! - middle) > s.crestMm + u.cell) return;
        if (!have || z < have.z) bins.set(k, { b, z });
      });
      const keys = [...bins.keys()].sort((a, b) => a - b);
      for (let i = 0; i < keys.length;) {
        let j = i;
        while (j + 1 < keys.length && (keys[j + 1]! - keys[j]!) * POST_MM <= HOLE_MM) j++;
        const run = keys.slice(i, j + 1);
        // Smoothed over a few posts, since the lowest cell jumps from side to side where the bead is nearly level.
        const line = run.map((k, q) => { const by = run.slice(Math.max(0, q - 5), q + 6); return spot(k * POST_MM, by.reduce((sum, w) => sum + bins.get(w)!.b, 0) / by.length); });
        // One post is no wall.
        if (line.length < 5) { const k = run[run.length >> 1]! * POST_MM, b = bins.get(run[run.length >> 1]!)!.b; line.splice(0, line.length, ...[-3, -2, -1, 0, 1, 2, 3].map((o) => spot(k + o * POST_MM, b))); }
        out.push({ skin, line });
        i = j + 1;
      }
    }
  }
  return out;
}
function minMax(v: readonly number[]): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const q of v) { lo = Math.min(lo, q); hi = Math.max(hi, q); }
  return [lo, hi];
}

/** The posts without those that lie on the line between the ones that stay; where a wall breaks off, both ends stay. */
function fewer(posts: readonly Post[], nearMm: number, ok: (p: Post | undefined) => boolean): Post[] {
  const out: Post[] = [];
  for (let i = 0; i < posts.length;) {
    out.push(posts[i]!);
    let to = i + 1;
    for (let j = i + 2; j < posts.length && ok(posts[i]) && ok(posts[j]); j++) {
      const a = posts[i]!, b = posts[j]!;
      let fits = true;
      for (let k = i + 1; k < j && fits; k++) { const q = posts[k]!, f = (k - i) / (j - i), off = (n: keyof Post): boolean => Math.abs(a[n] + (b[n] - a[n]) * f - q[n]) <= nearMm; fits = ok(q) && off('x') && off('y') && off('z0') && off('z1'); }
      if (!fits) break;
      to = j;
    }
    i = to;
  }
  return out;
}

/** A wall `thick` wide along posts, broken where one is lower than 0.15 mm. */
export function chain(engine: Engine, given: readonly Post[], thick: number, own: <S extends Manifold>(m: S) => S, nearMm = 0): Manifold[] {
  const h = thick / 2, out: Manifold[] = [], ok = (p: Post | undefined): p is Post => !!p && p.z1 - p.z0 > 0.15, posts = nearMm ? fewer(given, nearMm, ok) : given;
  posts.forEach((p, i) => {
    const q = posts[i + 1];
    if (!ok(p) || !ok(q)) return;
    const l = Math.hypot(q.x - p.x, q.y - p.y) || 1, a = ((q.x - p.x) / l) * h, b = ((q.y - p.y) / l) * h;
    out.push(own(engine.Manifold.hull([p, q].flatMap((o) => [[a - b, b + a], [a + b, b - a], [-a - b, -b + a], [-a + b, -b - a]].flatMap(([X, Y]) => [o.z0, o.z1].map((z): Vec3 => [o.x + X!, o.y + Y!, z]))))));
  });
  return out;
}

/** What is different for a part that is no dome (W-65): any part that leans, see `holdLeaning`. */
interface Leaning {
  /** Posts that lie this near to the line between those beside them are left out: the same walls of a tenth of the pieces, mm. */
  nearMm: number;
  /** From one place where a neck may go to the next that is looked at, how high the lowest is, and how long an added wall is, mm. */
  spotMm: number;
  lowMm: number;
  wallMm: number;
  /** Only whether it holds, and about what it takes: nothing is cut to fit the part. */
  rough: boolean;
}
/** The support under a part that lies as it will be printed, its lowest point at z = 0. Null when it cannot be made to stand. */
function supported(engine: Engine, part: Local, hidden: Uint8Array, keepOff: Uint8Array | null, stand: StandSizes, sizes: ShellWaySizes, props: PropSizes, leaning: Leaning | null = null): ShellSupport | null {
  // Trying a way, the layers of the part are looked at in columns twice as wide.
  const columns = leaning?.rough ? { ...stand, cellMm: 2 * stand.cellMm, cells: stand.cells / 2 } : stand;
  const faces = facesOf(part), u = new Under(part, faces, CELL), growth = growthOf(part, columns), need = needs(u, faces, growth, sizes.holdDeg), walls = wallsUnder(u, faces, hidden, need, sizes);
  // The lines of the walls run through the middle of what they hold, and can miss the tip that starts first: then it gets a short one of its own.
  if (leaning && !leaning.rough) for (const { x, y } of tips(u, growth)) {
    if (walls.some((w) => w.line.some((q) => Math.hypot(q.x - x, q.y - y) < sizes.crestMm / 2 + 0.1))) continue;
    walls.push({ skin: !hidden[u.tri[u.over(x, y)]!], line: [-3, -2, -1, 0, 1, 2, 3].map((o) => ({ x: x + o * POST_MM, y })) });
  }
  const { layerMm, gapLayers, sideGapMm, clearMm, padMm, intoMm } = props, gap = gapLayers * layerMm, tree = new TriTree(part.positions, part.indices);
  const good = (x: number, y: number): { at: Vec3; normal: Vec3 } | null => {
    const c = u.over(x, y), t = c < 0 ? -1 : u.tri[c]!;
    if (t < 0 || !hidden[t] || keepOff?.[t] || -faces.normal[3 * t + 2]! < 0.6) return null;
    const q = { at: [x, y, u.low[c]!] as Vec3, normal: normalOf(faces, t), hidden: true };
    return goodPlace(tree, (i) => normalOf(faces, i), hidden, keepOff, q, props) ? q : null;
  };
  /* Where the cut face can be held, lowest first: for the walls that only hold. */
  const spots: { at: Vec3; normal: Vec3 }[] = [], every = Math.max(1, Math.round((leaning?.spotMm ?? 3) / CELL)), lowest = leaning?.lowMm ?? 2 * props.leastMm, half = leaning ? Math.round(leaning.wallMm / 2 / POST_MM) : 6;
  for (let gy = 0; gy < u.deep; gy += every) for (let gx = 0; gx < u.wide; gx += every) {
    const [x, y] = u.at(gy * u.wide + gx), q = good(x, y);
    if (q && q.at[2] > lowest) spots.push(q);
  }
  let height = 0;
  for (let i = 2; i < part.positions.length; i += 3) height = Math.max(height, part.positions[i]!);
  return withSolids((own) => {
    // Taking the part into the engine is most of the work for a large one, and trying a way needs only its weight.
    const taken = leaning ? null : prepare(engine, part, own);
    if (taken && taken.bodies.length !== 1) return null;
    const anchors: Wall[] = [], first = stand.firstLayerMm, near = leaning?.nearMm, partGrams = taken ? volumeGrams(taken.bodies[0]!.solid(), stand) : (roomIn(part) * stand.gramsPerCm3 * stand.filled) / 1000;
    /* Where the part itself stands on the plate, on a point of its rim: one layer round it, as a brim, or it is pushed off before a neck holds it. */
    let plateMm2 = 0;
    const toes: Manifold[] = [], toeAt: { x: number; y: number }[] = [];
    u.low.forEach((z, i) => { if (z < first && !hidden[u.tri[i]!]) plateMm2 += CELL * CELL; });
    // By its corners, since a sharp edge can lie between the cells.
    for (let i = 0, p = part.positions; i < p.length; i += 3) if (p[i + 2]! < first && !toeAt.some((q) => Math.hypot(q.x - p[i]!, q.y - p[i + 1]!) < sizes.toeMm / 2)) toeAt.push({ x: p[i]!, y: p[i + 1]! });
    for (const { x, y } of toeAt) toes.push(leaning ? own(engine.Manifold.hull(halfDisc(part, faces, hidden, x, y, first, sizes.toeMm))) : own(own(engine.Manifold.cylinder(first, sizes.toeMm, sizes.toeMm, 32)).translate([x, y, 0])));
    /** One more wall that only holds: at the place farthest from those that hold it already, and not needlessly high. */
    const more = (from: Vec3[]): boolean => {
      const far = (q: Vec3): number => Math.min(40, ...from.map((h) => Math.hypot(h[0] - q[0], h[1] - q[1]))) - 0.25 * q[2];
      const pick = spots.filter((q) => from.every((h) => Math.hypot(h[0] - q.at[0], h[1] - q.at[1]) > sizes.everyMm)).reduce<(typeof spots)[number] | null>((a, b) => (!a || far(b.at) > far(a.at) ? b : a), null);
      if (!pick) return false;
      const l = Math.hypot(pick.normal[0], pick.normal[1]), [a, b] = l > 0.05 ? [pick.normal[0] / l, pick.normal[1] / l] : [1, 0];
      anchors.push({ skin: false, line: Array.from({ length: 2 * half + 1 }, (_, i) => ({ x: pick.at[0] + (i - half) * POST_MM * a, y: pick.at[1] + (i - half) * POST_MM * b })) });
      return true;
    };
    // A part that leans no more than it carries by itself needs no wall below it, but still has to be held.
    if (leaning && !walls.length && !more([])) return null;
    for (;;) {
      const all = [...walls, ...anchors], bodies: Manifold[] = [], crests: Manifold[] = [], necks: Manifold[] = [], held: { at: Vec3; normal: Vec3 }[] = [], feet: { x: number; y: number }[][] = toeAt.map((q) => [q]), tops: { x: number; y: number }[] = [];
      let finishedMm2 = 0, hiddenMm2 = 0;
      const low = (x: number, y: number, r: number): number => Math.min(u.near(x, y, r + clearMm) - clearMm, height);
      /** How thick the foot can be at a spot, `wide` across: a pad, one layer where the part is just above, or nothing. */
      const base = (x: number, y: number, wide: number): number => { const z = u.near(x, y, 0.71 * wide); return z - clearMm > padMm ? padMm : z - gap >= first ? first : 0; };
      const pad = (line: { x: number; y: number; off?: boolean }[]): void => {
        const wide = [sizes.padWideMm, sizes.padWideMm / 2].find((w) => line.some(({ x, y }) => base(x, y, w) > 0));
        if (!wide) return;
        const open = line.map(({ x, y, off }): Post => ({ x, y, z0: 0, z1: off ? 0 : base(x, y, wide) }));
        bodies.push(...chain(engine, open, wide, own, near));
        feet.push(open.filter((q) => q.z1 > 0));
      };
      all.forEach(({ skin, line }, w) => {
        // The top follows the part a gap below it, and keeps the room beside it where the part slopes; the body ends lower and stays clear.
        const crest = line.map(({ x, y }) => Math.min(u.near(x, y, 0.71 * sizes.crestMm) - gap, u.near(x, y, sizes.crestMm / 2 + sideGapMm))).map((z) => (Number.isFinite(z) ? z : 0));
        const body = line.map(({ x, y }, i) => Math.min(crest[i]! - sizes.crestHighMm, low(x, y, 0.71 * sizes.wallMm)));
        const anchor = w >= walls.length;
        /* A tall wall stands on legs, one at each rib, that widen upward at 45 degrees until they meet: a pointed arch prints without support and saves filament. */
        const legs = Math.max(1, Math.round((line.length * POST_MM) / sizes.ribEveryMm)), each = line.length / legs, foot = body.map((_, i) => {
          const leg = Math.min(legs - 1, Math.floor(i / each)), d = Math.abs(i + 0.5 - (leg + 0.5) * each) * POST_MM - sizes.legMm / 2;
          const from = Math.min(...body.filter((z, k) => z > 0 && Math.min(legs - 1, Math.floor(k / each)) === leg)) - (each * POST_MM) / 2 - sizes.legMm;
          return d <= 0 || from < sizes.legMm ? 0 : from + d;
        });
        bodies.push(...chain(engine, line.map((q, i) => ({ ...q, z0: foot[i]!, z1: body[i]! })), sizes.wallMm, own, near));
        if (!anchor) {
          crests.push(...chain(engine, line.map((q, i) => ({ ...q, z0: Math.max(0, body[i]! - 0.2), z1: crest[i]! })), sizes.crestMm, own, near));
          line.forEach((q, i) => {
            const c = u.over(q.x, q.y);
            if (c < 0 || u.tri[c]! < 0 || crest[i]! <= 0.15 || u.low[c]! - crest[i]! > 2.5 * gap) return;
            tops.push(q);
            if (hidden[u.tri[c]!]) hiddenMm2 += sizes.crestMm * POST_MM;
            else finishedMm2 += sizes.crestMm * POST_MM;
          });
        }
        pad(line.map((q, i) => ({ ...q, off: foot[i]! > 0 })));
        /* Necks, into flat places of the cut face only. */
        if (!skin) {
          let last = -Infinity;
          const order = anchor ? [line.length >> 1] : line.map((_, i) => i);
          for (const i of order) {
            if ((i - last) * POST_MM < sizes.neckEveryMm || !(body[i]! > 0.3)) continue;
            const q = good(line[i]!.x, line[i]!.y);
            if (!q) continue;
            const r = props.neckMm / 2, root = props.rootMm / 2, [x, y, z] = q.at;
            necks.push(own(engine.Manifold.hull([[root, body[i]! - 0.3], [root, body[i]!], [r, z - 0.1], [r, z + intoMm]].flatMap(([o, h]) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]): Vec3 => [x + a! * o!, y + b! * o!, h!])))));
            held.push(q);
            hiddenMm2 += props.neckMm ** 2;
            last = i;
          }
        }
        /* Ribs across it and along it, wide at the plate, so that it does not bend away. */
        for (let r = 0; r < legs; r++) {
          const i = Math.min(line.length - 2, Math.floor((r + 0.5) * each)), p = line[i]!, q = line[i + 1]!, l = Math.hypot(q.x - p.x, q.y - p.y) || 1, high = body[i]!;
          if (high < 5) continue;
          const reach = Math.min(sizes.ribMm[1], Math.max(sizes.ribMm[0], sizes.ribShare * high)), n = Math.ceil(reach / POST_MM);
          for (const [dx, dy] of [[-(q.y - p.y) / l, (q.x - p.x) / l], [(q.x - p.x) / l, (q.y - p.y) / l]] as const) {
            const rib = Array.from({ length: 2 * n + 1 }, (_, k) => {
              const o = ((k - n) / n) * reach, x = p.x + dx * o, y = p.y + dy * o;
              return { x, y, z0: 0, z1: Math.min((high * (reach - Math.abs(o))) / (reach - sizes.legMm / 2) + padMm, high, low(x, y, 0.71 * sizes.wallMm)) };
            });
            bodies.push(...chain(engine, rib, sizes.wallMm, own, near));
            pad(rib);
          }
        }
      });
      if (!bodies.length && !crests.length) return null;
      /* One foot: bars from pad to pad, the shortest first, where the part leaves room. */
      const group = feet.map((_, i) => i), root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i]!)));
      const pairs = feet.flatMap((a, i) => feet.slice(i + 1).flatMap((b, k) => {
        let best: { i: number; j: number; d: number; p: { x: number; y: number }; q: { x: number; y: number } } | null = null;
        for (const p of a) for (const q of b) { const d = Math.hypot(p.x - q.x, p.y - q.y); if (!best || d < best.d) best = { i, j: i + 1 + k, d, p, q }; }
        return best ? [best] : [];
      })).sort((a, b) => a.d - b.d);
      for (const { i, j, d, p, q } of pairs) {
        if (root(i) === root(j)) continue;
        const n = Math.max(1, Math.ceil(d / POST_MM)), bar = Array.from({ length: n + 1 }, (_, k) => ({ x: p.x + ((q.x - p.x) * k) / n, y: p.y + ((q.y - p.y) * k) / n })).map((o): Post => ({ ...o, z0: 0, z1: base(o.x, o.y, sizes.barMm) }));
        if (bar.some(({ x, y, z1 }) => !z1 && !toeAt.some((q) => Math.hypot(q.x - x, q.y - y) < sizes.toeMm))) continue;
        group[root(i)] = root(j);
        if (d > 0.1) bodies.push(...chain(engine, bar, sizes.barMm, own, near));
      }
      const rest = own(engine.Manifold.union([...bodies, ...crests])), holds = carries(held, height, partGrams, stand, props);
      // Without the thin tops, which end below the part and do not hold it: only necks do. Looked at only when they hold it. A small thing that hangs, such as a peg, does rest on the
      // top one layer below it while it is still by itself, as on the support of a slicer: so for any part that leans the tops count as if they touched it.
      const stands = holds ? judge(growthOf(leaning ? beside(part, connected(own(engine.Manifold.union([...toes, ...bodies, ...necks, ...crests.map((m) => own(m.translate([0, 0, 1.1 * gap])))])))) : connected(own(engine.Manifold.union([taken!.bodies[0]!.solid(), ...toes, ...bodies, ...necks]))), stand), stand) : null;
      // More necks do not help a wall that is too thin for its height.
      if (stands?.verdict !== 'stands' && anchors.length < sizes.anchors && !(leaning && stands?.why === 'bend')) {
        if (more(held.map((h) => h.at))) continue;
      }
      if (!stands || stands.verdict === 'falls' || (leaning && stands.verdict !== 'stands')) return null;
      const left = (): number => {
        let n = 0;
        const reach = 0.75 * sizes.everyMm, patch = walls.length ? need : new Uint8Array(0);
        patch.forEach((v, i) => { if (v) { const [x, y] = u.at(i); if (!tops.some((q) => Math.hypot(q.x - x, q.y - y) <= reach)) n++; } });
        return n * CELL ** 2;
      };
      if (leaning?.rough) {
        const drawn = own(engine.Manifold.union([rest, ...toes, ...necks]));
        return { mesh: part, support: connected(drawn), marks: { finishedMm2, hiddenMm2, plateMm2 }, necks: held, walls: all.length, grams: (drawn.volume() * stand.gramsPerCm3) / 1000, leftMm2: left(), stands };
      }
      const made = taken ?? prepare(engine, part, own);
      if (made.bodies.length !== 1) return null;
      const whole = made.bodies[0]!.solid();
      // The posts were set on a grid of cells: on the exact shapes the gap is cut free wherever a corner of a wall comes too near. So nothing but the necks touches the part.
      const free = own(own(rest.subtract(whole)).subtract(own(whole.translate([0, 0, -0.75 * gap])))), pieces = free.decompose().map(own).filter((m) => m.volume() > SPECK_MM3);
      if (!pieces.length) return null;
      let support = own(engine.Manifold.union([...pieces, ...toes, ...necks]));
      if (leaning) {
        const cut = withoutSpikes(engine, support, padMm, held.map((q) => q.at), own);
        support = cut.support;
        // What a spike stood under is held by nothing now, and is counted so.
        for (const { min, max } of cut.gone) tops.splice(0, tops.length, ...tops.filter((q) => q.x < min[0] || q.x > max[0] || q.y < min[1] || q.y > max[1]));
        // A piece that was cut loose hangs in the air: out with it, and what it should hold is counted as left.
        const all = support.decompose().map(own), stand = all.filter((m) => m.boundingBox().min[2]! < 0.01);
        if (stand.length < all.length) { if (!stand.length) return null; support = own(engine.Manifold.union(stand)); }
      }
      const outside = own(support.subtract(whole)), joined = tidy(read(own(engine.Manifold.union([whole, support])), made.originalId)), alone = connected(outside);
      const fault = edges(joined.indices);
      if (fault.open.length || fault.nonManifold.length || fault.flipped.length) return null;
      return {
        mesh: { ...joined, source: joined.source.map((s) => (s < 0 ? -1 : part.source[s]!)) }, support: alone, marks: { finishedMm2, hiddenMm2, plateMm2 }, necks: held, walls: all.length,
        grams: (outside.volume() * stand.gramsPerCm3) / 1000, leftMm2: left(), stands,
      };
    }
  });
}
/** A post by itself that is thinner than this, about two lines wide and long, over more than `SPIKE_HIGH_MM` can be knocked over by the nozzle. */
const SPIKE_MM2 = 1.5, SPIKE_HIGH_MM = 2, SPIKE_STEP_MM = 0.5;
interface Box { min: readonly [number, number]; max: readonly [number, number] }
/** Where the part cuts a wall free, thin posts can be left standing beside it. They hold hardly anything and may break off while it prints: out with them, except where a neck stands on one. Found on slices, and taken out in one cut. */
export function withoutSpikes(engine: Engine, support: Manifold, fromMm: number, necks: readonly Vec3[], own: <S extends Manifold>(m: S) => S): { support: Manifold; gone: Box[] } {
  type Run = { from: number; to: number; thin: boolean; box: Box; last: Box; cuts: CrossSection[] };
  const top = support.boundingBox().max[2]!, gone: Box[] = [], knives: Manifold[] = [], used: CrossSection[] = [];
  const over = (a: Box, b: Box): boolean => a.min[0] <= b.max[0] && b.min[0] <= a.max[0] && a.min[1] <= b.max[1] && b.min[1] <= a.max[1];
  const flat = <S extends CrossSection>(c: S): S => { used.push(c); return c; };
  let open: Run[] = [];
  const end = (r: Run): void => {
    if (!r.thin || r.to - r.from <= SPIKE_HIGH_MM - SPIKE_STEP_MM || necks.some(([x, y]) => over(r.box, { min: [x, y], max: [x, y] }))) return;
    knives.push(own(own(flat(flat(engine.CrossSection.union(r.cuts)).offset(0.12, 'Miter')).extrude(r.to - r.from + 2 * SPIKE_STEP_MM)).translate([0, 0, r.from])));
    gone.push(r.box);
  };
  try {
    for (let z = fromMm + 0.1; z < top; z += SPIKE_STEP_MM) {
      const next: Run[] = [], still = new Set<Run>();
      for (const c of flat(support.slice(z)).decompose().map(flat)) {
        const b = c.bounds(), box: Box = { min: [b.min[0]!, b.min[1]!], max: [b.max[0]!, b.max[1]!] }, thin = c.area() < SPIKE_MM2, below = open.filter((r) => over(r.last, box));
        // A thin place with more on top of it is no spike, and one that grows out of a wall begins here.
        if (!thin) { for (const r of below) { r.thin = false; still.add(r); } continue; }
        const r = below.find((q) => q.thin && !still.has(q));
        if (!r) { next.push({ from: z, to: z, thin, box, last: box, cuts: [c] }); continue; }
        still.add(r);
        next.push({ ...r, to: z, last: box, box: { min: [Math.min(r.box.min[0], box.min[0]), Math.min(r.box.min[1], box.min[1])], max: [Math.max(r.box.max[0], box.max[0]), Math.max(r.box.max[1], box.max[1])] }, cuts: [...r.cuts, c] });
      }
      for (const r of open) if (!still.has(r)) end(r);
      open = next;
    }
    open.forEach(end);
    return { support: knives.length ? own(support.subtract(own(engine.Manifold.union(knives)))) : support, gone };
  } finally {
    for (const c of used) c.delete();
  }
}
/** What a closed mesh has inside, mm3. */
function roomIn({ positions: p, indices: x }: TriMesh): number {
  let v = 0;
  for (let t = 0; t < x.length; t += 3) { const [a, b, c] = [3 * x[t]!, 3 * x[t + 1]!, 3 * x[t + 2]!]; v += p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) - p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!); }
  return v / 6;
}
/** Two closed meshes in one, as they are: where layers are looked at (`growthOf`) what lies in both counts once, so they need not be joined first. */
function beside(a: TriMesh, b: TriMesh): TriMesh {
  const n = a.positions.length / 3, positions = new Float32Array(a.positions.length + b.positions.length), indices = new Uint32Array(a.indices.length + b.indices.length);
  positions.set(a.positions);
  positions.set(b.positions, a.positions.length);
  indices.set(a.indices);
  b.indices.forEach((v, i) => { indices[a.indices.length + i] = v + n; });
  return { positions, indices };
}
/** One layer round a point the part stands on, only on the side where its hidden face is: at a rim nothing lies along the skin. All round where there is no skin beside it, or nothing else: there the part lies on what shows. */
export function halfDisc(part: TriMesh, faces: Faces, hidden: Uint8Array, x: number, y: number, high: number, r: number): Vec3[] {
  const { positions: p, indices: q } = part;
  let ox = 0, oy = 0, skin = false, none = true;
  for (let t = 0; t < hidden.length; t++) for (let k = 0; k < 3; k++) {
    const i = 3 * q[3 * t + k]!;
    if (p[i + 2]! > 1 || Math.hypot(p[i]! - x, p[i + 1]! - y) > r) continue;
    const sign = hidden[t] ? 1 : -1;
    if (hidden[t]) none = false;
    else skin = true;
    ox += sign * faces.area[t]! * faces.normal[3 * t]!;
    oy += sign * faces.area[t]! * faces.normal[3 * t + 1]!;
  }
  const from = Math.atan2(oy, ox), wide = skin && !none && Math.hypot(ox, oy) > 0 ? Math.PI / 2 : Math.PI, n = 24;
  return Array.from({ length: n + 1 }, (_, i) => from - wide + (2 * wide * i) / n).flatMap((a) => [0, high].map((z): Vec3 => [x + r * Math.cos(a), y + r * Math.sin(a), z]));
}
export function connected(m: Manifold): Local {
  const g = m.getMesh(), indices = Uint32Array.from(g.triVerts);
  return tidy(connect({ positions: Float32Array.from(g.vertProperties), indices }));
}
/** Without the shells that rounding to 32 bits left with no room in them. */
export function tidy(m: Local): Local {
  const { shell, shells } = edges(m.indices);
  if (shells < 2) return m;
  const room = volumes(m, shell, shells), keep = (t: number): boolean => Math.abs(room[shell[t]!]!) > 1e-3;
  return { positions: m.positions, indices: m.indices.filter((_, i) => keep((i / 3) | 0)), source: m.source.filter((_, t) => keep(t)) };
}
export const volumeGrams = (m: Manifold, s: StandSizes): number => (m.volume() * s.gramsPerCm3 * s.filled) / 1000;

/** Whether the necks alone could take the push of the nozzle and the shaking of the plate at full height, whichever way it turns over: each at the far side pulls, the nearest one is what it turns over. */
function carries(necks: readonly { at: Vec3 }[], height: number, grams: number, s: StandSizes, { neckMm, neckMPa }: PropSizes): boolean {
  if (necks.length < 3) return false;
  const turn = (s.pushN + s.knockN) * height + ((grams * s.shakeMmS2) / 1e6) * (height / 2), pull = neckMm * neckMm * neckMPa;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6, along = necks.map(({ at }) => at[0] * Math.cos(a) + at[1] * Math.sin(a)), edge = Math.max(...along);
    if (along.reduce((sum, v) => sum + pull * (edge - v), 0) < turn) return false;
  }
  return true;
}

/** What `holdLeaning` counts with, besides `ShellWaySizes`: a part smaller than `wholeMm` gets walls, pads and gaps between them that are smaller by as much, down to `leastShare` of theirs. */
export interface LeaningSizes { wholeMm: number; leastShare: number; spotMm: number; lowMm: number; wallMm: number; nearMm: number; tipMm2: number; anchors: number; /** Ribs of tall walls, as `ribShare` and `ribMm` of `ShellWaySizes`. */ ribShare: number; ribMm: readonly [number, number] }
/**
 * The same support for any part that leans, not only a dome (W-65): `part` as it lies, its lowest point at z = 0. It stands on the plate, firmly by itself with the part on it,
 * and holds the part by `hidden` faces alone (null when that cannot be). `rough`: only whether it holds and about what it takes, in a third of the time; its `support` is not cut free of the part then. A wall may run under skin where that hangs, one empty layer below, but no neck goes into it, and nothing lies along it on the plate.
 */
export function holdLeaning(engine: Engine, part: Local, hidden: Uint8Array, keepOff: Uint8Array | null, stand: StandSizes, sizes: ShellWaySizes, props: PropSizes, s: LeaningSizes, rough = false): ShellSupport | null {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  part.positions.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3]!, v); hi[i % 3] = Math.max(hi[i % 3]!, v); });
  const by = Math.min(1, Math.max(s.leastShare, Math.max(...hi.map((v, k) => v - lo[k]!)) / s.wholeMm));
  return supported(engine, part, hidden, keepOff, { ...stand, tipMm2: s.tipMm2 }, { ...sizes, anchors: s.anchors, ribShare: s.ribShare, ribMm: s.ribMm, everyMm: by * sizes.everyMm, neckEveryMm: by * sizes.neckEveryMm, padWideMm: by * sizes.padWideMm, barMm: by * sizes.barMm, toeMm: by * sizes.toeMm }, props, { nearMm: s.nearMm, spotMm: by * s.spotMm, lowMm: by * s.lowMm, wallMm: by * s.wallMm, rough });
}

/** How a part looks with this side down, to set the tilted way beside another one. */
export const shellLook = (part: Local, down: Vec3, sizes: ShellWaySizes, layerMm: number): ShellLook => look(part, facesOf(part), Uint8Array.from(part.source, (s) => Number(s === -1)), down, sizes, layerMm);

/**
 * The way up of a dome with a hidden cut face, tilted by `sizes.tiltDeg` from lying on its opening, and its own support. `part.source`: -1
 * on the hidden face, as in the split worker. `keepOff`: 1 for each triangle of a pin, a hole, or anything else that no neck may touch.
 */
export function shellWay(engine: Engine, part: Local, stand: StandSizes, sizes: ShellWaySizes, props: PropSizes, keepOff: Uint8Array | null = null): ShellWay {
  const hidden = Uint8Array.from(part.source, (s) => Number(s === -1)), faces = facesOf(part), gate = opening(part, faces, hidden), no = (words: string, open: ShellLook | null = null, tilted: ShellLook | null = null): ShellWay => ({ worth: false, words, open, tilted, made: null });
  if (!gate || gate.share < sizes.openShare) return no('Not worth tilting: this part has no wide hidden face that its support could hold.');
  const open = look(part, faces, hidden, gate.out, sizes, props.layerMm);
  if (open.heightMm > sizes.mostHigh * gate.wideMm) return no('Not worth tilting: this part is too high over its opening to be a dome.', open);
  const c = Math.cos(sizes.tiltDeg * RAD), s = Math.sin(sizes.tiltDeg * RAD), side = unit(cross(gate.out, Math.abs(gate.out[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), third = cross(gate.out, side);
  const round = Array.from({ length: sizes.ways }, (_, i) => {
    const a = (2 * Math.PI * i) / sizes.ways;
    return look(part, faces, hidden, gate.out.map((v, k) => c * v + s * (Math.cos(a) * side[k]! + Math.sin(a) * third[k]!)) as Vec3, sizes, props.layerMm);
  });
  const flattest = Math.min(...round.map((r) => r.flatMm2)), few = (w: ShellLook): number => w.skinMm2 + 0.1 * w.hiddenMm2, near = round.filter((r) => r.flatMm2 <= sizes.nearShare * flattest + 1).sort((a, b) => few(a) - few(b));
  let tilted = near[0]!;
  let saved = open.flatMm2 - tilted.flatMm2;
  const cm2 = (v: number): string => (v / 100).toFixed(1);
  if (open.flatMm2 < sizes.leastMm2) return no(`Not worth tilting: only ${cm2(open.flatMm2)} cm² that shows lies nearly level on its opening.`, open, tilted);
  if (saved < Math.max(sizes.leastMm2, sizes.leastShare * open.flatMm2)) return no(`Not worth tilting: ${cm2(tilted.flatMm2)} cm² that shows would still lie nearly level, against ${cm2(open.flatMm2)} cm² on its opening. On a round part some place always faces up.`, open, tilted);
  const hold = (w: ShellLook): ShellSupport | null => supported(engine, turnedTo(part, w.down) as Local, hidden, keepOff, stand, sizes, props), wins = (w: ShellLook): boolean => open.flatMm2 - w.flatMm2 >= Math.max(sizes.leastMm2, sizes.leastShare * open.flatMm2);
  let made = hold(tilted);
  // One wall that is too thin for its height gives, and no neck helps it: a little further round the walls stand elsewhere.
  for (const w of near.slice(1, sizes.tries)) {
    if (made) break;
    if (!wins(w) || !(made = hold(w))) continue;
    tilted = w;
  }
  if (!made) return no('Not worth tilting: no support of our own was found that holds it.', open, tilted);
  saved = open.flatMm2 - tilted.flatMm2;
  if (made.marks.finishedMm2 > sizes.marksShare * saved) return no(`Not worth tilting: its support would come near ${made.marks.finishedMm2.toFixed(0)} mm² that shows, which is too much for what is won.`, open, tilted);
  const seen = made.marks.finishedMm2 < 1 ? 'nothing that shows' : `${made.marks.finishedMm2.toFixed(0)} mm² that shows, at the lowest places of its rim`;
  return { worth: true, words: `Tilted ${Math.round(sizes.tiltDeg)}°: ${cm2(tilted.flatMm2)} cm² that shows lies nearly level instead of ${cm2(open.flatMm2)}, so the layer steps are finer. Its own support (${made.grams.toFixed(1)} g) breaks off the hidden face and comes near ${seen}.${made.leftMm2 > sizes.patchMm2 ? ' Leave the slicer\'s support on as well: some places are not held.' : ''}${made.stands.verdict === 'stands' ? '' : ' It may wobble: print it slowly.'} Not tested in print.`, open, tilted, made };
}
