/**
 * The thickness and the smoothness of the lines of a picture, always worked out from the lines as
 * they were (W-66).
 *
 * `linePlan` looks at the lines once: which parts are lines and which are filled areas, how thick
 * the lines are, the core each line has to keep to print, and the space that has to stay open
 * beside it. After that every thickness is one offset and one cut, quick enough to follow a slider,
 * and the same thickness always gives the same lines.
 */
import { contourDefaults } from '@charm-studio/defaults';
import { crowdedGaps, narrowGaps, thinLines } from './analysis';
import { bounds, countHoles, difference, intersection, normalize, offset, opening, rect, regionArea, ringArea, ringsToRegions, simplify, totalArea, touching, union } from './clip';
import { EdgeIndex, fairRing, fairRings, untilClear, type FairOptions } from './fair';
import { edt, medialEnvelope, rasterize } from './medial';
import type { Region, Ring, Vec2 } from './types';

/** Wider than this is a filled area, never a line (mm). */
const WIDEST_LINE = 3;
/** A part this many times as wide as the usual line is a filled area, such as an eye. */
const AREA_TIMES = 2.5;
/** Raster cell for measuring, and for the cores (mm). */
const MEASURE_MM = 0.06, CORE_MM = 0.035;
const MOST_CELLS = 4_000_000;
/** The cores are this much wider than the rule, so raster rounding never leaves a line under it (mm). */
const MARGIN = 0.05;
/** Beside the point where two lines meet no space is kept open this far (mm): the point moves out with the lines. */
const NOTCH = 1.2;
/** The most a line can grow on each side (mm). */
export const MOST_GROWTH_MM = 0.75;

const perimeter = (g: Region) => [g.outer, ...g.holes].reduce((s, r) => s + r.reduce((t, p, i) => { const q = r[(i + 1) % r.length]!; return t + Math.hypot(p[0] - q[0], p[1] - q[1]); }, 0), 0);

export interface LinePlan {
  /** The shapes the plan is for. */
  body: Region[];
  lines: Region[];
  /** The lines along the cookie's edge: they can only grow inwards, so that side takes all of it. */
  rim: Region[];
  /** Filled parts: they keep their size. */
  areas: Region[];
  /** Thickness of the usual line (mm); null when there are no lines. */
  widthMm: number | null;
  /** The lines differ much in thickness. */
  varied: boolean;
  /** Share of the lines that is still thick enough to go on, for each step of `STEP` thinner on each side. */
  thinner: number[];
  /** The same for thicker: the share that still has room. */
  thicker: number[];
  keep: Region[];
  open: Region[];
}
/** Step of `thinner` and `thicker`, on each side of a line (mm). */
export const PLAN_STEP_MM = 0.05;

export interface PlanOptions {
  minWidthMm: number;
  minGapMm: number;
  /** Lines grow only in here. */
  within?: Region[];
  /** What else is there: lines keep the smallest gap to it. */
  others?: Region[];
}

/** Lines and filled areas of `body`. */
function sort(body: Region[], widest: number): { lines: Region[]; areas: Region[] } {
  const lines: Region[] = [], areas: Region[] = [], r = widest / 2;
  for (const g of body) {
    const p = perimeter(g), whole = regionArea(g);
    const thick = opening([g], r, 0.01);
    // A dot, or a filled part with perhaps a small hole (the highlight in an eye), is no line anywhere.
    if ((!g.holes.length && (4 * Math.PI * whole) / (p * p) > 0.7) || totalArea(thick) > 0.6 * whole) { areas.push(g); continue; }
    if (!thick.length) { lines.push(g); continue; }
    // What reaches away from a thick part is a line; its corners are not.
    const far = offset(thick, 1.5 * r, 0.02), rest = difference([g], thick);
    const out = rest.filter((x) => totalArea(difference([x], far)) > 0.02);
    lines.push(...out);
    areas.push(...difference([g], out));
  }
  return { lines, areas };
}

