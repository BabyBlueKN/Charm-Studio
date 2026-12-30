/**
 * Intelligent outline thickening (spec §8.3).
 *
 * Not a uniform offset: only the parts thinner than the minimum width grow, a small step at a time.
 * Before each step the empty space that must stay open is protected: every gap or counter that is
 * already narrower than (minimum gap + two steps) is excluded from growth, so separate details
 * never merge, counters never close, and no gap ends up narrower than the minimum (gaps that were
 * already narrower are left exactly as drawn).
 *
 * The result always contains the original artwork (growth is only ever added), so the design is
 * never eroded or destroyed to satisfy the constraint. Parts that cannot reach the minimum width
 * without breaking the spacing rule are reported with alternatives instead of being forced.
 */
import { mayIntersect, normalize, overlapsArea, SCALE, bounds, closing, opening, regionBounds, countHoles, simplify, difference, intersection, offset, rect, regionArea, ringArea, totalArea, touching, union } from './clip';
import { analyzeWidths, fmt, narrowGaps, thinLines, thinParts } from './analysis';
import { EdgeIndex, fairBetween, untilClear, wobble, type FairOptions } from './fair';
import { medialEnvelope } from './medial';
import { penned } from './pen';
import type { Drawing } from './redraw';
import { contourDefaults } from '@charm-studio/defaults';
import type { Issue, Region, Ring, Vec2 } from './types';
import { validateRegions } from './validate';

export interface ThickenOptions {
  minFeatureWidthMm: number;
  minGapMm: number;
  /** Growth per side per step (mm). */
  stepMm: number;
  /** Extra outline thickness added everywhere (mm per side), still subject to the gap rule. 0 = none. */
  extraOutlineMm?: number;
  /** Current longest side of the design (mm), to suggest an enlargement. */
  longestMm?: number;
  /**
   * Widen thin strokes evenly along their centre line first (smooth, round-ended strokes), then
   * grow what is left step by step. Default true; false = step growth only (before 1.1.3).
   */
  centreLine?: boolean;
  /** Fair the edges that grew (W-64), as smooth as the drawing's own; without it they are as before. */
  fair?: FairOptions | null;
  /** The lines the drawing was made from: they are drawn with one pen all along first, and make room for each other (pen.ts); the rest grows as ever. */
  pen?: Drawing;
  /** Read-only sizing hint, once everything has grown: tidying up afterwards moves the outer edge by a few thousandths of a millimetre at most. */
  onGrown?: (regions: Region[]) => void;
  /** Which part of the work begins, for whoever waits. */
  onStep?: (step: WidenStep) => void;
}

/** Lines made wider; narrow spaces between them put right; the edges that grew made smooth. */
export type WidenStep = 'widen' | 'gaps' | 'edges';

export interface Alternative {
  code: 'enlarge' | 'reduce-minimum' | 'adjust-spacing' | 'remove-thin';
  message: string;
  /** For 'enlarge': the longest side that would make the narrowest part reach the minimum. */
  longestMm?: number;
  /** For 'reduce-minimum': the minimum width the design already meets. */
  minFeatureWidthMm?: number;
}

export interface ThickenResult {
  regions: Region[];
  /** Material that was added (result − original), for highlighting. */
  added: Region[];
  /** Parts still thinner than the minimum (they could not grow without breaking the gap rule). */
  remainingThin: Region[];
  /** The full-precision width analysis of the result (minimum width and gap as given), so callers need not repeat it. */
  analysis: ReturnType<typeof analyzeWidths>;
  addedAreaMm2: number;
  iterations: number;
  issues: Issue[];
  alternatives: Alternative[];
}

/** Margin by which protected space retreats from a detail's own edge, so growth and edge overlap (no hairline slivers). */
const SEAM = 0.001;
/** A pocket under one printed line is filled whatever the least gap is: a wall is two lines wide (mm). */
const LINE = contourDefaults.minFeatureWidthMm / 2;
/**
 * Arc tolerance for the morphology that only *finds* thin parts and protected space (0.01 mm, far
 * below the 1 mm feature scale). Added material itself is drawn at 0.005 mm, and the final width
 * check runs at full precision, so nothing reported depends on this coarser value. (0.02 was tried
 * in 1.1.1 for speed: the safety pass then missed a new narrow gap in the first artwork fixture.)
 */
const FIND_TOL = 0.01;


type B = { min: [number, number]; max: [number, number] };
const bb = (g: Region): B => {
  const b = bounds([g])!;
  return { min: [b.min[0], b.min[1]], max: [b.max[0], b.max[1]] };
};
const pad = (b: B, d: number): B => ({ min: [b.min[0] - d, b.min[1] - d], max: [b.max[0] + d, b.max[1] + d] });
const hit = (a: B, b: B) => a.min[0] <= b.max[0] && b.min[0] <= a.max[0] && a.min[1] <= b.max[1] && b.min[1] <= a.max[1];
const box = (b: B) => rect(b.min[0], b.min[1], b.max[0], b.max[1]);

/**
 * Where a detail may not grow because of the others: within `d` of them, but not on its own far
 * side. A line lying in between keeps the space as it is, however much it grows away from them.
 */
const keptFrom = (others: Region[], own: Region[], d: number, tol = 0.002) => touching(difference(offset(others, d, tol), own), others, 1e-9);

/**
 * One growth step from every seed (a thin part, or a whole detail for uniform growth). Seeds are
 * grouped by the detail they belong to, and each group is worked in the union of small windows
 * around its seeds (one pass per detail, not per seed: a script word is one detail with dozens of
 * thin strokes). A detail may not grow:
 * - within (gap + step) of any other detail, so even if both grow this step they stay `gap` apart;
 * - into its own narrow spaces (counters, notches) narrower than gap + 2·step.
 */
