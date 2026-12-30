/**
 * The small spots that Fix colours leaves alone, as they may be meant (CX-86): each is offered, the largest first, to be looked at and cleaned by a click.
 * One that has a partner like it at the same height, as eyes and buttons have, is not named, nor one that nobody can see.
 */
import type { Local } from './cut';
import { asFixed, seenFromOutside, type Fault, type FaultSizes } from './faults';
import type { HealPaint } from './heal';
import { labOf, neighboursOf } from './regions';
import { detailOn, metAtCorners, type DetailSizes } from './smallDetails';
import { triangleArea } from './topology';
import type { TriTree } from './tree';
import { likeOf, type Vec3 } from './types';

export interface SpotSizes {
  /** Smaller than this, mm2, or thinner than `thinMm`: what `colourLines` had taken for a speck. */
  dotMm2: number;
  thinMm: number;
  details: DetailSizes;
  /** Partners: within so many mm of the same height, at most so many times as large, and no further apart in colour than `same` (CIE Lab). */
  twinMm: number;
  twinTimes: number;
  same: number;
  /** So many are named at most. */
  most: number;
}
export type SmallSpot = Omit<Fault, 'kind' | 'weight' | 'areaMm2'>;

export function smallSpots(mesh: Local, paint: HealPaint, tree: TriTree, sizes: SpotSizes, fix: FaultSizes['fix']): SmallSpot[] {
  const { positions: p, indices: x, source } = mesh, n = source.length, near = neighboursOf(x, p.length / 3), model = (t: number): number => Math.max(source[t]!, likeOf(source[t]!));
  const kind = Int32Array.from({ length: n }, (_, t) => (source[t] === -1 ? -1 : paint.kind(paint.rgb[3 * model(t)]!, paint.rgb[3 * model(t) + 1]!, paint.rgb[3 * model(t) + 2]!))), area = Float64Array.from({ length: n }, (_, t) => triangleArea(p, x, t));
  const colours = paint.colours.map(({ rgb }) => rgb), lab = labOf(Uint8Array.from(colours.flatMap((c) => c.map(Math.round)))), of = Uint8Array.from(kind, (k) => (k < 0 ? 255 : k)), meant = detailOn(colours, sizes.details, 1, metAtCorners(mesh, of), { of, near, at: (t) => paint.rgb.subarray(3 * model(t), 3 * model(t) + 3) }), side = (t: number, k: number): number => { const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!; return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!); };
  const seen = new Uint8Array(n), small: { list: number[]; is: number; mm2: number; long: number; high: number }[] = [];
  for (let first = 0; first < n; first++) {
    if (seen[first] || kind[first]! < 0) continue;
    const list = [first], is = kind[first]!, edge = new Map<number, number>();
    let mm2 = 0, long = 0, high = 0;
    seen[first] = 1;
    for (const t of list) {
      mm2 += area[t]!;
      high += (area[t]! * (p[3 * x[3 * t]! + 2]! + p[3 * x[3 * t + 1]! + 2]! + p[3 * x[3 * t + 2]! + 2]!)) / 3;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o >= 0 && kind[o] === is) { if (!seen[o]) { seen[o] = 1; list.push(o); } continue; }
        long += side(t, k);
        if (o >= 0 && kind[o]! >= 0) edge.set(kind[o]!, (edge.get(kind[o]!) ?? 0) + side(t, k));
      }
    }
    if ((mm2 < sizes.dotMm2 || 2 * mm2 < sizes.thinMm * long) && meant({ list, is, mm2, edge, long })) small.push({ list, is, mm2, long, high: high / mm2 });
  }
  const like = (a: number, b: number): boolean => Math.max(a, b) <= sizes.twinTimes * Math.min(a, b), alike = (a: number, b: number): boolean => Math.hypot(...[0, 1, 2].map((k) => lab[3 * a + k]! - lab[3 * b + k]!)) <= sizes.same;
  const twin = (a: typeof small[number]): boolean => small.some((b) => b !== a && alike(a.is, b.is) && like(a.mm2, b.mm2) && like(a.long, b.long) && Math.abs(a.high - b.high) <= sizes.twinMm);
  const out: SmallSpot[] = [];
  for (const s of small.sort((a, b) => b.mm2 - a.mm2)) {
    if (out.length >= sizes.most) break;
    const from = twin(s) ? null : seenFromOutside(mesh, tree, s.list, area);
    if (!from) continue;
    const rgb = [0, 1, 2].map((k) => s.list.reduce((sum, t) => sum + area[t]! * paint.rgb[3 * model(t) + k]!, 0) / s.mm2) as Vec3;
    out.push({ ...from, rgb, mm2: s.mm2, ...asFixed(mesh, paint, near, s.list, fix) });
  }
  return out;
}
