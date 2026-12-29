/**
 * Smooth lines by their middle (W-66): every line is taken apart into the curve along its middle and
 * its width along that curve, both are evened out over a length that grows with the slider, and the
 * line is drawn again from them. Wobbles, lumps and club-shaped ends go, however rough the edge was;
 * a line never gets thinner than allowed, and where lines meet they still meet.
 */
import { chains, skeleton } from './centreline';
import { bounds, difference, offset, regionArea, ringsToRegions, totalArea, touching, union, FillRule } from './clip';
import { rasterize } from './medial';
import type { Region, Ring, Vec2 } from './types';

/** Distance between the samples along a middle, and the raster it is found on (mm). */
export const STEP = 0.06;
const CELL = 0.04, MOST_CELLS = 5_000_000;
/** A line's middle over this many widths decides what is even, at the most smoothing. */
const REACH = 1.8;
/** A twig that reaches this far out of its line, in half widths, is a tuft and no lump. */
const TUFT = 0.8;
const RAD = Math.PI / 180;
/** A bend sharper than this, all within a line's width, is a corner of the drawing. */
const CORNER = 36 * RAD;

export interface Course {
  /** Samples `STEP` apart along the middle as it was found, the middle and half the width between the two edges there, and how far they can be trusted. */
  at: Vec2[];
  mid: Vec2[];
  half: number[];
  sure: number[];
  /** Here the line stays as it is: a corner, a tuft, or where lines meet. */
  stop: boolean[];
  /** The corners among them. */
  corner: boolean[];
  /** How much the edges turn to and fro around each sample (radians): nothing on an even curve. */
  sway: number[];
  /** The two edges as they are. */
  left: Vec2[];
  right: Vec2[];
  closed: boolean;
  /** Whether the line simply ends there, at its first and at its last sample. */
  free: [boolean, boolean];
  /** Usual half width. */
  usual: number;
}


const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const unit = (x: number, y: number): Vec2 => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

/** Where a ray meets the edges of the shapes. */
export class Edges {
  private readonly cells = new Map<number, number[]>();
  private readonly e: number[] = [];
  constructor(rs: readonly Region[], private readonly cell = 0.6) {
    for (const g of rs) for (const r of [g.outer, ...g.holes]) r.forEach((a, i) => {
      const b = r[(i + 1) % r.length]!, k = this.e.push(a[0], a[1], b[0], b[1]) - 4;
      for (let x = Math.floor(Math.min(a[0], b[0]) / cell); x <= Math.floor(Math.max(a[0], b[0]) / cell); x++)
        for (let y = Math.floor(Math.min(a[1], b[1]) / cell); y <= Math.floor(Math.max(a[1], b[1]) / cell); y++) {
          const key = x * 1048576 + y, c = this.cells.get(key);
          if (c) c.push(k); else this.cells.set(key, [k]);
        }
    });
  }
  /** Distance from `p` along the unit vector `d` to the first edge, at most `far`. */
  cast(p: Vec2, d: Vec2, far: number): number {
    let best = far;
    // From cell to cell, through every one the line crosses, however short.
    let x = Math.floor(p[0] / this.cell), y = Math.floor(p[1] / this.cell);
    const next = (k: 0 | 1, i: number) => (d[k] === 0 ? Infinity : ((i + (d[k] > 0 ? 1 : 0)) * this.cell - p[k]) / d[k]);
    for (let t0 = 0; t0 <= best; ) {
      const key = x * 1048576 + y, tx = next(0, x), ty = next(1, y);
      t0 = Math.min(tx, ty);
      if (tx <= ty) x += Math.sign(d[0]); else y += Math.sign(d[1]);
      for (const k of this.cells.get(key) ?? []) {
        const ax = this.e[k]! - p[0], ay = this.e[k + 1]! - p[1], bx = this.e[k + 2]! - p[0], by = this.e[k + 3]! - p[1];
        const u = ax * d[1] - ay * d[0], v = bx * d[1] - by * d[0];
        if ((u > 0) === (v > 0)) continue;
        const f = u / (u - v), t = (ax + (bx - ax) * f) * d[0] + (ay + (by - ay) * f) * d[1];
        if (t > 1e-6 && t < best) best = t;
      }
    }
    return best;
  }
}

/** Weighted fit of a parabola (or a line) around each sample; `ys` are the numbers to even out. */
export function evenOut(ys: readonly (readonly number[])[], w: readonly number[], reach: readonly number[], closed: boolean, bend: boolean): number[][] {
  const n = w.length, out = ys.map(() => new Array<number>(n).fill(0)), b = ys.map(() => [0, 0, 0]);
  // The weights by distance: the same for every sample with the same reach.
  let bell = new Float64Array(0), of = -1;
  for (let i = 0; i < n; i++) {
    const s = Math.max(1, reach[i]! / STEP), k = Math.ceil(2.6 * s);
    if (s !== of) { of = s; bell = new Float64Array(k + 1); for (let j = 0; j <= k; j++) { const t = j / s; bell[j] = Math.exp(-t * t / 2); } }
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0;
    for (const z of b) z[0] = z[1] = z[2] = 0;
    for (let j = Math.max(i - k, closed ? i - (n >> 1) : 0); j <= Math.min(i + k, closed ? i + (n >> 1) : n - 1); j++) {
      const q = closed ? ((j % n) + n) % n : j, t = (j - i) / s, g = w[q]! * bell[Math.abs(j - i)]!;
      if (!(g > 0)) continue;
      const t2 = t * t;
      s0 += g; s1 += g * t; s2 += g * t2; s3 += g * t2 * t; s4 += g * t2 * t2;
      for (let c = 0; c < ys.length; c++) { const v = g * ys[c]![q]!, z = b[c]!; z[0]! += v; z[1]! += v * t; z[2]! += v * t2; }
    }
    if (!(s0 > 1e-12)) { ys.forEach((y, c) => { out[c]![i] = y[i]!; }); continue; }
    const e = 1e-3 * s0;
    ys.forEach((_, c) => {
      const [b0, b1, b2] = b[c] as [number, number, number];
      if (!bend) { const B = s2 + e; out[c]![i] = (b0 * B - b1 * s1) / (s0 * B - s1 * s1); return; }
      const B = s2 + e, F = s4 + 20 * e;
      const D = s0 * (B * F - s3 * s3) - s1 * (s1 * F - s3 * s2) + s2 * (s1 * s3 - B * s2);
      out[c]![i] = (b0 * (B * F - s3 * s3) - s1 * (b1 * F - s3 * b2) + s2 * (b1 * s3 - B * b2)) / D;
    });
  }
  return out;
}