function growStep(r: Region[], seeds: Region[], step: number, gap: number, farSide = false): Region[] {
  const rb = r.map(bb);
  const groups = new Map<number, Region[]>();
  for (const seed of seeds) {
    const sb = bb(seed);
    const cand: number[] = [];
    for (let i = 0; i < r.length; i++) if (hit(rb[i]!, sb)) cand.push(i);
    let own = -1;
    if (cand.length === 1) own = cand[0]!;
    else for (const i of cand) if (overlapsArea(seed, [r[i]!], 1e-9)) { own = i; break; }
    if (own < 0) continue;
    let gs = groups.get(own);
    if (!gs) groups.set(own, (gs = []));
    gs.push(seed);
  }
  const growth: Region[] = [];
  for (const [own, gs] of groups) {
    // Coarser arcs on added material (0.005 mm, the SVG flattening tolerance) keep the vertex count from growing every step.
    let g = offset(gs, step, 0.005);
    if (g.length === 0) continue;
    // Window per seed: its growth (seed + step) plus room for the protected space.
    const zbs = gs.map((x) => pad(bb(x), step + gap + 2 * step + 0.01));
    const zone = union(zbs.map(box), []);
    const others = r.filter((_, j) => j !== own && zbs.some((zb) => hit(rb[j]!, zb) && mayIntersect(r[j]!, zb)));
    const near = others.length ? intersection(others, zone) : [];
    // The detail's own geometry around the windows (a margin wider than the gap, so the cut edges
    // of this local copy cannot create false narrow spaces inside the windows).
    const ownLocal = intersection([r[own]!], union(zbs.map((zb) => box(pad(zb, gap + 1))), []));
    const selfNarrow = intersection(difference(closing(ownLocal, gap / 2 + step, FIND_TOL), offset(ownLocal, SEAM)), zone);
    const keepOut = union(!near.length ? [] : farSide ? keptFrom(near, ownLocal, gap + step) : offset(near, gap + step), selfNarrow);
    g = intersection(g, zone);
    if (keepOut.length) g = difference(g, keepOut);
    // Only growth still attached to its own detail counts; a piece cut off by the protected
    // space would be a new, separate island. The local copy holds all of the detail inside the windows (where g lies), in small pieces that are quick to test.
    growth.push(...touching(g, ownLocal, 1e-9));
  }
  return growth;
}

/** Thin parts, searched only in windows around the previous thin parts (growth cannot create thin parts elsewhere). */
function thinNear(r: Region[], w: number, prev: Region[], step: number, gap: number, thinOf = thinParts): Region[] {
  const margin = w + 4 * step + gap;
  const windows = union(prev.map((g) => box(pad(bb(g), margin + w))), []);
  const local = intersection(r, windows);
  const t = thinOf(local, w, FIND_TOL);
  // Ignore fragments created by the window's own cut edges: keep those reaching the inner window.
  const inner = offset(windows, -w);
  return touching(t, inner, 1e-6);
}

/** Grow repeatedly by `step` from `seedsOf(R)`, never merging details, until there is nothing left to grow or no progress. */
function growLoop(a: Region[], step: number, gap: number, maxIter: number, seedsOf: (r: Region[], prev: Region[] | null) => Region[], orig: Region[] = a, farSide = false, w = 0): { r: Region[]; iterations: number; blocked: boolean; pockets: number } {
  let r = a;
  let k = 0;
  let pockets = 0;
  let blocked = false;
  let prev: Region[] | null = null;
  for (; k < maxIter; k++) {
    const seeds = seedsOf(r, prev);
    if (seeds.length === 0) break;
    prev = seeds;
    const growth = growStep(r, seeds, step, gap, farSide);
    if (growth.length === 0) {
      blocked = true;
      break;
    }
    // Added material is simplified to 0.002 mm (the artwork itself is never simplified here, so
    // nothing of it can be lost); otherwise every rounded step adds vertices and slows the next.
    // Added material is simplified to 0.002 mm (the artwork itself is never simplified here, so
    // nothing of it can be lost); otherwise every rounded step adds vertices and slows the next.
    let next = dropSlivers(union(r, simplify(growth, 0.002)), r);
    // Pockets sealed off by growth are filled at the end anyway (see thicken); filling them as they
    // appear keeps their outlines out of every later step (a script word seals off dozens).
    const sealed = sealedPockets(next, orig, gap, w);
    if (sealed.length) {
      next = union(next, offset(sealed, 0.001));
      pockets += sealed.length;
    }
    if (next.length < r.length) {
      // Two details touched despite the margins (numerical corner case): keep the previous state.
      blocked = true;
      break;
    }
    if (totalArea(next) - totalArea(r) < 1e-6) {
      blocked = true;
      break;
    }
    r = next;
  }
  return { r, iterations: k, blocked, pockets };
}

/**
 * Even widening of the thin parts of `r` along their medial axis (see medial.ts), within the
 * spacing rules: growth of one detail stays `gap` away from every other detail, and growth that
 * would leave a space narrower than `gap` that the drawing did not have is cut back there.
 */