interface Cells { x0: number; y0: number; px: number; nx: number; ny: number }
function cells(rs: Region[], pad: number, mm: number): Cells {
  const b = bounds(rs)!, w = b.max[0] - b.min[0] + 2 * pad, h = b.max[1] - b.min[1] + 2 * pad, px = Math.max(mm, Math.sqrt((w * h) / MOST_CELLS));
  return { x0: b.min[0] - pad, y0: b.min[1] - pad, px, nx: Math.ceil(w / px), ny: Math.ceil(h / px) };
}
const mask = (rs: Region[], c: Cells) => { const m = new Uint8Array(c.nx * c.ny); if (rs.length) rasterize(rs, c.x0, c.y0, c.px, c.nx, c.ny, m); return m; };

interface Middle { at: Vec2; width: number }
/** The middle of the lines: where it is and how wide the line is there (mm). */
function middleOf(body: Region[], lines: Region[]): Middle[] {
  if (!lines.length) return [];
  const c = cells(lines, 0.5, MEASURE_MM), { nx, ny, px } = c, inside = mask(body, c), on = mask(lines, c);
  const { d2, near } = edt(inside.map((x) => (x ? 0 : 1)), nx, ny);
  const out: Middle[] = [];
  const apart = (a: number, b: number) => ((near[a]! % nx) - (near[b]! % nx)) ** 2 + (Math.floor(near[a]! / nx) - Math.floor(near[b]! / nx)) ** 2;
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const k = j * nx + i;
    if (!inside[k] || !on[k]) continue;
    const d = Math.sqrt(d2[k]!) - 0.5, far = Math.max(3, 1.75 * d) ** 2;
    // The two sides of the line, across this cell: their distance is the width there.
    for (const n of [k + 1, k + nx]) if (inside[n]) {
      const a = apart(k, n);
      if (a > far) { out.push({ at: [c.x0 + (i + 0.5) * px, c.y0 + (j + 0.5) * px], width: (Math.sqrt(a) - 1) * px }); break; }
    }
  }
  return out;
}
const widthsAlong = (body: Region[], lines: Region[]) => middleOf(body, lines).map((m) => m.width);

interface Sorted { lines: Region[]; areas: Region[]; widths: number[]; widest: number; widthMm: number }
function sorted(body: Region[]): Sorted | null {
  let { lines, areas } = sort(body, WIDEST_LINE);
  let widths = widthsAlong(body, lines).sort((a, b) => a - b);
  if (!widths.length) return null;
  const widest = Math.min(WIDEST_LINE, Math.max(AREA_TIMES * widths[widths.length >> 1]!, 1.2));
  if (widest < WIDEST_LINE) {
    ({ lines, areas } = sort(body, widest));
    widths = widthsAlong(body, lines).sort((a, b) => a - b);
    if (!widths.length) return null;
  }
  const mid = widths.slice(Math.floor(widths.length * 0.35), Math.ceil(widths.length * 0.65));
  return { lines, areas, widths, widest, widthMm: mid.reduce((s, x) => s + x, 0) / mid.length };
}

/** Thickness of the usual line (mm); null when there are only filled areas. */
export const usualLineWidth = (body: Region[]): number | null => sorted(body)?.widthMm ?? null;

