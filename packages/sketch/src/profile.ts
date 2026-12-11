/**
 * Profiles from a sketch: the closed loops of its (non-construction) lines, arcs and circles,
 * nested into regions with holes (even–odd), plus open chains (sweep paths). Segments stay exact
 * (lines and true arcs); polygons sampled from them are used only for orientation, containment
 * and intersection checks.
 */
import type { SketchData } from './types';

export type Vec2 = [number, number];

export type Segment =
  | { kind: 'line'; from: Vec2; to: Vec2 }
  /** Arc from → to around `centre`; `ccw` gives the direction of travel. */
  | { kind: 'arc'; from: Vec2; to: Vec2; centre: Vec2; ccw: boolean }
  /** A full circle (a loop on its own); clockwise when `ccw` is false. */
  | { kind: 'circle'; centre: Vec2; r: number; ccw?: boolean };

export interface Loop {
  segments: Segment[];
  closed: boolean;
  /** Signed area (closed loops; positive = counter-clockwise). */
  area: number;
  /** Sampled outline (for checks and previews). */
  polygon: Vec2[];
}

export interface SketchRegion {
  /** Counter-clockwise. */
  outer: Loop;
  /** Clockwise. */
  holes: Loop[];
}

export interface SketchProfile {
  regions: SketchRegion[];
  /** Open chains of connected lines and arcs, in order. */
  chains: Loop[];
  /** Problems that keep parts of the sketch out of the profile. */
  issues: string[];
}

const EPS = 1e-7;

export function sampleSegment(s: Segment, tol = 0.01): Vec2[] {
  if (s.kind === 'line') return [s.from];
  const c = s.centre;
  const r = s.kind === 'circle' ? s.r : Math.hypot(s.from[0] - c[0], s.from[1] - c[1]);
  let a0: number, sweep: number;
  if (s.kind === 'circle') {
    a0 = 0;
    sweep = s.ccw === false ? -2 * Math.PI : 2 * Math.PI;
  } else {
    a0 = Math.atan2(s.from[1] - c[1], s.from[0] - c[0]);
    const a1 = Math.atan2(s.to[1] - c[1], s.to[0] - c[0]);
    sweep = s.ccw ? a1 - a0 : a0 - a1;
    while (sweep <= EPS) sweep += 2 * Math.PI;
    if (!s.ccw) sweep = -sweep;
  }
  const step = r > tol ? 2 * Math.acos(Math.max(-1, 1 - tol / r)) : Math.PI / 4;
  const n = Math.max(s.kind === 'circle' ? 24 : 2, Math.ceil(Math.abs(sweep) / Math.max(step, 1e-3)));
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + (sweep * i) / n;
    out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
  }
  return out;
}

const signedArea = (p: Vec2[]) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[i]!, w = p[(i + 1) % p.length]!;
    a += q[0] * w[1] - w[0] * q[1];
  }
  return a / 2;
};

function reverseSegment(s: Segment): Segment {
  if (s.kind === 'line') return { kind: 'line', from: s.to, to: s.from };
  if (s.kind === 'arc') return { ...s, from: s.to, to: s.from, ccw: !s.ccw };
  return { ...s, ccw: s.ccw === false };
}

function makeLoop(segments: Segment[], closed: boolean): Loop {
  const polygon = segments.flatMap((s) => sampleSegment(s));
  if (!closed) {
    const last = segments[segments.length - 1]!;
    if (last.kind !== 'circle') polygon.push(last.to);
  }
  return { segments, closed, area: closed ? signedArea(polygon) : 0, polygon };
}

export function reverseLoop(l: Loop): Loop {
  return makeLoop(l.segments.slice().reverse().map(reverseSegment), l.closed);
}

export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o = (p: Vec2, q: Vec2, r: Vec2) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  const s = Math.max(1e-9, Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(d[0] - c[0], d[1] - c[1]) * 1e-9);
  return ((d1 > s && d2 < -s) || (d1 < -s && d2 > s)) && ((d3 > s && d4 < -s) || (d3 < -s && d4 > s));
}

function pointSegmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const u = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
}

/** Least distance between two segments (0 when they cross). */
function segmentDistance(a: Vec2, b: Vec2, c: Vec2, d: Vec2): number {
  if (segmentsCross(a, b, c, d)) return 0;
  return Math.min(pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d), pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b));
}

