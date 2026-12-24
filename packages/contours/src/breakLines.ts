/**
 * Ungroup for a line drawing (W-68): one shape taken apart where its lines cross or meet, into the
 * lines, rings and filled areas a person would have drawn.
 *
 * The middle of every line shows where lines meet. Beside each meeting place the lines are cut
 * straight across, and the place itself is shared out: a line that runs on through it keeps its two
 * edges across it, and a line that ends there gets a round end that reaches into the other one. So
 * the pieces lie a little over each other, together they are the shape as it was, and each has clean
 * ends when it is alone.
 */
import { chains, skeleton } from './centreline';
import { bounds, difference, intersection, offset, opening, regionArea, rect, ringArea, strokePolylines, totalArea, union } from './clip';
import { edt, rasterize } from './medial';
import { direction, Edges, resampled } from './middle';
import { pointInRing } from './stamp';
import type { Region, Ring, Vec2 } from './types';

/** Raster the middles are found on (mm): fine in a small shape, and about this many cells along a large one. */
const FINEST = 0.04, COARSEST = 0.08, CELLS = 700;
/** Wider than this is a filled area, never a line (mm); so is a part this many times as wide as the usual line. */
const WIDEST_LINE = 3, AREA_TIMES = 2.5;
/** Distance between the samples along a middle; half the width of the cut between two parts, and of the strip that closes it again (mm). */
const STEP = 0.06, CUT = 0.0015, GLUE = 0.004;
/** Points this near a corner of the outline are that corner (mm). */
const SNAP = 0.0045;
/** A hair shorter than this (mm) does not show. */
const HAIR = 0.06;
/** This near an edge of the outline is on it; the side of the squares the edges are looked up in (mm). */
const ON_EDGE = 6e-4, EDGE_CELL = 0.5;
/** How full the round of an end is tried: full first, flatter where there is no room. */
const ROOMS = [1, 0.9, 0.8, 0.65, 0.5];
/** A line runs on through a meeting place when it bends less than this there (degrees, with the marks for a kink and for another thickness). */
const RUNS_ON = 48;
/** The same for lines that close to a ring. */
const RING_RUNS_ON = 65;
/** ... and for two lines that cross at so small an angle that they share a stretch. */
const SLANT = 25;
const DEG = 180 / Math.PI;

const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const between = (a: Vec2, b: Vec2, t = 0.5): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const unit = (a: Vec2, b: Vec2): Vec2 => { const l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const turn = (u: Vec2, v: Vec2) => Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * DEG;
const middle = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1] ?? 0;
const inside = (p: Vec2, g: Region) => pointInRing(p, g.outer) && !g.holes.some((h) => pointInRing(p, h));
const size = (g: Region) => { const b = bounds([g])!; return Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1]); };

/** Things that belong together, by number. */
class Sets {
  private readonly up: number[] = [];
  find(k: number): number { let r = k; while ((this.up[r] ?? r) !== r) r = this.up[r]!; return r; }
  join(a: number, b: number) { this.up[this.find(b)] = this.find(a); }
}

interface Branch { a: number; b: number; p: Vec2[] }
/** One end of a branch at a meeting place, and the cut across it there. */
interface Arm {
  branch: number;
  /** At the start of the branch, or at its end. */
  first: boolean;
  /** The cut, seen from the meeting place: its middle, its two ends, the way out and how its edges run. */
  at: Vec2; left: Vec2; right: Vec2; out: Vec2; alongLeft: Vec2; alongRight: Vec2;
  width: number;
  /** Whether the line is as wide there as further on. */
  clear: boolean;
  /** How much the line turns further out (degrees per mm, to the left). */
  bend: number;
  /** Where on the branch, and its middle from the cut into the meeting place. */
  index: number;
  way: Vec2[];
}
interface Meeting { points: Vec2[]; arms: Arm[]; pairs: [number, number][] }

/** Middles of the lines, with their meeting places. */
function network(lines: Region[], reach: (p: Vec2) => number, least: number, x0: number, y0: number, px: number, nx: number, ny: number): { branches: Branch[]; points: Map<number, Vec2[]> } {
  const mask = new Uint8Array(nx * ny);
  rasterize(lines, x0, y0, px, nx, ny, mask);
  const at = (i: number): Vec2 => [x0 + (i % nx + 0.5) * px, y0 + (Math.floor(i / nx) + 0.5) * px];
  const graph = skeleton(mask, nx), degree = new Map([...graph].map(([k, v]) => [k, v.size]));
  const sets = new Sets(), points = new Map<number, Vec2[]>();
  let branches: Branch[] = [];
  for (const c of chains(graph)) {
    const a = c[0]!, b = c[c.length - 1]!;
    if (a === b && degree.get(a) === 2) continue; // a ring that meets nothing
    for (const k of [a, b]) if (!points.has(k)) points.set(k, [at(k)]);
    branches.push({ a, b, p: c.map(at) });
  }
  const known = new WeakMap<Vec2[], { long: number; half: number }>();
  const of = (p: Vec2[]) => { let k = known.get(p); if (!k) known.set(p, (k = { long: p.reduce((s, q, i) => (i ? s + dist(q, p[i - 1]!) : 0), 0), half: middle(p.map(reach)) })); return k; };
  const long = (p: Vec2[]) => of(p).long;
  const wide = (k: number) => Math.max(least, ...points.get(k)!.map(reach));
  const count = () => { const n = new Map<number, number>(); for (const e of branches) for (const k of [e.a, e.b]) n.set(k, (n.get(k) ?? 0) + 1); return n; };
  const rename = () => { for (const e of branches) { e.a = sets.find(e.a); e.b = sets.find(e.b); } };
  for (;;) {
    const n = count();
    // Two meeting places hardly apart are one: lines that cross meet twice on a raster.
    const near = branches.find((e) => e.a !== e.b && n.get(e.a)! > 2 && n.get(e.b)! > 2 && long(e.p) < 0.9 * Math.min(wide(e.a), wide(e.b)));
    if (near) {
      points.set(near.a, [...points.get(near.a)!, ...points.get(near.b)!, near.p[near.p.length >> 1]!]);
      sets.join(near.a, near.b);
      branches = branches.filter((e) => e !== near);
      rename();
      continue;
    }
    // A loop within a meeting place, and a stub shorter than about its own width, belong to the line they are on.
    const stub = branches.map((e) => {
      const tip = n.get(e.a) === 1 ? e.a : n.get(e.b) === 1 ? e.b : -1, foot = tip === e.a ? e.b : e.a;
      if (e.a === e.b) return { e, out: long(e.p) < 2 * wide(e.a) ? 0 : Infinity };
      if (tip < 0 || n.get(foot)! < 3) return { e, out: Infinity };
      const r = wide(foot), t = reach(points.get(tip)![0]!), out = long(e.p) + t - r;
      return { e, out: out < 0.9 * r || out < Math.max(2.2 * of(e.p).half, 2.75 * least) || (t < 0.45 * r && out < 2 * r) ? out : Infinity };
    }).sort((p, q) => p.out - q.out)[0];
    if (stub && stub.out < Infinity) { branches = branches.filter((e) => e !== stub.e); continue; }
    // Where only two are left the line runs on.
    const two = [...n].find(([k, c]) => c === 2 && branches.filter((e) => e.a === k || e.b === k).length === 2)?.[0];
    if (two === undefined) break;
    const [f, g] = branches.filter((e) => e.a === two || e.b === two) as [Branch, Branch];
    const one = f.b === two ? f.p : [...f.p].reverse(), rest = g.a === two ? g.p : [...g.p].reverse();
    branches = [...branches.filter((e) => e !== f && e !== g), { a: f.b === two ? f.a : f.b, b: g.a === two ? g.b : g.a, p: [...one, ...rest] }];
  }
  return { branches, points };
}