export function linePlan(body: Region[], o: PlanOptions): LinePlan {
  const none: LinePlan = { body, lines: [], rim: [], areas: body, widthMm: null, varied: false, thinner: [], thicker: [], keep: [], open: [] };
  const found = body.length ? sorted(body) : null;
  if (!found) return none;
  const { lines, areas, widths, widest, widthMm } = found, at = (q: number) => widths[Math.floor(q * (widths.length - 1))]!;
  const px = CORE_MM, steps = Math.round(MOST_GROWTH_MM / PLAN_STEP_MM);
  const keep = evened(medialEnvelope(body, lines, { widthMm: o.minWidthMm + MARGIN, below: widest + 0.5, jump: 1.75, noTips: true, pixelMm: px, maxPixels: MOST_CELLS }), px);
  // Space that stays open: a channel along the middle of every gap, the gaps that are narrow already,
  // and the smallest gap around everything else.
  const b = bounds(body)!, pad = 2 * MOST_GROWTH_MM + o.minGapMm + 1;
  const empty = difference([rect(b.min[0] - pad, b.min[1] - pad, b.max[0] + pad, b.max[1] + pad)], body);
  const deep = 1.6 * o.minGapMm, notches = narrowGaps(body, deep), wide = crowdedGaps(body, deep), narrow = crowdedGaps(body, o.minGapMm);
  const ends = offset(notches.filter((x) => !touching([x], wide, 1e-6).length), NOTCH, 0.02);
  const channel = evened(medialEnvelope(empty, offset(lines, 2 * MOST_GROWTH_MM + o.minGapMm, 0.02), { widthMm: o.minGapMm + MARGIN, from: 0.9 * o.minGapMm, below: o.minGapMm + 3 * MOST_GROWTH_MM + 0.1, jump: 1.75, noTips: true, pixelMm: px, maxPixels: MOST_CELLS }), px);
  const outside = o.within ? difference(empty, o.within) : [];
  const rim = outside.length ? opening(intersection(lines, offset(outside, 1.15 * widthMm, 0.02)), 0.1, 0.02) : [];
  const shut = [...outside, ...(o.others?.length ? offset(o.others, o.minGapMm) : [])];
  const open = union([...(ends.length ? opening(difference(channel, ends), 0.2 * o.minGapMm, 0.01) : channel), ...narrow], shut);
  // How much of the lines' edge can still move out, by the distance it has moved.
  const c = cells(body, MOST_GROWTH_MM + 0.2, MEASURE_MM), inside = mask(body, c), closed = mask(open, c), mine = mask(offset(lines, 0.03), c), off = mask(outside, c);
  const { d2, near } = edt(inside, c.nx, c.ny), moved = new Float64Array(steps + 1), all = new Float64Array(steps + 1);
  for (let k = 0; k < d2.length; k++) {
    if (inside[k] || off[k] || near[k]! < 0 || !mine[near[k]!]) continue;
    const s = Math.floor(((Math.sqrt(d2[k]!) - 0.5) * c.px) / PLAN_STEP_MM);
    if (s < 0 || s >= steps) continue;
    all[s]!++;
    if (!closed[k]) moved[s]!++;
  }
  // The cells are about as wide as a step, so a few steps are taken together: how much of the space at
  // that distance is free, and how much space there still is where two edges have not met.
  const mean = (v: Float64Array, s: number, r: number) => { const w = Array.from({ length: 2 * r + 1 }, (_, i) => s - r + i).filter((i) => i >= 0 && i < steps); return w.reduce((t, i) => t + v[i]!, 0) / w.length; };
  const first = Math.max(1, mean(all, 3, 3));
  return {
    body, lines, rim, areas, widthMm, varied: at(0.9) - at(0.1) > 0.4 * widthMm,
    thinner: Array.from({ length: steps }, (_, s) => widths.filter((w) => w - 2 * (s + 0.5) * PLAN_STEP_MM > o.minWidthMm).length / widths.length),
    thicker: Array.from({ length: steps }, (_, s) => (mean(moved, s, 1) / Math.max(1, mean(all, s, 1))) * Math.min(1, mean(all, s, 3) / first)),
    keep, open,
  };
}

/** The edge of a raster shape as an even curve. */
function evened(rs: Region[], px: number): Region[] {
  const f = contourDefaults.fair, o: FairOptions = { grainMm: px, toleranceMm: 0.35 * px, waveMm: 1.5, cornerAngleDeg: 60, tipsAsTheyAre: true, sagMm: f.sagMm / 2, turnDeg: f.turnDeg, pieceMm: f.pieceMm };
  return rs.map((g) => { const [outer, ...holes] = fairRings([g.outer, ...g.holes], o, (r) => r); return { outer: outer!, holes }; });
}

