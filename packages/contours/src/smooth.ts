/**
 * Contour smoothing that keeps corners, and tolerance-bounded simplification.
 *
 * Smoothing is Taubin's λ|μ filter (shrink-free Laplacian smoothing): it removes pixel staircase
 * and scanner noise but, unlike plain averaging, does not shrink shapes. Vertices whose turning
 * angle (measured over a short arc, not between neighbouring points, so staircase steps do not
 * count) exceeds the corner angle are pinned, so sharp design corners stay sharp.
 */
import type { Ring, Vec2 } from './types';

/** Indices of corner vertices: local maxima of the turning angle over arc length `support`. */
export function findCorners(r: Ring, cornerAngleDeg: number, support: number): number[] {
  return cornerAnalysis(r, cornerAngleDeg, support).anchors;
}

/**
 * Corner anchors (local maxima of the turning angle, kept by simplification) and the whole corner
 * zone (every vertex turning more than the corner angle, pinned during smoothing so a corner that
 * the tracer cut into two vertices keeps both).
 */
export function cornerAnalysis(r: Ring, cornerAngleDeg: number, support: number): { anchors: number[]; zone: number[] } {
  const n = r.length;
  if (n < 5) return { anchors: r.map((_, i) => i), zone: r.map((_, i) => i) };
  // Cumulative arc length, to walk ±support along the ring.
  const seg = new Float64Array(n);
  let perimeter = 0;
  for (let i = 0; i < n; i++) {
    const a = r[i]!, b = r[(i + 1) % n]!;
    seg[i] = Math.hypot(b[0] - a[0], b[1] - a[1]);
    perimeter += seg[i]!;
  }
  const s = Math.min(support, perimeter / 6);
  const turn = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    // Point `s` back and `s` ahead along the ring.
    let back = i, acc = 0;
    while (acc < s) {
      back = (back - 1 + n) % n;
      acc += seg[back]!;
      if (back === i) break;
    }
    let fwd = i;
    acc = 0;
    while (acc < s) {
      acc += seg[fwd]!;
      fwd = (fwd + 1) % n;
      if (fwd === i) break;
    }
    const p = r[i]!, a = r[back]!, b = r[fwd]!;
    const d1x = p[0] - a[0], d1y = p[1] - a[1], d2x = b[0] - p[0], d2y = b[1] - p[1];
    const l1 = Math.hypot(d1x, d1y), l2 = Math.hypot(d2x, d2y);
    if (l1 === 0 || l2 === 0) continue;
    const cos = (d1x * d2x + d1y * d2y) / (l1 * l2);
    turn[i] = Math.acos(Math.max(-1, Math.min(1, cos)));
  }
  const lim = (cornerAngleDeg * Math.PI) / 180;
  const out: number[] = [];
  const zone: number[] = [];
  const win = 2;
  for (let i = 0; i < n; i++) {
    if (turn[i]! < lim) continue;
    zone.push(i);
    let isMax = true;
    for (let k = -win; k <= win && isMax; k++) {
      if (k === 0) continue;
      const t = turn[(i + k + n) % n]!;
      if (t > turn[i]! || (t === turn[i]! && k < 0)) isMax = false;
    }
    if (isMax) out.push(i);
  }
  return { anchors: out, zone };
}

/** Taubin smoothing of a closed ring; `pinned` vertices do not move. */
export function taubin(r: Ring, iterations: number, pinned: ReadonlySet<number>, lambda = 0.5, mu = -0.53): Ring {
  const n = r.length;
  if (n < 5 || iterations <= 0) return r.map((p) => [p[0], p[1]] as Vec2);
  let xs = Float64Array.from(r, (p) => p[0]);
  let ys = Float64Array.from(r, (p) => p[1]);
  let nx = new Float64Array(n), ny = new Float64Array(n);
  const step = (f: number) => {
    for (let i = 0; i < n; i++) {
      if (pinned.has(i)) {
        nx[i] = xs[i]!;
        ny[i] = ys[i]!;
        continue;
      }
      const a = (i - 1 + n) % n, b = (i + 1) % n;
      nx[i] = xs[i]! + f * ((xs[a]! + xs[b]!) / 2 - xs[i]!);
      ny[i] = ys[i]! + f * ((ys[a]! + ys[b]!) / 2 - ys[i]!);
    }
    [xs, nx] = [nx, xs];
    [ys, ny] = [ny, ys];
  };
  for (let k = 0; k < iterations; k++) {
    step(lambda);
    step(mu);
  }
  const out: Ring = new Array(n);
  for (let i = 0; i < n; i++) out[i] = [xs[i]!, ys[i]!];
  return out;
}

function perpDist(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Ramer–Douglas–Peucker on an open polyline (endpoints kept). Iterative, so long chains cannot overflow the stack. */
function rdpOpen(pts: Vec2[], tol: number, keep: Uint8Array, offset: number): void {
  const stack: Array<[number, number]> = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let best = -1, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = perpDist(pts[i]!, pts[a]!, pts[b]!);
      if (d > best) {
        best = d;
        idx = i;
      }
    }
    if (idx >= 0 && best > tol) {
      keep[offset + idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
}

/**
 * Simplify a closed ring so no removed vertex is farther than `tol` from the result. Vertices in
 * `anchors` (corners) are always kept.
 */
export function simplifyRing(r: Ring, tol: number, anchors: readonly number[] = []): Ring {
  const n = r.length;
  if (n <= 4 || tol <= 0) return r.slice();
  let anchorList = [...new Set(anchors)].filter((i) => i >= 0 && i < n).sort((a, b) => a - b);
  if (anchorList.length < 2) {
    // Split at the vertex farthest from vertex 0 (and vertex 0).
    let far = 0, fd = -1;
    for (let i = 1; i < n; i++) {
      const d = Math.hypot(r[i]![0] - r[0]![0], r[i]![1] - r[0]![1]);
      if (d > fd) {
        fd = d;
        far = i;
      }
    }
    anchorList = [...new Set([anchorList[0] ?? 0, 0, far])].sort((a, b) => a - b);
  }
  const keep = new Uint8Array(n);
  for (const a of anchorList) keep[a] = 1;
  for (let k = 0; k < anchorList.length; k++) {
    const a = anchorList[k]!, b = anchorList[(k + 1) % anchorList.length]!;
    const chain: Vec2[] = [];
    const idx: number[] = [];
    for (let i = a; ; i = (i + 1) % n) {
      chain.push(r[i]!);
      idx.push(i);
      if (i === b && chain.length > 1) break;
      if (chain.length > n + 1) break;
    }
    const local = new Uint8Array(chain.length);
    rdpOpen(chain, tol, local, 0);
    for (let i = 0; i < chain.length; i++) if (local[i]) keep[idx[i]!] = 1;
  }
  const out: Ring = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(r[i]!);
  return out.length >= 3 ? out : r.slice();
}
