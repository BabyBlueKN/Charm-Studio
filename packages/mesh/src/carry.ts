/**
 * A fold that runs into a place that is made new is carried on in it, and fades out towards the other side or goes over into the one that leaves
 * there. Without this the smoothest skin, which only meets the rim, closes each fold within its own width: a dimple.
 *
 * Seen straight on, the rim stands higher or lower than a gently bent sheet through all of it. Where the surface outside runs in one direction, that
 * is a fold, and its height is taken along that direction through the place.
 */
import { solved } from './solved';
import type { Vec3 } from './types';

export interface CarrySizes {
  /** How far out from the rim the surface is looked at, as a share of the size of the place. */
  outShare: number;
  /** How often what is carried on is evened out over the triangles. */
  evenRounds: number;
  /** How much of one direction the surface has to have there to be a fold, from 0 to 1: from the first on a little, from the second on all. */
  oneWay: readonly [number, number];
}
export interface Around {
  /** The way the place faces, and the middle of it. */
  up: Vec3;
  middle: Vec3;
  /** Its size: half as wide as it is. */
  half: number;
  /** The points that stay, on the rim first, then those beside it. */
  still: readonly Vec3[];
  /** The sides of the rim, by places in `still`. */
  rim: readonly (readonly [number, number])[];
  /** The triangles outside: their middles, the ways they face, of length one, and their areas. */
  outside: readonly { at: Vec3; way: Vec3; area: number }[];
}
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], ease = (f: number): number => { const g = Math.min(1, Math.max(0, f)); return g * g * (3 - 2 * g); };