/** Every line of the plan `byMm` further out on each side (below 0: in). At 0 the shapes as they were, to the last point. */
export function linesAt(p: LinePlan, byMm: number, arcToleranceMm = 0.002): Region[] {
  if (byMm === 0 || !p.lines.length) return p.body;
  const move = (body: Region[], by: number) => {
    if (by < 0) return union(offset(body, by, arcToleranceMm), [...intersection(p.keep, body), ...p.areas]);
    const wide = offset(p.lines, by, arcToleranceMm), all = union(p.rim.length ? [...wide, ...offset(p.rim, 2 * by, arcToleranceMm)] : wide, body);
    // Where two lines grow into each other their edges meet in small steps: one even curve instead.
    const even = ringsToRegions(all.flatMap((g) => [g.outer, ...g.holes]).map((r) => !dented(r) ? r : fairRing(r, { ...smoothOptions(0.5), waveMm: 2, toleranceMm: Math.min(0.1, by / 2, ringLength(r) / 60) })));
    return union(touching(difference(even, p.open), p.lines, 1e-6), body);
  };
  // A shape that would close up, open or fall apart goes as far as it can.
  let left = p.body, done: Region[] = [];
  for (const share of [1, 0.75, 0.5, 0.25]) {
    const { good, bad } = whole(move(left, byMm * share), left);
    done = [...done, ...good];
    left = bad;
    if (!left.length) break;
  }
  return left.length || done.length !== p.body.length ? [...done, ...left] : done;
}

/** The same plan with as few points as a drawing on screen needs, for `quickLinesAt`. */
export function quickPlan(p: LinePlan): LinePlan {
  const few = (rs: Region[]) => simplify(rs, 0.012);
  return { ...p, body: few(p.body), lines: few(p.lines), rim: few(p.rim), areas: few(p.areas), keep: few(p.keep), open: few(p.open) };
}

/** About what `linesAt` gives, for drawing while a slider moves: without the checks that keep every gap and piece. */
export function quickLinesAt(p: LinePlan, byMm: number): Region[] {
  if (byMm === 0 || !p.lines.length) return p.body;
  if (byMm < 0) return union(offset(p.body, byMm, 0.02), [...p.keep, ...p.areas]);
  const wide = offset(p.lines, byMm, 0.02);
  return union(difference(p.rim.length ? [...wide, ...offset(p.rim, 2 * byMm, 0.02)] : wide, p.open), p.body);
}

/** Whether a ring has a sharp corner that points into the shape, as where two grown lines meet. */
function dented(r: Ring): boolean {
  return r.some((b, i) => {
    const a = r[(i + r.length - 1) % r.length]!, c = r[(i + 1) % r.length]!;
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
    return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) < -0.35;
  });
}

/**
 * Slots that growing left narrower than the smallest gap and that lead nowhere are filled: they would
 * print as a crack. A gap between two lines stays.
 */
export function fillSlots(next: Region[], was: Region[], minGapMm: number): Region[] {
  const slots = difference(crowdedGaps(next, minGapMm), offset(crowdedGaps(was, minGapMm), 0.05)).filter((x) => regionArea(x) > 2e-3);
  if (!slots.length) return next;
  const holes = countHoles(next);
  let now = next;
  for (const x of slots) {
    const full = union(now, offset([x], 0.01));
    if (full.length === now.length && countHoles(full) === holes) now = full;
  }
  return now;
}

/** Holes smaller than this that growing seals off beside a line are filled (mm²). */
const POCKET = 0.6;

/** The shapes of `next` that are still what they were in `was`, one shape each with its holes; `bad`: those of `was` that are not. */
function whole(next: Region[], was: Region[]): { good: Region[]; bad: Region[] } {
  const good: Region[] = [], bad: Region[] = [];
  for (const g of was) {
    const mine = touching(next, [g], 1e-6).filter((x) => regionArea(x) > 0.01);
    if (mine.length !== 1 || (was.length > 1 && touching(was, mine, 1e-4).length !== 1)) { bad.push(g); continue; }
    const x = mine[0]!, had = g.holes.map((h) => ({ outer: [...h].reverse(), holes: [] }));
    const area = (h: Ring) => Math.abs(ringArea(h));
    // Each hole keeps its largest part; a small pocket beside it is filled.
    const keep = new Set<Ring>();
    for (const h of had) {
      const parts = x.holes.filter((q) => touching([{ outer: [...q].reverse(), holes: [] }], [h], 1e-6).length);
      if (parts.length) keep.add(parts.reduce((a, b) => (area(b) > area(a) ? b : a)));
    }
    if (keep.size !== had.length || x.holes.some((q) => !keep.has(q) && area(q) > POCKET)) bad.push(g);
    else good.push({ outer: x.outer, holes: x.holes.filter((q) => keep.has(q)) });
  }
  return { good, bad };
}