function centreLineGrowth(r: Region[], w: number, gap: number, orig: Region[], before: Region[], thinOf = thinParts, farSide = false): { r: Region[]; grew: boolean; pockets: number } {
  const thin = thinOf(r, w, FIND_TOL);
  if (!thin.length) return { r, grew: false, pockets: 0 };
  const d = contourDefaults;
  const env = medialEnvelope(r, thin, { widthMm: w + d.thickenCentreLineMarginMm, pixelMm: d.thickenRasterMm, maxPixels: d.thickenMaxPixels });
  // Growth is kept as envelope pieces overlapping the artwork (not envelope − artwork), so every
  // piece still overlaps the detail it grows from and ownership is a plain overlap test.
  let g = simplify(env, FIND_TOL);
  if (!g.length) return { r, grew: false, pockets: 0 };
  const rb = r.map(bb);
  // Between details: each detail's growth keeps `gap` from every other detail and from the others'
  // growth (both sides give way, so two details growing towards each other never meet). Worked in
  // a window around each detail's growth.
  if (r.length > 1 && gap > 0) {
    const reach = w / 2 + d.thickenCentreLineMarginMm + 0.01;
    const gb = g.map(bb);
    const own: Region[][] = r.map(() => []);
    g.forEach((piece, k) => {
      const near = r.map((_, i) => i).filter((i) => hit(rb[i]!, gb[k]!));
      if (near.length === 1) own[near[0]!]!.push(piece);
      else for (const i of near) if (touching([piece], [r[i]!], 1e-9).length) own[i]!.push(piece);
    });
    const pieces: Region[] = [];
    for (let i = 0; i < r.length; i++) {
      if (!own[i]!.length) continue;
      const ub = own[i]!.map(bb).reduce((u, b) => ({ min: [Math.min(u.min[0], b.min[0]), Math.min(u.min[1], b.min[1])], max: [Math.max(u.max[0], b.max[0]), Math.max(u.max[1], b.max[1])] }));
      const zb = pad(ub, gap + reach);
      const others: Region[] = [];
      for (let j = 0; j < r.length; j++) if (j !== i && hit(rb[j]!, zb)) others.push(r[j]!, ...own[j]!);
      if (!others.length) {
        pieces.push(...own[i]!);
        continue;
      }
      const win = [box(pad(zb, gap + 0.1))];
      const by = intersection(others, win);
      const gi = difference(own[i]!, farSide ? keptFrom(by, intersection([r[i]!], win), gap, FIND_TOL) : offset(by, gap, FIND_TOL));
      pieces.push(...touching(gi, [r[i]!], 1e-9));
    }
    g = pieces;
  }
  // Counters: a hole of the drawing that the disks would close or split (a small letter counter
  // narrower than the stroke width) gets no growth at all; the step growth after this handles the
  // strokes around it with its own counter protection.
  for (let i = 0; i < r.length; i++)
    for (const h of r[i]!.holes) {
      const hr: Region = { outer: [...h].reverse(), holes: [] };
      const hb = bb(hr);
      const near = g.filter((x) => hit(bb(x), hb));
      if (!near.length) continue;
      const left = difference([hr], near).filter((x) => Math.abs(ringArea(x.outer)) > 1e-6);
      if (left.length !== 1) g = difference(g, offset([hr], 2 * FIND_TOL));
    }
  // Spaces the growth made narrower than the minimum (the drawing's own narrow spaces, in
  // `before`, stay as drawn). A wedge or notch inside one detail (where a tapering line runs into
  // another) is filled, which joins the lines smoothly; a space between two details, or one that
  // is most of a hole of the drawing (a counter), loses the growth beside it instead. After the
  // first search, only the surroundings of the last changes are searched again.
  let next = union(r, g);
  let filled: Region[] = [];
  if (gap > 0) {
    let changed: Region[] | null = null;
    for (let round = 0; round < 4; round++) {
      let found: Region[];
      const search = gap + 2 * FIND_TOL;
      if (!changed) found = narrowGaps(next, search, FIND_TOL);
      else {
        const reach = 2 * gap + 0.5;
        const inner = union(changed.map((x) => box(pad(bb(x), reach))), []);
        const win = union(changed.map((x) => box(pad(bb(x), reach + 2 * gap + 1))), []);
        found = touching(narrowGaps(intersection(next, win), search, FIND_TOL), inner, 1e-9);
      }
      const fresh = difference(found, before).filter((x) => Math.abs(ringArea(x.outer)) > 1e-6);
      if (!fresh.length) break;
      const fill: Region[] = [], cut: Region[] = [];
      const nb = next.map(bb);
      for (const f of fresh) {
        const fb = pad(bb(f), 0.02);
        const cand = next.filter((_, i) => hit(nb[i]!, fb));
        const owners = cand.length <= 1 ? cand : touching(cand, offset([f], 0.01), 1e-9);
        (owners.length === 1 && !closesHole(next, f) ? fill : cut).push(f);
      }
      if (cut.length) g = touching(difference(g, offset(cut, gap / 2 + 0.01, FIND_TOL)), r, 1e-9);
      // The fill reaches past the search tolerance into the walls, so it closes the space fully
      // (a fill only as wide as the space found leaves hairline cracks along the walls).
      if (fill.length) filled = union(filled, offset(fill, 2 * FIND_TOL));
      next = union(union(r, g), filled);
      changed = fresh;
    }
  }
  next = dropSlivers(next, r);
  if (next.length < r.length) return { r, grew: false, pockets: 0 }; // two details met (numerical corner case): keep the drawing
  const sealed = sealedPockets(next, orig, gap, w);
  if (sealed.length) next = union(next, offset(sealed, 0.001));
  return { r: next, grew: totalArea(next) - totalArea(r) > 1e-6, pockets: sealed.length };
}

/**
 * Growth and fills can meet at single points, which make invalid solid faces: separate them with
 * the smallest opening that does (at most 0.002 mm, far inside the 0.01 mm tolerance; 0.0005 mm,
 * as import uses, can leave touches where the arcs are coarser than the offset). Only regions that
 * touch themselves are opened, and the drawing is added back so none of it is lost; a separation
 * that still loses a measurable part of the drawing (grid rounding) or merges regions is not used.
 */
function separateTouches(r: Region[], orig: Region[]): Region[] {
  if (!validateRegions(r).touchings) return r;
  const ob = orig.map(bb);
  return r.map((g) => {
    if (!validateRegions([g]).touchings) return g;
    const gb = bb(g);
    const own = orig.filter((_, i) => hit(ob[i]!, gb));
    for (const d of [0.0005, 0.001, 0.002]) {
      const sep = union(opening([g], d, d), intersection(own, [g]));
      if (sep.length === 1 && validateRegions(sep).touchings === 0 && totalArea(difference(intersection(own, [g]), sep)) < 1e-6) return sep[0]!;
    }
    return g;
  });
}

/** Would filling `f` close one of the holes of `r` (most of the hole's area lies in `f`)? */
function closesHole(r: Region[], f: Region): boolean {
  const fb = pad(bb(f), 0.02);
  return r.some((o) =>
    o.holes.some((h) => {
      const hr: Region = { outer: [...h].reverse(), holes: [] };
      return hit(bb(hr), fb) && totalArea(intersection([hr], [f])) > 0.5 * Math.abs(ringArea(h));
    }),
  );
}

/**
 * The pockets that growth sealed off: new holes without room for full lines round them and `gap` between those.
 * A new hole with that room stays open. An O drawn as a loop with a small slit is closed by growth, and must not become a blot.
 */
const sealedPockets = (r: Region[], a: Region[], gap: number, w: number): Region[] => extraHoles(r, a).filter((h) => !offset([h], -w - Math.max(gap, LINE) / 2, FIND_TOL).length);

/**
 * The lines round a new hole that stays open get the least width too: where growth closed a slit, the bridge over it
 * is as thin as the last step made it. They grow into the hole while room of `gap` stays in it and to what lies in it.
 * When that is not enough and only a full hole makes them wide enough, it is filled, but never over a part of the drawing.
 */
