import type { P3, Region } from '@charm-studio/contours';
import type { DraftRun } from '@charm-studio/document';

/** Nearest-point search radius for the local gap; wider gaps are reported as "over 1 mm". */
const GAP_SEARCH_MM = 1;
/** Faces this many indices either side of a run count as its own wall, not the facing wall. */
const NEIGHBOURS = 4;
/** Consecutive faces further apart than this start a new run (ring boundaries, fans). */
const RUN_BREAK_MM = 1;
/** A run continues across up to this many nominal facets between changed ones. */
const BRIDGE_FACES = 3;

export interface RunInput {
  entityId: string;
  walls: P3[][];
  angles: number[];
  nominalDeg: number;
  /** Faces at or above this height are the crown edge. */
  heightMm: number;
  /** Closing events from the sweep, in the kernel frame. */
  collisions: readonly { at: [number,number]; width: number }[];
  /** True when the draft needed contour repair rounds (self-intersection). */
  repaired: boolean;
  /** Roots of features already placed, for the gap to neighbouring features. */
  others: readonly Region[];
  /** Below this angle a reduced run needs a design decision (R23.5 §2.4). */
  decisionBelowDeg: number;
}

/**
 * Group per-facet draft changes into runs along the wall (R23.5 §2.5): one row per run of
 * nearby reduced (or over-drafted) facets, bridging a few nominal ones, with its extreme angle and location, the
 * likeliest §2.3 cause, and the local remaining gap measured from the run's root to the
 * nearest other root in this feature or a neighbouring one. Coordinates stay in the kernel
 * frame; the caller mirrors them for display.
 */