/** Within this far of its end a line is judged for a knob (mm). */
const KNOB_END = 1.6;

/** The ends of the lines, and the thickenings there: what has to go for a line to end as thick as it runs. */
export interface LineEnds { at: Vec2[]; knobs: Region[] }

export function lineEnds(body: Region[]): LineEnds {
  const { lines } = sort(body, WIDEST_LINE), all = middleOf(body, lines);
  if (!all.length) return { at: [], knobs: [] };
  const cell = 2 * KNOB_END, grid = new Map<string, Middle[]>(), key = (x: number, y: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  for (const m of all) { const k = key(...m.at), list = grid.get(k); if (list) list.push(m); else grid.set(k, [m]); }
  const near = (p: Vec2, r: number) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => grid.get(key(p[0] + i * cell, p[1] + j * cell)) ?? [])).filter((m) => Math.hypot(m.at[0] - p[0], m.at[1] - p[1]) <= r);
  const disc = (p: Vec2, r: number): Region => ({ outer: Array.from({ length: 40 }, (_, i) => [p[0] + r * Math.cos((i * Math.PI) / 20), p[1] + r * Math.sin((i * Math.PI) / 20)] as Vec2), holes: [] });
  const edges = new EdgeIndex(body.flatMap((g) => [g.outer, ...g.holes]), WIDEST_LINE / 2);
  /** The cell moved to the true middle beside it, and the width there: cells alone are too coarse for this. */
  const exact = (m: Middle): Middle => {
    let best = { at: m.at, width: 0 };
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const at: Vec2 = [m.at[0] + (i * MEASURE_MM) / 3, m.at[1] + (j * MEASURE_MM) / 3], width = 2 * (edges.nearest(at)?.d ?? 0);
      if (width > best.width) best = { at, width };
    }
    return best;
  };
  const cut: Region[] = [], at: Vec2[] = [];
  const seen = new Set<Middle>();
  for (const m of all) {
    if (seen.has(m)) continue;
    // An end has the line on one side only, and nothing beyond it.
    const by = near(m.at, KNOB_END), cx = by.reduce((s, q) => s + q.at[0], 0) / by.length - m.at[0], cy = by.reduce((s, q) => s + q.at[1], 0) / by.length - m.at[1], l = Math.hypot(cx, cy);
    if (by.length < 12 || l < 0.35 * KNOB_END || by.some((q) => (q.at[0] - m.at[0]) * cx + (q.at[1] - m.at[1]) * cy < -0.05 * l)) continue;
    // The point of a corner has a line on two sides of it: no end.
    if (by.some((q) => { const x = q.at[0] - m.at[0], y = q.at[1] - m.at[1], far = Math.hypot(x, y); return far > KNOB_END / 2 && (x * cx + y * cy) / (far * l) < 0.77; })) continue;
    by.forEach((q) => seen.add(q));
    at.push(m.at);
    const line = by.map((q) => ({ ...exact(q), far: Math.hypot(q.at[0] - m.at[0], q.at[1] - m.at[1]) })).sort((a, b) => a.far - b.far);
    const widestAt = line.filter((q) => q.far < 0.6 * KNOB_END).reduce((a, b) => (b.width > a.width ? b : a)), after = line.filter((q) => q.far > widestAt.far);
    if (!after.length) continue;
    const neck = after.reduce((a, b) => (b.width < a.width ? b : a)), knob = line.filter((q) => q.far < neck.far);
    if (widestAt.width < neck.width + 0.05 || after.some((q) => q.width > widestAt.width + 0.1)) continue;
    // The end again, as thick as the line is just before it, along the same middle.
    const slim = union(line.map((q) => disc(q.at, (q.far < neck.far ? Math.min(q.width, neck.width) : q.width) / 2 + 0.01)), []);
    const rest = near(m.at, 2 * KNOB_END).filter((q) => !by.includes(q)).map((q) => disc(q.at, q.width / 2 + MEASURE_MM));
    cut.push(...difference(union(knob.map((q) => disc(q.at, q.width / 2 + 0.1)), []), [...slim, ...rest]));
  }
  return { at, knobs: cut.length ? intersection(union(cut, []), body) : [] };
}