export const resampled = (p: readonly Vec2[], closed: boolean): Vec2[] => {
  const q = closed ? [...p, p[0]!] : p;
  let total = 0;
  for (let i = 1; i < q.length; i++) total += dist(q[i]!, q[i - 1]!);
  const n = Math.max(closed ? 8 : 2, Math.round(total / STEP)), step = total / n, out: Vec2[] = [];
  let i = 1, before = 0, l = dist(q[1]!, q[0]!);
  for (let k = 0; k < (closed ? n : n + 1); k++) {
    const s = Math.min(total, k * step);
    while (before + l < s && i < q.length - 1) { before += l; i++; l = dist(q[i]!, q[i - 1]!); }
    const t = l ? Math.min(1, (s - before) / l) : 0;
    out.push([q[i - 1]![0] + (q[i]![0] - q[i - 1]![0]) * t, q[i - 1]![1] + (q[i]![1] - q[i - 1]![1]) * t]);
  }
  return out;
};
export const direction = (p: readonly Vec2[], i: number, closed: boolean, k = 2): Vec2 => {
  const n = p.length, a = p[closed ? (i - k + n * k) % n : Math.max(0, i - k)]!, b = p[closed ? (i + k) % n : Math.min(n - 1, i + k)]!;
  return unit(b[0] - a[0], b[1] - a[1]);
};

