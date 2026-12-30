/**
 * Whether a patch too small to be cleaned round is a speck or was meant (CX-86; owner, 2026-12-29: "make sure color cleanup on ai generated models is accurate").
 * A black button of 0.6 mm on yellow and a stripe of 0.2 x 10 mm went as specks: by their size alone they are. What is meant stands out from what lies round it,
 * and is one colour. What is none is a hair of a colour (`seenMm2`), nearly the colour round it, or lies between two colours and is the blend of both, as the
 * soft edge of a picture is; a single triangle of a blend meets the second colour with a corner only. Only that goes by itself. All the rest stays, and is offered (smallSpots.ts): a hand can take it away, but nothing brings back an eye.
 */
import type { SmallPatch } from './palette';
import { labOf } from './regions';
import type { TriMesh } from './types';

export interface DetailSizes {
  /** Smaller than this, mm2, not even a nozzle of 0.2 mm makes a dot of it. */
  seenMm2: number;
  /** On a model painted triangle by triangle it is a shape of at least so many: a single one of another colour is a slip. On a picture the colour is known more finely than that. */
  together: number;
  /** It is at least this far from the colour round it (CIE Lab, lightness counts half). */
  far: number;
  /** It lies between two colours when the second one has at least this share of its outline, */
  between: number;
  /** and is their blend when it is no further than this from the way between them (red, green and blue, of 441). */
  offWay: number;
  /**
   * The skin itself is at least this far from the skin beside it. Two colours of the palette can be 20 apart and a dress lie just between them: 171, 236, 226 is the one and
   * 172, 234, 225 the other, and single triangles over it were 'details' in a pale colour that the file has nowhere near.
   */
  own: number;
}
/** The colours as the file has them. `of`: what the patches are made by; `at`: the red, green and blue of a triangle; null where the file has none, as on the face of a cut: that is not looked at. */
export interface OwnColours { of: Uint8Array; near: Int32Array; at: (t: number) => ArrayLike<number> | null }

/** For `withoutSpecks`: whether such a patch is meant. `colours`: of each value in `paint`; null for one that is not known, which counts as another. `least`: triangles. `corners`: what lies at the corners of a triangle (`metAtCorners`). `skin`: without it only the colours of the palette are looked at. */
export function detailOn(colours: readonly (readonly [number, number, number] | null)[], z: DetailSizes, least = 1, corners?: (t: number) => readonly number[], skin?: OwnColours): (patch: SmallPatch) => boolean {
  const mixed = (is: number, a: number, b: number): boolean => !!colours[is] && !!colours[a] && !!colours[b] && blendOf(colours[is], colours[a], colours[b], z.offWay);
  const lab = labOf(Uint8Array.from(colours.flatMap((c) => c ?? [0, 0, 0]))), far = (a: number, b: number): number => (!colours[a] || !colours[b] ? Infinity : Math.hypot(0.5 * (lab[3 * a]! - lab[3 * b]!), lab[3 * a + 1]! - lab[3 * b + 1]!, lab[3 * a + 2]! - lab[3 * b + 2]!));
  /** How far the mean of the patch is from that of the skin round it. */
  const standsOut = (list: readonly number[], is: number): boolean => {
    if (!skin) return true;
    const within = [0, 0, 0, 0], round = [0, 0, 0, 0], add = (to: number[], t: number): void => { const c = skin.at(t); if (!c) return; for (let k = 0; k < 3; k++) to[k]! += c[k]!; to[3]!++; };
    for (const t of list) { add(within, t); for (let k = 0; k < 3; k++) { const o = skin.near[3 * t + k]!; if (o >= 0 && skin.of[o] !== is && skin.of[o] !== 255) add(round, o); } }
    // A bit of a cut face alone is no detail of the file.
    if (!within[3]) return false;
    if (!round[3]) return true;
    const [a, b] = [within, round].map((c) => labOf(Uint8Array.from([0, 1, 2], (k) => Math.round(c[k]! / c[3]!)))) as [Float32Array, Float32Array];
    return Math.hypot(0.5 * (a[0]! - b[0]!), a[1]! - b[1]!, a[2]! - b[2]!) >= z.own;
  };
  return ({ list, is, mm2, edge, long }) => {
    const [first, second] = [...edge].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    if (!first || list.length < least || mm2 < z.seenMm2 || far(is, first[0]) < z.far) return false;
    if (list.length === 1 && corners?.(list[0]!).some((c) => c !== is && c !== first[0] && far(is, c) >= z.far && mixed(is, first[0], c))) return false;
    if (second && second[1] >= z.between * long && (far(is, second[0]) < z.far || mixed(is, first[0], second[0]))) return false;
    return standsOut(list, is);
  };
}
/** What `paint` has at the three corners of a triangle, on all triangles that meet there: only values under 31, as filament colours are. */
export function metAtCorners({ positions: p, indices: x }: TriMesh, paint: Uint8Array): (t: number) => number[] {
  const at = new Int32Array(p.length / 3);
  paint.forEach((c, t) => { if (c < 31) for (let k = 0; k < 3; k++) at[x[3 * t + k]!]! |= 1 << c; });
  return (t) => { const all = at[x[3 * t]!]! | at[x[3 * t + 1]!]! | at[x[3 * t + 2]!]!; return Array.from({ length: 31 }, (_, c) => c).filter((c) => all & (1 << c)); };
}
/** How wide a small patch is, mm, by its area and its outline, as if it were a rectangle. */
export function detailWidth(mm2: number, long: number): number {
  const d = long * long - 16 * mm2;
  return d > 0 ? (long - Math.sqrt(d)) / 4 : Math.sqrt(mm2);
}
/** Whether a colour is on the way from one to the other. */
function blendOf(c: readonly number[], a: readonly number[], b: readonly number[], off: number): boolean {
  const w = b.map((v, k) => v - a[k]!), v = c.map((q, k) => q - a[k]!), l = w.reduce((s, q) => s + q * q, 0) || 1, s = v.reduce((q, r, k) => q + r * w[k]!, 0) / l;
  return s > 0 && s < 1 && Math.hypot(...v.map((q, k) => q - s * w[k]!)) <= off;
}
