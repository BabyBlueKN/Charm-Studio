/**
 * The best fit of many points that hold each other (docs/design/POSE_TOOL.md): `whole` x own value - sum of (weight x neighbour) = `right`, for `k` numbers
 * a point side by side. Conjugate gradients alone take about as many rounds as there are points across; here each round also evens out on coarser and
 * coarser levels, where each point stands for about four of the level below (aggregation multigrid, W-cycle; Notay 2010), so a few dozen are enough.
 */
interface Level { n: number; whole: Float64Array; first: Uint32Array; to: Uint32Array; w: Float64Array; /** The point of the next level that stands for it. */ up: Uint32Array; x: Float64Array; b: Float64Array; r: Float64Array }

/** Points that stand for several move them all alike, which holds more than the skin does: so much further they go. */
const OVER = 1.5;

function level(n: number, whole: Float64Array, link: ArrayLike<number>, weight: ArrayLike<number>, k: number): Level {
  const first = new Uint32Array(n + 1), to = new Uint32Array(link.length), w = new Float64Array(link.length);
  for (let i = 0; i < link.length; i++) first[link[i]! + 1]!++;
  for (let i = 0; i < n; i++) first[i + 1]! += first[i]!;
  const at = first.slice();
  for (let e = 0; e < weight.length; e++) { const a = link[2 * e]!, b = link[2 * e + 1]!, i = at[a]!++, j = at[b]!++; to[i] = b; to[j] = a; w[i] = w[j] = weight[e]!; }
  return { n, whole, first, to, w, up: new Uint32Array(0), x: new Float64Array(k * n), b: new Float64Array(k * n), r: new Float64Array(k * n) };
}

/** The next level: each point goes together with the one it is held by most. */
function coarser(l: Level, k: number): Level {
  const up = new Uint32Array(l.n).fill(l.n);
  let n = 0;
  for (let i = 0; i < l.n; i++) {
    if (up[i]! < l.n) continue;
    let best = -1, most = 0;
    for (let e = l.first[i]!; e < l.first[i + 1]!; e++) if (up[l.to[e]!] === l.n && l.w[e]! > most) { most = l.w[e]!; best = l.to[e]!; }
    up[i] = n;
    if (best >= 0) up[best] = n;
    n++;
  }
  const whole = new Float64Array(n), sums = new Map<number, number>();
  for (let i = 0; i < l.n; i++) {
    const a = up[i]!;
    whole[a]! += l.whole[i]!;
    for (let e = l.first[i]!; e < l.first[i + 1]!; e++) {
      const b = up[l.to[e]!]!;
      if (a === b) whole[a]! -= l.w[e]!; else if (a < b) sums.set(a * n + b, (sums.get(a * n + b) ?? 0) + l.w[e]!);
    }
  }
  const link = new Uint32Array(2 * sums.size), weight = new Float64Array(sums.size);
  let e = 0;
  for (const [key, w] of sums) { link[2 * e] = Math.floor(key / n); link[2 * e + 1] = key % n; weight[e++] = w; }
  l.up = up;
  // Nothing may be held by less than by its neighbours together, or rounding could turn it over.
  const out = level(n, whole, link, weight, k);
  for (let i = 0; i < n; i++) { let s = 0; for (let q = out.first[i]!; q < out.first[i + 1]!; q++) s += out.w[q]!; whole[i] = Math.max(whole[i]!, s * (1 + 1e-12), 1e-300); }
  return out;
}

