/**
 * One layer of another material on the smooth support, under a flat underside (`bedLayerDefaults`, packages/defaults; owner, 2026-12-31, from own
 * prints): PETG under PLA lets go cleanly only as a smooth, closed surface, ideally flat, smoothed over before the PLA goes on. Small caps stick.
 * - The smooth support (lidSupport.ts) ends one whole layer below the part. Where the underside is level and a circle `fromMm` wide fits in it in one
 *   piece, that one empty layer is filled: the bed. The part's first layer is then laid straight on it, without room between. The size is that of
 *   the underside; the bed is as large as the support below it, which keeps clear of walls beside it.
 * - ONE layer, never two: a second one would be a second change of filament, since the rest of that layer is the part's own material.
 * - Beds whose undersides differ by less than a layer lie in the same layer by themselves, as the support below them ends at the same layer.
 * - Nothing for an underside that slopes or is round, nothing where layers change in height without a list of them, nothing on a support that is
 *   not the closed lid. There the empty layer stays, as before.
 * Read from sliced files for a printer with a tool for each filament (Bambu Studio 2.9.2): the bed is ironed only as the TOP of an object of its own,
 * together with the support below it. As a piece of the part's object it counts as covered and is not ironed. NOT PRINTED.
 */
import { lidMesh } from './below';
import type { LidMade, LidWish } from './lidSupport';
import type { Mesh } from './writer';

export interface BedRules {
  /** A level underside gets a bed from a circle this wide that fits in it. */
  fromMm: number;
  /** Level: its lowest and highest place differ by no more than this; from one cell to the next by no more than `stepMm`. */
  levelMm: number; stepMm: number;
  /** The bed reaches this far beyond the underside, where the support below it does. */
  widerMm: number;
}
export interface BedMade {
  /** All beds as one mesh, in the part's own place. */
  mesh: Mesh;
  mm2: number; mm3: number;
  /** Each layer in which a bed lies, from the plate up: the filament changes twice for each. */
  layers: { fromMm: number; toMm: number; mm2: number }[];
}
const NEAR = 0.001;

/** For every cell that is set, the distance in cells to the nearest one that is not; what lies outside the grid is not set. Exact (two passes of parabolas). */
function farFromEdge(set: Uint8Array, nx: number, ny: number): Float32Array {
  const BIG = 1e12, f = new Float64Array(Math.max(nx, ny) + 2), d = new Float64Array(Math.max(nx, ny) + 2), v = new Int32Array(Math.max(nx, ny) + 2), z = new Float64Array(Math.max(nx, ny) + 3);
  /** The lower envelope of the parabolas that stand on f[0..n-1]; the ends of the line count as not set. */
  const line = (n: number): void => {
    let k = 0;
    v[0] = 0; z[0] = -BIG; z[1] = BIG;
    for (let q = 1; q < n; q++) {
      /** Where the parabola on q meets the one on p. */
      const meets = (p: number): number => (f[q]! + q * q - (f[p]! + p * p)) / (2 * q - 2 * p);
      while (meets(v[k]!) <= z[k]!) k--;
      const s = meets(v[k]!);
      k++; v[k] = q; z[k] = s; z[k + 1] = BIG;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1]! < q) k++; const p = v[k]!; d[q] = (q - p) * (q - p) + f[p]!; }
  };
  const out = new Float32Array(nx * ny);
  // Along x, with one cell that is not set before and behind the row.
  for (let j = 0; j < ny; j++) { f[0] = 0; f[nx + 1] = 0; for (let i = 0; i < nx; i++) f[i + 1] = set[j * nx + i] ? BIG : 0; line(nx + 2); for (let i = 0; i < nx; i++) out[j * nx + i] = d[i + 1]!; }
  for (let i = 0; i < nx; i++) { f[0] = 0; f[ny + 1] = 0; for (let j = 0; j < ny; j++) f[j + 1] = out[j * nx + i]!; line(ny + 2); for (let j = 0; j < ny; j++) out[j * nx + i] = Math.sqrt(d[j + 1]!); }
  return out;
}

/**
 * The bed on a closed lid: one layer, where the underside above it is level and wide enough. `part` is the part the lid was made for, `wish` what
 * the lid was asked with. Null where there is none.
 */