/** The middles of the lines of `body`, up to `widest` mm wide. */
export function middlesOf(lined: Region[], widest: number): { courses: Course[]; edges: Edges; tufts: { p: Vec2[]; half: number[] }[] } {
  if (!lined.length) return { courses: [], edges: new Edges([]), tufts: [] };
  const b = bounds(lined)!, w = b.max[0] - b.min[0], h = b.max[1] - b.min[1], px = Math.max(CELL, Math.sqrt((w * h) / MOST_CELLS));
  // Points lie on a grid of 0.0001 mm: a hair beside it none lies right on a row, where a rounding would fill the whole row.
  const x0 = b.min[0] - 2 * px - 3.7e-5, y0 = b.min[1] - 2 * px - 3.7e-5, nx = Math.ceil(w / px) + 5, ny = Math.ceil(h / px) + 5, mask = new Uint8Array(nx * ny);
  rasterize(lined, x0, y0, px, nx, ny, mask);
  const edges = new Edges(lined), dirs = Array.from({ length: 16 }, (_, i): Vec2 => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)]);
  const radius = (p: Vec2) => dirs.reduce((m, d) => Math.min(m, edges.cast(p, d, m)), 2 * widest);
  const at = (i: number): Vec2 => [x0 + (i % nx + 0.5) * px, y0 + (Math.floor(i / nx) + 0.5) * px];
  const graph = skeleton(mask, nx), degree = new Map([...graph].map(([k, v]) => [k, v.size]));

  // Meeting points are clusters of cells; a short piece between two of them is part of the meeting.
  interface Branch { a: number; b: number; p: Vec2[] }
  const root = new Map<number, number>(), find = (k: number): number => { let r = k; while ((root.get(r) ?? r) !== r) r = root.get(r)!; return r; };
  let branches: Branch[] = [];
  const spots = new Map<number, Vec2>(), size = new Map<number, number>();
  const spot = (k: number) => { if (!spots.has(k)) { const p = at(k); spots.set(k, p); size.set(k, radius(p)); } };
  const rings: Vec2[][] = [];
  for (const c of chains(graph)) {
    const a = c[0]!, z = c[c.length - 1]!, p = c.map(at);
    if (a === z && degree.get(a) === 2) { if (c.length * px > 0.6) rings.push(p.slice(0, -1)); continue; }
    spot(a); spot(z);
    branches.push({ a, b: z, p });
  }
  const long = (p: readonly Vec2[]) => p.reduce((s, q, i) => (i ? s + dist(q, p[i - 1]!) : 0), 0);
  const settle = () => {
    const count = new Map<number, number>();
    for (const e of branches) for (const k of [find(e.a), find(e.b)]) count.set(k, (count.get(k) ?? 0) + 1);
    return count;
  };
  for (let again = true; again;) {
    again = false;
    for (const e of branches) {
      const a = find(e.a), z = find(e.b);
      if (a === z || long(e.p) > 0.9 * Math.min(size.get(a)!, size.get(z)!)) continue;
      const count = settle();
      if (count.get(a)! < 3 || count.get(z)! < 3) continue;
      root.set(z, a);
      const p = spots.get(a)!, q = spots.get(z)!;
      spots.set(a, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]);
      size.set(a, Math.max(size.get(a)!, size.get(z)!));
      branches = branches.filter((x) => x !== e);
      again = true;
      break;
    }
  }
  // A point or a tuft on the edge is drawn on purpose, so the line stays as it is there.
  const tufts: { p: Vec2; r: number; twig: Vec2[] }[] = [];
  // Twigs that hardly reach out of the line they are on belong to a lump or a corner of its edge.
  for (let again = true; again;) {
    again = false;
    const count = settle();
    const twigs = branches.flatMap((e) => {
      const a = find(e.a), z = find(e.b), tip = count.get(a) === 1 ? a : count.get(z) === 1 ? z : -1, foot = tip === a ? z : a;
      if (tip < 0 || a === z || count.get(foot)! < 3) return [];
      const r = size.get(foot)!, t = size.get(tip)!, out = dist(spots.get(tip)!, spots.get(foot)!) + t - r;
      return out < 0.9 * r || (t < 0.45 * r && out < 2 * r) ? [{ e, foot, out, r }] : [];
    }).sort((x, y) => x.out - y.out);
    if (twigs[0]) { const t = twigs[0]; if (t.out > TUFT * t.r) tufts.push({ p: spots.get(t.foot)!, r: t.r, twig: t.e.p }); branches = branches.filter((x) => x !== twigs[0]!.e); again = true; }
    if (!again) break;
    // Where only two are left the line runs on.
    const left = settle();
    for (const [k, n] of left) if (n === 2) {
      const pair = branches.filter((e) => find(e.a) === k || find(e.b) === k);
      if (pair.length !== 2) { if (pair.length === 1) { rings.push(pair[0]!.p.slice(0, -1)); branches = branches.filter((x) => x !== pair[0]); } continue; }
      const [f, g] = pair as [Branch, Branch], one = find(f.b) === k ? f.p : [...f.p].reverse(), two = find(g.a) === k ? g.p : [...g.p].reverse();
      const start = find(f.b) === k ? f.a : f.b, stop = find(g.a) === k ? g.b : g.a;
      branches = [...branches.filter((x) => x !== f && x !== g), { a: start, b: stop, p: [...one, ...two] }];
    }
  }

  // Lines that run straight on through a meeting point are one line.
  type Half = { e: Branch; first: boolean };
  const byNode = new Map<number, Half[]>();
  for (const e of branches) for (const first of [true, false]) { const k = find(first ? e.a : e.b); (byNode.get(k) ?? byNode.set(k, []).get(k)!).push({ e, first }); }
  const next = new Map<string, Half>(), name = new Map(branches.map((e, i) => [e, i])), id = (q: Half) => `${name.get(q.e)!}${q.first ? 'a' : 'b'}`;
  for (const [k, list] of byNode) if (list.length > 1) {
    const r = size.get(k)!, o = spots.get(k)!;
    const way = list.map(({ e, first }) => {
      const p = first ? e.p : [...e.p].reverse(), near = p.findIndex((q) => dist(q, o) > 1.1 * r), far = p.findIndex((q) => dist(q, o) > 1.1 * r + 1.2);
      const u = p[near < 0 ? p.length - 1 : near]!, v = p[far < 0 ? p.length - 1 : far]!;
      return dist(u, v) > 0.2 ? unit(v[0] - u[0], v[1] - u[1]) : unit(v[0] - o[0], v[1] - o[1]);
    });
    const pairs = list.flatMap((_, i) => list.slice(i + 1).map((_, j) => ({ i, j: i + 1 + j, c: way[i]![0] * way[i + 1 + j]![0] + way[i]![1] * way[i + 1 + j]![1] }))).filter((q) => q.c < -0.82).sort((p, q) => p.c - q.c);
    const used = new Set<number>();
    for (const q of pairs) if (!used.has(q.i) && !used.has(q.j)) { used.add(q.i); used.add(q.j); next.set(id(list[q.i]!), list[q.j]!); next.set(id(list[q.j]!), list[q.i]!); }
  }
  const courses: Course[] = [];
  const add = (raw: Vec2[], closed: boolean, nodes: { p: Vec2; r: number }[], free: [boolean, boolean]) => {
    const over = [...nodes, ...tufts];
    // A hair at the end of a line is no part of it.
    let p = raw;
    if (!closed) {
      const r = raw.map(radius), least = 0.45 * [...r].sort((a, b) => a - b)[r.length >> 1]!;
      let i = 0, j = r.length - 1;
      if (free[0]) while (i < j - 4 && r[i]! < least) i++;
      if (free[1]) while (j > i + 4 && r[j]! < least) j--;
      p = raw.slice(i, j + 1);
    }
    const light = resampled(p, closed), n = light.length, w1 = new Array<number>(n).fill(1);
    const [lx, ly] = evenOut([light.map((q) => q[0]), light.map((q) => q[1])], w1, new Array<number>(n).fill(0.14), closed, true) as [number[], number[]];
    const pts = lx.map((x, i): Vec2 => [x, ly[i]!]), rs = pts.map(radius), sorted = [...rs].sort((a, b) => a - b), usual = Math.min(widest / 2, sorted[n >> 1]!);
    const turn = (i: number, inner: number, outer: number): number => {
      const pick = (k: number) => (closed ? pts[((k % n) + n) % n]! : pts[Math.max(0, Math.min(n - 1, k))]!);
      if (!closed && (i - outer < 0 || i + outer >= n)) return 0;
      const a = pick(i - outer), c = pick(i - inner), d = pick(i + inner), e = pick(i + outer);
      const u = unit(c[0] - a[0], c[1] - a[1]), v = unit(e[0] - d[0], e[1] - d[1]);
      return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));
    };
    // A corner turns within the width of the line; a tight curve keeps turning beside it.
    const inner = Math.max(3, Math.round((1.1 * usual) / STEP)), outer = inner + Math.max(6, Math.round((1.8 * usual) / STEP));
    const bends = pts.map((_, i) => turn(i, inner, outer)), corners: number[] = [];
    if (!closed || n > 3 * outer) bends.forEach((t, i) => {
      if (t < CORNER) return;
      const same = (k: number) => bends[closed ? ((k % n) + n) % n : Math.max(0, Math.min(n - 1, k))]!;
      for (let k = -outer; k <= outer; k++) if (same(i + k) > t || (same(i + k) === t && k < 0)) return;
      const side = (k: number) => { const q = (z: number) => pts[closed ? ((z % n) + n) % n : Math.max(0, Math.min(n - 1, z))]!, m = Math.round((outer + inner) / 2), a = q(k < 0 ? i - outer : i + inner), c = q(k < 0 ? i - m : i + m), e = q(k < 0 ? i - inner : i + outer), u = unit(c[0] - a[0], c[1] - a[1]), v = unit(e[0] - c[0], e[1] - c[1]); return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])); };
      if (side(-1) + side(1) > 0.4 * t || over.some((o) => dist(o.p, pts[i]!) < 1.15 * o.r + outer * STEP)) return;
      // The drawing has a point there: its edge lies farther out than on a round bend.
      const at0 = pts[i]!, before = pts[closed ? (i - inner + n) % n : i - inner]!, after = pts[closed ? (i + inner) % n : i + inner]!, out = unit(2 * at0[0] - before[0] - after[0], 2 * at0[1] - before[1] - after[1]);
      if (edges.cast(at0, out, 4 * usual) > usual * (1 + 0.6 * (1 / Math.cos(t / 2) - 1))) corners.push(i);
    });
    const mid: Vec2[] = [], half: number[] = [], sure: number[] = [], stop: boolean[] = [], left: Vec2[] = [], right: Vec2[] = [];
    pts.forEach((q, i) => {
      const d = direction(pts, i, closed, Math.max(2, Math.round((0.5 * usual) / STEP))), side: Vec2 = [-d[1], d[0]], r = Math.max(rs[i]!, 0.5 * usual), cap = 1.6 * Math.max(r, usual) + 0.1;
      const l = edges.cast(q, side, cap), m = edges.cast(q, [-side[0], -side[1]], cap), ok = l < cap && m < cap;
      mid.push(ok ? [q[0] + (side[0] * (l - m)) / 2, q[1] + (side[1] * (l - m)) / 2] : q);
      left.push([q[0] + side[0] * l, q[1] + side[1] * l]);
      right.push([q[0] - side[0] * m, q[1] - side[1] * m]);
      half.push(ok ? (l + m) / 2 : Math.min(rs[i]!, usual));
      stop.push(rs[i]! > widest / 2 || over.some((o) => dist(o.p, q) < 1.15 * o.r));
      sure.push(ok && !stop[i] ? 1 : 0);
    });
    const corner = new Array<boolean>(n).fill(false);
    for (const c of corners) for (let k = -inner; k <= inner; k++) { const j = closed ? (((c + k) % n) + n) % n : c + k; if (j >= 0 && j < n) { sure[j] = 0; stop[j] = corner[j] = true; } }
    // A place where the edge is out of reach for more than a moment is no lump.
    for (let i = 0; i < n; i++) if (!sure[i] && !stop[i]) { let j = i; while (j < n && !sure[j] && !stop[j]) j++; if ((j - i) * STEP > 0.6) for (let k = i; k < j; k++) stop[k] = true; i = j; }
    const sway = new Array<number>(n).fill(0);
    for (const e of [left, right]) {
      const [ex, ey] = evenOut([e.map((q) => q[0]), e.map((q) => q[1])], sure, new Array<number>(n).fill(0.12), closed, true) as [number[], number[]];
      const turn = ex.map((x, i) => {
        const a = closed ? (i - 2 + n) % n : i - 2, b = closed ? (i + 2) % n : i + 2;
        if (a < 0 || b >= n || !sure[i] || !sure[a] || !sure[b]) return 0;
        const ux = x - ex[a]!, uy = ey[i]! - ey[a]!, vx = ex[b]! - x, vy = ey[b]! - ey[i]!;
        return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) / 2;
      });
      const k = Math.round(SWAY_WAVE / STEP);
      for (let i = 0; i < n; i++) {
        let sum = 0, net = 0;
        for (let j = i - k; j <= i + k; j++) { const q = closed ? ((j % n) + n) % n : j; if (q < 0 || q >= n) continue; sum += Math.abs(turn[q]!); net += turn[q]!; }
        sway[i] = Math.max(sway[i]!, sum - Math.abs(net));
      }
    }
    courses.push({ at: pts, mid, half, sure, stop, corner, sway, left, right, closed, free, usual });
  };
  for (const p of rings) add(p, true, [], [false, false]);
  const done = new Set<Branch>(), count = settle();
  const walk = (e: Branch, first: boolean) => {
    const pts: Vec2[] = [], over: { p: Vec2; r: number }[] = [];
    let q: Half = { e, first }, loop = false;
    const from = find(first ? e.a : e.b);
    let to: number;
    if (count.get(from)! > 1) over.push({ p: spots.get(from)!, r: size.get(from)! });
    for (;;) {
      done.add(q.e);
      pts.push(...(q.first ? q.e.p : [...q.e.p].reverse()));
      to = find(q.first ? q.e.b : q.e.a);
      if (count.get(to)! > 1) over.push({ p: spots.get(to)!, r: size.get(to)! });
      const n = next.get(id({ e: q.e, first: !q.first }));
      if (!n) break;
      if (done.has(n.e)) { loop = n.e === e; break; }
      q = n;
    }
    if (pts.length < 2 || long(pts) < 1e-6) return;
    if (loop) { pts.pop(); add(pts, true, over, [false, false]); }
    else add(pts, false, over, [count.get(from)! === 1, count.get(to)! === 1]);
  };
  for (const e of branches) for (const first of [true, false]) if (!done.has(e) && !next.has(id({ e, first }))) walk(e, first);
  for (const e of branches) if (!done.has(e)) walk(e, true);
  return { courses, edges, tufts: tufts.map(({ twig }) => { const [x, y] = evenOut([twig.map((q) => q[0]), twig.map((q) => q[1])], twig.map(() => 1), twig.map(() => 0.1), false, true) as [number[], number[]], p = x.map((v, i): Vec2 => [v, y[i]!]); return { p, half: p.map(radius) }; }) };
}

