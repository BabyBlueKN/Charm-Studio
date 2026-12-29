/** Places of a part in colors of their own, for looking at how thick its layers or how full its inside will be: triangles are cut where one place ends and the next begins. */
import type { PartShape } from '@charm-studio/render';

export type Rgb = readonly [number, number, number];
/** From and to in x, y and z, in the coordinates of the shape. */
export interface Place { lo: readonly [number, number, number]; hi: readonly [number, number, number]; color: Rgb }

type Corner = [number, number, number];
const E = 1e-5;
/** A flat piece on one side of a plane, and the rest. */
function cut(poly: readonly Corner[], axis: number, at: number, above: boolean): [Corner[], Corner[]] {
  const on: Corner[] = [], off: Corner[] = [], side = (p: Corner): number => (above ? p[axis]! - at : at - p[axis]!);
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!, a = side(p), b = side(q);
    if (a >= -E) on.push(p);
    if (a <= E) off.push(p);
    if ((a > E && b < -E) || (a < -E && b > E)) { const s = a / (a - b), m: Corner = [p[0] + s * (q[0] - p[0]), p[1] + s * (q[1] - p[1]), p[2] + s * (q[2] - p[2])]; on.push(m); off.push(m); }
  });
  return [on, off];
}

/** The shape with each place in its color, the first one that holds a point counts, and the rest in `rest`. Every triangle has corners of its own, as from `shownPart`. */
export function inPlaces(shape: PartShape, places: readonly Place[], rest: Rgb): PartShape {
  const { positions: p, normals: n, indices: x } = shape, to: number[] = [], normals: number[] = [], colors: number[] = [];
  const add = (poly: readonly Corner[], at: number, c: Rgb): void => { for (let k = 1; k + 1 < poly.length; k++) for (const q of [poly[0]!, poly[k]!, poly[k + 1]!]) { to.push(...q); normals.push(n[at]!, n[at + 1]!, n[at + 2]!); colors.push(...c); } };
  for (let t = 0; t < x.length; t += 3) {
    const at = 3 * x[t]!, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], tri = [0, 1, 2].map((k): Corner => { const i = 3 * x[t + k]!; return [p[i]!, p[i + 1]!, p[i + 2]!]; });
    for (const q of tri) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a]!, q[a]!); hi[a] = Math.max(hi[a]!, q[a]!); }
    let left: Corner[][] = [tri];
    for (const b of places) {
      if (!left.length) break;
      if ([0, 1, 2].some((a) => hi[a]! <= b.lo[a]! + E || lo[a]! >= b.hi[a]! - E)) {
        // A flat triangle on the edge of a place belongs to it when it is not only beside it.
        if ([0, 1, 2].some((a) => hi[a]! < b.lo[a]! - E || lo[a]! > b.hi[a]! + E || (hi[a]! - lo[a]! > 2 * E && (hi[a]! <= b.lo[a]! + E || lo[a]! >= b.hi[a]! - E)))) continue;
      }
      const next: Corner[][] = [];
      for (let poly of left) {
        for (let a = 0; a < 3 && poly.length > 2; a++) for (const above of [true, false]) {
          const edge = above ? b.lo[a]! : b.hi[a]!;
          if (!Number.isFinite(edge) || poly.length < 3 || poly.every((q) => (above ? q[a]! >= edge - E : q[a]! <= edge + E))) continue;
          const [on, off] = cut(poly, a, edge, above);
          if (off.length > 2) next.push(off);
          poly = on;
        }
        if (poly.length > 2) add(poly, at, b.color);
      }
      left = next;
    }
    for (const poly of left) add(poly, at, rest);
  }
  return { positions: Float32Array.from(to), normals: Float32Array.from(normals), colours: Uint8Array.from(colors), indices: Uint32Array.from({ length: to.length / 3 }, (_, i) => i), cut: { positions: new Float32Array(0), indices: new Uint32Array(0) } };
}

/** From fine to thick. */
const RAMP: readonly Rgb[] = [[38, 98, 217], [60, 160, 214], [122, 196, 160], [226, 200, 84], [224, 122, 40]];
/** A color of the ramp, 0 to 1. */
export function rampAt(share: number): Rgb {
  const s = Math.max(0, Math.min(1, share)) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(s)), a = RAMP[i]!, b = RAMP[i + 1]!;
  return [0, 1, 2].map((k) => Math.round(a[k]! + (s - i) * (b[k]! - a[k]!))) as unknown as Rgb;
}
/** How full, %: from pale to deep. */
export const fullAt = (percent: number): Rgb => { const s = Math.sqrt(Math.max(0, Math.min(100, percent)) / 100), from = [236, 230, 244], to = [84, 24, 140]; return from.map((v, k) => Math.round(v + s * (to[k]! - v))) as unknown as Rgb; };
export const css = ([r, g, b]: Rgb): string => `rgb(${r} ${g} ${b})`;
export const rampCss = `linear-gradient(90deg, ${RAMP.map(css).join(', ')})`;

/** How thick the layers are at each height, in so many steps of color between `min` and `max`. `lowMm`: where the part stands in the shape's own place. `thickAt`: the thickness at a height. */
export function layerBands(thickAt: (z: number) => number, heightMm: number, lowMm: number, { min, max }: { min: number; max: number }, steps = 14, slabMm = 0.25): { places: Place[]; rest: Rgb } {
  const stepAt = (z: number): number => Math.round(((thickAt(z) - min) / Math.max(1e-6, max - min)) * steps), places: Place[] = [], put = (from: number, to: number, s: number): void => void places.push({ lo: [-Infinity, -Infinity, from <= 0 ? -Infinity : lowMm + from], hi: [Infinity, Infinity, to >= heightMm ? Infinity : lowMm + to], color: rampAt(s / steps) });
  let from = 0, now = stepAt(slabMm / 2);
  for (let z = slabMm; z < heightMm; z += slabMm) { const s = stepAt(Math.min(heightMm, z + slabMm / 2)); if (s !== now) { put(from, z, now); from = z; now = s; } }
  put(from, heightMm, now);
  return { places, rest: rampAt(now / steps) };
}