/**
 * Two different loops closer than this count as touching (mm): the sampled outlines sit up to the
 * 0.01 mm sampling tolerance inside true arcs, so a hole tangent to its outline is caught too.
 */
const TOUCH_MM = 0.011;

/**
 * True if one closed polygon crosses itself (`same`), or two different ones cross, touch at a
 * point or share part of an edge (review 2026-12-11: touching loops used to pass and reach the
 * kernel as one face with touching boundaries).
 */
function polygonsCross(p: Vec2[], q: Vec2[], same: boolean): boolean {
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!, b = p[(i + 1) % p.length]!;
    for (let j = same ? i + 2 : 0; j < q.length; j++) {
      if (same && i === 0 && j === q.length - 1) continue;
      const c = q[j]!, d = q[(j + 1) % q.length]!;
      if (same ? segmentsCross(a, b, c, d) : segmentDistance(a, b, c, d) <= TOUCH_MM) return true;
    }
  }
  return false;
}

/** Extract the profile of a (solved) sketch. */
export function sketchProfile(s: SketchData): SketchProfile {
  const issues: string[] = [];
  // Points joined by coincident constraints are one vertex.
  const parent = new Map<string, string>();
  const find = (a: string): string => {
    let r = a;
    while (parent.get(r) !== r) r = parent.get(r) ?? r;
    parent.set(a, r);
    return r;
  };
  for (const p of s.points) parent.set(p.id, p.id);
  for (const c of s.constraints) if (c.kind === 'coincident' && parent.has(c.a) && parent.has(c.b)) parent.set(find(c.a), find(c.b));
  const pos = new Map(s.points.map((p) => [p.id, [p.x, p.y] as Vec2]));
  const at = (id: string): Vec2 => pos.get(id)!;
  interface Edge { id: string; u: string; v: string; seg: Segment; used: boolean }
  const edges: Edge[] = [];
  const loops: Loop[] = [];
  for (const e of s.entities) {
    if (e.construction) continue;
    if (e.kind === 'circle') {
      loops.push(makeLoop([{ kind: 'circle', centre: at(e.c), r: e.r }], true));
    } else if (e.kind === 'line') {
      const a = at(e.a), b = at(e.b);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < EPS) continue;
      edges.push({ id: e.id, u: find(e.a), v: find(e.b), seg: { kind: 'line', from: a, to: b }, used: false });
    } else {
      edges.push({ id: e.id, u: find(e.a), v: find(e.b), seg: { kind: 'arc', from: at(e.a), to: at(e.b), centre: at(e.c), ccw: true }, used: false });
    }
  }
  const byVertex = new Map<string, Edge[]>();
  for (const e of edges) for (const k of [e.u, e.v]) byVertex.set(k, [...(byVertex.get(k) ?? []), e]);
  const branching = [...byVertex].filter(([, l]) => l.length > 2).map(([k]) => k);
  if (branching.length) issues.push(`${branching.length} point${branching.length > 1 ? 's join' : ' joins'} more than two lines or arcs; those shapes are left out of the profile.`);
  const bad = new Set(branching);
  const chains: Loop[] = [];
  /** Walk from vertex `start` along unused edges. */
  const walk = (start: string, first: Edge): { segs: Segment[]; end: string; touchedBad: boolean } => {
    const segs: Segment[] = [];
    let v = start, e: Edge | undefined = first, touchedBad = bad.has(start);
    while (e) {
      e.used = true;
      const forward = e.u === v;
      segs.push(forward ? e.seg : reverseSegment(e.seg));
      v = forward ? e.v : e.u;
      if (bad.has(v)) touchedBad = true;
      if (v === start) break;
      e = (byVertex.get(v) ?? []).find((x) => !x.used);
    }
    return { segs, end: v, touchedBad };
  };
  // Open chains start at their ends (degree 1).
  for (const [k, l] of byVertex) {
    if (l.length !== 1 || l[0]!.used) continue;
    const w = walk(k, l[0]!);
    if (!w.touchedBad) chains.push(makeLoop(w.segs, false));
  }
  for (const e of edges) {
    if (e.used) continue;
    const w = walk(e.u, e);
    if (w.touchedBad) continue;
    if (w.end === e.u && w.segs.length >= 1) {
      const l = makeLoop(w.segs, true);
      if (Math.abs(l.area) < 1e-9) issues.push('A closed shape has no area and is left out.');
      else loops.push(l);
    } else chains.push(makeLoop(w.segs, false));
  }
  if (chains.length && loops.length === 0 && !edges.every((e) => e.used)) issues.push('Some lines do not close.');
  // Self-intersecting and crossing loops cannot be faces.
  const ok = loops.map((l) => !polygonsCross(l.polygon, l.polygon, true));
  ok.forEach((v, i) => !v && issues.push(`Closed shape ${i + 1} crosses itself and is left out.`));
  for (let i = 0; i < loops.length; i++) {
    for (let j = i + 1; j < loops.length; j++) {
      if (ok[i] && ok[j] && polygonsCross(loops[i]!.polygon, loops[j]!.polygon, false)) {
        issues.push(`Closed shapes ${i + 1} and ${j + 1} touch or overlap; both are left out. Keep a gap between them, or join them into one shape.`);
        ok[i] = ok[j] = false;
      }
    }
  }
  const good = loops.filter((_, i) => ok[i]);
  // Nesting depth by containment (sample a point of each loop).
  const depth = good.map((l, i) => good.filter((o, j) => j !== i && Math.abs(o.area) > Math.abs(l.area) && pointInPolygon(l.polygon[0]!, o.polygon)).length);
  const regions: SketchRegion[] = [];
  const outerIdx: number[] = [];
  good.forEach((l, i) => {
    if (depth[i]! % 2 === 0) {
      regions.push({ outer: l.area > 0 ? l : reverseLoop(l), holes: [] });
      outerIdx.push(i);
    }
  });
  good.forEach((l, i) => {
    if (depth[i]! % 2 === 1) {
      // The hole belongs to the smallest outer loop that contains it at depth − 1.
      let best = -1;
      outerIdx.forEach((oi, r) => {
        if (depth[oi] === depth[i]! - 1 && pointInPolygon(l.polygon[0]!, good[oi]!.polygon) && (best < 0 || Math.abs(good[oi]!.area) < Math.abs(regions[best]!.outer.area))) best = r;
      });
      if (best >= 0) regions[best]!.holes.push(l.area < 0 ? l : reverseLoop(l));
    }
  });
  return { regions, chains, issues };
}

