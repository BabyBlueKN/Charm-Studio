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
 * Two different loops closer than this count as touching (mm). The distance is exact (lines, arcs
 * and circles, not their sampled outlines), so this only absorbs solver round-off (review round 2,
 * 2026-12-11: sampled outlines let tangent circles through and refused real 0.010 mm gaps).
 */
const TOUCH_MM = 1e-3;

/** True if one closed polygon crosses itself. */
function polygonCrossesItself(p: Vec2[]): boolean {
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!, b = p[(i + 1) % p.length]!;
    for (let j = i + 2; j < p.length; j++) {
      if (i === 0 && j === p.length - 1) continue;
      if (segmentsCross(a, b, p[j]!, p[(j + 1) % p.length]!)) return true;
    }
  }
  return false;
}

const TAU = 2 * Math.PI;
interface ArcG { c: Vec2; r: number; a0: number; sweep: number; ends: Vec2[] }
function arcOf(s: Exclude<Segment, { kind: 'line' }>): ArcG {
  if (s.kind === 'circle') return { c: s.centre, r: s.r, a0: 0, sweep: TAU, ends: [] };
  const c = s.centre;
  const a0 = Math.atan2(s.from[1] - c[1], s.from[0] - c[0]);
  const a1 = Math.atan2(s.to[1] - c[1], s.to[0] - c[0]);
  let sweep = s.ccw ? a1 - a0 : a0 - a1;
  while (sweep <= EPS) sweep += TAU;
  return { c, r: Math.hypot(s.from[0] - c[0], s.from[1] - c[1]), a0, sweep: s.ccw ? sweep : -sweep, ends: [s.from, s.to] };
}
const mod = (x: number) => ((x % TAU) + TAU) % TAU;
function inSpan(g: ArcG, ang: number): boolean {
  if (Math.abs(g.sweep) >= TAU - 1e-12) return true;
  const t = g.sweep > 0 ? mod(ang - g.a0) : mod(g.a0 - ang);
  return t <= Math.abs(g.sweep) + 1e-12 || t >= TAU - 1e-12;
}
const dist = (p: Vec2, q: Vec2) => Math.hypot(p[0] - q[0], p[1] - q[1]);
function pointArcDistance(p: Vec2, g: ArcG): number {
  const d = dist(p, g.c);
  if (d < 1e-12 || inSpan(g, Math.atan2(p[1] - g.c[1], p[0] - g.c[0]))) return Math.abs(d - g.r);
  return Math.min(...g.ends.map((e) => dist(p, e)));
}
function lineArcDistance(a: Vec2, b: Vec2, g: ArcG): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const fx = a[0] - g.c[0], fy = a[1] - g.c[1];
  const A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - g.r * g.r;
  const disc = B * B - 4 * A * C;
  if (A > 0 && disc >= 0) {
    for (const t of [(-B - Math.sqrt(disc)) / (2 * A), (-B + Math.sqrt(disc)) / (2 * A)]) {
      if (t >= 0 && t <= 1 && inSpan(g, Math.atan2(fy + t * dy, fx + t * dx))) return 0;
    }
  }
  let best = Math.min(pointArcDistance(a, g), pointArcDistance(b, g), ...g.ends.map((e) => pointSegmentDistance(e, a, b)));
  // Interior to interior: the connecting line is normal to the segment and passes through the centre.
  if (A > 0) {
    const t = -(fx * dx + fy * dy) / A;
    if (t > 0 && t < 1) {
      const qx = fx + t * dx, qy = fy + t * dy;
      if (inSpan(g, Math.atan2(qy, qx))) best = Math.min(best, Math.abs(Math.hypot(qx, qy) - g.r));
    }
  }
  return best;
}
function arcArcDistance(g: ArcG, h: ArcG): number {
  const dx = h.c[0] - g.c[0], dy = h.c[1] - g.c[1];
  const d = Math.hypot(dx, dy);
  if (d < 1e-12) {
    // Concentric: the radial gap where the spans overlap, otherwise between ends.
    const overlap = Math.abs(g.sweep) >= TAU - 1e-12 || Math.abs(h.sweep) >= TAU - 1e-12 || g.ends.some((e) => inSpan(h, Math.atan2(e[1] - h.c[1], e[0] - h.c[0]))) || h.ends.some((e) => inSpan(g, Math.atan2(e[1] - g.c[1], e[0] - g.c[0])));
    if (overlap) return Math.abs(g.r - h.r);
  } else {
    if (d <= g.r + h.r && d >= Math.abs(g.r - h.r)) {
      const x = (d * d + g.r * g.r - h.r * h.r) / (2 * d);
      const y = Math.sqrt(Math.max(0, g.r * g.r - x * x));
      const ux = dx / d, uy = dy / d;
      for (const sgn of [1, -1]) {
        const px = g.c[0] + x * ux - sgn * y * uy, py = g.c[1] + x * uy + sgn * y * ux;
        if (inSpan(g, Math.atan2(py - g.c[1], px - g.c[0])) && inSpan(h, Math.atan2(py - h.c[1], px - h.c[0]))) return 0;
      }
    }
  }
  let best = Math.min(Infinity, ...g.ends.map((e) => pointArcDistance(e, h)), ...h.ends.map((e) => pointArcDistance(e, g)));
  if (d >= 1e-12) {
    // Interior to interior: both points lie on the line through the centres.
    const th = Math.atan2(dy, dx);
    for (const ag of [th, th + Math.PI]) {
      if (!inSpan(g, ag)) continue;
      const p: Vec2 = [g.c[0] + g.r * Math.cos(ag), g.c[1] + g.r * Math.sin(ag)];
      for (const ah of [th, th + Math.PI]) {
        if (!inSpan(h, ah)) continue;
        best = Math.min(best, dist(p, [h.c[0] + h.r * Math.cos(ah), h.c[1] + h.r * Math.sin(ah)]));
      }
    }
  }
  return best;
}
/** Exact least distance between two sketch segments. */
function segmentGap(s: Segment, t: Segment): number {
  if (s.kind === 'line' && t.kind === 'line') return segmentDistance(s.from, s.to, t.from, t.to);
  if (s.kind === 'line') return lineArcDistance(s.from, s.to, arcOf(t as Exclude<Segment, { kind: 'line' }>));
  if (t.kind === 'line') return lineArcDistance(t.from, t.to, arcOf(s));
  return arcArcDistance(arcOf(s), arcOf(t));
}
type Box = [number, number, number, number];
function segmentBox(s: Segment): Box {
  if (s.kind === 'line') return [Math.min(s.from[0], s.to[0]), Math.min(s.from[1], s.to[1]), Math.max(s.from[0], s.to[0]), Math.max(s.from[1], s.to[1])];
  const g = arcOf(s); // the whole circle: a safe bound
  return [g.c[0] - g.r, g.c[1] - g.r, g.c[0] + g.r, g.c[1] + g.r];
}
const boxesNear = (p: Box, q: Box, m: number) => p[0] <= q[2] + m && q[0] <= p[2] + m && p[1] <= q[3] + m && q[1] <= p[3] + m;
const unionBox = (bs: Box[]): Box => bs.reduce((u, b) => [Math.min(u[0], b[0]), Math.min(u[1], b[1]), Math.max(u[2], b[2]), Math.max(u[3], b[3])], [Infinity, Infinity, -Infinity, -Infinity] as Box);

