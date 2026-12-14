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
  // Spatial hash of every root point: this feature's wall bases (tagged by face) and other roots.
  const cell = GAP_SEARCH_MM;
  const grid = new Map<string, { x: number; y: number; face: number }[]>();
  const key = (x: number, y: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  const add = (x: number, y: number, face: number) => {
    const k = key(x, y);
    let b = grid.get(k);
    if (!b) grid.set(k, b = []);
    b.push({ x, y, face });
  };
  o.walls.forEach((f, i) => { for (const p of base(f)) add(p[0], p[1], i); });
  for (const r of o.others) for (const ring of [r.outer, ...r.holes]) for (const [x, y] of ring) add(x!, y!, -1);
  const nearest = (x: number, y: number, from: number, to: number) => {
    let best = Infinity;
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const p of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
        if (p.face >= from - NEIGHBOURS && p.face <= to + NEIGHBOURS) continue;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < best) best = d;
      }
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
    if (reduced) for (const c of g) for (const p of base(o.walls[c.i]!)) gap = Math.min(gap, nearest(p[0], p[1], from, to));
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
