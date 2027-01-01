/**
 * The skin of a shoulder (docs/design/POSE_TOOL.md). Moving each point by its own share of the turn leaves a notch on a lifted arm and pulls the chest
 * out. Here each edge is turned by its share, and the skin is what fits all turned edges best: a Poisson surface (Yu and others, 2004; Zayer and
 * others, 2005). The share goes in `SKIN_STEPS` steps. The best fit is linear in the turned edges, so what each step adds to a point is worked out
 * once, and any turn after that is a sum of a few turned vectors: quick enough for the graphics card at every move of the pointer.
 */
import type { TriMesh, Vec3 } from './types';

/** The turn of 1/5, 2/5 ... of the way: at a right angle a chord between two steps is 1 % short. */
export const SKIN_STEPS = 5;
export interface SoftSkin {
  /** The points within the joint; all others stay or go along whole. */
  points: Uint32Array;
  /** For each of them `SKIN_STEPS` vectors. The point moves by the sum over the steps of (its turn - no turn) x its vector. */
  parts: Float32Array;
}

/** `share`: how much of the turn each point makes, 0 to 1. */
export function softSkin({ positions: p, indices: x }: TriMesh, share: Float32Array, centre: Vec3): SoftSkin {
  const at = new Map<number, number>(), points: number[] = [], K = 3 * SKIN_STEPS, soft = (v: number): boolean => share[v]! > 0 && share[v]! < 1;
  const spot = (v: number): number => { if (!soft(v)) return -1; let i = at.get(v); if (i === undefined) { i = points.length; at.set(v, i); points.push(v); } return i; };
  // The sides of the triangles, each with the cotangent of the angle across from it; the two of an edge are one entry.
  const sides = new Map<number, number>(), n = p.length / 3;
  for (let t = 0; t < x.length; t += 3) {
    if (!soft(x[t]!) && !soft(x[t + 1]!) && !soft(x[t + 2]!)) continue;
    for (let k = 0; k < 3; k++) {
      const a = x[t + k]!, b = x[t + ((k + 1) % 3)]!, c = x[t + ((k + 2) % 3)]!;
      if (!soft(a) && !soft(b)) continue;
      const ux = p[3 * a]! - p[3 * c]!, uy = p[3 * a + 1]! - p[3 * c + 1]!, uz = p[3 * a + 2]! - p[3 * c + 2]!, vx = p[3 * b]! - p[3 * c]!, vy = p[3 * b + 1]! - p[3 * c + 1]!, vz = p[3 * b + 2]! - p[3 * c + 2]!;
      const key = Math.min(a, b) * n + Math.max(a, b);
      sides.set(key, (sides.get(key) ?? 0) + (ux * vx + uy * vy + uz * vz) / Math.max(1e-9, Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)) / 2);
    }
  }
  for (const key of sides.keys()) { spot(Math.floor(key / n)); spot(key % n); }
  const m = points.length, b = new Float64Array(K * m), whole = new Float64Array(m), links: number[] = [], pull: number[] = [], own = new Float64Array(K), other = new Float64Array(K);
  /** What each step adds to a place of which the share is known: a hat over the steps. */
  const hats = (s: number, vx: number, vy: number, vz: number, to: Float64Array): void => {
    to.fill(0);
    const g = Math.min(SKIN_STEPS, Math.max(0, s * SKIN_STEPS)), i = Math.min(SKIN_STEPS - 1, Math.floor(g)), f = g - i;
    if (i) { to[3 * i - 3] = (1 - f) * vx; to[3 * i - 2] = (1 - f) * vy; to[3 * i - 1] = (1 - f) * vz; }
    to[3 * i] = f * vx; to[3 * i + 1] = f * vy; to[3 * i + 2] = f * vz;
  };
  const from = (v: number, to: Float64Array): void => hats(share[v]!, p[3 * v]! - centre[0], p[3 * v + 1]! - centre[1], p[3 * v + 2]! - centre[2], to);
  for (const [key, cot] of sides) {
    // A needle may not hold everything, nor a blunt corner push.
    const i = Math.floor(key / n), j = key % n, w = Math.min(20, Math.max(0.05, cot)), a = spot(i), c = spot(j);
    hats((share[i]! + share[j]!) / 2, p[3 * i]! - p[3 * j]!, p[3 * i + 1]! - p[3 * j + 1]!, p[3 * i + 2]! - p[3 * j + 2]!, own);
    if (a >= 0) { whole[a]! += w; for (let d = 0; d < K; d++) b[K * a + d]! += w * own[d]!; }
    if (c >= 0) { whole[c]! += w; for (let d = 0; d < K; d++) b[K * c + d]! -= w * own[d]!; }
    if (a >= 0 && c >= 0) { links.push(a, c); pull.push(w); } else if (a >= 0) { from(j, other); for (let d = 0; d < K; d++) b[K * a + d]! += w * other[d]!; } else { from(i, other); for (let d = 0; d < K; d++) b[K * c + d]! += w * other[d]!; }
  }
  // Conjugate gradients, all steps side by side, from where each point would be by its share alone.
  const q = new Float64Array(K * m), r = b, way = new Float64Array(K * m), push = new Float64Array(K * m), link = Uint32Array.from(links), weight = Float64Array.from(pull);
  points.forEach((v, i) => { from(v, own); q.set(own, K * i); });
  const times = (of: Float64Array): void => {
    for (let i = 0; i < m; i++) for (let d = 0, k = K * i; d < K; d++, k++) push[k] = whole[i]! * of[k]!;
    for (let e = 0; e < weight.length; e++) { const w = weight[e]!; for (let d = 0, k = K * link[2 * e]!, l = K * link[2 * e + 1]!; d < K; d++, k++, l++) { push[k]! -= w * of[l]!; push[l]! -= w * of[k]!; } }
  };
  times(q);
  const size = new Float64Array(K), first = new Float64Array(K), along = new Float64Array(K), next = new Float64Array(K);
  for (let i = 0; i < m; i++) for (let d = 0, k = K * i; d < K; d++, k++) { r[k]! -= push[k]!; way[k] = r[k]! / whole[i]!; size[d]! += r[k]! * way[k]!; }
  first.set(size);
  for (let go = 0; go < 3000 && size.some((s, d) => s > 1e-8 * first[d]! && s > 1e-12); go++) {
    times(way);
    along.fill(0); next.fill(0);
    for (let k = 0; k < way.length;) for (let d = 0; d < K; d++, k++) along[d]! += way[k]! * push[k]!;
    for (let d = 0; d < K; d++) along[d] = along[d]! > 0 ? size[d]! / along[d]! : 0;
    for (let i = 0; i < m; i++) for (let d = 0, k = K * i; d < K; d++, k++) { q[k]! += along[d]! * way[k]!; r[k]! -= along[d]! * push[k]!; next[d]! += (r[k]! * r[k]!) / whole[i]!; }
    for (let i = 0; i < m; i++) for (let d = 0, k = K * i; d < K; d++, k++) way[k] = r[k]! / whole[i]! + (size[d]! > 0 ? next[d]! / size[d]! : 0) * way[k]!;
    size.set(next);
  }
  return { points: Uint32Array.from(points), parts: Float32Array.from(q) };
}