/** What is left of `b` at `x`. */
function rest({ n, whole, first, to, w }: Level, x: Float64Array, b: Float64Array | null, out: Float64Array, k: number): void {
  for (let i = 0; i < n; i++) {
    const o = k * i, h = whole[i]!;
    for (let d = 0; d < k; d++) out[o + d] = h * x[o + d]!;
    for (let e = first[i]!; e < first[i + 1]!; e++) { const j = k * to[e]!, v = w[e]!; for (let d = 0; d < k; d++) out[o + d]! -= v * x[j + d]!; }
    if (b) for (let d = 0; d < k; d++) out[o + d] = b[o + d]! - out[o + d]!;
  }
}
/** Each point in turn to where its neighbours hold it, from the first to the last or back. */
function settle({ n, whole, first, to, w, x, b }: Level, back: boolean, k: number, sum: Float64Array): void {
  for (let s = 0; s < n; s++) {
    const i = back ? n - 1 - s : s, o = k * i, h = 1 / whole[i]!;
    for (let d = 0; d < k; d++) sum[d] = b[o + d]!;
    for (let e = first[i]!; e < first[i + 1]!; e++) { const j = k * to[e]!, v = w[e]!; for (let d = 0; d < k; d++) sum[d]! += v * x[j + d]!; }
    for (let d = 0; d < k; d++) x[o + d] = h * sum[d]!;
  }
}
/** Evens out `x` for `b`, on this level and all above it. */
function round(levels: Level[], i: number, k: number, sum: Float64Array): void {
  const l = levels[i]!, up = levels[i + 1];
  settle(l, false, k, sum);
  if (!up) { for (let go = 0; go < 8; go++) settle(l, false, k, sum); for (let go = 0; go < 9; go++) settle(l, true, k, sum); return; }
  for (let go = 0; go < (i ? 2 : 1); go++) {
    rest(l, l.x, l.b, l.r, k);
    up.b.fill(0); up.x.fill(0);
    for (let v = 0; v < l.n; v++) for (let d = 0, a = k * l.up[v]!, o = k * v; d < k; d++) up.b[a + d]! += l.r[o + d]!;
    round(levels, i + 1, k, sum);
    for (let v = 0; v < l.n; v++) for (let d = 0, a = k * l.up[v]!, o = k * v; d < k; d++) l.x[o + d]! += OVER * up.x[a + d]!;
  }
  settle(l, true, k, sum);
}

/** `link`: two points each, `weight`: how much they hold each other. `x`: where to begin, and the answer. Gives the rounds it took. */
export function evenSolve(whole: Float64Array, link: ArrayLike<number>, weight: ArrayLike<number>, right: Float64Array, x: Float64Array, k: number, close = 1e-8): number {
  const n = whole.length, levels = [level(n, whole, link, weight, k)], sum = new Float64Array(k);
  while (levels.at(-1)!.n > 40) {
    // Two by two, twice: about four.
    const l = levels.at(-1)!, half = coarser(l, k), next = coarser(half, k);
    if (next.n > 0.6 * l.n) break;
    l.up = l.up.map((a) => half.up[a]!);
    levels.push(next);
  }
  const l = levels[0]!, r = new Float64Array(k * n), way = new Float64Array(k * n), push = new Float64Array(k * n), size = new Float64Array(k), first = new Float64Array(k), along = new Float64Array(k), next = new Float64Array(k);
  const even = (to: Float64Array): void => { l.b.set(r); l.x.fill(0); round(levels, 0, k, sum); to.fill(0); for (let i = 0; i < r.length;) for (let d = 0; d < k; d++, i++) to[d]! += r[i]! * l.x[i]!; };
  rest(l, x, right, r, k);
  even(size);
  first.set(size); way.set(l.x);
  let go = 0;
  for (; go < 500 && size.some((s, d) => s > close * first[d]! && s > 1e-12); go++) {
    rest(l, way, null, push, k);
    along.fill(0);
    for (let i = 0; i < r.length;) for (let d = 0; d < k; d++, i++) along[d]! += way[i]! * push[i]!;
    for (let d = 0; d < k; d++) along[d] = along[d]! > 0 ? size[d]! / along[d]! : 0;
    for (let i = 0; i < r.length;) for (let d = 0; d < k; d++, i++) { x[i]! += along[d]! * way[i]!; r[i]! -= along[d]! * push[i]!; }
    even(next);
    for (let i = 0; i < r.length;) for (let d = 0; d < k; d++, i++) way[i] = l.x[i]! + (size[d]! > 0 ? next[d]! / size[d]! : 0) * way[i]!;
    size.set(next);
  }
  return go;
}