/** The edge of a line from one cut to the next, as a smooth curve. */
function across(p: Vec2, u: Vec2, q: Vec2, v: Vec2): Vec2[] {
  const k = dist(p, q) / 3, a: Vec2 = [p[0] + u[0] * k, p[1] + u[1] * k], b: Vec2 = [q[0] - v[0] * k, q[1] - v[1] * k];
  return Array.from({ length: 17 }, (_, i) => {
    const t = i / 16, s = 1 - t, w = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t] as const;
    return [w[0] * p[0] + w[1] * a[0] + w[2] * b[0] + w[3] * q[0], w[0] * p[1] + w[1] * a[1] + w[2] * b[1] + w[3] * q[1]];
  });
}

/** How much a line would have to bend, kink and change its thickness to run from one arm on into the other (degrees). */
function effort(a: Arm, b: Arm): number {
  const w = (a.width + b.width) / 2, gap = dist(a.at, b.at), back: Vec2 = [-a.out[0], -a.out[1]];
  const uneven = 25 * Math.abs(Math.log(a.width / b.width));
  if (gap < 0.3 * w) return Math.abs(turn(back, b.out)) + uneven;
  const way = unit(a.at, b.at), one = turn(back, way), two = turn(way, b.out);
  // A line that is curved on both sides goes on in that curve.
  const curve = Math.max(-25, Math.min(25, ((b.bend - a.bend) / 2) * gap)), bent = Math.sign(b.bend) === Math.sign(-a.bend) ? curve : 0;
  return Math.min(Math.abs(one + two), Math.abs(one + two - bent)) + 0.7 * Math.abs(one - two) + uneven;
}

const quad = (l: Vec2, r: Vec2, half: number, past = 0): Region => {
  const u = unit(l, r), n: Vec2 = [-u[1] * half, u[0] * half], a: Vec2 = [l[0] - u[0] * past, l[1] - u[1] * past], b: Vec2 = [r[0] + u[0] * past, r[1] + u[1] * past];
  return { outer: [[a[0] - n[0], a[1] - n[1]], [b[0] - n[0], b[1] - n[1]], [b[0] + n[0], b[1] + n[1]], [a[0] + n[0], a[1] + n[1]]], holes: [] };
};

/** A hole no larger than the highlight of an eye. */
const isSmall = (h: Ring, widest: number) => Math.abs(ringArea(h)) < 0.35 * Math.PI * widest * widest;

/** The filled areas of a shape, and the lines on them. */
function apart(shape: Region, widest: number): { areas: Region[]; lines: Region[] } {
  const r = widest / 2, whole = regionArea(shape);
  // The highlight of an eye does not make lines of what is round it.
  const small = shape.holes.filter((h) => isSmall(h, widest)).map((h): Region => ({ outer: [...h].reverse(), holes: [] }));
  const thick = opening(small.length ? union([shape], small) : [shape], r, 0.01);
  if (!thick.length) return { areas: [], lines: [shape] };
  if (totalArea(thick) > 0.8 * whole && !shape.holes.length) return { areas: [shape], lines: [] };
  const shut = small.length ? thick.filter((t) => totalArea(intersection([t], small)) < 0.15 * regionArea(t)) : thick;
  if (!shut.length) return { areas: [], lines: [shape] };
  const far = offset(shut, 1.5 * r, 0.02);
  const lines = difference([shape], shut).filter((x) => totalArea(difference([x], far)) > 0.02);
  return lines.length ? { areas: difference([shape], lines).filter((g) => regionArea(g) > 1e-3), lines } : { areas: [shape], lines };
}