function firmHoles(r: Region[], a: Region[], w: number, gap: number, step: number, thinOf: typeof thinLines): Region[] {
  for (const h of extraHoles(r, a)) {
    // Only what goes round the hole: a thin line that lies in it is not the bridge.
    const round = difference(offset([h], w), [h]), wide = [box(pad(bb(h), 3 * w + 1))], within = touching(r, offset([h], -FIND_TOL), 1e-9).filter((g) => totalArea(difference([{ outer: g.outer, holes: [] }], [h])) < 1e-9);
    const thin = (x: Region[]): boolean => touching(thinOf(intersection(x, wide), w, FIND_TOL), round, 1e-9).length > 0;
    if (!thin(r)) continue;
    let made: Region[] | null = null;
    for (let d = step; d <= w && offset([h], -d - Math.max(gap, LINE) / 2, FIND_TOL).length; d += step) {
      const grown = difference([h], offset([h], -d, FIND_TOL));
      if (within.length && totalArea(intersection(offset(grown, Math.max(gap, SEAM)), within)) > 1e-9) break;
      const next = union(r, offset(grown, 0.001));
      if (!thin(next)) { made = next; break; }
    }
    if (!made && !within.length) {
      const full = union(r, offset([h], 0.001));
      if (!thin(full)) made = full;
    }
    if (made) r = made;
  }
  return r;
}

/** Holes of `r` that are not the (largest) remainder of one of `a`'s holes. */
function extraHoles(r: Region[], a: Region[]): Region[] {
  const asRegion = (h: Region['outer']): Region => ({ outer: [...h].reverse(), holes: [] });
  const orig = a.flatMap((g) => g.holes.map(asRegion));
  // Test the smallest possible owner first. A successful match rules
  // out every larger enclosing counter, including a complex outer frame.
  const candidates = orig.map((hole, i) => ({
    hole, i, bounds: regionBounds(hole), area: Math.abs(ringArea(hole.outer)),
  })).sort((a, b) => a.area - b.area);
  const best = new Map<number, { area: number; hole: Region }>();
  const extra: Region[] = [];
  for (const g of r)
    for (const h of g.holes) {
      const hr = asRegion(h);
      const area = Math.abs(ringArea(h));
      const hb = regionBounds(hr);
      // The owner is the smallest original hole that contains its bounds and holds most of it: an island inside a counter
      // has holes of its own, which also lie inside the surrounding counter.
      let owner = -1;
      for (const candidate of candidates) {
        const b = candidate.bounds;
        // Growth can only shrink a counter. A large nested counter may cover most of
        // its parent, so majority overlap alone can assign both to the child.
        // Allow for rounding when the original trace first enters the clipping grid.
        if (b.min[0] > hb.min[0] + SEAM || b.min[1] > hb.min[1] + SEAM ||
            b.max[0] < hb.max[0] - SEAM || b.max[1] < hb.max[1] - SEAM) continue;
        if (totalArea(intersection([hr], [candidate.hole])) > 0.5 * area) {
          owner = candidate.i;
          break;
        }
      }
      if (owner < 0) {
        extra.push(hr);
        continue;
      }
      const cur = best.get(owner);
      if (!cur) best.set(owner, { area, hole: hr });
      else if (area > cur.area) {
        extra.push(cur.hole);
        best.set(owner, { area, hole: hr });
      } else extra.push(hr);
    }
  return extra;
}

/** Remove hairline holes created by growth (holes that are new and tiny); real holes are never touched. */
function dropSlivers(next: Region[], prev: Region[]): Region[] {
  const prevHoles = prev.flatMap((g) => g.holes.map((h) => Math.abs(ringArea(h))));
  const minReal = prevHoles.length ? Math.min(...prevHoles) : Infinity;
  const limit = Math.min(0.01, minReal / 2);
  return next.map((g) => ({ outer: g.outer, holes: g.holes.filter((h) => Math.abs(ringArea(h)) >= limit) }));
}

/**
 * The drawing's very points where a ring runs along it. Cutting and joining rounds every new point to
 * the grid, which would shave slivers off the drawing and leave a second set of points on its edges.
 */
function ontoDrawing(x: Ring, edges: EdgeIndex): Ring {
  const near = x.map((p) => { const f = edges.nearest(p); return f && f.d < 2e-3 ? { ...edges.edges[f.edge]!, t: f.t } : null; });
  const out: Ring = [];
  x.forEach((p, i) => {
    const q = x[(i + 1) % x.length]!, e = near[i], f = near[(i + 1) % x.length], b = near[(i + x.length - 1) % x.length];
    const drawn = e && edges.rings[e.ring]!;
    // A drawn point itself is added by the run it lies on.
    if (!e || !b || !f || b.ring !== e.ring || f.ring !== e.ring) out.push(drawn && e.t < 1e-9 ? drawn[e.i]! : drawn && e.t > 1 - 1e-9 ? drawn[(e.i + 1) % drawn.length]! : p);
    if (!drawn || !f || f.ring !== e.ring) return;
    const pts: Ring = [];
    let len = 0, last = p;
    const step = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (let k = e.i; k !== f.i && len <= 1.1 * step + 6e-3; ) {
      k = (k + 1) % drawn.length;
      const v = drawn[k]!;
      len += Math.hypot(v[0] - last[0], v[1] - last[1]);
      pts.push(v);
      last = v;
    }
    if (len <= 1.1 * step + 6e-3) out.push(...pts);
  });
  return out.filter((p, i) => { const q = out[(i + 1) % out.length]!; return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > 1e-9; });
}

/** Grown edges: farthest a fair curve may leave them, and the waves that go (mm). Where added material ends is free, within the rules. */
const GROWTH_TOL = 0.1, GROWTH_WAVE = 3, GROWTH_GRAIN = 0.07;
/** Edges shorter than this many line widths (a button's cross, a snap) are only trimmed: a curve would change their shape. */
const SMALL = 16;
/** Up to so many places are searched one by one; cutting out more takes longer than the whole. */
const FEW = 40;

/**
 * Growing step by step leaves fins and notches much smaller than any line. The fins go unless the
 * drawing has them or a part needs them for its width; the notches are filled unless they belong to
 * a narrow gap of the drawing (`gaps`).
 */
