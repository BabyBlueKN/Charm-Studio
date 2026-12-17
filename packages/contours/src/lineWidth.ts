/**
 * Lines of a picture a little thinner or thicker. Thinner takes the same from both sides, but never
 * goes below the thinnest line that prints: every line keeps a core of that width around its middle,
 * so a tapering line runs smoothly from the part that changed into the part that could not.
 */
import { contourDefaults } from '@charm-studio/defaults';
import { bounds, countHoles, difference, intersection, offset, ringArea, simplify, totalArea, touching, union } from './clip';
import { cornerTips, thinParts } from './analysis';
import { medialEnvelope } from './medial';
import type { Region } from './types';

/** The kept core is this much wider than the minimum, so raster rounding never leaves it under it (mm). */
const CORE_MARGIN_MM = 0.03;
/** The core's edge is drawn this coarsely (mm): finer is only raster noise. */
const TIDY_MM = 0.008;
/** Levels in which new area is handed to the nearest part. */
const LEVELS = 5;

/** `body` (one or more joined shapes) with every line `by` thinner on each side, at least `minWidthMm` wide or as it was. */
export function thinner(body: Region[], by: number, minWidthMm: number): Region[] {
  return body.flatMap((g) => {
    const was = [g];
    const reach = minWidthMm + CORE_MARGIN_MM + 2 * by;
    // The point of a thick shape is no line: it moves in with its sides. Its middle line starts
    // inside the thick part, half the width before the point.
    const thick = offset(was, -1.5 * reach);
    const tips = thick.length ? cornerTips(was, thinParts(was, reach), reach).filter((t) => touching(offset([t], 3 * reach), thick, 1e-6).length) : [];
    const core = medialEnvelope(was, tips.length ? difference(was, offset(tips, reach / 2)) : was, {
      widthMm: minWidthMm + CORE_MARGIN_MM, below: reach,
      jump: 1.75, noTips: true,
      pixelMm: contourDefaults.thickenRasterMm, maxPixels: contourDefaults.thickenMaxPixels,
    });
    let now = union(offset(was, -by), intersection(simplify(core, TIDY_MM), was));
    if (!now.length) return was;
    // Where a shape hangs together by very little, what was lost between two parts comes back.
    for (let k = 0; k < 4 && now.length > 1; k++) {
      const links = difference(was, now).filter((x) => touching(now, offset([x], 0.002), 1e-9).length > 1);
      if (!links.length) break;
      now = union(now, offset(links, 0.001));
      now = intersection(now, was);
    }
    const big = now.filter((x) => totalArea([x]) > 0.01);
    if (big.length !== 1) return was;
    now = big;
    // Only holes the shape had: a speck between the core and an edge is filled.
    const holes = now[0]!.holes.filter((h) => touching([{ outer: [...h].reverse(), holes: [] }], g.holes.map((x) => ({ outer: [...x].reverse(), holes: [] })), 1e-6).length && Math.abs(ringArea(h)) > 0.01);
    now = [{ outer: now[0]!.outer, holes }];
    // A dot has no middle line to keep: it stops while the thinnest line still fits inside.
    const fits = (x: Region[]) => offset(x, -(minWidthMm / 2 - 0.004)).length > 0;
    return countHoles(now) === countHoles(was) && (fits(now) || !fits(was)) ? now : was;
  });
}

/** Hand `added` to the part it is nearest to (within `reach`); `parts` do not overlap. */
export function shareByNearest(added: Region[], parts: readonly Region[][], reach: number): Region[][] {
  const got: Region[][] = parts.map(() => []);
  let left = added;
  for (let n = 1; n <= LEVELS && left.length; n++) {
    // Level with each other, parts take turns, so a seam does not creep to one side.
    const order = parts.map((_, i) => i);
    if (n % 2) order.reverse();
    for (const i of order) {
      const b = bounds(parts[i]!);
      if (!b || !left.length) continue;
      const take = intersection(left, offset(parts[i]!, (reach * n) / LEVELS));
      if (!take.length) continue;
      got[i]!.push(...take);
      left = difference(left, take);
    }
  }
  return got;
}