/** The shape's lines, rings and filled areas, largest first; only the shape itself when there is nothing to take apart. */
export function breakLines(shape: Region): Region[] {
  const body = [shape], b = bounds(body);
  if (!b) return body;
  const w = b.max[0] - b.min[0], h = b.max[1] - b.min[1], px = Math.max(FINEST, Math.min(COARSEST, Math.sqrt(w * h) / CELLS), Math.sqrt(w * h) / 1500);
  const x0 = b.min[0] - 2 * px, y0 = b.min[1] - 2 * px, nx = Math.ceil(w / px) + 5, ny = Math.ceil(h / px) + 5, mask = new Uint8Array(nx * ny);
  rasterize(body, x0, y0, px, nx, ny, mask);
  const off = new Uint8Array(mask.length);
  for (let k = 0; k < off.length; k++) off[k] = 1 - mask[k]!;
  const { d2 } = edt(off, nx, ny);
  const reach = (p: Vec2) => Math.max(px / 2, Math.sqrt(d2[Math.floor((p[1] - y0) / px) * nx + Math.floor((p[0] - x0) / px)] ?? 0) * px - px / 2);
  // Half the usual width: as far from both edges as it gets, all along the lines.
  const ridge: number[] = [];
  const top = (k: number, by: number) => { const d = d2[k]!; return d >= d2[k - by]! && d >= d2[k + by]! && d > d2[k - 3 * by]! && d > d2[k + 3 * by]!; };
  for (let j = 3; j < ny - 3; j += 2) for (let k = j * nx, end = k + nx; k < end; k++) if (d2[k]! >= 4 && (top(k, 1) || top(k, nx))) ridge.push(d2[k]!);
  const usual = 2 * (Math.sqrt(middle(ridge)) * px - px / 2);
  const widest = Math.min(WIDEST_LINE, Math.max(AREA_TIMES * usual, 1.2));
  const { areas, lines } = shape.holes.some((x) => isSmall(x, widest)) || Math.sqrt(d2.reduce((m, v) => (v > m ? v : m), 0)) * px > widest / 2 - px ? apart(shape, widest) : { areas: [], lines: body };
  if (!lines.length) return body;

  const edges = new Edges(body), net = network(lines, reach, 0.4 * usual, x0, y0, px, nx, ny);
  let meetings: Meeting[], branches: Branch[], paths: Vec2[][], cutAt: Map<string, number>;
  for (;;) {
    ({ meetings, branches, paths, cutAt } = meet(net, edges, reach));
    // Two places so near each other that no line can be seen between them are one.
    // So are the two ends of the stretch that two lines share where they cross at a slant.
    const blurred = branches.findIndex((e, i) => {
      if (e.a === e.b || e.p.length * px > 6 * usual) return false;
      const own = meetings.filter((m) => m.arms.some((x) => x.branch === i));
      if (own.length < 2) return false;
      if (e.p.length * px < 4 * usual && own.every((m) => !m.arms.find((x) => x.branch === i)!.clear)) return true;
      const [one, two] = own.map((m) => m.arms.filter((x) => x.branch !== i)) as [Arm[], Arm[]];
      if (one.length !== 2 || two.length !== 2) return false;
      const cross = (k: number) => Math.max(effort(one[0]!, two[k]!), effort(one[1]!, two[1 - k]!));
      return Math.min(cross(0), cross(1)) < SLANT;
    });
    if (blurred < 0) break;
    const { a, b, p } = branches[blurred]!;
    net.points.set(a, [...net.points.get(a)!, p[p.length >> 1]!, ...net.points.get(b)!]);
    net.branches = branches.filter((_, i) => i !== blurred).map((e) => ({ a: e.a === b ? a : e.a, b: e.b === b ? a : e.b, p: e.p }));
  }
  for (const ring of rings(meetings)) if (ring.every(({ m, i, j }) => !m.pairs.some((q) => q.includes(i) || q.includes(j)))) for (const { m, i, j } of ring) m.pairs.push([i, j]);
  for (const { arms, pairs } of meetings) {
    const all = arms.flatMap((_, i) => arms.slice(i + 1).map((_, j) => ({ i, j: i + 1 + j, cost: effort(arms[i]!, arms[i + 1 + j]!) }))).sort((p, q) => p.cost - q.cost);
    for (const { i, j, cost } of all) if (cost < RUNS_ON && !pairs.some((q) => q.includes(i) || q.includes(j))) pairs.push([i, j]);
  }
  const sets = new Sets();
  for (const m of meetings) for (const [i, j] of m.pairs) sets.join(m.arms[i]!.branch, m.arms[j]!.branch);
  // What is left shorter than it is wide between two meeting places is no line of its own.
  branches.forEach((_, i) => {
    const mine = meetings.flatMap((m) => m.arms.map((arm, k) => ({ m, k, arm })).filter((x) => x.arm.branch === i));
    if (branches.some((_, j) => j !== i && sets.find(j) === sets.find(i)) || !mine.length) return;
    const p = paths[i]!, seen = p.length * STEP - reach(p[0]!) - (mine.length > 1 ? reach(p[p.length - 1]!) : 0);
    if (seen >= 0.8 * mine[0]!.arm.width) return;
    const best = mine.flatMap(({ m, k, arm }) => m.arms.map((other, j) => ({ j, other, cost: j === k ? Infinity : effort(arm, other) }))).sort((p, q) => p.cost - q.cost)[0]!;
    if (best.cost < Infinity) sets.join(best.other.branch, i);
  });

  // The shape in parts: along the lines, and the meeting places between them.
  const cuts = meetings.flatMap((m) => m.arms.map((a) => quad(a.left, a.right, CUT, 0.01)));
  const parts = cuts.length ? difference(lines, cuts) : lines, boxes = parts.map((g) => bounds([g])!);
  const partAt = (p: Vec2) => parts.findIndex((g, i) => { const q = boxes[i]!; return p[0] >= q.min[0] && p[0] <= q.max[0] && p[1] >= q.min[1] && p[1] <= q.max[1] && inside(p, g); });
  const pieces = new Map<number, Region[]>(), give = (branch: number, rs: Region[]) => { const k = sets.find(branch); pieces.set(k, [...(pieces.get(k) ?? []), ...rs]); };
  const owner = new Map<number, number>(), places = meetings.map((m) => ({ m, core: -1 }));
  for (const x of places) for (const p of x.m.points) { const k = partAt(p); if (k >= 0) { x.core = k; break; } }
  const cores = new Set(places.map((x) => x.core));
  branches.forEach((_, i) => {
    const from = cutAt.get(`${i}true`) ?? 0, to = cutAt.get(`${i}false`) ?? paths[i]!.length - 1;
    if (to <= from) return;
    const k = partAt(paths[i]![(from + to) >> 1]!);
    if (k < 0) return;
    if (owner.has(k)) sets.join(owner.get(k)!, i);
    else owner.set(k, i);
  });
  // A place whose cuts did not come free stays with the lines it hangs on.
  for (const x of places) if (x.core >= 0 && (owner.has(x.core) || places.some((y) => y !== x && y.core === x.core))) for (const a of x.m.arms) sets.join(owner.get(x.core) ?? x.m.arms[0]!.branch, a.branch);
  for (const [k, i] of owner) give(i, [parts[k]!]);

  for (const { m, core } of places) {
    if (core < 0) continue;
    const together = sets.find(m.arms[0]!.branch), strips = m.arms.map((a) => quad(a.left, a.right, GLUE));
    // The shape near here only: that is all these ends can reach.
    const spot = bounds([parts[core]!])!, wide = 2 * Math.max(...m.arms.map((a) => a.width));
    const here = intersection([rect(spot.min[0] - wide, spot.min[1] - wide, spot.max[0] + wide, spot.max[1] + wide)], body), glue = strips.map((q) => intersection([q], here));
    if (owner.has(core) || m.arms.every((a) => sets.find(a.branch) === together)) { give(together, [parts[core]!, ...glue.flat()]); continue; }
    const place = union([parts[core]!], glue.flat()), got = m.arms.map((): Region[] => []), through = new Map<number, number>();
    for (const [i, j] of m.pairs) {
      const a = m.arms[i]!, c = m.arms[j]!, back = (v: Vec2): Vec2 => [-v[0], -v[1]];
      got[i] = intersection([{ outer: [...across(a.right, back(a.alongRight), c.left, c.alongLeft), ...across(a.left, back(a.alongLeft), c.right, c.alongRight).reverse()], holes: [] }], place);
      through.set(i, j).set(j, i);
    }
    m.arms.forEach((a, i) => { if (!through.has(i)) got[i] = intersection(endIn(a, m, reach), here); });
    const more = m.arms.map((): Region[] => []);
    // What is left, such as the round corners between two lines, goes to the line that ends there.
    const taken = got.flat(), centre = middleOfArms(m.arms), angle = (p: Vec2) => Math.atan2(p[1] - centre[1], p[0] - centre[0]);
    const order = m.arms.map((a, i) => ({ i, at: angle(a.at) })).sort((p, q) => p.at - q.at);
    for (const x of taken.length ? difference([parts[core]!], taken) : [parts[core]!]) {
      const q = bounds([x])!, at = angle([(q.min[0] + q.max[0]) / 2, (q.min[1] + q.max[1]) / 2]);
      const after = Math.max(0, order.findIndex((o) => o.at > at)), one = order[after]!.i, two = order[(after + order.length - 1) % order.length]!.i;
      const near = offset([x], 0.03, 0.01), touch = (i: number) => totalArea(intersection(near, [...got[i]!, ...(through.has(i) ? got[through.get(i)!]! : []), ...glue[i]!]));
      const a = touch(one), c = touch(two), pick = through.has(one) === through.has(two) ? (a >= c ? one : two) : through.has(one) ? (c > 0.3 * a ? two : one) : a > 0.3 * c ? one : two;
      more[pick]!.push(x);
    }
    m.arms.forEach((a, i) => give(a.branch, [...glue[i]!, ...(through.has(i) ? [...got[i]!, ...(more[i]!.length ? intersection(offset(more[i]!, GLUE, 0.002), here) : [])] : foot(a, got[i]!, more[i]!, here))]));
  }

  const done = [...pieces.values()].map((rs) => union(rs, []));
  // Parts of the lines without a middle of their own (dots on a raster) and areas are pieces themselves.
  parts.forEach((g, k) => { if (!owner.has(k) && !cores.has(k)) done.push([g]); });
  if (areas.length) reachInto(done, areas, body);
  return settled([...done, ...areas.map((g) => [g])], shape, usual);
}

