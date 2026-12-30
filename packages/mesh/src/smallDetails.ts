/**
 * Whether a patch too small to be cleaned round is a speck or was meant (CX-86; owner, 2026-12-29: "make sure color cleanup on ai generated models is accurate").
 * A black button of 0.6 mm on yellow and a stripe of 0.2 x 10 mm went as specks: by their size alone they are. What is meant stands out from what lies round it,
 * and is one colour. What is none is a hair of a colour (`seenMm2`), nearly the colour round it, or lies between two colours and is the blend of both, as the
 * soft edge of a picture is. Only that goes by itself. All the rest stays, and is offered (smallSpots.ts): a hand can take it away, but nothing brings back an eye.
 */
import type { SmallPatch } from './palette';
import { labOf } from './regions';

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
}

/** For `withoutSpecks`: whether such a patch is meant. `colours`: of each value in `paint`; null for one that is not known, which counts as another. `least`: triangles. */
export function detailOn(colours: readonly (readonly [number, number, number] | null)[], z: DetailSizes, least = 1): (patch: SmallPatch) => boolean {
  const lab = labOf(Uint8Array.from(colours.flatMap((c) => c ?? [0, 0, 0]))), far = (a: number, b: number): number => (!colours[a] || !colours[b] ? Infinity : Math.hypot(0.5 * (lab[3 * a]! - lab[3 * b]!), lab[3 * a + 1]! - lab[3 * b + 1]!, lab[3 * a + 2]! - lab[3 * b + 2]!));
  return ({ list, is, mm2, edge, long }) => {
    const [first, second] = [...edge].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    if (!first || list.length < least || mm2 < z.seenMm2 || far(is, first[0]) < z.far) return false;
    if (!second || second[1] < z.between * long) return true;
    return far(is, second[0]) >= z.far && !(colours[is] && colours[first[0]] && colours[second[0]] && blendOf(colours[is], colours[first[0]]!, colours[second[0]]!, z.offWay));
  };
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