function trimGrowth(r: Region[], a: Region[], edges: EdgeIndex, w: number, gap: number, gaps: Region[]): Region[] {
  // Fine arcs: they are part of the result.
  const k = 0.4 * w, tol = 0.0004;
  if (!(k > 0)) return r;
  const same = (x: Region[], g: Region) => x.length === 1 && x[0]!.holes.length === g.holes.length;
  const boxes = a.map(bb);
  const trimmed = r.map((g) => {
    const mine = touching(a.filter((_, i) => hit(boxes[i]!, bb(g))), [g], 1e-9);
    let next = touching(union(opening([g], k, tol), mine), mine, 1e-9);
    const fins = difference([g], next).filter((x) => regionArea(x) > 1e-5);
    if (fins.length) {
      // Only beside a fin that went can a part have become thin.
      const spots = fins.map((x) => pad(bb(x), w));
      const near = (x: Region[], at: B[]) => thinParts(at.length > FEW ? x : intersection(x, at.map((s) => box(pad(s, 2 * w)))), w, FIND_TOL);
      const now = near(next, spots).filter((x) => { const b = bb(x); return regionArea(x) > 1e-4 && spots.some((s) => hit(s, b)); });
      const thin = now.length ? difference(now, offset(near([g], now.map((x) => pad(bb(x), w))), 3 * FIND_TOL)).filter((x) => regionArea(x) > 1e-4) : [];
      if (thin.length) next = union(next, touching(fins, offset(thin, w / 2), 1e-9));
    }
    if (!same(next, g)) next = [g];
    // A sharp inside corner of the drawing is no notch: only those beside added material are.
    const beside = offset(difference(next, mine).filter((x) => regionArea(x) > 1e-5), 0.005);
    const notches = touching(difference(closing(next, k, tol), next).filter((x) => regionArea(x) > 1e-5 && !touching(gaps, [x], 1e-9).length), beside, 1e-7);
    return { next, notches };
  });
  const fill = (bad: Region[]) => trimmed.map(({ next, notches }, k) => {
    const left = bad.length ? notches.filter((x) => !touching([x], bad, 1e-9).length) : notches, full = left.length ? union(next, left) : next;
    return same(full, r[k]!) ? full[0]! : next[0]!;
  });
  // A filled notch must not come too near to what is beside it.
  let full = fill([]);
  const near = gap > 0 ? difference(narrowGaps(full, gap, FIND_TOL), gaps).filter((x) => regionArea(x) > 1e-5) : [];
  if (near.length) full = fill(offset(near, 0.02));
  return full.map((g, k) => {
    const back = { outer: ontoDrawing(g.outer, edges), holes: g.holes.map((x) => ontoDrawing(x, edges)) };
    return validateRegions([back]).valid ? back : r[k]!;
  });
}

/**
 * Fair curves for the edges that grew. The drawing's own edges keep their points, apart from short
 * bits between two grown parts; no curve cuts into the drawing. Where a curve would leave a part
 * thinner, or a gap narrower, than growing had made it, it keeps closer to the grown edge.
 */
function fairGrowth(r: Region[], a: Region[], edges: EdgeIndex, drawn: FairOptions, w: number, gap: number): Region[] {
  // Only a sharp turn is a corner here: the shallow ones are where one step of growth met another.
  const o = { ...drawn, tipsAsTheyAre: true, grainMm: Math.min(GROWTH_GRAIN, drawn.grainMm), cornerAngleDeg: Math.max(60, drawn.cornerAngleDeg), toleranceMm: GROWTH_TOL, waveMm: GROWTH_WAVE, done: new Map<string, [number, number][]>() };
  const key = (p: readonly [number, number]) => Math.round(p[0] * SCALE) * 2 ** 26 + Math.round(p[1] * SCALE);
  const own = new Set(edges.rings.flatMap((x) => x.map(key)));
  const least = 12 * o.grainMm, boxes = a.map(bb);
  const grown = r.map((g) => [g.outer, ...g.holes].map((x) => {
    const n = x.length, kept = x.map((p) => own.has(key(p)));
    const start = kept.indexOf(false);
    if (start < 0) return kept;
    for (let i = start; i < start + n; ) {
      let j = i, len = 0;
      while (j < start + n && kept[j % n]) {
        if (j > i) len += Math.hypot(x[j % n]![0] - x[(j - 1) % n]![0], x[j % n]![1] - x[(j - 1) % n]![1]);
        j++;
      }
      if (j > i && len < least) for (let k = i; k < j; k++) kept[k % n] = false;
      i = Math.max(j, i + 1);
    }
    return kept;
  }));
  const mine = r.map((g) => a.filter((_, i) => hit(boxes[i]!, bb(g)) && touching([a[i]!], [g], 1e-9).length));
  // A mere rim around the drawing is as smooth as the drawing.
  const rim = r.map((g, k) => totalArea(difference([g], offset(mine[k]!, 0.04))) < 1e-4);
  const pass = (g: Region, k: number, shareAt?: (p: readonly [number, number]) => number, wideAt?: (p: readonly [number, number]) => boolean): Region => {
    if (rim[k] || grown[k]!.every((x) => x.every(Boolean))) return g;
    const old = [g.outer, ...g.holes], curves = untilClear([g.outer, ...g.holes], shareAt ? { ...o, shareAt, wideAt } : o, (x) => x,
      (x, q, i) => {
        // A small part keeps its shape: the curve's freedom goes with the length of the edge.
        const len = x.reduce((s, p, j) => s + Math.hypot(p[0] - x[(j + 1) % x.length]![0], p[1] - x[(j + 1) % x.length]![1]), 0);
        if (len < SMALL * w) return x;
        const own = { ...q, toleranceMm: Math.min(q.toleranceMm, Math.max(len / 200, drawn.toleranceMm / 2)), waveMm: Math.min(q.waveMm, Math.max(len / 12, 10 * q.grainMm)) };
        const y = fairBetween(x, grown[k]![i]!.map((kept, j) => kept || q.shareAt?.(x[j]!) === 0), own, edges);
        return wobble(y) < wobble(x) ? y : x;
      });
    const build = ([outer, ...holes]: Ring[]): Region | null => {
      let next = normalize([{ outer: outer!, holes }]);
      if (totalArea(difference(mine[k]!, next)) > 1e-7) next = union(next, mine[k]!);
      // Loops where a curve met itself, far smaller than one dot of the nozzle.
      if (next.length > 1) next = next.filter((x) => regionArea(x) > 1e-3);
      return next.length === 1 && next[0]!.holes.length === g.holes.length && validateRegions(next).valid ? next[0]! : null;
    };
    const whole = build(curves);
    if (whole) return whole;
    // One edge that does not work out must not keep the others rough.
    let best = g;
    const used = old.slice();
    curves.forEach((x, i) => {
      const was = used[i]!;
      used[i] = x;
      const next = build(used);
      if (next) best = next;
      else used[i] = was;
    });
    return best;
  };
  let next = r.map((g, k) => pass(g, k));
  let held: { b: B; share: number }[] = [];
  const seek = (x: Region[]) => [w > 0 ? thinParts(x, w, FIND_TOL) : [], gap > 0 ? narrowGaps(x, gap, FIND_TOL) : []] as const;
  // Only around the places that were changed: what grew, later what is held.
  const added = difference(r, a).filter((x) => regionArea(x) > 1e-5).map((x) => pad(bb(x), Math.max(w, gap)));
  const seen = (x: Region[], spots = held.length ? held.map((q) => q.b) : added) => {
    const reach = 2 * Math.max(w, gap) + 1, inner = union(spots.map((q) => box(q)), []), wide = union(spots.map((q) => box(pad(q, reach))), []);
    return seek(totalArea(wide) > 0.6 * totalArea(all) ? x : intersection(x, wide)).map((q) => touching(q, inner, 1e-9));
  };
  const all = [box(bounds(r)!)];
  let before: Region[][] | undefined;
  // A line left too thin first gets a curve that swings out farther (`shareAt` 1, `wideAt`); then the curves keep closer to the grown edge.
  for (const share of [0, 0.3, 0.05]) {
    const now = seen(next).map((x) => x.filter((q) => regionArea(q) > 1e-3));
    if (!now.some((x) => x.length)) break;
    // Looked up before anything is held, and only where something was found: what is held later lies there too.
    // A wedge the drawing has may not become a narrower one either.
    if (!before) { const [thin, spaces] = seen(r, now.flat().map((q) => pad(bb(q), Math.max(w, gap)))); before = [offset(thin!, 3 * FIND_TOL), offset(spaces!, 0.005)]; }
    const worse = now.flatMap((x, i) => difference(x, before![i]!).filter((q) => regionArea(q) > (i ? 3e-4 : 1e-3)).map((q) => ({ b: pad(bb(q), Math.max(w, gap)), share: share || (i ? 0.3 : 1) })));
    if (!worse.length) break;
    held = [...held, ...worse];
    const on = (p: readonly [number, number]) => held.some((x) => p[0] >= x.b.min[0] && p[0] <= x.b.max[0] && p[1] >= x.b.min[1] && p[1] <= x.b.max[1]);
    const at = (p: readonly [number, number]) => held.reduce((m, x) => (p[0] >= x.b.min[0] && p[0] <= x.b.max[0] && p[1] >= x.b.min[1] && p[1] <= x.b.max[1] ? Math.min(m, x.share) : m), 1);
    next = r.map((g, k) => (held.some((x) => hit(x.b, bb(g))) ? pass(g, k, at, (p) => on(p) && at(p) === 1) : next[k]!));
  }
  return next;
}

