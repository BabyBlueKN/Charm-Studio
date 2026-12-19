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
import { mayIntersect, overlapsArea, bounds, closing, opening, regionBounds, countHoles, simplify, difference, intersection, offset, rect, ringArea, totalArea, touching, union } from './clip';
import { analyzeWidths, fmt, narrowGaps, thinParts } from './analysis';
import { medialEnvelope } from './medial';
import { contourDefaults } from '@charm-studio/defaults';
import type { Issue, Region } from './types';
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
  /** Read-only sizing hint. Step growth and spacing checks can still change the outline. */
  onCentreLine?: (regions: Region[]) => void;
}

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
 * One growth step from every seed (a thin part, or a whole detail for uniform growth). Seeds are
 * grouped by the detail they belong to, and each group is worked in the union of small windows
 * around its seeds (one pass per detail, not per seed: a script word is one detail with dozens of
 * thin strokes). A detail may not grow:
 * - within (gap + step) of any other detail, so even if both grow this step they stay `gap` apart;
 * - into its own narrow spaces (counters, notches) narrower than gap + 2·step.
 */
function growStep(r: Region[], seeds: Region[], step: number, gap: number): Region[] {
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
    const keepOut = union(near.length ? offset(near, gap + step) : [], selfNarrow);
    g = intersection(g, zone);
    if (keepOut.length) g = difference(g, keepOut);
    // Only growth still attached to its own detail counts; a piece cut off by the protected
    // space would be a new, separate island. The local copy holds all of the detail inside the windows (where g lies), in small pieces that are quick to test.
    growth.push(...touching(g, ownLocal, 1e-9));
  }
  return growth;
}

/** Thin parts, searched only in windows around the previous thin parts (growth cannot create thin parts elsewhere). */
function thinNear(r: Region[], w: number, prev: Region[], step: number, gap: number): Region[] {
  const margin = w + 4 * step + gap;
  const windows = union(prev.map((g) => box(pad(bb(g), margin + w))), []);
  const local = intersection(r, windows);
  const t = thinParts(local, w, FIND_TOL);
  // Ignore fragments created by the window's own cut edges: keep those reaching the inner window.
  const inner = offset(windows, -w);
  return touching(t, inner, 1e-6);
}