export function bedFor(part: Pick<Mesh, 'positions'>, lid: Pick<LidMade, 'drawn'>, wish: Pick<LidWish, 'layerMm' | 'firstMm' | 'tops' | 'vary'>, r: BedRules): BedMade | null {
  if (wish.vary && !wish.tops) return null;
  const { nx, ny, cellMm: c, lowest, top } = lid.drawn, n = nx * ny, tops = wish.tops;
  /** The layer that stays empty below a skin at this height: the one before the first whose middle is not below the skin. */
  const emptyBelow = (skin: number): [number, number] | null => {
    if (tops) {
      const mid = (k: number): number => (tops[k]! + (k ? tops[k - 1]! : 0)) / 2;
      let a = 0, b = tops.length;
      while (a < b) { const m = (a + b) >> 1; if (mid(m) >= skin - NEAR) b = m; else a = m + 1; }
      return a >= 2 && a < tops.length ? [tops[a - 2]!, tops[a - 1]!] : null;
    }
    const j = Math.ceil((skin - NEAR - wish.firstMm) / wish.layerMm - 0.5);
    return j < 1 ? null : [wish.firstMm + (j - 1) * wish.layerMm, wish.firstMm + j * wish.layerMm];
  };
  // Where the lid ends exactly one layer below the skin of that very cell: only there the part is laid on what fills the layer.
  const from = new Float32Array(n).fill(-1), to = new Float32Array(n), core = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    if (!(top[k]! > 0) || !Number.isFinite(lowest[k]!)) continue;
    const layer = emptyBelow(lowest[k]!);
    if (!layer || Math.abs(layer[0] - top[k]!) > NEAR) continue;
    from[k] = layer[0]; to[k] = layer[1]; core[k] = 1;
  }
  // Pieces of the underside itself that hang together and are level, whether the support reaches all of them or not: the size is that of the underside.
  const piece = new Int32Array(n).fill(-1), bedTop = new Float32Array(n).fill(-1), bedFrom = new Float32Array(n), reach = Math.ceil(r.widerMm / c), least = (Math.PI * r.fromMm * r.fromMm) / 4;
  let any = false, id = 0;
  for (let k = 0; k < n; k++) {
    if (!core[k] || piece[k]! >= 0) continue;
    const cells = [k];
    let lo = lowest[k]!, hi = lo, i0 = nx, i1 = 0, j0 = ny, j1 = 0;
    piece[k] = id;
    for (let q = 0; q < cells.length; q++) {
      const a = cells[q]!, i = a % nx, j = (a - i) / nx;
      i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
      for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = i + u, y = j + v, b = y * nx + x;
        if (x < 0 || y < 0 || x >= nx || y >= ny || piece[b]! >= 0 || !Number.isFinite(lowest[b]!) || Math.abs(lowest[b]! - lowest[a]!) > r.stepMm) continue;
        piece[b] = id; cells.push(b); lo = Math.min(lo, lowest[b]!); hi = Math.max(hi, lowest[b]!);
      }
    }
    const mine = id++;
    if (hi - lo > r.levelMm || cells.length * c * c < least) continue;
    // Wide enough: the middle of a cell so far from the nearest cell outside, that a circle `fromMm` wide lies within the piece (half a cell is the edge).
    const w = i1 - i0 + 1, h = j1 - j0 + 1, set = new Uint8Array(w * h);
    for (const a of cells) set[(((a - (a % nx)) / nx) - j0) * w + (a % nx) - i0] = 1;
    if (!farFromEdge(set, w, h).some((d) => d * c >= r.fromMm / 2 - c / 2)) continue;
    // The bed: where the support stands below it, and a little wider on the support round it that ends at the same height. The part prints nothing
    // in that layer there, or the support would not end so high.
    const on = cells.filter((a) => core[a]);
    if (!on.length) continue;
    any = true;
    for (const a of on) { bedTop[a] = to[a]!; bedFrom[a] = from[a]!; }
    for (const a of on) {
      const i = a % nx, j = (a - i) / nx;
      for (let v = -reach; v <= reach; v++) for (let u = -reach; u <= reach; u++) {
        const x = i + u, y = j + v, b = y * nx + x;
        if (x < 0 || y < 0 || x >= nx || y >= ny || bedTop[b]! > 0 || piece[b] === mine || Math.hypot(u, v) * c > r.widerMm + 1e-9 || Math.abs(top[b]! - from[a]!) > NEAR) continue;
        if (Number.isFinite(lowest[b]!) && lowest[b]! < lo - r.levelMm) continue;
        bedTop[b] = to[a]!; bedFrom[b] = from[a]!;
      }
    }
  }
  if (!any) return null;
  const made = lidMesh({ ...lid.drawn, lowest }, bedTop, undefined, bedFrom);
  let low = Infinity;
  for (let i = 2; i < part.positions.length; i += 3) low = Math.min(low, part.positions[i]!);
  const positions = Float64Array.from(made.mesh.positions);
  for (let i = 2; i < positions.length; i += 3) positions[i] = positions[i]! + low;
  const byLayer = new Map<string, { fromMm: number; toMm: number; mm2: number }>();
  for (let k = 0; k < n; k++) {
    if (!(bedTop[k]! > 0)) continue;
    const key = `${Math.round(bedFrom[k]! * 1e4)}`, l = byLayer.get(key) ?? { fromMm: Math.round(bedFrom[k]! * 1e4) / 1e4, toMm: Math.round(bedTop[k]! * 1e4) / 1e4, mm2: 0 };
    l.mm2 += c * c; byLayer.set(key, l);
  }
  return { mesh: { positions, indices: Uint32Array.from(made.mesh.indices) }, mm2: made.mm2, mm3: made.mm3, layers: [...byLayer.values()].sort((a, b) => a.fromMm - b.fromMm) };
}
