/**
 * What the sliced layers say about the tines of our fins, against how they were drawn (fin.ts). Reading only: nothing is changed.
 * Why: a tine 0.6 mm wide is two lines side by side where walls are one line wide, and the sums for standing count on that. Where the line width follows the shape
 * (arachne) the slicer drew such a tine as one thin line that nearly ended in the gap (found 2026-12-31 on two thin bowls; the sums did not see it). So every tine is
 * looked at in every one of its layers: how much plastic crosses the gap between fin and part.
 * How large things are: `finDefaults.read` (packages/defaults).
 */
import type { SlicedPlate } from './layers';

/** One tine as it was drawn, in the places of the plate. */
export interface TineAt {
  /** Where it leaves the fin and where it meets the part. */
  from: readonly [number, number];
  at: readonly [number, number];
  /** Its top above the plate, and how many layers it has below that. */
  topMm: number;
  layers: number;
  wideMm: number;
}
export interface TineReadRules {
  /** Where along the gap it is looked at, as shares of the way from fin to part. */
  stations: readonly number[];
  /** A line counts when it crosses within this beside the tine as drawn. */
  besideMm: number;
  /** The width of a usual line, mm. A layer of a tine with less plastic across the gap than `leastShare` of one such line nearly ends there. */
  lineMm: number;
  leastShare: number;
}
export interface TineSpot { /** Which tine, counted from 0. */ tine: number; x: number; y: number; /** The top of that layer. */ z: number; /** Plastic across the gap there, mm². */ mm2: number }
export interface TinesRead {
  tines: number;
  layers: number;
  /** Plastic across the gap in one tine, all its layers together, mm²: of the weakest tine and of the strongest. */
  leastMm2: number;
  mostMm2: number;
  /** Layers of a tine that end in the gap, or nearly. The emptiest first. */
  weak: TineSpot[];
  /** Layers of a tine at whose height the file has no layer at all. */
  missing: number;
}
/** What a line of that width and height holds, seen across: a rectangle with round ends. */
export const lineMm2 = (wideMm: number, highMm: number): number => Math.max(0, wideMm * highMm - (1 - Math.PI / 4) * highMm * highMm);

/** `layerMm`: how far the layers of a tine lie apart. Printed one after another, a height comes once for each object: the one with the most across the gap counts. */
export function readTines(p: SlicedPlate, tines: readonly TineAt[], layerMm: number, r: TineReadRules): TinesRead {
  const { xy, width, height } = p, weak: TineSpot[] = [];
  let layers = 0, missing = 0, leastMm2 = Infinity, mostMm2 = 0;
  tines.forEach((t, tine) => {
    const long = Math.hypot(t.at[0] - t.from[0], t.at[1] - t.from[1]), ux = long ? (t.at[0] - t.from[0]) / long : 1, uy = long ? (t.at[1] - t.from[1]) / long : 0, reach = t.wideMm / 2 + r.besideMm;
    let all = 0;
    for (let j = 0; j < t.layers; j++) {
      const z = t.topMm - j * layerMm, here = p.layers.filter((l) => Math.abs(l.z - z) < 0.01);
      layers++;
      if (!here.length) { missing++; continue; }
      const best = Math.max(...here.map((l) => Math.min(...r.stations.map((share) => {
        const us = share * long;
        let mm2 = 0;
        for (let k = l.from; k < l.to; k++) {
          const u0 = (xy[4 * k]! - t.from[0]) * ux + (xy[4 * k + 1]! - t.from[1]) * uy, u1 = (xy[4 * k + 2]! - t.from[0]) * ux + (xy[4 * k + 3]! - t.from[1]) * uy;
          if (u0 === u1 || (u0 - us) * (u1 - us) > 0) continue;
          const q = (us - u0) / (u1 - u0), x = xy[4 * k]! + q * (xy[4 * k + 2]! - xy[4 * k]!), y = xy[4 * k + 1]! + q * (xy[4 * k + 3]! - xy[4 * k + 1]!);
          if (Math.abs((y - t.from[1]) * ux - (x - t.from[0]) * uy) <= reach) mm2 += lineMm2(width[k]! / 1000 || r.lineMm, height[k]! / 1000 || l.heightMm);
        }
        return mm2;
      }))));
      all += best;
      if (best < r.leastShare * lineMm2(r.lineMm, here[0]!.heightMm)) weak.push({ tine, x: (t.from[0] + t.at[0]) / 2, y: (t.from[1] + t.at[1]) / 2, z, mm2: best });
    }
    leastMm2 = Math.min(leastMm2, all);
    mostMm2 = Math.max(mostMm2, all);
  });
  return { tines: tines.length, layers, leastMm2: tines.length ? leastMm2 : 0, mostMm2, weak: weak.sort((a, b) => a.mm2 - b.mm2), missing };
}
