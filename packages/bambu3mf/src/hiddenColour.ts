/**
 * The colours of faces nobody sees once a figure is together (W-65). A cut face in the main colour of its part makes the printer change filament in
 * every layer whose skin does not show that colour. So each hidden face takes a colour that shows at its own height anyway: then the layer needs no other.
 * What shows is never touched. Under a light skin no darker colour is brought near: in a layer the slicer shares the plastic between two painted faces
 * halfway, so what is hidden keeps twice `keepMm` away beside it for the skin to have that much of its own, and once over or under skin that lies flat.
 */
import type { FigurePart } from './figure';

export interface HiddenColourRules {
  /** So much of its own colour is left under a lighter skin, mm. */
  keepMm: number;
  /** Colours are compared in heights so tall, mm. */
  bandMm: number;
  /** A colour counts at a height from so much of it on, mm along the skin: less is a sliver. */
  leastMm: number;
  /** How close the points on the skin lie that are looked at, mm; wider on large parts, with `mostCells` in all. */
  stepMm: number;
  mostCells: number;
  /** Skin that looks up or down by more than this lies flat. */
  flatNz: number;
}

/** How light a colour is, 0 to 1. */
const lightOf = (hex: string): number => { const [r, g, b] = [1, 3, 5].map((k) => { const v = (Number.parseInt(hex.slice(k, k + 2), 16) || 0) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

type Coloured = Pick<FigurePart, 'positions' | 'indices' | 'paint' | 'filament' | 'hidden'>;
type Three = [number, number, number];

/** The paint with the hidden faces in colours that save changes; null when it stays. `hexes`: of the filaments, by number from 1. */
export function hiddenColours({ positions: p, indices: x, paint, filament, hidden }: Coloured, hexes: readonly string[], r: HiddenColourRules): Uint8Array | null {
  const n = x.length / 3;
  if (!paint || !hidden) return null;
  const of = (t: number): number => paint[t] || filament, colours = new Set<number>(), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let some = false;
  for (let t = 0; t < n; t++) if (hidden[t]) some = true; else colours.add(of(t));
  if (!some || colours.size < 2) return null;
  for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3]!, p[i]!); hi[i % 3] = Math.max(hi[i % 3]!, p[i]!); }
  const bands = Math.max(1, Math.ceil((hi[2]! - lo[2]!) / r.bandMm)), list = [...colours].sort((a, b) => a - b);
  const corners = (t: number): Three => [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], bandOf = (z: number): number => Math.min(bands - 1, Math.max(0, Math.floor((z - lo[2]!) / r.bandMm)));
  const span = (t: number): [number, number] => { const z = corners(t).map((i) => p[i + 2]!), a = bandOf(Math.min(...z) + 1e-6); return [a, Math.max(a, bandOf(Math.max(...z) - 1e-6))]; };
  const cross = (t: number): Three => { const [a, b, c] = corners(t), u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!) as Three, v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!) as Three; return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; };

  // How much of each colour shows in each band; a band without skin goes with the nearest one that has some, and then in one colour only: the main one if that shows there, else the one that shows most.
  const shows = new Map(list.map((c) => [c, new Float32Array(bands)])), any = new Uint8Array(bands), like = new Int32Array(bands);
  for (let t = 0; t < n; t++) if (!hidden[t]) { const [a, b] = span(t), s = shows.get(of(t))!, mm = Math.hypot(...cross(t)) / 2 / ((b + 1 - a) * r.bandMm); for (let k = a; k <= b; k++) s[k]! += mm; }
  for (const s of shows.values()) for (let k = 0; k < bands; k++) if (s[k]! >= r.leastMm) any[k] = 1;
  if (!any.includes(1)) return null;
  for (let k = 0, last = -1; k < bands; k++) { if (any[k]) last = k; like[k] = last; }
  for (let k = bands - 1, next = -1; k >= 0; k--) { if (any[k]) next = k; if (next >= 0 && (like[k]! < 0 || next - k < k - like[k]!)) like[k] = next; }
  const inside = (k: number): number => { const s = shows.get(filament); return s && s[k]! >= r.leastMm ? filament : list.reduce((a, c) => (shows.get(c)![k]! > shows.get(a)![k]! ? c : a)); };
  /** Bands without skin that keep the main colour. */
  const kept = new Uint8Array(bands);
  // How many bands up to each lack a colour.
  const lacking = (): Map<number, Int32Array> => new Map(list.map((c) => { const s = shows.get(c)!, sum = new Int32Array(bands + 1); for (let k = 0; k < bands; k++) sum[k + 1] = sum[k]! + ((any[k] ? s[k]! >= r.leastMm : (kept[k] ? filament : inside(like[k]!)) === c) ? 0 : 1); return [c, sum]; }));

  // The lightest skin near every place: beside it in the same layers, and over or under it where the skin lies flat. A light wall that starts higher up is not in the way.
  const light = new Map([...list, filament].map((c) => [c, lightOf(hexes[c - 1] ?? '#ffffff')])), darkest = Math.min(...list.map((c) => light.get(c)!)), reach = 2 * r.keepMm;
  const wide = [0, 1].map((k) => hi[k]! - lo[k]! + 2 * (reach + 2 * r.stepMm)), h = Math.max(r.stepMm, Math.sqrt((wide[0]! * wide[1]! * bands) / r.mostCells)), nx = Math.ceil(wide[0]! / h) + 4, ny = Math.ceil(wide[1]! / h) + 4, pad = reach / h + 2, grid = new Float32Array(nx * ny * bands).fill(-1);
  /** The cells a triangle goes through. */
  const each = (t: number, see: (cell: number) => void): void => {
    const [a, b, c] = corners(t), m = Math.max(1, ...[[a, b], [b, c], [c, a]].map(([i, j]) => Math.ceil(Math.max(Math.hypot(p[i!]! - p[j!]!, p[i! + 1]! - p[j! + 1]!) / h, Math.abs(p[i! + 2]! - p[j! + 2]!) / r.bandMm)))), [from, to] = span(t);
    for (let i = 0; i <= m; i++) for (let j = 0; i + j <= m; j++) {
      const at = (k: number): number => p[a + k]! + (i / m) * (p[b + k]! - p[a + k]!) + (j / m) * (p[c + k]! - p[a + k]!);
      see((Math.floor((at(0) - lo[0]!) / h + pad) * ny + Math.floor((at(1) - lo[1]!) / h + pad)) * bands + Math.min(to, Math.max(from, bandOf(at(2)))));
    }
  };
  const wall = new Map<number, number>(), flat = new Map<number, number>();
  for (let t = 0; t < n; t++) {
    const l = hidden[t] ? -1 : light.get(of(t))!;
    if (l <= darkest) continue;
    const w = cross(t), lies = Math.abs(w[2]) > r.flatNz * Math.hypot(...w);
    each(t, (c) => { if (l > (wall.get(c) ?? -1)) wall.set(c, l); if (lies && l > (flat.get(c) ?? -1)) flat.set(c, l); });
  }
  /** All cells as near as `mm`: two points in cells one further apart may be. */
  const disc = (mm: number): number[] => { const out: number[] = [], f = Math.ceil(mm / h) + 1; for (let i = -f; i <= f; i++) for (let j = -f; j <= f; j++) if (Math.hypot(Math.max(0, Math.abs(i) - 1), Math.max(0, Math.abs(j) - 1)) * h <= mm) out.push((i * ny + j) * bands); return out; };
  const spread = (from: ReadonlyMap<number, number>, mm: number, up: number): void => { const near = disc(mm); for (const [c, l] of from) { const z = c % bands; for (let k = Math.max(0, z - up); k <= Math.min(bands - 1, z + up); k++) for (const by of near) { const o = c - z + k + by; if (grid[o]! < l) grid[o] = l; } } };
  spread(wall, reach, 0);
  spread(flat, r.keepMm, Math.ceil(r.keepMm / r.bandMm));

  const near = new Float32Array(n).fill(-1);
  for (let t = 0; t < n; t++) if (hidden[t]) each(t, (c) => { near[t] = Math.max(near[t]!, grid[c]!); });
  for (;;) {
    // Only a colour that shows at all its heights: then no layer gets one more than it needs, whatever its neighbours keep. Of several the main one, for fewer patches.
    const lacks = lacking(), out = Uint8Array.from({ length: n }, (_, t) => paint[t] ?? 0);
    let changed = false, again = false;
    for (let t = 0; t < n; t++) {
      if (!hidden[t]) continue;
      const [a, b] = span(t), was = of(t), may = (c: number): boolean => { const s = lacks.get(c); return !!s && s[b + 1] === s[a] && light.get(c)! >= near[t]! - 1e-6; };
      if (may(was)) continue;
      const to = [filament, ...list].find(may);
      if (to) { out[t] = to === filament ? 0 : to; changed = true; continue; }
      // It stays as it was. Where no skin shows at its height all others then do too: there two colours would be one more, not one less.
      for (let k = a; k <= b; k++) if (!any[k] && !kept[k]) { again = true; for (let e = k; e < bands && !any[e]; e++) kept[e] = 1; for (let e = k; e >= 0 && !any[e]; e--) kept[e] = 1; }
    }
    if (!again) return changed ? out : null;
  }
}

/** Worked out once for each painting, the way the part lies and its filaments. */
const known = new WeakMap<object, { positions: object; hexes: string; paint: Uint8Array | null }>();
/** The part as it is printed; the same one when nothing changes. */
export function withHiddenColours<T extends Coloured>(part: T, hexes: readonly string[], r: HiddenColourRules): T {
  if (!part.paint || !part.hidden) return part;
  const key = hexes.join();
  let k = known.get(part.paint);
  if (k?.positions !== part.positions || k.hexes !== key) known.set(part.paint, (k = { positions: part.positions, hexes: key, paint: hiddenColours(part, hexes, r) }));
  return k.paint ? { ...part, paint: k.paint } : part;
}