export function draftRuns(o: RunInput): DraftRun[] {
  const changed = o.angles.map((a,i) => ({ i, a })).filter(({ a }) => Math.abs(a - o.nominalDeg) >= 1e-7);
  if (!changed.length) return [];
  const top = (f: P3[]) => f.find(p => p[2] >= o.heightMm - 1e-9) ?? f[0]!;
  const zMin = (f: P3[]) => Math.min(...f.map(p => p[2]));
  const base = (f: P3[]) => { const z = zMin(f); return f.filter(p => p[2] <= z + 1e-9); };
  const groups: { i: number; a: number }[][] = [];
  for (const c of changed) {
    const g = groups[groups.length - 1];
    const last = g?.[g.length - 1];
    const kind = (a: number) => a < o.nominalDeg;
    if (g && last && c.i - last.i <= BRIDGE_FACES + 1 && kind(c.a) === kind(last.a)) {
      const p = top(o.walls[last.i]!), q = top(o.walls[c.i]!);
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) <= RUN_BREAK_MM) { g.push(c); continue; }
    }
    groups.push([c]);
  }
  // A closest pair on disjoint segments includes an endpoint. Check both
  // directions so a long opposing edge cannot hide its closest point.
  type Point = readonly number[];
  type Edge = { a: Point; b: Point; face: number };
  const edges: Edge[] = [];
  const local = o.walls.map((f, face) => {
    const points = base(f);
    const edge = { a: points[0]!, b: points.at(-1)!, face };
    edges.push(edge);
    return edge;
  });
  for (const r of o.others) for (const ring of [r.outer, ...r.holes])
    ring.forEach((a,i) => edges.push({a,b:ring[(i+1)%ring.length]!,face:-1}));
  // Index short edges by every occupied cell. Keep long edges separately
  // to bound memory even for extreme imported coordinates.
  const buckets = new Map<string, Edge[]>(), long: Edge[] = [];
  const cells = ({a,b}: Edge, pad: number, visit: (key: string) => void) => {
    const x0 = Math.floor(Math.min(a[0]!,b[0]!)/GAP_SEARCH_MM)-pad;
    const x1 = Math.floor(Math.max(a[0]!,b[0]!)/GAP_SEARCH_MM)+pad;
    const y0 = Math.floor(Math.min(a[1]!,b[1]!)/GAP_SEARCH_MM)-pad;
    const y1 = Math.floor(Math.max(a[1]!,b[1]!)/GAP_SEARCH_MM)+pad;
    if ((x1-x0+1)*(y1-y0+1) > 64) return false;
    for (let x=x0;x<=x1;x++) for (let y=y0;y<=y1;y++) visit(x+','+y);
    return true;
  };
  for (const e of edges) if (!cells(e,0,key => {
    const bucket = buckets.get(key);
    if (bucket) bucket.push(e);
    else buckets.set(key,[e]);
  })) long.push(e);
  const distance = (p: Point, {a,b}: Edge) => {
    const x = p[0]!-a[0]!, y = p[1]!-a[1]!;
    const u = b[0]!-a[0]!, v = b[1]!-a[1]!, l = u*u+v*v;
    const t = l ? Math.max(0,Math.min(1,(x*u+y*v)/l)) : 0;
    return Math.hypot(x-u*t,y-v*t);
  };
  const nearest = (edge: Edge, from: number, to: number) => {
    const {a,b} = edge;
    const left = Math.min(a[0]!,b[0]!)-GAP_SEARCH_MM, right = Math.max(a[0]!,b[0]!)+GAP_SEARCH_MM;
    const bottom = Math.min(a[1]!,b[1]!)-GAP_SEARCH_MM, topY = Math.max(a[1]!,b[1]!)+GAP_SEARCH_MM;
    let best = Infinity;
    const candidates = new Set(long);
    const indexed = cells(edge,1,key => {
      for (const e of buckets.get(key) ?? []) candidates.add(e);
    });
    for (const other of indexed ? candidates : edges) {
      if (other.face >= 0 && other.face >= from-NEIGHBOURS && other.face <= to+NEIGHBOURS) continue;
      const {a:p,b:q} = other;
      if (Math.max(p[0]!,q[0]!) < left || Math.min(p[0]!,q[0]!) > right ||
          Math.max(p[1]!,q[1]!) < bottom || Math.min(p[1]!,q[1]!) > topY) continue;
      const d = Math.min(distance(a,other),distance(b,other),distance(p,edge),distance(q,edge));
      if (d === 0 && other.face >= 0) continue; // shared endpoint at the ring seam
      if (d <= GAP_SEARCH_MM) best = Math.min(best,d);
    }
    return best;
  };
  return groups.map(g => {
    const reduced = g[0]!.a < o.nominalDeg;
    const extreme = g.reduce((m, c) => (reduced ? c.a < m.a : c.a > m.a) ? c : m);
    const from = g[0]!.i, to = g[g.length - 1]!.i;
    const tops = g.map(c => top(o.walls[c.i]!));
    const at = top(o.walls[extreme.i]!);
    let gap = Infinity;
    if (reduced) for (const c of g) gap = Math.min(gap, nearest(local[c.i]!, from, to));
    const slit = o.collisions.find(s => tops.some(p => Math.hypot(p[0] - s.at[0], p[1] - s.at[1]) <= 0.6));
    const cause = !reduced ? 'Corner transition wider than nominal (over-draft)'
      : slit ? `Intended opening would close (crown gap ${slit.width.toFixed(3)} mm)`
      : o.repaired ? 'Self-intersection of the drafted wall'
      : 'Facing walls in a narrow concavity or counter';
    const minDeg = Math.min(...g.map(c => c.a)), maxDeg = Math.max(...g.map(c => c.a));
    return {
      entityId: o.entityId, kind: reduced ? 'reduced' : 'over', fromFace: from, toFace: to, faces: g.length,
      minDeg, maxDeg, at: [at[0], at[1]], cause,
      ...(reduced && Number.isFinite(gap) ? { localGapMm: gap } : {}),
      decision: reduced && minDeg < o.decisionBelowDeg,
    } satisfies DraftRun;
  });
}