interface Turn { m: Meeting; i: number; j: number }
/**
 * Lines that close to a ring, the evenest first: round every space between the lines, and round the
 * whole, as long as they run on at each meeting place. A ring another line leaves along its edge stays a ring this way.
 */
function rings(meetings: readonly Meeting[]): Turn[][] {
  const at = new Map<string, { m: Meeting; i: number }>(), order = new Map<Meeting, number[]>();
  for (const m of meetings) {
    const c = middleOfArms(m.arms);
    order.set(m, m.arms.map((a, i) => ({ i, at: Math.atan2(a.at[1] - c[1], a.at[0] - c[0]) })).sort((p, q) => p.at - q.at).map((x) => x.i));
    m.arms.forEach((a, i) => at.set(`${a.branch}${a.first}`, { m, i }));
  }
  // A line with a loose end closes nothing.
  for (const [m, list] of order) order.set(m, list.filter((i) => at.has(`${m.arms[i]!.branch}${!m.arms[i]!.first}`)));
  const seen = new Set<Arm>(), found: { ring: Turn[]; cost: number }[] = [];
  for (const m of meetings) m.arms.forEach((start, k) => {
    const ring: Turn[] = [];
    let now: { m: Meeting; i: number } | undefined = { m, i: k }, cost = 0;
    // Out along an arm, and at the other end on into the next one round.
    while (now && !seen.has(now.m.arms[now.i]!)) {
      const a: Arm = now.m.arms[now.i]!, there = at.get(`${a.branch}${!a.first}`);
      seen.add(a);
      if (!there) return;
      const list = order.get(there.m)!, j = list[(list.indexOf(there.i) + 1) % list.length]!, on = effort(there.m.arms[there.i]!, there.m.arms[j]!);
      cost = Math.max(cost, on);
      ring.push({ m: there.m, i: there.i, j });
      now = { m: there.m, i: j };
    }
    const ends = ring.flatMap((t) => [t.m.arms[t.i]!, t.m.arms[t.j]!]);
    if (now?.m.arms[now.i] === start && cost < RING_RUNS_ON && new Set(ends).size === ends.length) found.push({ ring, cost });
  });
  return found.sort((p, q) => p.cost - q.cost).map((x) => x.ring);
}

/** The meeting places with the cuts across every line that comes in. */
function meet({ branches, points }: { branches: Branch[]; points: Map<number, Vec2[]> }, edges: Edges, reach: (p: Vec2) => number): { meetings: Meeting[]; branches: Branch[]; paths: Vec2[][]; cutAt: Map<string, number> } {
  const ends = new Map<number, { branch: number; first: boolean }[]>(), meetings: Meeting[] = [], cutAt = new Map<string, number>();
  branches.forEach((e, branch) => { for (const first of [true, false]) { const k = first ? e.a : e.b; ends.set(k, [...(ends.get(k) ?? []), { branch, first }]); } });
  const paths = branches.map((e) => {
    const p = resampled(e.p, false), k = Math.round(0.15 / STEP);
    return p.map((_, i): Vec2 => { const m = Math.min(k, i, p.length - 1 - i), near = p.slice(i - m, i + m + 1); return [near.reduce((s, q) => s + q[0], 0) / near.length, near.reduce((s, q) => s + q[1], 0) / near.length]; });
  });
  const arm = new Map<string, Arm>();
  branches.forEach((e, branch) => {
    const path = paths[branch]!, back = [...path].reverse(), n = path.length, two = ends.get(e.a)!.length > 2 && ends.get(e.b)!.length > 2;
    let one = armOf(path, branch, true, edges, reach, two), other = armOf(back, branch, false, edges, reach, two);
    // On a short line between two meeting places the two cuts are one, where it is narrowest.
    if (two && one.index > n - 1 - other.index) {
      const at = one.width <= other.width ? one.index : n - 1 - other.index;
      one = armOf(path, branch, true, edges, reach, two, at);
      other = armOf(back, branch, false, edges, reach, two, n - 1 - at);
    }
    arm.set(`${branch}true`, one).set(`${branch}false`, other);
  });
  for (const [k, list] of ends) {
    if (list.length < 3) continue;
    const arms = list.map(({ branch, first }) => {
      const path = paths[branch]!, own = arm.get(`${branch}${first}`)!;
      cutAt.set(`${branch}${first}`, first ? own.index : path.length - 1 - own.index);
      return own;
    });
    meetings.push({ points: points.get(k)!, arms, pairs: [] });
  }
  return { meetings, branches, paths, cutAt };
}

const middleOfArms = (arms: readonly Arm[]): Vec2 => [arms.reduce((s, a) => s + a.at[0], 0) / arms.length, arms.reduce((s, a) => s + a.at[1], 0) / arms.length];

/** The round end of a line that stops at a meeting place, reaching into the line it stops on. */
function endIn(a: Arm, m: Meeting, reach: (p: Vec2) => number): Region[] {
  const way = [a.at, ...a.way], stop = way[way.length - 1]!, half = a.width / 2;
  // Past the meeting point only as far as the place is wide enough for the round end.
  const r = Math.min(half, Math.max(0.6 * half, 0.98 * Math.max(reach(stop), ...m.points.map(reach))));
  const start: Vec2 = [a.at[0] + a.out[0] * 0.01, a.at[1] + a.out[1] * 0.01];
  return strokePolylines([[start, ...(dist(start, stop) > 0.02 ? [stop] : [[a.at[0] - a.out[0] * 0.02, a.at[1] - a.out[1] * 0.02] as Vec2])]], 2 * r, [false], 'round', 'round');
}

/** The same end with the corners beside it that belong to it, without nicks between them. */
function foot(a: Arm, end: Region[], corners: Region[], body: Region[]): Region[] {
  if (!corners.length) return end;
  const all = union(end, intersection(offset(corners, GLUE, 0.002), body)), r = a.width / 2;
  // The line itself, a little way out, so that rounding leaves its cut alone.
  const line = quad(between(a.left, a.right, 0), a.right, 0.5 * r), wide = offset(union(all, [line]), 0.6 * r, 0.01);
  const even = offset(offset(wide, -0.95 * r, 0.01), 0.35 * r, 0.01);
  return union(all, intersection(even, body));
}