/** A bit that came loose and is smaller than this is a speck (mm²). */
const SPECK = 0.15;
/** A ring no longer than this is a button or an eye, and stays as it is (mm). */
const SMALL_RING = 7;
/** A line is rough where its edge lies this far from the even one (mm); up to here it is left alone. */
const ROUGH = 0.045;
/** ... and turns to and fro this much (radians) within this far (mm). */
const SWAY = 0.45, SWAY_WAVE = 1.2;
/** Over this length the even line runs into the drawing as it was (mm). */
const BLEND = 0.9;

/** A rough stretch of a line, ready to be drawn evener. */
interface Stretch {
  c: Course;
  /** Numbers of its samples along the line. */
  at: number[];
  /** Share of the even line at each sample: it runs into the drawing at both ends. */
  share: number[];
  all: boolean;
  tip: [boolean, boolean];
  /** Its two edges as they are, and how far each may move out (mm). */
  left: Vec2[];
  right: Vec2[];
  room: [number[], number[]];
  /** The ink that goes. */
  off: Region[];
  near: Region[];
}
/** The lines of a picture taken apart once; `drawnEven` then draws them for every amount. */
export interface RoughLines { stretches: Stretch[]; edges: Edges; body: Region[]; rest: Region[] }

/** The rough stretches of the lines of `body`, which are at most `widest` mm wide. Where a line is even already, at corners and where lines meet, there is none. */
export function roughLines(body: Region[], widest: number, minGapMm: number, others: readonly Region[] = []): RoughLines {
  const { courses, edges } = middlesOf(body, widest), stretches: Stretch[] = [], around = others.length ? new Edges([...body, ...others]) : edges;
  for (const c of courses) {
    if (c.closed && c.at.length * STEP < SMALL_RING) continue;
    const n = c.at.length, mod = (i: number) => (c.closed ? ((i % n) + n) % n : i);
    const whole = evenLine(c, 1);
    // How far each edge is from the even one.
    // The end of a line needs no more than to be thicker than the line.
    const thickEnd = (i: number) => c.half[i]! > whole.h[i]! + ROUGH && ((c.free[0] && i * STEP < 1.5) || (c.free[1] && (n - 1 - i) * STEP < 1.5));
    const rough = c.at.map((_, i) => !!c.sure[i] && (c.sway[i]! > SWAY || thickEnd(i)) && Math.hypot(c.mid[i]![0] - whole.p[i]![0], c.mid[i]![1] - whole.p[i]![1]) + Math.abs(c.half[i]! - whole.h[i]!) > ROUGH);
    const wide = Math.round(BLEND / STEP), take = new Array<boolean>(n).fill(false);
    rough.forEach((r, i) => {
      if (!r) return;
      take[i] = true;
      for (const way of [-1, 1]) for (let k = 1; k <= wide; k++) { const j = mod(i + way * k); if (j < 0 || j >= n || c.stop[j]) break; take[j] = true; }
    });
    if (!take.some(Boolean)) continue;
    // Beside a place where the edge was out of reach it runs on straight.
    const edge = (e: readonly Vec2[]) => e.map((q, i): Vec2 => {
      if (c.sure[i]) return q;
      let a = 1, b = 1;
      while (a < 20 && !c.sure[mod(i - a)]) a++;
      while (b < 20 && !c.sure[mod(i + b)]) b++;
      const u = e[mod(i - a)], v = e[mod(i + b)];
      if (!u || !v || a === 20 || b === 20) return u && a < 20 ? u : v && b < 20 ? v : q;
      return [u[0] + ((v[0] - u[0]) * a) / (a + b), u[1] + ((v[1] - u[1]) * a) / (a + b)];
    });
    const left = edge(c.left), right = edge(c.right), soft = [left, right].map((e) => { const [x, y] = evenOut([e.map((q) => q[0]), e.map((q) => q[1])], c.sure, c.sure.map(() => 0.16), c.closed, true) as [number[], number[]]; return x.map((v, i): Vec2 => [v, y[i]!]); }), all = c.closed && take.every(Boolean);
    const runs: [number, number][] = [];
    if (all) runs.push([0, n - 1]);
    else {
      const from = c.closed ? take.findIndex((t, i) => t && !take[mod(i - 1)]) : 0;
      for (let k = 0, open = -1; k <= n; k++) { const i = from + k, t = k < n && take[mod(i)]!; if (t && open < 0) open = i; if (!t && open >= 0) { runs.push([open, i - 1]); open = -1; } }
    }
    for (const [i0, i1] of runs) {
      if (i1 - i0 < 6) continue;
      // A line that simply ends in a rough stretch gets a new end.
      const tip: [boolean, boolean] = [!all && c.free[0] && i0 * STEP < BLEND, !all && c.free[1] && (n - 1 - i1) * STEP < BLEND];
      const blend = Math.min(BLEND, ((i1 - i0) * STEP) / 2), at: number[] = [], share: number[] = [];
      for (let i = tip[0] ? 0 : i0; i <= (tip[1] ? n - 1 : i1); i++) {
        const t = all ? 1 : Math.max(0, Math.min(1, tip[0] ? 1 : ((i - i0) * STEP) / blend, tip[1] ? 1 : ((i1 - i) * STEP) / blend));
        at.push(mod(i));
        share.push(t * t * (3 - 2 * t));
      }
      // Away from its two ends the stretch starts from the old edges without their finest steps.
      const from = (e: readonly Vec2[], f: readonly Vec2[]) => at.map((k, i): Vec2 => { const q = e[k]!, z = f[k]!, t = share[i]!; return [q[0] + (z[0] - q[0]) * t, q[1] + (z[1] - q[1]) * t]; });
      const L = from(left, soft[0]!), R = from(right, soft[1]!);
      const room = ([[L, R], [R, L]] as const).map(([e, o]) => e.map((q, i) => { const d = unit(q[0] - o[i]![0], q[1] - o[i]![1]); return Math.max(0, around.cast([q[0] + d[0] * 0.02, q[1] + d[1] * 0.02], d, minGapMm + 1) - minGapMm) / 2; })) as [number[], number[]];
      // The new line laps over the old one a little where they join.
      const inner = at.map((_, i) => i).filter((i) => all || ((tip[0] || i > 0) && (tip[1] || i < at.length - 1))), gone: Ring[] = [];
      const P = at.map((k) => whole.p[k]!);
      for (const first of [true, false]) if (tip[first ? 0 : 1]) {
        const { o, d, far } = endOf(P, first, whole.h[at[first ? 0 : at.length - 1]!]!, c.usual, edges);
        gone.push(box(o, d, -0.05, far + 0.1, 1.8 * c.usual + 0.1));
      }
      const beside = (k: number) => P.map((q, i): Vec2 => { const d = direction(P, i, all); return [q[0] - d[1] * k, q[1] + d[0] * k]; }), out = 2.2 * c.usual;
      stretches.push({
        c, at, share, all, tip, left: L, right: R, room,
        off: offset(ringsToRegions([...quads(inner.map((i) => c.left[at[i]!]!), inner.map((i) => c.right[at[i]!]!), all), ...gone], FillRule.NonZero), 0.004),
        near: offset(ringsToRegions(quads(beside(out), beside(-out), all), FillRule.NonZero), 0.02, 0.02),
      });
    }
  }
  return { stretches, edges, body, rest: without(body, stretches) };
}

