/**
 * Geometry validation for regions handed to the solid modeller: finite coordinates, enough
 * vertices, non-zero area, correct orientation, holes inside their outer boundary, and no crossing,
 * overlapping or touching edges anywhere (segment test on a uniform grid).
 */
import { ringArea } from './clip';
import type { Issue, Region, Ring, Vec2 } from './types';

interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  ring: number;
  idx: number;
  len: number;
}

function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function onSeg(ax: number, ay: number, bx: number, by: number, px: number, py: number): boolean {
  return Math.min(ax, bx) <= px && px <= Math.max(ax, bx) && Math.min(ay, by) <= py && py <= Math.max(ay, by);
}

/** 0 = disjoint, 1 = touching at an endpoint, 2 = proper crossing or overlap. */
function classify(s: Seg, t: Seg): 0 | 1 | 2 {
  const d1 = orient(t.ax, t.ay, t.bx, t.by, s.ax, s.ay);
  const d2 = orient(t.ax, t.ay, t.bx, t.by, s.bx, s.by);
  const d3 = orient(s.ax, s.ay, s.bx, s.by, t.ax, t.ay);
  const d4 = orient(s.ax, s.ay, s.bx, s.by, t.bx, t.by);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 2;
  const colinear = d1 === 0 && d2 === 0;
  if (colinear) {
    // Overlap of positive length?
    const ux = s.bx - s.ax, uy = s.by - s.ay;
    const l = ux * ux + uy * uy;
    if (l === 0) return 0;
    const p = ((t.ax - s.ax) * ux + (t.ay - s.ay) * uy) / l;
    const q = ((t.bx - s.ax) * ux + (t.by - s.ay) * uy) / l;
    const lo = Math.max(0, Math.min(p, q)), hi = Math.min(1, Math.max(p, q));
    if (hi - lo > 1e-12) return 2;
    if (hi - lo >= 0 && hi >= lo) return 1;
    return 0;
  }
  if (d1 === 0 && onSeg(t.ax, t.ay, t.bx, t.by, s.ax, s.ay)) return 1;
  if (d2 === 0 && onSeg(t.ax, t.ay, t.bx, t.by, s.bx, s.by)) return 1;
  if (d3 === 0 && onSeg(s.ax, s.ay, s.bx, s.by, t.ax, t.ay)) return 1;
  if (d4 === 0 && onSeg(s.ax, s.ay, s.bx, s.by, t.bx, t.by)) return 1;
  return 0;
}

function pointInRing(p: Vec2, r: Ring): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i]!, b = r[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** After edge validation, containment is the only way two holes can overlap. */
export function nestedHoles(holes: Ring[]): boolean {
  return holes.some((h, i) => holes.some((other, j) => i !== j && pointInRing(h[0]!, other)));
}

export interface ValidationReport {
  valid: boolean;
  crossings: number;
  touchings: number;
  /** Where two edges really cross; edges that run over each other have no such place. */
  crossed: Vec2[];
  issues: Issue[];
}

export function validateRegions(rs: Region[]): ValidationReport {
  const issues: Issue[] = [];
  const rings: Ring[] = [];
  let bad = 0;
  rs.forEach((g, gi) => {
    for (const [k, r] of [g.outer, ...g.holes].entries()) {
      if (r.length < 3 || r.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) {
        bad++;
        continue;
      }
      const a = ringArea(r);
      if (a === 0) bad++;
      else if ((k === 0 && a < 0) || (k > 0 && a > 0)) {
        issues.push({ severity: 'error', code: 'orientation', message: `Region ${gi + 1}: ${k === 0 ? 'outer boundary' : 'hole'} has the wrong orientation.` });
      }
      if (k > 0 && !pointInRing(r[0]!, g.outer) && !g.outer.some((q) => q[0] === r[0]![0] && q[1] === r[0]![1])) {
        issues.push({ severity: 'error', code: 'hole-outside', message: `Region ${gi + 1}: a hole lies outside its outer boundary.` });
      }
      rings.push(r);
    }
  });
  if (bad) issues.push({ severity: 'error', code: 'degenerate', message: `${bad} ring${bad === 1 ? ' is' : 's are'} degenerate (fewer than 3 points, zero area, or invalid numbers).` });

  return validateEdges(rings, issues, true);
}

/** A stroke has no winding requirement and may have two free ends. */
export function simpleStroke(points: Ring, closed: boolean): boolean {
  const report = validateEdges([points], [], closed);
  return report.valid && !report.touchings;
}

function validateEdges(rings: Ring[], issues: Issue[], closed: boolean): ValidationReport {
  // Segments, bucketed on a grid sized to the mean segment length.
  const segs: Seg[] = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, total = 0;
  rings.forEach((r, ri) => {
    for (let i = 0; i < r.length - (closed ? 0 : 1); i++) {
      const a = r[i]!, b = r[(i + 1) % r.length]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      segs.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], ring: ri, idx: i, len });
      total += len;
      minX = Math.min(minX, a[0]);
      minY = Math.min(minY, a[1]);
      maxX = Math.max(maxX, a[0]);
      maxY = Math.max(maxY, a[1]);
    }
  });
  let crossings = 0, touchings = 0;
  const crossed: Vec2[] = [];
  if (segs.length) {
    const cell = Math.max((total / segs.length) * 2, (Math.max(maxX - minX, maxY - minY) || 1) / 2048);
    const nx = Math.max(1, Math.ceil((maxX - minX) / cell) + 1);
    const grid = new Map<number, number[]>();
    segs.forEach((s, si) => {
      const x0 = Math.floor((Math.min(s.ax, s.bx) - minX) / cell), x1 = Math.floor((Math.max(s.ax, s.bx) - minX) / cell);
      const y0 = Math.floor((Math.min(s.ay, s.by) - minY) / cell), y1 = Math.floor((Math.max(s.ay, s.by) - minY) / cell);
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const k = y * nx + x;
          const l = grid.get(k);
          if (l) l.push(si);
          else grid.set(k, [si]);
        }
    });
    const seen = new Set<string>();
    for (const list of grid.values()) {
      for (let p = 0; p < list.length; p++)
        for (let q = p + 1; q < list.length; q++) {
          const i = list[p]!, j = list[q]!;
          const s = segs[i]!, t = segs[j]!;
          if (s.ring === t.ring) {
            const n = rings[s.ring]!.length;
            const adjacent = Math.abs(s.idx - t.idx) === 1 || (closed && Math.abs(s.idx - t.idx) === n - 1);
            if (adjacent) continue;
          }
          const key = i < j ? `${i},${j}` : `${j},${i}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const c = classify(s, t);
          if (c === 2) {
            crossings++;
            const sx = s.bx - s.ax, sy = s.by - s.ay, tx = t.bx - t.ax, ty = t.by - t.ay, turn = sx * ty - sy * tx;
            if (turn !== 0) { const k = ((t.ax - s.ax) * ty - (t.ay - s.ay) * tx) / turn; crossed.push([s.ax + sx * k, s.ay + sy * k]); }
          }
          else if (c === 1) touchings++;
        }
    }
  }
  if (crossings) issues.push({ severity: 'error', code: 'self-intersection', message: `${crossings} edge crossing${crossings === 1 ? '' : 's'} or overlap${crossings === 1 ? '' : 's'} found.` });
  if (touchings) issues.push({ severity: 'warning', code: 'touching', message: `${touchings} place${touchings === 1 ? ' where' : 's where'} boundaries touch at a single point.` });
  return { valid: !issues.some((i) => i.severity === 'error'), crossings, touchings, crossed, issues };
}