/** Where a line leaves a meeting place: the first cut across it that is about as wide as the line. */
function armOf(path: Vec2[], branch: number, first: boolean, edges: Edges, reach: (p: Vec2) => number, meets: boolean, at?: number): Arm {
  const n = path.length, step = n > 1 ? dist(path[1]!, path[0]!) || STEP : STEP, end = reach(path[0]!), known = new Map<number, { l: number; r: number; side: Vec2 }>();
  const half = middle(path.slice(Math.min(n - 1, Math.round(end / step))).map(reach)) || end, far = 6 * Math.max(half, 0.2);
  const cut = (i: number) => {
    let c = known.get(i);
    if (!c) {
      const d = direction(path, i, false, Math.max(3, Math.round((0.7 * half) / step))), side: Vec2 = [-d[1], d[0]];
      known.set(i, (c = { l: edges.cast(path[i]!, side, far), r: edges.cast(path[i]!, [-side[0], -side[1]], far), side }));
    }
    return c;
  };
  const width = (i: number) => { const c = cut(i); return c.l + c.r; };
  const last = Math.max(0, meets ? n - 2 : Math.round(0.8 * (n - 1))), from = Math.min(last, Math.round((1.5 * end) / step)), some: number[] = [];
  for (let i = from; i <= Math.min(n - 1, from + Math.round((5 * half) / step)); i += 2) some.push(width(i));
  const w = Math.min(middle(some), 2.6 * half);
  const fits = (i: number) => { const c = cut(Math.min(i, n - 1)); return c.l < 0.62 * w && c.r < 0.62 * w && c.l + c.r < 1.1 * w; };
  let index = at ?? Math.min(last, 2);
  while (at === undefined && index < last && !(fits(index) && fits(index + 2) && fits(index + 4))) index++;
  if (at === undefined && index === last && !fits(index)) { let best = index; for (let i = 1; i <= last; i++) if (width(i) < width(best)) best = i; index = best; }
  const edge = (i: number) => { const c = cut(i), p = path[i]!; return { l: [p[0] + c.side[0] * c.l, p[1] + c.side[1] * c.l] as Vec2, r: [p[0] - c.side[0] * c.r, p[1] - c.side[1] * c.r] as Vec2 }; };
  const e = edge(index), next = Math.min(n - 1, index + Math.max(3, Math.round((0.6 * w) / step))), f = edge(next), mid = between(e.l, e.r);
  const c = cut(index), forward: Vec2 = [c.side[1], -c.side[0]];
  const sound = next > index && fits(next), out = sound ? unit(mid, between(f.l, f.r)) : forward;
  const later = Math.min(n - 1, next + Math.max(3, Math.round((1.2 * w) / step))), g = edge(later);
  const bend = sound && later > next + 2 && fits(later) ? turn(out, unit(between(f.l, f.r), between(g.l, g.r))) / (dist(mid, between(g.l, g.r)) / 2) : 0;
  const along = (p: Vec2, q: Vec2) => { const u = unit(p, q); return sound && Math.abs(turn(out, u)) < 25 ? u : out; };
  return { branch, first, clear: fits(index), index, at: mid, left: e.l, right: e.r, out, alongLeft: along(e.l, f.l), alongRight: along(e.r, f.r), width: dist(e.l, e.r), bend, way: [path[0]!] };
}

/** Lines that stop at a filled area get a round end that reaches into it. */
function reachInto(lines: Region[][], areas: Region[], body: Region[]): void {
  lines.forEach((rs, i) => {
    const ends: Region[] = [];
    for (const x of intersection(rs, offset(areas, 0.03, 0.01))) {
      if (regionArea(x) < 1e-4) continue;
      const q = bounds([x])!, c: Vec2 = [(q.min[0] + q.max[0]) / 2, (q.min[1] + q.max[1]) / 2], r = Math.min(size(x) / 2, 0.75);
      const near = x.outer.reduce((m, p) => (dist(p, c) < dist(m, c) ? p : m));
      if (r > 0.05) ends.push({ outer: Array.from({ length: 48 }, (_, k): Vec2 => [near[0] + 0.96 * r * Math.cos((k * Math.PI) / 24), near[1] + 0.96 * r * Math.sin((k * Math.PI) / 24)]), holes: [] });
      ends.push(...offset([x], GLUE, 0.002));
    }
    if (ends.length) lines[i] = union(rs, intersection(ends, body));
  });
}

const meets = (a: Region, b: Region) => { const p = bounds([a])!, q = bounds([b])!; return p.min[0] <= q.max[0] && q.min[0] <= p.max[0] && p.min[1] <= q.max[1] && q.min[1] <= p.max[1]; };

/** One shape for each piece, nothing of the drawing lost, and no crumbs. */
function settled(pieces: Region[][], shape: Region, usual: number): Region[] {
  const body = [shape];
  const least = 0.15 * usual * usual, whole: Region[] = [];
  for (const rs of pieces) {
    const [first, ...rest] = [...rs].sort((p, q) => regionArea(q) - regionArea(p));
    if (first) whole.push(first, ...rest.filter((g) => regionArea(g) > 10 * least));
  }
  whole.sort((p, q) => regionArea(q) - regionArea(p));
  const kept = whole.filter((g, i) => i === 0 || regionArea(g) > least);
  // What shows less of itself than a stub as long as it is wide goes with the piece it lies on.
  for (let i = kept.length - 1; i > 0; i--) {
    const g = kept[i]!;
    if (regionArea(g) > 5 * usual * usual) continue;
    const near = kept.filter((x) => x !== g && meets(g, x)), own = near.length ? totalArea(difference([g], near)) : Infinity;
    if (own > 1.2 * usual * usual) continue;
    const wide = offset([g], GLUE, 0.002), on = near.map((x) => totalArea(intersection(wide, [x]))), best = near[on.indexOf(Math.max(...on))]!;
    const [one, ...more] = union([best], intersection(wide, body));
    if (more.length) continue;
    kept[kept.indexOf(best)] = one!;
    kept.splice(i, 1);
  }
  if (kept.length < 2) return body;
  handOver(kept, usual);
  evenEdges(kept, shape, usual);
  // What none of them covers is put back: next to nothing, but a nick in the edge
  // makes the walls of a stamp steeper all round (draft.ts), so together they are the shape to the point.
  const own = kept.map((g) => [g]), wide: Region[][] = [], boxes = kept.map((g) => bounds([g])!);
  // A corner of the outline right at a cut can be lost to rounding with nothing to see: it is put back as well.
  const name = (p: Vec2) => `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)}`, points = [shape.outer, ...shape.holes].flat();
  const there = new Set(kept.flatMap((g) => [g.outer, ...g.holes]).flat().map(name));
  const lost = points.filter((p) => !there.has(name(p))).map((p) => rect(p[0] - GLUE, p[1] - GLUE, p[0] + GLUE, p[1] + GLUE));
  for (const x of intersection([...offset(difference(body, kept), GLUE, 0.002), ...lost], body)) {
    const q = bounds([x])!;
    // Every piece takes what runs along itself: more would stand out as a hair when the others are moved away.
    let left: Region[] = [x];
    kept.forEach((g, k) => {
      const o = boxes[k]!;
      if (!left.length || o.min[0] - GLUE > q.max[0] || o.max[0] + GLUE < q.min[0] || o.min[1] - GLUE > q.max[1] || o.max[1] + GLUE < q.min[1]) return;
      const by = (wide[k] ??= offset([g], GLUE, 0.002)), part = intersection([x], by);
      if (!part.length) return;
      own[k]!.push(...part);
      left = difference(left, by);
    });
    for (const y of left) {
      if (regionArea(y) < 1e-8) continue;
      const near = offset([y], 2 * GLUE, 0.002), on = kept.map((g, k) => { const o = boxes[k]!; return o.min[0] > q.max[0] || o.max[0] < q.min[0] || o.min[1] > q.max[1] || o.max[1] < q.min[1] ? 0 : totalArea(intersection(near, [g])); }), most = Math.max(...on);
      if (most > 0) own[on.indexOf(most)]!.push(...intersection(near, body));
    }
  }
  const plain = onOutline(shape), largest = (rs: Region[]) => rs.sort((p, q) => regionArea(q) - regionArea(p))[0]!, edge = offset(body, ON_EDGE, 0.002);
  const laid = (g: Region): Region => {
    const made = { outer: plain(g.outer), holes: g.holes.map(plain) };
    // A straight step across a hollow of the outline would stick out of the drawing.
    return difference([made], edge).some((x) => regionArea(x) > 1e-6) ? largest(intersection([made], body)) : made;
  };
  return withoutHairs(own.map((rs) => laid(largest(rs.length > 1 ? union(rs, []) : rs))), body, laid);
}

