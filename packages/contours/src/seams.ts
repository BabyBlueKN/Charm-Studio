/**
 * Pieces of artwork that touch: the parts of a shape that was cut. Joined again, the outline is the
 * one the shape had before the cut, without the points the cut left on it.
 */
import { regionArea, ringArea, union } from './clip';
import type { Region, Ring, Vec2 } from './types';

/** Points this close are the same place: a cut rounds to 1e-4 mm on each side. */
const SAME_MM = 3e-4;
/** A point left by a cut is dropped when the outline runs on this straight without it. */
const STRAIGHT_MM = 5e-4;
/** ... and this near to it, it is on it to rounding. */
const ON_EDGE_MM = 1e-4;
/** A piece that ends in another one leaves the shared edge this near to where they touch. */
const BESIDE_MM = 0.05;
/** A hole smaller than this (mm²) is a speck between two edges that met to rounding. */
const SPECK_MM2 = 1e-3;
/** Radius of the bridge where artwork meets itself at a single point, which has no solid of its own. */
const BRIDGE_MM = 0.04;
const CELL_MM = 1;

interface Edge { region: number; ring: number; i: number; n: number; a: Vec2; b: Vec2 }

const ringsOf = (g: Region): Ring[] => [g.outer, ...g.holes];
const apart = (p: Vec2, q: Vec2) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const cellKey = (x: number, y: number) => (x + 1048576) * 2097152 + (y + 1048576);

/** Distance along the edge and beside it. */
function onEdge(e: Edge, p: Vec2): { along: number; beside: number; len: number } {
  const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], len = Math.hypot(dx, dy);
  if (len === 0) return { along: 0, beside: apart(p, e.a), len };
  return { along: ((p[0] - e.a[0]) * dx + (p[1] - e.a[1]) * dy) / len, beside: Math.abs((p[0] - e.a[0]) * dy - (p[1] - e.a[1]) * dx) / len, len };
}

/** Every point that lies on an edge it does not belong to, with that edge. */
function contacts(rs: Region[], between: 'pieces' | 'all'): { p: Vec2; e: Edge }[] {
  const grid = new Map<number, Edge[]>();
  let ring = 0;
  const edges: Edge[] = [];
  rs.forEach((g, region) => {
    for (const q of ringsOf(g)) {
      q.forEach((a, i) => edges.push({ region, ring, i, n: q.length, a, b: q[(i + 1) % q.length]! }));
      ring++;
    }
  });
  for (const e of edges) {
    const x1 = Math.floor((Math.max(e.a[0], e.b[0]) + SAME_MM) / CELL_MM), y1 = Math.floor((Math.max(e.a[1], e.b[1]) + SAME_MM) / CELL_MM);
    for (let x = Math.floor((Math.min(e.a[0], e.b[0]) - SAME_MM) / CELL_MM); x <= x1; x++)
      for (let y = Math.floor((Math.min(e.a[1], e.b[1]) - SAME_MM) / CELL_MM); y <= y1; y++) {
        const list = grid.get(cellKey(x, y));
        if (list) list.push(e);
        else grid.set(cellKey(x, y), [e]);
      }
  }
  const out: { p: Vec2; e: Edge }[] = [];
  for (const v of edges) {
    const p = v.a;
    for (const e of grid.get(cellKey(Math.floor(p[0] / CELL_MM), Math.floor(p[1] / CELL_MM))) ?? []) {
      if (between === 'pieces' ? e.region === v.region : e.ring === v.ring && (e.i === v.i || (e.i + 1) % e.n === v.i)) continue;
      const { along, beside, len } = onEdge(e, p);
      if (beside > SAME_MM || along < -SAME_MM || along > len + SAME_MM) continue;
      // Beside its own neighbour on a finely drawn curve is not a contact.
      if (e.ring === v.ring && (apart(p, e.a) < SAME_MM ? (e.i - v.i + e.n) % e.n : (e.i + 1 - v.i + e.n) % e.n) % (e.n - 1) <= 1) continue;
      out.push({ p, e });
    }
  }
  return out;
}

