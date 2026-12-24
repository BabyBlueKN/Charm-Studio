/**
 * A thin post beside a part whose tip may stay soft (W-70e): in every layer it takes the time that the tip needs to harden. It belongs to the object of
 * its part, so it is printed with it in every order and moves with it. Measured with tools/bambu/even-check.ts; NOT TESTED in print.
 */
import { box, layersOf, type PurgeRules } from './purge';
import type { Mesh, PartInput } from './writer';

export interface PostRules {
  /** A layer needs this long to cool, s, and the slowest the nozzle goes for that, mm/s: from the profile of the filament. */
  coolSeconds: number;
  slowestMmS: number;
  lineMm: number;
  /** What the tip itself takes at least, s. */
  tipSeconds: number;
  /** Least and most width, mm; at most this many times higher than wide; at most so many walls. */
  leastMm: number;
  mostMm: number;
  slender: number;
  walls: number;
  /** Least room to the part, seen from above, mm. */
  roomMm: number;
  foot: PurgeRules['foot'];
  /** A colour that shows for less than this in a layer does not carry the post, mm. */
  showsMm: number;
}
export interface ThinPost {
  /** In the coordinates of its part. */
  parts: PartInput[];
  /** With its foot. */
  x0: number; y0: number; x1: number; y1: number;
  wideMm: number;
  heightMm: number;
}

/** So much line has a square ring of walls. */
const lineOf = (wide: number, walls: number, line: number): number => 4 * walls * (wide - walls * line);
/** The thinnest square that takes the time, and stands; null when none does. */
export function postSize(heightMm: number, r: PostRules): { wideMm: number; walls: number } | null {
  const need = r.slowestMmS * (r.coolSeconds - r.tipSeconds);
  if (!(r.coolSeconds > 0) || !(r.slowestMmS > 0)) return null;
  for (let wide = Math.max(r.leastMm, Math.ceil((2 * heightMm) / r.slender) / 2); wide <= r.mostMm; wide += 0.5) for (let walls = 2; walls <= r.walls && 2 * walls * r.lineMm < wide; walls++) if (lineOf(wide, walls, r.lineMm) >= need) return { wideMm: wide, walls };
  return null;
}