/**
 * A hair at the corner of a piece, a hundredth wide, that runs along another piece: it goes to that one, or
 * it would stand out once the pieces are apart. Together they stay the drawing, or nothing is moved.
 */
function withoutHairs(pieces: Region[], body: Region[], laid: (g: Region) => Region): Region[] {
  const out = [...pieces], boxes = out.map((g) => bounds([g])!);
  out.forEach((_, i) => {
    for (const hair of difference([out[i]!], offset(opening([out[i]!], 0.012, 0.001), 0.008, 0.001))) {
      const b = bounds([hair])!;
      if (Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1]) < HAIR) continue;
      const wide = offset([hair], GLUE, 0.002);
      let to = -1, most = 0;
      out.forEach((x, k) => {
        const o = boxes[k]!;
        if (k === i || o.min[0] > b.max[0] || o.max[0] < b.min[0] || o.min[1] > b.max[1] || o.max[1] < b.min[1]) return;
        const by = totalArea(intersection(wide, [x]));
        if (by > most) { most = by; to = k; }
      });
      if (to < 0) continue;
      const more = union([out[to]!], intersection(wide, body)), less = difference([out[i]!], wide).filter((x) => regionArea(x) > 1e-4);
      if (more.length !== 1 || less.length !== 1 || more[0]!.holes.length !== out[to]!.holes.length || less[0]!.holes.length !== out[i]!.holes.length) continue;
      if (totalArea(difference([out[i]!, out[to]!], [...more, ...less])) > 1e-7) continue;
      out[to] = laid(more[0]!);
      out[i] = laid(less[0]!);
    }
  });
  return out;
}

/** A long thin strip along the wall of a neighbour belongs to that wall: moved away with this piece it would leave a dent there and a hair here. */
function handOver(kept: Region[], usual: number): void {
  const w = 0.05 * usual;
  kept.forEach((g, i) => {
    const thick = offset(offset([g], -w, 0.01), w + 0.01, 0.01);
    for (const strip of difference([g], thick)) {
      const b = bounds([strip])!;
      if (Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1]) < 0.4 * usual) continue;
      const wide = offset([strip], 0.004, 0.002);
      let to = -1, most = 0;
      kept.forEach((x, k) => {
        const o = bounds([x])!;
        if (k === i || o.min[0] > b.max[0] || o.max[0] < b.min[0] || o.min[1] > b.max[1] || o.max[1] < b.min[1]) return;
        const by = totalArea(intersection(wide, [x]));
        if (by > most) { most = by; to = k; }
      });
      if (to < 0) continue;
      const more = union([kept[to]!], intersection(wide, [g])), less = difference([kept[i]!], wide);
      if (more.length !== 1 || !less.length) continue;
      kept[to] = more[0]!;
      kept[i] = less.reduce((a, c) => (regionArea(c) > regionArea(a) ? c : a));
    }
  });
}

/**
 * Where a piece lies in another one its edge is one even curve, from the corner of the drawing where
 * the two meet to the next: straight on where a line passes, round where one ends. That edge shows only
 * when the other piece is moved away, and then nothing may tell that they were together.
 */
function evenEdges(kept: Region[], shape: Region, usual: number): void {
  const outline = edgesOf(shape), boxes = kept.map((g) => bounds([g])!);
  kept.forEach((g, i) => {
    const o = boxes[i]!, near = kept.map((x, k) => [x, boxes[k]!] as const).filter(([, b], k) => k !== i && b.min[0] <= o.max[0] && b.max[0] >= o.min[0] && b.min[1] <= o.max[1] && b.max[1] >= o.min[1]);
    if (!near.length) return;
    const even = (r: Ring) => evenRing(r, outline, usual, (p) => inside(p, shape), (p) => near.some(([x, b]) => p[0] >= b.min[0] && p[0] <= b.max[0] && p[1] >= b.min[1] && p[1] <= b.max[1] && inside(p, x)));
    kept[i] = { outer: even(g.outer), holes: g.holes.map(even) };
  });
}