/**
 * Slits and spikes of hundredths of a millimetre, left where grown edges met: two upright edges a hair
 * apart on the wall. `spare`: all the drawing that may go for it, together; `thicken` calls more than
 * a little over that a loss.
 */
function withoutNeedles(r: Region[], spare: { mm2: number }): Region[] {
  const NEEDLE = 0.3, CUT = 0.1, ADDS = 0.01, TAKES = 2e-5;
  /** Take away the inward corners right beside point k, no farther apart than the needle there is long, some times over. */
  const reflex = (q: Ring, k: number, needle: number): boolean => {
    for (const d of [-1, 1]) {
      const n = q.length, j = (k + d + n) % n, a = q[(j + n - 1) % n]!, b = q[j]!, c = q[(j + 1) % n]!;
      if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) >= 0 || Math.hypot(c[0] - a[0], c[1] - a[1]) > Math.min(NEEDLE, 6 * needle)) continue;
      q.splice(j, 1);
      return true;
    }
    return false;
  };
  const clean = (ring: Ring): Ring => {
    const q = [...ring];
    for (let i = 0, still = 0; q.length > 4 && still < q.length; ) {
      const n = q.length, k = i % n, a = q[(k + n - 1) % n]!, b = q[k]!, c = q[(k + 1) % n]!;
      const u = [b[0] - a[0], b[1] - a[1]] as const, v = [c[0] - b[0], c[1] - b[1]] as const;
      const turn = u[0] * v[1] - u[1] * v[0], along = u[0] * v[0] + u[1] * v[1], short = Math.min(Math.hypot(...u), Math.hypot(...v));
      // A sharp point back on itself, or a step too small to be one. A left turn is material: hardly any may go.
      const sharp = Math.abs(Math.atan2(turn, along)) > (short < 0.004 ? 0.4 : 2.4);
      if (sharp && short < NEEDLE && Math.abs(turn) / 2 < (turn > 0 ? Math.min(TAKES, spare.mm2) : ADDS)) {
        if (turn > 0) spare.mm2 -= turn / 2;
        q.splice(k, 1);
        i = Math.max(0, k - 2);
        still = 0;
      } else if (turn > 0 && short < NEEDLE && Math.abs(Math.atan2(turn, along)) > 1.75 && reflex(q, k, short)) {
        // A tip of the drawing sticking out of its grown end: nothing of it may go, so the end is filled up to it.
        i = Math.max(0, k - 3);
        still = 0;
      } else { i = k + 1; still++; }
    }
    return q;
  };
  /** An inward corner cut off by a rim of a few hundredths: back to where the edges beside it meet. */
  const square = (ring: Ring): Ring => {
    const q = [...ring];
    for (let i = 0; i < q.length && q.length > 4; i++) {
      const n = q.length, a = q[(i + n - 1) % n]!, b = q[i]!, c = q[(i + 1) % n]!, d = q[(i + 2) % n]!;
      const u = [b[0] - a[0], b[1] - a[1]] as const, m = [c[0] - b[0], c[1] - b[1]] as const, v = [d[0] - c[0], d[1] - c[1]] as const, short = Math.hypot(...m);
      const t = Math.atan2(u[0] * m[1] - u[1] * m[0], u[0] * m[0] + u[1] * m[1]), s = Math.atan2(m[0] * v[1] - m[1] * v[0], m[0] * v[0] + m[1] * v[1]);
      if (short > CUT || t > -0.4 || s > -0.4 || t + s < -2.6) continue;
      const k = (m[0] * v[1] - m[1] * v[0]) / (u[0] * v[1] - u[1] * v[0]);
      if (!(k > 0) || k * Math.hypot(...u) > 1.5 * short) continue;
      q[i] = [b[0] + u[0] * k, b[1] + u[1] * k];
      q.splice((i + 1) % n, 1);
    }
    return q;
  };
  return r.map((g) => {
    const next = { outer: square(clean(g.outer)), holes: g.holes.map((x) => square(clean(x))) };
    return [next.outer, ...next.holes].every((x, i) => x.length === [g.outer, ...g.holes][i]!.length) || !validateRegions([next]).valid ? g : next;
  });
}