/** How high the folds stand at each of the points that stay, and at any point of the place; null when no fold comes in. */
export function carried({ up, middle, half, still, rim, outside }: Around, { outShare, oneWay: [little, all] }: CarrySizes): { still: Float64Array; at: (q: Vec3) => number } | null {
  const side: Vec3 = Math.abs(up[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], l = Math.sqrt(1 - dot(side, up) ** 2), u = side.map((s, k) => (s - dot(side, up) * up[k]!) / l) as Vec3, w: Vec3 = [up[1] * u[2] - up[2] * u[1], up[2] * u[0] - up[0] * u[2], up[0] * u[1] - up[1] * u[0]];
  const flat = (q: Vec3): Vec3 => { const d = q.map((v, k) => (v - middle[k]!) / half) as Vec3; return [dot(d, u), dot(d, w), dot(d, up)]; };
  const at = still.map(flat), rims = new Set(rim.flat());
  // The sheet: what lies far from it has little say, so that a fold does not pull it down.
  const row = ([a, b]: Vec3): number[] => [1, a, b, a * a, a * b, b * b, a * a * a, a * a * b, a * b * b, b * b * b], size = 10;
  let sheet: number[] | null = null;
  const high = (q: Vec3): number => q[2] - row(q).reduce((s, c, k) => s + c * sheet![k]!, 0);
  for (let round = 0; round < 6; round++) {
    const sums = new Float64Array(size * (size + 1)), far = sheet ? [...rims].map((i) => Math.abs(high(at[i]!))).sort((a, b) => a - b) : [], usual = Math.max(1e-4, far[far.length >> 1] ?? 0);
    for (const i of rims) {
      const q = row(at[i]!), much = sheet ? 1 / (1 + (high(at[i]!) / (2 * usual)) ** 2) : 1;
      for (let r = 0; r < size; r++) { for (let c = 0; c < size; c++) sums[r * (size + 1) + c]! += much * q[r]! * q[c]!; sums[r * (size + 1) + size]! += much * q[r]! * at[i]![2]; }
    }
    // A little against wild ones where the rim says nothing.
    for (let r = 3; r < size; r++) sums[r * (size + 1) + r]! += (r < 6 ? 1e-3 : 1e-2) * rims.size;
    const next = solved(sums, size);
    if (!next) return null;
    sheet = next;
  }
  // How the slope changes round each point of the rim: across a fold much, along it little.
  const out = outside.filter((o) => dot(o.way, up) > 0.2).map((o) => ({ q: flat(o.at), a: dot(o.way, u), b: dot(o.way, w), area: o.area })), turns = new Map<number, [number, number, number]>(), share = new Map<number, number>();
  /** The way with the least change, and how much there is of one way. */
  const along = ([a, b, c]: readonly [number, number, number]): [number, number, number] => {
    const d = Math.sqrt((a - c) ** 2 + 4 * b * b), most = (a + c + d) / 2;
    let x = most - c, y = b;
    if (x * x + y * y < 1e-20) { x = b; y = most - a; }
    const s = Math.sqrt(x * x + y * y);
    // Square to the one with the most.
    return s > 0 ? [-y / s, x / s, d / (a + c + 1e-9)] : [1, 0, 0];
  };
  for (const i of rims) {
    let n = 0, a = 0, b = 0, aa = 0, ab = 0, bb = 0;
    for (const o of out) {
      const d = ((o.q[0] - at[i]![0]) ** 2 + (o.q[1] - at[i]![1]) ** 2 + (o.q[2] - at[i]![2]) ** 2) / outShare ** 2;
      if (d >= 1) continue;
      const m = o.area * (1 - d) ** 2;
      n += m; a += m * o.a; b += m * o.b; aa += m * o.a * o.a; ab += m * o.a * o.b; bb += m * o.b * o.b;
    }
    if (n > 0) turns.set(i, [aa / n - (a / n) ** 2, ab / n - (a * b) / (n * n), bb / n - (b / n) ** 2]);
  }
  const ways = new Map<number, [number, number]>();
  for (const [i, j] of rim) for (const [v, o] of [[i, j], [j, i]] as const) { const s = v === i ? 1 : -1, had = ways.get(v) ?? [0, 0]; ways.set(v, [had[0] + s * (at[o]![0] - at[v]![0]), had[1] + s * (at[o]![1] - at[v]![1])]); }
  let some = false;
  for (const i of rims) {
    const t = turns.get(i), [x, y] = ways.get(i)!, s = Math.sqrt(x * x + y * y);
    if (!t || !(s > 0)) { share.set(i, 0); continue; }
    const [a, b, one] = along(t), over = Math.abs(a * y - b * x) / s, m = ease((one - little) / (all - little)) * ease((over - 0.25) / 0.4);
    share.set(i, m);
    if (m * Math.abs(high(at[i]!)) > 1e-3) some = true;
  }
  if (!some) return null;
  const fold = new Float64Array(still.length);
  for (const i of rims) fold[i] = share.get(i)! * high(at[i]!);
  at.forEach((q, i) => {
    if (rims.has(i)) return;
    let best = -1, least = Infinity;
    for (const r of rims) { const d = (at[r]![0] - q[0]) ** 2 + (at[r]![1] - q[1]) ** 2; if (d < least) { least = d; best = r; } }
    fold[i] = share.get(best)! * high(q);
  });
  // The way of the folds all over the place, on a net: the nearest and the sharpest have the most say.
  const NET = 40, WIDE = 1.6, net = Array.from({ length: (NET + 1) ** 2 }, (_, n) => {
    const x = WIDE * ((2 * (n % (NET + 1))) / NET - 1), y = WIDE * ((2 * Math.floor(n / (NET + 1))) / NET - 1), sum: [number, number, number] = [0, 0, 0];
    for (const [i, t] of turns) { const f = share.get(i)! / ((at[i]![0] - x) ** 2 + (at[i]![1] - y) ** 2 + 0.01); for (let k = 0; k < 3; k++) sum[k]! += f * t[k]!; }
    return sum;
  });
  const way = (x: number, y: number): [number, number] => {
    const a = Math.min(NET - 1e-6, Math.max(0, ((x / WIDE + 1) * NET) / 2)), b = Math.min(NET - 1e-6, Math.max(0, ((y / WIDE + 1) * NET) / 2)), c = Math.floor(a), d = Math.floor(b), s = a - c, t = b - d, n = d * (NET + 1) + c;
    const [q, r] = along([0, 1, 2].map((k) => (1 - s) * (1 - t) * net[n]![k]! + s * (1 - t) * net[n + 1]![k]! + (1 - s) * t * net[n + NET + 1]![k]! + s * t * net[n + NET + 2]![k]!) as [number, number, number]);
    return [q, r];
  };
  const STEP = 0.04, sides = rim.map(([i, j]) => ({ x: at[i]![0], y: at[i]![1], u: at[j]![0] - at[i]![0], w: at[j]![1] - at[i]![1], i, j }));
  /** Along the way until the rim: how far that is, and how high the fold is there. */
  const walk = (x: number, y: number, [dx, dy]: [number, number]): { far: number; high: number } | null => {
    for (let n = 0; n < 120; n++) {
      let first = 1, height = NaN;
      for (const s of sides) {
        const d = dx * s.w - dy * s.u;
        if (Math.abs(d) < 1e-12) continue;
        const f = ((s.x - x) * s.w - (s.y - y) * s.u) / (d * STEP), g = ((s.x - x) * dy - (s.y - y) * dx) / d;
        if (f >= 0 && f <= first && g >= 0 && g <= 1) { first = f; height = (1 - g) * fold[s.i]! + g * fold[s.j]!; }
      }
      if (!Number.isNaN(height)) return { far: (n + first) * STEP, high: height };
      x += STEP * dx;
      y += STEP * dy;
      const [a, b] = way(x, y), s = a * dx + b * dy < 0 ? -1 : 1;
      dx = s * a;
      dy = s * b;
    }
    return null;
  };
  return {
    still: fold.map((h) => h * half),
    at: (p) => {
      const [x, y] = flat(p), [dx, dy] = way(x, y), one = walk(x, y, [dx, dy]), two = walk(x, y, [-dx, -dy]);
      if (!one || !two) return 0;
      const f = ease(one.far / (one.far + two.far || 1));
      return half * ((1 - f) * one.high + f * two.high);
    },
  };
}