/** How much outlines turn along each 1.2 mm of them (radians), every 0.1 mm. */
function turning(rs: readonly Region[]): { at: Vec2; turn: number }[] {
  return rs.flatMap((g) => [g.outer, ...g.holes]).flatMap((r) => {
    const p = resampledRing(r, 0.1), n = p.length;
    if (n < 13) return [];
    const each = p.map((q, i) => { const a = p[(i + n - 1) % n]!, b = p[(i + 1) % n]!, ux = q[0] - a[0], uy = q[1] - a[1], vx = b[0] - q[0], vy = b[1] - q[1]; return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)); });
    let sum = each.slice(0, 12).reduce((a, b) => a + b, 0);
    return p.map((_, i) => { const at = p[(i + 6) % n]!, turn = sum; sum += each[(i + 12) % n]! - each[i]!; return { at, turn }; });
  });
}
function resampledRing(r: Ring, step: number): Vec2[] {
  const out: Vec2[] = [];
  let from = 0;
  r.forEach((a, i) => {
    const b = r[(i + 1) % r.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = from;
    for (; t < l; t += step) out.push([a[0] + ((b[0] - a[0]) * t) / l, a[1] + ((b[1] - a[1]) * t) / l]);
    from = t - l;
  });
  return out;
}

/** The turning of the outlines as they were, to look up what was near a place. */
export type Turns = Map<string, { at: Vec2; turn: number }[]>;
export function turnsOf(body: readonly Region[]): Turns {
  const m: Turns = new Map();
  for (const q of turning(body)) { const k = Math.floor(q.at[0]) + ',' + Math.floor(q.at[1]), l = m.get(k); if (l) l.push(q); else m.set(k, [q]); }
  return m;
}

/** Places where the outline turns more than it did anywhere close by: new nicks and kinks. */
export function newNicks(next: readonly Region[], was: Turns, m: RoughLines): Region[] {
  // An end that is made round turns by half a circle, however even it is.
  const ends = m.stretches.flatMap((s) => [s.tip[0] ? s.c.mid[s.at[0]!]! : null, s.tip[1] ? s.c.mid[s.at[s.at.length - 1]!]! : null]).filter((q) => !!q), out: Region[] = [];
  for (const { at, turn } of turning(next)) {
    if (turn < 0.5 || (turn < 3.4 && ends.some((e) => Math.hypot(e[0] - at[0], e[1] - at[1]) < 1.5))) continue;
    let before = 0;
    const x = Math.floor(at[0]), y = Math.floor(at[1]);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of was.get(x + i + ',' + (y + j)) ?? []) if (o.turn > before && Math.hypot(o.at[0] - at[0], o.at[1] - at[1]) < 0.9) before = o.turn;
    if (turn > before + 0.15) out.push({ outer: disc(at, 0.3, 0.05), holes: [] });
  }
  return out.length ? union(out, []) : out;
}