function evenRing(given: Ring, outline: Outline, usual: number, within: (p: Vec2) => boolean, covered: (p: Vec2) => boolean): Ring {
  const ring = toCorners(given, outline, 0.6 * usual), n = ring.length, on = ring.map((p) => outline.under(p, ON_EDGE));
  const step = (k: number) => dist(ring[k % n]!, ring[(k + 1) % n]!);
  // Whether the edge from this point to the next is one of the drawing.
  const own = ring.map((p, k) => { const q = ring[(k + 1) % n]!, m = between(p, q, 0.5); return on[k]!.length > 0 && on[(k + 1) % n]!.length > 0 && outline.under(m, ON_EDGE).length > 0; });
  if (own.every((x) => x) || !own.some((x) => x)) return ring;
  // A crumb of the drawing's edge between two cuts is part of the cut.
  const first = own.findIndex((x, k) => x && !own[(k + n - 1) % n]);
  for (let k = 0; k < n; ) {
    if (!own[(first + k) % n]) { k++; continue; }
    let m = k, l = 0;
    while (m < n && own[(first + m) % n]) l += step(first + m++);
    if (l < 0.15 * usual) for (let q = k; q < m; q++) own[(first + q) % n] = false;
    k = m;
  }
  const start = own.findIndex((x, k) => x && !own[(k + n - 1) % n]);
  if (start < 0) return ring;
  const at = (k: number) => ring[(((start + k) % n) + n) % n]!, mine = (k: number) => own[(((start + k) % n) + n) % n]!;
  const cuts: { from: number; to: number; curve: Vec2[] }[] = [];
  for (let k = 0; k < n; k++) {
    if (mine(k)) continue;
    let to = k + 1;
    const from = k, split = (j: number) => (outline.inward.get(outline.name(at(j))) ?? 0) < -20;
    while (to < n && !mine(to) && !split(to)) to++;
    k = to - 1;
    const back = corner(at, mine, outline, from, -1, usual), on = corner(at, mine, outline, to, 1, usual);
    for (const [a, b, room] of [[back, on], [back, to], [from, on], [from, to]].filter(([a, b], i, all) => all.findIndex((x) => x[0] === a && x[1] === b) === i).flatMap(([a, b]) => ROOMS.map((room) => [a!, b!, room] as const))) {
      const curve = evenCurve(at, mine, outline, a, b, usual, room, within);
      if (!curve) continue;
      // What the piece gives up has to be in another one.
      const old = resampled(Array.from({ length: b - a + 1 }, (_, q) => at(a + q)), false), made = [at(a), ...curve, at(b)], next = [...made, ...Array.from({ length: n - (b - a) - 1 }, (_, q) => at(b + 1 + q))];
      const gone = old.slice(1, -1).flatMap((p, q) => { const c = made[Math.round(((q + 1) / (old.length - 1)) * (made.length - 1))]!; return [0, 0.5].map((t) => between(p, c, t)); });
      if (gone.every((x) => covered(x) || outline.under(x, 0.004).length > 0 || pointInRing(x, next))) { cuts.push({ from: a, to: b, curve }); break; }
    }
  }
  if (!cuts.length || cuts.some((c, k) => k > 0 && c.from < cuts[k - 1]!.to)) return ring;
  const out: Vec2[] = [], low = cuts[0]!.from;
  for (let k = low, c = 0; k < low + n; ) {
    if (c < cuts.length && k === cuts[c]!.from) { out.push(at(k), ...cuts[c]!.curve); k = cuts[c++]!.to; } else out.push(at(k++));
  }
  return out;
}
/** The edges of a shape, to look up by place. */
type Outline = ReturnType<typeof edgesOf>;
function edgesOf(shape: Region) {
  const name = (p: Vec2) => `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)}`, edges: [Vec2, Vec2][] = [], ends: [number, number][] = [], grid = new Map<string, number[]>(), corner = new Set<string>(), inward = new Map<string, number>(), at = new Map<string, number>();
  const cell = (v: number) => Math.floor(v / EDGE_CELL), each = (a: Vec2, b: Vec2, by: number, f: (k: string) => void) => {
    for (let x = cell(Math.min(a[0], b[0]) - by); x <= cell(Math.max(a[0], b[0]) + by); x++) for (let y = cell(Math.min(a[1], b[1]) - by); y <= cell(Math.max(a[1], b[1]) + by); y++) f(`${x},${y}`);
  };
  for (const ring of [shape.outer, ...shape.holes]) ring.forEach((a, i) => {
    ends.push([edges.length - i, ring.length]);
    const b = ring[(i + 1) % ring.length]!, n = edges.push([a, b]) - 1;
    corner.add(name(a));
    at.set(name(a), n);
    inward.set(name(a), turn(unit(ring[(i + ring.length - 1) % ring.length]!, a), unit(a, b)));
    each(a, b, SNAP, (k) => { const list = grid.get(k); if (list) list.push(n); else grid.set(k, [n]); });
  });
  const near = (p: Vec2) => grid.get(`${cell(p[0])},${cell(p[1])}`) ?? [];
  const foot = (p: Vec2, k: number) => { const [a, b] = edges[k]!; return between(a, b, Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (dist(a, b) ** 2 || 1)))); };
  /** The edges this point lies on, to within `by`. */
  const under = (p: Vec2, by: number) => near(p).filter((k) => {
    const [a, b] = edges[k]!;
    return Math.min(a[0], b[0]) - by <= p[0] && Math.max(a[0], b[0]) + by >= p[0] && Math.min(a[1], b[1]) - by <= p[1] && Math.max(a[1], b[1]) + by >= p[1] && dist(foot(p, k), p) < by;
  });
  const beside = (e: number, way: 1 | -1) => { const [first, n] = ends[e]!; return first + ((e - first + way + n) % n); };
  return { name, edges, corner, inward, at, near, foot, under, beside };
}

/** The ring, with every cut that begins or ends just short of a corner of the drawing taken on to it: the piece beside it begins there as well. */
function toCorners(ring: Ring, outline: Outline, most: number): Ring {
  const n = ring.length, edge = (a: Vec2, b: Vec2) => { const m = between(a, b); return outline.under(m, ON_EDGE).find((e) => dist(outline.foot(a, e), a) < ON_EDGE && dist(outline.foot(b, e), b) < ON_EDGE); };
  const on = ring.map((p, i) => edge(p, ring[(i + 1) % n]!)), out: Vec2[] = [];
  const walk = (p: Vec2, e: number, way: 1 | -1): Vec2[] => {
    const seen: Vec2[] = [];
    for (let l = 0, now = p; ; ) {
      const next = outline.beside(e, way), v = outline.edges[way > 0 ? next : e]![0], a = outline.edges[way > 0 ? e : next]!, b = outline.edges[way > 0 ? next : e]!;
      if ((l += dist(now, v)) > most) return [];
      if (dist(p, v) > 1e-3) seen.push(v);
      if (turn(unit(a[0], a[1]), unit(b[0], b[1])) < -20) return seen;
      now = v;
      e = next;
    }
  };
  ring.forEach((p, i) => {
    const before = on[(i + n - 1) % n], after = on[i];
    if (before === undefined && after !== undefined) out.push(...walk(p, after, -1).reverse());
    out.push(p);
    if (before !== undefined && after === undefined) out.push(...walk(p, before, 1));
    // A cut that runs past a corner between two other lines goes through it.
    if (after === undefined) {
      const q = ring[(i + 1) % n]!, l = dist(p, q) || 1, u = unit(p, q);
      const by = outline.near(between(p, q)).map((e) => outline.edges[e]![0]).filter((v) => {
        const t = (v[0] - p[0]) * u[0] + (v[1] - p[1]) * u[1], off = Math.abs((v[0] - p[0]) * u[1] - (v[1] - p[1]) * u[0]);
        return t > 0.01 && t < l - 0.01 && off < 0.15 * most && outline.inward.get(outline.name(v))! < -20;
      });
      if (by.length === 1) out.push(by[0]!);
    }
  });
  return out;
}

/** The corner of the drawing just before (or after) a cut, where the other piece begins; the end of the cut when there is none. */
function corner(at: (k: number) => Vec2, own: (k: number) => boolean, outline: Outline, k: number, way: 1 | -1, usual: number): number {
  let best = k, most = -20, l = 0;
  for (let j = k; l < 0.6 * usual && own(way < 0 ? j - 1 : j); ) {
    l += dist(at(j), at(j + way));
    j += way;
    if (!own(way < 0 ? j - 1 : j)) break;
    const by = outline.inward.get(outline.name(at(j))) ?? 0;
    if (by < most) { most = by; best = j; }
  }
  return best;
}