/**
 * True if two different loops cross, touch at a point or share part of an edge (review
 * 2026-12-11: touching loops used to pass and reach the kernel as one face with touching boundaries).
 */
function loopsTouch(p: Segment[], pb: Box[], q: Segment[], qb: Box[]): boolean {
  for (let i = 0; i < p.length; i++)
    for (let j = 0; j < q.length; j++) if (boxesNear(pb[i]!, qb[j]!, TOUCH_MM) && segmentGap(p[i]!, q[j]!) <= TOUCH_MM) return true;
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
  const simple = loops.map((l) => !polygonCrossesItself(l.polygon));
  simple.forEach((v, i) => !v && issues.push(`Closed shape ${i + 1} crosses itself and is left out.`));
  // Every pair is checked among the loops that do not cross themselves, so a loop touching one that
  // is left out is left out too (review round 2: A–B touching skipped B–C).
  const ok = simple.slice();
  const boxes = loops.map((l) => l.segments.map(segmentBox));
  const loopBox = boxes.map(unionBox);
  for (let i = 0; i < loops.length; i++) {
    if (!simple[i]) continue;
    for (let j = i + 1; j < loops.length; j++) {
      if (!simple[j] || !boxesNear(loopBox[i]!, loopBox[j]!, TOUCH_MM)) continue;
      if (loopsTouch(loops[i]!.segments, boxes[i]!, loops[j]!.segments, boxes[j]!)) {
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
