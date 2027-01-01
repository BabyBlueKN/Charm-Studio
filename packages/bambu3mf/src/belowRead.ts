/**
 * What the sliced layers say about a support of ours, against how it was drawn (below.ts). Four times on the second support test the drawing was right and
 * the slice was not: the support came nearer than a layer, it was joined to the part where it should let go, a wall ended up to three layers lower than
 * drawn because the slicer left out short stretches of a single line, and something began on nothing. Reading only: nothing is changed.
 * How large things are: `belowDefaults.read` (packages/defaults).
 */
import type { Skin } from './below';
import { LINE_KINDS, type SlicedLayer, type SlicedPlate } from './layers';

/** How a support of ours was drawn below one part, on the grid of its underside, in the places of the plate. */
export interface Drawn extends Skin {
  /** How high our support stands in each cell; -1 where there is none. */
  top: ArrayLike<number>;
  /** 1 where it is meant to touch the part: teeth. */
  meant?: ArrayLike<number>;
}
export interface ReadRules {
  /** The grid the lines are looked at on; a line counts as lying on what is printed within `heldMm` below it; smaller places are not named. */
  cellMm: number; heldMm: number; leastMm2: number;
  /** A support printed this many layers below counts as what a start in the air lies over. */
  layersBelow: number;
  /** Too low is so many layers lower than drawn; without, two. */
  lowLayers?: number;
}
export interface Spot { x: number; y: number; z: number; mm2: number }
export interface BelowRead {
  /** Our support below the part, mm² seen from above, by the empty layers between the two: none (joined), one, two, three, more; and where none of it was printed. */
  room: { joined: number; one: number; two: number; three: number; more: number; missing: number };
  /** Of `room.joined`, what was not meant to be, and where. */
  fusedMm2: number;
  fusedAt: Spot[];
  /** The top of our support, mm², by the layers it ends lower than drawn: as drawn, one, two, three, more. */
  low: [number, number, number, number, number];
  /** Where it ends two layers or more too low, or `lowLayers`. */
  lowAt: Spot[];
  /** What begins with nothing in the layer below it: over our support with room between, and over nothing at all. */
  onSupport: Spot[];
  onNothing: Spot[];
  /** Support of the slicer's own in the same place, mm of line. */
  slicerMm: number;
}

type Plate = Pick<SlicedPlate, 'xy' | 'kind' | 'width'> & { layers: readonly Pick<SlicedLayer, 'z' | 'heightMm' | 'from' | 'to'>[]; set: { layerMm: number } };
const SKIP: ReadonlySet<number> = new Set((['brim', 'tower', 'piece'] as const).map((k) => LINE_KINDS.indexOf(k))), SLICER: ReadonlySet<number> = new Set((['support', 'support-top'] as const).map((k) => LINE_KINDS.indexOf(k)));