/** What stays of the shapes beside the stretches. Crumbs of lumps beside a line go with it. */
function without(body: Region[], list: readonly Stretch[]): Region[] {
  if (!list.length) return body;
  const near = union(list.flatMap((s) => s.near), []);
  return difference(body, list.flatMap((s) => s.off)).filter((g) => regionArea(g) > 0.5 || totalArea(difference([g], near)) > 1e-4);
}

/** Where a line ends, its direction there, and how far its ink goes on. */
export function endOf(P: readonly Vec2[], first: boolean, r: number, usual: number, edges: Edges): { o: Vec2; d: Vec2; far: number } {
  const e = first ? 0 : P.length - 1, inner = first ? Math.min(P.length - 1, 5) : Math.max(0, P.length - 6), o = P[e]!, d = unit(o[0] - P[inner]![0], o[1] - P[inner]![1]);
  const out = (q: Vec2) => [-0.4, 0, 0.4].map((s) => edges.cast([q[0] - d[1] * r * s, q[1] + d[0] * r * s], d, 4 * usual + 0.3)).sort((a, b) => a - b)[1]!;
  // The point itself may lie past the end of the ink already.
  const back = Math.min(1.5 * usual, 0.5 * STEP * P.length), past = out([o[0] - d[0] * back, o[1] - d[1] * back]) - back;
  return { o, d, far: past < 0 ? past : out(o) };
}