/** From one point of the edge to another, leaving and arriving the way the edge runs there. Null when there is no room for it in the drawing. */
function evenCurve(at: (k: number) => Vec2, own: (k: number) => boolean, outline: Outline, a: number, b: number, usual: number, room: number, within: (p: Vec2) => boolean): Vec2[] | null {
  const p = at(a), q = at(b), chord = dist(p, q);
  if (chord < 0.1 * usual) return [];
  const from = (k: number, way: 1 | -1) => { let j = k; while (dist(at(j), at(k)) < 0.3 * usual && own(way < 0 ? j - 1 : j) && Math.abs(j - k) < 200) j += way; return at(j); };
  // At a corner between two other lines: the way the edge of the drawing runs there.
  const there = (k: number, way: 1 | -1): Vec2 => {
    const j = from(k, way), e = outline.at.get(outline.name(at(k)));
    if (j !== at(k)) return j;
    if (e === undefined) return at(k + way);
    return way < 0 ? outline.edges[outline.beside(e, -1)]![0] : outline.edges[e]![1];
  };
  const before = there(a, -1), after = there(b, 1), u = unit(before, p), v = unit(q, after), t = turn(u, v);
  // Round the end or straight on: whichever way the cut went.
  const path = resampled([before, ...Array.from({ length: b - a + 1 }, (_, i) => at(a + i)), after], false);
  let went = 0;
  for (let i = 2; i < path.length; i++) went += turn(unit(path[i - 2]!, path[i - 1]!), unit(path[i - 1]!, path[i]!));
  const by = t + 360 * Math.round((went - t) / 360);
  const bend = Math.max(1, Math.min(200, Math.abs(by))) / DEG, k = ((2 / 3) * Math.tan(bend / 4)) / Math.sin(bend / 2), n = Math.max(4, Math.ceil(Math.abs(by) / 10), Math.ceil(chord / 0.15));
  const h = k * chord * room, c: Vec2 = [p[0] + u[0] * h, p[1] + u[1] * h], d: Vec2 = [q[0] - v[0] * h, q[1] - v[1] * h];
  const curve = Array.from({ length: n - 1 }, (_, i): Vec2 => {
    const x = (i + 1) / n, y = 1 - x, w = [y * y * y, 3 * y * y * x, 3 * y * x * x, x * x * x] as const;
    return [w[0] * p[0] + w[1] * c[0] + w[2] * d[0] + w[3] * q[0], w[0] * p[1] + w[1] * c[1] + w[2] * d[1] + w[3] * q[1]];
  });
  const fits = (l: Vec2[]) => within(l[l.length >> 1]!) && ![p, ...l].some((x, i) => crosses(outline, x, l[i] ?? q, p, q));
  if (fits(curve)) return curve;
  // Only just over a corner of the drawing: the whole curve bends a little to pass beside it.
  let over: { v: Vec2; i: number; d: number } | null = null;
  curve.forEach((x, i) => { for (const e of outline.near(x)) { const v = outline.edges[e]![0], d = dist(v, x); if (outline.inward.get(outline.name(v))! < -20 && dist(v, p) > 0.1 * usual && dist(v, q) > 0.1 * usual && d < 0.25 * usual && d < (over?.d ?? Infinity)) over = { v, i, d }; } });
  if (!over) return null;
  const { v: corner, i: top } = over as { v: Vec2; i: number; d: number };
  // Straight away from the open side of the corner.
  const e = outline.at.get(outline.name(corner))!, i0 = unit(outline.edges[outline.beside(e, -1)]![0], corner), o0 = unit(outline.edges[e]![1], corner), l = Math.hypot(i0[0] + o0[0], i0[1] + o0[1]) || 1, way: Vec2 = [(i0[0] + o0[0]) / l, (i0[1] + o0[1]) / l];
  const depth = (corner[0] - curve[top]![0]) * way[0] + (corner[1] - curve[top]![1]) * way[1] + 0.03 * usual, ease = (x: number) => x * x * (3 - 2 * x);
  if (depth <= 0 || depth > 0.3 * usual) return null;
  const bent = curve.map((x, i): Vec2 => { const w = depth * ease(i <= top ? (i + 1) / (top + 1) : (n - 1 - i) / (n - 1 - top)); return [x[0] + way[0] * w, x[1] + way[1] * w]; });
  return fits(bent) ? bent : null;
}

/** Whether a step goes over an edge of the drawing, other than where the curve begins and ends on it. */
function crosses(outline: Outline, a: Vec2, b: Vec2, p: Vec2, q: Vec2): boolean {
  const side = (o: Vec2, d: Vec2, x: Vec2) => (d[0] - o[0]) * (x[1] - o[1]) - (d[1] - o[1]) * (x[0] - o[0]);
  return [a, between(a, b), b].some((m) => outline.near(m).some((e) => {
    const [c, d] = outline.edges[e]!, s = side(c, d, a), t = side(c, d, b);
    if (s * t >= 0 || side(a, b, c) * side(a, b, d) >= 0) return false;
    const x = between(a, b, s / (s - t));
    return dist(x, p) > 1e-3 && dist(x, q) > 1e-3;
  }));
}

/**
 * Puts the ring of a piece onto the outline of the shape it came from: every point of the outline it
 * runs along, and where it leaves the outline a point on that very edge. Cutting leaves more points on
 * the edges, rounded to 1e-4 mm, and joined again those would be tiny steps in the wall of a stamp.
 */
function onOutline(shape: Region): (r: Ring) => Ring {
  const { name, edges, corner, near, foot, under } = edgesOf(shape);
  const round = (p: Vec2): Vec2 => [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4];
  return (r) => {
    // Right beside a corner of the outline is that corner.
    const pts = r.map((p) => { if (corner.has(name(p))) return p; const e = near(p).find((k) => dist(edges[k]![0], p) < SNAP); return e === undefined ? p : edges[e]![0]; }).filter((p, i, all) => name(p) !== name(all[(i + 1) % all.length]!));
    const on = pts.map((p) => under(p, ON_EDGE)), n = pts.length;
    const out: Vec2[] = [], held: boolean[] = [];
    pts.forEach((p, i) => {
      const before = on[(i + n - 1) % n]!, after = on[(i + 1) % n]!;
      if (corner.has(name(p))) return void (out.push(p), held.push(true));
      if (on[i]!.some((k) => before.includes(k) && after.includes(k))) return;
      const along = on[i]!.find((k) => before.includes(k) || after.includes(k));
      out.push(along === undefined ? p : round(foot(p, along)));
      held.push(along !== undefined);
    });
    // Crumbs right beside a corner of the outline that the ring goes through.
    for (let i = 0; i < out.length && out.length > 3; ) {
      const m = out.length, p = out[i]!;
      if (!held[i] && [-3, -2, -1, 1, 2, 3].some((d) => { const c = out[(i + d + m) % m]!; return dist(c, p) < 2 * GLUE && corner.has(name(c)); })) { out.splice(i, 1); held.splice(i, 1); } else i++;
    }
    // Inside the shape only straight steps go.
    for (let i = 0; i < out.length && out.length > 3; ) {
      const a = out[(i + out.length - 1) % out.length]!, b = out[(i + 1) % out.length]!, p = out[i]!, u = unit(a, b);
      if (!held[i] && Math.abs((p[0] - a[0]) * u[1] - (p[1] - a[1]) * u[0]) < 3e-4) { out.splice(i, 1); held.splice(i, 1); } else i++;
    }
    return out;
  };
}