/** Reads the layers over the grid of `d`. The part and its support are told apart by the drawing: a line is our support where one is drawn that high and the part begins above it. */
export function readBelow(p: Plate, d: Drawn, r: ReadRules): BelowRead {
  const c = r.cellMm, X0 = d.x0 - d.cellMm, Y0 = d.y0 - d.cellMm, W = Math.ceil(((d.nx + 1) * d.cellMm) / c), H = Math.ceil(((d.ny + 1) * d.cellMm) / c), n = W * H, layer = p.set.layerMm;
  /** The cell of the drawing that a cell of this grid lies in. */
  const of = new Int32Array(n).fill(-1);
  for (let k = 0; k < n; k++) { const i = Math.round((X0 + ((k % W) + 0.5) * c - d.x0) / d.cellMm), j = Math.round((Y0 + (Math.floor(k / W) + 0.5) * c - d.y0) / d.cellMm); if (i >= 0 && j >= 0 && i < d.nx && j < d.ny) of[k] = j * d.nx + i; }
  const ours = (x: number, y: number, z: number): boolean => {
    const i = Math.round((x - d.x0) / d.cellMm), j = Math.round((y - d.y0) / d.cellMm);
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
      const a = i + u, b = j + v, q = b * d.nx + a;
      if (a >= 0 && b >= 0 && a < d.nx && b < d.ny && d.top[q]! > 0 && z <= d.top[q]! + layer + 0.01 && d.lowest[q]! > z - 0.05) return true;
    }
    return false;
  };
  const sup = new Uint8Array(n), part = new Uint8Array(n), supTop = new Float32Array(n).fill(-1), partFrom = new Float32Array(n).fill(-1), supBefore = new Float32Array(n).fill(-1), supAge = new Int32Array(n).fill(1e9);
  let was = new Uint8Array(n), slicerMm = 0;
  const stamp = (m: Uint8Array, x0: number, y0: number, x1: number, y1: number, half: number): void => {
    const long = Math.hypot(x1 - x0, y1 - y0), a0 = Math.max(0, Math.floor((Math.min(x0, x1) - half - X0) / c)), a1 = Math.min(W - 1, Math.floor((Math.max(x0, x1) + half - X0) / c)), b0 = Math.max(0, Math.floor((Math.min(y0, y1) - half - Y0) / c)), b1 = Math.min(H - 1, Math.floor((Math.max(y0, y1) + half - Y0) / c));
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
      const x = X0 + (a + 0.5) * c, y = Y0 + (b + 0.5) * c, t = long ? Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / (long * long))) : 0;
      if (Math.hypot(x - x0 - t * (x1 - x0), y - y0 - t * (y1 - y0)) <= half) m[b * W + a] = 1;
    }
  };
  /** Grown by `cells` in a square: enough for "is something near". */
  const grown = (m: Uint8Array, cells: number): Uint8Array => {
    const a = new Uint8Array(n), b = new Uint8Array(n);
    for (let j = 0; j < H; j++) { let last = -1e9; for (let i = 0; i < W; i++) { if (m[j * W + i]) last = i; if (i - last <= cells) a[j * W + i] = 1; } last = 1e9; for (let i = W - 1; i >= 0; i--) { if (m[j * W + i]) last = i; if (last - i <= cells) a[j * W + i] = 1; } }
    for (let i = 0; i < W; i++) { let last = -1e9; for (let j = 0; j < H; j++) { if (a[j * W + i]) last = j; if (j - last <= cells) b[j * W + i] = 1; } last = 1e9; for (let j = H - 1; j >= 0; j--) { if (a[j * W + i]) last = j; if (last - j <= cells) b[j * W + i] = 1; } }
    return b;
  };
  const groups = (m: Uint8Array): number[][] => {
    const seen = new Uint8Array(n), out: number[][] = [];
    for (let s = 0; s < n; s++) {
      if (!m[s] || seen[s]) continue;
      const q = [s];
      seen[s] = 1;
      for (let h = 0; h < q.length; h++) { const k = q[h]!, x = k % W; for (const t of [k - W, k + W, x ? k - 1 : -1, x < W - 1 ? k + 1 : -1]) if (t >= 0 && t < n && m[t] && !seen[t]) { seen[t] = 1; q.push(t); } }
      out.push(q);
    }
    return out;
  };
  const spot = (g: number[], z: number): Spot => ({ x: X0 + (g.reduce((s, k) => s + (k % W), 0) / g.length + 0.5) * c, y: Y0 + (g.reduce((s, k) => s + Math.floor(k / W), 0) / g.length + 0.5) * c, z, mm2: g.length * c * c });
  const onSupport: Spot[] = [], onNothing: Spot[] = [], near = Math.round(r.heldMm / c);
  /** The tops of the layers that have lines here, for what a wall drawn so high should reach. */
  const tops: [number, number][] = [];
  let first = true;
  for (const l of p.layers) {
    sup.fill(0); part.fill(0);
    let any = false;
    for (let q = l.from; q < l.to; q++) {
      const x0 = p.xy[4 * q]!, y0 = p.xy[4 * q + 1]!, x1 = p.xy[4 * q + 2]!, y1 = p.xy[4 * q + 3]!, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      if (mx < X0 || my < Y0 || mx >= X0 + W * c || my >= Y0 + H * c || SKIP.has(p.kind[q]!)) continue;
      if (SLICER.has(p.kind[q]!)) { slicerMm += Math.hypot(x1 - x0, y1 - y0); continue; }
      stamp(ours(mx, my, l.z) ? sup : part, x0, y0, x1, y1, p.width[q]! / 2000);
      any = true;
    }
    if (!any) continue;
    tops.push([l.z, l.heightMm]);
    const now = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      if (sup[k]) { supTop[k] = l.z; supAge[k] = 0; } else if (supAge[k]! < 1e9) supAge[k]!++;
      if (part[k] && partFrom[k]! < 0 && of[k]! >= 0 && l.z >= d.lowest[of[k]!]! - 0.07) { partFrom[k] = l.z - l.heightMm; supBefore[k] = supTop[k]!; }
      now[k] = sup[k]! | part[k]!;
    }
    if (!first) {
      const held = grown(was, near);
      let some = false;
      for (let k = 0; k < n; k++) if (now[k] && !held[k]) { some = true; break; }
      if (some) for (const g of groups(now)) {
        if (g.length * c * c < r.leastMm2 || g.some((k) => held[k])) continue;
        // Over our support, if one was printed a few layers below within reach of it.
        const over = g.some((k) => { const x = k % W, y = Math.floor(k / W); for (let v = -near; v <= near; v++) for (let u = -near; u <= near; u++) { const a = x + u, b = y + v; if (a >= 0 && b >= 0 && a < W && b < H && supAge[b * W + a]! >= 1 && supAge[b * W + a]! <= r.layersBelow) return true; } return false; });
        (over ? onSupport : onNothing).push(spot(g, l.z));
      }
    }
    was = now; first = false;
  }
  const room = { joined: 0, one: 0, two: 0, three: 0, more: 0, missing: 0 }, low: BelowRead['low'] = [0, 0, 0, 0, 0], tooLow = new Uint8Array(n), fused = new Uint8Array(n);
  let fusedMm2 = 0;
  /** The top of the highest layer that is cut below `z`: layers are cut in their middle. */
  const reach = (z: number): number => { let top = -1; for (const [t, h] of tops) if (t - h / 2 < z && t > top) top = t; return top; };
  /**
   * How many layers lie between two heights. They are counted in the slice's own list, as a layer may be thicker or thinner than the usual one: one
   * empty layer of 0.2 mm in a print of 0.12 is one, not two. Only what that list does not cover, as nothing was printed here at that height, goes by
   * the usual layer.
   */
  const between = (from: number, to: number): number => {
    let count = 0, covered = 0;
    for (const [t, h] of tops) if (t > from + 0.01 && t <= to + 0.01) { count++; covered += h; }
    return count + Math.max(0, Math.round((to - from - covered) / layer));
  };
  for (let k = 0; k < n; k++) {
    const q = of[k]!;
    if (q < 0 || !(d.top[q]! > 0)) continue;
    if (partFrom[k]! >= 0 && Number.isFinite(d.lowest[q]!)) {
      const empty = supBefore[k]! < 0 ? -1 : between(supBefore[k]!, partFrom[k]!), key = empty < 0 ? 'missing' : empty <= 0 ? 'joined' : empty === 1 ? 'one' : empty === 2 ? 'two' : empty === 3 ? 'three' : 'more';
      room[key] += c * c;
      if (key === 'joined' && !d.meant?.[q]) { fusedMm2 += c * c; fused[k] = 1; }
    }
    // The highest that was printed here or right beside it: a line lies a little off where it was drawn.
    let got = -1;
    const x = k % W, y = Math.floor(k / W);
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const a = x + u, b = y + v; if (a >= 0 && b >= 0 && a < W && b < H) got = Math.max(got, supTop[b * W + a]!); }
    const want = reach(d.top[q]!), by = want < 0 ? 0 : Math.min(4, between(Math.max(0, got), want));
    low[by]! += c * c;
    if (by >= (r.lowLayers ?? 2)) tooLow[k] = 1;
  }
  const lowAt = groups(tooLow).filter((g) => g.length * c * c >= r.leastMm2).map((g) => spot(g, d.top[of[g[0]!]!]!));
  const fusedAt = groups(fused).filter((g) => g.length * c * c >= r.leastMm2).map((g) => spot(g, partFrom[g[0]!]!));
  return { room, fusedMm2, fusedAt, low, lowAt, onSupport, onNothing, slicerMm };
}