/** The post for a part as it lies, or null when none would help. `layerMm`: the height of its layers, or the top of each. */
export function thinPost(part: Mesh & { filament: number }, layerMm: number | readonly number[], r: PostRules): ThinPost | null {
  const { positions: p, indices: t, paint } = part, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { const a = i % 3, v = p[i]!; if (v < lo[a]!) lo[a] = v; if (v > hi[a]!) hi[a] = v; }
  const [x0, y0, z0] = lo as [number, number, number], [x1, y1] = hi as [number, number, number], heightMm = hi[2]! - z0, size = postSize(heightMm, r);
  if (!size) return null;
  const L = layersOf(layerMm, heightMm), F = r.foot.wideMm, wide = size.wideMm, whole = wide + 2 * F, n = t.length / 3;

  // Which squares of the plate the part is over, at any height, counted up from the corner.
  const room = Math.ceil(r.roomMm), across = Math.ceil(whole) + 2 * room, pad = across + 1, ox = Math.floor(x0) - pad, oy = Math.floor(y0) - pad, W = Math.ceil(x1) + pad - ox, D = Math.ceil(y1) + pad - oy, sum = new Int32Array((W + 1) * (D + 1));
  const mark = (x: number, y: number): void => { sum[(Math.floor(y) - oy + 1) * (W + 1) + Math.floor(x) - ox + 1] = 1; };
  // How much of each filament shows in each layer.
  const shows = paint && new Map<number, Float64Array>();
  for (let q = 0; q < n; q++) {
    const c = [0, 1, 2].map((k) => { const o = 3 * t[3 * q + k]!; return [p[o]!, p[o + 1]!, p[o + 2]! - z0] as const; }) as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
    const far = (a: 0 | 1 | 2, b: 0 | 1 | 2): number => Math.hypot(c[a][0] - c[b][0], c[a][1] - c[b][1]), e = Math.max(1, Math.ceil(Math.max(far(0, 1), far(0, 2), far(1, 2)) / 0.7));
    for (let g = 0; g <= e; g++) for (let h = 0; h <= e - g; h++) { const u = g / e, v = h / e; mark(c[0][0] + u * (c[1][0] - c[0][0]) + v * (c[2][0] - c[0][0]), c[0][1] + u * (c[1][1] - c[0][1]) + v * (c[2][1] - c[0][1])); }
    if (!shows) continue;
    const f = paint[q] || part.filament, zs = c.map((v) => v[2]);
    let row = shows.get(f);
    if (!row) shows.set(f, (row = new Float64Array(L.count)));
    for (let k = Math.max(0, L.above(Math.min(...zs))); k <= Math.min(L.count - 1, L.below(Math.max(...zs))); k++) {
      const z = L.middle(k), at: [number, number][] = [];
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) if (c[a][2] > z !== c[b][2] > z) { const s = (z - c[a][2]) / (c[b][2] - c[a][2]); at.push([c[a][0] + s * (c[b][0] - c[a][0]), c[a][1] + s * (c[b][1] - c[a][1])]); }
      if (at.length === 2) row[k]! += Math.hypot(at[0]![0] - at[1]![0], at[0]![1] - at[1]![1]);
    }
  }
  for (let y = 1; y <= D; y++) for (let x = 1; x <= W; x++) sum[y * (W + 1) + x]! += sum[(y - 1) * (W + 1) + x]! + sum[y * (W + 1) + x - 1]! - sum[(y - 1) * (W + 1) + x - 1]!;
  // Where the two take the least room together, and of those places the nearest to the top of the part.
  let tip: [number, number] = [(x0 + x1) / 2, (y0 + y1) / 2], best: { x: number; y: number; area: number; far: number } | null = null;
  for (let i = 0; i < p.length; i += 3) if (p[i + 2]! >= hi[2]! - 1e-6) { tip = [p[i]!, p[i + 1]!]; break; }
  for (let j = 0; j + across <= D; j++) for (let i = 0; i + across <= W; i++) {
    if (sum[(j + across) * (W + 1) + i + across]! - sum[j * (W + 1) + i + across]! - sum[(j + across) * (W + 1) + i]! + sum[j * (W + 1) + i]!) continue;
    const x = ox + i + room, y = oy + j + room, area = (Math.max(x1, x + whole) - Math.min(x0, x)) * (Math.max(y1, y + whole) - Math.min(y0, y)), far = Math.hypot(x + whole / 2 - tip[0], y + whole / 2 - tip[1]);
    if (!best || area < best.area - 1e-6 || (area < best.area + 1e-6 && far < best.far)) best = { x, y, area, far };
  }
  if (!best) return null;

  // From the tip down in its filament, and in another one of the same layer where that one is not printed: so the post adds no change of filament.
  const inks: number[] = [], most = (k: number): number => [...shows!].reduce<[number, number]>((a, [f, row]) => (row[k]! > a[1] ? [f, row[k]!] : a), [0, 0])[0];
  for (let k = L.count - 1; k >= 0; k--) { const f = inks[k + 1] ?? 0; inks[k] = !shows ? part.filament : f && (shows.get(f)?.[k] ?? 0) >= r.showsMm ? f : most(k) || f || part.filament; }
  const foot = Math.min(r.foot.layers, L.count), X = best.x + F, Y = best.y + F, parts: PartInput[] = [], put = (filament: number, mesh: Mesh): void => void parts.push({ name: 'Thin post', filament, mesh, settings: { wall_loops: String(size.walls), sparse_infill_density: '0%', top_shell_layers: '0', top_shell_thickness: '0' } });
  for (let k = 0, from = 0; k < L.count; k++) if (k === L.count - 1 || inks[k + 1] !== inks[k]) {
    const f = inks[k]!, end = k + 1, to = Math.min(end, foot);
    put(f, box(X, Y, z0 + L.border(from), X + wide, Y + wide, z0 + L.border(end)));
    if (from < to) for (const [a, b, c, d] of [[-F, -F, wide + F, 0], [-F, wide, wide + F, wide + F], [-F, 0, 0, wide], [wide, 0, wide + F, wide]] as const) put(f, box(X + a, Y + b, z0 + L.border(from), X + c, Y + d, z0 + L.border(to)));
    from = end;
  }
  return { parts, x0: best.x, y0: best.y, x1: best.x + whole, y1: best.y + whole, wideMm: wide, heightMm };
}