/** Grow repeatedly by `step` from `seedsOf(R)`, never merging details, until there is nothing left to grow or no progress. */
function growLoop(a: Region[], step: number, gap: number, maxIter: number, seedsOf: (r: Region[], prev: Region[] | null) => Region[], orig: Region[] = a): { r: Region[]; iterations: number; blocked: boolean; pockets: number } {
  let r = a;
  let k = 0;
  let pockets = 0;
  let blocked = false;
  let prev: Region[] | null = null;
  for (; k < maxIter; k++) {
    const seeds = seedsOf(r, prev);
    if (seeds.length === 0) break;
    prev = seeds;
    const growth = growStep(r, seeds, step, gap);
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
    const sealed = extraHoles(next, orig);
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
function centreLineGrowth(r: Region[], w: number, gap: number, orig: Region[], before: Region[]): { r: Region[]; grew: boolean; pockets: number } {
  const thin = thinParts(r, w, FIND_TOL);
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
      const gi = difference(own[i]!, offset(intersection(others, win), gap, FIND_TOL));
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
  const sealed = extraHoles(next, orig);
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

export function thicken(a: Region[], o: ThickenOptions): ThickenResult {
  const issues: Issue[] = [];
  const w = o.minFeatureWidthMm;
  const step = Math.max(0.005, o.stepMm);
  const holesBefore = countHoles(a);
  let r = a;
  let iterations = 0;
  let pockets = 0;

  // Manual extra thickness: grow everything, with the same spacing protection.
  const extra = Math.max(0, o.extraOutlineMm ?? 0);
  if (extra > 0) {
    const steps = Math.ceil(extra / step);
    const s = extra / steps;
    const res = growLoop(r, s, o.minGapMm, steps, (x) => x, a);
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
    const res = centreLineGrowth(r, w, o.minGapMm, a, o.minGapMm > 0 ? offset(narrowGaps(a, o.minGapMm + 2 * FIND_TOL, FIND_TOL), 0.005 + FIND_TOL) : []);
    r = res.r;
    if (res.grew) iterations++;
    o.onCentreLine?.(r);
    pockets += res.pockets;
  }
  if (w > 0) {
    const maxIter = Math.ceil(w / (2 * step)) + 4;
    const res = growLoop(r, step, o.minGapMm, maxIter, (x, prev) => (prev ? thinNear(x, w, prev, step, o.minGapMm) : thinParts(x, w, FIND_TOL)), a);
    r = res.r;
    iterations += res.iterations;
    pockets += res.pockets;
  }

  // Spacing safety pass. Growth from several seeds can leave a space narrower than the minimum that
  // the drawing did not have: a pocket or sealed channel inside one detail (filled: it is not part
  // of the design, and filling it merges nothing), or a narrowing between two details (the added
  // material around it is removed, and growth left detached from the artwork is dropped).
  if (r !== a && o.minGapMm > 0) {
    // Finding gaps uses the coarser search tolerance; the final width check below is exact.
    const before = offset(narrowGaps(a, o.minGapMm, FIND_TOL), 0.005 + FIND_TOL);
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
        (owners === 1 ? fill : cut).push(g);
      }
      if (fill.length) r = union(r, offset(fill, 0.001));
      if (cut.length) r = touching(union(difference(r, offset(cut, o.minGapMm / 2 + step)), a), a, 1e-9);
      r = dropSlivers(r, a);
    }
  }
  // Every hole of the result must be one of the drawing's holes (possibly narrower). Growth that
  // seals off a hairline pocket (a corner of a counter, or a narrow notch) creates an extra hole
  // narrower than the minimum gap; those pockets are filled and reported.
  if (r !== a) {
    const extra = extraHoles(r, a);
    if (extra.length) r = union(r, offset(extra, 0.001));
    const n = extra.length + pockets;
    if (n) issues.push({ severity: 'info', code: 'thicken-pockets', message: `${n} hairline pocket${n === 1 ? '' : 's'} sealed off by thickening ${n === 1 ? 'was' : 'were'} filled (each narrower than the ${fmt(o.minGapMm)} mm minimum gap).` });
  }
  if (r !== a) r = separateTouches(r, a);

  // Never lose artwork, never close a counter (both are guaranteed by construction; checked anyway).
  const lost = difference(a, r);
  if (totalArea(lost) > 1e-4) issues.push({ severity: 'error', code: 'thicken-lost', message: 'Thickening removed part of the artwork. This is a bug; the original artwork is kept.' });
  if (countHoles(r) < holesBefore) issues.push({ severity: 'error', code: 'thicken-holes', message: 'Thickening closed a hole or counter. This is a bug; the original artwork is kept.' });
  if (issues.some((i) => i.severity === 'error')) r = a;

  // Growth at the outermost edge makes the design larger than the size that was asked for: say so.
  const b0 = bounds(a), b1 = bounds(r);
  if (b0 && b1) {
    const w0 = b0.max[0] - b0.min[0], h0 = b0.max[1] - b0.min[1], w1 = b1.max[0] - b1.min[0], h1 = b1.max[1] - b1.min[1];
    if (w1 - w0 > 0.01 || h1 - h0 > 0.01)
      issues.push({ severity: 'info', code: 'thicken-size', message: `Thickening made the design ${fmt(w1)} × ${fmt(h1)} mm (drawn at ${fmt(w0)} × ${fmt(h0)} mm), because thin parts at its outer edge grew. Reduce the size slightly if the outer dimension must be exact.` });
  }

  const added = difference(r, a);
  const after = analyzeWidths(r, { minFeatureWidthMm: w, minGapMm: o.minGapMm });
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
  return { regions: r, added, remainingThin: after.thin, analysis: after, addedAreaMm2: totalArea(added), iterations, issues, alternatives };
}