/**
 * Edges that run back over themselves and on again: laying grown edges onto the drawing's points can leave
 * such folds, and where cleaning up a part does not work out (`withoutNeedles`) they all stay. A fold has no
 * width, but later steps take its ends for places where the outline touches itself and make a dot there.
 * Only tips of no width go, and points that lie on what is left, so the shape stays what it is.
 */
export function withoutFolds(r: Region[]): Region[] {
  const ON = 5e-4;
  const off = (p: Vec2, a: Vec2, b: Vec2) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  const flat = (ring: Ring): Ring => {
    const q = [...ring];
    // First the tips of folds, which may reach past the outline; then what is left of them.
    for (const tips of [true, false]) for (let i = 0, still = 0; q.length > 4 && still < q.length; ) {
      const n = q.length, k = i % n, at = (j: number) => q[(k + j + n) % n]!, a = at(-1), b = at(0), c = at(1);
      const u = [b[0] - a[0], b[1] - a[1]] as const, v = [c[0] - b[0], c[1] - b[1]] as const;
      const back = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) > 2.97;
      if (back && (tips ? Math.min(off(a, b, c), off(c, a, b)) : Math.min(off(b, c, at(2)), off(b, at(-2), a))) < ON) { q.splice(k, 1); i = Math.max(0, k - 2); still = 0; } else { i = k + 1; still++; }
    }
    return q;
  };
  return r.map((g) => {
    const next = { outer: flat(g.outer), holes: g.holes.map(flat) };
    return [next.outer, ...next.holes].every((x, i) => x.length === [g.outer, ...g.holes][i]!.length) || !validateRegions([next]).valid ? g : next;
  });
}

/** Thin lines made wider, and what is still thin or too close afterwards. */
export function thicken(a: Region[], o: ThickenOptions): ThickenResult {
  const { issues, ...grown } = widen(a, o), check = checkWidened(grown.regions, o);
  return { ...grown, ...check, issues: [...issues, ...check.issues] };
}

/** `thicken` without the check at its end, for a size that is only tried: `checkWidened` can follow for the one that is kept. */
export function widen(drawing: Region[], o: ThickenOptions): Omit<ThickenResult, 'remainingThin' | 'analysis' | 'alternatives'> {
  const issues: Issue[] = [];
  o.onStep?.('widen');
  // What the pen drew is the drawing from here on.
  const drawn = o.pen && o.fair && o.minFeatureWidthMm > 0 ? penned(drawing, o.pen, o.fair, o.minFeatureWidthMm, o.minGapMm) : null, a = drawn?.regions ?? drawing;
  const w = o.minFeatureWidthMm;
  const step = Math.max(0.005, o.stepMm);
  const holesBefore = countHoles(a);
  let r = a;
  let iterations = 0;
  let pockets = 0;
  // A picture's sharp corners stay sharp: widening the very tip of a thick line would hang a knob on it.
  const thinOf = o.fair ? thinLines : thinParts;

  // Manual extra thickness: grow everything, with the same spacing protection.
  const extra = Math.max(0, o.extraOutlineMm ?? 0);
  if (extra > 0) {
    const steps = Math.ceil(extra / step);
    const s = extra / steps;
    const res = growLoop(r, s, o.minGapMm, steps, (x) => x, a, false, w);
    r = res.r;
    iterations += res.iterations;
    pockets += res.pockets;
  }

  // Automatic thickening of thin parts only. First every thin stroke is widened evenly along its
  // centre line (smooth edges, round ends); the spacing rules then cut back what comes too close.
  // Step growth finishes whatever is still thin (usually only where a cut was needed).
  if (w > 0 && (o.centreLine ?? true)) {
    // Spaces are searched 2·FIND_TOL wider than the minimum, so one just under it is not missed by
    // the coarser search arcs; the drawing's own spaces are taken at the same width.
    const res = centreLineGrowth(r, w, o.minGapMm, a, o.minGapMm > 0 ? offset(narrowGaps(a, o.minGapMm + 2 * FIND_TOL, FIND_TOL), 0.005 + FIND_TOL) : [], thinOf, !!o.fair);
    r = res.r;
    if (res.grew) iterations++;
    pockets += res.pockets;
  }
  if (w > 0) {
    const maxIter = Math.ceil(w / (2 * step)) + 4;
    const res = growLoop(r, step, o.minGapMm, maxIter, (x, prev) => (prev ? thinNear(x, w, prev, step, o.minGapMm, thinOf) : thinOf(x, w, FIND_TOL)), a, !!o.fair, w);
    r = res.r;
    iterations += res.iterations;
    pockets += res.pockets;
    o.onGrown?.(r);
  }

  // Spacing safety pass. Growth from several seeds can leave a space narrower than the minimum that
  // the drawing did not have: a pocket or sealed channel inside one detail (filled: it is not part
  // of the design, and filling it merges nothing), or a narrowing between two details (the added
  // material around it is removed, and growth left detached from the artwork is dropped).
  let gapsBefore: Region[] = [];
  o.onStep?.('gaps');
  if (r !== a && o.minGapMm > 0) {
    // Finding gaps uses the coarser search tolerance; the final width check below is exact.
    const before = gapsBefore = offset(narrowGaps(a, o.minGapMm, FIND_TOL), 0.005 + FIND_TOL);
    const m = o.minGapMm;
    let changed: Region[] | null = null;
    for (let round = 0; round < 4; round++) {
      // After the first round, only the surroundings of the last round's edits can hold new gaps
      // (an edit reaches at most m/2 + step, and a gap is found within m of it): search windows
      // around them, wide enough that the windows' own cut edges stay outside the kept area.
      let found: Region[];
      if (!changed) found = narrowGaps(r, m, FIND_TOL);
      else {
        const reach = 1.5 * m + step + 0.5;
        const inner = union(changed.map((x) => box(pad(bb(x), reach))), []);
        const win = union(changed.map((x) => box(pad(bb(x), reach + 2 * m + 1))), []);
        found = touching(intersection(narrowGaps(intersection(r, win), m, FIND_TOL), union(changed.map((x) => box(pad(bb(x), reach + m))), [])), inner, 1e-9);
      }
      const fresh = difference(found, before).filter((g) => Math.abs(ringArea(g.outer)) > 1e-6);
      changed = fresh;
      if (!fresh.length) break;
      const fill: Region[] = [], cut: Region[] = [];
      const rbs = r.map(bb);
      for (const g of fresh) {
        const gb = pad(bb(g), 0.02);
        const cand = r.filter((_, i) => hit(rbs[i]!, gb));
        // One detail around the gap (bounding boxes settle most cases without clipping): fill it.
        const owners = cand.length <= 1 ? cand.length : touching(cand, offset([g], 0.01), 1e-9).length;
        // A counter of the drawing that growth made too narrow gets its space back instead.
        (owners === 1 && !(o.fair && closesHole(a, g)) ? fill : cut).push(g);
      }
      if (fill.length) {
        const next = union(r, offset(fill, 0.001));
        // What the drawing's own narrow gaps left of a filling can hang on nothing: that would be a loose crumb.
        r = next.length > r.length ? touching(next, a, 1e-9) : next;
      }
      if (cut.length) r = touching(union(difference(r, offset(cut, o.minGapMm / 2 + step)), a), a, 1e-9);
      r = dropSlivers(r, a);
    }
  }
  // Growth that seals off a hairline pocket (a corner of a counter, or a narrow notch) creates an extra hole
  // too small for full lines and the minimum gap; those pockets are filled and reported.
  if (r !== a) {
    const extra = sealedPockets(r, a, o.minGapMm, w);
    if (extra.length) r = union(r, offset(extra, 0.001));
    const n = extra.length + pockets;
    if (n) issues.push({ severity: 'info', code: 'thicken-pockets', message: `${n} hairline pocket${n === 1 ? '' : 's'} sealed off by thickening ${n === 1 ? 'was' : 'were'} filled (each without room for full lines and the ${fmt(o.minGapMm)} mm minimum gap).` });
  }
  if (r !== a) r = separateTouches(r, a);
  if (r !== a && o.fair) {
    o.onStep?.('edges');
    const rings = a.flatMap((g) => [g.outer, ...g.holes]), edges = new EdgeIndex(rings, 0.3);
    // Before as well: a curve takes its direction from the edge it leaves, and a fold of no width there turns it round.
    const spare = { mm2: 4e-5 }, trimmed = withoutNeedles(trimGrowth(r, a, edges, w, o.minGapMm, gapsBefore), spare);
    r = withoutFolds(withoutNeedles(fairGrowth(trimmed, a, edges, o.fair, w, o.minGapMm), spare));
  }

  if (r !== a && w > 0) r = firmHoles(r, a, w, o.minGapMm, step, thinOf);

  // Never lose artwork, never close a counter (both are guaranteed by construction; checked anyway).
  let lost = difference(a, r);
  if (r !== a && totalArea(lost) > 5e-5) {
    r = union(r, a);
    lost = difference(a, r);
  }
  if (totalArea(lost) > 1e-4) issues.push({ severity: 'error', code: 'thicken-lost', message: 'Thickening removed part of the artwork. This is a bug; the original artwork is kept.' });
  if (countHoles(r) < holesBefore) issues.push({ severity: 'error', code: 'thicken-holes', message: 'Thickening closed a hole or counter. This is a bug; the original artwork is kept.' });
  if (issues.some((i) => i.severity === 'error')) r = a;

  // Growth at the outermost edge makes the design larger than the size that was asked for: say so.
  const b0 = bounds(drawing), b1 = bounds(r);
  if (b0 && b1) {
    const w0 = b0.max[0] - b0.min[0], h0 = b0.max[1] - b0.min[1], w1 = b1.max[0] - b1.min[0], h1 = b1.max[1] - b1.min[1];
    if (w1 - w0 > 0.01 || h1 - h0 > 0.01)
      issues.push({ severity: 'info', code: 'thicken-size', message: `Thickening made the design ${fmt(w1)} × ${fmt(h1)} mm (drawn at ${fmt(w0)} × ${fmt(h0)} mm), because thin parts at its outer edge grew. Reduce the size slightly if the outer dimension must be exact.` });
  }

  const added = difference(r, drawing);
  return { regions: r, added, addedAreaMm2: totalArea(added), iterations, issues };
}