export interface SmoothOptions {
  /** 0 to 1. */
  amount: number;
  minWidthMm: number;
  minGapMm: number;
}

/** Farthest an edge moves at the most smoothing (mm), and the longest wave that goes. */
const SMOOTH_MM = 0.24, SMOOTH_WAVE = 3.4;

/** Around the end of a line its edge keeps its shape (mm). */
const END_KEPT = 0.8;

const ringLength = (r: Ring) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]!; return s + Math.hypot(p[0] - q[0], p[1] - q[1]); }, 0);

export function smoothOptions(amount: number): FairOptions {
  const f = contourDefaults.fair;
  return { grainMm: 0.12, toleranceMm: SMOOTH_MM * amount, waveMm: 1 + (SMOOTH_WAVE - 1) * amount, cornerAngleDeg: 40, tipsAsTheyAre: true, sagMm: f.sagMm, turnDeg: f.turnDeg, pieceMm: f.pieceMm };
}

const build = (rings: Ring[], holes: number): Region[] | null => {
  const g = normalize([{ outer: rings[0]!, holes: rings.slice(1) }]).filter((x) => regionArea(x) > 1e-3);
  return g.length === 1 && g[0]!.holes.length === holes ? g : null;
};

/** The fair curve starts and ends near a corner, not on it: a corner between two straight sides gets its point back. */
function pointed(now: Ring, was: Ring): Ring {
  const out = [...now], n = was.length;
  was.forEach((p, i) => {
    const a = was[(i + n - 1) % n]!, c = was[(i + 1) % n]!, ux = p[0] - a[0], uy = p[1] - a[1], vx = c[0] - p[0], vy = c[1] - p[1];
    if (Math.hypot(ux, uy) < 0.25 || Math.hypot(vx, vy) < 0.25 || Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) < 0.7) return;
    let best = -1, near = 0.15;
    out.forEach((q, k) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < near) { near = l; best = k; } });
    if (best >= 0) out[best] = p;
  });
  return out;
}