/** The shapes with their rough stretches evener: `amount` from 0 to 1. `sag`: how far straight pieces may lie off the curves (mm). `parts`: the part of the amount for each stretch, 0 to leave it as it was. */
export function drawnEven(m: RoughLines, amount: number, minWidthMm: number, sag = 0.006, parts?: readonly number[]): Region[] {
  const left = parts?.some((x) => !x), list = m.stretches.flatMap((s, i) => { const part = parts?.[i] ?? 1; return part ? [{ s, by: amount * part }] : []; });
  if (!list.length || !(amount > 0)) return m.body;
  const lines = new Map<Course, Map<number, { p: Vec2[]; h: number[] }>>(), least = minWidthMm / 2 + 0.01;
  const ink = list.flatMap(({ s, by }): Region[] => {
    const { c, all, tip } = s;
    const known = lines.get(c) ?? new Map<number, { p: Vec2[]; h: number[] }>(), line = known.get(by) ?? evenLine(c, by);
    lines.set(c, known.set(by, line));
    const P = s.at.map((k) => line.p[k]!), H = s.at.map((k) => Math.max(line.h[k]!, least)), n = P.length;
    const way = P.map((_, i) => direction(P, i, all));
    // Where the line would come too near to something else it moves to its other side.
    const over = ([0, 1] as const).map((side) => {
      const e = side ? s.right : s.left, k = side ? -1 : 1;
      const v = P.map((q, i) => { const d = way[i]!, x = (q[0] - e[i]![0]) * -d[1] * k + (q[1] - e[i]![1]) * d[0] * k + H[i]!; return Math.max(0, x - s.room[side][i]!); });
      if (!v.some((x) => x > 0.01)) return null;
      const w = Math.round(0.5 / STEP), high = v.map((_, i) => { let x = 0; for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) x = Math.max(x, v[j]!); return x; });
      return evenOut([high], P.map(() => 1), P.map(() => 0.35), all, false)[0]!;
    });
    if (over[0] || over[1]) P.forEach((q, i) => { const a = Math.max(0, over[0]?.[i] ?? 0), b = Math.max(0, over[1]?.[i] ?? 0), d = way[i]!, x = b - a; H[i] = Math.max(Math.min(H[i]!, line.h[s.at[i]!]!), H[i]! - Math.min(a, b)); P[i] = [q[0] - d[1] * x, q[1] + d[0] * x]; });
    const L: Vec2[] = [], R: Vec2[] = [], caps: Ring[] = [];
    P.forEach((q, i) => {
      const d = way[i]!, h = H[i]!, a = s.share[i]! * Math.min(1, 4 * by), x = s.left[i]!, y = s.right[i]!;
      L.push([x[0] + (q[0] - d[1] * h - x[0]) * a, x[1] + (q[1] + d[0] * h - x[1]) * a]);
      R.push([y[0] + (q[0] + d[1] * h - y[0]) * a, y[1] + (q[1] - d[0] * h - y[1]) * a]);
    });
    let i0 = 0, i1 = n - 1;
    for (const first of [true, false]) if (tip[first ? 0 : 1]) {
      // As long as the line was, with a round end.
      const e = first ? 0 : n - 1, r = H[e]!, { o, d, far } = endOf(P, first, r, c.usual, m.edges), on = Math.min(far, 3 * c.usual) - r, to: Vec2 = [o[0] + d[0] * on, o[1] + d[1] * on];
      if (on < 0) while (i1 - i0 > 4) { const q = P[first ? i0 : i1]!; if ((q[0] - to[0]) * d[0] + (q[1] - to[1]) * d[1] < 0) break; if (first) i0++; else i1--; }
      const k = first ? i0 : i1, s1 = first ? 1 : -1, pair: Ring = [[to[0] + d[1] * r * s1, to[1] - d[0] * r * s1], [to[0] - d[1] * r * s1, to[1] + d[0] * r * s1]];
      caps.push(disc(to, r, sag), ...quads([L[k]!, pair[first ? 1 : 0]!], [R[k]!, pair[first ? 0 : 1]!], false));
    }
    const l = L.slice(i0, i1 + 1), r = R.slice(i0, i1 + 1), few = thinned(l, r, sag);
    return ringsToRegions([...quads(few.map((i) => l[i]!), few.map((i) => r[i]!), all), ...caps], FillRule.NonZero);
  });
  // The rest of a hair whose foot went is a speck now.
  const next = union(left ? without(m.body, list.map((x) => x.s)) : m.rest, ink), specks = next.filter((g) => regionArea(g) < SPECK);
  return specks.length ? next.filter((g) => regionArea(g) >= SPECK || touching(m.body, [g], 1e-6).some((x) => regionArea(x) < SPECK)) : next;
}