/** What a turn makes of the steps: for each the turn less no turn, nine numbers, column by column. */
export function skinTurns(turn: Vec3): Float32Array {
  const out = new Float32Array(9 * SKIN_STEPS), a = Math.hypot(...turn);
  if (a < 1e-12) return out;
  const [x, y, z] = turn.map((c) => c / a) as Vec3;
  for (let i = 0; i < SKIN_STEPS; i++) {
    const c = Math.cos((a * (i + 1)) / SKIN_STEPS) - 1, s = Math.sin((a * (i + 1)) / SKIN_STEPS);
    out.set([c * (1 - x * x), -c * x * y + s * z, -c * x * z - s * y, -c * x * y - s * z, c * (1 - y * y), -c * y * z + s * x, -c * x * z + s * y, -c * y * z - s * x, c * (1 - z * z)], 9 * i);
  }
  return out;
}
/** How far the i-th point of the joint moves. */
export function skinMoves({ parts }: SoftSkin, turns: Float32Array, i: number): Vec3 {
  let x = 0, y = 0, z = 0;
  for (let k = 0, q = 3 * SKIN_STEPS * i, r = 0; k < SKIN_STEPS; k++, q += 3, r += 9) {
    const a = parts[q]!, b = parts[q + 1]!, c = parts[q + 2]!;
    x += turns[r]! * a + turns[r + 3]! * b + turns[r + 6]! * c;
    y += turns[r + 1]! * a + turns[r + 4]! * b + turns[r + 7]! * c;
    z += turns[r + 2]! * a + turns[r + 5]! * b + turns[r + 8]! * c;
  }
  return [x, y, z];
}