/** The widths of a widened drawing at full precision, and what can be done about parts that stay thin. */
export function checkWidened(r: Region[], o: Pick<ThickenOptions, 'minFeatureWidthMm' | 'minGapMm' | 'longestMm'> & { fair?: unknown }): Pick<ThickenResult, 'remainingThin' | 'analysis' | 'alternatives' | 'issues'> {
  const issues: Issue[] = [], w = o.minFeatureWidthMm;
  const after = analyzeWidths(r, { minFeatureWidthMm: w, minGapMm: o.minGapMm, sharpCorners: !!o.fair });
  const alternatives: Alternative[] = [];
  if (after.thin.length && after.minWidthMm !== null) {
    issues.push({
      severity: 'warning',
      code: 'thicken-conflict',
      message: `${after.thin.length} part${after.thin.length === 1 ? '' : 's'} could not be thickened to ${fmt(w)} mm without merging with neighbouring details or closing a gap (thinnest strokes now about ${fmt(after.minWidthMm)} mm wide). The artwork was not altered there.`,
    });
    if (o.longestMm && after.minWidthMm > 0) {
      const target = (o.longestMm * w) / after.minWidthMm;
      alternatives.push({ code: 'enlarge', longestMm: Math.ceil(target), message: `Enlarge the design to about ${Math.ceil(target)} mm on its longest side, so the narrowest part reaches ${fmt(w)} mm.` });
    }
    alternatives.push({ code: 'reduce-minimum', minFeatureWidthMm: Math.max(0.01, Math.floor(after.minWidthMm * 100) / 100), message: `Accept a smaller minimum width of ${fmt(Math.floor(after.minWidthMm * 100) / 100)} mm for this design.` });
    alternatives.push({ code: 'adjust-spacing', message: `Reduce the minimum gap (now ${fmt(o.minGapMm)} mm) or move the highlighted details apart in your drawing.` });
    const thinArea = totalArea(after.thin);
    alternatives.push({ code: 'remove-thin', message: `Leave out the ${after.thin.length} part${after.thin.length === 1 ? '' : 's'} that cannot be printed (about ${fmt(thinArea)} mm² of artwork, thinner than ${fmt(w)} mm); the rest stays exactly as it is.` });
  }
  return { remainingThin: after.thin, analysis: after, issues, alternatives };
}