/** Bounds of all sampled profile outlines. */
export function profileExtent(p: SketchProfile): { min: Vec2; max: Vec2 } | null {
  const pts = [...p.regions.flatMap((r) => [r.outer, ...r.holes]), ...p.chains].flatMap((l) => l.polygon);
  if (!pts.length) return null;
  return {
    min: [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1]))],
    max: [Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1]))],
  };
}

/** Exact area of a region (lines + arcs, by Green's theorem). */
export function regionArea(r: SketchRegion): number {
  const loopArea = (l: Loop) => {
    let a = 0;
    for (const s of l.segments) {
      if (s.kind === 'circle') return Math.PI * s.r * s.r * (l.area >= 0 ? 1 : -1);
      if (s.kind === 'line') a += (s.from[0] * s.to[1] - s.to[0] * s.from[1]) / 2;
      else {
        const c = s.centre, rr = Math.hypot(s.from[0] - c[0], s.from[1] - c[1]);
        const t0 = Math.atan2(s.from[1] - c[1], s.from[0] - c[0]);
        let t1 = Math.atan2(s.to[1] - c[1], s.to[0] - c[0]);
        if (s.ccw) while (t1 <= t0 + EPS) t1 += 2 * Math.PI;
        else while (t1 >= t0 - EPS) t1 -= 2 * Math.PI;
        // ∮ x dy − y dx / 2 over the arc x = cx + r cos t, y = cy + r sin t.
        a += (rr * rr * (t1 - t0) + c[0] * rr * (Math.sin(t1) - Math.sin(t0)) + c[1] * rr * (Math.cos(t0) - Math.cos(t1))) / 2;
      }
    }
    return a;
  };
  return loopArea(r.outer) + r.holes.reduce((s, h) => s + loopArea(h), 0);
}