/** Regions that overlap or touch along an edge become one; anything else is returned unchanged. */
export function joinTouching(rs: Region[]): Region[] {
  if (rs.length < 2) return rs;
  const met = contacts(rs, 'pieces');
  if (!met.length) {
    const area = (x: Region[]) => x.reduce((a, r) => a + regionArea(r), 0);
    const merged = union(rs, []), total = area(rs);
    return Math.abs(area(merged) - total) > 1e-6 * Math.max(1, total) ? merged : rs;
  }
  // Both sides of a shared edge get the same points, or the union can leave them apart.
  const extra = new Map<string, { p: Vec2; along: number }[]>();
  for (const { p, e } of met) {
    const { along, len } = onEdge(e, p);
    if (along <= SAME_MM || along >= len - SAME_MM) continue;
    const k = `${e.ring}:${e.i}`;
    extra.set(k, [...(extra.get(k) ?? []), { p, along }]);
  }
  let ring = -1;
  const withPoints = (q: Ring): Ring => {
    ring++;
    const out = q.flatMap((a, i) => [a, ...(extra.get(`${ring}:${i}`) ?? []).sort((s, t) => s.along - t.along).map((s) => s.p)]);
    return out.filter((p, i) => apart(p, out[(i + 1) % out.length]!) > 0);
  };
  const merged = union(rs.map((g) => ({ outer: withPoints(g.outer), holes: g.holes.map(withPoints) })), []);
  // Points of the seams that the joined outline does not need.
  const near = new Map<number, Vec2[]>();
  for (const { p } of met) {
    const k = cellKey(Math.round(p[0] / CELL_MM), Math.round(p[1] / CELL_MM));
    near.set(k, [...(near.get(k) ?? []), p]);
  }
  const ofSeam = (p: Vec2, far: number) => {
    for (const x of new Set([Math.round((p[0] - far) / CELL_MM), Math.round((p[0] + far) / CELL_MM)]))
      for (const y of new Set([Math.round((p[1] - far) / CELL_MM), Math.round((p[1] + far) / CELL_MM)]))
        if (near.get(cellKey(x, y))?.some((q) => apart(p, q) < far)) return true;
    return false;
  };
  const name = ([x, y]: Vec2) => `${Math.round(x * 1e4)},${Math.round(y * 1e4)}`;
  // A point two pieces have in common, where both run along the same edge, was drawn: they lie over each other there (contours/breakLines.ts).
  const ways = new Map<string, [Vec2, Vec2][]>(), drawn = new Set<string>();
  const way = (p: Vec2, q: Vec2): Vec2 => { const l = apart(p, q) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
  const alike = (u: Vec2, v: Vec2) => u[0] * v[0] + u[1] * v[1] > 0.9999;
  for (const q of rs.flatMap(ringsOf)) q.forEach((p, i) => {
    const k = name(p), now: [Vec2, Vec2] = [way(q[(i + q.length - 1) % q.length]!, p), way(p, q[(i + 1) % q.length]!)], known = ways.get(k);
    if (known?.some(([from, to]) => alike(from, now[0]) || alike(to, now[1]))) drawn.add(k);
    ways.set(k, [...(known ?? []), now]);
  });
  /** A point the pieces have and the joined outline does not need: at a seam, or where two outlines cross on what was one edge. */
  const spare = (p: Vec2, far: number) => { const k = name(p); return !drawn.has(k) && (!ways.has(k) || ofSeam(p, far)); };
  const within = (q: Ring, by: number, far: number): Ring => {
    const out = [...q], at = (i: number) => out[(i + out.length) % out.length]!;
    for (let i = 0; i < out.length && out.length > 3; ) {
      const { along, beside, len } = onEdge({ region: 0, ring: 0, i: 0, n: 0, a: at(i - 1), b: at(i + 1) }, at(i));
      if (beside < by && along > -SAME_MM && along < len + SAME_MM && spare(at(i), far)) out.splice(i, 1);
      else i++;
    }
    return out;
  };
  // Those on the edge to rounding go first: right beside a corner of the shape, the corner would go instead.
  const tidy = (q: Ring): Ring => within(within(q, ON_EDGE_MM, BESIDE_MM), STRAIGHT_MM, STRAIGHT_MM);
  return merged.map((g) => ({ outer: tidy(g.outer), holes: g.holes.filter((h) => Math.abs(ringArea(h)) > SPECK_MM2).map(tidy) }));
}

/**
 * Where artwork of one depth meets only at a point (two opposite quarters of a cut cross), a bridge
 * narrower than any nozzle line joins it: a solid cannot meet itself at a point. Artwork that does
 * not is returned unchanged.
 */
export function bridgePoints(rs: Region[]): Region[] {
  const at: Vec2[] = [];
  for (const { p } of contacts(rs, 'all')) if (!at.some((q) => apart(p, q) < BRIDGE_MM)) at.push(p);
  if (!at.length) return rs;
  const dot = ([x, y]: Vec2): Region => ({ outer: Array.from({ length: 8 }, (_, i) => [x + BRIDGE_MM * Math.cos((i * Math.PI) / 4), y + BRIDGE_MM * Math.sin((i * Math.PI) / 4)] as Vec2), holes: [] });
  return union(rs, at.map(dot));
}