/** The middle and the half width of a line, evened out over a length that grows with `amount`. */
function evenLine(c: Course, amount: number): { p: Vec2[]; h: number[] } {
  const n = c.at.length, w = 2 * c.usual, light = 0.3 * c.usual + 0.1, most = Math.max(light, REACH * w * amount);
  const xs = c.mid.map((q) => q[0]), ys = c.mid.map((q) => q[1]), near = evenOut([xs, ys], c.sure, c.mid.map(() => light), c.closed, true);
  // Where the line itself curls, a shorter length: it may not cut its own bends.
  let reach = c.mid.map(() => most), far = near;
  for (let k = 0; k < 4; k++) {
    far = evenOut([xs, ys], c.sure, reach, c.closed, true);
    const off = far[0]!.map((x, i) => (c.sure[i] ? Math.hypot(x - near[0]![i]!, far[1]![i]! - near[1]![i]!) : 0));
    if (!off.some((d) => d > 0.3 * w)) break;
    const cut = reach.map((r, i) => (off[i]! > 0.22 * w ? Math.max(light, 0.55 * r) : r)), z = Math.ceil(most / STEP);
    reach = cut.map((_, i) => { let v = Infinity; for (let j = -z; j <= z; j += 2) { const q = c.closed ? (((i + j) % n) + n) % n : i + j; if (q >= 0 && q < n) v = Math.min(v, cut[q]! + 0.35 * Math.abs(j) * STEP); } return v; });
  }
  // The ends of a line count for little, so that it ends as thick as it runs.
  const total = n * STEP, tail = Math.min(0.3 * total, Math.max(1.1, 1.3 * w)), less = 1 - 0.98 * Math.min(1, 1.5 * amount);
  const last = c.sure.map((_, i) => (c.free[0] && i * STEP < tail) || (c.free[1] && (n - 1 - i) * STEP < tail)), own = c.sure.map((s, i) => (last[i] ? s * less : s));
  const h = evenOut([c.half], own, reach.map((r) => 1.3 * r), c.closed, false)[0]!.map((v, i) => Math.max(0.4 * c.usual, Math.min(v, (last[i] ? 1.2 : 1.7) * c.usual)));
  const p = far[0]!.map((x, i): Vec2 => [x, far[1]![i]!]);
  // In a thick end the middle runs off into one of its corners: there the line goes straight on.
  const z = Math.round(Math.min(0.2 * total, 2.4 * c.usual) / STEP), a = Math.min(1, 1.5 * amount);
  for (const first of [true, false]) if (c.free[first ? 0 : 1] && z > 2 && c.half.some((v, i) => (first ? i : n - 1 - i) < z && v > 1.25 * c.usual)) {
    const at = (k: number) => (first ? k : n - 1 - k), o = p[at(z)]!, before = p[at(Math.min(n - 1, z + 12))]!, d = unit(o[0] - before[0], o[1] - before[1]);
    for (let k = 0; k < z; k++) { const q = p[at(k)]!, s = (z - k) * STEP; p[at(k)] = [q[0] + (o[0] + d[0] * s - q[0]) * a, q[1] + (o[1] + d[1] * s - q[1]) * a]; }
  }
  return { p, h };
}

/** The samples that are needed for both edges to stay within `sag` of their curves. */
function thinned(L: readonly Vec2[], R: readonly Vec2[], sag: number): number[] {
  const keep = new Set([0, L.length - 1]), stack: [number, number][] = [[0, L.length - 1]];
  const off = (p: readonly Vec2[], a: number, b: number, i: number) => {
    const u = p[a]!, v = p[b]!, q = p[i]!, dx = v[0] - u[0], dy = v[1] - u[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((q[0] - u[0]) * dx + (q[1] - u[1]) * dy) / l)) : 0;
    return Math.hypot(q[0] - u[0] - dx * t, q[1] - u[1] - dy * t);
  };
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let most = sag, at = -1;
    for (let i = a + 1; i < b; i++) { const d = Math.max(off(L, a, b, i), off(R, a, b, i)); if (d > most) { most = d; at = i; } }
    if (at < 0 && (b - a) * STEP > 2) at = (a + b) >> 1;
    if (at > 0) { keep.add(at); stack.push([a, at], [at, b]); }
  }
  return [...keep].sort((a, b) => a - b);
}

/** One four-sided piece after another: a line that crosses or folds over itself stays filled. */
export function quads(L: readonly Vec2[], R: readonly Vec2[], closed: boolean): Ring[] {
  const n = L.length, out: Ring[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n;
    for (const t of [[L[i]!, R[i]!, R[j]!], [L[i]!, R[j]!, L[j]!]]) {
      const a = (t[1]![0] - t[0]![0]) * (t[2]![1] - t[0]![1]) - (t[1]![1] - t[0]![1]) * (t[2]![0] - t[0]![0]);
      if (Math.abs(a) > 1e-9) out.push(a > 0 ? t : [t[2]!, t[1]!, t[0]!]);
    }
  }
  return out;
}
const box = (o: Vec2, d: Vec2, from: number, to: number, half: number): Ring => [[from, -half], [to, -half], [to, half], [from, half]].map(([x, y]): Vec2 => [o[0] + d[0] * x! - d[1] * y!, o[1] + d[1] * x! + d[0] * y!]);
export function disc(p: Vec2, r: number, sag: number): Ring {
  const n = Math.max(12, Math.ceil(Math.PI / Math.acos(Math.max(0, 1 - sag / Math.max(r, 2 * sag)))));
  return Array.from({ length: n }, (_, i): Vec2 => [p[0] + r * Math.cos((2 * Math.PI * i) / n), p[1] + r * Math.sin((2 * Math.PI * i) / n)]);
}