/** The shapes with smoother edges: real corners stay, and nothing joins, parts, opens or closes. `quick`: without the checks on width and gaps. */
export function smoothLines(body: Region[], s: SmoothOptions, quick = false, ends: LineEnds = lineEnds(body)): Region[] {
  if (!(s.amount > 0)) return body;
  const was = body;
  if (ends.knobs.length) {
    const slim = difference(body, ends.knobs), cut = s.amount < 1 ? difference(ends.knobs, offset(slim, 0.12 * (1 - s.amount), 0.01)) : ends.knobs;
    const slimmer = difference(body, cut);
    if (quick) body = slimmer;
    else {
      const { good, bad } = whole(slimmer, body);
      body = [...good, ...bad];
    }
  }
  // The small round of a line's end stays: a curve run through it would swell on both sides.
  const o = { ...smoothOptions(Math.min(1, s.amount)), shareAt: (p: Vec2) => (ends.at.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < END_KEPT) ? 0.3 : 1) };
  const counts = body.map((g) => 1 + g.holes.length), rings = body.flatMap((g) => [g.outer, ...g.holes]);
  const fair = (r: Ring, q: FairOptions): Ring => {
    // A small part keeps its shape: the freedom goes with the length of its edge.
    const len = ringLength(r), own = { ...q, toleranceMm: Math.min(q.toleranceMm, len / 60), waveMm: Math.min(q.waveMm, len / 3) };
    return pointed(fairRing(r, own), r);
  };
  const regionsOf = (rs: Ring[]) => {
    let k = 0;
    return body.map((g, i) => { const mine = rs.slice(k, k + counts[i]!); k += counts[i]!; return build(mine, g.holes.length)?.[0] ?? g; });
  };
  const pass = (shareAt?: (p: Vec2) => number) => regionsOf(untilClear(rings, shareAt ? { ...o, shareAt: (p) => Math.min(shareAt(p), o.shareAt(p)) } : o, (r) => r, (r, q) => fair(r, q)));
  if (quick) {
    const drawn = rings.map((r) => fair(r, { ...o, grainMm: 0.25, sagMm: 0.02, turnDeg: 12 }));
    let k = 0;
    return counts.map((c) => { const [outer, ...holes] = drawn.slice(k, k += c); return { outer: outer!, holes }; });
  }
  let next = pass();
  const spots: { at: Vec2; r: number; share: number }[] = [];
  const gapsBefore = offset(crowdedGaps(body, s.minGapMm), 0.05), thinBefore = offset(thinLines(body, s.minWidthMm), 0.05);
  const thinNow = () => difference(thinLines(next, s.minWidthMm), thinBefore).filter((x) => regionArea(x) > 1e-3);
  for (const share of [0.4, 0.1, 0]) {
    const worse = difference(crowdedGaps(next, s.minGapMm), gapsBefore).filter((x) => regionArea(x) > 2e-3);
    // A line that is about as thin as it may be keeps its curve: given its thickness back afterwards it would wobble.
    const slim = thinNow();
    if (!worse.length && !slim.length) break;
    for (const g of slim) {
      let from = Infinity;
      g.outer.forEach((q, i) => { const p = g.outer[(i + g.outer.length - 1) % g.outer.length]!; from += Math.hypot(q[0] - p[0], q[1] - p[1]); if (from > 0.4) { from = 0; spots.push({ at: q, r: 1.2, share: share / 2 }); } });
    }
    for (const g of worse) { const b = bounds([g])!; spots.push({ at: [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2], r: Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1]) / 2 + 1, share }); }
    next = pass((p) => spots.reduce((m, x) => (Math.hypot(p[0] - x.at[0], p[1] - x.at[1]) < x.r ? Math.min(m, x.share) : m), 1));
  }
  // Where a line came out too thin it gets its thickness back, around its new middle.
  const thin = thinNow();
  if (thin.length) {
    const back = evened(medialEnvelope(next, offset(thin, 0.3), { widthMm: s.minWidthMm + MARGIN, jump: 1.75, noTips: true, below: s.minWidthMm + 0.1, pixelMm: 0.025, maxPixels: MOST_CELLS }), 0.025);
    const { good, bad } = whole(union(next, back), next);
    next = [...good, ...bad];
  }
  return normalize(next).length === was.length ? next : was;
}

/** The thickest ring a filled shape can have and still be open in the middle (mm); less than the thinnest line when it is too small. */
export function thickestRing(shape: Region, minGapMm: number): number {
  const filled = [{ outer: shape.outer, holes: [] }], b = bounds(filled)!;
  let lo = 0, hi = Math.min(b.max[0] - b.min[0], b.max[1] - b.min[1]) / 2;
  while (hi - lo > 0.01) { const m = (lo + hi) / 2; if (offset(filled, -m, 0.01).length) lo = m; else hi = m; }
  return Math.max(0, lo - minGapMm / 2);
}

/** Only a ring along the outer edge of a shape. What was inside, such as the highlight of an eye, goes with the filling. */
export function outerRing(shape: Region, ringMm: number, minGapMm: number, arcToleranceMm = 0.002): Region {
  const filled = [{ outer: shape.outer, holes: [] }];
  // No corner of the opening is narrower than the smallest gap.
  const inner = opening(offset(filled, -ringMm, arcToleranceMm), minGapMm / 2, arcToleranceMm);
  return inner.length ? { outer: shape.outer, holes: inner.map((g) => [...g.outer].reverse()) } : { outer: shape.outer, holes: [] };
}
